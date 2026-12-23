#!/bin/sh
# Runs every test as if it were later (JavaScript's clock moved forward), to find tests with fixed dates that will
# break as time passes. Same check as tdo-app's (23 Dec 2026).
# Usage: npm run test:future            (a spread of days, about five years ahead)
#        npm run test:future -- 30 400  (just those days ahead; fractions are times of day, 0.5 is twelve hours)
cd "$(dirname "$0")/.." || exit 1
days="${*:-1 3 5 30 100 200 365 400 800 1200 2000}"
failed=0
for d in $days; do
  out=$(SHIFT_DAYS=$d node --import ./cloudflare/test/html-loader.mjs --import ./scripts/clock-shift.mjs --test --test-concurrency=4 cloudflare/test/*.test.mjs cloudflare/src/*.test.mjs cloudflare/src/*/*.test.mjs 2>&1)
  n=$(printf '%s\n' "$out" | sed -n 's/^ℹ fail //p')
  echo "+$d days: ${n:-?} failing"
  if [ "${n:-1}" != "0" ]; then failed=1; printf '%s\n' "$out" | grep '^✖' | grep -v 'failing tests' | sort -u; fi
done
exit $failed
