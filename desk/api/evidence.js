import { badRequest, guarded, reply } from "./_lib/fetch.js";
import { namedRefs, objectSince, oneNote } from "./_lib/notes.js";
import { mapNow } from "./_lib/nearby.js";

export function GET(request) {
  return guarded(async () => {
    const id = new URL(request.url).searchParams.get("note") || "";
    if (!/^\d{1,10}$/.test(id)) throw badRequest("Give note=<number>.");
    const note = await oneNote(id);
    if (!note) throw badRequest("This note holds personal details, so Pin Errand leaves it alone.");
    const refs = namedRefs(note).slice(0, 4);
    const [map, ...named] = await Promise.all([mapNow(note, note.comments.map((c) => c.text).join(" "), refs), ...refs.map((ref) => objectSince(ref, note.opened))]);
    return reply({ note, ...map, named: named.filter(Boolean) }, { ttl: 3600 });
  });
}
