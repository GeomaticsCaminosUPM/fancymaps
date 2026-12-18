// fancymaps client: MapLibre basemap/rasters + deck.gl extruded buildings. Data is embedded.
(() => {
const P = JSON.parse(document.getElementById("payload").textContent);
const $ = (id) => document.getElementById(id);
const UNL = "#c4c2b8";
const hex = (h) => { const v = parseInt(h.slice(1), 16); return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; };
const mix = (a, b, t) => a.map((x, i) => Math.round(x + (b[i] - x) * t));
const rgb = (c) => `rgb(${c.join(",")})`;
const num = (v) => (typeof v === "number" && isFinite(v) ? v : null);
const pct = (sorted, q) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.round(q * (sorted.length - 1)))] : 0);
const pretty = (s) => { const t = String(s).replace(/_/g, " ").replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase(); return t.charAt(0).toUpperCase() + t.slice(1); };
const word = (v) => (/^[a-z]+([A-Z][a-z0-9]*)+$|^[a-z0-9]+(_[a-z0-9]+)+$/.test(v) ? pretty(v).toLowerCase() : v);
const fmt = (v, a) => (v === null || v === undefined ? "–" : typeof v === "number" ? (a && a.integer ? Math.round(v) : +v.toFixed(2)) + (a && a.unit ? (/^[A-Za-z]/.test(a.unit) ? " " : "") + a.unit : "") : typeof v === "string" ? (a && a.labels && a.labels[v]) || word(v) : v);
const infoStore = [], infoIdx = new Map();
const esc = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
function mdHTML(t) {
  return esc(t).split(/\n\s*\n/).map((p) => "<p>" + p.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>').replace(/\n/g, "<br>") + "</p>").join("");
}
function infoBtn(text) {
  if (!text) return "";
  if (!infoIdx.has(text)) { infoIdx.set(text, infoStore.length); infoStore.push(text); }
  return `<button type="button" class="ib" data-ik="${infoIdx.get(text)}" aria-label="More information" aria-expanded="false" aria-haspopup="true">i</button>`;
}

// the first topic's basemap is the starting basemap (switching at load time would leave it blank)
if (P.topics && P.topics.length && P.topics[0].basemap && P.basemaps[P.topics[0].basemap]) P.basemap = P.topics[0].basemap;
// expand the columnar datasets: properties = non-null column values
for (const ds of [...Object.values(P.datasets), ...P.layers.map((L) => L.data)]) {
  if (!ds.cols) continue;
  const names = Object.keys(ds.cols);
  ds.features.forEach((f, i) => { const p = f.properties; for (const n of names) { const v = ds.cols[n][i]; if (v !== null && v !== undefined) p[n] = v; } });
  delete ds.cols;
}
const state = { exag: 1, bEx: 1, autoExag: false, depthEx: P.depthExaggeration, under: !!P.underground, secMode: false, sec: null, secWidth: 10, mpp0: 0, arrowOff: new Set(), arrows: [], topicIdx: 0, popupCols: null, bOpacity: 0.9, ds: Object.keys(P.datasets)[0], attr: null, is3D: !!P.hasHeight || (P.noBuildings && P.layers.length > 0 && P.terrain), sel: null, tour: false, ranges: {}, fixed: null, tries: 0, showBuildings: !P.noBuildings, gver: 0, selLayer: null };
state.attr = P.attributes.find((a) => a.name === P.colorBy) || P.attributes[0] || null;
// vector layers: per-layer state (visibility, opacity, colour attribute, value ranges)
P.layers.forEach((L, i) => {
  L.idx = i; L.on = !!L.visible; L.op = L.opacity;
  L.attr = L.attributes.find((a) => a.name === L.colorBy) || null;
  L.feats = L.data.features; L.attrs = Object.fromEntries(L.attributes.map((a) => [a.name, a]));
  L.ranges = {}; L.cache = {}; L.depthShade = !!L.depthShading; if (L.depthShade) L.attr = null;
});
const feats = () => P.datasets[state.ds].features;

// ---- attribute statistics (recomputed per dataset) ----
function rangeOf(a, fs) {
  const vals = fs.map((f) => num(f.properties[a.name])).filter((v) => v !== null);
  if (a.kind === "continuous") {
    vals.sort((x, y) => x - y);
    return { lo: a.vmin ?? pct(vals, 0.02), hi: a.vmax ?? pct(vals, 0.98), vals };
  }
  const b = vals.map((v) => (a.worseIsHigh ? v : -v)).sort((x, y) => x - y);
  return { lo: pct(b, 0.05), hi: pct(b, 0.95), L: a.worseIsHigh ? a.limit : -a.limit, vals };
}
function computeRanges() {
  state.ranges = {};
  for (const a of P.attributes) if (a.kind !== "categorical") state.ranges[a.name] = rangeOf(a, feats());
  for (const L of P.layers) { L.ranges = {}; for (const a of L.attributes) if (a.kind !== "categorical") L.ranges[a.name] = rangeOf(a, L.feats); }
}
function palette(stops, t) {
  const cs = stops.map(hex), x = Math.min(1, Math.max(0, t)) * (cs.length - 1), i = Math.min(cs.length - 2, Math.floor(x));
  return mix(cs[i], cs[i + 1], x - i);
}
const GREEN = hex("#0072B2"), YEL = hex("#F0E442"), RED = hex("#D55E00"), DEEP = hex("#5c1a10");
function normColor(a, v, r = state.ranges[a.name]) {
  const b = a.worseIsHigh ? v : -v;
  if (b <= r.L) return mix(GREEN, YEL, r.L > r.lo ? Math.max(0, (b - r.lo) / (r.L - r.lo)) : 1);
  const t = r.hi > r.L ? (b - r.L) / (r.hi - r.L) : 1;
  return t <= 1 ? mix(YEL, RED, t) : mix(RED, DEEP, Math.min(1, t - 1));
}
function catKey(a, v) {
  if (v === null || v === undefined) return null;
  const k = a.aliases[v] ?? v;
  return a.colors[k] ? k : null;
}
function colorValue(a, v, r) {
  if (a.kind === "categorical") { const k = catKey(a, v); return hex(k ? a.colors[k] : UNL); }
  const n = num(v); if (n === null) return hex(UNL);
  if (a.kind === "continuous") return palette(a.palette, r.hi > r.lo ? (n - r.lo) / (r.hi - r.lo) : 0.5);
  return normColor(a, n, r);
}
function colorOf(f) {
  if (state.fixed) return state.fixed;  // topic with one fixed colour (e.g. light gray)
  const a = state.attr;
  return colorValue(a, f.properties[a.name], state.ranges[a.name]);
}
const layerColor = (L, f) => (L.attr ? colorValue(L.attr, f.properties[L.attr.name], L.ranges[L.attr.name]) : hex(L.color));

// ---- map ----
// Image sources ignore their opacity on terrain, so each raster is served as map tiles cut from its image.
const rasterImg = {};
maplibregl.addProtocol("bqraster", async (params) => {
  const [i, z, x, y] = params.url.slice("bqraster://".length).split("/").map(Number), r = P.rasters[i];
  if (!rasterImg[i]) rasterImg[i] = new Promise((ok) => { const im = new Image(); im.onload = () => ok(im); im.src = r.url; });
  const im = await rasterImg[i], n = 2 ** z, T = 256;
  const mx = (lon) => (lon + 180) / 360, my = (lat) => (1 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / Math.PI) / 2;
  const [tl, , br] = r.coordinates, x0 = mx(tl[0]), x1 = mx(br[0]), y0 = my(tl[1]), y1 = my(br[1]);
  const c = document.createElement("canvas"); c.width = c.height = T;
  const g = c.getContext("2d"); g.imageSmoothingEnabled = false;
  const tx0 = x / n, tx1 = (x + 1) / n, ty0 = y / n, ty1 = (y + 1) / n;
  const ix0 = Math.max(tx0, x0), ix1 = Math.min(tx1, x1), iy0 = Math.max(ty0, y0), iy1 = Math.min(ty1, y1);
  if (ix1 > ix0 && iy1 > iy0) {
    const sw = im.naturalWidth, sh = im.naturalHeight;
    g.drawImage(im, ((ix0 - x0) / (x1 - x0)) * sw, ((iy0 - y0) / (y1 - y0)) * sh, ((ix1 - ix0) / (x1 - x0)) * sw, ((iy1 - iy0) / (y1 - y0)) * sh,
      ((ix0 - tx0) / (tx1 - tx0)) * T, ((iy0 - ty0) / (ty1 - ty0)) * T, ((ix1 - ix0) / (tx1 - tx0)) * T, ((iy1 - iy0) / (ty1 - ty0)) * T);
  }
  const blob = await new Promise((ok) => c.toBlob(ok, "image/png"));
  return { data: await blob.arrayBuffer() };
});
const sources = {}, layers = [];
for (const [id, b] of Object.entries(P.basemaps)) {
  if (b.vector) continue;
  sources["bm-" + id] = { type: "raster", tiles: [b.tiles], tileSize: 256, attribution: b.attribution, maxzoom: b.maxzoom };
  layers.push({ id: "bm-" + id, type: "raster", source: "bm-" + id, layout: { visibility: id === P.basemap ? "visible" : "none" } });
}
sources.dem = { type: "raster-dem", tiles: ["https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"], tileSize: 256, maxzoom: 15, encoding: "terrarium", attribution: "Elevation: AWS Terrain Tiles" };
// shaded relief (3D, maps without buildings) so that the terrain reads on flat basemaps such as light gray
sources["dem-hs"] = { ...sources.dem };
layers.push({ id: "hillshade", type: "hillshade", source: "dem-hs", layout: { visibility: "none" }, paint: { "hillshade-exaggeration": 0.5, "hillshade-shadow-color": "#4a5058", "hillshade-highlight-color": "#ffffff", "hillshade-accent-color": "#6b7480" } });
P.rasters.forEach((r, i) => {
  sources["r" + i] = { type: "raster", tiles: [`bqraster://${i}/{z}/{x}/{y}`], tileSize: 256, minzoom: 0, maxzoom: 22, bounds: [r.coordinates[0][0], r.coordinates[2][1], r.coordinates[2][0], r.coordinates[0][1]] };
  layers.push({ id: "r" + i, type: "raster", source: "r" + i, paint: { "raster-opacity": r.opacity, "raster-fade-duration": 0, "raster-resampling": "nearest" }, layout: { visibility: r.visible ? "visible" : "none" } });
});
const map = new maplibregl.Map({ container: "map", style: { version: 8, glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf", sources, layers }, bounds: (P.datasetBounds && P.datasetBounds[Object.keys(P.datasets)[0]]) || P.bounds, fitBoundsOptions: { padding: 60 }, pitch: P.hasHeight ? P.pitch : (P.noBuildings && P.layers.length && P.terrain ? P.pitch : 0), bearing: P.bearing || 0, maxPitch: 85, maxZoom: 24, attributionControl: { compact: true } });
// style changes under terrain only show after the next camera move, so they request a repaint
for (const fn of ["setPaintProperty", "setLayoutProperty"]) { const orig = map[fn].bind(map); map[fn] = (...a) => { const r = orig(...a); map.triggerRepaint(); if (map.getTerrain()) map.jumpTo({ bearing: map.getBearing() + 1e-4 }); return r; }; }
const pitch3d = () => P.pitch;
// Two overlay modes. Interleaved: deck draws inside the map's GL context and is depth-tested against the opaque
// terrain, so objects below the ground are hidden. Separate canvas: nothing is hidden, used for the translucent
// underground view (the terrain writes depth even when translucent, so interleaving would hide everything below it).
let overlay = null, overlayInter = null;
function syncOverlay() {
  const inter = !!(P.terrain && state.is3D && map.getTerrain() && !state.under);
  if (overlay && overlayInter === inter) return;
  if (overlay) map.removeControl(overlay);
  overlay = new deck.MapboxOverlay({ interleaved: inter, layers: [] }); overlayInter = inter;
  map.addControl(overlay);
}
syncOverlay();
const ICONS = {
  present: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="12" rx="1"/><path d="M12 16v4M8 20h8"/></svg>',
  plots: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
  moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>',
  sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
  section: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 12h18M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3M12 4v5M12 15v5"/></svg>',
  play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5v15l13-7.5z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg>',
};
class ToggleControl {
  onAdd() {
    this.el = document.createElement("div");
    this.el.className = "maplibregl-ctrl maplibregl-ctrl-group";
    const add = (id, title, html, fn) => { const b = document.createElement("button"); b.id = id; b.type = "button"; b.title = title; b.className = "toggle"; b.innerHTML = html; b.onclick = fn; this.el.appendChild(b); };
    add("btnTheme", "Dark mode", ICONS.moon, () => setDark(!document.body.classList.contains("dark")));
    add("btn3d", "3D view", "3D", () => setThreeD(!state.is3D));
    add("btnPresent", "Presentation mode (P)", ICONS.present, () => setPresentation(!document.body.classList.contains("presentation")));
    add("btnPlots", "Hide or show the plots", ICONS.plots, () => { const off = document.body.classList.toggle("noplots"); $("btnPlots").classList.toggle("on", off); });
    add("btnPlay", "Play: rotate and cycle the attributes (Space)", ICONS.play, () => setTour(!state.tour));
    add("btnSec", "Cross-section: click two points on the map", ICONS.section, () => (state.secMode || state.sec ? closeSection() : startSection()));
    return this.el;
  }
  onRemove() { this.el.remove(); }
}
$("toolbar").appendChild(new ToggleControl().onAdd());
map.addControl(new maplibregl.ScaleControl({ maxWidth: 140, unit: "metric" }), "bottom-right");
{  // zoom and compass buttons join the same panel
  const nav = new maplibregl.NavigationControl({ visualizePitch: true }).onAdd(map), group = $("toolbar").querySelector(".maplibregl-ctrl-group");
  for (const b of [...nav.children]) { b.classList.add("navbtn"); group.appendChild(b); }
}

function elevation(f) {
  const h = num(f.properties.height);
  return (h === null ? P.defaultHeight : h) * (P.exaggeration * state.bEx) + (state.is3D && P.terrain && ground[state.ds] ? SKIRT : 0);
}
// Terrain: ground elevation (m) sampled from the map at each footprint centroid; footprints get z = ground.
const ground = {};
// Walls start SKIRT metres below the sampled ground and the roof is LIFT metres above it. The terrain mesh the map draws
// changes with the zoom and tilt and can differ from the sampled height, so the skirt keeps the walls from showing a gap
// and the lift keeps the roof from sinking below the ground.
const LIFT = 3, SKIRT = 15;
function withZ(fc, zs) {
  return { type: "FeatureCollection", features: fc.features.map((f, i) => {
    const z = (zs[i] || 0) + LIFT - SKIRT, setz = (c) => (typeof c[0] === "number" ? [c[0], c[1], z] : c.map(setz));
    return { ...f, geometry: { ...f.geometry, coordinates: setz(f.geometry.coordinates) } };
  }) };
}
function sampleGround() {
  if (!P.terrain || !state.is3D || !map.getTerrain()) return;
  try {
    const fc = P.datasets[state.ds];
    // queryTerrainElevation is relative to the elevation under the map centre: add it back for absolute metres
    const base = (map.transform && map.transform.elevation) || 0;
    // vector layers sample the terrain vertex by vertex (groundAt): they only need to know the tiles are loaded
    const b = P.bounds, probe = P.layers.length ? map.queryTerrainElevation([(b[0][0] + b[1][0]) / 2, (b[0][1] + b[1][1]) / 2]) : null;
    if (probe !== null && probe !== undefined && !state.gok) { state.gok = true; state.gver++; autoExaggerate(); render(); }
    if (!state.showBuildings || !fc.features.length) { if (!state.gok && state.tries++ < 4) map.once("idle", sampleGround); return; }
    const zs = fc.features.map((f) => {
      const ring = f.geometry.type === "Polygon" ? f.geometry.coordinates[0] : f.geometry.coordinates[0][0];
      const c = ring.reduce((a, p) => [a[0] + p[0] / ring.length, a[1] + p[1] / ring.length], [0, 0]);
      // the walls start at the highest terrain point of the footprint, so that no corner is buried
      let z = null;
      for (const p of [c, ...ring]) { const e = map.queryTerrainElevation(p); if (e !== null && e !== undefined && (z === null || e > z)) z = e; }
      return z === null ? 0 : z + base;
    });
    const prev = groundZ[state.ds];  // the terrain tiles change with the camera: keep the highest value seen, so no wall gets buried
    if (prev && prev.length === zs.length) for (let i = 0; i < zs.length; i++) zs[i] = Math.max(zs[i], prev[i]);
    if (zs.some((z) => z !== 0)) { const same = prev && prev.every((z, i) => Math.abs(z - zs[i]) < 0.01); if (!same) { ground[state.ds] = withZ(fc, zs); groundZ[state.ds] = zs; render(); } }
    else if (state.tries++ < 4) map.once("idle", sampleGround);  // elevation tiles still loading
  } catch (e) { console.warn("terrain sampling failed", e); }
}
function data() { return state.is3D && P.terrain && ground[state.ds] ? ground[state.ds] : P.datasets[state.ds]; }
// ---- arrows: segments in decimetres east/north of the building centroid, or a bearing + length ----
const centroidCache = new WeakMap(), groundZ = {};
function centroidOf(f) {
  let c = centroidCache.get(f);
  if (!c) {
    const ring = f.geometry.type === "Polygon" ? f.geometry.coordinates[0] : f.geometry.coordinates[0][0];
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const p of ring) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
    c = [(x0 + x1) / 2, (y0 + y1) / 2];  // centre of the bounding box: the reference of packed segments
    centroidCache.set(f, c);
  }
  return c;
}
// Shaft p1 -> p2 plus its end marks: small arrow heads ("arrow") or perpendicular ticks ("dimension").
function arrowParts(p1, p2, sp, kx, z) {
  const dx = (p2[0] - p1[0]) * kx, dy = (p2[1] - p1[1]) * 111320, L = Math.hypot(dx, dy);
  if (L < 0.05) return null;
  const ux = dx / L, uy = dy / L, caps = [];
  const off = (p, mx, my) => [p[0] + mx / kx, p[1] + my / 111320, z];
  if (sp.style === "dimension") {
    const th = Math.min(Math.max(0.1 * L, 0.5), 1.5);
    for (const p of [p1, p2]) caps.push([off(p, -uy * th, ux * th), off(p, uy * th, -ux * th)]);
  } else {
    const hl = Math.min(0.28 * L, 3.0), hw = hl * 0.55;  // heads never larger than 3 m
    const head = (tip, sx, sy) => [off(tip, -sx * hl - sy * hw, -sy * hl + sx * hw), [tip[0], tip[1], z], off(tip, -sx * hl + sy * hw, -sy * hl - sx * hw)];
    caps.push(head(p2, ux, uy));
    if (sp.bidir) caps.push(head(p1, -ux, -uy));
  }
  return { shaft: [[p1[0], p1[1], z], [p2[0], p2[1], z]], caps };
}
const arrowCache = {};
function arrowSets() {
  const out = [], fs = feats(), gz = state.is3D && ground[state.ds] ? groundZ[state.ds] : null;
  state.arrows.forEach((sp, si) => {
    if (state.arrowOff.has(si)) return;
    const key = [state.ds, si, sp.segments, sp.col, sp.lengthCol, sp.length, sp.scale, sp.style, sp.bidir, state.is3D, state.topicIdx, gz ? state.exag : 0].join("|");
    if (!arrowCache[key]) {
      const shaft = [], caps = [];
      fs.forEach((f, i) => {
        const [cx, cy] = centroidOf(f), kx = 111320 * Math.cos((cy * Math.PI) / 180);
        const z = state.is3D ? (num(f.properties.height) ?? P.defaultHeight) * (P.exaggeration * state.bEx) + 1 + (gz ? gz[i] + LIFT : 0) : 0;
        const ll = (mx, my) => [cx + mx / kx, cy + my / 111320];
        const add = (p1, p2) => { const r = arrowParts(p1, p2, sp, kx, z); if (r) { shaft.push(r.shaft); caps.push(...r.caps); } };
        const seg = sp.segments ? f.properties[sp.segments] : null;
        if (seg) {
          for (let k = 0; k + 3 < seg.length; k += 4) add(ll(seg[k] / 10, seg[k + 1] / 10), ll(seg[k + 2] / 10, seg[k + 3] / 10));
        } else if (sp.col) {
          const b = num(f.properties[sp.col]); if (b === null) return;
          let L = sp.lengthCol ? num(f.properties[sp.lengthCol]) : sp.length; if (L === null) return;
          L = Math.max(0.5, L * (sp.lengthCol ? sp.scale : 1));
          const r = (b * Math.PI) / 180, sx = Math.sin(r), sy = Math.cos(r);
          if (sp.bidir) add(ll((-L / 2) * sx, (-L / 2) * sy), ll((L / 2) * sx, (L / 2) * sy)); else add([cx, cy], ll(L * sx, L * sy));
        }
      });
      arrowCache[key] = { shaft, caps };
    }
    out.push({ sp, ...arrowCache[key], key });
  });
  return out;
}
// ---- vector layers: lines, surfaces and points; Z is a depth below the terrain (positive down) ----
const ORANGE = [10, 10, 10, 255]; // selection outline, black so it matches no legend colour
const SELFILL = [255, 255, 255];
function groundAt(lon, lat) {
  if (!(P.terrain && state.is3D && state.gok)) return 0;
  const z = map.queryTerrainElevation([lon, lat]), base = (map.transform && map.transform.elevation) || 0;
  return z === null || z === undefined ? 0 : z + base;
}
// depth scale: the depth exaggeration of the map (the terrain exaggeration does not apply to depths)
const depthScale = () => state.depthEx;
// z of a vertex: 0 in 2D, else ground level minus its depth (no depth: just above the ground)
function zAt(L, lon, lat, d) {
  if (!state.is3D) return 0;
  const g = groundAt(lon, lat);
  // a small lift keeps lines and top edges from fighting with the terrain mesh in the depth test
  return d === null || d === undefined ? g + 25 : g + 20 - d * L.depthFactor * depthScale();
}
// Add vertices every `step` metres so a line follows the relief (depth is interpolated).
function densify(c, step) {
  const out = [], kx = 111320 * Math.cos((c[0][1] * Math.PI) / 180);
  for (let i = 0; i < c.length - 1; i++) {
    const a = c[i], b = c[i + 1], n = Math.min(300, Math.max(1, Math.ceil(Math.hypot((b[0] - a[0]) * kx, (b[1] - a[1]) * 111320) / step)));
    for (let k = 0; k < n; k++) { const t = k / n; out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a.length > 2 ? a[2] + (b[2] - a[2]) * t : null]); }
  }
  const l = c[c.length - 1]; out.push([l[0], l[1], l.length > 2 ? l[2] : null]);
  return out;
}
const layerKey = () => [state.is3D, state.gok, state.gver, state.exag, state.depthEx].join("|");
const cached = (L, name, fn) => { const k = name + layerKey() + (L.depthShade ? 1 : 0); if (L.cache[name] !== k) { L[name] = fn(); L.cache[name] = k; } return L[name]; };
const place = (L, c, drape) => (drape ? densify(c, 150) : c).map((p) => [p[0], p[1], zAt(L, p[0], p[1], p.length > 2 ? p[2] : null)]);
function linePaths(L) {
  return cached(L, "paths", () => {
    const out = [], drape = state.is3D && state.gok;
    for (const f of L.feats) {
      const g = f.geometry; if (!g) continue;
      for (const c of g.type === "LineString" ? [g.coordinates] : g.coordinates) if (c.length > 1) out.push({ path: place(L, c, drape), f });
    }
    return out;
  });
}
const DEPTH_PAL = ["#fde725", "#21918c", "#440154"];
function maxDepth(L) {
  if (!L.dmax) { let m = 0; for (const f of L.feats) { const g = f.geometry; if (g) for (const poly of g.type === "Polygon" ? [g.coordinates] : g.coordinates) for (const p of poly[0]) m = Math.max(m, p[2] || 0); } L.dmax = m || 1; }
  return L.dmax;
}
// part of a ring (vertices [x, y, depth]) between depths lo and hi (Sutherland-Hodgman against two planes)
function clipBand(ring, lo, hi) {
  const cut = (pts, keep, edge) => {
    const out = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length], ka = keep(a), kb = keep(b);
      if (ka) out.push(a);
      if (ka !== kb) { const t = (edge - a[2]) / (b[2] - a[2]); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, edge]); }
    }
    return out;
  };
  let r = cut(ring.slice(0, -1).map((p) => [p[0], p[1], p[2] || 0]), (p) => p[2] >= lo - 1e-9, lo);
  if (r.length < 3) return null;
  r = cut(r, (p) => p[2] <= hi + 1e-9, hi);
  return r.length < 3 ? null : r;
}
function surfaceParts(L) {
  return cached(L, "parts", () => {
    const polys = [], edges = [];
    for (const f of L.feats) {
      const g = f.geometry; if (!g) continue;
      for (const poly of g.type === "Polygon" ? [g.coordinates] : g.coordinates) {
        if (state.is3D) {
          const rings = poly.map((r) => r.map((p) => [p[0], p[1], zAt(L, p[0], p[1], p[2] || 0)]));
          if (L.depthShade) {
            // bands of equal depth, each with the colour of its mid depth
            const dmax = maxDepth(L), nb = 8;
            for (let k = 0; k < nb; k++) {
              const band = clipBand(poly[0], (k * dmax) / nb, ((k + 1) * dmax) / nb);
              if (band) polys.push({ poly: [band.map((p) => [p[0], p[1], zAt(L, p[0], p[1], p[2])])], f, shade: palette(DEPTH_PAL, (k + 0.5) / nb) });
            }
          } else if (L.fadeCol && f.properties[L.fadeCol]) {
            // unknown depth: opaque down to fadeFrom, then fading out
            const dmax = maxDepth(L), lo = Math.min(L.fadeFrom, dmax), nb = 12;
            const top = clipBand(poly[0], 0, lo);
            if (top) polys.push({ poly: [top.map((p) => [p[0], p[1], zAt(L, p[0], p[1], p[2])])], f });
            // edges of the original ring down to fadeFrom only, no line closes the bottom
            const ring = poly[0].map((p) => [p[0], p[1], p[2] || 0]);
            for (let i = 0; i < ring.length - 1; i++) {
              let a = ring[i], c = ring[i + 1];
              if (a[2] > c[2]) [a, c] = [c, a];
              if (a[2] >= lo - 1e-9) continue;
              if (c[2] > lo) { const t = (lo - a[2]) / (c[2] - a[2]); c = [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t, lo]; }
              edges.push({ path: [a, c].map((p) => [p[0], p[1], zAt(L, p[0], p[1], p[2])]), f });
            }
            for (let k = 0; k < nb && dmax > lo; k++) {
              const band = clipBand(poly[0], lo + ((dmax - lo) * k) / nb, lo + ((dmax - lo) * (k + 1)) / nb);
              if (band) polys.push({ poly: [band.map((p) => [p[0], p[1], zAt(L, p[0], p[1], p[2])])], f, fade: 1 - (k + 0.5) / nb });
            }
            continue;
          } else polys.push({ poly: rings, f });
          for (const r of rings) edges.push({ path: r, f });
        } else {
          // 2D: the top edge only (vertices within 5% of the depth range of the shallowest one)
          const ds = poly[0].map((p) => p[2] || 0), lo = Math.min(...ds), hi = Math.max(...ds), thr = lo + 0.05 * (hi - lo) + 1e-9;
          let run = [];
          const r = poly[0];
          for (let i = 0; i < r.length; i++) {
            if (ds[i] <= thr) run.push([r[i][0], r[i][1], 0]);
            else { if (run.length > 1) edges.push({ path: run, f }); run = []; }
          }
          if (run.length > 1) edges.push({ path: run, f });
        }
      }
    }
    return { polys, edges };
  });
}
// Movement arrows on the planes of a fault layer: opposite arrows for the two blocks, from the slip type, the trace and the dip.
function surfaceArrows(L) {
  return cached(L, "arrows", () => {
    const out = [], TL = P.layers.find((x) => x.kind === "line" && x.symbols);
    if (!L.symbols || !TL) return out;
    const depths = {};
    for (const f of L.feats) if (!(f.properties.id in depths)) depths[f.properties.id] = [num(f.properties.top_depth_km), num(f.properties.bottom_depth_km)];
    const nrm = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
    for (const f of TL.feats) {
      const g = f.geometry, dz = depths[f.properties.id]; if (!g || !dz || dz[0] === null || dz[1] === null) continue;
      const sy = TL.symbols, slip = String(f.properties[sy.slip] || ""), dip = num(f.properties[sy.dip]), az = num(f.properties[sy.dipDir]);
      const dex = slip.includes("dextral"), sin = slip.includes("sinistral"), nor = slip.includes("normal"), rev = slip.includes("reverse") || slip.includes("subduction");
      if (!(dex || sin || ((nor || rev) && az !== null))) continue;
      const line = g.type === "LineString" ? g.coordinates : g.coordinates.reduce((a, b) => (b.length > a.length ? b : a), []);
      if (line.length < 2) continue;
      const lat0 = line[0][1], kx = 111320 * Math.cos((lat0 * Math.PI) / 180), ky = 111320, lon0 = line[0][0];
      const dd = dip === null ? 90 : Math.min(90, Math.max(5, dip)), run = dd >= 88 ? 0 : ((dz[1] - dz[0]) * 1000) / Math.tan((dd * Math.PI) / 180);
      const xy = line.map((p) => [(p[0] - lon0) * kx, (p[1] - lat0) * ky]);
      const tang = (i) => { const a = xy[Math.max(0, i - 1)], b = xy[Math.min(xy.length - 1, i + 1)]; return nrm([b[0] - a[0], b[1] - a[1]]); };
      const mid = tang(Math.floor(xy.length / 2));
      const dh = az !== null ? [Math.sin((az * Math.PI) / 180), Math.cos((az * Math.PI) / 180)] : [mid[1], -mid[0]];
      const sc = (x, y, depth) => [x, y, zAt(L, lon0 + x / kx, lat0 + y / ky, depth)];
      const T = xy.map((p) => sc(p[0], p[1], dz[0])), B = xy.map((p) => sc(p[0] + dh[0] * run, p[1] + dh[1] * run, dz[1]));
      const seg = T.slice(1).map((p, i) => Math.hypot(p[0] - T[i][0], p[1] - T[i][1])), tot = seg.reduce((x, y) => x + y, 0) || 1;
      const at = (line2, t) => { let want = t * tot, i = 0; while (i < seg.length - 1 && want > seg[i]) { want -= seg[i]; i++; } const u = Math.min(1, want / (seg[i] || 1)); return line2[i].map((v, k) => v + (line2[i + 1][k] - v) * u); };
      for (const t of [0.2, 0.5, 0.8]) {
        const tp = at(T, t), bp = at(B, t), D = [bp[0] - tp[0], bp[1] - tp[1], bp[2] - tp[2]], Dh = nrm(D), size = Math.hypot(...D);
        const t2 = at(T, Math.min(1, t + 0.03)), t1 = at(T, Math.max(0, t - 0.03)), e1 = nrm([t2[0] - t1[0], t2[1] - t1[1], t2[2] - t1[2]]);
        const right = [-dh[1], dh[0]];  // right of the observer on the dip side, who faces the fault
        const along = e1[0] * right[0] + e1[1] * right[1] >= 0 ? 1 : -1;
        const hw = [dex ? -along : sin ? along : 0, nor ? 1 : rev ? -1 : 0], len = Math.min(size * 0.3, tot / 10);
        for (const [pos, sgn] of [[0.3, 1], [0.72, -1]]) {
          const base = [tp[0] + D[0] * pos, tp[1] + D[1] * pos, tp[2] + D[2] * pos], a = hw[0] * sgn, b = hw[1] * sgn, n = Math.hypot(a, b) || 1;
          const vec = (x, y) => [e1[0] * x + Dh[0] * y, e1[1] * x + Dh[1] * y, e1[2] * x + Dh[2] * y];
          const pt = (v, k) => [lon0 + (base[0] + v[0] * k) / kx, lat0 + (base[1] + v[1] * k) / ky, base[2] + v[2] * k];
          const dir = vec(a / n, b / n), ang = (25 * Math.PI) / 180, bk = [-a / n, -b / n];
          const wing = (sg) => vec(bk[0] * Math.cos(ang) - sg * bk[1] * Math.sin(ang), sg * bk[0] * Math.sin(ang) + bk[1] * Math.cos(ang));
          out.push({ path: [pt(dir, -len / 2), pt(dir, len / 2)], f });
          for (const sg of [1, -1]) { const w = wing(sg), e = pt(dir, len / 2); out.push({ path: [e, [e[0] + (w[0] * len * 0.35) / kx, e[1] + (w[1] * len * 0.35) / ky, e[2] + w[2] * len * 0.35]], f }); }
        }
      }
    }
    return out;
  });
}
function sizeRange(L) {
  if (L.sizeRange) return L.sizeRange;
  if (!L.sr) { const v = L.feats.map((f) => num(f.properties[L.sizeBy])).filter((x) => x !== null).sort((a, b) => a - b); L.sr = [pct(v, 0.02), pct(v, 0.98)]; }
  return L.sr;
}
function sizeOf(L, v) { return sizeRaw(L, v) * (L.ptScale ?? 1); }
function sizeRaw(L, v) {
  const n = L.sizeBy ? num(v) : null;
  if (n === null) return L.minSize;
  const [lo, hi] = sizeRange(L), t = hi > lo ? Math.min(1, Math.max(0, (n - lo) / (hi - lo))) : 0.5, span = L.maxSize - L.minSize;
  if (L.sizeScale === "magnitude") return Math.min(L.maxSize, Math.max(L.minSize, L.minSize * Math.pow(10, 0.15 * (n - lo))));
  return L.minSize + (L.sizeScale === "sqrt" ? Math.sqrt(t) : t) * span;
}
// metres per pixel at the first view: sphere radii are true sizes in space, chosen to read like the 2D circles
function mpp() {
  if (!state.mpp0) state.mpp0 = (78271.5 * Math.cos((map.getCenter().lat * Math.PI) / 180)) / Math.pow(2, map.getZoom());
  return state.mpp0;
}
// Circles and spheres have the radius in pixels of the legend, at every zoom. A sphere is a size in space, so its scale follows the zoom.
function curMpp() { return (78271.5 * Math.cos((map.getCenter().lat * Math.PI) / 180)) / Math.pow(2, map.getZoom()); }
function pointItems(L) {
  return cached(L, "pts", () => {
    const out = [];
    for (const f of L.feats) {
      const g = f.geometry; if (!g) continue;
      const d = L.depthCol ? num(f.properties[L.depthCol]) : null;
      for (const c of g.type === "Point" ? [g.coordinates] : g.coordinates) {
        const dd = d !== null ? d : c.length > 2 ? c[2] : null, r = sizeOf(L, f.properties[L.sizeBy]);
        const gz = state.is3D ? groundAt(c[0], c[1]) : 0;
        out.push({ p: [c[0], c[1], zAt(L, c[0], c[1], dd === null ? 0 : dd)], f, r,  drop: dd === null || !L.dropLines ? null : [[c[0], c[1], gz], [c[0], c[1], zAt(L, c[0], c[1], dd)]] });
      }
    }
    return out.sort((a, b) => b.r - a.r);  // small points drawn last, on top
  });
}
let SPHERE = null;
const isSel = (L, f) => state.selLayer === L.idx && f.properties.id === state.sel;
// ---- fault symbols (2D): triangles on the hanging wall of thrusts, ticks on the hanging wall of normal faults,
// paired half arrows on strike-slip faults and the dip angle. Sizes are in pixels, so they follow the zoom.
function faultSymbols(L, zoom) {
  const sy = L.symbols, tri = [], paths = [], mpp = (lat) => (78271.517 * Math.cos((lat * Math.PI) / 180)) / 2 ** zoom;
  const SP = 70, H = 6;
  for (const f of L.feats) {
    const g = f.geometry; if (!g) continue;
    const slip = String(f.properties[sy.slip] || ""), dip = num(f.properties[sy.dip]), az = num(f.properties[sy.dipDir]);
    const sub = slip.includes("subduction"), rev = slip.includes("reverse") || sub, nor = slip.includes("normal"), dex = slip.includes("dextral"), sin = slip.includes("sinistral");
    for (const c of g.type === "LineString" ? [g.coordinates] : g.coordinates) {
      if (c.length < 2) continue;
      const lat0 = c[0][1], m = mpp(lat0), kx = 111320 * Math.cos((lat0 * Math.PI) / 180), ky = 111320;
      const xy = c.map((p) => [(p[0] - c[0][0]) * kx, (p[1] - lat0) * ky]), back = (p) => [c[0][0] + p[0] / kx, lat0 + p[1] / ky];
      let acc = SP * m * 0.5, k = 0;
      for (let i = 0; i + 1 < xy.length; i++) {
        const a = xy[i], b = xy[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy); if (len < 1e-6) continue;
        const t = [dx / len, dy / len]; let nl = [-t[1], t[0]];
        if (az !== null) { const sv = [Math.sin((az * Math.PI) / 180), Math.cos((az * Math.PI) / 180)]; if (nl[0] * sv[0] + nl[1] * sv[1] < 0) nl = [-nl[0], -nl[1]]; }
        else nl = [t[1], -t[0]];  // no dip direction: the right-hand side
        const left = nl[0] * -t[1] + nl[1] * t[0] > 0;  // is nl the left-hand normal of the trace
        let d = acc;
        while (d < len) {
          const p = [a[0] + t[0] * d, a[1] + t[1] * d], h = H * m, P = (u, v) => back([p[0] + t[0] * u * h + nl[0] * v * h, p[1] + t[1] * u * h + nl[1] * v * h]);
          if (rev && az === null) { /* the dip direction is not known, so no symbol that implies one */ }
          else if (rev) { const z = sub ? 1.3 : 1; tri.push({ poly: [P(-z, 0), P(z, 0), P(0, 1.6 * z)], f }); }
          else if (nor && az === null) { /* same */ }
          else if (nor) paths.push({ path: [P(0, 0), P(0, 1.8)], f });
          else if (dex || sin) {
            // right lateral: the block on the left of the trace moves along it, the block on the right moves against it
            for (const side of [1, -1]) {
              const onNl = side === 1, isLeft = onNl ? left : !left, dir = (dex ? (isLeft ? 1 : -1) : (isLeft ? -1 : 1)) * (onNl ? 1 : 1), off = 1.1 * side;
              paths.push({ path: [P(-1.5 * dir, off), P(1.5 * dir, off), P(0.7 * dir, off + 0.5 * side)], f });
            }
          }
          if (dip !== null && az !== null && k % 3 === 1 && d + SP * m * 0.5 < len) {
            // dip tick halfway between two type symbols: a short bar on the dip side, or a bar crossing the trace for a vertical fault
            const vertical = dip >= 88, q = [a[0] + t[0] * (d + SP * m * 0.5), a[1] + t[1] * (d + SP * m * 0.5)];
            const Q = (u, v) => back([q[0] + nl[0] * v * h, q[1] + nl[1] * v * h]);
            paths.push({ path: vertical ? [Q(0, -1.8), Q(0, 1.8)] : [Q(0, 0), Q(0, 2.4)], f });
          }
          d += SP * m; k++;
        }
        acc = d - len;
      }
    }
  }
  return { tri, paths };
}
// Drawing order: points at the bottom, then surfaces, then lines on top, so faults are never hidden by earthquakes.
const DRAW_RANK = { point: 0, surface: 1, line: 2 };
function vectorLayers() {
  const out = [];
  for (const L of [...P.layers].sort((a, b) => (DRAW_RANK[a.kind] ?? 1) - (DRAW_RANK[b.kind] ?? 1))) {
    if (!L.on) continue;
    const alpha = Math.round(255 * L.op), key = [L.attr && L.attr.name, L.color, L.op, state.sel, state.selLayer];
    const id = (s) => `vl:${L.idx}:${s}`, drawn = layerKey();
    const col = (f) => layerColor(L, f);
    const dash = L.dash && L.dash.length === 2;
    const pathProps = { widthUnits: "pixels", capRounded: !dash, jointRounded: true, getPath: (d) => d.path, pickable: true };
    if (L.kind === "line") {
      out.push(new deck.PathLayer({ ...pathProps, id: id("line"), data: linePaths(L), widthUnits: L.widthUnit, widthMinPixels: 1,
        getWidth: (d) => (isSel(L, d.f) ? L.width * 2 : L.width), getColor: (d) => (isSel(L, d.f) ? ORANGE : [...col(d.f), alpha]),
        ...(dash ? { getDashArray: L.dash, dashJustified: false, extensions: [new deck.PathStyleExtension({ dash: true })] } : {}),
        updateTriggers: { getColor: key, getWidth: [state.sel, state.selLayer], getPath: [drawn] } }));
      if (L.symbols && !state.is3D) {
        const zk = Math.floor(map.getZoom()), key2 = L.idx + ":" + zk, S = (L.symCache = L.symCache && L.symCache.key === key2 ? L.symCache : { key: key2, ...(zk < 7 ? { tri: [], paths: [] } : faultSymbols(L, zk)) });
        out.push(new deck.SolidPolygonLayer({ id: id("tri"), data: S.tri, getPolygon: (d) => d.poly, getFillColor: (d) => [...col(d.f), 255], pickable: false }),
          new deck.PathLayer({ id: id("sym"), data: S.paths, getPath: (d) => d.path, getColor: (d) => [...col(d.f), 255], getWidth: 2, widthUnits: "pixels", pickable: false }));
      }
    } else if (L.kind === "surface") {
      const sp = surfaceParts(L), edgeW = state.is3D ? L.edgeWidth : Math.max(2, L.edgeWidth);
      if (state.is3D) out.push(new deck.SolidPolygonLayer({ id: id("surf"), data: sp.polys, getPolygon: (d) => d.poly, _full3d: true, filled: true, extruded: false, pickable: true,
        getFillColor: (d) => (isSel(L, d.f) ? [...SELFILL, Math.max(alpha, 140)] : [...(d.shade || col(d.f)), alpha * (d.fade ?? 1)]), updateTriggers: { getFillColor: [...key, L.depthShade], getPolygon: [drawn, L.depthShade] } }));
      if (state.is3D) out.push(new deck.PathLayer({ id: id("arrows"), data: surfaceArrows(L), getPath: (d) => d.path, widthUnits: "pixels", getWidth: 3, getColor: [25, 25, 25, 255], capRounded: true, jointRounded: true, pickable: false, updateTriggers: { getPath: [drawn] } }));
      // in 2D the trace layer of the same group already shows the fault, so the projected plane outline would add a second line
      const traced = !state.is3D && P.layers.some((T) => T.on && T.kind === "line" && T.group === L.group);
      if (edgeW > 0 && !traced) out.push(new deck.PathLayer({ ...pathProps, id: id("edge"), data: sp.edges, getWidth: edgeW, pickable: !state.is3D,
        getColor: (d) => (isSel(L, d.f) ? ORANGE : L.edgeColor && state.is3D ? [...hex(L.edgeColor), 255] : [...(state.is3D ? mix(L.depthShade ? [90, 90, 90] : col(d.f), [0, 0, 0], 0.35) : col(d.f)), 255]),
        updateTriggers: { getColor: [...key, state.is3D, L.depthShade], getPath: [drawn] } }));
    } else if (state.is3D) {
      if (!SPHERE) SPHERE = new luma.SphereGeometry({ radius: 1, nlat: 14, nlong: 14 });
      const pts = pointItems(L);
      out.push(new deck.SimpleMeshLayer({ id: id("pt"), data: pts, mesh: SPHERE, pickable: true, getPosition: (d) => d.p,
        getScale: (d) => { const k = d.r * curMpp() * (isSel(L, d.f) ? 1.5 : 1); return [k, k, k]; },
        getColor: (d) => (isSel(L, d.f) ? ORANGE : [...col(d.f), alpha]), material: { ambient: 0.45, diffuse: 0.7, shininess: 40, specularColor: [90, 90, 90] },
        updateTriggers: { getColor: key, getScale: [state.sel, state.selLayer, drawn, Math.round(map.getZoom() * 20)], getPosition: [drawn] } }));
      if (L.dropLines) out.push(new deck.PathLayer({ id: id("drop"), data: pts.filter((d) => d.drop), getPath: (d) => d.drop, widthUnits: "pixels", getWidth: 1, getColor: [110, 110, 110, 110], pickable: false,
        updateTriggers: { getPath: [drawn] } }));
    } else {
      out.push(new deck.ScatterplotLayer({ id: id("pt2d"), data: pointItems(L), pickable: true, radiusUnits: "pixels", getPosition: (d) => d.p, getRadius: (d) => d.r,
        stroked: true, lineWidthUnits: "pixels", getLineWidth: (d) => (isSel(L, d.f) ? 2 : 0.6), getLineColor: (d) => (isSel(L, d.f) ? ORANGE : [30, 30, 30, 160]),
        getFillColor: (d) => [...col(d.f), alpha], updateTriggers: { getFillColor: key, getLineColor: [state.sel, state.selLayer], getLineWidth: [state.sel, state.selLayer], getPosition: [drawn], getRadius: [drawn] } }));
    }
  }
  if (state.sec && state.sec.length === 2) out.push(new deck.PathLayer({ id: "sec-line", data: secLines(), getPath: (d) => d.path, getColor: (d) => d.c, getWidth: (d) => d.w, widthUnits: "pixels", pickable: false, capRounded: true, updateTriggers: { getPath: [layerKey(), state.sec.join(), state.secWidth] } }));
  return out;
}
function pick(info) {
  if (state.secMode) return;
  if (!info || !info.object) { closePopup(); return; }
  const m = /^vl:(\d+):/.exec(info.layer.id);
  if (!m) showPopup(info.object, null); else { const L = P.layers[+m[1]]; showPopup(info.object.f, L); sectionAlongFault(info.object.f, L); }
}
// Clicking a fault also draws the cross-section across its plane. The profile follows the (curved) trace: every earthquake along
// the fault is placed by its distance from the trace on the side the fault dips to, against depth.
function sectionAlongFault(f, L) {
  if (!(L.symbols || L.fadeCol) || state.secMode || !f.geometry) return;
  const id = f.properties.id, props = {};
  let path = null;
  for (const M of P.layers) {
    const g = M.feats.find((x) => x.properties.id === id); if (!g) continue;
    Object.assign(props, g.properties);
    if (M.kind === "line" && g.geometry) path = g.geometry.type === "LineString" ? g.geometry.coordinates : g.geometry.type === "MultiLineString" ? g.geometry.coordinates.flat() : path;
  }
  if (!path) {
    const gm = f.geometry, ring = gm.type === "Polygon" ? gm.coordinates[0] : gm.type === "MultiPolygon" ? gm.coordinates[0][0] : null;
    if (ring) { const top = Math.min(...ring.map((p) => p[2] || 0)); path = ring.filter((p) => (p[2] || 0) <= top + 0.5); }
  }
  if (!path || path.length < 2) return;
  const n = (k) => num(props[k]);
  state.secFault = { path: path.map((p) => [p[0], p[1]]), id, name: props.name || id, top: n("top_depth_km") ?? 0, bot: n("bottom_depth_km") ?? 15, dip: n("dip") ?? 90, dipKnown: n("dip") !== null && n("dip") !== undefined, dirKnown: ![false, "false"].includes(props.dip_dir_known),
    assumed: [true, "true"].includes(props[L.fadeCol || "depth_assumed"]) || [true, "true"].includes(props.depth_assumed), L, f };
  state.sec = [state.secFault.path[0], state.secFault.path[state.secFault.path.length - 1]];
  state.secMode = false; $("popup").classList.add("wide"); drawFaultSection($("popup-sec")); state.gver++; render();
}
// Earthquakes placed across a fault: signed distance (km) from the trace, positive on the right (the dip side), and depth.
function faultProfile() {
  const F = state.secFault, c = F.path, lat0 = c[0][1] * Math.PI / 180, k = 111.195, X = (p) => [(p[0] - c[0][0]) * k * Math.cos(lat0), (p[1] - c[0][1]) * k];
  const xy = c.map(X), dots = [];
  let len = 0; const cum = [0]; for (let i = 0; i + 1 < xy.length; i++) { len += Math.hypot(xy[i + 1][0] - xy[i][0], xy[i + 1][1] - xy[i][1]); cum.push(len); }
  const reach = 30;
  for (const L of P.layers) {
    if (!L.on || L.kind !== "point") continue;
    const km = L.depthFactor / 1000, col = (f) => layerColor(L, f);
    for (const f of L.feats) {
      const gm = f.geometry; if (!gm) continue;
      const d0 = L.depthCol ? num(f.properties[L.depthCol]) : null;
      for (const q of gm.type === "Point" ? [gm.coordinates] : gm.coordinates) {
        const pt = X(q); let best = Infinity, side = 0, tt = 0, at = 0, along = 0;
        for (let i = 0; i + 1 < xy.length; i++) {
          const a = xy[i], b = xy[i + 1], sx = b[0] - a[0], sy = b[1] - a[1], l2 = sx * sx + sy * sy || 1e-12, rx = pt[0] - a[0], ry = pt[1] - a[1], t = (rx * sx + ry * sy) / l2, tc = Math.min(1, Math.max(0, t));
          const d = Math.hypot(rx - tc * sx, ry - tc * sy);
          if (d < best) { best = d; side = -(sx * ry - sy * rx) / Math.sqrt(l2); tt = t; at = i; along = cum[i] + tc * Math.sqrt(l2); }
        }
        const beyond = (at === 0 && tt < 0) || (at === xy.length - 2 && tt > 1);
        if (beyond && best > 5) continue;
        if (best > reach) continue;
        const dd = d0 !== null ? d0 : q.length > 2 ? q[2] : 0;
        if (dd * km > 100) continue;
        dots.push({ a: along, side, d: dd * km, r: Math.min(7, Math.max(2.5, sizeOf(L, f.properties[L.sizeBy]) * 0.6)), c: col(f), L, f });
      }
    }
  }
  return { len, dots, reach };
}
function tooltip(info) {
  const m = info.object && /^vl:(\d+):/.exec(info.layer.id);
  if (!m) return null;
  const L = P.layers[+m[1]], f = info.object.f, cols = (L.popup || L.attributes.map((a) => a.name)).filter((c) => c in f.properties).slice(0, 3);
  return { html: `<b>${dn(L)}</b><br>` + cols.map((c) => `${pretty(c)}: ${fmt(f.properties[c], L.attrs[c])}`).join("<br>"), style: { fontSize: "12px", color: "#222", background: "rgba(255,255,255,.95)", borderRadius: "5px" } };
}
const hasDepth = (L) => {
  if (L.kind === "surface" || L.depthCol) return true;
  const f = L.feats.find((x) => x.geometry); if (!f) return false;
  const c = f.geometry.coordinates, p = f.geometry.type === "Point" ? c : f.geometry.type === "LineString" ? c[0] : f.geometry.type === "MultiPoint" ? c[0] : null;
  return !!p && p.length > 2;
};
function render() {
  $("depth-row").classList.toggle("hidden", !(state.is3D && P.layers.some((L) => L.on && hasDepth(L))));
  applyViewDepth();
  $("bld-row").classList.toggle("hidden", !(state.is3D && P.hasHeight && state.showBuildings));
  syncOverlay();
  const aset = state.showBuildings ? arrowSets() : [], dark = document.body.classList.contains("dark");
  overlay.setProps({ onClick: pick, getTooltip: tooltip, layers: [...vectorLayers(), ...(state.showBuildings ? [new deck.GeoJsonLayer({
    id: "buildings", data: data(), pickable: true, extruded: state.is3D && P.hasHeight, filled: true, stroked: true,
    getElevation: elevation, getFillColor: (f) => [...colorOf(f), Math.round(255 * state.bOpacity)],
    getLineColor: (f) => (state.selLayer === null && f.properties.id === state.sel ? ORANGE : [235, 235, 235, 80]),
    getLineWidth: (f) => (state.selLayer === null && f.properties.id === state.sel ? 2 : 0.5), lineWidthUnits: "pixels",
    material: { ambient: 0.55, diffuse: 0.6, shininess: 20, specularColor: [60, 64, 70] },
    updateTriggers: { getFillColor: [state.attr.name, state.ds, state.bOpacity, String(state.fixed)], getLineColor: [state.sel, state.selLayer], getLineWidth: [state.sel, state.selLayer], getElevation: [state.ds, state.bEx, !!ground[state.ds]] },
  })] : []), ...aset.flatMap((x) => {
    // arrows are never coloured: grey level (mirrored in dark mode), pattern and width tell the sets apart
    const g = Math.round(255 * (dark ? 1 - x.sp.gray : x.sp.gray)), dashed = x.sp.dash && x.sp.dash.length === 2;
    const base = { widthUnits: "pixels", getWidth: x.sp.width, getColor: [g, g, g, 245], capRounded: !dashed, jointRounded: true, pickable: false, getPath: (d) => d };
    return [
      new deck.PathLayer({ ...base, id: "ash-" + x.key, data: x.shaft, ...(dashed ? { getDashArray: x.sp.dash, dashJustified: false, extensions: [new deck.PathStyleExtension({ dash: true })] } : {}) }),
      new deck.PathLayer({ ...base, capRounded: true, id: "acp-" + x.key, data: x.caps }),
    ];
  })] });
}

