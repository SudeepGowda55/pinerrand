// Orders stops into a loop (routing.openstreetmap.de) and finds the driest daylight hour to start (Open-Meteo).
import { badRequest, getJson, guarded, reply } from "./_lib/fetch.js";

const MINUTES_PER_STOP = 4;

export function parseStops(text) {
  const stops = String(text).split(/[;\n]+/).map((s) => s.trim()).filter(Boolean).map((s) => s.split(/[,\s]+/).map(Number));
  if (stops.length < 2 || stops.length > 7) throw badRequest("Give two to seven stops as latitude,longitude pairs.");
  for (const stop of stops) {
    if (stop.length !== 2 || !stop.every(Number.isFinite) || Math.abs(stop[0]) > 85 || Math.abs(stop[1]) > 180) throw badRequest("Each stop needs a latitude and a longitude, such as 53.7997,-1.5492.");
  }
  return stops;
}

/** The start hour, today or tomorrow, that gets back before sunset with the least rain. */
function whenToLeave(weather, minutes, now = new Date()) {
  const { time, precipitation } = weather.hourly;
  const local = new Date(now.getTime() + weather.utc_offset_seconds * 1000).toISOString().slice(0, 16);
  const back = (start) => new Date(Date.parse(`${start}Z`) + minutes * 60000).toISOString().slice(0, 16);
  const options = [];
  for (let i = 0; i < time.length; i += 1) {
    const day = weather.daily.time.indexOf(time[i].slice(0, 10));
    const [sunrise, sunset] = [weather.daily.sunrise[day], weather.daily.sunset[day]];
    if (time[i] < local || time[i] < sunrise || back(time[i]) > sunset) continue;
    const rain = precipitation.slice(i, i + Math.ceil(minutes / 60)).reduce((sum, mm) => sum + (mm || 0), 0);
    const weekday = new Date(`${time[i]}Z`).toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" });
    options.push({ weekday, leave: time[i], back: back(time[i]), sunset, rain_mm: Math.round(rain * 10) / 10 });
  }
  options.sort((a, b) => a.rain_mm - b.rain_mm || a.leave.localeCompare(b.leave));
  return options[0] || null;
}

export function GET(request) {
  return guarded(async () => {
    const stops = parseStops(new URL(request.url).searchParams.get("stops") || "");
    const path = stops.map(([lat, lon]) => `${lon},${lat}`).join(";");
    const data = await getJson(`https://routing.openstreetmap.de/routed-foot/trip/v1/driving/${path}?source=first&roundtrip=true&geometries=geojson&overview=full`, 86400);
    const trip = data.trips?.[0];
    if (data.code !== "Ok" || data.trips.length !== 1) throw badRequest("Those stops cannot be joined on foot.");
    if (trip.distance > 25_000) throw badRequest(`That loop is ${Math.round(trip.distance / 1000)} km. Pick stops closer together.`);
    const order = data.waypoints.map((w, i) => ({ stop: i + 1, at: w.waypoint_index })).sort((a, b) => a.at - b.at).map((w) => w.stop);
    const minutes = Math.round(trip.duration / 60) + MINUTES_PER_STOP * stops.length;
    const weather = await getJson(`https://api.open-meteo.com/v1/forecast?latitude=${stops[0][0].toFixed(2)}&longitude=${stops[0][1].toFixed(2)}&hourly=precipitation&daily=sunrise,sunset&timezone=auto&forecast_days=3`, 1800);
    return reply({
      ok: true,
      stops: stops.map((s) => s.join(",")),
      order,
      km: Math.round(trip.distance / 100) / 10,
      minutes,
      minutes_note: `walking time plus ${MINUTES_PER_STOP} minutes at each stop`,
      leave: whenToLeave(weather, minutes),
      line: trip.geometry.coordinates,
    }, { ttl: 1800 });
  });
}
