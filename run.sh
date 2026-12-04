#!/usr/bin/env bash
cd "$(dirname "$0")" || exit 1
case "${1:-}" in
  odds)  exec npm start ;;
  probe) exec npm run probe ;;
  test)  exec npm test ;;
  *) echo "Use: bash run.sh odds | probe | test" ;;
esac
