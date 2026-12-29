# Sofilytics

A betting tracker that runs on your own computer. It keeps every bet in one SQLite file, settles it, and shows what works and what doesn't.
Everything stays on your machine unless you choose to publish a view-only copy.

![Overview with the profit line](docs/overview.jpg)

Scrolling rides along the line, past your best and worst days:

![The ride along the profit line](docs/ride.jpg)

| Analytics | Bets |
| --- | --- |
| ![Analytics](docs/analytics.jpg) | ![Bets](docs/bets.jpg) |

All numbers in the pictures are made-up demo data.

## What it does

- **Overview** with a scroll-driven 3D profit line, a profit calendar, and the key figures for any period or filter.
- **Analytics**: profit, ROI, win rate, drawdown and streaks, split by bookmaker, sport, market, league, odds range, weekday and more.
- **Bets**: singles, accumulators, system bets, lay bets, free bets, half wins and cash-outs, with bulk editing and export.
- **Bankrolls**: deposits, withdrawals, transfers and costs in several currencies. The balance is always explained line by line.
- **Import** from a Bet-Analytix export or any other CSV. You see every row before it is saved, and importing the same file twice adds nothing.
- **Czech to English**: markets and picks from Czech bookmakers are stored under one set of English names, and football leagues are worked out from the clubs.
- **Hedge calculator** for backing or laying the other side.
- **View-only copy** for your phone, free on Cloudflare Pages.

## Run it

Needs [Node.js](https://nodejs.org) 24 or newer.

    npm install
    npm run build
    npm start

Then open http://localhost:4310 and create an account. It exists only in your own database. **Load demo data** fills the app with
356 made-up bets, and one click removes them again.

## How it is built

- Next.js, React, TypeScript and Tailwind CSS, with Recharts for the charts and Three.js for the profit line.
- SQLite through Node's built-in `node:sqlite`, with no ORM and no database server.
- Money is stored in whole hellers and cents, and odds in ten-thousandths, so totals never drift.
- All settlement and statistics are in `src/lib/engine`, with no database or interface code, and are covered by tests.
- The view-only copy has no server at all. The browser downloads the database and runs the same queries on it with SQLite compiled to WebAssembly.
  `online/shims` replaces the few files that need a server.

## The view-only copy

    npm run online            # puts it on Cloudflare Pages
    npm run online:preview    # shows it only on this computer

The first run asks for a Cloudflare sign-in and a name for the address. After that the app uploads changes by itself while it is running.
The copy has no password, so anyone with the address can see the bets in it. Your email, password, ticket numbers and notes are left out.

## Your data

Everything is in `data/tracker.db`, which git ignores. **Settings > Download backup** saves a copy.

| Variable | Meaning |
| --- | --- |
| `TRACKER_DB` | another database file |
| `TRACKER_ALLOWED_HOSTS` | extra host names, comma separated. By default only localhost is answered |

## How the numbers are defined

- **Turnover**: money risked on settled bets. A free bet adds nothing, a lay bet adds its liability, a void bet adds its stake.
- **ROI**: net profit / turnover, also called yield.
- **Win rate**: wins / (wins + losses). Half wins and half losses count, voids don't.
- **CLV**: odds taken / closing odds - 1, or closing / taken - 1 for lay bets. The bookmaker's margin is not removed.
- **Profit** never includes deposits, withdrawals, transfers or costs.

## Limits

- One exchange rate per currency is used for all dates.
- Closing odds have to be entered or imported. There is no odds feed.
- My own copy also reads my bookmaker accounts directly. That reader isn't included here, so the app hides its Sync buttons.
- Tested on macOS only.

## Tests

    npm test
    npm run typecheck
    npm run lint
