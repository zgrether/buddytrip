# Joining a crew, for developers

The player's page is [Joining a crew](../guide/JOINING_A_CREW.md). This one has the exact rules, and where the code is.

## The rules

**What `/invite?token=` shows.** Opening it never changes anything, because mail scanners open every link.

| Who opens it | One person's invite | The crew's link |
|---|---|---|
| Signed out | The crew, who sent it, and the sign-in form | The crew, **Ask to join**, then the sign-in form |
| Signed in with the invited address | **Join** | **Ask to join** |
| Signed in with another address | "Are you Dad?", with the invited address partly hidden | **Ask to join** |
| Has asked already | As above | "Asked to join" |
| Already in the crew | "You're already in", or the crew itself when the invite is their own used one | The crew |
| Anyone, once it's used | "This invite has already been used" | "This invite doesn't work any more" |
| Anyone, once it's ended, corrected, dismissed, or the crew is archived or deleted | "This invite doesn't work any more" | The same |

- **What it tells grows with who asks.** Signed out, it never has the invited person's name. The full address is never sent
  to the page: the database hides it.
- **Only a code typed on that page joins by itself,** and only at the invited address. Google and a password still need the tap.
- **Admin** is given only to someone who joins with the invited address. Anyone else joins as a member.
- **The crew's link never lets anyone in.** It adds a request, which an admin approves.
- **A new account** says its name after joining by an invite, and before asking by a link, since the admin reads it.

**The cards on Crews** are for the confirmed address of whoever is signed in, and only for crews whose admin sent the invite or
made its link. Someone who is only listed has no card. Dismiss ends that invite and its link.

**The Welcome card** shows once, after joining by an invite or a card. Its numbers are left out until the crew has a game on or
finished. "This week" is the last seven days.

## How it works

`/invite` is read on the server, because the middleware refuses any tRPC call from someone signed out. `inviteView` asks the
database two questions, what the invite is and what it is to this person, and turns the answers into one `shows` value. The
screen only draws that. A read that fails is an error with **Try again**, never "doesn't work any more".

Every sign-in goes through `/welcome` or comes back to the invite, so a free sheet is saved and a new account gets its name on
the way. Where they were going is in the address the whole time, so closing the tab or signing in with Google doesn't lose it.

When a session has ended, Join, "Yes, I'm Dad" and Ask to join are refused. The page then turns into the one for someone signed
out, at the same address, so the invite is kept (`useAsSignedOut.ts`). The signed-out card isn't used here.

Joining goes to `/crews/<id>#welcome`. The part after the `#` is what opens the Welcome card, and closing the card removes it.

Nothing tells a phone that it was invited. Crews reads the invites each time it's opened, and the tabs read them when a page is
opened and the last answer is five minutes old. A page left open asks nothing.

Each rule is checked in the database, not only on the page:

| Function | What it does |
|---|---|
| `invite_preview` | The invite, for anyone with its link |
| `invite_and_me` | What it is to the person signed in, with the address hidden |
| `accept_invite` | Joins with a link |
| `my_waiting_invites`, `join_waiting_invite`, `decline_waiting_invite` | The cards. The last two refuse anyone but the invited address |
| `request_to_join` | Asks by the crew's link |

## Files to open first

| File | What it does |
|---|---|
| `src/server/lib/invitePage.ts` | Who sees what |
| `src/components/signed-out/InviteScreen.tsx` | Draws it |
| `src/components/signed-out/SignIn.tsx` | The sign-in form, here and on `/login` |
| `src/server/routers/crewInvites.ts` | Join, ask, the cards and the links |
| `src/components/play/InvitedCards.tsx`, `CrewWelcome.tsx` | The two cards |
| `src/hooks/useWaitingInvites.ts` | When the cards and the dot are read |
