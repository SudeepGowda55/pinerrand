// Glass-head pins standing on the map, drawn in the map's own WebGL context, and the headline painted on the ground.
import { MercatorCoordinate } from "../vendor/maplibre/maplibre-gl.mjs";

/** Head colour and height by verdict. Height differs too, so colour is never the only sign. */
export const LOOKS = {
  unread: { rgb: [0.97, 0.98, 0.94], tall: 0.72, head: 0.78 },
  already_mapped: { rgb: [0.06, 0.12, 0.9], tall: 0.8, head: 1 },
  at_desk: { rgb: [0.05, 0.07, 0.03], tall: 1.02, head: 1 },
  needs_visit: { rgb: [1, 0.05, 0.42], tall: 1.5, head: 1.22 },
};

const PIN_VERTEX = `#version 300 es
precision highp float;
uniform mat4 u_matrix; uniform float u_metre; uniform float u_time; uniform float u_still;
in vec3 a_shape; in vec3 a_normal; in float a_part;
in vec2 i_ground; in vec3 i_rgb; in vec4 i_look; in vec2 i_when;
out vec3 v_normal; out vec3 v_rgb; out float v_part; out float v_up;
void main() {
  float tall = i_look.x * 30.0, head = i_look.y * 7.0, open = i_look.z, seed = i_look.w;
  float t = u_still > 0.5 ? 9.0 : max(0.0, u_time - i_when.x);
  float fall = clamp(t / 0.42, 0.0, 1.0);
  float ring = t > 0.42 ? exp(-(t - 0.42) * 7.0) * sin((t - 0.42) * 38.0) : 0.0;
  float drop = (1.0 - fall * fall) * 420.0;
  float bob = i_when.y > 0.5 ? (0.5 + 0.5 * sin(u_time * 7.0)) * 12.0 : 0.0;
  vec2 lean = vec2(sin(seed * 40.0), cos(seed * 61.0)) * 0.13 + ring * vec2(0.16, 0.1);
  float grow = 1.0 + open * 0.45;
  vec3 p;
  if (a_part < 0.5) {
    p = a_shape * head * grow; p.z += tall * grow;
  } else {
    p = vec3(a_shape.xy * 0.95, a_shape.z * tall * grow);
  }
  p.xy += lean * p.z;
  p.z += drop + bob;
  v_up = a_shape.z; v_normal = a_normal; v_rgb = i_rgb; v_part = a_part;
  gl_Position = t <= 0.0 && u_still < 0.5 ? vec4(2.0, 2.0, 2.0, 1.0) : u_matrix * vec4(i_ground + p.xy * u_metre, p.z * u_metre, 1.0);
}`;

const PIN_FRAGMENT = `#version 300 es
precision highp float;
uniform vec3 u_eye;
in vec3 v_normal; in vec3 v_rgb; in float v_part; in float v_up;
out vec4 colour;
float box(vec3 r, vec3 at, float size, float soft) { return smoothstep(size - soft, size + soft, dot(r, normalize(at))); }
void main() {
  vec3 n = normalize(v_normal);
  if (v_part > 0.5) {
    float shine = 0.35 + 0.65 * pow(max(0.0, dot(n, normalize(vec3(-0.5, -0.6, 0.3)))), 3.0);
    colour = vec4(mix(vec3(0.16, 0.18, 0.14), vec3(0.95), shine), 1.0);
    return;
  }
  vec3 r = reflect(-u_eye, n);
  float rim = pow(1.0 - max(0.0, dot(n, u_eye)), 3.0);
  float day = 0.62 + 0.38 * n.z;
  vec3 c = v_rgb * day;
  c += v_rgb * 0.45 * pow(max(0.0, dot(-n, normalize(vec3(-0.5, 0.45, 0.75)))), 1.5);
  c += vec3(0.95) * box(r, vec3(-0.55, 0.35, 0.8), 0.9, 0.025);
  c += vec3(0.35) * box(r, vec3(0.7, -0.2, 0.55), 0.93, 0.05);
  c = mix(c, vec3(0.86, 1.0, 0.5), rim * 0.55);
  colour = vec4(c, 1.0);
}`;

