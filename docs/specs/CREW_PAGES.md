# CREW_PAGES.md: Phase 3, crews

*Zach's rulings of 29 Dec 2026, on the 19 questions. Each build part starts with a Phase 0 report and stops.*

**Models:** Opus for each Phase 0 report and for parts 4 and 5; Sonnet for the bounded tasks after a report.

## 1. What Phase 3 delivers

The Crews tab, a crew's page, its members and roles, its settings, invites and joining, leaving, archiving and deleting
a crew, and Contact us.

**It doesn't deliver:** anything about events, competitions or series (Phase 5), trips (Phase 6), the full Home, You and
Delete account (Phase 4), or writing to the whole crew by email (Later). What isn't built yet isn't shown: no Coming Up
tab, no Events section, no Email button, no + Plan a trip.

## 2. What Zach ruled for this spec (29 Dec)

1. **The crew page has three tabs: Current, Stats and History,** with games only.
2. **Stats is real:** games played and won, for each person. A tie for first is a win for everyone tied.
3. **Contact us is under Help on You,** for any problem. It isn't on the delete sheet, where an admin can restore the crew
   (D16, D27 (7)).
4. **#1757 moves to Phase 4,** with Delete account (P4-05).
5. **Saving an email sends the invite,** and the button says so (section 5a; changes D27 (6) and D37).
6. **An email that was refused or bounced is deleted after 30 days** (section 5b). Nothing else starts that count.
7. **The invite email names the inviter and the crew, and nobody else** (section 5c).
8. **"Don't email me again" covers every crew** and needs no account (section 5d).
9. **A personal invite has no end date and works once.** The crew link has no end date or limit; an admin resets it (D28 (4)).
10. **Join is in the email and on the Crews tab** (section 5e).
11. **A past member is invited back as the same person** (section 5f; P3-14).
12. **A line says who can see a game** (section 6; changes D13).
13. **A crew that has everyone in a game but one is offered before a new crew** (section 6).

**Added later the same day, when he approved the drawings:**

14. **Golf has its own section in Stats:** rounds played and no wins, for every format (section 4).
15. **New crew sends its invites when Make the crew is tapped,** not as each person is added, and says who will be emailed
    (section 5a).
16. **Joining is one form, with or without an account** (section 5e).
17. **An admin sees the emails of people who haven't joined, and nobody else's** (section 5b).
18. **Past members is its own page** (section 5f).
19. **The crew's dot on a game opens a sheet** with who can see it and a button to the crew (section 6).

His answers to part 2's questions are in section 4a.

Followed from before: only admins invite, and members suggest (D21). Nobody is in a crew by name alone (D46). Joining is
always a tap (D38). The last admin can't leave (D47). Leaving takes the crew's games out of your history, and your
results stay on your name (D16, D49).

## 3. The screens

| Screen | Phone | Desktop |
|---|---|---|
| Crews tab | p3-Crews (6a), p3-CrewsNone (6b) | d3-Crews (9d) |
| New crew | p3-NewCrew (6c) | the same |
| Crew page | p3-CrewEmpty (6d), p3-Crew (6e), p3-CrewStats (6f), p3-CrewHistory (6g), p3-BigCrew (6h), p3-BigCrewHistory (6i) | d3-Crew (9e) |
| Who can see a game | p3-WhoSees (7a), p3-WhoSeesNone (7b), p3-CrewDot (7c) | the same |
| Adding a finished game to the crew you have | p3-AddToExisting (7d) | the same |
| Settings and icon | p-CrewEdit, p-CrewIcon | d3-CrewSettings (9g) |
| Members, for an admin and for a member | p3-Members (3a), p3-MembersStates (3b); p3-MembersM (5a), p-MembersMSent | d3-Members (9f) |
| Adding and suggesting | p3-AddPerson (3c), p3-AddPersonOn (3d), p3-AddStopped (3e), p3-Suggest (5b) | the same |
| One person | p3-PersonInvited (3h), p3-PersonNotSent (3i), p3-PersonMom (3j), p3-RemoveMom (3k) | the same |
| Following up on an invite, with a note | p3-FollowUp (3g) | the same |
| Resetting the crew link | p3-LinkReset (3f) | the same |
| Past members | p3-PastMembers (4a), p3-PastInvite (4b), p3-AddSame (4c), p3-ApprovePast (4d) | the same |
| Leaving | p-LeaveCrew, p3-AdminLeave (5c), p3-NewAdmin (5d) | the same |
| Archive, delete, archived crews | p-EndCrew, p-DeleteCrew, p-CrewsArchived, p-CrewArchived | d3-CrewsArchived (9h) |
| The invite email | p3-InviteEmail (1a), p3-InviteFollowUp (1b) | |
| Opening a personal invite | p3-InviteJoin (1c), p3-InviteCode (1d), p3-InviteIn (1e), p3-InviteOther (1f), p3-InviteAlreadyIn (1g), p-InviteUsed, p-InviteRemoved, p-InviteBad | d3-InviteJoin (9a), d3-InviteIn (9b) |
| Opening the crew link | p-JoinAsk, p3-JoinSignIn (1h), p-JoinAskIn, p-JoinAsked | to draw |
| The stop page | p3-Stop (2a), p3-Stopped (2b), p3-StopUndone (2c) | d3-Stop (9c) |
| First time in | p-CrewWelcome | the same |
| Help | p3-Help (8a), p3-Contact (8b), p3-ContactSent (8c) | the same |

