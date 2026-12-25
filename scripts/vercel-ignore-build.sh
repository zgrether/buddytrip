#!/bin/bash
# Vercel's Ignored Build Step (vercel.json, "ignoreCommand"). Two projects run it: pmdf, and v1's
# buddytrip-app (bbmi.app), which gets every push to this repo too.
# Exit 0 skips the build; anything else builds. When in doubt it builds: a git error exits non-zero.
#
# Skipped: the v1 branch on pmdf, every other branch on bbmi.app's project (#1755), and any change that ships
# nothing in the app: docs, migrations, tests, CI and scripts. Compared with the last deployed commit on this
# branch when Vercel knows it, so a push of several commits is judged as a whole; otherwise with the commit
# before.

if [ "$VERCEL_GIT_COMMIT_REF" = "v1" ]; then
  echo "v1 is built by bbmi.app's project: skipped"
  exit 0
fi

# The project's production domain, which Vercel sets on previews too. If it's ever missing, this doesn't skip.
if [ "$VERCEL_PROJECT_PRODUCTION_URL" = "bbmi.app" ]; then
  echo "bbmi.app's project builds only v1, not $VERCEL_GIT_COMMIT_REF: skipped"
  exit 0
fi

BASE="${VERCEL_GIT_PREVIOUS_SHA:-HEAD^}"

# The same commit again is someone pressing Redeploy, which is how a changed environment variable goes live.
if [ "$(git rev-parse "$BASE" 2>/dev/null)" = "$(git rev-parse HEAD)" ]; then
  echo "Redeploy of the same commit: building"
  exit 1
fi

git diff --quiet "$BASE" HEAD -- . \
  ':(exclude)docs' ':(exclude)supabase' ':(exclude)e2e' ':(exclude).github' ':(exclude)scripts' \
  ':(exclude)src/__tests__' ':(exclude)*.md' \
  ':(exclude)**/*.test.ts' ':(exclude)**/*.test.tsx' ':(exclude)*.test.ts'
status=$?

if [ $status -eq 0 ]; then
  echo "Nothing the app ships changed since $BASE: skipped"
  exit 0
fi
echo "The app changed (or the comparison failed, status $status): building"
exit 1
