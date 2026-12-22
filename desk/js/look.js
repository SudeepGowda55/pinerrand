const API = new URL("../api/", import.meta.url);

/** Call this site's own server. A refusal throws with the sentence to show. */
export async function api(name, params) {
  const url = new URL(name, API);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  const response = await fetch(url);
  const body = await response.json();
  if (!response.ok) throw new Error(body.error);
  return body;
}

/** The part of the evidence a model needs, without positions or photo links. */
export function forModel({ note, map_as_of, objects }) {
  return {
    note: note.id,
    opened: note.opened.slice(0, 10),
    note_text: note.comments.map((c) => c.text.slice(0, 500)),
    map_as_of,
    map_now: objects.map(({ ref, metres, tags }) => ({ ref, metres, tags })),
  };
}

export const lookAtNote = {
  name: "look_at_note",
  description: "Read one open note by its number, with the objects OpenStreetMap shows within about 80 metres of it right now. Changes nothing.",
  effect: "read",
  inputSchema: {
    type: "object",
    additionalProperties: false,
    required: ["note"],
    properties: { note: { type: "integer", minimum: 1, description: "The note's number, such as 5523715." } },
  },
  async execute({ note }) {
    try {
      return { ok: true, ...forModel(await api("evidence", { note })) };
    } catch (error) {
      return { ok: false, reason: error.message };
    }
  },
};
