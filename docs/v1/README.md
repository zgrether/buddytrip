# v1 references

How the v1 app (BuddyTrip, on the `v1` branch, serving bbmi.app) works, kept on `main` only because v1's code is
still here and its comments point at these files. **They are not rules for the rebuild:** `CLAUDE.md`, the
D-numbers and the specs are. Read one when porting the thing it describes; where it disagrees with a D-number,
the D-number wins.

When the rebuild replaces the code a doc describes, delete the doc in the same PR. When this folder is empty,
delete it.

| Doc | Describes |
|---|---|
| `COMPETITION_ENGINE.md`, `GAME_FORMATS.md`, `BUILD-PLAN-composable-competitions.md` | The competition engine, game formats and the composable-competitions rulings |
| `CLINCH_AND_PODIUM.md`, `mockups/points-clinch/` | Points cups: clinch watch, place locks, podium |
| `PICKEM-SPEC.md` | Pick'em, reconstructed from the code |
| `PERMISSIONS.md` | Who can do what in v1 (trip roles); the rebuild's roles are D21 and the spec |
| `STYLE_GUIDE.md` | v1's look (`--color-bt-*`); the rebuild's is `docs/design/` |
| `NOTIFICATIONS.md` | v1's push notifications |
| `LIMITS_AT_SETUP.md` | Player limits at setup |
| `TRACKER.md`, `DEFERRED.md` | v1's roadmap and its deferred list; the Rebuild Board replaces both |
| `audits/` | v1 audits code comments cite: data freshness, game routes, navigation, RLS, rules, silent writes, environments |
