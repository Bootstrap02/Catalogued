const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { LEAGUES, NAMES, resolveLeagues } = require('./leagues');
const { OPTIONS, BY_ID, SELECTION_LIST, optionsHit, oddsFor } = require('./options');
const { topQuarterAverage } = require('./percentile');
const { teamOptionOdds } = require('./rulesEngine');
const { planVisit } = require('./oddsCycle');
const { createOddsStore } = require('./oddsStore');
const { createOddsHunter, completeWeeks } = require('./oddsHunter');
const { percentilesFrom } = require('./oddsTransfer');
const { GROUPS } = require('./oddsPage');

const [league] = resolveLeagues('bundesliga');
const tempDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'odds-'));

function fakeReader(weeksNow) {
  const fixturesOf = (lg, week) => Array.from({ length: lg.perRound }, (_, i) => {
    const odds = {};
    for (const [group, labels] of Object.entries(SELECTION_LIST)) { odds[group] = {}; labels.forEach((label, j) => { odds[group][label] = 10 + week + i + j; }); }
    return { week, home: lg.teams[2 * i], away: lg.teams[2 * i + 1], odds };
  });
  return { weeksNow, async peekWeeks() { return this.weeksNow; }, async readOdds(lg, weeks) { return weeks.flatMap((week) => fixturesOf(lg, week)); } };
}

test('the only league is the Bundesliga (18 teams, 34 rounds of 9) and the only option is HT/FT 1X, read from the HT/FT market only', () => {
  assert.equal(LEAGUES.length, 1);
  assert.deepEqual([league.key, league.teams.length, league.weeks, league.perRound], ['bundesliga', 18, 34, 9]);
  for (const team of league.teams) assert.ok(NAMES.bundesliga[team]);
  assert.deepEqual(OPTIONS.map((option) => option.id), ['HTFT_1X']);
  assert.deepEqual(Object.keys(SELECTION_LIST), ['HTFT']);
  assert.deepEqual(GROUPS.map((spec) => spec.group), ['HTFT'], 'the page reader opens only the HT/FT market');
  assert.deepEqual(optionsHit({ ht: [1, 0], ft: [2, 2] }, 'HOME'), ['HTFT_1X']);
  assert.deepEqual(optionsHit({ ht: [0, 1], ft: [2, 2] }, 'AWAY'), ['HTFT_1X']);
  assert.deepEqual(optionsHit({ ht: [0, 1], ft: [2, 2] }, 'HOME'), []);
  assert.equal(BY_ID.HTFT_1X.selection('HOME'), '1/X');
  assert.equal(oddsFor('HTFT_1X', { HTFT: { '1/X': 13.7, '2/X': 16.2 } }, 'AWAY'), 16.2);
});

test('odds records become each team\'s 1X odds: 1/X when the team is at home, 2/X when it is away; the percentile is the 9 biggest of 34', () => {
  const records = [];
  const add = (week, home, away, sel, odd) => records.push({ week, home, away, group: 'HTFT', sel, odd });
  add(1, 'BVB', 'BMU', '1/X', 13.7); add(1, 'BVB', 'BMU', '2/X', 15.1);
  add(2, 'BMU', 'BVB', '1/X', 14.4); add(2, 'BMU', 'BVB', '2/X', 12.2);
  const teams = teamOptionOdds(records);
  assert.deepEqual(teams.BVB.HTFT_1X, [13.7, 12.2]);
  assert.deepEqual(teams.BMU.HTFT_1X, [15.1, 14.4]);
  const odds = Array.from({ length: 34 }, (_, i) => i + 1);   // 1..34: the 9 biggest are 26..34, average 30
  assert.equal(topQuarterAverage(odds), 30);
  assert.deepEqual(percentilesFrom({ BVB: { HTFT_1X: odds }, BMU: { HTFT_1X: odds.slice(0, 10) } }, league), { BVB: { HTFT_1X: 30 } }, 'a half-read season gives no percentile');
});

test('the hunter runs a whole cycle with a fake page: waits for week 1, collects, finishes once at week 34', async () => {
  const short = { ...league, weeks: 3 };
  const store = createOddsStore({ dir: tempDir(), league: short });
  const reader = fakeReader([2, 3]);
  let clock = new Date('2026-12-04T10:00:00Z');
  const messages = [];
  const hunter = createOddsHunter({ league: short, store, reader, now: () => clock, log: (m) => messages.push(m) });
  assert.equal((await hunter.visit()).status, 'waiting');
  reader.weeksNow = [34, 1, 2];
  clock = new Date('2026-12-04T10:02:00Z');
  const second = await hunter.visit();
  assert.deepEqual([second.status, second.recorded], ['collecting', 2]);
  reader.weeksNow = [2, 3, 4];
  clock = new Date('2026-12-04T10:05:00Z');
  assert.equal((await hunter.visit()).justFinished, true);
  assert.deepEqual(store.loadState().recorded, [1, 2, 3]);
  assert.equal(store.latestCompleteRecords().length, 3 * league.perRound * 2, '3 weeks x 9 fixtures x the 2 HT/FT selections');
  assert.ok(messages.some((m) => /CYCLE COMPLETE/.test(m)));
  assert.equal(planVisit({ status: 'done' }, { weeksOnScreen: [1], now: clock, totalWeeks: 34 }).note, 'this league is finished');
});

test('a week with a missing HT/FT selection is not stored (it is tried again next visit)', async () => {
  const fixtures = await fakeReader([1]).readOdds(league, [1]);
  assert.deepEqual(completeWeeks(fixtures, league), [1]);
  delete fixtures[0].odds.HTFT['2/X'];
  assert.deepEqual(completeWeeks(fixtures, league), []);
});
