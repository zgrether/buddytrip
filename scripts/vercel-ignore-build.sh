#!/bin/bash
# Vercel's Ignored Build Step for the pmdf project (vercel.json, "ignoreCommand").
# Exit 0 skips the build; anything else builds. When in doubt it builds: a git error exits non-zero.
#
# Skipped: the v1 branch (bbmi.app's project builds it), and any change that ships nothing in the app:
# docs, migrations, tests, CI and scripts. Compared with the last deployed commit on this branch when Vercel
# knows it, so a push of several commits is judged as a whole; otherwise with the commit before.

if [ "$VERCEL_GIT_COMMIT_REF" = "v1" ]; then
  echo "v1 is built by bbmi.app's project: skipped"
  exit 0
fi

BASE="${VERCEL_GIT_PREVIOUS_SHA:-HEAD^}"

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
