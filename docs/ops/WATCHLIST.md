# Watch list

Every decision that bets on scale or cost gets a row here, with three numbers: where it is **now**, when to
**investigate** the alternative, and when it **hurts** (people notice, or the bill jumps). Investigate sits
well below hurts, so there is time to change course. The admin page shows each row as a gauge (P4-09); until
then, read the numbers by hand from the source given.

**Adding a row is part of the PR that makes the decision.** Fill in "now" from the load test (P1-28) or the
first real week of use; until then it says "not measured yet". **"Local"** means the load test on a cloud thread's own
machine, 26 Dec 2026 (`docs/audits/LOAD_TEST.md`): no network, and a faster processor than PMDF's. It shows what grows
and what doesn't, not what PMDF will do. **"Copy"** means a throwaway copy of PMDF on Supabase, the same day.

Plan limits checked 25 Dec 2026 against Supabase's and Vercel's own pages. Plans change: recheck a limit before
acting on it.

## The worker (pg_cron calls `/api/worker`) · P1-21, `docs/ops/WORKER.md`

| Measure | Source | Now | Investigate | Hurts | Then |
|---|---|---|---|---|---|
| How long a due job waits to be claimed (95th percentile) | `events`: `claimed_at - run_after` | 25 s, 60 s at most, on the once-a-minute schedule; 1 s if a save starts the worker (local, 20 competitions at once) | 2 min | 5 min (a cup board visibly behind its scores) | A hosted job service (Inngest, Trigger.dev, QStash); the queue table and handlers stay |
| How long one worker run takes | Vercel logs, `[worker]` | 35 s in that busy round, where something is always due (local). It can pass 60 s when every database call takes over 7 s | 30 s | 60 s (Vercel stops the run) | Smaller batches, or the hosted service |
| Jobs given up on | `events` where `status = 'dead'` | 0 | any that aren't explained | several a week | Usually a bug or an outside service: read `last_error` |

## Emails (Resend, free plan) · P1-37, `docs/ops/DOMAIN_AND_EMAIL.md`

100 emails a day and 3,000 a month, shared by everything on the Resend account: v1's emails too if both use one, and
sign-up emails sent through it. Read through search results on 26 Dec 2026, not on Resend's own page.

| Measure | Source | Now | Investigate | Hurts | Then |
|---|---|---|---|---|---|
| Emails sent in a day | Resend → Emails | 0 (none sent yet) | 50 | 100 (invites wait until midnight UTC) | Resend Pro, $20 a month for 50,000 with no daily limit: Zach's call |

## Golf course search (golfcourseapi.com, free plan) · `src/lib/golfApiCap.ts`

35 requests a day, back to zero at midnight UTC (its site, 28 Dec 2026). A search is one request, and opening a course
from it is another. Saved courses use none.

| Measure | Source | Now | Investigate | Hurts | Then |
|---|---|---|---|---|---|
| Course requests in a day | `api_usage_daily`, provider `golfcourseapi` | not measured yet | 25 | 35 (search stops until midnight UTC; saved courses and adding one by hand still work) | The next plan, $9.99 a month for 10,000 a day: Zach's call |

## Live updates (Supabase Realtime, private channels) · D26, P1-33

Pro plan limits: 10,000 connections and 2,500 messages a second, with the spend cap on or off (Supabase's docs, 26 Dec
2026). The plan includes 500 peak connections, then $10 per 1,000, and 5 million messages a month, then $2.50 per
million. Sending counts as a message, and so does each phone that receives it.

| Measure | Source | Now | Investigate | Hurts | Then |
|---|---|---|---|---|---|
| Peak connections at once | Supabase → Reports → Realtime | not measured yet | 250 | 500 (billed past it, $10 per 1,000); 10,000 is where a phone can't join | Close channels for screens in the background, or accept the $10 |
| Messages a month | Supabase → Usage | not measured yet | 2.5 million | 5 million (billed past it) | Fewer messages per save (batch them), or accept the $2.50 per million |
| Channels one phone joins at once | `useLiveHome` and `useLiveCrew` in `src/hooks/useLive.ts` | 1 on every screen but You and Your games, for changes to their crews (P3-03), and one for each game that's on, on Home (P2-10) or a crew's page (P3-02); Home has 3 more, for its last finished games (P3-16) | 10 games on at once, for someone or in one crew | 24, the most Home asks for | Send a game's scores to each player's own topic from the database |
| Messages from one save, at its worst | the load test (P1-28); 005 fixed the 40,600 case | 200, when a 200-person competition ends; a score sends 1 (local and copy) | 1,000 | 2,500 (a save that alone hits the per-second limit) | Batch Home updates per save |

