// The page's state and every operation on it. The buttons and the agents call the same methods.
import { NoMap, TownMap } from "./map.js";
import { api } from "./look.js";
import { VERDICTS, proveVerdict } from "./verdict.js";
import { runReader } from "./reader.js";
import { renderCard, renderTally, renderWalk } from "./sheet.js";
import { WALK } from "./sites.js";

const LEEDS = { name: "Leeds", lat: 53.7974, lon: -1.5437, box: [-1.65, 53.74, -1.45, 53.86] };
const FIRST_NOTE = 5523715;
const MOST_STOPS = 7;
const REQUEST_LIMIT = 138;
// How a note can point to a map edit made after it, likeliest to be answered already first.
const TOUCHED = ["removed", "changeset", "edited"];
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;

const distance = (a, b) => Math.hypot((a.lon - b.lon) * Math.cos((a.lat * Math.PI) / 180), a.lat - b.lat) * 111320;
const store = {
  get(key, otherwise) { try { return JSON.parse(localStorage.getItem(`pinerrand:${key}`)) ?? otherwise; } catch { return otherwise; } },
  set(key, value) { try { localStorage.setItem(`pinerrand:${key}`, JSON.stringify(value)); } catch {} },
};

class Page {
  constructor() {
    this.town = null;
    this.notes = new Map();
    this.readings = new Map(Object.entries(store.get("readings", {})).map(([id, r]) => [Number(id), r]));
    this.evidence = new Map();
    this.refusals = new Map();
    this.failed = new Set();
    this.stops = store.get("stops", []);
    this.busy = new Set();
    this.openId = null;
    this.walk = null;
    this.asked = null;
    this.message = "";
  }

  async start() {
    const element = document.querySelector("#map");
    try {
      this.map = new TownMap(element, { still, onPick: (id) => this.open(id) });
    } catch (error) {
      console.warn("No map", error);
      this.map = new NoMap(element);
    }
    this.map.ready.then(async () => {
      await document.fonts.load("300px Caprasimo");
      const narrow = innerWidth < 700;
      this.map.pins.paint(narrow ? ["Which", "of these needs", "a walk?"] : ["Which of these", "needs a walk?"], "Caprasimo", narrow ? { south: 1500, width: 2700 } : { south: 2100, width: 5400 });
    });
    try {
      const recorded = await (await fetch(new URL("../data/readings.json", import.meta.url))).json();
      for (const reading of recorded.readings) {
        if (!this.readings.has(reading.note)) this.readings.set(reading.note, { ...reading, recorded: recorded.read_on });
      }
    } catch (error) { console.error("No recorded readings", error); }
    await this.load(LEEDS);
    if (this.notes.has(FIRST_NOTE)) this.open(FIRST_NOTE, { fly: false });
  }

  /** Load a town's open notes. */
  async load(town) {
    this.say(`Reading ${town.name}'s open notes…`);
    try {
      const { notes, hidden, read_at } = await api("notes", { bbox: town.box.map((n) => n.toFixed(4)).join(",") });
      this.town = { ...town, hidden, read_at };
      this.notes = new Map(notes.map((n) => [n.id, n]));
      this.stops = this.stops.filter((id) => this.notes.has(id));
      this.openId = null;
      this.closeWalk();
      this.say(notes.length ? "" : "No open notes here. This town is done.");
    } catch (error) {
      this.say(`Could not load the notes. ${error.message}`);
    }
    this.render();
  }

  async goTo(name) {
    this.say(`Looking for ${name}…`);
    try {
      const place = await api("place", { q: name });
      this.map.fly(place.lon, place.lat, 12.4);
      const across = 0.1 / Math.max(0.3, Math.cos((place.lat * Math.PI) / 180));
      await this.load({ name: place.name, lat: place.lat, lon: place.lon, box: [place.lon - across, place.lat - 0.06, place.lon + across, place.lat + 0.06] });
    } catch (error) {
      this.say(error.message);
    }
  }

