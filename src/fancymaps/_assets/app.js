// fancymaps client: MapLibre basemap/rasters + deck.gl extruded buildings. Data is embedded.
(() => {
const P = JSON.parse(document.getElementById("payload").textContent);
const $ = (id) => document.getElementById(id);
const UNL = "#9e9d94";
const hex = (h) => { const v = parseInt(h.slice(1), 16); return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; };
const mix = (a, b, t) => a.map((x, i) => Math.round(x + (b[i] - x) * t));
const rgb = (c) => `rgb(${c.join(",")})`;
const num = (v) => (typeof v === "number" && isFinite(v) ? v : null);
const pct = (sorted, q) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.round(q * (sorted.length - 1)))] : 0);
const fmt = (v, a) => (v === null || v === undefined ? "–" : typeof v === "number" ? (a && a.integer ? Math.round(v) : +v.toFixed(2)) + (a && a.unit ? a.unit : "") : v);
const pretty = (s) => String(s).replace(/_/g, " ").replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/^([A-Z])/, "$1");

// the first topic's basemap is the starting basemap (switching at load time would leave it blank)
if (P.topics && P.topics.length && P.topics[0].basemap && P.basemaps[P.topics[0].basemap]) P.basemap = P.topics[0].basemap;
// expand the columnar datasets: properties = non-null column values
for (const ds of Object.values(P.datasets)) {
  if (!ds.cols) continue;
  const names = Object.keys(ds.cols);
  ds.features.forEach((f, i) => { const p = f.properties; for (const n of names) { const v = ds.cols[n][i]; if (v !== null && v !== undefined) p[n] = v; } });
  delete ds.cols;
}
const state = { exag: 1.5, arrowOff: new Set(), arrows: [], topicIdx: 0, popupCols: null, bOpacity: 0.9, ds: Object.keys(P.datasets)[0], attr: null, is3D: !!P.hasHeight, sel: null, tour: false, ranges: {}, fixed: null, tries: 0 };
state.attr = P.attributes.find((a) => a.name === P.colorBy) || P.attributes[0];
const feats = () => P.datasets[state.ds].features;

// ---- attribute statistics (recomputed per dataset) ----
function computeRanges() {
  state.ranges = {};
  for (const a of P.attributes) {
    if (a.kind === "categorical") continue;
    const vals = feats().map((f) => num(f.properties[a.name])).filter((v) => v !== null);
    if (a.kind === "continuous") {
      vals.sort((x, y) => x - y);
      state.ranges[a.name] = { lo: a.vmin ?? pct(vals, 0.02), hi: a.vmax ?? pct(vals, 0.98), vals };
    } else {
      const b = vals.map((v) => (a.worseIsHigh ? v : -v)).sort((x, y) => x - y);
      state.ranges[a.name] = { lo: pct(b, 0.05), hi: pct(b, 0.95), L: a.worseIsHigh ? a.limit : -a.limit, vals };
    }
  }
}
function palette(stops, t) {
  const cs = stops.map(hex), x = Math.min(1, Math.max(0, t)) * (cs.length - 1), i = Math.min(cs.length - 2, Math.floor(x));
  return mix(cs[i], cs[i + 1], x - i);
}
const GREEN = hex("#2ca02c"), YEL = hex("#e2c23f"), RED = hex("#c0392b"), DEEP = hex("#5c1a10");
function normColor(a, v) {
  const r = state.ranges[a.name], b = a.worseIsHigh ? v : -v;
  if (b <= r.L) return mix(GREEN, YEL, r.L > r.lo ? Math.max(0, (b - r.lo) / (r.L - r.lo)) : 1);
  const t = r.hi > r.L ? (b - r.L) / (r.hi - r.L) : 1;
  return t <= 1 ? mix(YEL, RED, t) : mix(RED, DEEP, Math.min(1, t - 1));
}
function catKey(a, v) {
  if (v === null || v === undefined) return null;
  const k = a.aliases[v] ?? v;
  return a.colors[k] ? k : null;
}
function colorOf(f) {
  if (state.fixed) return state.fixed;  // topic with one fixed colour (e.g. light gray)
  const a = state.attr, v = f.properties[a.name];
  if (a.kind === "categorical") { const k = catKey(a, v); return hex(k ? a.colors[k] : UNL); }
  const n = num(v); if (n === null) return hex(UNL);
  if (a.kind === "continuous") { const r = state.ranges[a.name]; return palette(a.palette, r.hi > r.lo ? (n - r.lo) / (r.hi - r.lo) : 0.5); }
  return normColor(a, n);
}

