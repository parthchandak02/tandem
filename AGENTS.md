# Agent notes

Design rules, screen checks, and deploy rules live in CLAUDE.md. The sample seed and database backup are below.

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
