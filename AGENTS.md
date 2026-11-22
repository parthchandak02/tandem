# Agent notes

Design rules, screen checks, and deploy rules live in CLAUDE.md. The sample seed and database backup are below.

## Dependencies

New dependency versions must be at least 7 days old (enforced by `min-release-age=7` in `.npmrc`); for a security fix that needs a newer release, install an explicit version with `--min-release-age-exclude=<pkg>` (or `--min-release-age=0`).

## Sample seed

Local runs, `npm run dev`, and `scripts/e2e.sh` need a trip in SQLite. `scripts/seed.ts` loads the fake sample trip from `sample/sample-trip.ts` into `tandem.sqlite`. It replaces only the trip id `sample` and leaves every other trip alone.

### Purpose

The script builds a trip document from the sample raw values, opens `tandem.sqlite` under the data folder, and writes that document as trip `sample`. It creates the data folder when it is missing. A good run prints `Seeded the sample trip` and exits zero.

### Entrypoint

From the repo root:

```
npm run seed
```

That runs `tsx scripts/seed.ts`. These are the same entrypoint:

```
npx tsx scripts/seed.ts
node --import tsx scripts/seed.ts
```

`npm run dev` runs the seed first, then starts the server and Vite. `scripts/e2e.sh` seeds a throwaway data folder before each browser test.

### Folders

- `TANDEM_DATA_DIR` is the folder that holds `tandem.sqlite`. Unset, the script uses `data`.

A trial run sets `TANDEM_DATA_DIR` to an empty folder so it does not touch the real database.

### How to test

`tests/seed.test.ts` runs the script against a temporary folder. It checks that trip `sample` is written, that a second run still leaves only that sample trip, and that AGENTS.md names the entrypoint and data folder.

```
npx vitest run tests/seed.test.ts
```

`npm test` includes that file.

To try it by hand:

```
mkdir -p /tmp/tandem-data
TANDEM_DATA_DIR=/tmp/tandem-data node --import tsx scripts/seed.ts
```

A good run prints `Seeded the sample trip`.

## Database backup

Before a bulk data change, CLAUDE.md says to back the database up to `~/Backups/tandem`. `scripts/backup.ts` is that copy. The app database is the source of truth for the trip, and this script writes a dated file a person can put back later.

### Purpose

The script reads `tandem.sqlite`, writes a new file with SQLite `VACUUM INTO`, then opens that file and counts rows in the `rows` table. It stops with an error when the copy's count does not match the source, or when the copy has no rows. It creates the backup folder as mode 700 and sets the copy to mode 600. It lists files named `tandem-*.sqlite`, sorts those names, and deletes every name past the last 30. Dated names sort in date order, so that leaves the 30 latest dates. A second run on the same UTC day replaces that day's file. The source database is opened read-only.

### Entrypoint

From the repo root, one shot, then the process exits:

```
node --import tsx scripts/backup.ts
```

`package.json` has no script for it. `npx tsx scripts/backup.ts` is the same entrypoint.

### Folders

- `TANDEM_DATA_DIR` is the folder that holds `tandem.sqlite`. Unset, the script uses `data`.
- `TANDEM_BACKUP_DIR` is where the copies go. Unset, the script uses `~/Backups/tandem`.

The file name is `tandem-YYYY-MM-DD.sqlite`. The date is UTC.

The script writes and deletes files in the backup folder. A trial run sets `TANDEM_BACKUP_DIR` to an empty folder so it does not touch the real copies.

Nothing in this repo starts the script on a timer. A nightly run is the same command, called from outside the repo. The script's own comment describes that copy as the nightly one.

### How to test

`tests/backup.test.ts` runs the script against temporary folders. It checks that the copy has the same row count and mode 600, that a 31st file drops the oldest name, and that a database with no rows exits with `backup check failed`.

```
npx vitest run tests/backup.test.ts
```

`npm test` includes that file.

To try it by hand:

```
mkdir -p /tmp/tandem-data /tmp/tandem-backups
TANDEM_DATA_DIR=/tmp/tandem-data npx tsx scripts/seed.ts
TANDEM_DATA_DIR=/tmp/tandem-data TANDEM_BACKUP_DIR=/tmp/tandem-backups node --import tsx scripts/backup.ts
```

A good run prints `backed up <n> rows to <path>`. A bad copy prints `backup check failed` and exits non-zero.

## Trip import

`scripts/import-trip.ts` loads a trip JSON file into SQLite, replacing that trip id. Use it when a trip exists as a JSON export (sheet style) and needs to land in the app database. It is not the sample seed: seed always writes trip id `sample` from `sample/sample-trip.ts`.