The desktop boards are right for what they do, not for how they use the space: that's redesigned in Phase 4 (P4-06). Build
them simply, in sections that can become columns later, with no wide layout of our own.

## 4. The crew page

- **Current** is the games that are on. **History** is the finished ones, newest first, a page at a time: a small crew has a
  column each, a big one has rows. A trip's or a competition's games join them in Phases 5 and 6.
- **Stats** counts the crew's finished games, in two sections. **Games** is score sheets only: played and won. The winner is
  whoever's stored result is first (`game_results.position = 1`), everyone in a tie and both of a pair. **Golf** is rounds
  played, for every format, and nobody wins one. A game or a round played alone counts in neither: more than one player
  needs a score. Your games (P4-14) uses the same rule, `private.counted_seats`.
- **Settings save as they change.** A new name, color or icon reaches everyone in the crew and every game's dot without a
  reload (P3-03). An icon that's no longer in the set shows the default.
- **An archived crew is read only.** An admin brings it back at any time, or restores a deleted one for 30 days. "Delete
  everything now" is asked in place. Section 4b has the rest.

### 4a. Zach's answers for part 2 (29 Dec)

1. **What a later part builds isn't shown yet:** the gear and Archived crews (part 3), the Invited card and the dot on the
   Crews tab (part 5), the people button (part 6), Settings in the side bar (Phase 4). The faces show and open nothing.
2. **Current shows live scores as Home does:** the crew's topic, and one for each game that's on.
3. **The number beside a crew is things waiting on you in it.** Nothing can wait until part 6, so it's left out until then.
4. **Crews are in the order they last played.** One that hasn't goes by the day it was made, and its line has the people
   and no date. A game on a trip or in a competition doesn't count, because the rest of the crew can't see it (D44).
5. **Stats lists everyone with something played,** past members too, by name. Guests aren't listed.
6. **Games go by wins, then played, then name;** golf by rounds. Over ten people, ten and a button for all of them.
7. **History has a column for each person in a crew of up to four,** the invited counted. From five it has rows. It keeps
   **Mine** and **All**, as drawn.
8. **A stroke play round names no winner in History:** scores with no gold box in the columns, and "18 holes · Tony, Zach,
   Bill, Ray" in the rows. Match play and skins say who won. Partners each show their side's score. Guests and past
   members have no column; when one of them won, the row says who: "Guest Antonio won" for a name that was only on that
   game, and "Steve won" for a past member (Zach, 30 Dec).
9. **Make the crew stays off until somebody has an email.** From part 6 that's only for a crew made from a game (5h, item 5).
10. **Everyone added has the mail badge,** an account or not, because nobody is in a crew until they join. The same when a
    crew is made from a game.
11. **Until sending is on,** an email with an account says only "Already on Put Me Down For."
12. **Who can see a game has a line of its own** on Who's playing, golf included, and wraps for a long name.
13. **Everyone but one** needs two of the crew to have played, and one player who isn't in it (section 6).
14. **+ on a crew's page, and + Keep score, start a game in that crew.** It can be changed on Who's playing.
15. **Back from a game opened on a crew's page** goes to that crew, on the tab you left.
16. **The side bar gets a Crews link.** The list of crews in it waits for P4-06.

**As built (part 2),** where nothing was drawn or said. Zach looked, 30 Dec:

- A match has no scores to put in History's columns, so its winner's gold box says "3&2", the loser has a dash, and a tie
  says "Tied". Skins has each player's skins.
- A crew counts as played once somebody has a score, so one with a game that has just been started has no date yet.
- On Who's playing the crew's dot, and the dashed one, are pictures. The crew is changed a step back. The dashed one has
  no + there, because it opens nothing; the one on a game keeps it.
- Make a new crew instead (7d) opens New crew on the game, and changes nothing until Make the crew.

Not drawn, and built plainly: Stats and History with nothing finished, loading, a read that failed, a crew you can't see any
more, Show more (30 at a time), and New crew's words when there's no game behind it.

### 4b. Zach's answers for part 3 (30 Dec)

1. **A crew can be archived with a game still on.** End this crew says so. The game can be scored, finished and corrected
   as before, and it still finishes by itself. "Read only" means the crew starts nothing new and takes nobody new.
2. **Deleting a crew stops all scoring in it.** An open game closes at once to "This game isn't here, or you can't see
   it.", and also on the first refused score. Scores that hadn't been sent are lost, restored or not. A game that was due
   to finish by itself still does, unseen, and comes back finished.
3. **An archived crew can't be renamed or recolored.** Its page has no gear. Bring it back first.
4. **Restore is the outlined button, and Delete everything now is quiet red words beside it.** The red question opens under
   the row.
5. **Someone whose only crew is archived** sees "No crews right now", + New crew and the Archived crews link. For an admin
   the link counts the deleted ones too.
6. **Only admins see deleted crews.** Members see the archived ones and can open them, with nothing to change.
7. **A personal invite to an archived crew doesn't work** until it's brought back. This replaces item 23 in
   `CREWS_FOUNDATION.md` section 17, which let it.
