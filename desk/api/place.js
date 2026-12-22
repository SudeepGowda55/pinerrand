import { badRequest, getJson, guarded, reply } from "./_lib/fetch.js";

export function GET(request) {
  return guarded(async () => {
    const q = (new URL(request.url).searchParams.get("q") || "").trim().toLowerCase();
    if (q.length < 2 || q.length > 80) throw badRequest("Type a town's name.");
    const found = await getJson(`https://nominatim.openstreetmap.org/search?${new URLSearchParams({ q, format: "jsonv2", limit: "1", featureType: "settlement", "accept-language": "en" })}`, 86400);
    if (!found.length) throw badRequest(`No town called "${q}" on OpenStreetMap.`);
    const { lat, lon, name, display_name } = found[0];
    return reply({ name, full_name: display_name, lat: Number(lat), lon: Number(lon) }, { ttl: 86400 });
  });
}
