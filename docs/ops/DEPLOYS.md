# Deploys and open tabs

Vercel's Skew Protection lets a tab that was opened before a deploy keep talking to the deployment that served it.
Next pins its own navigations and files; `src/lib/apiFetch.ts` pins our API calls (#1505).

**Setting** (project `pmdf`, Settings → Advanced → Skew Protection): on, **Maximum Age 7 days** (Zach, 26 Dec
2026). It comes with the Pro plan.

## What a pinned tab means

- A server fix reaches an open tab only when it reloads.
- The old server reads the new database. From launch, dropping a column or function waits 7 days after the code
  stops using it (`CLAUDE.md`, Database and migrations).

## A tab older than 7 days

Vercel's documentation says a request naming a deployment older than the Maximum Age is answered by the current
one, not refused. So an old tab behaves as it did before pinning: it works unless that call's shape has changed.
If it has, a save shows the error toast and a screen that can't load shows its error state; reloading fixes both.
Not tried on our project.

## Cutting off a bad old version

If an old version does harm (it writes wrong data, or has a security hole), don't wait out the 7 days: deploy the
fix, then set Vercel's **Skew Protection Threshold** on that deployment. Requests from anything older are then
answered by the current deployment. Tabs keep their old screen code until they reload, so the server must still
refuse what the old code gets wrong.
