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
const pretty = (s) => String(s).replace(/_/g, " ");

// the first topic's basemap is the starting basemap (switching at load time would leave it blank)
if (P.topics && P.topics.length && P.topics[0].basemap && P.basemaps[P.topics[0].basemap]) P.basemap = P.topics[0].basemap;
// expand the columnar datasets: properties = non-null column values
for (const ds of Object.values(P.datasets)) {
  if (!ds.cols) continue;
  const names = Object.keys(ds.cols);
  ds.features.forEach((f, i) => { const p = f.properties; for (const n of names) { const v = ds.cols[n][i]; if (v !== null && v !== undefined) p[n] = v; } });
  delete ds.cols;
}
const state = { arrowOff: new Set(), arrows: [], topicIdx: 0, popupCols: null, bOpacity: 0.9, ds: Object.keys(P.datasets)[0], attr: null, is3D: !!P.hasHeight, sel: null, tour: false, ranges: {} };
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
const map = new maplibregl.Map({ container: "map", style: { version: 8, sources, layers }, bounds: P.bounds, fitBoundsOptions: { padding: 60 }, pitch: P.hasHeight ? P.pitch : 0, maxPitch: 85, maxZoom: 24, attributionControl: { compact: true } });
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
    const zs = fc.features.map((f) => {
      const ring = f.geometry.type === "Polygon" ? f.geometry.coordinates[0] : f.geometry.coordinates[0][0];
      const c = ring.reduce((a, p) => [a[0] + p[0] / ring.length, a[1] + p[1] / ring.length], [0, 0]);
      const z = map.queryTerrainElevation(c); return z === null || z === undefined ? 0 : z;
    });
    if (zs.some((z) => z !== 0)) { ground[state.ds] = withZ(fc, zs); render(); }
  } catch (e) { console.warn("terrain sampling failed", e); }
}
function data() { return state.is3D && P.terrain && ground[state.ds] ? ground[state.ds] : P.datasets[state.ds]; }
// Direction arrows: one set per Arrow spec (degrees clockwise from north, optional length column in metres).
const arrowCache = {};
function arrowSets() {
  const out = [];
  state.arrows.forEach((sp, si) => {
    if (state.arrowOff.has(si)) return;
    const key = [state.ds, si, sp.col, sp.lengthCol, sp.length, sp.scale, sp.style, state.is3D, state.topicIdx].join("|");
    if (!arrowCache[key]) {
      const paths = [];
      for (const f of feats()) {
        const b = num(f.properties[sp.col]); if (b === null) continue;
        let L = sp.lengthCol ? num(f.properties[sp.lengthCol]) : sp.length;
        if (L === null) continue; L = Math.max(0.5, L * (sp.lengthCol ? sp.scale : 1));
        const ring = f.geometry.type === "Polygon" ? f.geometry.coordinates[0] : f.geometry.coordinates[0][0];
        const cx = ring.reduce((s, p) => s + p[0], 0) / ring.length, cy = ring.reduce((s, p) => s + p[1], 0) / ring.length;
        const kx = 111320 * Math.cos((cy * Math.PI) / 180), r = (b * Math.PI) / 180;
        const at = (d, ang) => [cx + (d * Math.sin(ang)) / kx, cy + (d * Math.cos(ang)) / 111320];
        const off = (p, d, ang) => [p[0] + (d * Math.sin(ang)) / kx, p[1] + (d * Math.cos(ang)) / 111320];
        const hl = Math.min(0.25 * L, 2.5);  // small arrow heads, never larger than 2.5 m
        const head = (tip, ang) => [off(off(tip, -hl, ang), hl * 0.6, ang + Math.PI / 2), tip, off(off(tip, -hl, ang), -hl * 0.6, ang + Math.PI / 2)];
        const th = Math.min(Math.max(0.1 * L, 0.5), 1.5);  // perpendicular tick half-length
        const tick = (p, ang) => [off(p, th, ang + Math.PI / 2), off(p, -th, ang + Math.PI / 2)];
        const z = state.is3D ? (num(f.properties.height) ?? P.defaultHeight) * P.exaggeration + 1 : 0;
        let path;
        const dim = sp.style === "dimension";
        if (sp.bidir) { const t1 = at(L / 2, r), t2 = at(-L / 2, r); path = dim ? [...tick(t2, r), t2, t1, ...tick(t1, r).reverse()] : [...head(t2, r + Math.PI), t2, t1, ...head(t1, r)]; }
        else { const tip = at(L, r), t0 = [cx, cy]; path = dim ? [...tick(t0, r), t0, tip, ...tick(tip, r).reverse()] : [t0, tip, ...head(tip, r)]; }
        paths.push({ path: path.map((p) => [p[0], p[1], z]) });
      }
      arrowCache[key] = paths;
    }
    out.push({ sp, data: arrowCache[key], key });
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
    transitions: { getFillColor: 300 },
    updateTriggers: { getFillColor: [state.attr.name, state.ds, state.bOpacity], getLineColor: [state.sel], getLineWidth: [state.sel], getElevation: [state.ds] },
    onClick: (info) => { if (info.object) showPopup(info.object); else closePopup(); },
  }), ...aset.map((x) => new deck.PathLayer({ id: "arrows-" + x.key, data: x.data, getPath: (d) => d.path, getColor: [...hex(x.sp.color), 245],
      getWidth: 2.2, widthUnits: "pixels", capRounded: true, jointRounded: true, pickable: false }))] });
}

