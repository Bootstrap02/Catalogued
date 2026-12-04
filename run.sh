#!/usr/bin/env bash
# CATALOGUE D: the Bundesliga ODDS collector (it reads the HT/FT odds; it never bets). Run from this folder:  bash run.sh <command>
#   odds     collects the odds of one whole season (about an hour), uploads them to the backend, then stops. START WITH THE PROBE.
#   probe    reads ONE fixture's HT/FT odds, prints what the site shows and how long it takes, then stops
#   once     one look at the league, then stops (a quick check)
#   headed   like odds, with the browser window visible
#   setup    one time: the backend address and key
#   test     the automatic tests
set -u
cd "$(dirname "$0")" || exit 1
command -v node >/dev/null 2>&1 || { echo "Node.js is not installed or not on the PATH."; exit 1; }
CMD="${1:-odds}"; shift || true
case "$CMD" in
  odds)   exec node odds-run.js "$@" ;;
  probe)  exec node odds-run.js --odds-probe "$@" ;;
  once)   exec node odds-run.js --once "$@" ;;
  headed) exec node odds-run.js --headed "$@" ;;
  setup)  exec node setup-backend.js ;;
  test)   exec node --test automation/observer/*.test.js ;;
  *) echo "Use: bash run.sh odds | probe | once | headed | setup | test"; exit 1 ;;
esac
