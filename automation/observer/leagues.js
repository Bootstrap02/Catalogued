// The league these projects record: the BUNDESLIGA (the "Kings Bundliga" of BetKing virtual football). 18 teams, 34 rounds of 9 matches.
//   key        short name used in folders, logs and the backend
//   tabLabel   the league's tab on the Scheduled Leagues page (the tab of the league that is OPEN shows its countdown instead of its
//              name, so the tab is also found by its fixed position in the row of five)
//   tabIndex   position of the tab in that row: League 0, Liga 1, Champions 2, Italiano 3, Bundliga 4
//   titleRegex the title of the Results window ("Kings Bundliga"): used to check it is the right league
//   weeks      weeks (rounds) in a season: 34
//   perRound   matches in a round: 9 (18 teams)
//   roundMin   minutes per round: 1.5, so a whole season is about 51 minutes
//   everyMin   how often the Results window is read. It keeps only the LAST 10 ROUNDS = 15 minutes, so a visit every 10 minutes
//              leaves 5 minutes of slack: a visit that fails is retried within minutes
//   watchEverySec how often the odds collector looks at the page. It STAYS on the page and takes each new round as it appears:
//              the page shows 4 rounds ahead = 6 minutes
// The team codes are from the owner's two standings screenshots. They protect the record book: a card whose teams are not this
// league's (the window had not refreshed yet after switching league) is thrown away instead of recorded.
const BUNDESLIGA_TEAMS = ['MNZ', 'BVB', 'BMU', 'FRA', 'LEV', 'MGB', 'HOF', 'STU', 'FRE', 'RBL', 'PAD', 'AUG', 'HSV', 'BRE', 'SCH', 'ELV', 'KOE', 'UBE'];

// Names for the alerts. A few are best guesses from the badges (marked ?): edit them here if one is wrong.
const NAMES = {
  bundesliga: { MNZ: 'Mainz ?', BVB: 'Borussia Dortmund', BMU: 'Bayern Munich', FRA: 'Eintracht Frankfurt', LEV: 'Bayer Leverkusen', MGB: 'Borussia Monchengladbach', HOF: 'Hoffenheim', STU: 'VfB Stuttgart', FRE: 'Freiburg', RBL: 'RB Leipzig', PAD: 'Paderborn ?', AUG: 'Augsburg', HSV: 'Hamburg', BRE: 'Werder Bremen', SCH: 'Schalke ?', ELV: 'Elversberg ?', KOE: 'Koln', UBE: 'Union Berlin' },
};

const LEAGUES = [
  { key: 'bundesliga', name: 'Bundesliga (Kings Bundliga)', tabLabel: /^KINGS\s+BUND(ES)?LIGA$/i, tabIndex: 4, titleRegex: /Kings\s+Bund(es)?liga/i, teams: BUNDESLIGA_TEAMS, perRound: 9, weeks: 34, roundMin: 1.5, everyMin: 10, watchEverySec: 15 },
];

// OBSERVER_EVERY_BUNDESLIGA_MIN changes the results interval (keep it at 12 or less: the window holds only 15 minutes);
// OBSERVER_WATCH_BUNDESLIGA_SEC changes how often the odds collector looks (seconds)
function resolveLeagues(selection, env = process.env) {
  const wanted = selection ? String(selection).split(',').map((item) => item.trim().toLowerCase()).filter(Boolean) : null;
  return LEAGUES
    .filter((league) => !wanted || wanted.includes(league.key))
    .map((league) => ({
      ...league,
      names: NAMES[league.key],
      everyMin: Number(env[`OBSERVER_EVERY_${league.key.toUpperCase()}_MIN`]) || league.everyMin,
      watchEverySec: Number(env[`OBSERVER_WATCH_${league.key.toUpperCase()}_SEC`]) || league.watchEverySec,
    }));
}

module.exports = { LEAGUES, NAMES, resolveLeagues };
