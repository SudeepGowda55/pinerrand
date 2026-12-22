import { badRequest, guarded, reply } from "./_lib/fetch.js";
import { notesInBox } from "./_lib/notes.js";

export function GET(request) {
  return guarded(async () => {
    const raw = (new URL(request.url).searchParams.get("bbox") || "").split(",").map(Number);
    if (raw.length !== 4 || !raw.every(Number.isFinite)) throw badRequest("Give bbox=west,south,east,north.");
    // Whole hundredths of a degree, so neighbouring views share one cached answer.
    const box = [Math.floor(raw[0] * 100), Math.floor(raw[1] * 100), Math.ceil(raw[2] * 100), Math.ceil(raw[3] * 100)].map((n) => n / 100);
    const [w, s, e, n] = box;
    if (w >= e || s >= n || s < -85 || n > 85 || w < -180 || e > 180) throw badRequest("That box is not on the map.");
    if ((e - w) * (n - s) > 0.12) throw badRequest("Zoom in to one town first. Pin Errand reads a town at a time.");
    return reply({ box, ...(await notesInBox(box)) }, { ttl: 3600 });
  });
}
