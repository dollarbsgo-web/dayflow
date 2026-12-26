# DAYFLOW

A private, offline-first planner for one person: tasks, calendar, time tracking, focus sessions, habits, goals, notes, reflections, important dates and statistics. No account and no server. Everything is stored in your browser on your device.

## Run it

Needs Node.js 22.12 or newer.

```bash
npm install
```

```bash
npm run dev
```

Open the address it prints.

## Build it

```bash
npm run build
```

`dist/` is a static site. Put it on any static web host. Installing the app, opening it offline and system notifications need HTTPS (or `localhost`).

To try the built version on this computer:

```bash
npm run preview
```

To make one self-contained HTML file in `dist-single/` (no offline install or system notifications):

```bash
npm run build:single
```

## Install it on a phone

Open the hosted address, then:

- Android (Chrome): menu, **Install app** or **Add to Home screen**
- iPhone (Safari): Share, **Add to Home Screen**

## Tests

```bash
npm test
```

```bash
npm run test:e2e
```

```bash
npm run test:layout
```

`test` covers dates, recurrence, streaks, timers, statistics and backups. The other two need a build first, plus Playwright with Chromium available to Node (for example a global install). `test:layout` opens every page at several sizes, themes and languages and saves screenshots in `e2e/shots/`. Its sample data is never part of the app.

## Where things are

| Folder | Contents |
| --- | --- |
| `src/data` | Database, records, timers, habits, statistics, reminders, backup |
| `src/lib` | Dates, recurrence, translations, PDF, device features |
| `src/ui` | Shared controls, charts, icons, navigation |
| `src/pages` | One file per screen, plus forms |
| `public` | App manifest, offline worker, icons |

To change the database layout, add a step to `MIGRATIONS` in `src/data/db.ts`. Bangla text is in `src/lib/bn.ts`, keyed by the English text.

## Good to know

- Data belongs to one browser on one device. Clearing site data erases it, so export a backup from Settings now and then.
- Reminders ring while the app is open or still running in the background. A web app without a server cannot ring once it is fully closed; missed reminders appear in Notifications when you next open it.
- Timers and focus sessions use saved start times, so they stay correct after a reload or restart.
- Focus time and tracked time are counted separately, so an hour is never added twice.
