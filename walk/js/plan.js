const API = new URL("../api/walk", import.meta.url);

/** Ask this site's own server for the loop. A refusal comes back as {ok: false, reason}. */
export async function fetchWalk(stops) {
  const url = new URL(API);
  url.searchParams.set("stops", stops);
  const response = await fetch(url);
  const body = await response.json();
  return response.ok ? body : { ok: false, reason: body.error };
}

export const planWalk = {
  name: "plan_walk",
  description: "Put two to seven stops into one walking loop. Returns the order, kilometres, minutes, and the driest daylight hour to leave in the next three days. Changes nothing.",
  effect: "read",
  inputSchema: {
    type: "object",
    additionalProperties: false,
    required: ["stops"],
    properties: { stops: { type: "string", minLength: 7, maxLength: 200, description: "Stops as latitude,longitude pairs joined by semicolons, copied exactly, such as 53.7997,-1.5492;53.8010,-1.5450" } },
  },
  async execute({ stops }) {
    const { line, ...walk } = await fetchWalk(stops);
    return walk;
  },
};