const SHADOW_VERTEX = `#version 300 es
precision highp float;
uniform mat4 u_matrix; uniform float u_metre; uniform float u_time; uniform float u_still;
in vec2 a_corner; in vec2 i_ground; in vec4 i_look; in vec2 i_when;
out vec2 v_at;
void main() {
  float t = u_still > 0.5 ? 9.0 : max(0.0, u_time - i_when.x);
  float reach = i_look.x * 30.0 * (1.0 + i_look.z * 0.45) * clamp(t / 0.42, 0.0, 1.0);
  vec2 along = normalize(vec2(0.86, 0.5)), across = vec2(-along.y, along.x);
  vec2 p = along * (a_corner.x * 0.5 + 0.5) * (reach * 0.95 + 9.0) + across * a_corner.y * (7.5 * i_look.y);
  v_at = a_corner;
  gl_Position = u_matrix * vec4(i_ground + p * u_metre, 0.0, 1.0);
}`;

const SHADOW_FRAGMENT = `#version 300 es
precision highp float;
in vec2 v_at; out vec4 colour;
void main() {
  float s = v_at.x * 0.5 + 0.5;
  float stem = smoothstep(0.16, 0.05, abs(v_at.y)) * step(s, 0.8) * smoothstep(0.0, 0.04, s);
  float head = smoothstep(1.0, 0.45, length(vec2((s - 0.8) / 0.2, v_at.y)));
  float a = max(stem * 0.34, head * 0.4);
  colour = vec4(vec3(0.12, 0.2, 0.0) * a, a);
}`;

const GROUND_VERTEX = `#version 300 es
precision highp float;
uniform mat4 u_matrix; uniform vec4 u_place;
in vec2 a_corner; out vec2 v_uv;
void main() { v_uv = a_corner * 0.5 + 0.5; gl_Position = u_matrix * vec4(u_place.xy + a_corner * u_place.zw, 0.0, 1.0); }`;

