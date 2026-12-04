// CATALOGUEA ODDS COLLECTOR. It reads the odds of every team in the four BetKing virtual leagues, sends them to the shared
// database (the backend), and STOPS. A one-day job that you start by hand, at any time, on YOUR OWN computer.
// It never bets, never types, never logs in. It does NOT record results or send signals (that is the results recorder).
//
//   node odds-run.js                      all four leagues (epl, laliga, seriea, champions), until every one has its whole season of odds; then it uploads and stops
//   node odds-run.js --league epl,laliga  only some leagues
//   node odds-run.js --odds-probe         read ONE fixture's HT/FT odds, print what the site shows and
//                                         how long it takes, then stop.  RUN THIS FIRST.
//   node odds-run.js --upload-only        send odds that are saved here but were never uploaded, then stop
//   node odds-run.js --once               one look at every league, then stop (a quick check; collects nothing useful)
//   node odds-run.js --headed             show the browser windows (default: no windows, so every tab stays awake)
//   node odds-run.js --account other      use another saved browser profile (default: "odds", never logged in)
//   node odds-run.js --no-sync            keep the odds on this computer only (nothing is uploaded)
//
// What it does, for each league (all four at the same time, each in its own tab):
//  * it goes to the league's page and STAYS there, looking every 20 seconds. The page shows 4 rounds ahead and a
//    new round comes in every 3 minutes: each new round is read at once, as soon as it appears.
//  * if the league is in the middle of a season it WAITS until week 1 is on screen (you can start it at any time), then records
//    every new round until it has weeks 1..38 (Kings Champions 1..35). A season is 114 minutes (Champions 105), so after week 1 it
//    takes about 2 hours.
//  * the odds are kept on this computer while collecting. When a league is COMPLETE they are sent to the database, where they
//    OVERWRITE that league's previous cycle. When all leagues are done the program stops.
// Records: automation/artifacts/observer/<league>/odds.ndjson, odds-state.json     Log: odds.log

process.env.AUTOMATION_MODE = 'betking-live';
const fs = require('node:fs');
const path = require('node:path');
const { createBetKingLiveConfig } = require('./automation/betkingLiveConfig');
const { resolveLeagues } = require('./automation/observer/leagues');
const { createOddsStore } = require('./automation/observer/oddsStore');
const { createOddsHunter } = require('./automation/observer/oddsHunter');
const { createOddsPageReader } = require('./automation/observer/oddsPage');
const { createOddsUploader } = require('./automation/observer/oddsTransfer');
const { createMarketFlow } = require('./automation/sportsbook/betkingMarketFlow');
const { argValue, sleep, createLog, loadBackend, createAnnouncer, launchBrowser, listUrlFor } = require('./automation/observer/runtime');