// ---- legend & chart ----
const swatchOf = (L, c) => {
  if (!L || L.kind === "surface") return `<i style="background:${c};${L ? "opacity:.6" : ""}"></i>`;
  if (L.kind === "point") return `<i style="background:${c};border-radius:50%"></i>`;
  const d = L.dash ? L.dash.map((v) => +(v * Math.min(L.width, 5)).toFixed(1)).join(",") : "";
  return `<svg width="22" height="14" style="flex:none"><line x1="1" y1="7" x2="21" y2="7" stroke="${c}" stroke-width="${Math.min(Math.max(L.widthUnit === "meters" ? 2 : L.width, 1.5), 5)}" ${d ? `stroke-dasharray="${d}"` : ""}/></svg>`;
};
// Colour legend and plot of one attribute over a set of features. L is the vector layer (None: buildings).
// A fault line with its type symbol, for the legend.
function faultGlyph(cls, c) {
  const k = String(cls).toLowerCase(), st = `stroke="${c}" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"`;
  let sym = "";
  if (k.includes("subduction")) sym = `<path d="M9 9 L14 2 L19 9 Z" fill="${c}" stroke="none"/>`;
  else if (k.includes("reverse")) sym = `<path d="M10 9 L14 3 L18 9 Z" fill="${c}" stroke="none"/>`;
  else if (k.includes("normal")) sym = `<path d="M14 9 L14 15" ${st}/>`;
  else if (k.includes("strike") || k.includes("lateral") || k.includes("dextral") || k.includes("sinistral"))
    sym = `<path d="M7 5 L21 5 M18 3 L21 5 L18 7 M21 13 L7 13 M10 11 L7 13 L10 15" ${st} stroke-width="1.6"/>`;
  return `<svg class="glyph" width="28" height="18" viewBox="0 0 28 18"><path d="M1 9 L27 9" ${st}/>${sym}</svg>`;
}
function attrLegend(a, r, fs, L) {
  const counts = {};
  if (a.kind === "categorical") {
    for (const f of fs) { const k = catKey(a, f.properties[a.name]) ?? "unlabeled"; counts[k] = (counts[k] || 0) + 1; }
    const keys = a.order.filter((k) => counts[k]); if (counts.unlabeled) keys.push("unlabeled");
    const lab = (k) => (k === "unlabeled" ? "Unlabeled" : a.labels[k] ?? pretty(k)), col = (k) => (k === "unlabeled" ? UNL : a.colors[k]);
    return { html: keys.map((k) => `<div class="sw">${L && L.symbols ? faultGlyph(k, col(k)) : swatchOf(L, col(k))}${lab(k)}<span class="n">${counts[k]}</span></div>`).join(""),
      chart: (el) => chartBars(keys.map((k) => [lab(k), counts[k], col(k)]), false, el) };
  }
  if (a.kind === "continuous") {
    return { html: `<div class="bar" style="background:linear-gradient(90deg,${a.palette.join(",")})"></div><div class="scale"><span>${fmt(r.lo, a)}</span><span>${fmt(r.hi, a)}</span></div>`,
      chart: (el) => {
        const bins = 16, lo = r.vals.length ? r.vals[0] : 0, hi = r.hi, w = (hi - lo) / bins || 1, cnt = new Array(bins).fill(0);
        for (const v of r.vals) cnt[Math.max(0, Math.min(bins - 1, Math.floor((v - lo) / w)))]++;
        const fake = (v) => palette(a.palette, r.hi > r.lo ? (v - r.lo) / (r.hi - r.lo) : 0.5);
        chartBars(cnt.map((c, i) => [fmt(lo + (i + 0.5) * w, a), c, rgb(fake(lo + (i + 0.5) * w))]), true, el);
      } };
  }
  return { html: `<div class="bar" style="background:linear-gradient(90deg,${a.worseIsHigh ? "#0072B2,#F0E442,#D55E00,#5c1a10" : "#5c1a10,#D55E00,#F0E442,#0072B2"})"></div><div class="scale"><span>${a.worseIsHigh ? "good" : "bad"}</span><span>limit ${a.limit}${a.unit}</span><span>${a.worseIsHigh ? "bad" : "good"}</span></div>`,
    chart: (el) => normChart(a, r, el) };
}
const sizeNote = (L) => (L.kind === "point" && L.sizeBy ? `${L.sizeLabel}: ${{ linear: "size grows with the value", sqrt: "area grows with the value", magnitude: "size grows 1.4 times per unit" }[L.sizeScale]}.` : "");
function sizeLegend(L) {
  if (L.kind !== "point" || !L.sizeBy) return "";
  const [lo, hi] = sizeRange(L), vs = [lo, (lo + hi) / 2, hi], a = L.attrs[L.sizeBy];
  const fm = (v) => (a ? fmt(v, a) : +v.toFixed(1));
  return `<div class="crit">${L.sizeLabel}</div><div class="szl">` +
    vs.map((v) => { const d = Math.round(2 * sizeOf(L, v)); return `<span><i style="width:${d}px;height:${d}px"></i>${fm(v)}</span>`; }).join("") + "</div>";
}
const dn = (L) => L.group || L.name;  // the name shown for a layer
function layerLegends() {
  const el = $("llegends"), secs = [];
  el.innerHTML = "";
  const seen = {};  // layers that show the same classes in the same colours share one legend
  for (const L of P.layers) {
    if (!L.on || L.legend === false) continue;
    if (L.attr && L.attr.kind === "categorical") {
      const sig = L.attr.name + "|" + Object.entries(L.attr.colors).map((e) => e.join("=")).join(",") + "|" + (L.group || L.feats.length);
      if (seen[sig]) { const h = seen[sig].querySelector(".llt"); if (seen[sig]._dn !== dn(L)) h.firstChild.textContent += " and " + dn(L).toLowerCase(); secs.push({ title: `${dn(L)}: ${L.attr.label}`, chart: attrLegend(L.attr, L.ranges[L.attr.name], L.feats, L).chart }); continue; }
    }
    let html = `<h2 class="llt">${dn(L)}${infoBtn([L.info, sizeNote(L), L.attr && L.attr.criteria].filter(Boolean).join("\n\n"))}</h2>`;
    if (L.attr) {
      const lg = attrLegend(L.attr, L.ranges[L.attr.name], L.feats, L);
      html += (L.attr.kind === "categorical" ? "" : `<div class="crit">${L.attr.label}</div>`) + lg.html;
      secs.push({ title: `${dn(L)}: ${L.attr.label}`, chart: lg.chart });
    } else if (L.kind === "surface" && L.depthShade) {
      html += `<div class="crit">Depth</div><div class="bar" style="background:linear-gradient(90deg,${DEPTH_PAL.join(",")})"></div><div class="scale"><span>0 km</span><span>${+((maxDepth(L) * L.depthFactor) / 1000).toFixed(1)} km</span></div>`;
    } else html += `<div class="sw">${swatchOf(L, L.color)}${L.kind === "point" ? "Points" : L.kind === "line" ? "Lines" : "Surfaces"}<span class="n">${L.feats.length}</span></div>`;
    el.insertAdjacentHTML("beforeend", `<div class="vll">${html}${sizeLegend(L)}</div>`);
    if (L.attr && L.attr.kind === "categorical") seen[L.attr.name + "|" + Object.entries(L.attr.colors).map((e) => e.join("=")).join(",") + "|" + (L.group || L.feats.length)] = (el.lastElementChild._dn = dn(L), el.lastElementChild);
  }
  if (state.sec) drawSection();
  return secs;
}
function legend() {
  const el = $("legend"); el.innerHTML = "";
  let secs = [];
  if (state.showBuildings) {
    const a = state.attr;
    if (state.fixed) { arrowLegend(); }
    else {
      const lg = attrLegend(a, state.ranges[a.name], feats(), null);
      el.innerHTML = `<h2 class="lt">${a.label}${infoBtn(a.criteria)}</h2>` + lg.html;
      arrowLegend();
      secs.push({ title: a.label, chart: lg.chart });
    }
  }
  secs = secs.concat(layerLegends());
  plots();
  dockUpdate();
}
// The plots panel: histograms and bar charts of the attributes of the topic, one chosen in the list.
// The charts hold no map data, only the distribution of the attributes.
let plotKey = "";
function plotItems() {
  const items = [];
  if (state.showBuildings) {
    const names = [...$("attribute").options].map((o) => o.value);
    for (const a of P.attributes.filter((x) => names.includes(x.name))) {
      items.push({ key: "b:" + a.name, title: a.label, chart: attrLegend(a, state.ranges[a.name], feats(), null).chart });
    }
  }
  const R = P.rasters[state.raster];
  if (R && R.hist) {
    const h = R.hist;
    items.push({ key: "r:" + R.name, title: R.name, chart: (el) => {
      if (h.type === "classes") return chartBars(h.items.map((c) => [c.label, c.n, c.color]), false, el);
      const col = (v) => rgb(palette(h.stops, h.hi > h.lo ? Math.min(1, Math.max(0, (v - h.lo) / (h.hi - h.lo))) : 0.5)), fx = (v) => +v.toPrecision(3);
      chartBars(h.counts.map((c, i) => { const m = (h.edges[i] + h.edges[i + 1]) / 2; return [String(fx(m)), c, col(m)]; }), true, el);
      if (h.unit) el.insertAdjacentHTML("beforeend", `<div class="crit">${h.unit}</div>`);
    } });
  }
  for (const L of P.layers) {
    if (!L.on || L.plots === false) continue;
    for (const a of L.attributes) {
      items.push({ key: `l:${L.name}:${a.name}`, title: `${dn(L)}: ${a.label}`, chart: attrLegend(a, L.ranges[a.name], L.feats, L).chart });
      if (L.sizeScale === "magnitude" && a.kind === "continuous") items.push({ key: `l:${L.name}:${a.name}:moment`, title: `${dn(L)}: ${a.label}, released energy`, chart: (el) => momentChart(a, L, el) });
    }
  }
  return items;
}
// Seismic moment released per bin of an attribute, as a share of the total. One large event weighs more than
// many small ones (moment grows 32 times per magnitude unit).
function momentChart(a, L, el) {
  const rows = L.feats.map((f) => [num(f.properties[a.name]), num(f.properties[L.sizeBy])]).filter((r) => r[0] !== null && r[1] !== null);
  if (!rows.length) { el.innerHTML = ""; return; }
  const vals = rows.map((r) => r[0]), lo = Math.min(...vals), hi = Math.max(...vals), bins = a.integer && hi - lo < 40 ? hi - lo + 1 : 16, w = (hi - lo) / bins || 1, w2 = a.integer && bins === hi - lo + 1 ? 1 : w;
  const sum = new Array(bins).fill(0); let tot = 0;
  for (const [v, m] of rows) { const e = 10 ** (1.5 * m); tot += e; sum[Math.max(0, Math.min(bins - 1, Math.floor((v - lo) / w2)))] += e; }
  const pal = (v) => rgb(palette(a.palette, hi > lo ? (v - lo) / (hi - lo) : 0.5));
  chartBars(sum.map((x, i) => [fmt(lo + (i + (w2 === 1 ? 0 : 0.5)) * w2, a), Number(((100 * x) / tot).toFixed(1)), pal(lo + (i + 0.5) * w2)]), true, el);
  el.insertAdjacentHTML("beforeend", `<div class="crit">Share of the seismic moment released, in %</div>`);
}
function plots() {
  const items = plotItems(), sel = $("plotSel"), el = $("chart");
  const current = state.showBuildings && !state.fixed ? state.attr && "b:" + state.attr.name : null;
  const layerCur = (P.layers.find((L) => L.on && L.attr) || {}).attr;
  const firstLayer = layerCur && `l:${P.layers.find((L) => L.on && L.attr).name}:${layerCur.name}`;
  if (plotKey !== "__all" && !items.some((i) => i.key === plotKey)) plotKey = (items.find((i) => i.key === current) || items.find((i) => i.key === firstLayer) || items[0] || {}).key || "";
  sel.innerHTML = "";
  items.forEach((i) => sel.add(new Option(i.title, i.key)));
  if (items.length > 1) sel.add(new Option("All plots", "__all"));
  sel.value = plotKey;
  sel.classList.toggle("hidden", !items.length);
  const draw = () => {
    el.innerHTML = "";
    if (!items.length) return;
    const shown = plotKey === "__all" ? items : items.filter((i) => i.key === plotKey);
    for (const it of shown) {
      const d = document.createElement("div"); d.className = "plot";
      if (shown.length > 1) d.innerHTML = `<h3>${it.title}</h3>`;
      const body = document.createElement("div"); d.appendChild(body); el.appendChild(d);
      it.chart(body);
    }
  };
  sel.onchange = () => { plotKey = sel.value; draw(); };
  draw();
}
// Norm compliance chart (as in the Berlin conference map): the line is the % of buildings that are equal or
// better than each value; the marker is the code limit, so its height is the share that complies.
function normChart(a, r, el) {
  const sgn = a.worseIsHigh ? 1 : -1, b = r.vals.map((v) => sgn * v).sort((x, y) => x - y), n = b.length;
  if (!n) { el.innerHTML = ""; return; }
  const limitB = r.L, q = (p) => b[Math.min(n - 1, Math.floor(p * (n - 1)))];
  const lo = b[0], hi = Math.max(b[n - 1] > limitB ? Math.max(limitB, q(0.98)) : limitB, lo + 1e-9);
  const le = (x) => { let l = 0, h = n; while (l < h) { const m = (l + h) >> 1; if (b[m] <= x) l = m + 1; else h = m; } return l; };
  const W = 280, H = 150, Lm = 36, Rm = 8, Tm = 18, Bm = 24, pw = W - Lm - Rm, ph = H - Tm - Bm, X = (t) => Lm + t * pw, Y = (p) => Tm + (1 - p) * ph;
  const pts = []; for (let i = 0; i <= 48; i++) { const t = i / 48; pts.push([X(t), Y(le(lo + (hi - lo) * t) / n)]); }
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const area = `${line} L${X(1)},${Y(0)} L${X(0)},${Y(0)} Z`;
  const ok = le(limitB), pct = (100 * ok) / n, tl = Math.min(1, Math.max(0, (limitB - lo) / (hi - lo)));
  const tx = "fill:var(--fg);font:10px system-ui,sans-serif", gr = "stroke:var(--line);stroke-width:1";
  let grid = "", xt = "";
  for (const p of [0, 0.25, 0.5, 0.75, 1]) grid += `<line x1="${Lm}" x2="${W - Rm}" y1="${Y(p)}" y2="${Y(p)}" style="${gr}"/><text x="${Lm - 4}" y="${Y(p) + 3}" text-anchor="end" style="${tx}">${Math.round(p * 100)}%</text>`;
  for (let i = 0; i < 5; i++) { const t = i / 4; xt += `<text x="${X(t)}" y="${H - 8}" text-anchor="${i === 0 ? "start" : i === 4 ? "end" : "middle"}" style="${tx}">${+(sgn * (lo + (hi - lo) * t)).toFixed(2)}</text>`; }
  // area under the line coloured like the buildings: green at the good end, yellow half way to the limit,
  // red at the limit and dark red beyond it
  const off = (v) => Math.max(0, Math.min(100, (100 * (v - lo)) / (hi - lo))), midB = lo + (limitB - lo) / 2;
  const grad = `<linearGradient id="normGrad" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="#0072B2"/><stop offset="${off(midB)}%" stop-color="#F0E442"/>` +
    `<stop offset="${off(limitB)}%" stop-color="#D55E00"/><stop offset="100%" stop-color="#5c1a10"/></linearGradient>`;
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}"><defs>${grad}</defs>${grid}${xt}<path d="${area}" fill="url(#normGrad)" opacity=".6"/><path d="${line}" fill="none" stroke="var(--fg)" stroke-width="1.8"/>` +
    `<line x1="${X(tl)}" x2="${X(tl)}" y1="${Tm - 4}" y2="${Y(0)}" stroke="var(--fg)" stroke-width="1.4" stroke-dasharray="4,3"/>` +
    `<circle cx="${X(tl)}" cy="${Y(ok / n)}" r="3.5" fill="var(--fg)"/><text x="${X(tl)}" y="${Tm - 6}" text-anchor="${tl > 0.6 ? "end" : "start"}" style="${tx};font-weight:600">${pct.toFixed(0)}% comply (limit ${a.limit}${a.unit || ""})</text></svg>`;
}
function arrowLegend() {
  if (!state.arrows.length) return;
  const el = $("legend"), dark = document.body.classList.contains("dark");
  const swatch = (a) => {
    const g = Math.round(255 * (dark ? 1 - a.gray : a.gray)), c = `rgb(${g},${g},${g})`, dashed = a.dash && a.dash.length === 2;
    const d = dashed ? a.dash.map((v) => +(v * a.width).toFixed(1)).join(",") : "", w = a.width;
    const shaft = `<line x1="2" y1="7" x2="${a.style === "dimension" ? 36 : 30}" y2="7" stroke="${c}" stroke-width="${w}" ${d ? `stroke-dasharray="${d}"` : ""}/>`;
    // dimension line: perpendicular tick at both ends, no head; arrow: solid head at the tip
    const ends = a.style === "dimension"
      ? `<line x1="2" y1="2" x2="2" y2="12" stroke="${c}" stroke-width="1.4"/><line x1="36" y1="2" x2="36" y2="12" stroke="${c}" stroke-width="1.4"/>`
      : `<path d="M28,2 L37,7 L28,12 Z" fill="${c}"/>`;
    return `<svg width="40" height="14" style="flex:none">${shaft}${ends}</svg>`;
  };
  const note = state.arrows.map((a) => a.note).find((n) => n);
  el.insertAdjacentHTML("beforeend", "<div class='crit' style='margin-top:8px'>Arrows" + infoBtn(note) + "</div>" + state.arrows.map((a, i) =>
    `<label class="sw arrow-sw" style="cursor:pointer;color:var(--fg)"><input type="checkbox" data-i="${i}" ${state.arrowOff.has(i) ? "" : "checked"}>${swatch(a)}${a.label}</label>`).join(""));
  el.querySelectorAll(".arrow-sw input").forEach((cb) => (cb.onchange = () => {
    cb.checked ? state.arrowOff.delete(+cb.dataset.i) : state.arrowOff.add(+cb.dataset.i); render();
  }));
}
// "Nice" tick values from 0 to max (about n ticks).
function niceTicks(max, n) {
  const raw = max / Math.max(1, n), p = Math.pow(10, Math.floor(Math.log10(raw || 1))), f = raw / p;
  const step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p, out = [];
  for (let v = 0; v <= max + 1e-9; v += step) out.push(+v.toFixed(10));
  return out;
}
const fmtCount = (v) => (v >= 10000 ? Math.round(v / 1000) + "k" : v >= 1000 ? +(v / 1000).toFixed(1) + "k" : String(v));
function chartBars(items, hist, el) {
  const W = 280, RH = 20, t = "fill:var(--fg);font:10px system-ui,sans-serif", g = "stroke:var(--line);stroke-width:1";
  const mx = Math.max(1, ...items.map((i) => i[1]));
  let s;
  if (hist) {
    const L = 36, B = 22, H = 118, pw = W - L - 6, ph = H - B - 6, yt = niceTicks(mx, 4), ymax = yt[yt.length - 1] || mx, bw = pw / items.length;
    s = `<svg viewBox="0 0 ${W} ${H}">`;
    yt.forEach((v) => { const y = 6 + ph - (v / ymax) * ph; s += `<line x1="${L}" x2="${W - 6}" y1="${y}" y2="${y}" style="${g}"/><text x="${L - 4}" y="${y + 3}" text-anchor="end" style="${t}">${fmtCount(v)}</text>`; });
    items.forEach((it, i) => { const h = (it[1] / ymax) * ph; s += `<rect x="${L + i * bw + 1}" y="${6 + ph - h}" width="${bw - 2}" height="${h}" fill="${it[2]}"><title>${it[0]}: ${it[1]}</title></rect>`; });
    const nx = Math.min(String(items[0][0]).length > 6 ? 3 : 5, items.length);
    for (let k = 0; k < nx; k++) {
      const i = Math.round((k * (items.length - 1)) / Math.max(1, nx - 1)), x = L + (i + 0.5) * bw;
      s += `<line x1="${x}" x2="${x}" y1="${6 + ph}" y2="${6 + ph + 3}" style="${g}"/><text x="${x}" y="${H - 6}" text-anchor="${k === 0 ? "start" : k === nx - 1 ? "end" : "middle"}" style="${t}">${items[i][0]}</text>`;
    }
    s += `<line x1="${L}" x2="${W - 6}" y1="${6 + ph}" y2="${6 + ph}" style="stroke:var(--fg);stroke-width:1"/><line x1="${L}" x2="${L}" y1="6" y2="${6 + ph}" style="stroke:var(--fg);stroke-width:1"/>`;
  } else {
    const B = 20, H = RH * items.length + B + 6, xt = niceTicks(mx, 4), xmax = xt[xt.length - 1] || mx, pw = W - 12;
    s = `<svg viewBox="0 0 ${W} ${H}">`;
    xt.forEach((v) => { const x = 4 + (v / xmax) * pw; s += `<line x1="${x}" x2="${x}" y1="2" y2="${RH * items.length + 2}" style="${g}"/><text x="${x}" y="${H - 6}" text-anchor="middle" style="${t}">${fmtCount(v)}</text>`; });
    items.forEach((it, i) => {
      const w = Math.max(2, (it[1] / xmax) * pw), y = i * RH + 4;
      s += `<rect x="4" y="${y}" width="${w}" height="${RH - 6}" rx="2" fill="${it[2]}" opacity=".4"/><rect x="4" y="${y}" width="3" height="${RH - 6}" fill="${it[2]}"/>`
        + `<text x="10" y="${y + 11}" style="${t}">${it[0]}</text><text x="${W - 8}" y="${y + 11}" text-anchor="end" style="${t}">${it[1]}</text>`;
    });
    s += `<line x1="4" x2="${W - 8}" y1="${RH * items.length + 2}" y2="${RH * items.length + 2}" style="stroke:var(--fg);stroke-width:1"/>`;
  }
  el.innerHTML = s + "</svg>";
}

