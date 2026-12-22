import { api } from "./look.js";

// The rules a verdict must pass before it colours a pin. The model proposes; this file decides.
export const VERDICTS = {
  already_mapped: { label: "Already mapped", short: "mapped", hint: "The map shows it. The note can be closed." },
  at_desk: { label: "Fix from your desk", short: "desk", hint: "The note says enough, or the answer can be looked up." },
  needs_visit: { label: "Needs a walk", short: "walk", hint: "Someone has to look." },
};

const plain = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const refuse = (reason) => ({ ok: false, reason });

/** Check one proposed verdict against the evidence the page fetched. Returns {ok, reason} or {ok, reading}. */
export function checkVerdict(proposal, evidence) {
  const { note, verdict, note_words = "", because = "", object = "", tag = "", question = "", edit = "", look_up = "", reply = "", personal = false } = proposal;
  if (!evidence) return refuse(`Read note ${note} with website_look_at_note first.`);
  if (evidence.note.status !== "open") return refuse(`Note ${note} is no longer open.`);
  const said = plain(evidence.note.comments.map((c) => c.text).join(" "));
  if (!plain(note_words) || !said.includes(plain(note_words))) return refuse("note_words must be copied exactly from the note.");
  const found = object ? evidence.objects.find((o) => o.ref === object) : null;
  const gone = evidence.named.find((o) => o.ref === object && o.deleted && Date.parse(o.deleted) > Date.parse(evidence.note.opened));
  if (object && !found && !gone) return refuse(`${object} is not in the list of objects near this note.`);
  if (verdict === "already_mapped" && !gone) {
    const [key, ...rest] = tag.split("=");
    if (!found) return refuse("already_mapped needs the ref of one listed object, or of a named object deleted after the note was written.");
    if (found.tags[key] !== rest.join("=")) return refuse(`${object} does not carry ${tag || "that tag"} in the list. Copy key=value from it.`);
  }
  const tagChange = /^[\w:-]+\s*=\s*\S/.test(edit);
  if (verdict === "at_desk" && !tagChange && look_up.trim().length < 12) return refuse("at_desk needs the exact tag change in edit, as key=value, or what to look up and where in look_up.");
  if (verdict === "needs_visit" && !question.trim().endsWith("?")) return refuse("needs_visit needs one question ending in a question mark.");
  return {
    ok: true,
    reading: {
      note, verdict, note_words, because, personal,
      ...(found && { object, metres: found.metres }),
      ...(gone && { object }),
      ...(verdict === "already_mapped" && { reply, ...(gone ? { removed: true, since: gone.deleted, version: gone.version } : { tag }) }),
      changed: evidence.named.filter((o) => Date.parse(o.last_edit) > Date.parse(evidence.note.opened)).map((o) => ({ ref: o.ref, on: o.last_edit, deleted: Boolean(o.deleted) })),
      ...(verdict === "at_desk" && (tagChange ? { edit } : { look_up })),
      ...(verdict === "needs_visit" && { question }),
    },
  };
}

/**
 * Check a proposal, then its date. "Already mapped" means the map changed after the note was written, not merely
 * that it shows the thing: a tag's date comes from the object's history, a deletion's is already in the evidence.
 */
export async function proveVerdict(proposal, evidence) {
  const checked = checkVerdict(proposal, evidence);
  if (!checked.ok || checked.reading.verdict !== "already_mapped" || checked.reading.removed) return checked;
  const { object, tag } = checked.reading;
  const { opened } = evidence.note;
  const { history } = await api("history", { ref: object, tag, opened }).catch(() => ({}));
  if (!history) return refuse(`Could not check when ${object} gained ${tag}. Choose needs_visit, or try another tag.`);
  if (Date.parse(history.since) < Date.parse(opened)) return refuse(`${object} already had ${tag} on ${history.since.slice(0, 10)}, before this note was written on ${opened.slice(0, 10)}, so it does not answer the note. Choose at_desk or needs_visit.`);
  Object.assign(checked.reading, { since: history.since, version: history.version });
  return checked;
}
