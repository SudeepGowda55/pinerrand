// Draws the sheet beside the map from the page's state. Everything from a note goes in as text, never as HTML.
import { VERDICTS } from "./verdict.js";

const $ = (selector) => document.querySelector(selector);

function el(tag, props = {}, ...children) {
  const { data, ...rest } = props;
  const node = Object.assign(document.createElement(tag), rest);
  Object.assign(node.dataset, data);
  node.append(...children.filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

const link = (href, text) => el("a", { href, target: "_blank", rel: "noreferrer", textContent: text });
const CHANGESET = /(?:openstreetmap|osm)\.org\/(?:browse\/)?changeset\/(\d+)/g;
const day = (iso) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const clock = (iso) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
const clean = (text) => text.replace(/https?:\/\/\S+/g, "").replace(/via StreetComplete [\d.]+:?/g, "").replace(/Attached photo\(s\):/g, "").replace(/\n{2,}/g, "\n").trim();

function gap(from, to) {
  const minutes = Math.round((Date.parse(to) - Date.parse(from)) / 60000);
  if (minutes < 60) return `${minutes} minutes`;
  if (minutes < 60 * 48) return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
  const days = Math.round(minutes / 1440);
  return days < 90 ? `${days} days` : days < 730 ? `${Math.round(days / 30.4)} months` : `${Math.round(days / 365)} years`;
}

function copyButton(text, label) {
  const button = el("button", { type: "button", className: "small", textContent: label });
  button.addEventListener("click", async () => {
    await navigator.clipboard.writeText(text);
    button.textContent = "Copied";
    setTimeout(() => { button.textContent = label; }, 1500);
  });
  return button;
}

export function renderTally(page, visible) {
  $("#town-name").textContent = page.town.name;
  const first = visible.filter((n) => n.touched && !page.readings.has(n.id)).length;
  $("#town-facts").textContent = `${visible.length} open notes. ${page.town.hidden} more hidden for personal details.`;
  $("#first").textContent = first ? `${first} unread notes point to a later map edit, so they are read first.` : "";
  for (const look of ["already_mapped", "at_desk", "needs_visit", "unread"]) $(`#count-${look}`).textContent = page.count(look);
  const next = $("#read-next");
  next.disabled = page.busy.size > 0 || !page.count("unread");
}

function timeline(note, reading) {
  if (!reading.since) return null;
  const sameDay = note.opened.slice(0, 10) === reading.since.slice(0, 10);
  return el("ol", { className: "timeline" },
    el("li", {}, el("b", {}, "Reported"), el("span", {}, `${day(note.opened)}, ${clock(note.opened)}`)),
    el("li", {}, el("b", {}, reading.removed ? "Removed" : "Mapped"), el("span", {}, `${sameDay ? "same day" : day(reading.since)}, ${clock(reading.since)}`), el("small", {}, `${gap(note.opened, reading.since)} later`)),
    el("li", {}, el("b", {}, "Still open"), el("span", {}, `${gap(reading.since, new Date().toISOString())} on`)),
  );
}

function verdictPart(page, note, reading) {
  const osm = "https://www.openstreetmap.org";
  const box = el("div", { className: "verdict", data: { look: reading.verdict } }, el("strong", {}, VERDICTS[reading.verdict].label), el("p", {}, reading.because));
  const parts = [box];
  for (const o of reading.changed || []) {
    parts.push(el("p", { className: "proof" }, "The note links to ", link(`${osm}/${o.ref}/history`, o.ref), o.deleted ? `, deleted from the map on ${day(o.on)}.` : `, last edited on ${day(o.on)}, after the note.`));
  }
  if (reading.object && reading.metres !== undefined) {
    parts.push(el("p", { className: "proof" }, "On the map now: ", reading.tag ? el("code", {}, reading.tag) : null, reading.tag ? " on " : "", link(`${osm}/${reading.object}/history`, reading.object), `, ${reading.metres} m from the pin.`));
  }
  if (reading.verdict === "already_mapped") {
    parts.push(timeline(note, reading));
    if (reading.reply) parts.push(el("div", { className: "draft" }, el("p", {}, reading.reply), copyButton(reading.reply, "Copy reply")));
  }
  if (reading.verdict === "at_desk") {
    parts.push(reading.edit ? el("div", { className: "draft" }, el("p", {}, el("code", {}, reading.edit)), copyButton(reading.edit, "Copy tag")) : el("p", { className: "question" }, reading.look_up));
    parts.push(el("p", {}, link(`${osm}/edit?note=${note.id}#map=19/${note.lat}/${note.lon}`, "Open the editor here")));
  }
  if (reading.verdict === "needs_visit") {
    const chosen = page.stops.includes(note.id);
    const button = el("button", { type: "button", className: "small", textContent: chosen ? "Take off the walk" : "Add to my walk" });
    button.setAttribute("aria-pressed", String(chosen));
    button.addEventListener("click", () => page.toggleStop(note.id));
    parts.push(el("p", { className: "question" }, reading.question), button);
  }
  parts.push(el("p", { className: "when" }, reading.recorded ? `Read by the agent on ${reading.recorded}. ` : `Read just now or earlier in this browser. `, "It can be wrong: check before you act."));
  return parts;
}

export function renderCard(page) {
  const card = $("#card");
  const note = page.notes.get(page.openId);
  if (!note) {
    card.replaceChildren(el("p", { className: "empty" }, "Press a pin to see what its note says."));
    return;
  }
  const reading = page.readings.get(note.id);
  const busy = page.busy.has(note.id);
  const parts = [
    el("header", {}, el("h2", {}, `Note ${note.id}`), el("span", {}, `opened ${day(note.opened)}`)),
    // What was reported, and the last two answers to it.
    ...note.comments.filter((c, i, all) => i === 0 || i > all.length - 3).map((c) => clean(c.text)).filter(Boolean).map((text) => el("blockquote", {}, text)),
    ...note.comments.slice(1).flatMap((c) => [...c.text.matchAll(CHANGESET)].map(([, id]) => el("p", { className: "proof" }, link(`https://www.openstreetmap.org/changeset/${id}`, "A mapper linked an edit here"), ` on ${day(c.date)}, ${clock(c.date)}.`))),
  ];
  if (busy) parts.push(el("p", { className: "busy" }, "Reading it against the map…"));
  else if (reading) parts.push(...verdictPart(page, note, reading));
  const read = el("button", { type: "button", className: reading ? "small ghost" : "", textContent: reading ? "Read it again" : "Read this note", disabled: page.busy.size > 0 });
  read.addEventListener("click", () => page.read([note.id]));
  if (!busy) parts.push(el("footer", {}, read, link(`https://www.openstreetmap.org/note/${note.id}`, "Open the note at OpenStreetMap")));
  card.replaceChildren(...parts.filter(Boolean));
}

export function walkSheet(page) {
  const { walk } = page;
  const leave = walk.leave ? `Leave ${leaveText(walk.leave)}` : "No daylight start in the next three days";
  return [`Walk in ${page.town.name}: ${walk.km} km, about ${walk.minutes} minutes`, leave, ...walk.notes.map((n, i) => `${i + 1}. ${page.readings.get(n.id)?.question || clean(n.comments[0].text)}\n   https://www.openstreetmap.org/note/${n.id}`)].join("\n");
}

const leaveText = (leave) => `${new Date(`${leave.leave}Z`).toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" })} at ${leave.leave.slice(11)}, back by ${leave.back.slice(11)}. Dark at ${leave.sunset.slice(11)}, rain ${leave.rain_mm} mm.`;

export function renderWalk(page) {
  const panel = $("#walk");
  $("#plan").textContent = page.stops.length >= 2 ? `Plan my walk, ${page.stops.length} stops` : "Plan my walk";
  $("#plan").disabled = !page.count("needs_visit");
  panel.hidden = !page.walk;
  if (!page.walk) return;
  const { walk } = page;
  panel.replaceChildren(
    el("h2", {}, `${walk.km} km, ${walk.minutes} minutes`),
    el("p", {}, walk.leave ? `Leave ${leaveText(walk.leave)}` : "No daylight start fits in the next three days."),
    el("ol", {}, ...walk.notes.map((n) => {
      const open = el("button", { type: "button", className: "plain", textContent: page.readings.get(n.id)?.question || clean(n.comments[0].text) });
      open.addEventListener("click", () => page.open(n.id));
      return el("li", {}, open);
    })),
    copyButton(walkSheet(page), "Copy the walk"),
  );
}
