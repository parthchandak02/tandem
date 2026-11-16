import crypto from 'node:crypto'
import { beforeEach, describe, expect, it } from 'vitest'
import { buildDoc } from '../shared/doc'
import { sampleRaw } from '../sample/sample-trip'
import { createConnector } from '../server/connector'
import { Store } from '../server/store'

const ISSUER = 'https://tandem.test'
const PASS = 'correct horse battery staple'
const CALLBACK = 'https://claude.ai/api/mcp/auth_callback'
const verifier = 'v'.repeat(64)
const challenge = crypto.createHash('sha256').update(verifier).digest('base64url')

let store: Store
let app: ReturnType<typeof createConnector>

const form = (body: Record<string, string>) => ({ method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() })
const register = async (uris = [CALLBACK]) => {
  const res = await app.request('/oauth/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client_name: 'Claude', redirect_uris: uris }) })
  return { status: res.status, id: ((await res.json()) as { client_id?: string }).client_id! }
}
const ask = (client: string, passphrase = PASS, redirect = CALLBACK) =>
  app.request('/oauth/authorize', form({ client_id: client, redirect_uri: redirect, response_type: 'code', code_challenge: challenge, code_challenge_method: 'S256', state: 'abc', passphrase, resource: `${ISSUER}/mcp` }))
const codeFrom = (res: Response) => new URL(res.headers.get('location')!).searchParams.get('code')!
const exchange = (client: string, code: string, v = verifier) =>
  app.request('/oauth/token', form({ grant_type: 'authorization_code', client_id: client, code, redirect_uri: CALLBACK, code_verifier: v }))
const signIn = async () => {
  const { id } = await register()
  const res = await exchange(id, codeFrom(await ask(id)))
  return { client: id, ...((await res.json()) as { access_token: string; refresh_token: string }) }
}
const rpc = async (accessToken: string, method: string, params: unknown = {}) => {
  const res = await app.request('/mcp', {
    method: 'POST',
    headers: { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  })
  return (await res.json()) as { result: { content?: { text: string }[]; tools?: { name: string }[]; isError?: boolean } }
}
const call = (t: string, name: string, args: unknown) => rpc(t, 'tools/call', { name, arguments: args })

beforeEach(() => {
  store = new Store(':memory:')
  const doc = buildDoc('sample', '', sampleRaw(), '2027-01-01T00:00:00Z')
  store.putTrip('sample', doc.settings, doc.tabs, '2027-01-01T00:00:00Z')
  app = createConnector({ store, passphrase: PASS, issuer: ISSUER, authFile: ':memory:' })
})

describe('sign-in', () => {
  it('turns an anonymous call away and says where to sign in', async () => {
    const res = await app.request('/mcp', { method: 'POST' })
    expect(res.status).toBe(401)
    expect(res.headers.get('www-authenticate')).toContain(`resource_metadata="${ISSUER}/.well-known/oauth-protected-resource"`)
  })
  it('publishes what Claude needs to find the sign-in', async () => {
    const resource = (await (await app.request('/.well-known/oauth-protected-resource')).json()) as { resource: string; authorization_servers: string[] }
    expect(resource.resource).toBe(`${ISSUER}/mcp`)
    expect(resource.authorization_servers).toEqual([ISSUER])
    const server = (await (await app.request('/.well-known/oauth-authorization-server')).json()) as { code_challenge_methods_supported: string[]; registration_endpoint: string }
    expect(server.code_challenge_methods_supported).toEqual(['S256'])
    expect(server.registration_endpoint).toBe(`${ISSUER}/oauth/register`)
  })
  it('only registers return addresses that belong to Claude', async () => {
    expect((await register(['https://evil.example/cb'])).status).toBe(400)
    expect((await register(['http://localhost:3118/callback'])).status).toBe(201)
  })
  it('accepts a local Claude Code return address on a new port', async () => {
    const { id } = await register(['http://localhost:1111/callback'])
    expect((await ask(id, PASS, 'http://localhost:2222/callback')).status).toBe(302)
    expect((await ask(id, PASS, 'http://localhost:2222/other')).status).toBe(400)
  })
  it('refuses a wrong passphrase, then locks after 10 tries', async () => {
    const { id } = await register()
    for (let i = 0; i < 10; i++) expect((await ask(id, 'nope')).status).toBe(401)
    expect((await ask(id)).status).toBe(429)
  })
  it('escapes the app name on the consent page', async () => {
    const res = await app.request('/oauth/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client_name: '<script>x</script>', redirect_uris: [CALLBACK] }) })
    const { client_id } = (await res.json()) as { client_id: string }
    const page = await app.request(`/oauth/authorize?client_id=${client_id}&redirect_uri=${encodeURIComponent(CALLBACK)}&response_type=code&code_challenge=${challenge}&code_challenge_method=S256`)
    expect(await page.text()).not.toContain('<script>x')
  })
  it('needs the matching code verifier, and a code works once', async () => {
    const { id } = await register()
    const code = codeFrom(await ask(id))
    expect((await exchange(id, code, 'wrong')).status).toBe(400)
    expect((await exchange(id, code)).status).toBe(400)
  })
  const renew = (client: string, refresh_token: string) => app.request('/oauth/token', form({ grant_type: 'refresh_token', client_id: client, refresh_token }))
  type Pair = { access_token: string; refresh_token: string }
  const mcpStatus = async (accessToken: string) => (await app.request('/mcp', {
    method: 'POST',
    headers: { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
  })).status
  it('rotates refresh tokens and rejects the old one once the new pair is used', async () => {
    const { client, refresh_token } = await signIn()
    const first = await renew(client, refresh_token)
    expect(first.status).toBe(200)
    const pair = (await first.json()) as Pair
    expect(await mcpStatus(pair.access_token)).toBe(200)
    const again = await renew(client, refresh_token)
    expect(((await again.json()) as { error: string }).error).toBe('invalid_grant')
  })
  it('lets Claude retry a renewal whose reply was lost, and the lost pair stops working', async () => {
    const { client, refresh_token } = await signIn()
    const lost = (await (await renew(client, refresh_token)).json()) as Pair
    const retry = await renew(client, refresh_token)
    expect(retry.status).toBe(200)
    const pair = (await retry.json()) as Pair
    expect(await mcpStatus(pair.access_token)).toBe(200)
    expect(await mcpStatus(lost.access_token)).toBe(401)
    expect((await renew(client, lost.refresh_token)).status).toBe(400)
    expect((await renew(client, pair.refresh_token)).status).toBe(200)
  })
  it('refuses the old token once the renewed refresh token has itself been renewed', async () => {
    const { client, refresh_token } = await signIn()
    const pair = (await (await renew(client, refresh_token)).json()) as Pair
    expect((await renew(client, pair.refresh_token)).status).toBe(200)
    expect((await renew(client, refresh_token)).status).toBe(400)
  })
})

describe('tools', () => {
  it('lists the tools', async () => {
    const { access_token } = await signIn()
    const names = (await rpc(access_token, 'tools/list')).result.tools!.map((t) => t.name)
    expect(names).toEqual(expect.arrayContaining(['get_trip', 'new_trip', 'add_item', 'check_trip', 'add_place', 'log_booking']))
  })
  it('builds a trip from nothing, end to end', async () => {
    const { access_token: t } = await signIn()
    await call(t, 'new_trip', { id: 'japan', name: 'Japan', travellers: ['Alex', 'Sam'], start_date: '2028-03-01', end_date: '2028-03-03', time_zone: 'Asia/Tokyo', home_currency: 'usd', local_currency: 'jpy', fx_rate: 0.007 })
    const place = (await call(t, 'add_place', { trip_id: 'japan', name: 'Gion', lat: 35.0037, lng: 135.7788, kind: 'Town' })).result.content![0].text
    const stay = (await call(t, 'add_stay', { trip_id: 'japan', base: 'Kyoto', place: 'Hotel Gion', check_in: '2028-03-01', check_out: '2028-03-03', pick: 'Pick', place_id: place })).result.content![0].text
    await call(t, 'update_day', { trip_id: 'japan', day: 1, title: 'Temples', night_at: stay })
    await call(t, 'add_item', { trip_id: 'japan', day: 1, optional: false, plan: 'Walk Gion', start: '10:00', place_id: place })
    const trip = JSON.parse((await call(t, 'get_trip', { trip_id: 'japan', sections: ['days', 'items'] })).result.content![0].text)
    expect(trip.days).toHaveLength(3)
    expect(trip.days[1].title).toBe('Temples')
    expect(trip.days[1].route).toEqual(['Gion'])
    expect(trip.items[0].date).toBe('2028-03-02')
    expect(trip.items[0].updatedAt).toBeUndefined()
    expect(store.getDoc('japan', 'x')!.tabs.Itinerary[0]['Updated by']).toBe('Claude')
  })
  it('adds optional plans only when told, and moves them on and off the timeline', async () => {
    const { access_token: t } = await signIn()
    const rows = () => store.getDoc('sample', 'x')!.tabs.Itinerary
    // Claude has to say which; leaving optional out is refused.
    expect((await call(t, 'add_item', { trip_id: 'sample', day: 2, plan: 'Bamboo grove' })).result.isError).toBe(true)
    await call(t, 'add_item', { trip_id: 'sample', day: 2, optional: true, plan: 'Bamboo grove', slot: 'Morning' })
    const id = rows().find((r) => r.Plan === 'Bamboo grove')!.ID
    expect(rows().find((r) => r.ID === id)!.Status).toBe('Optional')
    expect((await call(t, 'add_item', { trip_id: 'sample', day: 2, optional: false, plan: 'X', status: 'Optional' })).result.isError).toBe(true)
    await call(t, 'update_item', { trip_id: 'sample', item_id: id, optional: false })
    expect(rows().find((r) => r.ID === id)!.Status).toBe('No booking')
    await call(t, 'update_item', { trip_id: 'sample', item_id: id, optional: true })
    expect(rows().find((r) => r.ID === id)!.Status).toBe('Optional')
    // An optional plan tied to a booking goes onto the timeline as To book.
    await call(t, 'update_item', { trip_id: 'sample', item_id: 'it-0005', optional: true })
    await call(t, 'update_item', { trip_id: 'sample', item_id: 'it-0005', optional: false })
    expect(rows().find((r) => r.ID === 'it-0005')!.Status).toBe('To book')
  })
  it('plans what each traveller wears, and their picks replace the suggestions', async () => {
    const { access_token: t } = await signIn()
    const before = JSON.parse((await call(t, 'get_wear', { trip_id: 'sample', day: 2 })).result.content![0].text)
    const sam = before[0].travellers.find((x: { traveller: string }) => x.traveller === 'Sam')
    expect(sam.suggested.length).toBeGreaterThan(0)
    expect(sam.picked).toEqual([])
    await call(t, 'update_traveller', { name: 'Sam', wear_cut: 'womens', wear_style: 'smart' })
    expect((await call(t, 'set_outfit', { trip_id: 'sample', day: 2, traveller: 'Sam', pieces: ['Navy linen dress', 'White sneakers'] })).result.isError).toBeFalsy()
    const after = JSON.parse((await call(t, 'get_wear', { trip_id: 'sample', day: 2 })).result.content![0].text)
    expect(after[0].travellers.find((x: { traveller: string }) => x.traveller === 'Sam').picked).toEqual(['Navy linen dress', 'White sneakers'])
    expect((await call(t, 'set_outfit', { trip_id: 'sample', day: 2, traveller: 'Nobody', pieces: ['Hat'] })).result.isError).toBe(true)
    await call(t, 'set_outfit', { trip_id: 'sample', day: 2, traveller: 'Sam', pieces: [] })
    const cleared = JSON.parse((await call(t, 'get_wear', { trip_id: 'sample', day: 2 })).result.content![0].text)
    expect(cleared[0].travellers.find((x: { traveller: string }) => x.traveller === 'Sam').picked).toEqual([])
  })
  it('refuses to replace an existing trip', async () => {
    const { access_token: t } = await signIn()
    const out = await call(t, 'new_trip', { id: 'sample', name: 'X', travellers: ['A'], start_date: '2028-03-01', end_date: '2028-03-02', time_zone: 'UTC', home_currency: 'USD', local_currency: 'USD', fx_rate: 1 })
    expect(out.result.isError).toBe(true)
    expect(store.getDoc('sample', 'x')!.settings.name).toContain('Sample')
  })
  it('checks a trip and logs a booking', async () => {
    const { access_token: t } = await signIn()
    expect(JSON.parse((await call(t, 'check_trip', { trip_id: 'sample' })).result.content![0].text)).toBeInstanceOf(Array)
    await call(t, 'log_booking', { trip_id: 'sample', booking_id: 'bk-0002', confirmation: 'ABC123' })
    const row = store.getDoc('sample', 'x')!.tabs.Bookings.find((r) => r.ID === 'bk-0002')!
    expect(row.Booked).toBe('TRUE')
    expect(row.Confirmation).toBe('ABC123')
  })
  it('adds a link to a checklist task', async () => {
    const { access_token: t } = await signIn()
    const id = store.getDoc('sample', 'x')!.tabs.Checklist[0].ID
    await call(t, 'update_checklist_item', { trip_id: 'sample', checklist_id: id, link: 'https://www.immigration.govt.nz/' })
    expect(store.getDoc('sample', 'x')!.tabs.Checklist.find((r) => r.ID === id)!.Link).toBe('https://www.immigration.govt.nz/')
    expect((await call(t, 'update_checklist_item', { trip_id: 'sample', checklist_id: id, link: 'not a link' })).result.isError).toBe(true)
  })
  it('keeps traveller details for bookings', async () => {
    const { access_token: t } = await signIn()
    await call(t, 'update_traveller', { name: 'Alex', add_code: { label: 'Avis Worldwide Discount (AWD)', code: 'D1' } })
    const people = JSON.parse((await call(t, 'get_travellers', {})).result.content![0].text)
    expect(people.find((p: { name: string }) => p.name === 'Alex')).toMatchObject({ rentalCar: 'Avis', codes: [{ code: 'D1' }] })
  })
  it('fixes a booking link', async () => {
    const { access_token: t } = await signIn()
    await call(t, 'update_booking', { trip_id: 'sample', booking_id: 'bk-0002', link: 'https://example.com/book' })
    expect(store.getDoc('sample', 'x')!.tabs.Bookings.find((r) => r.ID === 'bk-0002')!.Link).toBe('https://example.com/book')
  })
  it('says so when an update finds nothing', async () => {
    const { access_token: t } = await signIn()
    expect((await call(t, 'update_item', { trip_id: 'sample', item_id: 'it-9999', notes: 'x' })).result.isError).toBe(true)
  })
  it('books one thing at a time for a named traveller', async () => {
    const { access_token: t } = await signIn()
    const read = (name: string, args: unknown) => call(t, name, args).then((r) => JSON.parse(r.result.content![0].text))
    const next = await read('next_bookings', { trip_id: 'sample', limit: 2 })
    expect(next.left).toBe(5)
    expect(next.next[0]).toMatchObject({ id: 'bk-0001', flightSearches: { google: expect.stringContaining('google.com/travel/flights') } })
    await read('start_booking', { trip_id: 'sample', booking_id: 'bk-0003', traveller: 'Sam' })
    const row = () => store.getDoc('sample', 'x')!.tabs.Bookings.find((r) => r.ID === 'bk-0003')!
    expect(row()['Started by']).toBe('Sam')
    expect(row()['Updated by']).toBe('Claude for Sam')
    // Alex's Claude is told Sam is on it, and changes nothing.
    expect(await read('start_booking', { trip_id: 'sample', booking_id: 'bk-0003', traveller: 'Alex' })).toMatchObject({ beingBookedBy: 'Sam' })
    expect(row()['Started by']).toBe('Sam')
    await call(t, 'log_booking', { trip_id: 'sample', booking_id: 'bk-0003', traveller: 'Sam', confirmation: 'HK1', cancel_by: '2027-04-01', cost_total: 48000 })
    expect(row()).toMatchObject({ Booked: 'TRUE', 'Booked by': 'Sam', 'Started by': '', Confirmation: 'HK1', 'Cancel by': '2027-04-01', 'Cost total': '48000' })
  })
  it('adds a document linked to a booking, and sets one aside', async () => {
    const { access_token: t } = await signIn()
    const id = (await call(t, 'add_document', { trip_id: 'sample', title: 'Tea ceremony ticket', kind: 'Ticket', link: 'https://drive.google.com/file/d/abc/view', linked_to: ['bk-0002'] })).result.content![0].text
    const docRow = () => store.getDoc('sample', 'x')!.tabs.Documents.find((r) => r.ID === id)!
    expect(docRow()).toMatchObject({ Title: 'Tea ceremony ticket', 'Linked to': 'bk-0002', Kind: 'Ticket' })
    await call(t, 'update_document', { trip_id: 'sample', document_id: id, remove: true })
    expect(docRow().Deleted).toBe('TRUE')
    const trip = JSON.parse((await call(t, 'get_trip', { trip_id: 'sample', sections: ['documents'] })).result.content![0].text)
    expect(trip.documents.map((d: { id: string }) => d.id)).toEqual(['dc-0001'])
  })
  it('fixes a changed flight booking end to end, like a reroute', async () => {
    const { access_token: t } = await signIn()
    const doc = () => store.getDoc('sample', 'x')!
    // The old leg goes, the new legs come in on the same booking.
    expect((await call(t, 'remove', { trip_id: 'sample', ids: ['fl-0001'], traveller: 'Sam' })).result.content![0].text).toContain('fl-0001: removed')
    const leg = (await call(t, 'add_flight', { trip_id: 'sample', flight_number: 'cx 660', airline: 'Cathay Pacific', from: 'sea', to: 'hkg', depart: '2027-04-10 02:00', arrive: '2027-04-10 18:00', seat: '15D Alex, 15G Sam', confirmation: '55QHT2', booking_id: 'bk-0001' })).result.content![0].text
    expect(doc().tabs.Flights.find((r) => r.ID === leg)).toMatchObject({ 'Flight number': 'CX660', From: 'SEA', To: 'HKG' })
    await call(t, 'update_flight', { trip_id: 'sample', flight_id: leg, seat: '18D Alex, 18G Sam' })
    expect(doc().tabs.Flights.find((r) => r.ID === leg)!.Seat).toBe('18D Alex, 18G Sam')
    // A plan on the wrong day moves, with its own time zone and a fixed per-person cost.
    await call(t, 'update_item', { trip_id: 'sample', item_id: 'it-0003', day: 0, time_zone: 'Asia/Hong_Kong', cost_per_person: 2985 })
    expect(doc().tabs.Itinerary.find((r) => r.ID === 'it-0003')).toMatchObject({ Day: 'Day 0', Date: '2027-04-10', 'Time zone': 'Asia/Hong_Kong', 'Cost per person': '2985' })
    const read = JSON.parse((await call(t, 'get_trip', { trip_id: 'sample', sections: ['flights', 'deleted'] })).result.content![0].text)
    expect(read.flights.map((f: { id: string }) => f.id)).not.toContain('fl-0001')
    expect(read.deleted).toContainEqual(expect.objectContaining({ tab: 'Flights', id: 'fl-0001' }))
    await call(t, 'restore', { trip_id: 'sample', ids: ['fl-0001'] })
    expect(doc().tabs.Flights.find((r) => r.ID === 'fl-0001')!.Deleted).toBe('')
  })
  it('removes any kind of row, but never a day', async () => {
    const { access_token: t } = await signIn()
    const out = (await call(t, 'remove', { trip_id: 'sample', ids: ['st-0001', 'bk-0002', 'pl-gion', 'dy-0001', 'it-9999'] })).result.content![0].text
    expect(out).toContain('st-0001: removed')
    expect(out).toContain('bk-0002: removed')
    expect(out).toContain('dy-0001: not a row')
    expect(out).toContain('it-9999: not found')
    const read = JSON.parse((await call(t, 'get_trip', { trip_id: 'sample', sections: ['stays', 'places'] })).result.content![0].text)
    expect(read.stays.map((x: { id: string }) => x.id)).not.toContain('st-0001')
    expect(read.places.map((x: { id: string }) => x.id)).not.toContain('pl-gion')
  })
  it('sets any field, and saves nothing when one value is wrong', async () => {
    const { access_token: t } = await signIn()
    const doc = () => store.getDoc('sample', 'x')!
    const bad = await call(t, 'set_fields', { trip_id: 'sample', edits: [{ id: 'it-0002', fields: { Notes: 'ok' } }, { id: 'it-0003', fields: { Status: 'Maybe' } }] })
    expect(bad.result.isError).toBe(true)
    expect(bad.result.content![0].text).toContain('Status must be one of')
    expect(doc().tabs.Itinerary.find((r) => r.ID === 'it-0002')!.Notes ?? '').toBe('')
    const good = await call(t, 'set_fields', { trip_id: 'sample', traveller: 'Alex', edits: [{ id: 'it-0002', fields: { Day: '2', Notes: 'Land 12:50' } }, { id: 'fl-0002', fields: { Arrive: '2027-04-15 09:30' } }, { id: 'dy-0001', fields: { Title: 'Kyoto' } }] })
    expect(good.result.isError).toBeFalsy()
    expect(doc().tabs.Itinerary.find((r) => r.ID === 'it-0002')).toMatchObject({ Day: 'Day 2', Date: '2027-04-12', Notes: 'Land 12:50', 'Updated by': 'Claude for Alex' })
    expect(doc().tabs.Flights.find((r) => r.ID === 'fl-0002')!.Arrive).toBe('2027-04-15 09:30')
    expect((await call(t, 'set_fields', { trip_id: 'sample', edits: [{ id: 'dy-0001', fields: { Date: '2027-05-01' } }] })).result.isError).toBe(true)
    expect((await call(t, 'set_fields', { trip_id: 'sample', edits: [{ id: 'it-0002', fields: { Nope: 'x' } }] })).result.content![0].text).toContain('no column "Nope"')
  })
  it('changes places, spending, ideas and trip settings', async () => {
    const { access_token: t } = await signIn()
    const doc = () => store.getDoc('sample', 'x')!
    await call(t, 'update_place', { trip_id: 'sample', place_id: 'pl-gion', lat: 35.01, checked: true })
    expect(doc().tabs.Places.find((r) => r.ID === 'pl-gion')).toMatchObject({ Lat: '35.01', Checked: 'TRUE' })
    await call(t, 'update_expense', { trip_id: 'sample', expense_id: 'ex-0001', amount: 3500 })
    expect(doc().tabs.Expenses[0].Amount).toBe('3500')
    const wish = (await call(t, 'add_wish', { trip_id: 'sample', wish: 'Onsen', priority: 'Must' })).result.content![0].text
    await call(t, 'update_wish', { trip_id: 'sample', wish_id: wish, in_plan: 'In plan' })
    expect(doc().tabs.Wishlist.find((r) => r.ID === wish)).toMatchObject({ Wish: 'Onsen', 'In plan': 'In plan' })
    const before = store.version('sample')!
    await call(t, 'update_trip', { trip_id: 'sample', fx_rate: 0.0068, name: 'Japan spring' })
    expect(doc().settings).toMatchObject({ 'fx rate': '0.0068', name: 'Japan spring' })
    expect(store.version('sample')).toBe(before + 1)
  })
  it('moves a whole trip to new dates, after a preview', async () => {
    const { access_token: t } = await signIn()
    const doc = () => store.getDoc('sample', 'x')!
    const preview = JSON.parse((await call(t, 'change_trip_dates', { trip_id: 'sample', start_date: '2027-04-17', end_date: '2027-04-21', mode: 'move' })).result.content![0].text)
    expect(preview.preview).toBe(true)
    expect(doc().settings['start date']).toBe('2027-04-10')
    const out = JSON.parse((await call(t, 'change_trip_dates', { trip_id: 'sample', start_date: '2027-04-17', end_date: '2027-04-21', mode: 'move', confirm: true, traveller: 'Sam' })).result.content![0].text)
    expect(out.checkAfter.join(' ')).toContain('Flights were not moved')
    expect(doc().settings).toMatchObject({ 'start date': '2027-04-17', 'end date': '2027-04-21' })
    expect(doc().tabs.Itinerary.find((r) => r.ID === 'it-0004')).toMatchObject({ Day: 'Day 2', Date: '2027-04-19' })
    expect(doc().tabs.Stays.find((r) => r.ID === 'st-0003')).toMatchObject({ 'Check-in': '2027-04-20', 'Check-out': '2027-04-21' })
    expect(doc().tabs.Days.find((r) => r.ID === 'dy-0001')).toMatchObject({ Date: '2027-04-18', Title: 'Arrive in Kyoto' })
  })
  it('adds a day at the start and keeps plans on their dates', async () => {
    const { access_token: t } = await signIn()
    const read = async () => JSON.parse((await call(t, 'get_trip', { trip_id: 'sample', sections: ['days', 'items'] })).result.content![0].text)
    await call(t, 'change_trip_dates', { trip_id: 'sample', start_date: '2027-04-09', end_date: '2027-04-14', mode: 'keep', confirm: true })
    const trip = await read()
    expect(trip.days.map((d: { day: number; date: string }) => `${d.day} ${d.date}`)).toEqual(['0 2027-04-09', '1 2027-04-10', '2 2027-04-11', '3 2027-04-12', '4 2027-04-13', '5 2027-04-14'])
    expect(trip.items.find((i: { id: string }) => i.id === 'it-0004')).toMatchObject({ day: 3, date: '2027-04-12' })
  })
  it('never cuts a day with plans, and brings a cut day back as it was', async () => {
    const { access_token: t } = await signIn()
    const doc = () => store.getDoc('sample', 'x')!
    const cut = await call(t, 'change_trip_dates', { trip_id: 'sample', start_date: '2027-04-10', end_date: '2027-04-13', mode: 'keep', confirm: true })
    expect(cut.result.isError).toBe(true)
    expect(cut.result.content![0].text).toContain('it-0009')
    expect(doc().settings['end date']).toBe('2027-04-14')
    await call(t, 'remove', { trip_id: 'sample', ids: ['it-0009'] })
    await call(t, 'change_trip_dates', { trip_id: 'sample', start_date: '2027-04-10', end_date: '2027-04-13', mode: 'keep', confirm: true })
    expect(doc().tabs.Days.find((r) => r.ID === 'dy-0004')!.Deleted).toBe('TRUE')
    await call(t, 'change_trip_dates', { trip_id: 'sample', start_date: '2027-04-10', end_date: '2027-04-14', mode: 'keep', confirm: true })
    expect(doc().tabs.Days.find((r) => r.ID === 'dy-0004')).toMatchObject({ Deleted: '', Title: 'Home' })
    expect(doc().tabs.Days.filter((r) => r.Date === '2027-04-14')).toHaveLength(1)
  })
  it('keeps each day\'s balance: mix, meals and included meals', async () => {
    const { access_token: t } = await signIn()
    const said = (await call(t, 'add_item', { trip_id: 'sample', day: 2, optional: false, plan: 'Onsen soak', start: '16:00', end: '18:00', kind: 'Free time' })).result.content![0].text
    expect(said).toContain('counts as Relax')
    await call(t, 'add_item', { trip_id: 'sample', day: 2, optional: false, plan: 'Ramen', kind: 'Meal', meal: 'Lunch', start: '12:00' })
    await call(t, 'update_day', { trip_id: 'sample', day: 2, dinner: 'Included at the ryokan' })
    const trip = JSON.parse((await call(t, 'get_trip', { trip_id: 'sample', day: 2 })).result.content![0].text)
    const day2 = trip.day.balance
    expect(day2).toMatchObject({ lunch: 'planned', dinner: 'included' })
    expect(day2.hours.Relax).toBeGreaterThanOrEqual(2)
    expect((await call(t, 'set_fields', { trip_id: 'sample', edits: [{ id: 'it-0004', fields: { Mix: 'Lazy' } }] })).result.isError).toBe(true)
  })
  it('lists alerts and says when no weather is saved yet', async () => {
    const { access_token: t } = await signIn()
    const alerts = JSON.parse((await call(t, 'get_alerts', { trip_id: 'sample' })).result.content![0].text)
    expect(alerts).toHaveProperty('now')
    expect(alerts).toHaveProperty('comingUp')
    expect((await call(t, 'get_weather', { trip_id: 'sample' })).result.content![0].text).toContain('No weather saved yet')
  })
})
