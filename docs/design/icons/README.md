# Icons

`lucide/`: the app's own utility icons, copied from lucide-static 0.577.0 (ISC, `LICENSE-lucide`), the
same version as `lucide-react` in package.json. One file for every lucide icon imported in `src/` (109 on
11 Dec 2026), plus `user` and `utensils`, which the redesign's bottom bar and itinerary tiles add.
Drawings read them through `ds.icon(name)` and never draw their own (Zach, 11 Dec). The style guide's
Icons board groups them by job.

Game types use the drawn glyphs in `../glyphs/`; crews and people use `../marks/`.
