import { getJson } from "./fetch.js";

const OSM = "https://api.openstreetmap.org/api/0.6";
const HOUR = 3600;

// Hide a note when any comment holds contact details or talks about the writer's own home.
// shortcut: patterns only, so a bare personal name gets through; note_reader flags those when it reads one.
const PERSONAL = [
  /[\w.+-]+@[\w-]+\.\w+/,
  /(?:\+|\b0)\d(?:[ ()-]*\d){8,}/,
  /\bmy (?:own )?(?:house|home|flat|address|name|phone|number|garden|drive|driveway|neighbou?rs?|car)\b/i,
  /\b(?:i|we) live\b/i,
  /\b[A-Z]{2}\d{2} ?[A-Z]{3}\b/,
];

function tidy(feature) {
  const { id, date_created, status, comments } = feature.properties;
  const [lon, lat] = feature.geometry.coordinates;
  return {
    id, lon, lat, status,
    opened: iso(date_created),
    // Mapper names are left out: nobody needs them to sort a note.
    comments: comments.filter((c) => c.text).map((c) => ({ date: iso(c.date), text: c.text })),
  };
}

const iso = (date) => date.replace(" UTC", "Z").replace(" ", "T");
const isPersonal = (note) => note.comments.some((c) => PERSONAL.some((p) => p.test(c.text)));

/** Open notes in a box given as [west, south, east, north], with personal ones counted but not returned. */
export async function notesInBox(box) {
  const data = await getJson(`${OSM}/notes.json?bbox=${box.join(",")}&closed=0&limit=1000`, HOUR);
  const all = data.features.map(tidy).filter((n) => n.comments.length);
  const notes = all.filter((n) => !isPersonal(n));
  return { notes, hidden: all.length - notes.length, read_at: new Date().toISOString() };
}

/** One note, or null when it holds personal details. */
export async function oneNote(id) {
  const note = tidy(await getJson(`${OSM}/notes/${id}.json`, HOUR));
  return isPersonal(note) ? null : note;
}

/**
 * When the map gained one tag, as {since, version}. If even the key came after the note was opened, that is the
 * moment that counts, so a later tidy-up of the value does not hide it.
 */
export async function tagHistory(ref, tag, opened) {
  const [key, ...rest] = tag.split("=");
  const value = rest.join("=");
  const { elements } = await getJson(`${OSM}/${ref}/history.json`, 6 * HOUR);
  const firstWith = (has) => {
    if (!elements.length || !has(elements.at(-1))) return null;
    let first = elements.length - 1;
    while (first > 0 && has(elements[first - 1])) first -= 1;
    return elements[first];
  };
  const withKey = firstWith((e) => e.tags && key in e.tags);
  const withValue = firstWith((e) => e.tags?.[key] === value);
  if (!withValue) return null;
  const gained = opened && Date.parse(withKey.timestamp) > Date.parse(opened) ? withKey : withValue;
  return { ref, tag, since: gained.timestamp, version: gained.version, versions: elements.length };
}
