/**
 * The site's own address, with no trailing slash, for links and API calls made off the page. Production names
 * its domain; a preview is itself. The one place this is worked out: `siteUrl.guard.test.ts`.
 */
export function siteUrl(): string {
  if (process.env.NEXT_PUBLIC_SITE_URL) return process.env.NEXT_PUBLIC_SITE_URL;
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
  return "http://localhost:3000";
}
