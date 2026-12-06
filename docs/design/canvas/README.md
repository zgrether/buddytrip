# The style guide's recipes

The **Style guide** page on the brand kit canvas ("Put Me Down For — brand kit", page *PMDF · Style
guide*) is the one reference for how the redesigned app looks. Every board on it is rendered from
`ds.py` in this folder, and the drawings on the Workflow Wireframes canvas are built from the same file,
so a drawing and the guide cannot disagree.

- `ds.py`: the tokens and parts. Each part says whether it is **Ruled** (a ruling names it),
  **Drawn** (in use on approved boards, never ruled on its own) or **Open** (not defined). Its sources are
  `claude/PALETTE.md`, `TYPOGRAPHY.md` and `BRAND.md` "The app look".
- `styleguide.py`: renders the guide's boards: `python3 docs/design/canvas/styleguide.py <outdir>`.

**The rule:** if a part is not in `ds.py`, it is not defined. Drawing it anyway is a question for Zach,
not a decision to make in a drawing. Once he rules, the part goes into `ds.py` and onto the guide in the
same change.

`TYPOGRAPHY.md` stays the authority for type; `ds.py` mirrors its roles and changes with it.
These are canvas tools, not app code: the app's own tokens are written in the Phase 0 `BRAND_TOKENS.md`
and the rules update (REDESIGN_PLAN.md, Phase 0), using this guide as the visual reference.