### Purpose

The script reads the JSON file, builds settings from the `Trip` key/value pairs, builds each data tab from object rows, and writes them with `Store.putTrip`. It then parses the trip, prints a short summary (days, items, bookings, budget), and prints each validation problem. With `--drop-sample` it also deletes trip id `sample` after the write. A good run exits zero even when validation prints errors. Missing file path or trip id throws `usage: import-trip.ts <trip.json> <tripId>` and exits non-zero.

### Entrypoint

From the repo root:

```
node --import tsx scripts/import-trip.ts <trip.json> <tripId>
```

`npx tsx scripts/import-trip.ts <trip.json> <tripId>` is the same entrypoint. Optional flag `--drop-sample` may sit after the trip id. `package.json` has no npm script for it.

### File shape

The JSON object has:

- `Trip`: an array of `[key, value]` pairs (name, travellers, dates, currencies, and the rest). Keys are lower-cased for storage.
- One optional array per data tab (`Days`, `Itinerary`, `Bookings`, and so on). Each row is an object whose keys are column names (`ID`, `Day`, `What`, …). Booleans become `TRUE` or `FALSE`; other values become strings. Missing tabs become empty.

### Folders

- `TANDEM_DATA_DIR` is the folder that holds `tandem.sqlite`. Unset, the script uses `data`.

A trial run sets `TANDEM_DATA_DIR` to an empty folder so it does not touch the real database.

### How to test

`tests/import-trip.test.ts` runs the script against a temporary folder. It checks that the named trip is written, that `--drop-sample` removes the sample trip, that a missing argument exits with usage, and that AGENTS.md names the entrypoint and data folder.

```
npx vitest run tests/import-trip.test.ts
```

`npm test` includes that file.

To try it by hand:

```
mkdir -p /tmp/tandem-import
# write a trip.json with Trip pairs and tab row objects, then:
TANDEM_DATA_DIR=/tmp/tandem-import node --import tsx scripts/import-trip.ts /tmp/tandem-import/trip.json demo
```

A good run prints a line like `Import Demo: 3 days, 0 items, 1 bookings`, then a budget line, then any validation lines.

## App icons

`scripts/icons.mjs` draws every app icon from one SVG scene (two peaks, a sun, and two travellers on a trail) and writes the files the PWA and phone home screens use. Run it when the art changes, not on every deploy. The picture fills the square because iPhone and Android cut their own corners.

### Purpose

The script writes a rounded `public/icon.svg`, then opens Chromium through Playwright and screenshots PNG sizes into `public/`. It builds `public/favicon.ico` from a 48 px PNG by wrapping that PNG in a small ICO header, so no image library is needed. A good run exits zero and leaves those files updated under `public/`.

### Entrypoint

From the repo root:

```
node scripts/icons.mjs
```

`package.json` has no npm script for it. Playwright must be installed (it is a devDependency) and its Chromium browser available.

### Outputs

- `public/icon.svg` (rounded corners)
- `public/apple-touch-icon.png` (180 px)
- `public/icon-192.png` and `public/icon-512.png` (PWA)
- `public/favicon-32.png` and `public/favicon.ico`

A temporary 48 px PNG is written under `/tmp` only while building the favicon, then unused.

`index.html`, `server/view.ts`, and the Vite build read these paths. Changing art without re-running the script leaves phones on the old icons.

### How to test

`tests/icons.test.ts` checks that AGENTS.md names the entrypoint and outputs, that the script lists those public paths, and that the committed icon files exist.

```
npx vitest run tests/icons.test.ts
```

`npm test` includes that file.

To try it by hand:

```
node scripts/icons.mjs
ls -l public/icon.svg public/apple-touch-icon.png public/icon-192.png public/icon-512.png public/favicon-32.png public/favicon.ico
```

A good run exits zero and refreshes those six files. Commit the new binaries when the art change is meant to ship.

## Browser e2e

`scripts/e2e.sh` runs one Playwright browser test against a throwaway server on the sample trip, then stops only that server. Use it before shipping a screen change (CLAUDE.md lists the named checks). It does not touch the real `data/` database or the live system service.

### Purpose

The script picks the Node binary the system service uses (so Playwright and the server match production), refuses to start when its ports are already taken, seeds a temporary data folder with trip `sample`, starts `server/main.ts` with jobs off and an empty connector passphrase, waits until `/api/health` answers, then runs `e2e/<name>.mjs`. On exit it kills that server and deletes the temporary folder. A stale `PLAYWRIGHT_BROWSERS_PATH` that does not hold Chromium is unset so the matching browser under the cache is used. A good run exits zero with the test's own `PASS` lines. If the throwaway server never becomes healthy it prints `Throwaway server on port ... never became healthy` and exits non-zero. If a listed port is already in use it prints that the port is in use and exits non-zero without starting anything.

