/**
 * Every call the browser makes to this app's own API says which deployment its page came from, so Vercel's Skew
 * Protection answers it from that deployment, not a newer one (#1505, docs/ops/DEPLOYS.md). Next does this for
 * its own navigations and files, never for a `fetch` of ours. `apiFetch.guard.test.ts` holds every call to it.
 */
export function pinHeaders(): Record<string, string> {
  // Read at call time: in the browser Next sets this from the page when it boots. Empty off Vercel.
  const id = process.env.NEXT_DEPLOYMENT_ID;
  return id ? { "x-deployment-id": id } : {};
}

/** `fetch` for a path under `/api/`, pinned. */
export function apiFetch(path: `/api/${string}`, init?: RequestInit): Promise<Response> {
  const pin = pinHeaders();
  if (!pin["x-deployment-id"]) return init ? fetch(path, init) : fetch(path);
  const headers = new Headers(init?.headers);
  for (const [name, value] of Object.entries(pin)) headers.set(name, value);
  return fetch(path, { ...init, headers });
}
