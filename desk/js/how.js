// The gravestone's day: scrolling moves the clock, the light, the camera and the pin over the real map.
import { api } from "./look.js";
import { NoMap, TownMap } from "./map.js";
import { VERDICTS } from "./verdict.js";
import { Marker } from "../vendor/maplibre/maplibre-gl.mjs";

const $ = (selector) => document.querySelector(selector);
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const GRAVE = { id: 5523715, lon: -1.6348334, lat: 53.8131391 };
const REPORTED = 10 * 60 + 30, MAPPED = 16 * 60 + 6;
const MAPPED_AT = Date.parse("2026-09-17T16:06:13Z");
const mix = (a, b, t) => a + (b - a) * Math.min(1, Math.max(0, t));

let map;
try {
  map = new TownMap($("#map"), { still, onPick() {} });
  for (const gesture of ["scrollZoom", "dragPan", "dragRotate", "touchZoomRotate", "touchPitch", "doubleClickZoom", "keyboard"]) map.map[gesture].disable();
  $("#map .maplibregl-ctrl-group")?.remove();
} catch {
  map = new NoMap($("#map"));
}

const flag = Object.assign(document.createElement("span"), { className: "tag-flag", textContent: "grave=yes" });
const peg = document.createElement("span");
peg.append(flag);
if (map.map) new Marker({ element: peg, anchor: "left", offset: [26, -10] }).setLngLat([GRAVE.lon, GRAVE.lat]).addTo(map.map);

const chapters = [...document.querySelectorAll(".chapter")];
let end = Date.now(), look = "", at = null, last = 0;

/** How far the reader is: 0 at the report, 1 when it is mapped, 2 today. */
function progress() {
  const middle = innerHeight * 0.62;
  const tops = chapters.map((c) => c.getBoundingClientRect().top);
  if (tops[1] > middle) return Math.max(0, 1 - (tops[1] - middle) / Math.max(1, tops[1] - tops[0]));
  return 1 + Math.min(1, Math.max(0, 1 - (tops[2] - middle) / (tops[2] - tops[1])));
}

function draw(t) {
  const clock = $("#clock");
  if (t < 1) {
    const minute = Math.round(mix(REPORTED, MAPPED, t));
    clock.textContent = `${Math.floor(minute / 60)}:${String(minute % 60).padStart(2, "0")}`;
  } else {
    const days = Math.floor(mix(0, (end - MAPPED_AT) / 86400000, (t - 1) * 1.05));
    clock.textContent = t === 1 || days === 0 ? "16:06" : `${days} day${days === 1 ? "" : "s"}`;
  }
  const dark = mix(0, 0.62, (t - 1) * 1.3);
  $("#dusk").style.opacity = dark;
  clock.classList.toggle("late", dark > 0.35);
  flag.classList.toggle("up", t >= 0.97);
  const next = t >= 0.97 ? "already_mapped" : "unread";
  if (next !== look) {
    look = next;
    map.ready.then(() => map.pins.set([{ ...GRAVE, look, open: true, busy: false }], [GRAVE.lon, GRAVE.lat]));
  }
  map.map?.jumpTo({ center: [GRAVE.lon, GRAVE.lat], zoom: mix(14.2, 16.6, t) - mix(0, 1.6, t - 1), bearing: mix(-40, 24, t / 2), pitch: mix(60, 48, t / 2), padding: innerWidth > 860 ? { left: innerWidth * 0.36, top: 60, right: 0, bottom: 0 } : { left: 0, top: innerHeight * 0.2, right: 0, bottom: 0 } });
}

function frame() {
  const target = progress();
  const next = at === null || still || Math.abs(target - at) < 0.002 ? target : at + (target - at) * 0.14;
  if (next !== at) draw(at = next);
  // The headline is unpricked, hole by hole, as the first card comes up.
  if (scrollY !== last) $("#scene h1").style.setProperty("--hole", `${mix(5.4, 0, (last = scrollY) / (innerHeight * 0.55))}px`);
  requestAnimationFrame(frame);
}
frame();

/** If someone has closed the note since this page was written, say so. */
async function checkNote() {
  const { note } = await api("evidence", { note: GRAVE.id });
  if (note.status === "open") {
    $("#last-words").append(` Today it has been waiting for ${Math.floor((Date.now() - MAPPED_AT) / 86400000)} days.`);
    return;
  }
  const closed = note.comments.at(-1).date;
  end = Date.parse(closed);
  $("#last-title").textContent = "The note stayed open for months";
  $("#last-words").textContent = `Somebody closed note ${GRAVE.id} on ${closed.slice(0, 10)}, ${Math.floor((end - MAPPED_AT) / 86400000)} days after the gravestone was mapped.`;
}

async function showMeasured() {
  const { readings, read_on, model, refused } = await (await fetch(new URL("../data/readings.json", import.meta.url))).json();
  const count = (look) => readings.filter((r) => r.verdict === look).length;
  const pins = document.createElement("div");
  pins.className = "row-of-pins";
  for (const look of Object.keys(VERDICTS)) {
    for (const r of readings.filter((x) => x.verdict === look)) {
      const a = Object.assign(document.createElement("a"), { href: `https://www.openstreetmap.org/note/${r.note}`, title: `${VERDICTS[look].label}: ${r.because}`, ariaLabel: `Note ${r.note}, ${VERDICTS[look].label}` });
      a.dataset.look = look;
      pins.append(a);
    }
  }
  const words = document.createElement("p");
  words.textContent = `On ${read_on} the agent read ${readings.length} open notes in Leeds, most of them nearest the city centre: ${count("already_mapped")} already mapped, ${count("at_desk")} fixable from a desk, ${count("needs_visit")} needing a walk. The page refused ${refused} answers along the way that did not hold up. Models: ${model}. There is no full answer key for these notes, so this counts what it said, not how often it was right.`;
  $("#measured").append(pins, words);
}

await Promise.allSettled([checkNote(), showMeasured()]);