  say(message) {
    this.message = message;
    document.querySelector("#says").textContent = message;
  }

  lookOf(id) { return this.readings.get(id)?.verdict || "unread"; }

  render() {
    if (!this.town) return;
    const visible = [...this.notes.values()].filter((n) => !this.readings.get(n.id)?.personal);
    this.map.ready.then(() => this.map.pins.set(visible.map((n) => ({ id: n.id, lon: n.lon, lat: n.lat, look: this.lookOf(n.id), open: n.id === this.openId || this.stops.includes(n.id), busy: this.busy.has(n.id) })), [this.town.lon, this.town.lat]));
    renderTally(this, visible);
    renderCard(this);
    renderWalk(this);
  }

  count(look) { return [...this.notes.keys()].filter((id) => this.lookOf(id) === look && !this.readings.get(id)?.personal).length; }

  open(id, { fly = true } = {}) {
    const note = this.notes.get(id);
    if (!note) return;
    this.openId = id;
    this.render();
    if (fly) {
      this.map.fly(note.lon, note.lat, 15.2);
      document.dispatchEvent(new CustomEvent("pinerrand:show", { detail: "notes" }));
    }
  }

  /** Fetch a note with the map around it, once per visit. */
  async look(id) {
    if (!this.evidence.has(id)) this.evidence.set(id, await api("evidence", { note: id }));
    return this.evidence.get(id);
  }

  /** The unread notes to read next: those a later map edit points to first, then the nearest to the middle of the map. */
  nextUnread(count) {
    const [lon, lat] = this.map.centre();
    const rank = (n) => { const at = TOUCHED.indexOf(n.touched); return this.failed.has(n.id) ? TOUCHED.length + 1 : at < 0 ? TOUCHED.length : at; };
    return [...this.notes.values()].filter((n) => !this.readings.has(n.id)).sort((a, b) => rank(a) - rank(b) || distance(a, { lon, lat }) - distance(b, { lon, lat })).slice(0, count).map((n) => n.id);
  }

  /** Read one note with the note_reader agent. Throws with the sentence to show when no verdict was filed. */
  async readOne(id) {
    const before = this.readings.get(id);
    this.refusals.delete(id);
    const evidence = await this.look(id);
    const filed = () => this.readings.get(id) !== before;
    let problem = "the model answered without filing a verdict.";
    try { await runReader(this.engine, evidence, filed); } catch (error) { problem = error.message; }
    if (!filed()) throw new Error(this.refusals.has(id) ? "its answer did not hold up against the evidence." : problem);
  }

  /** Read notes one at a time. A note that fails is tried once more, then left unread while the rest go on. */
  async read(ids) {
    if (!this.engine) return this.say("The reader is still loading. Try again in a moment.");
    if (this.busy.size) return;
    for (const id of ids) this.busy.add(id);
    const failed = [];
    for (const [i, id] of ids.entries()) {
      this.say(ids.length > 1 ? `Reading note ${id} against the map, ${ids.length - i} left…` : `Reading note ${id} against the map…`);
      this.openId = id;
      this.render();
      await this.readOne(id).catch(() => this.readOne(id)).catch((error) => {
        this.failed.add(id);
        failed.push(`Note ${id} stays unread: ${error.message}`);
      });
      this.busy.delete(id);
    }
    this.say(failed.join(" "));
    this.render();
  }

  /** File a proposed verdict, if it holds up. Agents call this as website_file_verdict. */
  async fileVerdict(proposal) {
    const id = proposal.note;
    const checked = await proveVerdict(proposal, this.evidence.get(id));
    if (!checked.ok) {
      this.refusals.set(id, checked.reason);
      return checked;
    }
    const reading = checked.reading;
    reading.read_at = new Date().toISOString();
    this.readings.set(id, reading);
    store.set("readings", Object.fromEntries([...this.readings].filter(([, r]) => !r.recorded)));
    if (this.notes.has(id)) this.openId = id;
    this.render();
    return { ok: true, filed: VERDICTS[reading.verdict].label, ...reading };
  }

