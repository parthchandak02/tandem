# Agent notes

Design rules, screen checks, and deploy rules live in CLAUDE.md. The database backup is below.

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