8. **Its games:** archived, they stay in Your games and leave Home's Recent, and one that's on stays in Current. Deleted,
   they leave both, and come back with it.
9. **A crew that was archived when it was deleted** is archived again when it's restored.

**As built (part 3),** where nothing was drawn or said:

- Restore and Delete everything now are on a line of their own under the crew, since a phone has no room for both beside it.
- The admin who archives a crew stays on its page, now gray. The one who deletes it goes to Archived crews, where Restore is.
- An archived crew's page has no + in the bottom bar. The side bar's + New starts in the crew last played in.
- Delete crew, on an archived crew's page, asks what End this crew says about deleting, in the red card.
- The icon sheet stays open until Done, so an icon can be tried on. New crew's closes on a tap.
- A crew deleted while its page or its settings is open says so, by name (Zach, 30 Dec): a member is told to ask an admin,
  an admin has Restore, and once everything is deleted there's only Go to Crews. A member who still has the page open then
  isn't told, since that message goes to admins alone. "You can't see this crew." is for everything else.
- On a phone, a crew's page and its settings have the same 54px row, so the arrow and the dot don't move (Zach, 30 Dec).
- Your games shows a crew's new name when it's next opened. Every other screen changes while it's open.

## 5. Members and invites

### 5a. Saving sends

It applies wherever an admin saves an email: Add someone, New crew (from a game too), approving a suggestion,
inviting a past member back, and correcting an email. A member's suggestion sends nothing until an admin approves it.

- With no account: "No account yet. We'll email them an invite." The button is **Add** (Zach, 1 Jan).
- With an account: "Already on Put Me Down For. We'll ask them to join." They get the email, and the card in section 5e.

The person is saved first. An email that can't go never undoes that.

**New crew sends when Make the crew is tapped,** to everyone added, and says who above the button: "Mom and Sam will be
emailed an invite." Adding someone there sends nothing.

### 5b. What Members shows

Members see that someone hasn't joined yet. The rest of this is for the crew's admins, and so is the email of someone who
hasn't joined. Nobody sees a member's email, an admin included:

| What happened | The row says | What an admin can do | Cleared after 30 days? |
|---|---|---|---|
| On its way | Sending | Wait | No |
| Sent | invited Dec 29 | Follow up | No |
| The address was refused, or it bounced | Not sent | Send again, or fix the email | **Yes** |
| Given up on after five tries | Not sent | Send again | No |
| Held back by `EMAIL_ONLY_TO` | pending invite | Send invite | No |
| Came over from v1 and never emailed | pending invite | Send invite | No |
| Over a daily limit | pending invite | Send invite tomorrow | No |
| Turned down on the card | declined Dec 29 | Remove | No |

- **Only a refused address or a bounce starts the 30 days,** and that is stored as its own date (`failed_at`). The age of
  the row is never used. Fixing the email ends the count, and so does an invite that is really on its way. One that is held
  back by `EMAIL_ONLY_TO` or over a daily limit doesn't, so the count runs on from the same day (Zach, 30 Dec). Refused
  again after that is a new 30 days.
- **Given up on says nothing about the address:** the mail service was down, or refused our key or sender (`WORKER.md`), or
  `EMAIL_HASH_KEY` is missing. It never sets `failed_at`. The database keeps the two apart: a send ends as
  `refused` or `failed` (019).
- **Which errors are about the address:** Resend's `validation_error`, with status 400 or 422, whose message names the `to`
  field ("Invalid `to` field"). Any other error is ours, that name with another message included. Resend's error page
  gives the status as 400, and other projects have logged 422 (Zach, 30 Dec). If the wording ever changes, people read
  "Not sent" and nobody is deleted.
- With a `failed_at`, the person's sheet names the day: "This email is deleted on Jan 28 unless an invite gets through."
- **When it's cleared, or the person is removed, or they stop invites:** someone with results becomes a past member, by
  name. Someone without goes. The email is deleted either way. It's the rule `remove_person` has now.
- **pending invite** keeps the drawn nudge with **Send invites**, so those can go together. Follow up is the second nudge.

### 5c. The email

From the crew's admin, by name: "Zach invited you to Mom, Dad & me." Then the note, if a follow up has one, and **Join**.
At the foot, a line each: the address it went to, **Unsubscribe from crew invites** (the stop link), and a postal
address. Zach, 31 Dec: everyone knows "Unsubscribe", and it says what from, because sign-in emails still come. The page it
opens uses the same words. They replace the drawings' "Take me out and don't email me again", "Stop our emails?" and "You're out".

- **If they've played in the crew,** one more line: "Your scores in this crew are kept for you" (D46 (1)). No counts.
- **No other names, and no number of games,** because a typo would send them to a stranger. `invite_to_send` doesn't read
  them, so they can't come back by accident.
- **Two headers** make a mail app show its own Unsubscribe button (RFC 8058): one `List-Unsubscribe` with one HTTPS address,
  and `List-Unsubscribe-Post` with exactly `List-Unsubscribe=One-Click`. The email's DKIM signature has to cover both
  (`DOMAIN_AND_EMAIL.md` says how to check). (Zach, 31 Dec)
