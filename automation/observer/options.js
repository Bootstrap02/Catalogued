// THE ONE STAKE OPTION the owner follows now: HT/FT 1X = a team LEADS AT HALF-TIME and the match ends in a DRAW.
// Seen from ONE TEAM's point of view. The option says (a) when a finished match counts as a hit for a team, and (b) which selection of
// the fixture's HT/FT odds holds the odds for that team: "1/X" when the team is home, "2/X" when it is away.
// (The 21 other options, total goals, correct scores and half-time correct scores, were dropped: see the owner's decision of 2026-12-03.)
const flip = (score) => score.split('-').reverse().join('-');

const OPTIONS = [];
const add = (option) => OPTIONS.push(Object.freeze(option));

// HT/FT. Selections on the site are written home/away: 1 = home, X = draw, 2 = away.
add({ id: 'HTFT_1X', group: 'HTFT', label: 'HT/FT 1X (leads at half-time, draw at full time)', hit: (t) => t.ht.diff > 0 && t.ft.diff === 0, selection: (side) => (side === 'HOME' ? '1/X' : '2/X') });

const BY_ID = Object.freeze(Object.fromEntries(OPTIONS.map((option) => [option.id, option])));

// Every selection that has to be read from the page, per market group (home and away views together).
const SELECTIONS = {};
for (const option of OPTIONS) {
  const set = SELECTIONS[option.group] || (SELECTIONS[option.group] = new Set());
  set.add(option.selection('HOME'));
  set.add(option.selection('AWAY'));
}
const SELECTION_LIST = Object.freeze(Object.fromEntries(Object.entries(SELECTIONS).map(([group, set]) => [group, [...set]])));

// One finished match, from one team's side -> the ids of the options that hit
function teamView(match, side) {
  const [htHome, htAway] = match.ht;
  const [ftHome, ftAway] = match.ft;
  const own = side === 'HOME' ? [htHome, ftHome] : [htAway, ftAway];
  const opp = side === 'HOME' ? [htAway, ftAway] : [htHome, ftHome];
  return {
    ht: { own: own[0], opp: opp[0], diff: own[0] - opp[0], total: htHome + htAway },
    ft: { own: own[1], opp: opp[1], diff: own[1] - opp[1], total: ftHome + ftAway },
  };
}
function optionsHit(match, side) {
  const view = teamView(match, side);
  return OPTIONS.filter((option) => option.hit(view)).map((option) => option.id);
}

// The odds of an option for a team in one fixture: fixtureOdds = { HTFT: { '1/X': 13.7 }, CS: { '6-0': 424 }, ... }
function oddsFor(optionId, fixtureOdds, side) {
  const option = BY_ID[optionId];
  const value = fixtureOdds?.[option.group]?.[option.selection(side)];
  return Number.isFinite(value) ? value : null;
}

module.exports = { OPTIONS, BY_ID, SELECTION_LIST, optionsHit, oddsFor, flip, teamView };