// ---- popup ----
const singular = (n) => (/ies$/i.test(n) ? n.replace(/ies$/i, "y") : /ses$/i.test(n) ? n : /s$/i.test(n) && !/ss$/i.test(n) ? n.slice(0, -1) : n);
function showPopup(f, L) {
  if (state.secFault) { state.secFault = null; state.sec = null; }
  $("popup-sec").innerHTML = ""; $("popup").classList.remove("wide");
  state.sel = f.properties.id; state.selLayer = L ? L.idx : null; render();
  const attrs = L ? L.attrs : Object.fromEntries(P.attributes.map((a) => [a.name, a]));
  const dist = state.distributions || {};
  const parse = (v) => { if (v && typeof v === "object") return v; try { const o = JSON.parse(v); return o && typeof o === "object" ? o : null; } catch (e) { return null; } };
  const bars = (c) => {
    const d = parse(f.properties[c]); if (!d) return null;
    const truth = (dist[c] || []).map((k) => f.properties[k]).find((v) => v !== null && v !== undefined && v !== "");
    const ent = Object.entries(d).filter(([, p]) => typeof p === "number").sort((a, b) => b[1] - a[1]);
    return ent.map(([k, p]) => `<div class="pb"><span>${esc(k)}${String(truth) === k ? " (true)" : ""}</span><i style="width:${Math.round(p * 100)}%;${String(truth) === k ? "background:#009e73" : ""}"></i><b>${(p * 100).toFixed(0)}%</b></div>`).join("")
      + (truth !== undefined ? `<div class="pb"><span>True label</span><b>${esc(String(truth))}</b></div>` : "");
  };
  const row = (c) => { const b = bars(c); return b ? `<tr><td>${pretty(c)}</td><td>${b}</td></tr>` : `<tr><td>${pretty(c)}</td><td>${fmt(f.properties[c], attrs[c])}</td></tr>`; };
  $("popup-title").textContent = L ? `Selected ${singular(dn(L)).toLowerCase() === dn(L).toLowerCase() ? dn(L) : singular(dn(L))}` : "Selected building";
  const topicCols = L ? L.popup || ["id", ...L.attributes.map((a) => a.name)] : state.popupCols || P.popupCols || ["id", "height", ...P.attributes.map((a) => a.name)];
  const main = [...new Set(["id", ...topicCols])].filter((c) => c in f.properties);
  const rest = Object.keys(f.properties).filter((c) => !main.includes(c) && !c.startsWith("_"));
  const few = rest.length <= 5 && !(L && L.popup);  // a layer with its own column list shows only those
  $("popup-body").innerHTML = `<table>${(few ? [...main, ...rest] : main).map(row).join("")}</table>` + (rest.length && !few
    ? `<details><summary>All columns (${rest.length} more)</summary><table>${rest.map(row).join("")}</table></details>` : "");
  $("popup").classList.remove("hidden");
}
function closePopup() { if (state.secFault) { state.secFault = null; state.sec = null; } $("popup-sec").innerHTML = ""; $("popup").classList.remove("wide"); state.sel = null; state.selLayer = null; $("popup").classList.add("hidden"); render(); }
$("popup-close").onclick = closePopup;