- **The postal address** is a PO box or a rented mailbox, never a home. It's a setting,
  `EMAIL_POSTAL_ADDRESS`. Zach gets it before launch, and `everyone` in `EMAIL_ONLY_TO` reaches nobody without it.

**Limits:** three a day to one address, across every crew: "They've had a few invites today. Try again tomorrow." The two
there now stay: one a day for each crew, and 50 a day for each admin.

### 5d. Unsubscribe

The link opens a page with one button. Opening it does nothing, because mail scanners open links. Mail apps' own
Unsubscribe button does the same by a POST.

| Address | What it does |
|---|---|
| `/stop?a=…&s=…` | The page. It only reads whether the address is stopped, to show the right button |
| POST `/stop/mail?a=…&s=…` | Stops. The page's **Unsubscribe** button and mail apps both use it. A mail app sends no cookies, so it needs none, and it never redirects |
| DELETE, the same address | **Allow invites again** |
| GET, the same address | Goes to the page |

`a` is the hash and `s` the signature. The link never runs out, and works signed in or out, whoever is signed in. One that
isn't ours says "This link isn't complete. Open it again from the email we sent you."

**What the button does, in every crew they were invited or suggested to:** with results they become a past member; without,
the row goes. Both lose the email. Crews they've already joined aren't touched.

**What's kept** is a keyed hash of the address (HMAC-SHA256), and the date. The key is `EMAIL_HASH_KEY`, a setting on
Vercel for Production, and never in the database. So a copy of the table can't be checked against a list of emails.

- The database can't make the hash, so **our server** makes it and passes it in. The check is made when an admin saves an
  email, and again just before each send. The second one is the guarantee, since a login can call `add_person` directly.
- The two-day record of sends (`invite_sends`) holds the keyed hash too.
- The link carries the hash, so it works after the person's row is gone, **and a signature** made with the same key. Our
  server checks the signature before it asks the database anything. Without one, anybody who had read the table could undo
  people's stops, and a stranger could fill the list with hashes they made up (Zach, 30 Dec).
- **The key is never changed.** With a new one, everyone who stopped could be emailed again. A send without the key fails, and is
  tried again like any outage (section 5b). The database remembers what the first key made from a fixed word, and refuses
  any other key the same way. That can't be turned back into the key.
- **The check at a save can be missed:** with no key, on a preview, in an outage, or past the 60 email checks an hour each
  person has (this shares them). The save goes through, and the check before the send holds. Someone found then is
  treated as if they had pressed the button after they were added: a past member with results, gone without.
- Someone who stopped, or dismissed a card, can still ask to join from a crew link, and an admin can let them in.
- An admin who tries the address sees "This email can't be invited." Nothing is saved. A new crew with several people names
  the one: "jo@example.com can't be invited. Take it out, then try again."
- Making an account with that address, and confirming it, lifts the stop. Anyone can also undo it from the same link:
  **Allow invites again**. That doesn't put them back in a crew.

### 5e. Joining

- **From the email:** `/invite?token=`, rebuilt at the same address. It shows the inviter and the crew. Signed out, there is
  one form, whether or not they have an account: their email, then a 6-digit code. **A code sent to the invited address is
  the Join,** with no second tap. Someone signed in with a different email is asked "Are you Dad?" on one screen (1f), because one
  person can have two addresses: invited at one, signed up with the other.
- **A link can be forwarded,** so what it tells grows with who is asking (Zach, 31 Dec). Signed out: the crew, and who sent it.
  Signed in: who it's for too, and "This invite was sent to Dad at d•••r@gmail.com." The whole address is never shown on `/invite`, and
  the database never gives it. Of a name shorter than four letters only the first shows. The buttons say "Yes, I'm
  Dad" and "Sign in as d•••r@gmail.com", which signs out first, and they type the address. A line of its own says "Not Dad? Ask
  for an invite of your own." (Zach, 31 Dec, at the look).
- **In the app:** an Invited card at the top of Crews, and a dot on the tab. It goes by the confirmed email they sign in
  with. Someone who signs up with invites waiting lands on Crews. Nothing tells a phone that an invite came, so the cards are
  read when Crews is opened, and the dot when a page is opened and it was last read five minutes ago.
  **Only for someone an admin has really asked:** an invite was sent for, or their link was copied. Someone who is only
  listed ("pending invite", or from v1) has no card (Zach, 30 Dec). It's gone once they're in the crew another way.
- **Whose name:** the last admin who asked, on the card, the page and the email. Nobody's, once that admin has left.
- **Dismiss** turns down that crew only, and ends its link. That row can't be invited again, by email or by copying a link.
  An admin who wants to ask again removes them and adds them again, within the limits above.
- **The crew link** opens at the same address and asks to join. An admin approves each one. Whoever has asked sees "Asked to
  join" there, even once the link is used up.
- **Admin counts** only for someone who joins with the invited email (D47).

#### Zach's answers for part 5 (31 Dec)

