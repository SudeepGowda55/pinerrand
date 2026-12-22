import { getJson } from "./fetch.js";

const POSTPASS = "https://postpass.geofabrik.de/api/interpreter";
const DULL = /^(source|created_by|ref:|check_date|survey|addr:(city|postcode|country)|name:[a-z]{2}|wikidata|wikipedia|fhrs|building:levels|roof:|naptan:|not:|was:source)/;
const PLAIN = new Set(["highway", "building", "natural", "landuse", "barrier", "lit", "surface", "power"]);

/** The tags worth reading, short enough for a model. */
export const usefulTags = (tags) => Object.fromEntries(Object.entries(tags).filter(([k]) => !DULL.test(k)).slice(0, 12).map(([k, v]) => [k, String(v).slice(0, 60)]));

const words = (text) => new Set(text.toLowerCase().match(/[\p{L}\d]{4,}/gu) || []);

/** What the map shows within about 80 m of a point now: the objects the note names, then the most useful others. */
export async function mapNow({ lon, lat }, noteText, named) {
  const point = `ST_SetSRID(ST_MakePoint(${Number(lon)},${Number(lat)}),4326)`;
  const dLat = 0.00072;
  const dLon = dLat / Math.max(0.2, Math.cos((lat * Math.PI) / 180));
  const sql = `SELECT osm_type AS t, osm_id AS id, tags, round(ST_Distance(geom::geography, ${point}::geography)) AS d,
    round(ST_X(ST_PointOnSurface(geom))::numeric, 5) AS lon, round(ST_Y(ST_PointOnSurface(geom))::numeric, 5) AS lat
    FROM postpass_pointlinepolygon WHERE geom && ST_Expand(${point}, ${dLon}, ${dLat})
    AND osm_type <> 'R' AND NOT (tags ? 'boundary') AND tags <> '{}'::jsonb ORDER BY d LIMIT 120`;
  const body = new URLSearchParams({ "options[geojson]": "false", data: sql }).toString();
  const data = await getJson(POSTPASS, 3600, { method: "POST", body, headers: { "Content-Type": "application/x-www-form-urlencoded" } });

  const wanted = words(noteText);
  const objects = data.result.map((row) => {
    const ref = `${row.t === "N" ? "node" : "way"}/${row.id}`;
    const tags = usefulTags(row.tags);
    const text = words(Object.entries(tags).flat().join(" ").replace(/_/g, " "));
    const shared = [...text].filter((w) => wanted.has(w)).length;
    const plain = Object.keys(tags).every((k) => PLAIN.has(k));
    return { ref, metres: Number(row.d), lon: Number(row.lon), lat: Number(row.lat), tags, score: (named.includes(ref) ? 10000 : 0) + shared * 40 + (tags.name ? 15 : 0) - (plain ? 40 : 0) - Number(row.d) };
  }).filter((o) => Object.keys(o.tags).length);
  objects.sort((a, b) => b.score - a.score);
  return { map_as_of: data.postpass_properties.timestamp, total: objects.length, objects: objects.slice(0, 20).map(({ score, ...o }) => o) };
}
