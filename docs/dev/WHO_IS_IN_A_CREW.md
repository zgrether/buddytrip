# Who's in a crew, for developers

The player's page is [Who's in a crew](../guide/WHO_IS_IN_A_CREW.md). This one has the exact rules, and where the code is.

## The rules

| | Admin | Member |
|---|---|---|
| The list: joined by name, then invited by name | Yes | Yes |
| An invited person's email and how their invite stands | Yes | "hasn't joined yet" |
| Who is waiting | Everyone, with their email | Only the people they suggested, with no email |
| Add or dismiss someone who waits | Yes | No |
| Suggest someone | No | Yes |
| Add someone, and share, copy or reset a link | Yes | No |
| Correct an invited person's email, and send invites | Yes | No |
| Past members, and inviting one back | Yes | No |
| Change a name | Anyone's | Their own |
| Change a role, or remove someone | Anyone's but their own | No |
| Leave | Once the crew has another admin | Yes |

- **A name here is that crew's only.** The name on someone's account is a different one. Once they've joined, everyone in the crew
  sees it under the first, in the list and on their sheet. It isn't shown when the two are the same but for case and the spaces around
  them, or when it's an email.
- **Two joined people with one name** whose account names are the same too, or both left out, also say when they were added.
- **Nobody sees a member's email.** The address of someone who asked by the link is shown only while they wait, and only if
  they've confirmed it.
- **Add to the crew,** for someone who asked by the link, makes them a member. If their confirmed address was already invited,
  they become that person.
- **Invite,** for someone who was suggested, makes them invited, and emails them.
- **A yes can be someone who was in the crew.** Their login, or the suggested address, goes onto the past member. It's asked only
  when the crew has any.
- **Adding someone with a past member's name** asks whether it's them, and Add is off until it's answered. Names match whatever
  the case.
- **A past member comes back as a member,** never an admin, on the same row, so their results are still theirs. Their address was
  deleted when they left, so it's typed again.
- **Their games are counted** from every finished one they played in, on trips and in competitions too. It doesn't say which.
- **The crew link** is one for the whole crew. Opening Share link makes it if there isn't one. Resetting ends the one the admin had, so two admins
  who reset together get one new link.
- **A yes refused because the address is in the crew** leaves only Dismiss.
- **Make the crew** needs only a name for a crew made on its own. From a game, everyone named needs an email.
- **A suggestion always goes through,** even for an address that's in the crew, or a member could find out whose addresses are.
  The admin is told when they add that person.
- **An invited person can be an admin,** but it counts from when they join with the address that was invited.
- **Nobody leaves a crew that no one else has joined.** The page has no Leave, and the database refuses it.
- **Your own row** is marked "(you)" and filled, and stays in its place by name. Its sheet has only your name in this crew.
- **Save on a sheet** is off until something differs from what's saved. From then on a tap outside does nothing. Cancel, Escape and
  back drop the changes. What someone else changes while it's open isn't counted as yours. The name, the role and
  the email are three saves, in that order: when one doesn't go through, the sheet stays open and says which.
- **A save emails the person it saved,** once: Add, New crew, a yes to a suggestion, inviting back, and an email that really changed.
  Dismissing, a yes to someone who asked by the link, a new name and a new role send nothing.
- **Nothing emails people because they are pending.** It takes a save of that person, or a tap on Send invites, Follow up or Send again.
- **The limits** are the database's: a crew emails an address once a day, an address gets three invites a day from everyone, and an admin
  sends 50 a day. Whoever is over one stays pending. A send that failed doesn't count, so it can be tried again at once.
- **An archived crew** has the list and Leave, and nothing else. No row opens.
- **The number** on Crews, and beside the people icon on a crew's page, is how many wait, for an admin. A member has none, and
  neither has an archived crew.

## How it works

`Members` has no page of its own around it, so it can go in a panel. `CrewMembers` is the page, with the same header as the crew's.

Opening it is two reads, the list and who waits, and the crew itself if it isn't cached. Both come 50 at a time. Each sheet opens with what the list already has. A page where nothing
changes asks for nothing: the crew's live topic says that people changed, and the page reads again. That's at most once every 5 seconds
(`PEOPLE_EVERY_MS`), however many people change, and the last change always gets its read. Whoever made the change reads at once.

An admin's read of who waits goes through the database function `people_waiting`, because the address of someone with a login is
on the login. A member's is the table itself, under its policies.

Leaving goes to Crews before the crew's page can say it's gone. An only admin gets the list of members to choose from, and then Leave
is asked again.

The number of past members comes with the list, as one more count for an admin. The page of them is one read of 50, when it's opened.
It isn't live: it reads again after your own changes. Safari only lets a page copy or share during the tap. So the crew's link is
read when its sheet opens, one request, and one person's link, which is asked for when Copy is tapped, goes to `copySoon` as a promise.

`DoneCard` is for something that's done when it's the only thing on its sheet or page and there's more to do. In Add to crew, who was
just added is a line in the space under the email instead (`EmailField`'s `note`), which keeps its room while the next one is typed. `DoneCard` and `ResultCard` are both a `TileCard`.

The number on a crew's page comes with the crew itself (`crews.get`), so it's no request of its own. For an admin that read makes
one more count in the database, alongside the ones for the faces. It's read again when the faces are.

### Emailing invites

`sendInvites.ts` is the only code that asks for an invite (`queue_invites`). After a save, `inviteSaved` looks up the addresses that
were just saved, in that crew, among the people who are pending, and asks for those. It never throws: the save is done by then. The
worker sends them after the response ([The worker](../ops/WORKER.md)), and each row changes by the crew's live topic.

It asks only on Production, and only for addresses `mayEmail` allows. `checkEmail` tells the screen that as `sends`, so the words under an email and on the button
are what will happen. Each save answers with `invite`: what came of it, or null when nothing was asked.

Sending twice is stopped in three places. A second Add is refused, because the address is in the crew. A New crew sent twice finds each address
emailed that day. And the mail service sends one email for each request, however often the worker tries.

The reminders' counts come with the list, as one more read for an admin. Send invites and Follow up read who it is when they open: up to 100
people, which is what one send takes.

The browser tests run where nothing can be sent, so `crew-sending.spec.ts` makes up the live app's answers. Who is really emailed is tested in
`inviteEmails.api.test.ts`, with a fake mail service.

## Files to open first

| File | What it does |
|---|---|
| `src/server/routers/people.ts` | `members`, `waiting`, and every change |
| `src/components/play/Members.tsx` | The list, and who waits |
| `src/components/play/MemberSheets.tsx` | One person, my name, leaving, choosing an admin, suggesting |
| `src/components/play/AddSheets.tsx` | Adding someone, a yes as a past member, inviting one back |
| `src/components/play/SendSheet.tsx` | Send invites, and Follow up |
| `src/server/lib/sendInvites.ts` | Asking for invites, after a save or a tap |
| `src/components/play/ShareSheet.tsx` | The crew link: share, copy, reset |
| `src/components/play/PastMembers.tsx` | The page of past members |
| `src/server/routers/crewInvites.ts` | One person's link, and the crew's |
| `src/lib/mutationErrors.ts` | What a card says when a change fails |
| `src/lib/accountLine.ts` | What is under the name of someone who has joined |
| `src/lib/crewChange.ts`, `src/hooks/useLive.ts` | What is read again, and when |
| `supabase/migrations/20270101120000_021_members.sql` | The functions behind it |