1. **Migration 020** is its own PR. Part 6's becomes 021 and part 7's 022.
2. **Opening your own used invite:** signed in and in the crew, it opens the crew. Signed out, the "used" page has a Sign in button.
3. **Someone new types the code:** they join first, then give their name, then see the crew.
4. **With a free sheet on the phone,** joining saves the game and carries on to the crew.
5. **Google or a password with the invited email** still needs one Join tap (1e). Only a typed code joins by itself.
6. **The crew link with a new account** asks their name first, then shows Ask to join.
7. **Every dead link has one page:** "This invite doesn't work any more. Ask whoever invited you for a new one." A used one has its own.
8. **After Ask to join:** "The crew will be in your Crews once an admin lets you in."
9. **Dismiss asks first,** in place, on the card.
10. **The Welcome card** leaves out its three numbers until the crew has a game. It shows after joining by a link or the Invited
    card, not after an admin approves.
11. **v1's invite code** goes in part 5 where it loses its last caller. `inviteToken` goes in Phase 6, with v1's trip members.
12. **What wasn't drawn** is built from the parts there are, and shown at the look.

Three PRs: the stop page and its link, then 020, then joining, with a STOP when a personal invite first works on a preview.

### 5f. Past members

At the end of Members, for admins only: "Past members · 3", a link to a page of its own. Tapping a name there asks for an
email and sends the invite. It's the same person row, back to invited, so their games and results are there when they
join. The email has to be typed, because it was deleted when they left. They come back as a member, never an admin.

- **Adding someone with a past member's name** asks "Is this the Dad who was in the crew?" It's never decided for the admin.
- **Approving someone from the crew link** can say they're a past member, and their login goes onto that person. For a member's
  suggestion, the email does (5h, item 9).
- **Their games are counted from everything they finished,** on a trip and in a competition too, with the year of the last. It
  doesn't say which (D44).
- Joining up two people who already exist stays in Later.

### 5g. Failed emails (part 7)

- **Resend keeps a suppression list of its own.** It covers the whole account, both domains, and an address stays on it until it's
  removed there. After a bounce it takes later emails to that address and delivers none, so a Send again would look sent.
- **Listen for `email.suppressed` as well as `email.bounced`.** Each sets `failed_at`.
- **`email.failed` never sets `failed_at` by itself.** It also covers our own mistakes and limits.
- The daily clean-up also gives a hash to rows that were never emailed, because only our server can make one. Until then a
  stop finds those by the address itself, as long as one row for it has been emailed and is still there.

### 5h. Zach's answers for part 6 (1 Jan)

**Who sees what**

1. **An admin sees the email of someone who asked by the crew link, only while they wait.** Once they're in, or dismissed,
   no admin does. The link page says: "Anyone with this link can ask to join. An admin will see your name and email before
   letting you in." An email its owner hasn't confirmed isn't shown.
2. **The number beside a crew on the Crews tab** is how many people wait for an admin's yes. Invites nobody has answered or
   sent stay as notes on Members. A member has no number, and neither has an archived crew.
3. **The list is in the same order for everyone:** who has joined, by name, then who is invited, by name. You are in your place.
4. **Beside the crew link, for an admin:** "Anyone with this link can ask to join. An admin will let them in."

**Adding, changing and leaving**

5. **Make the crew needs only a name,** for a crew made on its own, and then opens Members (changes 4a, item 9). Making one
   from a game stays as it is: a name without an email doesn't get in.
6. **Copy their link is on an invited person's sheet.** Until launch it's the only way to bring in most people.
7. **A member changes their own name,** from their own row. The sheet's heading is "The crew calls you"; everyone else's says
   "The crew calls them" (Zach, 1 Jan). Leave is only at the foot of the page (Zach, 1 Jan, after his look; the sheet had it too).
8. **There is no Leave when nobody else has joined,** whether the others are invited or there are none. Delete crew, in Settings,
   does that, and can be undone for 30 days. The database refuses it too. Deleting an account still deletes such a crew (D46).
9. **A member's suggestion can be approved as a past member, too.** Their email goes onto that person, who is invited.
10. **Someone who asked by the link and is invited already, at an email they've confirmed, becomes that person.** The past member
    choice isn't offered.

**Words that differ from the boards**

11. Correcting an email that will send: the button says "Save and send invite".
12. With more than one admin, it's "an admin", not one admin's name.
13. "We'll email them an invite." only when that address can be emailed. Otherwise it says to send them their link.
14. "This email is deleted on Jan 28" waits for part 7, which is what deletes it.
15. An address emailed already that day, by this crew, says so and offers their link. Correcting an email and changing it back, or
    removing someone and adding them again, gets there.

**How it's built**

16. Members has the crew page's header (54px row, 6px above), so the arrow and the dot don't move. It's one component, apart from
    its page, so P4-06 can put it in a panel.
17. **When many people change at once, the reads are grouped:** one every few seconds at the most, not one for each change.
18. **Nobody already pending is emailed because sending was turned on.** An email starts only from a save, or from a tap on Send
    invites, Send again or Follow up. Nothing looks for people who are pending.
19. The 100 emails a day that invites share with sign-in codes is on the launch list (`DOMAIN_AND_EMAIL.md`).
20. Everyone in a crew is told when it's deleted for good (#1865).

Four PRs: 021; then Members; then adding, links and past members; then sending. Zach looks at each of the last three.

Not drawn, built from the parts there are, and shown at the look: Send invites and what it says after, an email that is already
waiting for approval, two people with one name, a past member with no games, Members in an archived crew (the list and Leave), a
big crew, loading, a failed read, Show more, and the line under Admin.