// ---- map ----
const sources = {}, layers = [];
for (const [id, b] of Object.entries(P.basemaps)) {
  sources["bm-" + id] = { type: "raster", tiles: [b.tiles], tileSize: 256, attribution: b.attribution, maxzoom: b.maxzoom };
  layers.push({ id: "bm-" + id, type: "raster", source: "bm-" + id, layout: { visibility: id === P.basemap ? "visible" : "none" } });
}
sources.dem = { type: "raster-dem", tiles: ["https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"], tileSize: 256, maxzoom: 15, encoding: "terrarium", attribution: "Elevation: AWS Terrain Tiles" };
P.rasters.forEach((r, i) => {
  sources["r" + i] = { type: "image", url: r.url, coordinates: r.coordinates };
  layers.push({ id: "r" + i, type: "raster", source: "r" + i, paint: { "raster-opacity": r.opacity, "raster-fade-duration": 0, "raster-resampling": "nearest" }, layout: { visibility: r.visible ? "visible" : "none" } });
});
const map = new maplibregl.Map({ container: "map", style: { version: 8, sources, layers }, bounds: (P.datasetBounds && P.datasetBounds[Object.keys(P.datasets)[0]]) || P.bounds, fitBoundsOptions: { padding: 60 }, pitch: P.hasHeight ? P.pitch : 0, maxPitch: 85, maxZoom: 24, attributionControl: { compact: true } });
const pitch3d = () => (P.terrain ? Math.max(P.pitch, 55) : P.pitch);  // relief is only readable when tilted
const overlay = new deck.MapboxOverlay({ layers: [] });
map.addControl(overlay);
map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-right");
const ICONS = {
  present: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="12" rx="1"/><path d="M12 16v4M8 20h8"/></svg>',
  plots: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
  moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>',
  sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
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
    add("btnPlay", "Play: rotate and cycle the attributes (Space)", ICONS.play, () => setTour(!state.tour));
    add("btnPlots", "Plots", ICONS.plots, () => setPlots($("right").classList.contains("closed")));
    return this.el;
  }
  onRemove() { this.el.remove(); }
}
map.addControl(new ToggleControl(), "top-right");

