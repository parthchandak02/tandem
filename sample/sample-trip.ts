// Fake trip. Ships with the repo as the template content and the test baseline.
import type { RawValues } from '../shared/doc'
import { COLUMNS } from '../shared/format'

const table = (tab: keyof typeof COLUMNS, rows: Record<string, string>[]): string[][] => [
  COLUMNS[tab],
  ...rows.map((r) => COLUMNS[tab].map((c) => r[c] ?? '')),
]
const by = { 'Updated at': '2027-01-05T10:00:00Z', 'Updated by': 'Claude' }

export const sampleRaw = (): RawValues => ({
  Trip: [
    ['Key', 'Value'],
    ['Name', 'Sample: Kyoto and Hakone'],
    ['Travellers', 'Alex, Sam'],
    ['Start date', '2027-04-10'],
    ['End date', '2027-04-14'],
    ['Home currency', 'USD'],
    ['Local currency', 'JPY'],
    ['FX rate', '0.007'],
    ['Time zone', 'Asia/Tokyo'],
    ['Format version', '1'],
    ['Planned food', '40000'],
  ],
  Days: table('Days', [
    { ID: 'dy-0000', Day: 'Day 0', Date: '2027-04-10', Area: 'In the air', Title: 'Fly out', Drawing: 'plane', 'Night at': 'Transit', ...by },
    { ID: 'dy-0001', Day: 'Day 1', Date: '2027-04-11', Area: 'Kyoto', Title: 'Arrive in Kyoto', Drawing: 'trail', 'Night at': 'st-0001', 'Weather note': '18° / 9°', ...by },
    { ID: 'dy-0002', Day: 'Day 2', Date: '2027-04-12', Area: 'Kyoto', Title: 'Temples and tofu', Drawing: 'aoraki', 'Night at': 'st-0001', ...by },
    { ID: 'dy-0003', Day: 'Day 3', Date: '2027-04-13', Area: 'Hakone', Title: 'Hakone hot springs', Drawing: 'hot-pools', 'Night at': 'st-0002', ...by },
    { ID: 'dy-0004', Day: 'Day 4', Date: '2027-04-14', Area: 'Tokyo', Title: 'Home', Drawing: 'home', ...by },
  ]),
  Itinerary: table('Itinerary', [
    { ID: 'it-0001', Day: 'Day 0', Date: '2027-04-10', Start: '22:30', Kind: 'Flight', Plan: 'Fly ZZ101 Seattle to Osaka', Where: 'SEA to KIX', Status: 'To book', 'Cost total': '200000', 'Cost per person': '100000', Currency: 'JPY', 'Booking ID': 'bk-0001', 'Time zone': 'America/Los_Angeles', ...by },
    { ID: 'it-0002', 'Place ID': 'pl-gion', Day: 'Day 1', Date: '2027-04-11', Start: '15:00', End: '16:30', Kind: 'Drive', Plan: 'Train to Kyoto', Where: 'KIX to Kyoto', Status: 'No booking', Energy: 'Easy', ...by },
    { ID: 'it-0003', 'Place ID': 'pl-gion', Day: 'Day 1', Date: '2027-04-11', Start: '18:30', End: '20:00', Kind: 'Meal', Plan: 'Dinner at Nishiki Market', Where: 'Nishiki', Status: 'No booking', Energy: 'Easy', 'Plan B': 'Ramen near the hotel', ...by },
    { ID: 'it-0004', 'Place ID': 'pl-fushimi', Day: 'Day 2', Date: '2027-04-12', Start: '08:00', End: '11:00', Kind: 'Hike', Plan: 'Fushimi Inari to the summit', Where: 'Fushimi', Status: 'No booking', Energy: 'Moderate', ...by },
    { ID: 'it-0005', 'Place ID': 'pl-gion', Day: 'Day 2', Date: '2027-04-12', Start: '13:00', End: '15:00', Kind: 'Activity', Plan: 'Tea ceremony in Gion', Where: 'Gion', Status: 'To book', Energy: 'Easy', 'Cost per person': '6000', 'Cost total': '12000', Currency: 'JPY', 'Booking ID': 'bk-0002', Notes: 'Wear socks.', 'Plan B': 'Walk the Philosopher Path', ...by },
    { ID: 'it-0006', Day: 'Day 2', Slot: 'Evening', Date: '2027-04-12', Kind: 'Free time', Plan: 'Riverside stroll', Where: 'Kamo River', Status: 'Optional', Energy: 'Easy', ...by },
    { ID: 'it-0007', 'Place ID': 'pl-hakone', Day: 'Day 3', Date: '2027-04-13', Start: '09:00', End: '12:00', Kind: 'Drive', Plan: 'Shinkansen to Odawara, bus to Hakone', Where: 'Kyoto to Hakone', Status: 'No booking', Energy: 'Easy', ...by },
    { ID: 'it-0008', 'Place ID': 'pl-hakone', Day: 'Day 3', Date: '2027-04-13', Start: '16:00', End: '18:00', Kind: 'Activity', Plan: 'Private onsen', Where: 'Hakone', Status: 'No booking', Energy: 'Easy', ...by },
    { ID: 'it-0009', Day: 'Day 4', Date: '2027-04-14', Start: '17:00', Kind: 'Flight', Plan: 'Fly ZZ102 Tokyo to Seattle', Where: 'HND to SEA', Status: 'To book', 'Booking ID': 'bk-0001', ...by },
  ]),
  Bookings: table('Bookings', [
    { ID: 'bk-0001', Priority: 'Now', 'Book by': '2027-02-01', What: 'Return flights', For: '10 to 14 Apr', 'Item IDs': 'it-0001 it-0009', Booked: 'FALSE', 'Cost total': '200000', Currency: 'JPY', ...by },
    { ID: 'bk-0002', Priority: 'Early Jan', 'Book by': '2027-03-15', What: 'Tea ceremony', For: 'Mon 12 Apr', 'Item IDs': 'it-0005', Booked: 'FALSE', 'Cost total': '12000', Currency: 'JPY', ...by },
    { ID: 'bk-0003', Priority: 'Now', 'Book by': '2027-03-01', What: 'Hotel Kyoto Sample', For: '11 to 12 Apr', Booked: 'FALSE', 'Cost total': '50000', Currency: 'JPY', ...by },
    { ID: 'bk-0004', Priority: 'Now', 'Book by': '2027-03-01', What: 'Hakone Ryokan Sample', For: '13 Apr', Booked: 'FALSE', 'Cost total': '60000', Currency: 'JPY', ...by },
    { ID: 'bk-0005', Priority: 'Watch', 'Book by': '2027-03-20', What: 'Rail passes', For: 'Whole trip', Booked: 'FALSE', 'Cost total': '30000', Currency: 'JPY', ...by },
  ]),
  Stays: table('Stays', [
    { ID: 'st-0001', Base: 'Kyoto', 'Check-in': '2027-04-11', 'Check-out': '2027-04-13', Place: 'Hotel Kyoto Sample', Type: 'Value', Pick: 'Pick', 'Price per night': '25000', Total: '50000', Currency: 'JPY', Why: 'Walk to Gion.', Address: '1 Sample Street, Kyoto', 'Booking ID': 'bk-0003', ...by },
    { ID: 'st-0002', Base: 'Kyoto', 'Check-in': '2027-04-11', 'Check-out': '2027-04-13', Place: 'Backup Inn', Type: 'Value', Pick: 'Backup', 'Price per night': '20000', Total: '40000', Currency: 'JPY', ...by },
    { ID: 'st-0003', Base: 'Hakone', 'Check-in': '2027-04-13', 'Check-out': '2027-04-14', Place: 'Hakone Ryokan Sample', Type: 'Splurge', Pick: 'Pick', 'Price per night': '60000', Total: '60000', Currency: 'JPY', Why: 'Private onsen.', 'Booking ID': 'bk-0004', ...by },
  ]),
  Flights: table('Flights', [
    { ID: 'fl-0001', 'Flight number': 'ZZ101', Airline: 'Zed Air', From: 'SEA', To: 'KIX', Depart: '2027-04-10 22:30', Arrive: '2027-04-11 13:30', 'Booking ID': 'bk-0001', ...by },
    { ID: 'fl-0002', 'Flight number': 'ZZ102', Airline: 'Zed Air', From: 'HND', To: 'SEA', Depart: '2027-04-14 17:00', Arrive: '2027-04-14 09:30', 'Booking ID': 'bk-0001', ...by },
  ]),
  Expenses: table('Expenses', [
    { ID: 'ex-0001', Date: '2027-04-11', Description: 'Nishiki snacks', Category: 'Food', Amount: '3000', Currency: 'JPY', 'Paid by': 'Alex', 'Item ID': 'it-0003', ...by },
  ]),
  Checklist: table('Checklist', [
    { ID: 'ck-0001', Category: 'Documents', Due: '2027-03-01', Task: 'Passports valid', Done: 'TRUE', ...by },
    { ID: 'ck-0002', Category: 'Packing', Task: 'Slip-on shoes', Done: 'FALSE', Notes: 'Temples mean many stops.', ...by },
    { ID: 'ck-0003', Category: 'Packing', Task: 'Rain jacket', For: 'Alex', Count: '1', Group: 'Cold and mountain', 'To buy': 'TRUE', Notes: 'Hakone showers', Done: 'FALSE', ...by },
    { ID: 'ck-0004', Category: 'Packing', Task: 'Quick-dry tees', For: 'Alex', Count: '4', Group: 'Warm days', Notes: 'One wash on the way', Done: 'FALSE', ...by },
    { ID: 'ck-0005', Category: 'Packing', Task: 'Type A adapter', Count: '2', Group: 'Gear', Done: 'FALSE', ...by },
  ]),
  Wishlist: table('Wishlist', [
    { ID: 'wi-0001', Wish: 'Tea ceremony', Priority: 'Must', 'In plan': 'In plan', 'Item IDs': 'it-0005', 'Where and why': 'Day 2', ...by },
    { ID: 'wi-0002', Wish: 'Skydiving', Priority: 'Skip', 'In plan': 'Skip', ...by },
  ]),
  Places: table('Places', [
    { ID: 'pl-kix', Name: 'Kansai Airport', Lat: '34.4347', Lng: '135.2441', Kind: 'Airport', Source: 'Sample', Checked: 'TRUE', ...by },
    { ID: 'pl-gion', Name: 'Gion', Lat: '35.0037', Lng: '135.7788', Kind: 'Town', Source: 'Sample', Checked: 'FALSE', ...by },
    { ID: 'pl-fushimi', Name: 'Fushimi Inari', Lat: '34.9671', Lng: '135.7727', Kind: 'Sight', Source: 'Sample', Checked: 'TRUE', ...by },
    { ID: 'pl-hakone', Name: 'Hakone', Lat: '35.2324', Lng: '139.1069', Kind: 'Town', Source: 'Sample', Checked: 'FALSE', ...by },
  ]),
  Outfits: table('Outfits', [
    { ID: 'of-0001', Day: 'Day 2', Who: 'Alex', Pieces: 'Grey hoodie | Trail runners', Notes: 'Cool under the trees at 8 AM, about 10°C.', ...by },
  ]),
  Documents: table('Documents', [
    { ID: 'dc-0001', Title: 'Hotel Kyoto confirmation', Kind: 'Confirmation', Link: 'https://example.com/hotel-kyoto-confirmation', 'Linked to': 'bk-0003', ...by },
  ]),
  Overview: [['Budget'], ['Item', 'JPY'], ['Total', '¥386,000']],
})