**As built (the Members PR),** where it differs from the boards until sending is on, or wasn't said:

- The line on Suggest someone ends before "emailed". The nudges, Send again,
  Add someone, the crew link and Past members aren't there yet.
- Your own row says "(you)" after your name, on the fill for you among others, in its place by name. In an archived crew too.
- The heading over everyone who waits is "Waiting for your OK", not "Suggested": someone who used the link wasn't suggested.
- **The button says what a yes does** (Zach, 1 Jan). "Invite" for someone a member suggested, who hasn't agreed to anything yet;
  "Add to the crew" for someone who asked by the link, who is then in. Both stay once sending is on. On that card, "Invite"
  replaces the board's "Add and invite".
- **The number is on the crew's page too,** beside the people icon and inside the link to Members: the same pill and count as on
  Crews. It's counted in the read the page already makes, for an admin only, and changes when the faces do.
- **The name on someone's account is under their crew name** (Zach, 1 Jan), once they've joined: in the list and on their sheet, for
  everyone, your own included. Not when it's the same name, ignoring case and the spaces around it, and never an email. Two people
  it doesn't tell apart also say when they were added. It's in the read the list already makes.
- **"Remove from crew" is red words under Save,** here and on New crew's person sheet, where "Name in this crew" stays. Asked, the
  card is above Save. "Mom's history will no longer include games from Mom, Dad & me.", and for leaving, "Your history will no
  longer include games from Mom, Dad & me."
- **Cancel and Save sit side by side** on a person's sheet, your own, and New crew's (Zach, 1 Jan): a small Cancel and a big Save,
  which is the rule wherever the two sit along the bottom. Save is off until the name or the role (or New crew's email) differs
  from what's saved. Then a tap outside does nothing; Cancel, Escape and back drop the changes. While Remove is asked, both are
  hidden. A new name that saved beside a role that didn't is said, and Save does the rest. Suggest someone has the same pair (Zach, later on 1 Jan),
  and a tap outside does nothing once something is typed.
- An admin has no role choice on their own sheet. An only admin who wants out chooses another from Leave.
- An admin sees everyone who waits. A member sees only the people they suggested, with no email.
- In an archived crew the rows don't open, and nobody waits.
- The list is read at most once every 5 seconds however many people change, and a page where nothing changes asks for nothing.

**As built (adding, links and past members),** the same way. Nothing in it sends an email or says it will:

- **Add to crew** (Zach, 1 Jan) is a name, an email, and a small Cancel beside Add. It stays open after Add, ready for the next
  person. Under the email, in the space its own message uses, is who was just added: a check, "Georgina Craig is added", and
  "Copy their link" as words at the right. If someone else has that name: "Georgina Craig is added. Someone else has that name too."
  It goes as soon as anything is typed, and the fields and buttons never move. Once somebody has been added and both fields are empty, Cancel says Done. The name
  field is "Name", here and on New crew's person sheet: "The crew calls them" is only for someone already on the list.
- **A sheet that ignores a tap outside always shows a Cancel,** or Done as above (Zach, 1 Jan). So Invite back, Suggest someone and
  the question whether someone waiting was in the crew have the pair too.
- **The card for "this is done"** (Zach, 1 Jan) is for when it's the only thing on the sheet or page, and there's something to do or
  read next: "Dave is invited", "Send this link only to Dave.", Copy their link. It's never above fields somebody is still using:
  that's one line, as in Add to crew. With nothing next, use the toast. A page that is only a confirmation keeps its centered check. It shares its code with the winner's card, and gold stays the winner's. Part 8 uses it too.
- An email that's waiting for an admin's OK is refused while it's typed, and one that's in the crew when Add is tapped, both under
  the field.
- **Share link is beside + Add someone,** for an admin (Zach, 1 Jan), and opens a sheet of its own. Share link there opens the phone's own
  menu, and closing that isn't a mistake. A browser without one has Copy link as the main button. Nothing is typed in it, so a tap
  outside closes it.
- **The crew link is made the first time that sheet opens,** because Safari needs it ready before the tap. It's the same one for every
  admin until it's reset. Reset asks first, and the old link stops working. If the phone won't copy, the link is shown.
- **Inviting a past member back** has the line style of removing (Zach, 1 Jan): "Dave's history will include games from Mom, Dad & me
  again."
- **Only Dismiss is left** when a yes is refused because that email is in the crew already (Zach, 1 Jan).
- **A yes asks who they are only when the crew has past members,** on a sheet with "No, someone new" picked.
- Someone removed who never finished anything and never joined isn't a past member: nothing is left of them.
- When a request can't reach the server, every card says "Couldn't save. Try again.", or what fits (#1879).
- **"Add" stays "Add" once sending is on** (Zach, 1 Jan). The line under the email says what gets sent.

**As built (sending):**

- **The line under an email** says whether it has an account, and what happens: "We'll email them an invite.", "We'll ask them to
  join." for someone with an account, or "You can send them their link." when that address can't be emailed. Previews can't send,
  so there it's always the last.
- **The line after Add says what happened** (Zach, 1 Jan): "Georgina Craig is added. Their invite is on its way.", or "Georgina
  Craig is added. Send them their link." when it can't be emailed now (not in `EMAIL_ONLY_TO`, over a limit, emailed already that
  day, or the asking failed). "Copy their link" is at the right in both. "Dave is invited" has the same in its second line, and a
  yes to a suggestion says it in a toast.