// ---- controls ----
$("title").textContent = P.title;
const dsSel = $("dataset");
Object.keys(P.datasets).forEach((k) => dsSel.add(new Option(k, k)));
if (Object.keys(P.datasets).length > 1) $("dataset-row").classList.remove("hidden");
dsSel.onchange = () => { state.ds = dsSel.value; computeRanges(); legend(); render(); fit(); };
const aSel = $("attribute");
function fillAttrs(names, fixed) {
  aSel.innerHTML = "";
  if (fixed) aSel.add(new Option("None (light gray)", "__none"));
  const list = P.attributes.filter((a) => !names || names.includes(a.name));
  for (const f of [...new Set(list.map((a) => a.family))]) {
    const group = list.filter((a) => a.family === f);
    const parent = group.length > 1 ? aSel.appendChild(Object.assign(document.createElement("optgroup"), { label: pretty(f) })) : aSel;
    group.forEach((a) => parent.appendChild(new Option(a.label, a.name)));
  }
}
fillAttrs(null);
if (state.attr) aSel.value = state.attr.name;
if (P.noBuildings) { $("attr-row").classList.add("hidden"); $("opBld-row").classList.add("hidden"); }
aSel.onchange = () => { if (aSel.value === "__none") setFixed(state.fixedHex); else setAttr(P.attributes.find((a) => a.name === aSel.value)); };
function setFixed(c) { state.fixedHex = c; state.fixed = hex(c); aSel.value = "__none"; legend(); rasterLegends(); render(); }
function setAttr(a) { state.fixed = null; state.attr = a; plotKey = "b:" + a.name; aSel.value = a.name; legend(); rasterLegends(); render(); }
// ---- vector layer list: visibility, opacity and colour attribute of each layer ----
function layerRow(L) {
  const members = L.group ? P.layers.filter((x) => x.group === L.group) : [L];
  const d = document.createElement("div"); d.className = "rl vlrow";
  const opts = L.attributes.map((a) => `<option value="${a.name}">${a.label}</option>`).join("");
  d.innerHTML = `<div class="rowh"><label class="chk"><input type="checkbox" ${L.on ? "checked" : ""}> ${L.group || L.name}</label>${infoBtn(L.info)}</div>` +
    `<input type="range" min="0" max="1" step="0.05" value="${L.op}" title="Opacity">` +
    (L.kind === "point" ? `<label class="ctl">Point size <input type="range" class="ptsize" min="0.2" max="2" step="0.05" value="${L.ptScale ?? 1}"></label>` : "") +
    (L.attributes.length || L.kind === "surface" ? `<select title="Colour by"><option value="__none">Single colour</option>${members.some((x) => x.kind === "surface") ? '<option value="__depth">Depth</option>' : ""}${opts}</select>` : "");
  const cb = d.querySelector("input[type=checkbox]"), sl = d.querySelector("input[type=range]:not(.ptsize)"), sel = d.querySelector("select");
  const ps = d.querySelector(".ptsize");
  if (ps) ps.oninput = () => { L.ptScale = +ps.value; state.gver++; legend(); render(); if (state.sec || state.secFault) drawSection(); };
  cb.onchange = () => { members.forEach((x) => { x.on = cb.checked; }); legend(); rasterLegends(); render(); };
  sl.oninput = () => { (members.some((x) => x.kind === "surface") ? members.filter((x) => x.kind === "surface") : members).forEach((x) => { x.op = +sl.value; }); render(); };
  if (sel) {
    sel.value = L.depthShade ? "__depth" : L.attr ? L.attr.name : "__none";
    sel.onchange = () => { members.forEach((M) => { M.depthShade = sel.value === "__depth" && M.kind === "surface"; M.attr = sel.value === "__none" || sel.value === "__depth" ? null : M.attrs[sel.value] || null; }); if (L.attr) plotKey = `l:${(L.plots === false && P.layers.find((x) => x.plots !== false && x.attrs && x.attrs[L.attr.name]) || L).name}:${L.attr.name}`; legend(); render(); };
  }
  d.dataset.idx = L.idx; members.forEach((x) => { x.row = d; x.cb = cb; });
  return d;
}
P.layers.forEach((L) => { if (!L.group || P.layers.find((x) => x.group === L.group) === L) $("vlayers").appendChild(layerRow(L)); });
if (P.layers.length) $("vl-box").classList.remove("hidden");
function setLayers(names) {
  for (const L of P.layers) { L.on = names.includes(L.name); L.cb.checked = L.on; L.row.style.display = L.on || !P.topics.length ? "" : "none"; }
  $("vl-box").open = P.layers.some((L) => L.on);
}
const bmSel = $("basemap");
$("bmGray").onchange = (e) => whenReady(() => Object.keys(P.basemaps).filter((k) => !P.basemaps[k].vector).forEach((k) => map.setPaintProperty("bm-" + k, "raster-saturation", e.target.checked ? -1 : 0)));
// Vector basemaps (OpenMapTiles styles) are fetched when first chosen and added below the overlays.
const VEC = {};
function ensureVector(id) {
  if (!VEC[id]) VEC[id] = (async () => {
    const st = await (await fetch(P.basemaps[id].tiles)).json();
    if (!map.isStyleLoaded()) await new Promise((ok) => map.once("load", ok));
    // the style files point at MapTiler tiles that need a key: use the free OpenFreeMap tiles of the same schema
    const bad = new Set();
    for (const [sid, src] of Object.entries(st.sources)) {
      if (sid === "openmaptiles") { src.url = "https://tiles.openfreemap.org/planet"; delete src.tiles; }
      else if (JSON.stringify(src).match(/\{key\}|maptiler/i)) { bad.add(sid); continue; }
      map.addSource(`bm-${id}-${sid}`, src);
    }
    st.layers = st.layers.filter((l) => !bad.has(l.source));
    // fonts the free glyph server has
    const font = (f) => (/Italic/.test(f) ? "Noto Sans Italic" : /Bold|Semi|Medium|Nunito/.test(f) ? "Noto Sans Bold" : "Noto Sans Regular");
    const fonts = (v) => (typeof v === "string" ? font(v) : Array.isArray(v) ? (v[0] === "literal" ? ["literal", fonts(v[1])] : (v.every((x) => typeof x === "string") ? [...new Set(v.map(fonts))] : v.map(fonts))) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fonts(x)])) : v);
    for (const l of st.layers) if (l.layout && l.layout["text-font"]) l.layout["text-font"] = (() => { const f = l.layout["text-font"]; return f.stops ? { ...f, stops: f.stops.map(([z, v]) => [z, fonts(v)]) } : fonts(f); })();
    const ids = [];
    for (const l of st.layers) {
      const layout = Object.fromEntries(Object.entries(l.layout || {}).filter(([k]) => !k.startsWith("icon-")));
      if (l.type === "symbol" && !layout["text-field"]) continue;  // sprites are not loaded, icon-only layers are dropped
      const nl = { ...l, id: `bm-${id}-${l.id}`, layout: { ...layout, visibility: "visible" } };  // added visible, the tiles of hidden layers are not parsed
      if (l.source) nl.source = `bm-${id}-${l.source}`;
      map.addLayer(nl, "hillshade"); ids.push(nl.id);
    }
    return ids;
  })();
  return VEC[id];
}
async function showBasemap(v) {
  const vec = P.basemaps[v].vector, ids = vec ? await ensureVector(v) : [];
  for (const k of Object.keys(P.basemaps)) {
    if (P.basemaps[k].vector) { if (VEC[k]) for (const lid of await VEC[k]) if (map.getLayer(lid)) map.setLayoutProperty(lid, "visibility", k === v ? "visible" : "none"); }
    else map.setLayoutProperty("bm-" + k, "visibility", "none");
  }
  if (!vec) map.setLayoutProperty("bm-" + v, "visibility", "visible");
}
Object.entries(P.basemaps).forEach(([k, b]) => bmSel.add(new Option(b.label, k)));
bmSel.value = P.basemap;
bmSel.onchange = () => { const v = bmSel.value; whenReady(() => showBasemap(v)); };
// A number of a colour bar with enough decimals to tell the two ends apart.
function legendNum(v, other) {
  const range = Math.abs(v - other), d = range > 0 ? Math.min(6, Math.max(0, 2 - Math.floor(Math.log10(range)))) : 1;
  return +v.toFixed(d);
}
function rasterLegendHTML(r) {
  if (r.legend && r.legend.type === "gradient") return `<div class="bar" style="background:linear-gradient(90deg,${r.legend.stops.join(",")})"></div><div class="scale"><span>${legendNum(r.legend.min, r.legend.max)}</span><span>${legendNum(r.legend.max, r.legend.min)}${r.legend.unit || ""}</span></div>`;
  if (r.legend && r.legend.type === "classes") return r.legend.items.map((c) => `<div class="sw"><i style="background:${c.color}"></i>${c.value}</div>`).join("");
  return "";
}
// A raster legend is redundant when it repeats the colours of the active building attribute
// (categorical: its colours are a subset of the attribute's; continuous: the same palette).
function redundantLegend(r, a) {
  if (!r.legend) return true;
  if (!a || !state.showBuildings) return false;
  if (r.legend.type === "classes") {
    if (a.kind !== "categorical") return false;
    const have = new Set(Object.values(a.colors).map((c) => c.toLowerCase()));
    return r.legend.items.every((c) => have.has(c.color.toLowerCase()));
  }
  if (a.kind === "categorical") return false;
  const pa = (a.palette || []).map((c) => c.toLowerCase()), ps = r.legend.stops.map((c) => c.toLowerCase());
  if (!pa.length || pa[0] !== ps[0] || pa[pa.length - 1] !== ps[ps.length - 1]) return false;  // same ends, the same ramp
  const rg = state.ranges[a.name];  // same colours but another range would mislead
  return !rg || (Math.round(rg.lo) === Math.round(r.legend.min) && Math.round(rg.hi) === Math.round(r.legend.max));
}
// Presentation mode: legends of the visible rasters whose colours differ from the building legend.
function dockUpdate() { $("legend-dock").classList.toggle("hidden", !["legend", "llegends", "rlegends"].some((id) => $(id).innerHTML.trim())); }
function rasterLegends() {
  const el = $("rlegends"); if (!el) return;
  const r = P.rasters[state.raster];
  el.innerHTML = r && !redundantLegend(r, state.attr) ? `<h2 class="lt" style="display:block;margin-top:10px">${r.name}${infoBtn(r.info)}</h2>${rasterLegendHTML(r)}` : "";
  dockUpdate();
}
// Only one raster is shown at a time (a list with None). The slider sets the opacity of the shown one.
state.raster = -1;
const rSel = document.createElement("select"), rOp = document.createElement("input");
rOp.type = "range"; rOp.min = 0; rOp.max = 1; rOp.step = 0.05; rOp.value = 1;
P.rasters.forEach((r) => { r.op = r.opacity; });
function showRaster(i) {
  state.raster = i; rSel.value = String(i);
  P.rasters.forEach((r, j) => whenReady(() => map.setLayoutProperty("r" + j, "visibility", j === i ? "visible" : "none")));
  rOp.classList.toggle("hidden", i < 0); if (i >= 0) rOp.value = P.rasters[i].op;
  if (i >= 0) $("layers-box").open = true;
  rasterLegends(); if (P.attributes.every((a) => a.kind === "categorical" || state.ranges[a.name]) && P.layers.every((L) => L.attributes.every((a) => a.kind === "categorical" || (L.ranges && L.ranges[a.name])))) plots();
}
rSel.onchange = () => showRaster(+rSel.value);
rOp.oninput = () => { const i = state.raster; if (i >= 0) { P.rasters[i].op = +rOp.value; map.setPaintProperty("r" + i, "raster-opacity", +rOp.value); } };
function fillRasters(avail) {
  rSel.innerHTML = "";
  rSel.add(new Option("None", "-1"));
  P.rasters.forEach((r, i) => { if (!avail || avail.includes(i)) rSel.add(new Option(r.name, String(i))); });
}
function fit() { map.fitBounds((P.datasetBounds && P.datasetBounds[state.ds]) || P.bounds, { padding: 60, pitch: state.is3D ? pitch3d() : 0, duration: 500 }); }
let terrainTries = 0, terrainRetry = false, mapLoaded = false;
map.on("load", () => { mapLoaded = true; });
function applyTerrain() {
  $("terrain-box").classList.toggle("hidden", !(P.terrain && state.is3D));
  $("terrain-row").classList.toggle("hidden", !(P.terrain && state.is3D && !state.under));
  if (!P.terrain) return;
  try {
    // the underground view uses a flat translucent map: a translucent terrain shows the walls at its tile borders
    const relief = state.is3D && !state.under;
    map.setLayoutProperty("hillshade", "visibility", relief && P.noBuildings ? "visible" : "none");
    const cur = map.getTerrain();
    if (relief) {
      if (cur && cur.exaggeration === state.exag) return;  // already on
      state.tries = 0; state.gok = false; map.setTerrain({ source: "dem", exaggeration: state.exag }); map.once("idle", sampleGround);
    } else if (cur) map.setTerrain(null);
    terrainTries = 0;
  } catch (e) {
    // the style is not ready yet (first call at load, or right after a style change): retry once it is
    if (terrainRetry || terrainTries++ >= 20) { if (terrainTries > 20) console.warn("terrain unavailable", e); return; }
    terrainRetry = true;
    const again = () => { terrainRetry = false; applyTerrain(); };
    // before the first "load" the terrain must wait for it: starting the DEM earlier stalls the tile requests
    if (mapLoaded) { map.once("styledata", again); setTimeout(() => { if (terrainRetry) again(); }, 400); } else map.once("load", again);
  }
}
lockView();
function setThreeD(on, keepView) {
  if (!P.can3d) return;
  state.is3D = on; applyTerrain();
  $("btn3d").classList.toggle("on", on); lockView(); if (!keepView) map.easeTo({ pitch: on ? pitch3d() : 0, duration: 600 }); render(); }
