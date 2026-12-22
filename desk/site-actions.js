// The page's operations as tools for the agents. Rules live in js/page.js and js/verdict.js.
import { page } from "./js/page.js";
import { forModel, lookAtNote } from "./js/look.js";

const text = (maxLength, description) => ({ type: "string", maxLength, description });

export function registerActions(actions) {
  actions.register({
    name: "get_town",
    description: "Read what the page shows: the town, how many notes are open, how they are sorted so far, which need a walk, the open note and the chosen stops. Changes nothing.",
    effect: "read",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    execute: () => page.summary(),
  });

  actions.register({
    ...lookAtNote,
    async execute({ note }) {
      try {
        return { ok: true, ...forModel(await page.look(note)) };
      } catch (error) {
        return { ok: false, reason: error.message };
      }
    },
  });

  actions.register({
    name: "file_verdict",
    description: "File your verdict on one note and colour its pin on this page. The site checks it against the evidence and refuses with a reason if it does not hold up. Nothing is sent to OpenStreetMap.",
    effect: "write",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["note", "verdict", "note_words", "because"],
      properties: {
        note: { type: "integer", minimum: 1, description: "The note's number." },
        verdict: { type: "string", enum: ["already_mapped", "at_desk", "needs_visit"] },
        note_words: text(200, "A phrase copied exactly from the note, at most 15 words."),
        because: text(240, "One plain sentence, at most 25 words."),
        object: text(40, "The ref of the listed object, such as way/123. Empty if none."),
        tag: text(160, "already_mapped only: the key=value on that object that shows it."),
        edit: text(240, "at_desk only: the exact tag change, as key=value, if the note gives it."),
        look_up: text(200, "at_desk only, without an edit: what to look up and in which public source, in one sentence."),
        question: text(200, "needs_visit only: one question to answer on the spot."),
        reply: text(400, "already_mapped only: a polite closing comment for the note."),
        personal: { type: "boolean", description: "True if the note names a private person or a home." },
      },
    },
    execute: (proposal) => page.fileVerdict(proposal),
  });

  actions.register({
    name: "get_walk_request",
    description: "Get the exact request to send to walk_desk for the chosen stops, or for the nearest pins that need a visit. Call it before walk_desk.",
    effect: "read",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    execute: () => page.walkRequest(),
  });

  actions.register({
    name: "show_walk",
    description: "Draw the loop on the map, in the order walk_desk answered. Call it only after walk_desk gave an order.",
    effect: "write",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["order"],
      properties: { order: { type: "array", minItems: 2, maxItems: 7, items: { type: "integer", minimum: 1, maximum: 7 }, description: "The stop numbers in walk_desk's order, such as [2,1,3]." } },
    },
    execute: ({ order }) => page.showWalk(order),
  });
}