- **An invited person's sheet has their email,** with Send again in the field (Send invite, when they never had one). Once the email
  differs, Send again goes and the button says "Save and send invite", or "Save" when that address can't be emailed. It's off until that
  is known. The name, the role and the email save in that order, and when one doesn't the sheet stays and says which. Saved but not
  emailed, it stays and says why, with their link there. The same address again saves nothing and sends nothing.
- **Send again for someone "Not sent"** (Zach, 1 Jan): a send that failed doesn't count toward the one a day, so it's tried again at
  once. When the day's email did go and failed after (a bounce, Part 7), it says "We tried this address today. Fix the email, or try
  again tomorrow." Everyone else reads "This address had an invite in the last day. Try again tomorrow."
- **The two reminders** are over the list, for an admin. "2 people are ready to invite" counts who was never emailed. "2 people
  haven't joined yet" counts who was emailed more than a day ago, because a crew emails an address once a day. Not sent, Sending and
  declined are in neither.
- **Send invites and Follow up** are one sheet: everyone ticked, Cancel, and "Send to 2". Follow up has a note on top. When all of them go
  it closes with a toast. Otherwise it stays: how many went, and each of the others with the reason.
- **New crew's line** also says who can't be emailed: "You can send Mom and Sam their link."
- **A game that has a crew already** emails nobody when New crew is sent for it: the crew's id is made on the phone, and the server
  sends only when that's the crew that was made.
- **Asking for an invite is in one file,** `src/server/lib/sendInvites.ts`, with the people just saved or ticked. That's what holds item 18.

## 6. Who can see a game

"Everyone in Mom, Dad & me can see this game." or "Only you can see this game." It's one entry in `vocabulary.ts`, used
in two places: under the crew on Who's playing, before Start, and in a small sheet from the crew's dot on a game. The sheet
has the line and a button, "Go to Mom, Dad & me".

When a finished no-crew game has everyone but one in a crew, that crew is offered first: "Add it to Mom, Dad & me? Steve
stays a guest." New crew comes second. When two crews fit, neither is offered, as now. At least two of the crew have to have
played, or a game of two would fit every crew you're in.

## 7. What the database needs

017 is P3-16's (Cancel while correcting scores, `GAME_LOOP.md` section 5), and 018 is Part 3's, so Part 4 starts at 019. Each migration is its own PR, pushed by Zach before the code that reads it.