// tilting and rotating only exist in 3D mode
function lockView() {
  const f = state.is3D ? "enable" : "disable";
  map.dragRotate[f](); map.touchZoomRotate[f === "enable" ? "enableRotation" : "disableRotation"]();
  if (map.touchPitch) map.touchPitch[f](); map.keyboard[f === "enable" ? "enableRotation" : "disableRotation"]();
}
function setDark(on) {
  document.body.classList.toggle("dark", on);
  $("btnTheme").innerHTML = on ? ICONS.sun : ICONS.moon;
  $("btnTheme").title = on ? "Light mode" : "Dark mode";
  if (["light", "dark"].includes(bmSel.value) && P.basemaps[on ? "dark" : "light"]) { bmSel.value = on ? "dark" : "light"; bmSel.onchange(); }
}
function setPresentation(on) { document.body.classList.toggle("presentation", on); $("btnPresent").classList.toggle("on", on); }
document.addEventListener("keydown", (e) => {
  if (e.target instanceof HTMLSelectElement || e.target instanceof HTMLInputElement) return;
  if (e.key === "p" || e.key === "P") setPresentation(!document.body.classList.contains("presentation"));
  if (e.key === " ") { e.preventDefault(); setTour(!state.tour); }
});

// ---- topics ----
// isStyleLoaded() is false while tiles load, and "load" fires only once, so run now and retry on the next style event
const whenReady = (fn) => { try { fn(); } catch (e) { map.once("styledata", () => whenReady(fn)); } };
whenReady(() => showBasemap(P.basemap));
if (P.rasters.length) { $("rasters").append(rSel, rOp); fillRasters(null); showRaster(P.rasters.findIndex((r) => r.visible)); }
else $("rasters").innerHTML = '<div class="crit">No raster layers.</div>';
function setRasters(names, avail) {
  const has = (r, list) => list.some((n) => r.name.toLowerCase().includes(n.toLowerCase())), shown = avail || names;
  const ok = P.rasters.map((r, i) => (has(r, shown) || has(r, names) ? i : -1)).filter((i) => i >= 0);
  fillRasters(ok);
  showRaster(P.rasters.findIndex((r, i) => ok.includes(i) && has(r, names)));
}
// A topic of view "2d" switches to the flat view. Any other topic keeps the mode and the camera of the user (the first one sets the start).
function setTopic(t, initial = false) {
  const want3d = P.can3d && (initial ? t.view === "3d" : t.view === "2d" ? false : state.is3D);
  fillAttrs(t.attributes, t.fixedColor);
  const a = P.attributes.find((x) => x.name === t.colorBy && (!t.attributes || t.attributes.includes(x.name))) || P.attributes.find((x) => !t.attributes || t.attributes.includes(x.name));
  state.showBuildings = !P.noBuildings && t.buildings !== false;
  $("attr-row").classList.toggle("hidden", !state.showBuildings); $("opBld-row").classList.toggle("hidden", !state.showBuildings);
  setLayers(t.layers || []);
  // topics with objects below the ground start in the underground view (they are hidden by an opaque terrain)
  const deep = want3d && (t.layers || []).some((n) => { const L = P.layers.find((x) => x.name === n); return L && (L.kind === "surface" || (L.kind === "point" && (L.depthCol || L.data.features.some((f) => f.geometry && f.geometry.coordinates.length > 2)))); });
  if (deep !== state.under && P.terrain) setUnder(deep);
  plotKey = "";
  state.arrows = t.arrows || []; state.arrowOff = new Set(state.arrows.map((a, i) => (a.visible === false ? i : -1)).filter((i) => i >= 0)); state.popupCols = t.popup; state.distributions = t.distributions || {}; state.topicIdx = P.topics.indexOf(t); $("topic-info").innerHTML = infoBtn(t.info); closePopup();
  if (t.basemap && P.basemaps[t.basemap] && bmSel.value !== t.basemap) { bmSel.value = t.basemap; bmSel.onchange(); }
  setRasters(t.defaultRasters || t.rasters || [], t.availableRasters || (t.rasters || []).concat(t.defaultRasters || []));
  const changed = want3d !== state.is3D;
  state.is3D = want3d; applyTerrain(); lockView(); $("btn3d").classList.toggle("on", want3d);
  if (initial || changed) map.easeTo({ pitch: want3d ? pitch3d() : 0, bearing: want3d ? map.getBearing() : 0, duration: 600 });
  if (t.fixedColor) setFixed(t.fixedColor); else if (a) setAttr(a); else { legend(); rasterLegends(); render(); }
}
if (P.topics && P.topics.length) {
  $("topic-row").classList.toggle("hidden", P.topics.length < 2);
  const tSel = $("topic");
  P.topics.forEach((t, i) => tSel.add(new Option(t.name, i)));
  tSel.onchange = () => setTopic(P.topics[+tSel.value]);
}