// ---- legend & chart ----
function legend() {
  const a = state.attr, el = $("legend"); el.innerHTML = ""; $("chartTitle").textContent = a.label;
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
  const bins = 16, lo = r.vals.length ? r.vals[0] : 0, hi = a.kind === "continuous" ? r.hi : r.vals.length ? r.vals[r.vals.length - 1] : 1, w = (hi - lo) / bins || 1, cnt = new Array(bins).fill(0);
  for (const v of r.vals) cnt[Math.max(0, Math.min(bins - 1, Math.floor((v - lo) / w)))]++;
  const fake = (v) => (a.kind === "continuous" ? palette(a.palette, r.hi > r.lo ? (v - r.lo) / (r.hi - r.lo) : 0.5) : normColor(a, v));
  chartBars(cnt.map((c, i) => [fmt(lo + (i + 0.5) * w, a), c, rgb(fake(lo + (i + 0.5) * w))]), true);
}
function arrowLegend() {
  if (!state.arrows.length) return;
  const el = $("legend");
  el.insertAdjacentHTML("beforeend", "<div class='crit' style='margin-top:8px'>Arrows</div>" + state.arrows.map((a, i) =>
    `<label class="sw arrow-sw" style="cursor:pointer;color:var(--fg)"><input type="checkbox" data-i="${i}" ${state.arrowOff.has(i) ? "" : "checked"}>` +
    `<i style="background:${a.color};height:3px;border:0;margin:0"></i>${a.label}</label>`).join(""));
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
  const rest = Object.keys(f.properties).filter((c) => !main.includes(c));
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
function fillAttrs(names) {
  aSel.innerHTML = "";
  const list = P.attributes.filter((a) => !names || names.includes(a.name));
  for (const f of [...new Set(list.map((a) => a.family))]) {
    const group = list.filter((a) => a.family === f);
    const parent = group.length > 1 ? aSel.appendChild(Object.assign(document.createElement("optgroup"), { label: pretty(f) })) : aSel;
    group.forEach((a) => parent.appendChild(new Option(a.label, a.name)));
  }
}
fillAttrs(null);
aSel.value = state.attr.name;
aSel.onchange = () => setAttr(P.attributes.find((a) => a.name === aSel.value));
function setAttr(a) { state.attr = a; aSel.value = a.name; legend(); rasterLegends(); render(); }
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
function fit() { map.fitBounds(P.bounds, { padding: 60, pitch: state.is3D ? P.pitch : 0, duration: 500 }); }
function applyTerrain() {
  if (!P.terrain) return;
  try {
    if (state.is3D) { map.setTerrain({ source: "dem", exaggeration: 1 }); map.once("idle", sampleGround); }
    else map.setTerrain(null);
  } catch (e) { console.warn("terrain unavailable", e); }
}
function setThreeD(on) {
  if (!P.hasHeight) return;
  state.is3D = on; applyTerrain();
  $("btn3d").classList.toggle("on", on); map.easeTo({ pitch: on ? P.pitch : 0, duration: 600 }); render(); }
function setDark(on) {
  document.body.classList.toggle("dark", on);
  $("btnTheme").innerHTML = on ? ICONS.sun : ICONS.moon;
  $("btnTheme").title = on ? "Light mode" : "Dark mode";
  if (["light", "dark"].includes(bmSel.value) && P.basemaps[on ? "dark" : "light"]) { bmSel.value = on ? "dark" : "light"; bmSel.onchange(); }
}
function setPlots(open) { $("right").classList.toggle("closed", !open); $("btnPlots").classList.toggle("on", open); }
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
  fillAttrs(t.attributes);
  const a = P.attributes.find((x) => x.name === t.colorBy && (!t.attributes || t.attributes.includes(x.name))) || P.attributes.find((x) => !t.attributes || t.attributes.includes(x.name));
  state.arrows = t.arrows || []; state.arrowOff = new Set(); state.popupCols = t.popup; state.topicIdx = P.topics.indexOf(t); $("topic").title = t.description || ""; closePopup();
  if (t.basemap && P.basemaps[t.basemap] && bmSel.value !== t.basemap) { bmSel.value = t.basemap; bmSel.onchange(); }
  setRasters(t.rasters || [], t.availableRasters);
  const want3d = t.view === "3d" && P.hasHeight;
  state.is3D = want3d; applyTerrain(); $("btn3d").classList.toggle("on", want3d);
  map.easeTo({ pitch: want3d ? P.pitch : 0, bearing: want3d ? map.getBearing() : 0, duration: 600 });
  if (a) setAttr(a); else render();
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
$("opBld").oninput = (e) => { state.bOpacity = +e.target.value; render(); };
setPlots(true);
if (P.basemap === "dark") setDark(true);
if (new URLSearchParams(window.location.search).has("presentation")) setPresentation(true);
computeRanges(); legend(); render();
if (P.topics && P.topics.length) setTopic(P.topics[0]);
map.on("load", () => { applyTerrain(); if (P.tour) setTour(true); });
})();