## The database (Micro compute) · P1-03

Micro: 2 shared cores, 1 GB memory, 60 direct connections, 200 pooler clients, 10 GB recommended database size.
The Pro plan includes 8 GB of disk; more is billed per GB.

| Measure | Source | Now | Investigate | Hurts | Then |
|---|---|---|---|---|---|
| Peak CPU | Supabase → Reports → Database | not measured yet | 60% sustained | 90% sustained (slow saves) | Find the slow query first; then Small compute ($15 a month) |
| Connections in use at peak | Supabase → Reports → Database | not measured yet on PMDF; 31 with 30 people scoring, 29 of them open before it starts (local) | 40 of 60 direct, or 120 of 200 pooler | the limit (requests wait or fail; the 2026-09 stall) | Check for leaked or unpooled connections; then a larger compute |
| Games in the largest crew, for deleting it for good | `select crew_id, count(*) from games group by 1 order by 2 desc limit 1`; time it with `scripts/load/delete-crew.sql` | 1.1 s for the slowest call and 20 s in all for 5,000 games, 200 a call, no live messages (local, 30 Dec) | 4 s for one call on PMDF, or any `crew_purge` that is `dead` in `events` | 8 s for one call: Supabase stops it, the worker's too, and that crew is tried again every day and never goes | Fewer games a call: the 200 in `purge_crew` |
| Database size | Supabase → Reports → Database | not measured yet | 5 GB | 8 GB (billed past it) and 10 GB (Micro's recommended most) | Prune old events and logs; then a larger compute |

## Vercel · `scripts/vercel-ignore-build.sh`, P1-36

| Measure | Source | Now | Investigate | Hurts | Then |
|---|---|---|---|---|---|
| Spend against the $20 monthly credit | Vercel → Billing | $7.34 for the team on 24 Dec, mostly builds | $15 | $20 (on-demand billing starts) | Fewer builds, then a cheaper build machine |
| CDN requests a month | Vercel → Usage → CDN Requests | 1,102 in the 30 days to 26 Dec | 500,000 | 1 million (what Pro's Flat Rate CDN includes) | Cache more, poll less |

## Reads that grow with history · P1-22

| Measure | Source | Now | Investigate | Hurts | Then |
|---|---|---|---|---|---|
| Server time for one page of a crew's games, at the biggest crew | the load test; `crews.api.test.ts` | 2.6 ms in the database (copy; 1.8 local), 22 ms for the whole request (local), at 5,000 games | 100 ms | 500 ms (lists feel slow) | Check the query plan and indexes; then a summary table |
| Database time for a crew's Stats, at the biggest crew | `crew_stats`, on a copy of the load test's data with results added; opened by hand, never live | 25 ms at 408 games and 280 ms at 5,000, 16 players in each (local) | 300 ms | 1 s (the tab feels stuck) | Keep each person's totals as games finish |
| Database time for the Crews tab, for someone in the biggest crew | `my_crews`, the same way | 3 ms at 5,000 games (local) | 50 ms | 300 ms | An index on a crew's games by `finished_at` |
| Database time for a page of Past members, where they played most | `past_members`, on a made-up crew; opened by hand, never live | 113 ms for 50 people with 1,600 finished games each, 5,000 games in all (local, 1 Jan) | 300 ms | 1 s (the page feels stuck) | Keep each person's count as games finish |
| Database time for one page of History, by the day a game finished | the draft query, the same way | 5 ms at 5,000 games with no index of its own, 3.6 with one (local) | 50 ms | 300 ms | The same index |
| Extra reads for one page of History | `crewPage.history`: one for each stroke play round somebody didn't finish | none for most pages; 30 at the most | 5 on a usual page | 30 (the page waits on them) | Keep how many holes a round was ranked on when it finishes |
| Score save, round trip on a phone (95th percentile) | Vercel → Observability | not measured yet on a phone; 38 ms with 30 people scoring and no network (local); the database's part is 1.6 ms, 3.5 at most (copy) | 300 ms | 1 s (entering scores feels laggy) | Find what the save waits on: every follow-up step belongs to the worker |