// ---- tour ----
let raf = null, last = 0, cycleT = 0;
function tickTour(ts) {
  if (!state.tour) return;
  const dt = last ? (ts - last) / 1000 : 0; last = ts; cycleT += dt;
  map.setBearing(map.getBearing() + 2.2 * dt);
  if (cycleT > 8 && state.attr) { cycleT = 0; const i = P.attributes.indexOf(state.attr); setAttr(P.attributes[(i + 1) % P.attributes.length]); }
  raf = requestAnimationFrame(tickTour);
}
function setTour(on) { state.tour = on; $("btnPlay").classList.toggle("on", on); $("btnPlay").innerHTML = on ? ICONS.pause : ICONS.play; last = 0; if (on) raf = requestAnimationFrame(tickTour); }
["mousedown", "wheel", "touchstart"].forEach((ev) => $("map").addEventListener(ev, () => state.tour && setTour(false), { passive: true }));


// ---- "i" buttons: explanations and citations open in a popover only when clicked ----
const infoPop = document.createElement("div");
infoPop.id = "infopop"; infoPop.className = "hidden"; infoPop.setAttribute("role", "dialog");
document.body.appendChild(infoPop);
let infoOwner = null;
function closeInfo(focus) {
  infoPop.classList.add("hidden");
  if (infoOwner) { infoOwner.setAttribute("aria-expanded", "false"); if (focus) infoOwner.focus(); infoOwner = null; }
}
document.addEventListener("click", (e) => {
  const b = e.target.closest && e.target.closest(".ib");
  if (!b) { if (!e.target.closest || !e.target.closest("#infopop")) closeInfo(); return; }
  e.preventDefault(); e.stopPropagation();
  if (infoOwner === b) { closeInfo(); return; }
  closeInfo();
  infoPop.innerHTML = mdHTML(infoStore[+b.dataset.ik]); infoPop.classList.remove("hidden"); b.setAttribute("aria-expanded", "true"); infoOwner = b;
  const r = b.getBoundingClientRect(), w = infoPop.offsetWidth, h = infoPop.offsetHeight;
  infoPop.style.left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8)) + "px";
  infoPop.style.top = (r.bottom + 6 + h > window.innerHeight ? Math.max(8, r.top - h - 6) : r.bottom + 6) + "px";
}, true);
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && infoOwner) closeInfo(true); });

// ---- underground view, depth exaggeration and camera presets ----
function setBaseOpacity(v) { $("opBase").value = v;  Object.keys(P.basemaps).forEach((k) => { if (map.getLayer("bm-" + k)) map.setPaintProperty("bm-" + k, "raster-opacity", v); }); }
// Underground the camera centre can sit below the surface, so the view can pan down to the faults and earthquakes.
function layerDepthKm(L) {
  if (L.dkm === undefined) {
    let m = 0;
    if (L.kind === "surface") m = maxDepth(L);
    else {
      const ds = [], walk = (c) => { if (typeof c[0] === "number") ds.push(c[2] || 0); else for (const x of c) walk(x); };
      for (const f of L.feats) {
        const d = L.depthCol ? num(f.properties[L.depthCol]) : null;
        if (d !== null) ds.push(d); else if (f.geometry) walk(f.geometry.coordinates);
      }
      ds.sort((x, y) => x - y); m = ds.length ? ds[Math.floor(0.99 * (ds.length - 1))] : 0;  // 99th percentile, so one outlier does not stretch the slider
    }
    L.dkm = (m * L.depthFactor) / 1000;
  }
  return L.dkm;
}
function viewDepthMax() { return Math.max(0, ...P.layers.filter((L) => L.on && hasDepth(L)).map(layerDepthKm)); }
function applyViewDepth() {
  const row = $("vdepth-row"), inp = $("vDepth"), mx = state.under && state.is3D ? Math.ceil(viewDepthMax()) : 0;
  row.classList.toggle("hidden", !mx); inp.max = mx || 1;
  if (!mx) inp.value = 0;
  state.vDepth = Math.min(+inp.value, mx); inp.value = state.vDepth;
  try { map.transform.elevation = -state.vDepth * 1000 * depthScale(); map.triggerRepaint(); } catch (e) { /* camera not ready */ }
}
// MapLibre resets the camera elevation without terrain, so it is set again before every frame
map.on("render", () => { const e = -(state.vDepth || 0) * 1000 * depthScale(); if (map.transform.elevation !== e && !map.getTerrain()) { map.transform.elevation = e; map.triggerRepaint(); } });
function setUnder(on) {
  state.under = on;
  if (on && !state.is3D) setThreeD(true);
  clearGround(); applyTerrain(); applyViewDepth();
  const go = () => setBaseOpacity(on ? 0.35 : 1);
  whenReady(go);
  state.gver++; render();
}
function setView(pitch) { if (pitch > 0 && !state.is3D) setThreeD(true); map.easeTo({ pitch, duration: 600 }); }
// the elevation range of the area picks the terrain exaggeration, so that low relief stays visible
function autoExaggerate() {
  if (!state.autoExag) return;
  const b = P.bounds, zs = [];
  for (let i = 0; i < 7; i++) for (let j = 0; j < 7; j++) {
    const z = map.queryTerrainElevation([b[0][0] + ((b[1][0] - b[0][0]) * i) / 6, b[0][1] + ((b[1][1] - b[0][1]) * j) / 6]);
    if (z !== null && z !== undefined) zs.push(z / state.exag);
  }
  if (zs.length < 10) return;
  const relief = Math.max(...zs) - Math.min(...zs), kx = 111320 * Math.cos(((b[0][1] + b[1][1]) / 2 * Math.PI) / 180);
  const extent = Math.max((b[1][0] - b[0][0]) * kx, (b[1][1] - b[0][1]) * 111320, 1000);
  state.autoExag = false;
  const e = Math.round(Math.min(5, Math.max(1.5, (0.08 * extent) / Math.max(relief, 1))) * 10) / 10;
  if (e !== state.exag) { state.exag = e; $("exTerrain").value = e; $("exTerrain").show(); clearGround(); applyTerrain(); render(); }
}
function clearGround() { for (const k of Object.keys(ground)) { delete ground[k]; delete groundZ[k]; } state.gok = false; state.gver++; }