async function main() {
  const argv = process.argv;
  const config = createBetKingLiveConfig(process.env);
  const once = argv.includes('--once');
  const uploadOnly = argv.includes('--upload-only');
  const account = (argValue(argv, '--account') || 'odds').replace(/[^a-z0-9_-]/gi, '');
  const headless = !(argv.includes('--headed') || process.env.ODDS_HEADLESS === 'no');
  const leagues = resolveLeagues(argValue(argv, '--league') || process.env.OBSERVER_LEAGUES);
  if (!leagues.length) { console.error('No such league. Use: epl, laliga, seriea, champions'); process.exit(1); }
  const parallel = Math.max(1, Number(process.env.ODDS_PARALLEL) || leagues.length);   // leagues read at the same moment

  const dir = path.join(__dirname, 'automation', 'artifacts', 'observer');
  const evidenceDir = path.join(dir, 'evidence');
  fs.mkdirSync(evidenceDir, { recursive: true });
  const log = createLog(dir, 'odds');
  const projectName = process.env.LALIGA_PROJECT_NAME || 'Cataloguea Odds Collector';
  const backend = loadBackend(__dirname, argv);
  const announce = createAnnouncer({ backend, projectName, account, log });
  if (!backend) log('No backend is set up (npm run laliga:sync-setup): the odds stay on this computer and the recorder cannot receive them.');

  // stores and uploaders do not need the browser, so anything left over from an earlier run is sent first
  const stores = Object.fromEntries(leagues.map((league) => [league.key, createOddsStore({ dir, league })]));
  const uploaders = Object.fromEntries(leagues.map((league) => [league.key, backend ? createOddsUploader({ url: backend.url, key: backend.key, league, store: stores[league.key], log }) : null]));
  async function uploadAll() {
    let ok = true;
    for (const league of leagues) {
      const uploader = uploaders[league.key];
      if (!uploader) continue;
      try { const result = await uploader.sync(); if (!result.ok) ok = false; } catch (error) { ok = false; log(`  [upload ${league.key}] ${String(error.message).split('\n')[0]}`); }
    }
    return ok;
  }
  await uploadAll();
  if (uploadOnly) { log('Upload-only run finished.'); process.exit(0); }

  const { context, profileDir } = await launchBrowser({ config, account, headless });
  const listUrl = listUrlFor(config);
  const saveEvidence = async (name, text) => { try { fs.writeFileSync(path.join(evidenceDir, `${name}.txt`), `${text}\n`); } catch (error) { /* evidence only */ } };

  // one tab, one flow, one reader and one hunter per league: the leagues never wait for each other
  const workers = {};
  async function worker(league) {
    if (workers[league.key]) return workers[league.key];
    const page = await context.newPage();
    await page.goto(listUrl, { waitUntil: 'domcontentloaded', timeout: 45000 }).catch((error) => log(`  [odds ${league.key}] tab load problem: ${error.message}`));
    await sleep(2500);
    const flow = createMarketFlow({ page, config });
    const reader = createOddsPageReader({ page, flow, log, evidence: saveEvidence });
    const store = stores[league.key];
    const hunter = createOddsHunter({
      league, store, reader, log,
      onFinished: ({ cycleId, recorded, missing, partial }) => store.saveState({ ...store.loadState(), cycleInfo: { ...(store.loadState().cycleInfo || {}), [cycleId]: { recorded, missing: missing || [], partial: Boolean(partial) } } }),
    });
    const begun = hunter.begin();
    if (begun.resumed) log(`  [odds ${league.key}] carrying on a cycle started a short while ago (${begun.recorded.length} weeks already recorded).`);
    workers[league.key] = { page, reader, store, hunter };
    return workers[league.key];
  }

  // at most `parallel` leagues read at the same moment
  let running = 0;
  const waiting = [];
  const acquire = async () => { if (running >= parallel) await new Promise((resolve) => waiting.push(resolve)); running += 1; };
  const release = () => { running -= 1; const next = waiting.shift(); if (next) next(); };

  let stopping = false;
  process.on('SIGINT', () => { if (stopping) process.exit(130); stopping = true; log('\nStop requested: the visits in hand are finished first (Ctrl-C again to stop at once). What was collected stays saved here.'); });

  if (argv.includes('--odds-probe')) {
    for (const league of leagues) {
      try {
        const w = await worker(league);
        const probe = await w.reader.probe(league);
        console.log(JSON.stringify(probe, null, 2));
        fs.writeFileSync(path.join(evidenceDir, `odds-probe-${league.key}.json`), `${JSON.stringify(probe, null, 2)}\n`);
      } catch (error) { console.log(`[probe ${league.key}] failed: ${error.message}`); }
    }
    console.log(`\nProbe done. Send me the files in ${evidenceDir} (odds-probe-*.json): they show the real labels and how long each round takes to read.`);
    await context.close().catch(() => {});
    process.exit(0);
  }

  // returns 'done' when this league has its whole season of odds
  async function visit(league) {
    const w = await worker(league);
    for (let attempt = 1; attempt <= 2 && !stopping; attempt += 1) {
      try {
        await w.page.bringToFront().catch(() => {});
        const result = await w.hunter.visit();
        return result.status;
      } catch (error) {
        log(`  [odds ${league.key}] problem: ${String(error.message).split('\n')[0]}. Waiting 10 seconds, reloading the tab, trying again (${attempt}/2).`);
        try { await saveEvidence(`odds-failed-${league.key}`, `${error.message}\n${(await w.page.evaluate(() => document.body.innerText || '').catch(() => '')).slice(0, 3000)}`); } catch (ignored) { /* evidence only */ }
        await sleep(10000);
        await w.page.goto(listUrl, { waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => {});
        await sleep(2500);
      }
    }
    return 'trying';
  }

  const finished = new Set();
  async function loop(league) {
    while (!stopping) {
      let status;
      await acquire();
      try { status = await visit(league); } finally { release(); }
      if (status === 'done') {
        finished.add(league.key);
        log(`  [odds ${league.key}] FINISHED (${finished.size}/${leagues.length} leagues). ${uploaders[league.key] ? 'Sending its odds to the database.' : ''}`);
        if (uploaders[league.key]) await uploaders[league.key].sync().catch(() => {});
        const w = workers[league.key];
        if (w) await w.page.close().catch(() => {});   // a finished league's tab is not needed any more
        return;
      }
      if (once) return;
      for (let waited = 0; waited < league.watchEverySec * 1000 && !stopping; waited += 1000) await sleep(1000);
    }
  }

  log(`Odds collector started (${profileDir}${headless ? ', no windows' : ''}). Staying on the pages: ${leagues.map((league) => `${league.key} looks every ${league.watchEverySec}s`).join(', ')}. It stops by itself when every league has its season.`);
  void announce('started', { message: `Collecting odds: ${leagues.map((league) => league.key).join(', ')}.` });
  const endNote = { status: 'STOPPED', message: '' };
  let exitCode = 0;
  try {
    await Promise.all(leagues.map((league) => loop(league)));
    if (!once && !stopping) {
      // every league is done: make sure everything really reached the database, then stop
      let sent = await uploadAll();
      for (let attempt = 1; !sent && attempt <= 5; attempt += 1) {
        log(`  The database did not take everything yet. Trying again in 30 seconds (${attempt}/5).`);
        await sleep(30000);
        sent = await uploadAll();
      }
      if (backend && !sent) { exitCode = 3; Object.assign(endNote, { status: 'NOT UPLOADED', message: 'All odds are saved on this computer but could not be sent. Run: node odds-run.js --upload-only' }); log(`\n${endNote.message}`); }
      else { Object.assign(endNote, { status: 'DONE', message: backend ? 'All odds were collected and sent to the database.' : 'All odds were collected (kept on this computer: no backend set up).' }); log(`\n${endNote.message}`); }
    }
  } catch (error) {
    exitCode = 1;
    Object.assign(endNote, { status: 'ERROR', message: error.message });
    console.error(`\nSTOPPED by an error: ${error.message}`);
  } finally {
    await context.close().catch(() => {});
    log(once ? 'Done: one look at every league.' : 'Odds collector stopped.');
    await announce('ended', { status: endNote.status, message: endNote.message }).catch(() => {});
  }
  process.exit(exitCode);
}

main().catch((error) => { console.error(`Odds collector could not start: ${error.message}`); process.exit(1); });
