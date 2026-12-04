# Catalogue D: Bundesliga odds collector

Reads the **HT/FT odds** of the Bundesliga ("Kings Bundliga", 34 rounds) and sends them to the Bundesliga backend. It never bets, types or logs in. It reads only the HT/FT market, and for each team the odds of **1X** (leads at half-time, draw at full time): `1/X` when the team plays at home, `2/X` when away.

For each team the **percentile** is the average of the highest quarter of its 34 odds (the 9 biggest). The backend keeps that small table; Catalogue C downloads it.

## How it works
It opens the Bundesliga page and stays there, looking every 15 seconds. The page shows 4 rounds ahead and a new round comes every 1.5 minutes, so each new round is read at once. If the league is mid-season it waits until week 1 is on screen, then records weeks 1 to 34 (about 51 minutes), sends the season to the backend (it replaces the previous one) and stops.

## Commands (run from this folder)
| Command | What it does |
|---|---|
| `bash run.sh setup` | one time: backend address and key |
| `bash run.sh probe` | **run this first**: reads one fixture's HT/FT odds, prints what the site shows and how long it takes |
| `bash run.sh odds` | collects a whole season, uploads, stops |
| `bash run.sh once` | one look, then stop |
| `bash run.sh headed` | like odds, with the browser window visible |
| `bash run.sh test` | automatic tests |

Needs Node.js 18+ and `npm install` once (Playwright, then `npx playwright install chromium`).