// ---- cross-section: hypocentres and fault planes along a line, as distance against depth ----
function secGeom() {
  const [A, B] = state.sec, kx = 111320 * Math.cos((((A[1] + B[1]) / 2) * Math.PI) / 180), ky = 111320;
  const dx = (B[0] - A[0]) * kx, dy = (B[1] - A[1]) * ky, len = Math.hypot(dx, dy) || 1, u = [dx / len, dy / len], n = [-u[1], u[0]];
  return {
    len,
    proj: (lon, lat) => { const x = (lon - A[0]) * kx, y = (lat - A[1]) * ky; return [x * u[0] + y * u[1], x * n[0] + y * n[1]]; },
    off: (a, c) => [A[0] + (a * u[0] + c * n[0]) / kx, A[1] + (a * u[1] + c * n[1]) / ky],
  };
}
function secLines() {
  if (!state.sec) return [];
  if (state.secFault) return [{ path: densify(state.secFault.path, 150).map((p) => [p[0], p[1], zAt({ depthFactor: 1 }, p[0], p[1], null)]), w: 4, c: [20, 20, 20, 255] }];
  const g = secGeom(), h = state.secWidth * 500, z = (p) => [p[0], p[1], zAt({ depthFactor: 1 }, p[0], p[1], null)];
  const line = (c) => densify(c, 150).map(z);
  return [{ path: line([g.off(0, 0), g.off(g.len, 0)]), w: 3, c: [20, 20, 20, 255] }, ...[-h, h].map((o) => ({ path: line([g.off(0, o), g.off(g.len, o)]), w: 1, c: [20, 20, 20, 140] }))];
}
function secData() {
  const g = secGeom(), half = state.secWidth * 500, dots = [], segs = [], marks = [], cones = new Map();
  for (const L of P.layers) {
    if (!L.on) continue;
    const km = L.depthFactor / 1000, col = (f) => layerColor(L, f);
    for (const f of L.feats) {
      const gm = f.geometry; if (!gm) continue;
      if (L.kind === "point") {
        const d0 = L.depthCol ? num(f.properties[L.depthCol]) : null;
        for (const c of gm.type === "Point" ? [gm.coordinates] : gm.coordinates) {
          const dd = d0 !== null ? d0 : c.length > 2 ? c[2] : 0, [a, o] = g.proj(c[0], c[1]);
          if (a >= 0 && a <= g.len && Math.abs(o) <= half) dots.push({ a: a / 1000, d: dd * km, r: Math.min(7, Math.max(2.5, sizeOf(L, f.properties[L.sizeBy]) * 0.6)), c: col(f), L, f });
        }
      } else {
        const rings = L.kind === "surface" ? (gm.type === "Polygon" ? [gm.coordinates[0]] : gm.coordinates.map((p) => p[0])) : gm.type === "LineString" ? [gm.coordinates] : gm.coordinates;
        for (const ring of rings) {
          const pts = [];
          for (let i = 0; i < ring.length - (L.kind === "surface" ? 0 : 1); i++) {
            const p = ring[i], q = ring[(i + 1) % ring.length], [a1, c1] = g.proj(p[0], p[1]), [a2, c2] = g.proj(q[0], q[1]);
            if (!((c1 <= 0 && c2 > 0) || (c1 > 0 && c2 <= 0))) continue;
            const t = c1 / (c1 - c2), a = a1 + (a2 - a1) * t, d = ((p[2] || 0) + ((q[2] || 0) - (p[2] || 0)) * t) * km;
            pts.push([a / 1000, d]);
          }
          pts.sort((x, y) => x[0] - y[0]);
          if (L.kind === "surface") {
            // faint layers (dip not known) hold several planes per fault: they become one translucent cone
            if (L.op < 0.2) { const k = L.idx + "|" + (f.properties.id ?? f.properties.name); if (!cones.has(k)) cones.set(k, { pts: [], c: col(f), L, f }); cones.get(k).pts.push(...pts); continue; }
            for (let i = 0; i + 1 < pts.length; i += 2) {
              const sg = { p: pts[i], q: pts[i + 1], c: col(f), L, f };
              // a fault without a known depth continues down its plane, fading, to the depth of its fade
              if (L.fadeCol && [true, "true"].includes(f.properties[L.fadeCol])) {
                const [top, bot] = sg.p[1] <= sg.q[1] ? [sg.p, sg.q] : [sg.q, sg.p], dz = bot[1] - top[1], reach = Math.max(bot[1] + 25, 40);
                if (dz > 1e-6) { const t = (reach - top[1]) / dz; sg.ext = { from: bot, to: [top[0] + (bot[0] - top[0]) * t, reach] }; }
                else sg.ext = { from: bot, to: [bot[0], reach] };
              }
              segs.push(sg);
            }
          }
          else for (const p of pts) marks.push({ a: p[0], d: p[1], c: col(f), L, f });
        }
      }
    }
  }
  const hull = (P) => {
    const p = [...P].sort((a, b) => a[0] - b[0] || a[1] - b[1]), cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), lo = [], up = [];
    for (const x of p) { while (lo.length > 1 && cr(lo[lo.length - 2], lo[lo.length - 1], x) <= 0) lo.pop(); lo.push(x); }
    for (const x of [...p].reverse()) { while (up.length > 1 && cr(up[up.length - 2], up[up.length - 1], x) <= 0) up.pop(); up.push(x); }
    return [...lo.slice(0, -1), ...up.slice(0, -1)];
  };
  return { len: g.len / 1000, dots, segs, marks, cones: [...cones.values()].filter((c) => c.pts.length > 2).map((c) => ({ ...c, poly: hull(c.pts) })) };
}
// Text of the hover box of one feature of the cross-section.
function secTip(L, f, extra) {
  const attrs = L.attrs || {}, cols = [...new Set(["id", ...(L.popup || ["id", ...L.attributes.map((a) => a.name)])])].filter((c) => c in f.properties && !c.startsWith("_")).slice(0, 8);
  return `<b>${esc(dn(L))}</b>` + (extra ? `<div>${esc(extra)}</div>` : "") + cols.map((c) => `<div><span>${esc(pretty(c))}</span> ${esc(String(fmt(f.properties[c], attrs[c])))}</div>`).join("");
}
function niceLen(v) { const e = 10 ** Math.floor(Math.log10(v)), m = v / e; return (m >= 5 ? 5 : m >= 2 ? 2 : 1) * e; }
// Wheel zooms around the pointer, dragging pans, a double click resets. The hover boxes keep working.
function zoomable(body) {
  const sv = body.querySelector("svg"); if (!sv) return;
  const base = sv.getAttribute("viewBox").split(" ").map(Number); let cur = [...base], drag = null;
  const set = () => sv.setAttribute("viewBox", cur.join(" "));
  sv.style.cursor = "grab"; sv.style.touchAction = "none";
  sv.addEventListener("wheel", (e) => {
    e.preventDefault();
    const r = sv.getBoundingClientRect(), fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height, k = e.deltaY < 0 ? 0.8 : 1.25;
    const w = Math.min(base[2], Math.max(base[2] / 60, cur[2] * k)), h = (w * base[3]) / base[2];
    cur = [cur[0] + (cur[2] - w) * fx, cur[1] + (cur[3] - h) * fy, w, h]; set();
  }, { passive: false });
  sv.addEventListener("pointerdown", (e) => { drag = { x: e.clientX, y: e.clientY, c: [...cur] }; sv.setPointerCapture(e.pointerId); sv.style.cursor = "grabbing"; });
  sv.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const r = sv.getBoundingClientRect();
    cur = [drag.c[0] - ((e.clientX - drag.x) * cur[2]) / r.width, drag.c[1] - ((e.clientY - drag.y) * cur[3]) / r.height, cur[2], cur[3]]; set();
  });
  const end = () => { drag = null; sv.style.cursor = "grab"; };
  sv.addEventListener("pointerup", end); sv.addEventListener("pointercancel", end);
  sv.addEventListener("dblclick", () => { cur = [...base]; set(); });
}
function drawSection() {
  if (state.secFault) { drawFaultSection($("popup-sec")); return; }
  const box = $("section"), body = $("secBody");
  box.classList.remove("hidden");
  $("secStatus").textContent = state.secMode ? (state.sec ? "Click the second point" : "Click the first point") : "";
  if (!state.sec || state.secMode) { body.innerHTML = ""; return; }
  const D = secData(), W = 1000, Lm = 44, Rm = 14, Tm = 16, Bm = 40, tips = [];
  const maxD = Math.max(1, ...D.dots.map((x) => x.d), ...D.segs.flatMap((x) => [x.p[1], x.q[1], ...(x.ext ? [x.ext.to[1]] : [])]), ...D.cones.flatMap((c) => c.poly.map((p) => p[1])), ...D.marks.map((x) => x.d)) * 1.05;
  // the line fills the width. Depth uses the same scale when it fits in 230 px, else it is compressed (see the exaggeration note)
  const sx = (W - Lm - Rm) / D.len, sy = Math.min(230 / maxD, 3 * sx), pw = D.len * sx, ph = maxD * sy, H = Tm + ph + Bm;
  const X = (v) => Lm + v * sx, Y = (v) => Tm + v * sy, tx = "fill:var(--fg);font:13px system-ui,sans-serif", gr = "stroke:var(--line);stroke-width:1";
  const tip = (L, f, extra) => { tips.push(secTip(L, f, extra)); return `data-tip="${tips.length - 1}"`; };
  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Cross-section">`;
  for (const v of niceTicks(D.len, 8)) svg += `<line x1="${X(v)}" x2="${X(v)}" y1="${Tm}" y2="${Tm + ph}" style="${gr}"/><text x="${X(v)}" y="${Tm + ph + 13}" text-anchor="middle" style="${tx}">${v}</text>`;
  for (const v of niceTicks(maxD, 5)) svg += `<line x1="${Lm}" x2="${Lm + pw}" y1="${Y(v)}" y2="${Y(v)}" style="${gr}"/><text x="${Lm - 4}" y="${Y(v) + 3}" text-anchor="end" style="${tx}">${v}</text>`;
  svg += `<line x1="${Lm}" x2="${Lm + pw}" y1="${Y(0)}" y2="${Y(0)}" style="stroke:var(--fg);stroke-width:1.5"/>`;
  svg += `<text x="${Lm + pw / 2}" y="${H - 6}" text-anchor="middle" style="${tx}">Distance along the line (km)</text>`;
  svg += `<text transform="translate(11,${Tm + ph / 2}) rotate(-90)" text-anchor="middle" style="${tx}">Depth (km)</text>`;
  svg += `<text x="${Lm}" y="${Tm - 3}" style="${tx};font-weight:600">A</text><text x="${Lm + pw}" y="${Tm - 3}" text-anchor="end" style="${tx};font-weight:600">B</text>`;
  // scale bar of the horizontal axis and the vertical exaggeration
  const bar = niceLen(D.len / 5), ve = sy / sx;
  svg += `<g style="${tx}"><line x1="${Lm + pw - 8 - bar * sx}" x2="${Lm + pw - 8}" y1="${Tm + ph - 10}" y2="${Tm + ph - 10}" style="stroke:var(--fg);stroke-width:3"/><text x="${Lm + pw - 8 - bar * sx / 2}" y="${Tm + ph - 15}" text-anchor="middle">${bar} km</text>`
    + `<text x="${Lm + pw - 8}" y="${Tm + ph - 28}" text-anchor="end">vertical x ${ve.toFixed(ve < 1 ? 2 : 1)}</text></g>`;
  const hit = (L, f, extra) => tip(L, f, extra);
  for (const c of D.cones) svg += `<path ${hit(c.L, c.f, "Dip not known, shown as a faint cone")} d="M${c.poly.map((p) => `${X(p[0])},${Y(p[1])}`).join(" L")} Z" fill="${rgb(c.c)}" fill-opacity=".22" stroke="${rgb(c.c)}" stroke-opacity=".35" stroke-dasharray="5 4"/>`;
  for (const d of D.dots) svg += `<circle ${hit(d.L, d.f)} cx="${X(d.a)}" cy="${Y(d.d)}" r="${d.r}" fill="${rgb(d.c)}" fill-opacity=".85" stroke="#222" stroke-width=".5"/>`;
  for (const s of D.segs) if (Math.abs(s.p[1]) < 1e-9 && Math.abs(s.q[1]) < 1e-9) svg += `<rect ${hit(s.L, s.f)} x="${X(s.p[0])}" y="${Y(0)}" width="${Math.max(1, X(s.q[0]) - X(s.p[0]))}" height="9" fill="${rgb(s.c)}" fill-opacity=".9" stroke="var(--fg)" stroke-width=".4"/>`;
  let gid = 0;
  for (const s of D.segs) if (s.ext) {
    const id = `sg${gid++}`, a = s.ext.from, b = s.ext.to;
    svg += `<defs><linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${X(a[0])}" y1="${Y(a[1])}" x2="${X(b[0])}" y2="${Y(b[1])}"><stop offset="0" stop-color="${rgb(s.c)}" stop-opacity="1"/><stop offset="1" stop-color="${rgb(s.c)}" stop-opacity=".15"/></linearGradient></defs>`
      + `<line ${hit(s.L, s.f, "Depth not known, shown fading")} x1="${X(a[0])}" y1="${Y(a[1])}" x2="${X(b[0])}" y2="${Y(b[1])}" stroke="url(#${id})" stroke-width="6" stroke-linecap="round"/>`;
  }
  for (const s of D.segs) if (!(Math.abs(s.p[1]) < 1e-9 && Math.abs(s.q[1]) < 1e-9)) svg += `<line ${hit(s.L, s.f)} x1="${X(s.p[0])}" y1="${Y(s.p[1])}" x2="${X(s.q[0])}" y2="${Y(s.q[1])}" stroke="${rgb(s.c)}" stroke-width="${s.ext ? 5 : 4}" stroke-linecap="round"/>`;
  for (const m of D.marks) svg += `<path ${hit(m.L, m.f)} d="M${X(m.a)},${Y(m.d) - 5} l5,5 l-5,5 l-5,-5 z" fill="${rgb(m.c)}" stroke="var(--fg)" stroke-width=".6"/>`;
  body.innerHTML = svg + "</svg>"; zoomable(body);
  body.onmousemove = (e) => {
    const t = e.target.closest ? e.target.closest("[data-tip]") : null, tipEl = $("secTip");
    if (!t) { tipEl.classList.add("hidden"); return; }
    tipEl.innerHTML = tips[+t.dataset.tip]; tipEl.classList.remove("hidden");
    tipEl.style.left = Math.min(e.clientX + 14, innerWidth - 260) + "px"; tipEl.style.top = Math.max(8, e.clientY - tipEl.offsetHeight - 10) + "px";
  };
  body.onmouseleave = () => $("secTip").classList.add("hidden");
}
function drawFaultSection(body) {
  body.innerHTML = '<div class="pa"></div><div class="pb2"></div>';
  const D = faultProfile();
  drawFaultAlong(body.querySelector(".pa"), D); drawFaultAcross(body.querySelector(".pb2"), D);
}
function drawFaultAlong(body, D0) {
  const F = state.secFault, D = { ...D0, dots: D0.dots.filter((d) => !(F.dipKnown && F.dirKnown && F.dip < 88) || Math.abs(d.side - d.d / Math.tan((F.dip * Math.PI) / 180)) <= 10) }, W = 1000, Lm = 44, Rm = 14, Tm = 16, Bm = 40, tips = [];
  const unk = !F.dipKnown || !F.dirKnown, reachD = F.assumed || unk ? Math.max(F.bot + 25, 40) : F.bot;
  const xmax = Math.max(5, D.len), maxD = Math.max(1, ...D.dots.map((x) => x.d), reachD) * 1.05;
  const sx = (W - Lm - Rm) / xmax, sy = Math.min(300 / maxD, 3 * sx), pw = xmax * sx, ph = maxD * sy, H = Tm + ph + Bm;
  const X = (v) => Lm + v * sx, Y = (v) => Tm + v * sy, tx = "fill:var(--fg);font:13px system-ui,sans-serif", gr = "stroke:var(--line);stroke-width:1";
  const tip = (html) => { tips.push(html); return `data-tip="${tips.length - 1}"`; };
  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Cross-section along the fault plane">`;
  for (const v of niceTicks(xmax, 5)) svg += `<line x1="${X(v)}" x2="${X(v)}" y1="${Tm}" y2="${Tm + ph}" style="${gr}"/><text x="${X(v)}" y="${Tm + ph + 13}" text-anchor="middle" style="${tx}">${v}</text>`;
  for (const v of niceTicks(maxD, 5)) svg += `<line x1="${Lm}" x2="${Lm + pw}" y1="${Y(v)}" y2="${Y(v)}" style="${gr}"/><text x="${Lm - 4}" y="${Y(v) + 3}" text-anchor="end" style="${tx}">${v}</text>`;
  svg += `<line x1="${Lm}" x2="${Lm + pw}" y1="${Y(0)}" y2="${Y(0)}" style="stroke:var(--fg);stroke-width:1.5"/>`;
  svg += `<text x="${Lm + pw / 2}" y="${H - 6}" text-anchor="middle" style="${tx}">Distance along the fault (km)</text>`;
  svg += `<text transform="translate(11,${Tm + ph / 2}) rotate(-90)" text-anchor="middle" style="${tx}">Depth (km)</text>`;
  const bar = niceLen(xmax / 5), ve = sy / sx;
  svg += `<g style="${tx}"><line x1="${Lm + pw - 8 - bar * sx}" x2="${Lm + pw - 8}" y1="${Tm + ph - 10}" y2="${Tm + ph - 10}" style="stroke:var(--fg);stroke-width:3"/><text x="${Lm + pw - 8 - bar * sx / 2}" y="${Tm + ph - 15}" text-anchor="middle">${bar} km</text><text x="${Lm + pw - 8}" y="${Tm + ph - 28}" text-anchor="end">vertical x ${ve.toFixed(ve < 1 ? 2 : 1)}</text></g>`;
  const dipTxt = !F.dipKnown ? "dip not in the source" : `dip ${F.dip.toFixed(0)} deg${F.dirKnown ? "" : ", direction not in the source"}`;
  const info = `${F.name}: ${dipTxt}, depth ${F.top} to ${F.bot} km${F.assumed ? " (assumed)" : ""}, length ${D.len.toFixed(0)} km`;
  const col = rgb(layerColor(F.L, F.f)), note = unk ? "Dip or its direction is not in the source, so the plane is drawn faded. Please provide them." : "";
  for (const d of D.dots) svg += `<circle ${tip(secTip(d.L, d.f, `${Math.abs(d.side).toFixed(1)} km ${d.side >= 0 ? "right" : "left"} of the trace`))} cx="${X(d.a)}" cy="${Y(d.d)}" r="${d.r}" fill="${rgb(d.c)}" fill-opacity=".8" stroke="#222" stroke-width=".5"/>`;
  svg += `<defs><linearGradient id="pl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${col}" stop-opacity="${unk ? ".3" : ".5"}"/><stop offset="${(F.bot - 0) / reachD}" stop-color="${col}" stop-opacity="${unk ? ".3" : ".5"}"/><stop offset="1" stop-color="${col}" stop-opacity="${F.assumed || unk ? ".03" : ".5"}"/></linearGradient></defs>`;
  svg += `<rect ${tip(`<b>${esc(F.name)}</b><div>${esc(info)}</div>${note ? `<div>${esc(note)}</div>` : ""}`)} x="${X(0)}" y="${Y(F.top)}" width="${D.len * sx}" height="${(reachD - F.top) * sy}" fill="url(#pl)" stroke="${col}" stroke-width="2"${unk ? ' stroke-dasharray="5 4"' : ""}/>`;
  body.innerHTML = svg + "</svg>"; zoomable(body);
  body.onmousemove = (ev) => {
    const t = ev.target.closest ? ev.target.closest("[data-tip]") : null, tipEl = $("secTip");
    if (!t) { tipEl.classList.add("hidden"); return; }
    tipEl.innerHTML = tips[+t.dataset.tip]; tipEl.classList.remove("hidden");
    tipEl.style.left = Math.min(ev.clientX + 14, innerWidth - 260) + "px"; tipEl.style.top = Math.max(8, ev.clientY - tipEl.offsetHeight - 10) + "px";
  };
  body.onmouseleave = () => $("secTip").classList.add("hidden");
}
function drawFaultAcross(body, D) {
  const F = state.secFault, W = 1000, Lm = 44, Rm = 14, Tm = 16, Bm = 40, tips = [], FAN = Math.tan((70 * Math.PI) / 180);
  const unk = !F.dipKnown, both = unk || !F.dirKnown, tanD = F.dip >= 88 ? 1e6 : Math.tan((F.dip * Math.PI) / 180);
  const reachD = unk ? Math.max(F.bot, 20) : F.assumed ? Math.max(F.bot + 25, 40) : F.bot, off = (d) => (unk ? d * FAN : d / tanD);
  const xmax = Math.max(5, D.reach, off(reachD)) * 1.02, maxD = Math.max(1, ...D.dots.map((x) => x.d), reachD) * 1.05;
  const sx = (W - Lm - Rm) / (2 * xmax), sy = Math.min(300 / maxD, 3 * sx), pw = 2 * xmax * sx, ph = maxD * sy, H = Tm + ph + Bm;
  const X = (v) => Lm + (v + xmax) * sx, Y = (v) => Tm + v * sy, tx = "fill:var(--fg);font:13px system-ui,sans-serif", gr = "stroke:var(--line);stroke-width:1";
  const tip = (html) => { tips.push(html); return `data-tip="${tips.length - 1}"`; };
  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Cross-section across the fault">`;
  for (const v of niceTicks(xmax, 4)) for (const w of v ? [v, -v] : [0]) svg += `<line x1="${X(w)}" x2="${X(w)}" y1="${Tm}" y2="${Tm + ph}" style="${gr}"/><text x="${X(w)}" y="${Tm + ph + 13}" text-anchor="middle" style="${tx}">${Math.abs(w)}</text>`;
  for (const v of niceTicks(maxD, 5)) svg += `<line x1="${Lm}" x2="${Lm + pw}" y1="${Y(v)}" y2="${Y(v)}" style="${gr}"/><text x="${Lm - 4}" y="${Y(v) + 3}" text-anchor="end" style="${tx}">${v}</text>`;
  svg += `<line x1="${Lm}" x2="${Lm + pw}" y1="${Y(0)}" y2="${Y(0)}" style="stroke:var(--fg);stroke-width:1.5"/><line x1="${X(0)}" x2="${X(0)}" y1="${Tm}" y2="${Tm + ph}" style="stroke:var(--fg);stroke-width:1;stroke-dasharray:4 3"/>`;
  svg += `<text x="${Lm + pw / 2}" y="${H - 6}" text-anchor="middle" style="${tx}">Distance from the fault trace (km), all events within ${D.reach} km</text>`;
  svg += `<text transform="translate(11,${Tm + ph / 2}) rotate(-90)" text-anchor="middle" style="${tx}">Depth (km)</text>`;
  svg += `<text x="${Lm}" y="${Tm - 3}" style="${tx};font-weight:600">${both ? "left" : "up-dip side"}</text><text x="${Lm + pw}" y="${Tm - 3}" text-anchor="end" style="${tx};font-weight:600">${both ? "right" : "dip side"}</text>`;
  const bar = niceLen(xmax * 2 / 5), ve = sy / sx;
  svg += `<g style="${tx}"><line x1="${Lm + pw - 8 - bar * sx}" x2="${Lm + pw - 8}" y1="${Tm + ph - 10}" y2="${Tm + ph - 10}" style="stroke:var(--fg);stroke-width:3"/><text x="${Lm + pw - 8 - bar * sx / 2}" y="${Tm + ph - 15}" text-anchor="middle">${bar} km</text><text x="${Lm + pw - 8}" y="${Tm + ph - 28}" text-anchor="end">vertical x ${ve.toFixed(ve < 1 ? 2 : 1)}</text></g>`;
  const col = rgb(layerColor(F.L, F.f)), xo = off(reachD), note = both ? "Dip or its direction is not in the source, so the plane is drawn faded." : "";
  const dipTxt = !F.dipKnown ? "dip not in the source" : `dip ${F.dip.toFixed(0)} deg`, info = `${F.name}: ${dipTxt}, depth ${F.top} to ${F.bot} km${F.assumed ? " (assumed)" : ""}`;
  const tp = `${tip(`<b>${esc(F.name)}</b><div>${esc(info)}</div>${note ? `<div>${esc(note)}</div>` : ""}`)}`;
  for (const d of D.dots) svg += `<circle ${tip(secTip(d.L, d.f, `${Math.abs(d.side).toFixed(1)} km ${d.side >= 0 ? "right" : "left"} of the trace, ${d.a.toFixed(0)} km along`))} cx="${X(d.side)}" cy="${Y(d.d)}" r="${d.r}" fill="${rgb(d.c)}" fill-opacity=".8" stroke="#222" stroke-width=".5"/>`;
  svg += `<defs><linearGradient id="fan2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${col}" stop-opacity=".45"/><stop offset="1" stop-color="${col}" stop-opacity=".04"/></linearGradient></defs>`;
  if (unk) svg += `<path ${tp} d="M${X(0)},${Y(F.top)} L${X(-xo)},${Y(reachD)} L${X(xo)},${Y(reachD)} Z" fill="url(#fan2)" stroke="${col}" stroke-opacity=".35" stroke-dasharray="5 4"/>`;
  else for (const sg of both ? [-1, 1] : [1]) {
    svg += `<line ${tp} x1="${X(sg * off(F.top))}" y1="${Y(F.top)}" x2="${X(sg * off(F.bot))}" y2="${Y(F.bot)}" stroke="${col}" stroke-opacity="${both ? ".45" : "1"}" stroke-width="5" stroke-linecap="round"/>`;
    if (F.assumed) svg += `<defs><linearGradient id="fe${sg}" gradientUnits="userSpaceOnUse" x1="${X(sg * off(F.bot))}" y1="${Y(F.bot)}" x2="${X(sg * off(reachD))}" y2="${Y(reachD)}"><stop offset="0" stop-color="${col}"/><stop offset="1" stop-color="${col}" stop-opacity=".15"/></linearGradient></defs><line x1="${X(sg * off(F.bot))}" y1="${Y(F.bot)}" x2="${X(sg * off(reachD))}" y2="${Y(reachD)}" stroke="url(#fe${sg})" stroke-width="6" stroke-linecap="round"/>`;
  }
  svg += `<path d="M${X(0)},${Y(0) - 6} l6,6 l-6,6 l-6,-6 z" fill="${col}" stroke="var(--fg)" stroke-width=".8"/>`;
  body.innerHTML = svg + "</svg>"; zoomable(body);
  body.onmousemove = (ev) => {
    const t = ev.target.closest ? ev.target.closest("[data-tip]") : null, tipEl = $("secTip");
    if (!t) { tipEl.classList.add("hidden"); return; }
    tipEl.innerHTML = tips[+t.dataset.tip]; tipEl.classList.remove("hidden");
    tipEl.style.left = Math.min(ev.clientX + 14, innerWidth - 260) + "px"; tipEl.style.top = Math.max(8, ev.clientY - tipEl.offsetHeight - 10) + "px";
  };
  body.onmouseleave = () => $("secTip").classList.add("hidden");
}
function setSection(a, b) { state.secFault = null; $("secStatus").textContent = ""; state.sec = a && b ? [a, b] : a ? [a] : null; state.secMode = !!a && !b; $("btnSec").classList.toggle("on", !!state.sec || state.secMode); drawSection(); state.gver++; render(); }
function startSection() { state.secFault = null; state.secMode = true; state.sec = null; map.getCanvas().style.cursor = "crosshair"; $("btnSec").classList.add("on"); closePopup(); drawSection(); render(); }
function closeSection() { state.secFault = null; state.secMode = false; state.sec = null; map.getCanvas().style.cursor = ""; $("btnSec").classList.remove("on"); $("section").classList.add("hidden"); render(); }
map.on("click", (e) => {
  if (!state.secMode) return;
  const p = [e.lngLat.lng, e.lngLat.lat];
  if (!state.sec) state.sec = [p]; else { state.sec = [state.sec[0], p]; state.secMode = false; map.getCanvas().style.cursor = ""; }
  $("btnSec").classList.add("on"); drawSection(); render();
});
$("secClose").onclick = closeSection;
$("secWidth").onchange = (e) => { state.secWidth = +e.target.value; drawSection(); render(); };
// the three exaggeration sliders show their value to the right
for (const id of ["exTerrain", "exDepth", "exBld"]) {
  const inp = $(id), wrap = document.createElement("div"), val = document.createElement("span");
  wrap.className = "slv"; val.className = "val"; inp.replaceWith(wrap); wrap.append(inp, val);
  const show = () => { val.textContent = (+inp.value).toFixed(1); };
  inp.addEventListener("input", show); new MutationObserver(show).observe(inp, { attributes: true });
  inp.show = show; show();
}
$("exDepth").value = state.depthEx; $("exDepth").show();
$("exBld").oninput = (e) => { state.bEx = +e.target.value; state.gver++; render(); };
$("exDepth").oninput = (e) => { state.depthEx = +e.target.value; state.gver++; applyViewDepth(); render(); drawSection(); };
if (!P.layers.length) { $("btnSec").disabled = true; $("btnSec").style.opacity = 0.4; }