| Migration | Part | Change |
|---|---|---|
| 016 | 2 | `crew_stats`: played, won and rounds of golf for each person. `crew_but_one`: the crew that has everyone in a game but one. `make_crew`: a crew and its people in one step, with no game. `email_has_account_for_new_crew`: the email check for it. `my_crews`: the Crews tab's list |
| 017 | P3-16 | Not a crew page: the copy a correction keeps, and `cancel_correction` |
| 018 | 3 | Everyone in a crew is told, on their own topic, when its name, color, icon, archived or deleted state changes. An archived crew takes nobody new and keeps its look. The day it was archived is the database's. `delete_crew_now` only for a crew that is deleted already; the worker then deletes it 200 games at a time. An index for every key to a person, a game or a crew |
| 019 | 4 | On `person_contacts`: the keyed hash, `failed_at`, `declined_at`. The stop list, in `private`, with no grants. Stop and allow again, for our server only. Invites waiting for me, join and decline, by confirmed email. The inviter on the preview, and "Is this you?". The cap for each address. A send in two steps: the address, then, for its hash, the words, without other people's names. The old form of `invite_to_send` stays for the code that is out |
| 020 | 5 | For `/invite`: the invited address masked, the crew and their own name for someone already in it, and the invited person's name only to someone signed in. The stop page knows a stop that an account has lifted |
| 021 | 6 | `past_members`, and `invite_past_member`: back to invited, as the same person. `people_waiting`: who an admin has to answer, with their email. `review_suggested` can say which past member someone is, and matches an invited person only by a confirmed email. `my_crews` counts who is waiting. `crew_invite`: the crew's link, copied or reset in one step. `create_crew_from_game` takes the id the phone made, so nobody is emailed for a crew the game already had. The only one who has joined can't leave. Members hear that a crew is gone for good (#1865). Drops the old `invite_to_send` |
| 022 | 7 | A bounce marks its send as failed and sets `failed_at`. The daily clean-up, by `failed_at` alone |

**What each screen costs**

| Screen | Requests |
|---|---|
| Crews | your crews and your waiting invites, once |
| A crew | the crew, its faces, and one page of games. One live topic for the crew and one for each game that's on, as Home has: scores go only to a game's own topic. It grows with what's being played now, never with history |
| Stats | one query, when the tab is opened. It grows with the crew's games, so it gets a row in `WATCHLIST.md` |
| Members | one request: the crew, 50 people, and for an admin who is waiting and how many are past members or not sent. It listens on the crew's live topic, as the crew page does |
| Past members | a page of 50, when it's opened |
| A crew's name, color or icon changes | the save. The new look comes in the message, one for each member with an account, and no screen reads again |
| A crew is archived, brought back, deleted or restored | the save, the same messages, and one read by each phone with a list or that crew open. People with something of a deleted crew's on Home get a second message, from migration 005 |
| Any of them, when nothing changes | nothing |
| An invite | one email. Resend's free 100 a day is shared with sign-in emails once P3-15 is done |

No new service, and no plan change.

## 8. The parts

Each is one thread, starts with a Phase 0 report and stops.

1. **Drawings (P3-11).** Done by the PM Claude on the canvas, after this spec. No build thread. The list is section 9.
2. **The Crews tab and the crew page (P3-02, P3-13).** Migration 016, New crew, and who can see a game. **STOP: Zach looks.**
3. **Settings, archive and delete (P3-03, P3-06).** Migration 018 first, in its own PR: the
   permissions were there, but nobody was told of a change. Then the screens. **STOP: Zach looks.**
4. **The invite rules (P3-07).** Migration 019 and its tests, then the worker and the email's words. No screens. Between the
   two, Zach pushes 019 and adds `EMAIL_HASH_KEY` on Vercel (`DOMAIN_AND_EMAIL.md`).
5. **Invites and joining (P3-07). The riskiest part.** `/invite`, the crew link, the stop page, the Invited card. It's where a
   stranger with a link becomes someone who can see a crew's games, and it crosses signing in, signing up and joining.
   **STOP: Zach looks.** Nothing can be queued on a preview, so an Invited card there comes from a link: once an admin's link
   for someone is made (`crewInvites.forPerson`), whoever signs in with that confirmed email has the card. No screen has a
   button for that before part 6; 019's PR has a query that does the same.
6. **Members (P3-04, P3-06, P3-14).** Roles, suggestions, leaving, past members. Migration 021. Saving starts to send
   here, after the stop page, so nobody is emailed before they can say stop. **P3-15 has to be done first.**
7. **Failed emails (#1782).** Migration 022, a webhook from Resend for bounces, and the 30 days.
8. **Contact us (P3-08).**
9. **Close out (P3-09, P3-10, P3-12).** Agent testing, Zach's look on a phone, the gate.

**P3-15 is Zach's:** buy putmedownfor.com, verify it in Resend, and point Supabase's sign-in emails at it.
`EMAIL_ONLY_TO` stays limited until launch.

**v1's code.** Deleted in part 5: the old invite page's files, the `invites` router, `inviteLink` and `accessRoute`.
`inviteToken` goes in Phase 6, with v1's trip members. The P3 list in `parkedTests.ts` has to be empty at the gate. `/trips/*` and
`/courses/new` stay as they are, for Phases 4 to 6. v1's sent links open bbmi.app, which this doesn't touch. No new
redirects.

**For Phase 7, not settled here: v1's invited people at the cutover.** They arrive with an email and no invite sent. Are
they emailed, when, and by whom? Do they see an Invited card before anyone has asked them? Whose name is on it? How do
they fit in the 100 emails a day?

## 9. The drawings (P3-11)

Drawn, and approved by Zach on 29 Dec: the canvas page "Phase 3 · Crews", rows 1 to 9. **Use the boards in section 3.** An
old board that has been replaced says so in its title, with the number of the new one.

**Don't use these either:** p-EmailCrew, p-Invite, p-InviteTrip, p-AddToCrew, p-Person, p-PersonEmail,
p-PersonEmailBad, p-PersonEmailKate.

## 10. Tests

Rules in the database get rows in `CREWS_FOUNDATION.md` section 16, allowed and refused, each with a mutation that turns it
red. The ones that matter most:

- **Joining:** a used, ended or corrected invite; the wrong email; an email that isn't confirmed; someone else's waiting invites.
- **Stopping:** opening the link changes nothing. A stopped address isn't emailed when it was saved by a direct call. With
  results and without. A joined crew isn't touched. A send without the key fails.
- **The 30 days:** a refused one and a bounced one go. A held one, one from v1 and one over a limit are still there a year
  later.
- **An outage never starts the count:** five failed tries, from the service being down, our key or sender refused, or
  `EMAIL_HASH_KEY` missing, leave `failed_at` empty, and the person is still there a year later.
- **The email's words** hold no other member's name.
- **Inviting back** reaches the same person id, with their results.
- **One browser test:** add someone, open the invite signed out, sign up, join, see the crew.

**Agent testing (P3-10):** make a crew and invite someone; join from the email; you were invited by mistake, so stop it; ask
to join from a link; bring back someone who left; say who can see the game you're about to start.

## 11. DO NOT

- Build Coming Up, Events, trips, a crew-wide email, or Delete account.
- Send an email from anywhere but the worker, or add someone to a crew without their tap.
- Send from a path that hasn't given the database the hash of the address.
- Put the hash key, or a stopped address, in the database, a log or the repo.
- Clear an email by its age, because it was held back, or because we gave up on sending it. Only `failed_at` counts.
- Do anything when the stop page is opened.
- Show an email to anyone but an admin.
- Make a second person for someone who's coming back.
- Invent a part that isn't in `ds.py`.
- Apply a migration to a hosted database, or merge.

## 12. Done

The CLAUDE.md definition of done, plus: both STOPs looked at, #1782 closed, the P3 parked list empty, agent
findings on the Board the same day, and the phase gate passed.
