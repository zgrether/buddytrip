# Itinerary — Phase 6 brief

The input for the Itinerary part of Phase 6 (`TRIPS_IN_CREWS.md`, REDESIGN_PLAN.md §7).
**Decisions live in the plan, not here:** D29 (8)–(10) for the Itinerary, its header and
navigation, with D15, D21, D27 (3) and D28. The drawings are on the Workflow Wireframes canvas,
trip row: p-Itin (organizer), p-ItinCrew (member), p-ItinAdd, p-ItinSuggest, p-ItinEdit,
p-ItinStay (the house), p-ItinScrolled (collapsed header). This file holds what the spec needs
beyond those: today's code, its known problems and where each lands, Zach's answers that still
stand, and what is still open. A new ruling goes in the plan; this file only points to it.

*History: written 2026-11-09 as a survey and proposal, parked as Later; pulled into Phase 6 on
2026-11-19 and cut to this brief on 2026-11-29, once D29 replaced the proposal.*

## What it replaces (today's code, main @ #1698)

Four surfaces describe the same trip:

| Surface | Who sees it | Editable | Holds |
|---|---|---|---|
| **Agenda** tab (`ScheduleTab.tsx`) | Owner/Organizer only | Yes — drag to days, reorder, link games | `schedule_items`: activities + golf rounds (course, tee times) |
| **Lodging** tab (`LodgingTab` / `LodgingPanel`) | Owner/Organizer only, not in idea phase | Yes — add property, Confirm pill | `logistics_items` type=lodging |
| **Crew** tab travel (`TravelControls`) | Everyone, own row | Own travel only | `trip_members` arrival/departure fields |
| **Home itinerary** (`ItineraryView`) | Everyone | **No** — filters and links only | Built from confirmed schedule + confirmed lodging + travel |

## Known problems, and where each lands

| Today | In the new design |
|---|---|
| Members never see Agenda or Lodging; organizers author in two tabs and check the result in a third | One Itinerary tab for everyone. Organizers see Suggested and Tentative inline, members see Confirmed, and "See it as the crew does" previews it (D29 (8)) |
| "Confirmed" means three things: golf needs tee times; an activity is confirmed by having a date (dragging confirms); lodging needs a tap *and* dates. The setup guide and the tab dot disagree on lodging | One state model for every kind: Needs details → Tentative → Confirmed (D29 (8)). **Open:** what "details" means per kind (can a golf round be Confirmed with tee times TBA?) |
| Ordering disagrees: the agenda orders by drag position, the itinerary by time except agenda-vs-agenda, so 7pm can sit above 6pm | Times aren't required (Zach, 9 Nov), so a day keeps drag order. **Open:** how timed and untimed items mix in one day; the card design pass (P0-76) places the time |
| Lodging shows twice on Home (summary block + check-in/out cards) | The house lives in the trip header (ring dock and house switcher, D29 (9)); check-in and check-out are the only items on a folded past day |
| Overloaded columns: activity venue in `course_name/location`; lodging platform in `transport_type`; transport/general/pickup unused | The new schema (Phase 1) gives each its own column; every item has a Where field and directions (D29 (8)) |
| Lodging ideas → booked lodging is a one-time client copy; price and notes are lost; no link back | Carried intact with a link back to the idea (spec item) |
| Tee times live in three unsynced places: `schedule_items.tee_times`, `games.tee_time`, `play_groups.tee_time` | A trip game is an itinerary item (D29 (7)), so the item and the game are one thing with one tee time. Where it is stored is Claude Code's call in the spec |
| Quick-info tiles (door code, wifi) aren't tied to the property they describe | A tile can belong to a place; the house switcher shows that house's Door and Wi-fi (D29 (9)) |
| Past trips use a separate legacy view | The past-trip recap (REDESIGN_PLAN.md §7) |

## Zach's answers (2026-11-09) that still stand

- **The agenda is a workspace; the itinerary is the official plan.** Kept, on one tab: Tentative is
  the workspace (organizers only), Confirmed is the plan (everyone).
- **Lodging stays off the itinerary until it's booked.** The ideas list holds the places being
  discussed (and remembered for next time); booked = confirmed = on the plan.
- **Times aren't forced.** They're rarely known except for booked items, so ordering is drag.
- **Open slots** ("Dinner Thursday · pick one") are itinerary items decided by suggestions and
  votes (D27 (3)); drawn as slot cards on p-Itin.
- **Each person's travel in the itinerary,** if it fits. *Not drawn yet.*
- **Assign people to a lodging** when there's more than one place, so everyone knows where to go
  and how to get to the others. *The house switcher is drawn; assignment isn't.*
- **Transport as itinerary items** ("do I need a car? how many cars do we have?"). *Not drawn yet.*
- Rooms and beds: later.

Overtaken: "trips and competitions are separate; the only link is a golf course on an agenda item"
→ trip games are itinerary items, and a competition groups some of them (D29 (7)).

## v1 bugs not to carry

v1 is frozen (D19), so these won't be fixed there; the spec makes sure the new build doesn't
repeat them.
- Lodging shows twice on Home: the summary block plus inline check-in/out cards
  (`ItineraryView.tsx:128-130` says inline is excluded; `:318-322` includes it).
- Locking a destination drops each lodging idea's price note and notes (`IdeaZonePanel.tsx:1438-1458`).
- The setup guide counts any lodging as done (`useSetupProgress.ts:39`); the Lodging tab dot wants
  confirmed + dated (`page.tsx:498-501`).

## Still open for the spec

- What "needs details" means per kind (above).
- Travel lines, house assignment and transport items (above).
- Whether the trip tab bar keeps icons and badge dots at 4 tabs.
- The card design pass (P0-76), including a member's suggestion with no day in the organizers'
  Not on a day yet tray.