### Entrypoint

From the repo root:

```
sh scripts/e2e.sh <name>
```

`<name>` is the basename of a file under `e2e/` without `.mjs` (for example `cards`, `view`, `looks`). `package.json` has no npm script for it. Playwright must be installed (it is a devDependency) and its Chromium browser available.

CLAUDE.md asks for these named checks before a screen change ships: `features`, `cards`, `trip`, `offline`, `search`, `optional`, `view`, `tripmode`, `expanded`, `wear`, `nightline`. For design screenshots run `looks` and inspect files under `local/shots/`. Run `view` before deploying so the passwordless view-only copy still works.

### Ports and folders

Defaults (override when those ports are busy):

- `E2E_PORT` (app server): `8896`
- `E2E_VIEW_PORT` (view-only server): `8897`
- `E2E_CONNECTOR_PORT` (connector): `8898`

The temporary data folder is created with `mktemp` and removed on exit. `TANDEM_DATA_DIR` for the throwaway server points only at that folder. Screenshots from some tests land under `local/shots/` (git-ignored).

### How to test

`tests/e2e.test.ts` checks that AGENTS.md names the entrypoint, default ports, and the CLAUDE.md check list, that the script seeds a throwaway folder and runs `e2e/$1.mjs`, and that each named check file exists under `e2e/`.

```
npx vitest run tests/e2e.test.ts
```

`npm test` includes that file.

To try one browser check by hand:

```
sh scripts/e2e.sh cards
```

A good run prints `PASS` lines from the test and exits zero. A busy default port fails fast with a message that the port is in use.

## Deploy

`scripts/deploy.sh` runs the unit tests, builds the client UI, restarts the live server service behind the tunnel, and waits for `/api/health` to answer. Run it only on the host that serves Tandem (not in CI or a throwaway worktree). Before deploying a screen change, run `sh scripts/e2e.sh view` and the screen checks listed in `CLAUDE.md`.

### Purpose

The script changes directory to the repo root, resolves the Node binary used by the system service (via `PlistBuddy` on macOS from `/Library/LaunchDaemons/com.parth.tandem-server.plist` or `~/Library/LaunchAgents/com.parth.tandem-server.plist`, or via `systemctl show` for `tandem-server` falling back to `/usr/local/bin/node` on Linux), puts that binary's directory on `PATH`, and verifies Node is `22.5` or newer. It runs `npm test` and exits immediately on any failure. Before building, it copies current files from `dist/assets/` into `data/old-builds/assets/` (`cp -pn`) so phones still open on an earlier build keep working (`server/main.ts` and `server/view.ts` fall back to `data/old-builds`). It then runs `npm run build`, deletes `data/old-builds/assets/` files older than 30 days, restarts the service (`sudo systemctl restart tandem-server` on Linux or `$HOME/bin/mac-services/restart com.parth.tandem-server` on macOS), and polls `127.0.0.1:8793/api/health` once per second for up to 10 seconds. A good run prints the health response followed by `live` and exits zero; if the server does not come back, it prints `server did not come back` and exits non-zero.

### Entrypoint

From the repo root:

```
sh scripts/deploy.sh
```

`npm run deploy` runs the same command (`package.json` defines `"deploy": "sh scripts/deploy.sh"`).

Requires Node `22.5` or newer, `curl`, and permission to restart `tandem-server` (via `sudo systemctl` on Linux or `launchd` on macOS).

### Folders

- `dist/` receives the new production build from `npm run build`.
- `data/old-builds/assets/` keeps the previous 30 days of files from `dist/assets/` for tabs already open on phones.

### How to test

`tests/deploy.test.ts` checks that `AGENTS.md` records the entrypoint, Node version requirement, old-builds folder, service names, and health check, that `scripts/deploy.sh` passes `sh -n` syntax validation, and that the script keeps its test, asset-preservation, build, restart, and health-check steps in order without restarting a live service.

```
npx vitest run tests/deploy.test.ts
```

`npm test` includes that file.

To verify syntax, tests, and the production build safely without restarting the host service:

```
sh -n scripts/deploy.sh
npm test
npm run build
```

A good check exits zero on all three commands. Do not run `sh scripts/deploy.sh` in a worktree or CI, because it writes `dist/` and `data/old-builds/assets/` and restarts the host's `tandem-server` service.
