// One cached, identified way to read other people's servers.
const AGENT = "PinErrand/0.1 (read-only map note triage; responses are cached)";
const memory = new Map();

/** Fetch JSON, reusing an answer younger than ttl seconds. Errors carry the upstream status. */
export async function getJson(url, ttl, init = {}) {
  const key = url + (init.body || "");
  const hit = memory.get(key);
  if (hit && hit.until > Date.now()) return hit.value;
  const value = (async () => {
    const response = await fetch(url, { ...init, headers: { "User-Agent": AGENT, ...init.headers }, signal: AbortSignal.timeout(20000) });
    if (!response.ok) {
      await response.body?.cancel();
      throw Object.assign(new Error(`${new URL(url).host} answered ${response.status}`), { status: response.status });
    }
    return response.json();
  })();
  memory.set(key, { until: Date.now() + ttl * 1000, value });
  if (memory.size > 500) memory.delete(memory.keys().next().value);
  value.catch(() => memory.delete(key));
  return value;
}

/** A JSON reply that Vercel's edge cache keeps for ttl seconds, so upstream servers are asked once. */
export function reply(body, { ttl = 0, status = 200 } = {}) {
  return Response.json(body, {
    status,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": ttl ? `public, max-age=60, s-maxage=${ttl}, stale-while-revalidate=${ttl}` : "no-store",
    },
  });
}

/** Run a handler and turn a failed upstream call into a plain message. */
export async function guarded(work) {
  try {
    return await work();
  } catch (error) {
    console.error(error.message);
    return reply({ error: error.publicMessage || `Could not read the source: ${error.message}` }, { status: error.status === 404 ? 404 : error.publicMessage ? 400 : 502 });
  }
}

export function badRequest(message) {
  return Object.assign(new Error(message), { publicMessage: message });
}
