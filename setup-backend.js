// ONE-TIME SETUP: tell this project where the Bundesliga backend is and its key. It tests the connection and saves the address and
// key in laliga-sync.json (kept out of GitHub by .gitignore). Run it with:  bash run.sh setup
// (The file keeps its old name so the code that reads it did not have to change.)
const path = require('node:path');
const readline = require('node:readline');
const { loadSyncConfig, saveSyncConfig, defaultPaths } = require('./automation/sync/syncFiles');

const ask = (question) => new Promise((resolve) => { const terminal = readline.createInterface({ input: process.stdin, output: process.stdout }); terminal.question(question, (answer) => { terminal.close(); resolve(answer.trim()); }); });

async function call(url, key, pathName) {
  try {
    const response = await fetch(`${url}${pathName}`, { headers: key ? { 'x-sync-key': key } : {}, signal: AbortSignal.timeout(80000) });
    return response.status;
  } catch (error) { return `no answer (${error.message})`; }
}

async function main() {
  const file = defaultPaths(__dirname).configFile;
  const saved = loadSyncConfig({ env: {}, file });
  const url = (await ask(`Backend address (for example https://your-backend.onrender.com)${saved.url ? ` [${saved.url}]` : ''}: `) || saved.url).replace(/\/+$/, '');
  const key = (await ask(`Sync key (the BUNDESLIGA_SYNC_KEY set on the backend)${saved.key ? ' [keep the saved one: press Enter]' : ''}: `)) || saved.key;
  if (!/^https?:\/\//i.test(url)) { console.log('That is not an address. Nothing saved.'); process.exit(1); }
  console.log('\nTesting (a sleeping free-tier backend can take up to a minute to wake)...');
  const wake = await call(url, '', '/bundesliga/wake');
  console.log(`  /bundesliga/wake   -> ${wake}   ${wake === 200 ? 'OK, the Bundesliga part of the backend is there' : 'PROBLEM: is the Bundesliga backend update deployed?'}`);
  const auth = await call(url, key, '/bundesliga/results');
  console.log(`  /bundesliga/results with the key -> ${auth}   ${auth === 200 ? 'OK, the key works' : auth === 401 ? 'PROBLEM: the key is wrong' : auth === 503 ? 'PROBLEM: no key is set on the backend yet' : 'PROBLEM: see the number above'}`);
  saveSyncConfig(file, { url, key, mode: 'round' });
  console.log(`\nSaved in ${path.relative(process.cwd(), file) || file}.`);
}
main().catch((error) => { console.error(error.message); process.exit(1); });
