// Call counts per visitor and for the whole site, kept in Vercel's runtime cache.
// shortcut: counts are read then written, so a burst can slip a few calls over; use Redis INCR if the site gets busy.
const local = new Map();

async function store() {
  if (!process.env.VERCEL) return null;
  const { getCache } = await import("@vercel/functions");
  return getCache({ namespace: "pinerrand-calls" });
}

async function bump(cache, key, seconds) {
  const slot = `${key}:${Math.floor(Date.now() / 1000 / seconds)}`;
  const count = Number((cache ? await cache.get(slot) : local.get(slot)) || 0) + 1;
  if (cache) await cache.set(slot, count, { ttl: seconds });
  else local.set(slot, count);
  return count;
}

const PER_MINUTE = 30;
const PER_DAY = 160;
const SITE_PER_DAY = 1500;

/** Null when the call may go ahead, or the sentence the visitor reads. */
export async function overLimit(request) {
  const who = request.headers.get("x-real-ip") || "local";
  const cache = await store();
  const own = " To keep going, add your own key in AI model settings.";
  if (await bump(cache, `m:${who}`, 60) > PER_MINUTE) return "That is a lot of reading in one minute. Wait a moment and try again.";
  if (await bump(cache, `d:${who}`, 86400) > PER_DAY) return `You have used today's free reading on this site.${own}`;
  if (await bump(cache, "d:site", 86400) > SITE_PER_DAY) return `This site has used up today's free reading.${own}`;
  return null;
}
