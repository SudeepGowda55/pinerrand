// The walk page's state. The form and the agent call the same plan().
import { fetchWalk } from "./plan.js";

const NS = "http://www.w3.org/2000/svg";
const $ = (selector) => document.querySelector(selector);
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;

function svg(tag, attributes) {
  const node = document.createElementNS(NS, tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  return node;
}

/** Fit longitudes and latitudes into the drawing, north up, true to shape. */
function fitter(line) {
  const squeeze = Math.cos((line[0][1] * Math.PI) / 180);
  const xs = line.map((p) => p[0] * squeeze), ys = line.map((p) => p[1]);
  const [left, right, low, high] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const scale = Math.min(840 / (right - left || 1), 640 / (high - low || 1));
  return ([lon, lat]) => [500 + (lon * squeeze - (left + right) / 2) * scale, 400 - (lat - (low + high) / 2) * scale];
}

function draw({ line, stops, order }) {
  const place = fitter(line);
  const d = line.map((p, i) => `${i ? "L" : "M"}${place(p).map((n) => n.toFixed(1)).join(" ")}`).join("");
  const board = $("#loop");
  const route = svg("path", { d, class: "route", pathLength: 1 });
  board.replaceChildren(svg("path", { d, class: "kerb" }), route);
  const length = route.getTotalLength();
  const steps = Math.min(90, Math.floor(route.getTotalLength() / 26));
  for (let i = 0; i < steps; i += 1) {
    const at = (length * (i + 0.5)) / steps;
    const [a, b] = [route.getPointAtLength(at), route.getPointAtLength(at + 1)];
    const way = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI + 90;
    const shoe = svg("path", { class: "shoe", d: "M0-10C3-10 5-7 4.600-3.500 4.300-.500 3 1.600 0 1.600S-4.300-.500-4.600-3.500C-5-7-3-10 0-10Zm0 13c2.300 0 3.200 1.200 3.200 3S2 9.500 0 9.500-3.200 7.800-3.200 6-2.300 3 0 3Z", transform: `translate(${a.x} ${a.y}) rotate(${way}) translate(${i % 2 ? 6 : -6} 0) scale(.72)` });
    shoe.style.animationDelay = still ? "0s" : `${0.3 + (i / steps) * 2.6}s`;
    board.append(shoe);
  }
  order.forEach((stop, i) => {
    const [lat, lon] = stops[stop - 1].split(",").map(Number);
    const [x, y] = place([lon, lat]);
    const flag = svg("g", { class: "flag", transform: `translate(${x} ${y})` });
    const text = svg("text", { "text-anchor": "middle", dy: "0.36em" });
    text.textContent = i + 1;
    flag.append(svg("circle", { r: 19 }), text);
    board.append(flag);
  });
}

function dayAndTime(iso) {
  return `${new Date(`${iso}Z`).toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" })} ${iso.slice(11)}`;
}

export const page = {
  /** Plan a loop, draw it, and return the facts. */
  async plan(stops) {
    $("#says").textContent = "Finding the loop…";
    let walk;
    try {
      walk = await fetchWalk(stops);
    } catch (error) {
      walk = { ok: false, reason: `Could not reach the planner. ${error.message}` };
    }
    if (!walk.ok) {
      $("#says").textContent = walk.reason;
      return walk;
    }
    const { line, ...facts } = walk;
    $("#says").textContent = "";
    $("#stops").value = walk.stops.join("\n");
    $("#km").textContent = `${walk.km} km`;
    $("#minutes").textContent = `${walk.minutes} min`;
    $("#leave").textContent = walk.leave ? dayAndTime(walk.leave.leave) : "No daylight start";
    $("#why").textContent = walk.leave ? `Back by ${walk.leave.back.slice(11)}, dark at ${walk.leave.sunset.slice(11)}, ${walk.leave.rain_mm} mm of rain expected. Time is ${walk.minutes_note}.` : "This loop does not fit in daylight in the next three days.";
    draw(walk);
    return facts;
  },
};
