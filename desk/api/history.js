import { badRequest, guarded, reply } from "./_lib/fetch.js";
import { tagHistory } from "./_lib/notes.js";

export function GET(request) {
  return guarded(async () => {
    const params = new URL(request.url).searchParams;
    const ref = params.get("ref") || "";
    const tag = params.get("tag") || "";
    if (!/^(node|way)\/\d{1,14}$/.test(ref) || !tag || tag.length > 200) throw badRequest("Give ref=way/<id> and tag=key=value.");
    return reply({ history: await tagHistory(ref, tag) }, { ttl: 21600 });
  });
}
