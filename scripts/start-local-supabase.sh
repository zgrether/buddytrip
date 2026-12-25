#!/usr/bin/env bash
# Start this repo's local Supabase stack, including in a Claude cloud thread.
#
#   scripts/start-local-supabase.sh            start it, then write .env.test
#   scripts/start-local-supabase.sh reset      the same, rebuilding the database from the migrations
#   scripts/start-local-supabase.sh seed       a rebuilt database, with the test data in supabase/seed.sql
#
# On a laptop with Docker running this is `npx supabase start` plus .env.test. A cloud container needs three
# more things, each done only when it is missing:
#   1. Docker is installed but not running.
#   2. The CLI's default registry (public.ecr.aws) is not reachable there; Docker Hub holds the same images.
#   3. The container has no IPv6, and the Realtime image listens on IPv6 only (it dies with `eafnosupport`).
#      Its image is rebuilt under the same tag, listening on IPv4.
# It also turns off Kong's upstream keepalive, as CI does (assertKongReuseOff.ts says why).
set -euo pipefail
cd "$(dirname "$0")/.."
SUPABASE="npx supabase"
PROJECT=$(sed -n 's/^project_id *= *"\(.*\)"/\1/p' supabase/config.toml)

if ! docker info >/dev/null 2>&1; then
  if [ "$(id -u)" != 0 ] || ! command -v dockerd >/dev/null; then
    echo "Docker is not running. Start Docker, then run this again." >&2; exit 1
  fi
  (nohup dockerd >/tmp/dockerd.log 2>&1 &)
  for _ in $(seq 30); do docker info >/dev/null 2>&1 && break; sleep 1; done
fi

if [ ! -e /proc/net/if_inet6 ] && [ "$(uname)" = Linux ]; then
  export SUPABASE_INTERNAL_IMAGE_REGISTRY=docker.io
  # The CLI prints JSON to an agent, so ask for the table this sed reads.
  TAG=$($SUPABASE services --agent no 2>/dev/null | sed -n 's/.*supabase\/realtime[ |]*\(v[0-9.]*\).*/\1/p' | head -1)
  IMAGE="supabase/realtime:$TAG"
  if [ "$(docker image inspect -f '{{index .Config.Labels "pmdf.ipv4"}}' "$IMAGE" 2>/dev/null)" != yes ]; then
    docker pull -q "$IMAGE"
    printf '%s\n' "FROM $IMAGE" 'USER root' \
      'RUN sed -i "s/socket_opts: \[:inet6\]/socket_opts: []/" /app/releases/*/runtime.exs && grep -q "socket_opts: \[\]" /app/releases/*/runtime.exs' \
      'LABEL pmdf.ipv4=yes' | DOCKER_BUILDKIT=0 docker build -q -t "$IMAGE" -
  fi
fi

$SUPABASE start -x studio,imgproxy,mailpit,logflare,vector,edge-runtime,supavisor >/dev/null
case "${1:-}" in reset | seed) $SUPABASE db reset >/dev/null ;; esac
if [ "${1:-}" = seed ]; then docker exec -i "supabase_db_$PROJECT" psql -q -U postgres -d postgres <supabase/seed.sql; fi
KONG=supabase_kong_$PROJECT
docker exec -e KONG_UPSTREAM_KEEPALIVE_POOL_SIZE=0 "$KONG" kong reload >/dev/null 2>&1

$SUPABASE status -o env 2>/dev/null | sed -n \
  -e 's/^API_URL=/NEXT_PUBLIC_SUPABASE_URL=/p' \
  -e 's/^ANON_KEY=/NEXT_PUBLIC_SUPABASE_ANON_KEY=/p' \
  -e 's/^SERVICE_ROLE_KEY=/SUPABASE_SERVICE_ROLE_KEY=/p' | tr -d '"' > .env.test
echo "Local Supabase is up. The tests read its address and keys from .env.test."
