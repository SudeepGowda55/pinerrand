import { getJson } from "./fetch.js";
import { usefulTags } from "./nearby.js";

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

const LINK = /(?:openstreetmap|osm)\.org\/(?:browse\/)?(node|way)\/(\d{1,14})/g;
const CHANGESET = /(?:openstreetmap|osm)\.org\/(?:browse\/)?changeset\/\d+/;

/** The nodes and ways a note links to, as refs. */
export const namedRefs = (note) => [...new Set(note.comments.flatMap((c) => [...c.text.matchAll(LINK)].map(([, kind, id]) => `${kind}/${id}`)))];

/** Refs edited or deleted after the note was written, with one request per kind of object. */
async function touchedSince(notes) {
  const named = notes.flatMap((note) => namedRefs(note).map((ref) => ({ note, ref })));
  const now = new Map();
  for (const kind of ["node", "way"]) {
    // shortcut: OpenStreetMap takes about 700 ids a request, so links past that are not looked up; split the request for a bigger box.
    const ids = [...new Set(named.filter((n) => n.ref.startsWith(kind)).map((n) => n.ref.split("/")[1]))].slice(0, 700);
    if (!ids.length) continue;
    const { elements } = await getJson(`${OSM}/${kind}s.json?${kind}s=${ids.join(",")}`, HOUR);
    for (const e of elements) now.set(`${kind}/${e.id}`, e);
  }
  const touched = new Map();
  for (const { note, ref } of named) {
    const object = now.get(ref);
    if (!object || Date.parse(object.timestamp) < Date.parse(note.opened)) continue;
    if (object.visible === false) touched.set(note.id, "removed");
    else if (!touched.has(note.id)) touched.set(note.id, "edited");
  }
  return touched;
}

/** Open notes in a box given as [west, south, east, north], with personal ones counted but not returned. */
export async function notesInBox(box) {
  const data = await getJson(`${OSM}/notes.json?bbox=${box.join(",")}&closed=0&limit=1000`, HOUR);
  const all = data.features.map(tidy).filter((n) => n.comments.length);
  const notes = all.filter((n) => !isPersonal(n));
  // The map was worked on after these notes were written, so they are the likeliest to be answered already.
  const touched = await touchedSince(notes).catch((error) => { console.error(`linked objects: ${error.message}`); return new Map(); });
  for (const note of notes) {
    const linkedEdit = note.comments.slice(1).some((c) => CHANGESET.test(c.text));
    note.touched = touched.get(note.id) === "removed" ? "removed" : linkedEdit ? "changeset" : touched.get(note.id);
  }
  return { notes, hidden: all.length - notes.length, read_at: new Date().toISOString() };
}

/** One note, or null when it holds personal details. */
export async function oneNote(id) {
  const note = tidy(await getJson(`${OSM}/notes/${id}.json`, HOUR));
  return isPersonal(note) ? null : note;
}

/**
 * What happened to one object since a note was written: its tags then and now, its last edit, and its deletion if
 * it is gone. Null when OpenStreetMap has no such object.
 */
export async function objectSince(ref, opened) {
  let elements;
  try {
    ({ elements } = await getJson(`${OSM}/${ref}/history.json`, HOUR));
  } catch (error) {
    if (error.status === 404) return null;
    throw error;
  }
  const last = elements.at(-1);
  const then = elements.filter((e) => Date.parse(e.timestamp) <= Date.parse(opened)).at(-1);
  const gone = last.visible === false;
  return {
    ref, version: last.version, last_edit: last.timestamp,
    deleted: gone ? last.timestamp : null,
    tags_then: then?.tags ? usefulTags(then.tags) : null,
    tags_now: gone ? null : usefulTags(last.tags || {}),
  };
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
