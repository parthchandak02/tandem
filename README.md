# Tandem

A trip app for two people. One shared plan you read on a phone at a trailhead and edit on a
laptop at home: days on a timeline, stays and flights, what still needs booking, money, packing
and an offline map. It keeps working with no signal and syncs both phones when it's back.

Tandem also runs an MCP connector, so Claude can read and edit the trip for you.

## Run it

Needs Node 22.5 or newer.

```sh
npm ci
npm run dev
```

`npm run dev` loads a made-up sample trip (Kyoto and Hakone, travellers Alex and Sam) into a
local SQLite file under `data/`, then starts the server and the Vite dev server. Open the
address Vite prints.

## Check it

```sh
npm test                      # unit tests
npm run build                 # typecheck and production build
sh scripts/e2e.sh trip        # one browser test against a throwaway server
```

The browser tests live in `e2e/`; pass a file name without `.mjs`.

## Run it for real

```sh
npm run build
npm start
```

The server listens on `127.0.0.1` only. Put a reverse proxy or tunnel with a password in front
of it. Settings go in a git-ignored `.env`; the ones that matter are listed under "Ports and
environment" in [AGENTS.md](AGENTS.md). Set `TANDEM_PUBLIC_URL` to the address people open.

## Where things are

| Folder | What's in it |
|---|---|
| `web/` | The app (React, Tailwind, MapLibre) |
| `server/` | API, sync, view-only copy and MCP connector (Hono, SQLite) |
| `shared/` | Trip format, parsing, time zones and rules used by both |
| `sample/` | The made-up sample trip |
| `tests/`, `e2e/` | Unit tests and browser tests |
| `docs/` | The design system and the original spec |

Real trip data never goes in this repo: it lives in the app's database, outside git.

## Credits

Map data © OpenStreetMap contributors, tiles by Protomaps. Fonts: Inter and Fraunces.
Clothing icons: Nodo Icons and UIX Icons, see [the notices](docs/icon-licences.md).

## Licence

MIT. See [LICENSE](LICENSE).