function elevation(f) {
  const h = num(f.properties.height);
  return (h === null ? P.defaultHeight : h) * P.exaggeration;
}
// Terrain: ground elevation (m) sampled from the map at each footprint centroid; footprints get z = ground.
const ground = {};
function withZ(fc, zs) {
  const lift = (c) => (typeof c[0] === "number" ? [c[0], c[1], 0] : c.map(lift));
  return { type: "FeatureCollection", features: fc.features.map((f, i) => {
    const z = zs[i] || 0, setz = (c) => (typeof c[0] === "number" ? [c[0], c[1], z] : c.map(setz));
    return { ...f, geometry: { ...f.geometry, coordinates: setz(f.geometry.coordinates) } };
  }) };
}
function sampleGround() {
  if (!P.terrain || !state.is3D || !map.getTerrain()) return;
  try {
    const fc = P.datasets[state.ds];
    // queryTerrainElevation is relative to the elevation under the map centre: add it back for absolute metres
    const base = (map.transform && map.transform.elevation) || 0;
    const zs = fc.features.map((f) => {
      const ring = f.geometry.type === "Polygon" ? f.geometry.coordinates[0] : f.geometry.coordinates[0][0];
      const c = ring.reduce((a, p) => [a[0] + p[0] / ring.length, a[1] + p[1] / ring.length], [0, 0]);
      const z = map.queryTerrainElevation(c); return z === null || z === undefined ? 0 : z + base;
    });
    if (zs.some((z) => z !== 0)) { ground[state.ds] = withZ(fc, zs); groundZ[state.ds] = zs; render(); }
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
        const z = state.is3D ? (num(f.properties.height) ?? P.defaultHeight) * P.exaggeration + 1 + (gz ? gz[i] : 0) : 0;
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
function render() {
  const aset = arrowSets(), dark = document.body.classList.contains("dark");
  overlay.setProps({ layers: [new deck.GeoJsonLayer({
    id: "buildings", data: data(), pickable: true, extruded: state.is3D, filled: true, stroked: true,
    getElevation: elevation, getFillColor: (f) => [...colorOf(f), Math.round(255 * state.bOpacity)],
    getLineColor: (f) => (f.properties.id === state.sel ? [226, 163, 63, 255] : [235, 235, 235, 80]),
    getLineWidth: (f) => (f.properties.id === state.sel ? 2 : 0.5), lineWidthUnits: "pixels",
    material: { ambient: 0.55, diffuse: 0.6, shininess: 20, specularColor: [60, 64, 70] },
    updateTriggers: { getFillColor: [state.attr.name, state.ds, state.bOpacity, String(state.fixed)], getLineColor: [state.sel], getLineWidth: [state.sel], getElevation: [state.ds] },
    onClick: (info) => { if (info.object) showPopup(info.object); else closePopup(); },
  }), ...aset.flatMap((x) => {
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
function legend() {
  const a = state.attr, el = $("legend"); el.innerHTML = "";
  if (state.fixed) { $("chartTitle").textContent = "Buildings"; $("chart").innerHTML = ""; arrowLegend(); return; }
  $("chartTitle").textContent = a.label;
  const head = `<h2 class="lt">${a.label}</h2>`;
  const counts = {};
  if (a.kind === "categorical") {
    el.innerHTML = head;
    for (const f of feats()) { const k = catKey(a, f.properties[a.name]) ?? "unlabeled"; counts[k] = (counts[k] || 0) + 1; }
    const keys = a.order.filter((k) => counts[k]); if (counts.unlabeled) keys.push("unlabeled");
    for (const k of keys) el.insertAdjacentHTML("beforeend", `<div class="sw"><i style="background:${k === "unlabeled" ? UNL : a.colors[k]}"></i>${k === "unlabeled" ? "Unlabeled" : a.labels[k] ?? pretty(k)}<span class="n">${counts[k]}</span></div>`);
    arrowLegend();
    chartBars(keys.map((k) => [k === "unlabeled" ? "Unlabeled" : a.labels[k] ?? pretty(k), counts[k], k === "unlabeled" ? UNL : a.colors[k]]));
    return;
  }
  const r = state.ranges[a.name];
  if (a.kind === "continuous") {
    el.innerHTML = head + `<div class="bar" style="background:linear-gradient(90deg,${a.palette.join(",")})"></div><div class="scale"><span>${fmt(r.lo, a)}</span><span>${fmt(r.hi, a)}</span></div>`;
  } else {
    const l = a.limit;
    el.innerHTML = head + `<div class="bar" style="background:linear-gradient(90deg,${a.worseIsHigh ? "#2ca02c,#e2c23f,#c0392b,#5c1a10" : "#5c1a10,#c0392b,#e2c23f,#2ca02c"})"></div><div class="scale"><span>${a.worseIsHigh ? "good" : "bad"}</span><span>limit ${l}${a.unit}</span><span>${a.worseIsHigh ? "bad" : "good"}</span></div><div class="crit">${a.criteria}</div>`;
  }
  arrowLegend();
  if (a.kind !== "continuous") { normChart(a, r); return; }
  const bins = 16, lo = r.vals.length ? r.vals[0] : 0, hi = a.kind === "continuous" ? r.hi : r.vals.length ? r.vals[r.vals.length - 1] : 1, w = (hi - lo) / bins || 1, cnt = new Array(bins).fill(0);
  for (const v of r.vals) cnt[Math.max(0, Math.min(bins - 1, Math.floor((v - lo) / w)))]++;
  const fake = (v) => (a.kind === "continuous" ? palette(a.palette, r.hi > r.lo ? (v - r.lo) / (r.hi - r.lo) : 0.5) : normColor(a, v));
  chartBars(cnt.map((c, i) => [fmt(lo + (i + 0.5) * w, a), c, rgb(fake(lo + (i + 0.5) * w))]), true);
}
// Norm compliance chart (as in the Berlin conference map): the line is the % of buildings that are equal or
// better than each value; the marker is the code limit, so its height is the share that complies.
function normChart(a, r) {
  const sgn = a.worseIsHigh ? 1 : -1, b = r.vals.map((v) => sgn * v).sort((x, y) => x - y), n = b.length;
  if (!n) { $("chart").innerHTML = ""; return; }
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
  const grad = `<linearGradient id="normGrad" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="#2ca02c"/><stop offset="${off(midB)}%" stop-color="#e2c23f"/>` +
    `<stop offset="${off(limitB)}%" stop-color="#c0392b"/><stop offset="100%" stop-color="#5c1a10"/></linearGradient>`;
  $("chart").innerHTML = `<svg viewBox="0 0 ${W} ${H}"><defs>${grad}</defs>${grid}${xt}<path d="${area}" fill="url(#normGrad)" opacity=".6"/><path d="${line}" fill="none" stroke="var(--fg)" stroke-width="1.8"/>` +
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
  el.insertAdjacentHTML("beforeend", "<div class='crit' style='margin-top:8px'>Arrows</div>" + state.arrows.map((a, i) =>
    `<label class="sw arrow-sw" style="cursor:pointer;color:var(--fg)"><input type="checkbox" data-i="${i}" ${state.arrowOff.has(i) ? "" : "checked"}>${swatch(a)}${a.label}</label>`).join("") + (note ? `<div class="crit">${note}</div>` : ""));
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
function chartBars(items, hist) {
  const W = 280, RH = 20, t = "fill:var(--fg);font:10px system-ui,sans-serif", g = "stroke:var(--line);stroke-width:1";
  const mx = Math.max(1, ...items.map((i) => i[1]));
  let s;
  if (hist) {
    const L = 36, B = 22, H = 118, pw = W - L - 6, ph = H - B - 6, yt = niceTicks(mx, 4), ymax = yt[yt.length - 1] || mx, bw = pw / items.length;
    s = `<svg viewBox="0 0 ${W} ${H}">`;
    yt.forEach((v) => { const y = 6 + ph - (v / ymax) * ph; s += `<line x1="${L}" x2="${W - 6}" y1="${y}" y2="${y}" style="${g}"/><text x="${L - 4}" y="${y + 3}" text-anchor="end" style="${t}">${fmtCount(v)}</text>`; });
    items.forEach((it, i) => { const h = (it[1] / ymax) * ph; s += `<rect x="${L + i * bw + 1}" y="${6 + ph - h}" width="${bw - 2}" height="${h}" fill="${it[2]}"><title>${it[0]}: ${it[1]}</title></rect>`; });
    const nx = Math.min(5, items.length);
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
  $("chart").innerHTML = s + "</svg>";
}

// ---- popup ----
function showPopup(f) {
  state.sel = f.properties.id; render();
  const attrs = Object.fromEntries(P.attributes.map((a) => [a.name, a]));
  const row = (c) => `<tr><td>${pretty(c)}</td><td>${fmt(f.properties[c], attrs[c])}</td></tr>`;
  const topicCols = state.popupCols || P.popupCols || ["id", "height", ...P.attributes.map((a) => a.name)];
  const main = [...new Set(["id", ...topicCols])].filter((c) => c in f.properties);
  const rest = Object.keys(f.properties).filter((c) => !main.includes(c) && !c.startsWith("_"));
  $("popup-body").innerHTML = `<table>${main.map(row).join("")}</table>` + (rest.length
    ? `<details><summary>All columns (${rest.length} more)</summary><table>${rest.map(row).join("")}</table></details>` : "");
  $("popup").classList.remove("hidden");
}
function closePopup() { state.sel = null; $("popup").classList.add("hidden"); render(); }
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
aSel.value = state.attr.name;
aSel.onchange = () => { if (aSel.value === "__none") setFixed(state.fixedHex); else setAttr(P.attributes.find((a) => a.name === aSel.value)); };
function setFixed(c) { state.fixedHex = c; state.fixed = hex(c); aSel.value = "__none"; legend(); rasterLegends(); render(); }
function setAttr(a) { state.fixed = null; state.attr = a; aSel.value = a.name; legend(); rasterLegends(); render(); }
const bmSel = $("basemap");
Object.entries(P.basemaps).forEach(([k, b]) => bmSel.add(new Option(b.label, k)));
bmSel.value = P.basemap;
bmSel.onchange = () => { const v = bmSel.value; const go = () => Object.keys(P.basemaps).forEach((k) => map.setLayoutProperty("bm-" + k, "visibility", k === v ? "visible" : "none")); map.isStyleLoaded() ? go() : map.once("load", go); };
function rasterLegendHTML(r) {
  if (r.legend && r.legend.type === "gradient") return `<div class="bar" style="background:linear-gradient(90deg,${r.legend.stops.join(",")})"></div><div class="scale"><span>${+r.legend.min.toFixed(1)}</span><span>${+r.legend.max.toFixed(1)}${r.legend.unit || ""}</span></div>`;
  if (r.legend && r.legend.type === "classes") return r.legend.items.map((c) => `<div class="sw"><i style="background:${c.color}"></i>${c.value}</div>`).join("");
  return "";
}
// A raster legend is redundant when it repeats the colours of the active building attribute
// (categorical: its colours are a subset of the attribute's; continuous: the same palette).
function redundantLegend(r, a) {
  if (!r.legend) return true;
  if (r.legend.type === "classes") {
    if (a.kind !== "categorical") return false;
    const have = new Set(Object.values(a.colors).map((c) => c.toLowerCase()));
    return r.legend.items.every((c) => have.has(c.color.toLowerCase()));
  }
  return a.kind !== "categorical" && (a.palette || []).join(",") === r.legend.stops.join(",");
}
// Presentation mode: legends of the visible rasters whose colours differ from the building legend.
function rasterLegends() {
  const el = $("rlegends"); if (!el) return;
  const rows = document.querySelectorAll("#rasters .rl");
  el.innerHTML = P.rasters.map((r, i) => {
    const row = rows[i], on = row && row.style.display !== "none" && row.querySelector("input[type=checkbox]").checked;
    return on && !redundantLegend(r, state.attr) ? `<h2 class="lt" style="display:block;margin-top:10px">${r.name}</h2>${rasterLegendHTML(r)}` : "";
  }).join("");
}
P.rasters.forEach((r, i) => {
  const d = document.createElement("div"); d.className = "rl";
  const lg = rasterLegendHTML(r);
  d.innerHTML = `<label class="chk"><input type="checkbox" ${r.visible ? "checked" : ""}> ${r.name}</label><input type="range" min="0" max="1" step="0.05" value="${r.opacity}">${lg}`;
  const [cb, sl] = d.querySelectorAll("input");
  const sync = () => map.setLayoutProperty("r" + i, "visibility", cb.checked ? "visible" : "none");
  cb.onchange = () => { sync(); rasterLegends(); }; sl.oninput = () => map.setPaintProperty("r" + i, "raster-opacity", +sl.value);
  $("rasters").appendChild(d);
});
if (!P.rasters.length) $("rasters").innerHTML = '<div class="crit">No raster layers.</div>';
function fit() { map.fitBounds((P.datasetBounds && P.datasetBounds[state.ds]) || P.bounds, { padding: 60, pitch: state.is3D ? pitch3d() : 0, duration: 500 }); }
function applyTerrain() {
  if (!P.terrain) return;
  try {
    if (state.is3D) { state.tries = 0; map.setTerrain({ source: "dem", exaggeration: state.exag }); map.once("idle", sampleGround); }
    else map.setTerrain(null);
  } catch (e) { console.warn("terrain unavailable", e); }
  $("terrain-box").classList.toggle("hidden", !(P.terrain && state.is3D));
}
function setThreeD(on) {
  if (!P.hasHeight) return;
  state.is3D = on; applyTerrain();
  $("btn3d").classList.toggle("on", on); map.easeTo({ pitch: on ? pitch3d() : 0, duration: 600 }); render(); }
function setDark(on) {
  document.body.classList.toggle("dark", on);
  $("btnTheme").innerHTML = on ? ICONS.sun : ICONS.moon;
  $("btnTheme").title = on ? "Light mode" : "Dark mode";
  if (["light", "dark"].includes(bmSel.value) && P.basemaps[on ? "dark" : "light"]) { bmSel.value = on ? "dark" : "light"; bmSel.onchange(); }
}
function setPlots(open) { $("right").classList.toggle("closed", !open); document.body.classList.toggle("plots-closed", !open); $("btnPlots").classList.toggle("on", open); }
function setPresentation(on) { document.body.classList.toggle("presentation", on); $("btnPresent").classList.toggle("on", on); }
document.addEventListener("keydown", (e) => {
  if (e.target instanceof HTMLSelectElement || e.target instanceof HTMLInputElement) return;
  if (e.key === "p" || e.key === "P") setPresentation(!document.body.classList.contains("presentation"));
  if (e.key === " ") { e.preventDefault(); setTour(!state.tour); }
});

// ---- topics ----
const whenReady = (fn) => (map.isStyleLoaded() ? fn() : map.once("load", fn));
function setRasters(names, avail) {
  const has = (r, list) => list.some((n) => r.name.toLowerCase().includes(n.toLowerCase())), shown = avail || names;
  let any = false;
  P.rasters.forEach((r, i) => {
    const row = document.querySelectorAll("#rasters .rl")[i], vis = has(r, shown) || has(r, names);
    row.style.display = vis ? "" : "none"; any = any || vis;
    const on = names.some((n) => r.name.toLowerCase().includes(n.toLowerCase())), cb = document.querySelectorAll("#rasters .rl")[i].querySelector("input[type=checkbox]");
    cb.checked = on; whenReady(() => map.setLayoutProperty("r" + i, "visibility", on ? "visible" : "none"));
  });
  let msg = $("rasters-none");
  if (!msg) { msg = document.createElement("div"); msg.id = "rasters-none"; msg.className = "crit"; msg.textContent = "No raster layers for this topic."; $("rasters").appendChild(msg); }
  msg.style.display = any ? "none" : "";
  rasterLegends();
}
function setTopic(t) {
  fillAttrs(t.attributes, t.fixedColor);
  const a = P.attributes.find((x) => x.name === t.colorBy && (!t.attributes || t.attributes.includes(x.name))) || P.attributes.find((x) => !t.attributes || t.attributes.includes(x.name));
  state.arrows = t.arrows || []; state.arrowOff = new Set(state.arrows.map((a, i) => (a.visible === false ? i : -1)).filter((i) => i >= 0)); state.popupCols = t.popup; state.topicIdx = P.topics.indexOf(t); $("topic").title = t.description || ""; closePopup();
  if (t.basemap && P.basemaps[t.basemap] && bmSel.value !== t.basemap) { bmSel.value = t.basemap; bmSel.onchange(); }
  setRasters(t.defaultRasters || t.rasters || [], t.availableRasters || (t.rasters || []).concat(t.defaultRasters || []));
  const want3d = t.view === "3d" && P.hasHeight;
  state.is3D = want3d; applyTerrain(); $("btn3d").classList.toggle("on", want3d);
  map.easeTo({ pitch: want3d ? pitch3d() : 0, bearing: want3d ? map.getBearing() : 0, duration: 600 });
  if (t.fixedColor) setFixed(t.fixedColor); else if (a) setAttr(a); else render();
}
if (P.topics && P.topics.length) {
  $("topic-row").classList.remove("hidden");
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
  if (cycleT > 8) { cycleT = 0; const i = P.attributes.indexOf(state.attr); setAttr(P.attributes[(i + 1) % P.attributes.length]); }
  raf = requestAnimationFrame(tickTour);
}
function setTour(on) { state.tour = on; $("btnPlay").classList.toggle("on", on); $("btnPlay").innerHTML = on ? ICONS.pause : ICONS.play; last = 0; if (on) raf = requestAnimationFrame(tickTour); }
["mousedown", "wheel", "touchstart"].forEach((ev) => $("map").addEventListener(ev, () => state.tour && setTour(false), { passive: true }));

$("closePlots").onclick = () => setPlots(false);
$("btn3d").classList.toggle("on", state.is3D);
if (!P.hasHeight) { $("btn3d").disabled = true; $("btn3d").style.opacity = 0.4; $("btn3d").title = "3D mode disabled: the buildings have no heights"; }
$("opBase").oninput = (e) => Object.keys(P.basemaps).forEach((k) => map.setPaintProperty("bm-" + k, "raster-opacity", +e.target.value));
state.exag = P.terrainExaggeration ?? 1.5; $("exTerrain").value = state.exag;
let exTimer = null;
$("exTerrain").oninput = (e) => {
  state.exag = +e.target.value; clearTimeout(exTimer);
  exTimer = setTimeout(() => { for (const k of Object.keys(ground)) { delete ground[k]; delete groundZ[k]; } applyTerrain(); render(); }, 250);
};
$("opBld").oninput = (e) => { state.bOpacity = +e.target.value; render(); };
setPlots(true);
if (P.basemap === "dark") setDark(true);
if (new URLSearchParams(window.location.search).has("presentation")) setPresentation(true);
window.fancymaps = { state, map, ground, groundZ };  // handle for debugging in the browser console
computeRanges(); legend(); render();
if (P.topics && P.topics.length) setTopic(P.topics[0]);
// the "i" attribution button starts collapsed (it opens on click)
function collapseAttribution() {
  const a = document.querySelector(".maplibregl-ctrl-attrib");
  if (a) { a.classList.remove("maplibregl-compact-show"); a.removeAttribute("open"); }
}
map.on("load", () => { applyTerrain(); collapseAttribution(); if (P.tour) setTour(true); });
map.once("idle", collapseAttribution);
setTimeout(collapseAttribution, 800);
})();