// The headline is pricked into the ground hole by hole, then the holes grow until they meet.
const GROUND_FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D u_text; uniform float u_done; uniform float u_fade; uniform vec2 u_grid;
in vec2 v_uv; out vec4 colour;
float rand(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec2 cell = floor(v_uv * u_grid), at = fract(v_uv * u_grid) - 0.5;
  float ink = texture(u_text, vec2(v_uv.x, 1.0 - v_uv.y)).a;
  float inkHere = texture(u_text, vec2((cell.x + 0.5) / u_grid.x, 1.0 - (cell.y + 0.5) / u_grid.y)).a;
  float start = rand(cell) * 0.35 + (cell.x / u_grid.x) * 0.3;
  float r = clamp((u_done - start) / 0.35, 0.0, 1.0);
  float hole = inkHere * smoothstep(r * 0.78, r * 0.78 - 0.12, length(at)) * step(0.001, r);
  float a = mix(hole, ink, smoothstep(0.86, 1.0, u_done)) * u_fade;
  colour = vec4(vec3(0.07, 0.11, 0.01) * a, a);
}`;

function program(gl, vertex, fragment) {
  const made = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    gl.attachShader(made, shader);
  }
  gl.linkProgram(made);
  if (!gl.getProgramParameter(made, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(made));
  return { made, at: (name) => gl.getUniformLocation(made, name), attribute: (name) => gl.getAttribLocation(made, name) };
}

/** A unit sphere (part 0) and a thin needle (part 1) as one triangle list: position, normal, part. */
function pinShape() {
  const out = [];
  const point = (lat, lon) => [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
  const rows = 14, columns = 20;
  for (let i = 0; i < rows; i += 1) for (let j = 0; j < columns; j += 1) {
    const [a, b] = [i, i + 1].map((k) => (k / rows - 0.5) * Math.PI);
    const [c, d] = [j, j + 1].map((k) => (k / columns) * Math.PI * 2);
    for (const p of [point(a, c), point(a, d), point(b, d), point(a, c), point(b, d), point(b, c)]) out.push(...p, ...p, 0);
  }
  for (let j = 0; j < 6; j += 1) {
    const [c, d] = [j, j + 1].map((k) => (k / 6) * Math.PI * 2);
    const [p, q] = [c, d].map((k) => [Math.cos(k), Math.sin(k)]);
    for (const [xy, z] of [[p, 0], [q, 0], [q, 1], [p, 0], [q, 1], [p, 1]]) out.push(...xy.map((v) => v * (0.25 + 0.75 * z)), z, ...xy, 0, 1);
  }
  return new Float32Array(out);
}

function multiply(a, b) {
  const out = new Float64Array(16);
  for (let c = 0; c < 4; c += 1) for (let r = 0; r < 4; r += 1) for (let k = 0; k < 4; k += 1) out[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return out;
}

const STRIDE = 11;

export class PinLayer {
  id = "pins";
  type = "custom";
  renderingMode = "3d";

  constructor({ still }) {
    this.still = still;
    this.pins = [];
    this.data = new Float32Array(0);
    this.dirty = true;
    this.busyUntil = 0;
    this.text = null;
  }

  onAdd(map, gl) {
    this.map = map;
    this.gl = gl;
    this.pinProgram = program(gl, PIN_VERTEX, PIN_FRAGMENT);
    this.shadowProgram = program(gl, SHADOW_VERTEX, SHADOW_FRAGMENT);
    this.groundProgram = program(gl, GROUND_VERTEX, GROUND_FRAGMENT);
    this.shape = gl.createBuffer();
    const shape = pinShape();
    this.vertices = shape.length / 7;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.shape);
    gl.bufferData(gl.ARRAY_BUFFER, shape, gl.STATIC_DRAW);
    this.quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW);
    this.instances = gl.createBuffer();
    this.texture = gl.createTexture();
    this.vao = gl.createVertexArray();
  }

  get now() { return performance.now() / 1000; }

  /** Show these pins: [{id, lon, lat, look, open, busy}]. New ids fall in; a changed look is stabbed in again. */
  set(pins, centre) {
    const before = new Map(this.pins.map((p) => [p.id, p]));
    const moved = !this.centre || this.centre[0] !== centre[0] || this.centre[1] !== centre[1];
    this.centre = centre;
    this.origin = MercatorCoordinate.fromLngLat(centre);
    this.scale = this.origin.meterInMercatorCoordinateUnits();
    const start = this.now + (moved ? 0.25 : 0);
    this.pins = pins.map((pin) => {
      const old = !moved && before.get(pin.id);
      const at = MercatorCoordinate.fromLngLat([pin.lon, pin.lat]);
      const seed = (pin.id * 0.61803) % 1;
      const from = old ? (old.look === pin.look ? old.from : this.now) : start + seed * 1.5;
      this.busyUntil = Math.max(this.busyUntil, from + 1.4);
      return { ...pin, from, seed, x: (at.x - this.origin.x) / this.scale, y: -(at.y - this.origin.y) / this.scale };
    });
    this.pins.sort((a, b) => b.lat - a.lat);
    const data = new Float32Array(this.pins.length * STRIDE);
    this.pins.forEach((pin, i) => {
      const look = LOOKS[pin.look];
      data.set([pin.x, pin.y, ...look.rgb, look.tall, look.head, pin.open ? 1 : 0, pin.seed, 0, pin.busy ? 1 : 0], i * STRIDE);
    });
    this.base = this.now;
    this.pins.forEach((pin, i) => { data[i * STRIDE + 9] = pin.from - this.base; });
    this.data = data;
    this.dirty = true;
    this.map?.triggerRepaint();
  }

  /** Paint lines of text on the ground, centred `south` metres below the town's centre. */
  paint(lines, font, { south, width }) {
    const canvas = document.createElement("canvas");
    canvas.width = 2048;
    const size = 300;
    canvas.height = Math.round(size * 0.98 * lines.length + 90);
    const ink = canvas.getContext("2d");
    ink.font = `${size}px ${font}`;
    const fit = Math.min(1, (canvas.width - 40) / Math.max(...lines.map((l) => ink.measureText(l).width)));
    ink.font = `${size * fit}px ${font}`;
    ink.textAlign = "center";
    ink.textBaseline = "middle";
    lines.forEach((line, i) => ink.fillText(line, canvas.width / 2, 45 + size * 0.98 * (i + 0.5)));
    this.text = { canvas, south, half: [width / 2, (width / 2) * (canvas.height / canvas.width)], from: this.now + 0.5, fresh: true };
    this.busyUntil = Math.max(this.busyUntil, this.now + 3.4);
    this.map?.triggerRepaint();
  }

  /** The pin whose head or tip is nearest to a point on screen, within reach. */
  pick(point, reach = 20) {
    let best = null;
    for (const pin of this.pins) {
      const tip = this.map.project([pin.lon, pin.lat]);
      const lift = LOOKS[pin.look].tall * 30 * Math.sin((this.map.getPitch() * Math.PI) / 180);
      const dx = tip.x - point.x;
      const dy = point.y < tip.y - lift ? tip.y - lift - point.y : point.y > tip.y ? point.y - tip.y : 0;
      const away = Math.hypot(dx, dy);
      if (away < reach && (!best || away < best.away)) best = { pin, away };
    }
    return best?.pin || null;
  }

  render(gl, { defaultProjectionData }) {
    if (!this.origin) return;
    const s = this.scale;
    const place = [s, 0, 0, 0, 0, -s, 0, 0, 0, 0, s, 0, this.origin.x, this.origin.y, 0, 1];
    const matrix = new Float32Array(multiply(defaultProjectionData.mainMatrix, place));
    const time = this.now - this.base;
    // One screen pixel in metres at the centre, so pins keep their size at every zoom.
    const metre = (40075016.686 * Math.cos((this.map.getCenter().lat * Math.PI) / 180)) / (512 * 2 ** this.map.getZoom());

    gl.bindVertexArray(this.vao);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.STENCIL_TEST);
    gl.disable(gl.DEPTH_TEST);
    this.drawGround(gl, matrix);

    if (this.pins.length) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.instances);
      if (this.dirty) gl.bufferData(gl.ARRAY_BUFFER, this.data, gl.DYNAMIC_DRAW);
      this.dirty = false;
      const uniforms = (p) => {
        gl.useProgram(p.made);
        gl.uniformMatrix4fv(p.at("u_matrix"), false, matrix);
        gl.uniform1f(p.at("u_metre"), metre);
        gl.uniform1f(p.at("u_time"), time);
        gl.uniform1f(p.at("u_still"), this.still ? 1 : 0);
      };
      uniforms(this.shadowProgram);
      this.bind(gl, this.shadowProgram, this.quad, [["a_corner", 2, 0]], 2);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, this.pins.length);

      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.depthMask(true);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      uniforms(this.pinProgram);
      const pitch = (this.map.getPitch() * Math.PI) / 180, bearing = (this.map.getBearing() * Math.PI) / 180;
      gl.uniform3f(this.pinProgram.at("u_eye"), -Math.sin(bearing) * Math.sin(pitch), -Math.cos(bearing) * Math.sin(pitch), Math.cos(pitch));
      this.bind(gl, this.pinProgram, this.shape, [["a_shape", 3, 0], ["a_normal", 3, 3], ["a_part", 1, 6]], 7);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, this.vertices, this.pins.length);
    }
    gl.bindVertexArray(null);
    if (!this.still && (this.now < this.busyUntil || this.pins.some((p) => p.busy))) this.map.triggerRepaint();
  }

  bind(gl, p, shape, parts, stride) {
    for (let i = 0; i < 8; i += 1) { gl.disableVertexAttribArray(i); gl.vertexAttribDivisor(i, 0); }
    const attach = (buffer, list, size, divisor) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      for (const [name, count, offset] of list) {
        const at = p.attribute(name);
        if (at < 0) continue;
        gl.enableVertexAttribArray(at);
        gl.vertexAttribPointer(at, count, gl.FLOAT, false, size * 4, offset * 4);
        gl.vertexAttribDivisor(at, divisor);
      }
    };
    attach(shape, parts, stride, 0);
    attach(this.instances, [["i_ground", 2, 0], ["i_rgb", 3, 2], ["i_look", 4, 5], ["i_when", 2, 9]], STRIDE, 1);
  }

  drawGround(gl, matrix) {
    const fade = Math.min(1, Math.max(0, (14.6 - this.map.getZoom()) / 0.9));
    if (!this.text || !fade) return;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    if (this.text.fresh) {
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.text.canvas);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const sharp = gl.getExtension("EXT_texture_filter_anisotropic");
      if (sharp) gl.texParameterf(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 8);
      this.text.fresh = false;
    }
    const p = this.groundProgram;
    gl.useProgram(p.made);
    gl.uniformMatrix4fv(p.at("u_matrix"), false, matrix);
    gl.uniform4f(p.at("u_place"), 0, -this.text.south, ...this.text.half);
    gl.uniform1i(p.at("u_text"), 0);
    gl.uniform1f(p.at("u_fade"), fade * 0.9);
    gl.uniform1f(p.at("u_done"), this.still ? 1 : Math.min(1, Math.max(0, (this.now - this.text.from) / 2.6)));
    gl.uniform2f(p.at("u_grid"), 190, Math.round((190 * this.text.half[1]) / this.text.half[0]));
    for (let i = 0; i < 8; i += 1) { gl.disableVertexAttribArray(i); gl.vertexAttribDivisor(i, 0); }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    const at = p.attribute("a_corner");
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }
}
