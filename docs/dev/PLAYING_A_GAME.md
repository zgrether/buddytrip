# Playing a game, for developers

What a player can do is in [the player's page](../guide/PLAYING_A_GAME.md). This page has the exact rules, and how
the code does it.

## The rules

**Who can enter scores.** Whoever started a game runs it. In a crew game, the crew's admins run it too. They can enter any
score, and only they can change settings, rename, finish, correct, cancel a correction,
reset or delete.

| Game | Who else can enter scores |
|---|---|
| Score sheet in a crew | Any crew member who's playing, for everyone |
| Golf in a crew | Any crew member in the round, for everyone |
| Crew member who isn't playing | Can watch, but not score |
| No crew | Nobody. Only its owner can see it |

**What's locked once there are scores.** A reset unlocks it. Special rules can change until the game is finished,
and its name can change at any time.

| Game | Can still change | Locked |
|---|---|---|
| Score sheet | Who wins, player order, adding and removing players | Nothing |
| Stroke play | Handicaps (with a course), player order, adding players up to four, removing all but one | Course, format |
| Match play | Handicap (with a course), player order | Course, format, players |
| Skins | Player order | Course, format, players |

A finished game's Settings has only its name, **Correct scores**, **Reset scores** and **Delete game**. While it's being
corrected, **Correct scores** goes too.

**Correcting a finished game.** Opening a correction keeps a copy of the scores in the database, in a table no login can
read.

- **Save scoring changes** works out the result again and drops the copy. The day the game finished doesn't change.
- **Cancel** puts back every score from the copy, whoever changed it, and closes the correction. The result stays as it
  was. It asks first only if something changed. A new name isn't a scoring change, so it stays.
- A score still on its way from a phone when the correction closes is refused.
- Home, Your games and a crew's History show **In review** in place of the result until it closes. A crew's Stats still count
  the game as it finished.

**A game in a crew that's archived or deleted**

- Archived: it can be scored, finished and corrected as before, and it still finishes by itself. Nobody can start a new
  game in the crew, so its finished games have no **Play again**.
- Deleted: every open copy closes, and scoring stops. Scores a phone was still holding for that game are dropped when it
  closes, even if the crew is restored later. A game that was due to finish by itself still does, unseen, and comes back finished.

**When a game finishes by itself**

- Three days after a player asks. They can ask once there have been no new scores for three days, and any new score
  cancels the request.
- Seven days after the last score, for golf with every hole in or the match won. A score sheet, or a round that stopped
  short, finishes by itself only if someone asks.
- Never while there's no result to make, such as stroke play with no hole that everyone has played.
- A correction left open is saved and closed one day after its last change. If nothing changed, it just closes.

**Which score stays.** The one entered last, by the time it was typed, not the time it arrived. A golf score is sent when
you leave the hole, or three seconds after the last tap.

**Signing out, and a sign-in that ends**

- Sign out ends the sign-in in that browser only. A new password ends every other one. Deleting the account ends them all.
- A browser that was signed out from somewhere else can keep scoring until its access token runs out, up to an hour later.
  The next score then opens the sign-in page. Signing in goes back to the same game and sends what was waiting.
- Scores that were typed but not entered are kept with the ones waiting to be sent.
- Only a clear answer that the sign-in is over does this. With no signal, or when the sign-in service is down, the game
  stays open and keeps trying.
- What's waiting belongs to the account that entered it. Someone else signing in on the same phone doesn't see it or send
  it, and it's still there when the first person signs in again.
- A deleted account's waiting scores can't be saved.

## The path a score takes

The app is one Next.js project. The screens are React components that run in the browser. The server code is in the
same repository, and the browser calls it through tRPC, which works like calling a typed Java interface over HTTP. The
data is in Postgres, hosted by Supabase.

1. The keypad hands the score to `src/lib/entrySaver.ts`. It stamps the time, writes the score to the browser's
   `localStorage`, and shows it right away.
2. It calls `setScore` in `src/server/routers/play.ts`, and retries until the server answers. Golf hole winners use
   `setHole`, and skins use `setSkin`.
3. The server writes one row as the signed-in user, so the database's own access rules apply. An older entry never
   replaces a newer one.
4. A database trigger sends the new score to that game's private Realtime channel. Realtime is Supabase's push service
   over a WebSocket.
5. The other phones get the message in `src/lib/liveChannel.ts`. `src/lib/liveUpdates.ts` puts the score into the copy of
   the game they already hold, without asking the server again.

A phone that was asleep or offline reads the whole game again when it's back.

When the server says the caller isn't signed in, `src/lib/authExpiry.ts` tries to renew the session, and opens the sign-in
page only if it's over. It doesn't when someone is in the middle of something: a button they pressed was refused, a sheet is
open, or a field has text in it. Then the page stays, and `SignedOutSlot` (`src/components/parts/SignedOutCard.tsx`) shows the
card right above the button. A new screen or sheet that isn't built on `Screen`, `TabScreen` or `Overlay.tsx` needs a slot of
its own. What was typed is in fields made with `useKept` instead of `useState`: `src/lib/signedOut.ts` writes them to
sessionStorage only when Sign in is tapped, for that account and page, and removes them once they're back. Nothing is saved
by itself afterwards. `src/lib/sessionOver.ts` is the one place that decides what counts as over. The middleware reads
the token without asking Supabase, except on the sign-in page.

A crew's new name, color or icon comes the same way, on each member's own channel, and `src/lib/crewChange.ts` puts it on
every screen that shows the crew. When the crew is deleted, that same message makes an open game read itself again, and the
refusal closes it. A phone that missed the message closes the game on its first refused score.

Totals and winners are worked out in TypeScript, never in the database. The live screen, the server and the background
worker all call the same functions. The result is stored when the game finishes.

## Rules that live in the database

These hold even if the app has a bug:

- Who can see, run and score a game
- Which settings lock once there are scores, and that a finished game refuses new ones
- The newest entry wins
- Finishing, saving or canceling a correction, resetting, deleting, and putting a game in a crew each happen completely
  or not at all
- When a game is due to finish by itself, or a correction to close. Every minute the database looks for something due, and
  only then calls the worker

They're in `supabase/migrations/`. Access rules use row level security: a condition on each table that Postgres checks
for every row.

## Files to open first

| File | What it does |
|---|---|
| `src/components/play/GameScreen.tsx` | Picks the screen for a game |
| `src/components/play/GameProvider.tsx` | Holds the open game, and what this person can do |
| `src/components/play/ScoreSheet.tsx`, `GolfRound.tsx` | The two scoring screens |
| `src/components/play/useCancel.tsx` | Cancel, while correcting a finished game |
| `src/lib/entrySaver.ts` | Keeps, sends and retries scores |
| `src/lib/crewChange.ts` | What a change to a crew does to each screen |
| `src/lib/playedGame.ts` | Who can score, and golf results |
| `src/lib/sheets/result.ts` | Who won a score sheet |
| `src/server/routers/play.ts` | The server calls for playing a game |
| `src/server/lib/worker.ts` | The background worker |
| `src/lib/vocabulary.ts` | The words on screen |