  /** What the page shows, for the agents. */
  summary() {
    const visits = [...this.notes.keys()].filter((id) => this.lookOf(id) === "needs_visit").slice(0, 10);
    return {
      town: this.town?.name || "",
      open_notes: this.notes.size,
      hidden_for_personal_details: this.town?.hidden || 0,
      sorted: Object.fromEntries(Object.entries(VERDICTS).map(([key, v]) => [v.label, this.count(key)])),
      unread: this.count("unread"),
      open_note: this.openId,
      needs_a_walk: visits.map((id) => ({ note: id, question: this.readings.get(id).question })),
      chosen_stops: this.stops,
      next_unread: this.nextUnread(3),
      walk: this.walk ? { km: this.walk.km, minutes: this.walk.minutes, leave: this.walk.leave } : null,
    };
  }

  toggleStop(id) {
    if (this.stops.includes(id)) this.stops = this.stops.filter((s) => s !== id);
    else if (this.stops.length < MOST_STOPS) this.stops = [...this.stops, id];
    else return this.say(`A walk takes up to ${MOST_STOPS} stops.`);
    store.set("stops", this.stops);
    this.closeWalk();
    this.render();
  }

  /** The stops for a walk: the chosen ones, or the walk pins nearest to the middle of the map. */
  walkStops() {
    const chosen = this.stops.map((id) => this.notes.get(id)).filter(Boolean);
    if (chosen.length >= 2) return chosen;
    const [lon, lat] = this.map.centre();
    const visits = [...this.notes.values()].filter((n) => this.lookOf(n.id) === "needs_visit" && !this.readings.get(n.id).personal);
    const near = (from) => (a, b) => distance(a, from) - distance(b, from);
    const first = chosen[0] || visits.sort(near({ lon, lat }))[0];
    return first ? [first, ...visits.filter((n) => n !== first && distance(n, first) < 2500).sort(near(first))].slice(0, MOST_STOPS) : [];
  }

  /** The exact words to send Walk Desk: positions only, short enough to show whole on the consent card. */
  walkRequest() {
    const stops = this.walkStops();
    const words = (list) => `Loop these stops: ${list.map((n) => `${n.lat.toFixed(4)},${n.lon.toFixed(4)}`).join("; ")}`;
    while (stops.length > 2 && words(stops).length > REQUEST_LIMIT) stops.pop();
    if (stops.length < 2) return { ok: false, reason: "A walk needs at least two pins that need a visit near each other. Read a few more notes first." };
    this.stops = stops.map((n) => n.id);
    store.set("stops", this.stops);
    this.asked = { request: words(stops), stops, allowed: false };
    this.render();
    return { ok: true, request: this.asked.request, stops: stops.length };
  }

  /** Draw the loop Walk Desk answered with. It must match Walk Desk's own numbers for the stops the visitor agreed to share. */
  async showWalk(order) {
    if (!this.asked?.allowed) return { ok: false, reason: "The visitor has not agreed to share these stops with Walk Desk." };
    const { stops, request } = this.asked;
    const url = new URL("/api/walk", WALK);
    url.searchParams.set("stops", request.replace(/^[^:]*: /, ""));
    const response = await fetch(url);
    const walk = await response.json();
    if (!response.ok) return { ok: false, reason: walk.error };
    if (order.join() !== walk.order.join()) return { ok: false, reason: `Walk Desk's order is ${walk.order.join(",")}. Use that.` };
    const { line, ...facts } = walk;
    this.walk = { ...facts, notes: walk.order.map((n) => stops[n - 1]) };
    this.render();
    await this.map.drawWalk(line, this.walk.notes);
    return { ok: true, km: walk.km, minutes: walk.minutes, leave: walk.leave, stops: this.walk.notes.map((n) => n.id) };
  }

  closeWalk() {
    this.walk = null;
    this.asked = null;
    this.map.clearWalk();
  }
}

export const page = new Page();