$("btn3d").classList.toggle("on", state.is3D);
if (!P.can3d) { $("btn3d").disabled = true; $("btn3d").style.opacity = 0.4; $("btn3d").title = "3D mode disabled: the buildings have no heights"; }
$("opBase").oninput = (e) => Object.keys(P.basemaps).forEach((k) => { if (map.getLayer("bm-" + k)) map.setPaintProperty("bm-" + k, "raster-opacity", +e.target.value); });
if (P.terrainExaggeration !== null && P.terrainExaggeration !== undefined) state.exag = Math.max(1, P.terrainExaggeration);
$("exTerrain").value = state.exag; $("exTerrain").show();
let exTimer = null;
$("exTerrain").oninput = (e) => {
  state.exag = +e.target.value; clearTimeout(exTimer);
  state.autoExag = false; exTimer = setTimeout(() => { clearGround(); applyTerrain(); render(); drawSection(); }, 250);
};
$("vDepth").oninput = () => { applyViewDepth(); map.jumpTo({ bearing: map.getBearing() + 1e-4 }); };
$("opBld").oninput = (e) => { state.bOpacity = +e.target.value; render(); };
if (P.basemap === "dark") setDark(true);
if (new URLSearchParams(window.location.search).has("presentation")) setPresentation(true);
window.fancymaps = { state, map, ground, groundZ, setSection, sectionAlongFault, showPopup, layers: P.layers };  // handle for debugging in the browser console
computeRanges(); setLayers(P.layers.filter((L) => L.visible).map((L) => L.name)); legend(); render();
if (P.topics && P.topics.length) setTopic(P.topics[0], true);
if (state.under) setUnder(true);
// the "i" attribution button starts collapsed (it opens on click)
function collapseAttribution() {
  const a = document.querySelector(".maplibregl-ctrl-attrib");
  if (a) { a.classList.remove("maplibregl-compact-show"); a.removeAttribute("open"); }
}
let gTimer = 0, gLast = 0;
// the terrain mesh changes while the camera moves: measure the ground again every 500 ms of movement and once more when it stops
const reground = () => { if (!state.is3D || !P.terrain || !map.getTerrain()) return; gLast = Date.now(); sampleGround(); };
map.on("move", () => { if (Date.now() - gLast > 500) reground(); });
map.on("moveend", () => { clearTimeout(gTimer); gTimer = setTimeout(reground, 250); });
map.on("load", () => { applyTerrain(); collapseAttribution(); if (P.tour) setTour(true); });
let zoomTimer = 0;
map.on("zoom", () => { if (state.is3D && !zoomTimer && P.layers.some((L) => L.on && L.kind === "point")) zoomTimer = setTimeout(() => { zoomTimer = 0; render(); }, 80); });
map.on("zoomend", () => { if (P.layers.some((L) => L.on && (L.symbols || (state.is3D && L.kind === "point")))) render(); });
map.once("idle", collapseAttribution);
setTimeout(collapseAttribution, 800);
})();

