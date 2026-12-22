import { badRequest, guarded, reply } from "./_lib/fetch.js";
import { oneNote } from "./_lib/notes.js";
import { mapNow } from "./_lib/nearby.js";

export function GET(request) {
  return guarded(async () => {
    const id = new URL(request.url).searchParams.get("note") || "";
    if (!/^\d{1,10}$/.test(id)) throw badRequest("Give note=<number>.");
    const note = await oneNote(id);
    if (!note) throw badRequest("This note holds personal details, so Pin Errand leaves it alone.");
    return reply({ note, ...(await mapNow(note, note.comments.map((c) => c.text).join(" "))) }, { ttl: 3600 });
  });
}
