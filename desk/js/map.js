import { Map as BaseMap, Marker, NavigationControl, AttributionControl } from "../vendor/maplibre/maplibre-gl.mjs";
import { PinLayer } from "./pins.js";

const INK = "#141a06", LAND = "#c9f04a", PARK = "#b2e02f", BLOCK = "#bde63d", WATER = "#7fdcef", ROAD = "#ffffff", PINK = "#ff0d6b";
const FONT = ["Noto Sans Bold"];
const widths = (...stops) => ["interpolate", ["exponential", 1.5], ["zoom"], ...stops];

const roads = (id, classes, width, minzoom = 5) => ({
  id, minzoom, type: "line", source: "osm", "source-layer": "transportation",
  filter: ["match", ["get", "class"], classes, true, false],
  layout: { "line-cap": "round", "line-join": "round" },
  paint: { "line-color": ROAD, "line-width": width },
});

const label = (id, layer, extra, layout = {}, paint = {}) => ({
  id, type: "symbol", source: "osm", "source-layer": layer, ...extra,
  layout: { "text-field": ["coalesce", ["get", "name:en"], ["get", "name"]], "text-font": FONT, "text-size": 12, "text-max-width": 8, ...layout },
  paint: { "text-color": INK, "text-halo-color": LAND, "text-halo-width": 1.4, ...paint },
});

const STYLE = {
  version: 8,
  glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
  sources: { osm: { type: "vector", url: "https://tiles.openfreemap.org/planet" } },
  layers: [
    { id: "land", type: "background", paint: { "background-color": LAND } },
    { id: "green", type: "fill", source: "osm", "source-layer": "landcover", filter: ["match", ["get", "class"], ["wood", "grass"], true, false], paint: { "fill-color": PARK, "fill-opacity": 0.75 } },
    { id: "park", type: "fill", source: "osm", "source-layer": "park", paint: { "fill-color": PARK, "fill-opacity": 0.6 } },
    { id: "water", type: "fill", source: "osm", "source-layer": "water", paint: { "fill-color": WATER } },
    { id: "river", type: "line", source: "osm", "source-layer": "waterway", paint: { "line-color": WATER, "line-width": widths(10, 1, 16, 7) } },
    { id: "block", type: "fill", source: "osm", "source-layer": "building", minzoom: 14, paint: { "fill-color": BLOCK, "fill-outline-color": "#9fca1c" } },
    roads("path", ["path", "track"], widths(13, 0.5, 18, 5), 13.5),
    roads("street", ["minor", "service"], widths(12, 0.5, 14, 2, 18, 16), 12),
    roads("main", ["tertiary", "secondary"], widths(9, 0.6, 13, 3, 18, 24)),
    roads("trunk", ["primary", "trunk", "motorway"], widths(7, 0.8, 13, 5, 18, 32)),
    { id: "rail", type: "line", source: "osm", "source-layer": "transportation", filter: ["==", ["get", "class"], "rail"], paint: { "line-color": "#86a820", "line-width": 1.3, "line-dasharray": [4, 2] } },
    label("street-name", "transportation_name", { minzoom: 14.5 }, { "symbol-placement": "line", "text-size": 11 }, { "text-halo-color": ROAD }),
    label("suburb", "place", { filter: ["match", ["get", "class"], ["suburb", "quarter", "neighbourhood", "village"], true, false], minzoom: 11.5 }, { "text-size": widths(11, 10, 15, 15) }),
    label("town", "place", { filter: ["match", ["get", "class"], ["city", "town"], true, false] }, { "text-size": widths(7, 12, 13, 22) }),
  ],
};

/** The town map. It draws what the page tells it and reports which pin was pressed. */
export class TownMap {
  constructor(element, { still, onPick }) {
    this.still = still;
    this.map = new BaseMap({
      container: element, style: STYLE, center: [-1.5491, 53.7974], zoom: 12.3, pitch: 52, bearing: -14,
      minZoom: 9, maxPitch: 65, attributionControl: false, canvasContextAttributes: { antialias: true },
    });
    this.map.addControl(new AttributionControl({ compact: false }), "bottom-left");
    this.map.addControl(new NavigationControl({ visualizePitch: true }), "bottom-left");
    this.pins = new PinLayer({ still });
    this.markers = [];
    this.ready = new Promise((done) => this.map.once("style.load", done)).then(() => {
      this.map.addSource("walk", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      this.map.addLayer({ id: "walk-edge", type: "line", source: "walk", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#ffffff", "line-width": 11 } });
      this.map.addLayer({ id: "walk-line", type: "line", source: "walk", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": PINK, "line-width": 6 } });
      this.map.addLayer(this.pins);
    });
    this.map.on("click", (event) => {
      const pin = this.pins.pick(event.point, 24);
      if (pin) onPick(pin.id);
    });
    this.map.on("mousemove", (event) => { this.map.getCanvas().style.cursor = this.pins.pick(event.point) ? "pointer" : ""; });
  }

  /** Keep the middle of the map clear of the sheet. */
  pad(padding) { this.map.setPadding(padding); }

  centre() { const { lng, lat } = this.map.getCenter(); return [lng, lat]; }

  fly(lon, lat, zoom = this.map.getZoom()) {
    this.map[this.still ? "jumpTo" : "flyTo"]({ center: [lon, lat], zoom, duration: 1400 });
  }

  /** Draw a loop as if walked, and stand its order numbers on the stops. */
  async drawWalk(line, stops) {
    await this.ready;
    this.clearWalk();
    const lons = line.map((p) => p[0]), lats = line.map((p) => p[1]);
    this.map.fitBounds([[Math.min(...lons), Math.min(...lats)], [Math.max(...lons), Math.max(...lats)]], { padding: 90, pitch: 45, maxZoom: 16, duration: this.still ? 0 : 1400 });
    for (const [i, stop] of stops.entries()) {
      const element = document.createElement("span");
      element.className = "stop-flag";
      element.textContent = i + 1;
      this.markers.push(new Marker({ element, anchor: "top" }).setLngLat([stop.lon, stop.lat]).addTo(this.map));
    }
    const show = (count) => this.map.getSource("walk").setData({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: line.slice(0, Math.max(2, count)) } });
    if (this.still) return show(line.length);
    const started = performance.now();
    const step = (now) => {
      const done = Math.min(1, (now - started) / 2600);
      show(Math.ceil(line.length * done));
      if (done < 1) this.walking = requestAnimationFrame(step);
    };
    this.walking = requestAnimationFrame(step);
  }

  clearWalk() {
    cancelAnimationFrame(this.walking);
    for (const marker of this.markers) marker.remove();
    this.markers = [];
    this.map.getSource("walk")?.setData({ type: "FeatureCollection", features: [] });
  }
}

/** Stands in for the map in a browser without WebGL, so notes, readings and the assistant still work. */
export class NoMap {
  ready = Promise.resolve();
  pins = { set() {}, paint() {} };

  constructor(element) { element.textContent = "This browser cannot draw the map. The notes and the assistant still work."; element.className = "no-map"; }

  centre() { return this.at || [-1.5491, 53.7974]; }

  fly(lon, lat) { this.at = [lon, lat]; }

  pad() {}

  async drawWalk() {}

  clearWalk() {}
}
