"""Notebook widgets: AOI selection, file picking and cluster-to-label matching.

Needs the ``widgets`` extra (ipyleaflet, ipywidgets, geopy). All widgets accept preset
arguments and an ``auto_accept`` flag (or env ``FANCYMAPS_AUTO_ACCEPT=1``) so notebooks
can run unattended.
"""

from __future__ import annotations

import contextlib
import logging
import math
import os
import tempfile
import warnings
from collections.abc import Sequence
from pathlib import Path
from typing import Any

import geopandas as gpd
import numpy as np
from shapely.geometry import box, shape
from shapely.geometry.base import BaseGeometry

logger = logging.getLogger(__name__)

USER_AGENT = "fancymaps-notebook-widgets"
# Okabe-Ito colorblind-safe colours; shapes also differ by line style (solid vs dashed).
CURRENT_COLOR = "#D55E00"   # vermillion: selected, editable AOI (solid, filled)
ORIGINAL_COLOR = "#0072B2"  # blue: AOI as originally loaded (dashed, no fill)
BASEMAPS = {
    "Esri street map": ("https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}",
                        "Tiles &copy; Esri", 19),
    "Esri topographic": ("https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}",
                         "Tiles &copy; Esri", 19),
    "Esri light gray": ("https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}",
                        "Tiles &copy; Esri", 16),
    "Esri satellite": ("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
                       "Tiles &copy; Esri", 19),
    "Esri Clarity (sharper satellite)": (
        "https://clarity.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
        "Tiles &copy; Esri", 19),
    "Sentinel-2 cloudless (EOX)": (
        "https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2021_3857/default/g/{z}/{y}/{x}.jpg",
        "Sentinel-2 cloudless by EOX", 15),
    "Google hybrid": ("https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}", "&copy; Google", 20),
    "Google satellite": ("https://mt1.google.com/vt/lyrs=s&x={x}&y={y}&z={z}", "&copy; Google", 20),
}
PALETTE = ["#e41a1c", "#377eb8", "#4daf4a", "#984ea3", "#ff7f00", "#ffd92f", "#a65628", "#f781bf"]


# -- pure logic -------------------------------------------------------------
def env_auto_accept(auto_accept: bool | None = None) -> bool:
    """Resolve auto-accept: explicit argument, else env ``FANCYMAPS_AUTO_ACCEPT``."""
    if auto_accept is not None:
        return bool(auto_accept)
    return os.environ.get("FANCYMAPS_AUTO_ACCEPT", "").strip().lower() in ("1", "true", "yes")


def bbox_to_polygon(minx: float, miny: float, maxx: float, maxy: float) -> BaseGeometry:
    """Build a polygon from an EPSG:4326 bounding box, validating the values."""
    minx, miny, maxx, maxy = (float(v) for v in (minx, miny, maxx, maxy))
    if not (-180 <= minx < maxx <= 180 and -90 <= miny < maxy <= 90):
        raise ValueError("bbox must satisfy -180<=minx<maxx<=180 and -90<=miny<maxy<=90 (EPSG:4326)")
    return box(minx, miny, maxx, maxy)


def parse_geocode(result: Any) -> tuple[BaseGeometry, str]:
    """Extract ``(geometry, display_name)`` from a geopy/Nominatim result.

    Uses the GeoJSON polygon when present, else the bounding box, else the point (small box).
    """
    raw = getattr(result, "raw", result)
    name = raw.get("display_name", "place")
    gj = raw.get("geojson")
    if gj and gj.get("type") in ("Polygon", "MultiPolygon"):
        return shape(gj), name
    bb = raw.get("boundingbox")  # [south, north, west, east] as strings
    if bb:
        s, n, w, e = (float(v) for v in bb)
        return box(w, s, e, n), name
    lat, lon = float(raw["lat"]), float(raw["lon"])
    return box(lon - 0.002, lat - 0.002, lon + 0.002, lat + 0.002), name


def geocode_place(place: str) -> tuple[BaseGeometry, str]:
    """Geocode a place name with Nominatim (one request) and return its polygon."""
    from geopy.geocoders import Nominatim

    res = Nominatim(user_agent=USER_AGENT, timeout=15).geocode(place, geometry="geojson")
    if res is None:
        raise ValueError(f"Place not found: {place!r}")
    return parse_geocode(res)


def area_km2(geom: BaseGeometry) -> float:
    """Approximate area in km2 of an EPSG:4326 geometry (local equal-area projection)."""
    g = gpd.GeoSeries([geom], crs=4326)
    return float(g.to_crs(g.estimate_utm_crs()).area.iloc[0] / 1e6)


def read_polygon_file(path: str | Path) -> BaseGeometry:
    """Read a vector file and return the union of its polygons in EPSG:4326."""
    gdf = gpd.read_file(path)
    if gdf.crs is None:
        gdf = gdf.set_crs(4326)
    gdf = gdf.to_crs(4326)
    gdf = gdf[gdf.geometry.notna() & gdf.geometry.geom_type.isin(["Polygon", "MultiPolygon"])]
    if gdf.empty:
        raise ValueError(f"No polygon found in {path}")
    return gdf.geometry.union_all() if hasattr(gdf.geometry, "union_all") else gdf.unary_union


def clean_polygon(geom: BaseGeometry, max_vertices: int = 5000) -> BaseGeometry:
    """Fix validity and gently simplify huge polygons (about 1 m tolerance steps)."""
    if not geom.is_valid:
        geom = geom.buffer(0)
    tol = 1e-5
    while sum(len(p.exterior.coords) for p in getattr(geom, "geoms", [geom])) > max_vertices:
        geom = geom.simplify(tol, preserve_topology=True)
        tol *= 2
    return geom


def validate_mapping(mapping: dict, ids: Sequence[int], labels: Sequence[str],
                     unique: bool = False) -> dict:
    """Check every id has a valid label (and optionally that labels are unique)."""
    missing = [i for i in ids if mapping.get(i) not in labels]
    if missing:
        raise ValueError(f"Cluster ids without a valid label: {missing}")
    if unique and len({mapping[i] for i in ids}) < len(ids):
        raise ValueError("Each label may only be used once")
    return {int(i): mapping[i] for i in ids}


def _in_colab() -> bool:
    try:
        import google.colab  # noqa: F401
        return True
    except ImportError:
        return False


def _setup_colab():
    if _in_colab():
        from google.colab import output
        output.enable_custom_widget_manager()


def fit_map(map_, minx: float, miny: float, maxx: float, maxy: float) -> None:
    """Centre and zoom an ipyleaflet map on a box (degrees).

    ``fit_bounds`` is ignored while the map is not yet drawn in the frontend, so the centre and the
    zoom are set directly as well.

    Args:
        map_: The ``ipyleaflet.Map``.
        minx: West edge.
        miny: South edge.
        maxx: East edge.
        maxy: North edge.
    """
    dlon, dlat = max(maxx - minx, 1e-6), max(maxy - miny, 1e-6)
    zoom = math.floor(min(math.log2(800 * 360 / (256 * dlon)), math.log2(450 * 180 / (256 * dlat) / 1.1)))
    map_.center = ((miny + maxy) / 2, (minx + maxx) / 2)
    map_.zoom = int(min(19, max(1, zoom)))
    with contextlib.suppress(Exception):  # the frontend may not be there yet
        map_.fit_bounds([[miny, minx], [maxy, maxx]])


def _display(w):
    from IPython.display import display
    display(w)


def _base_layer(L, name):
    """Tile layer of ``BASEMAPS[name]`` (never ipyleaflet's default OpenStreetMap)."""
    url, attr, maxz = BASEMAPS[name]
    return L.TileLayer(url=url, attribution=attr, max_zoom=24, max_native_zoom=maxz, name=name, base=True)


def _basemap_dropdown(map_, L, W, default="Esri satellite"):
    """Add a basemap switcher (satellite types included) to an ipyleaflet map; return the dropdown."""
    def swap(name):
        url, attr, maxz = BASEMAPS[name]
        new = L.TileLayer(url=url, attribution=attr, max_zoom=24, max_native_zoom=maxz, name=name, base=True)
        others = [lyr for lyr in map_.layers if not getattr(lyr, "base", False)]
        map_.layers = (new, *others)  # basemap always below the overlays

    dd = W.Dropdown(options=list(BASEMAPS), value=default, description="Basemap",
                    layout=W.Layout(width="320px"))
    dd.observe(lambda c: swap(c["new"]), "value")
    swap(default)
    return dd


# -- AOI ---------------------------------------------------------------------
class AOISelector:
    """Interactive AOI chooser. See :func:`select_aoi`."""

    def __init__(self, file=None, place=None, bbox=None, auto_accept=None,
                 max_area_km2: float | None = 50.0):
        import ipyleaflet as L
        import ipywidgets as W

        _setup_colab()
        self.max_area_km2 = max_area_km2
        self._aoi: gpd.GeoDataFrame | None = None
        self._candidate: BaseGeometry | None = None
        self._W, self._L = W, L
        self.map = L.Map(center=(20, 0), zoom=1, max_zoom=24, scroll_wheel_zoom=True, layout=W.Layout(height="450px"),
                         basemap=_base_layer(L, "Esri street map"))
        self._ref_layer = None
        self._base = None
        self.basemap = W.Dropdown(options=list(BASEMAPS), value="Esri street map", description="Basemap",
                                  layout=W.Layout(width="260px"))
        self.basemap.observe(lambda c: self._set_basemap(c["new"]), "value")
        self.legend = W.HTML(
            f"<span style='display:inline-block;width:26px;height:12px;background:{CURRENT_COLOR}55;"
            f"border:3px solid {CURRENT_COLOR};vertical-align:middle'></span> Selected AOI (editable, last one you touched) "
            f"&nbsp;&nbsp;<span style='display:inline-block;width:26px;height:12px;"
            f"border:3px dashed {ORIGINAL_COLOR};vertical-align:middle'></span> Original AOI (as loaded)")
        self._history: list[BaseGeometry | None] = []
        self._original: BaseGeometry | None = None
        # Editable AOI: the polygon lives in the draw layer, so its corners can be dragged
        # (edit tool), it can be deleted (trash tool) and a new one drawn (polygon/rectangle).
        _shape = {"shapeOptions": {"color": CURRENT_COLOR, "weight": 4, "fillOpacity": 0.25}}
        self.draw = L.DrawControl(polygon=_shape, rectangle=_shape,
                                  circle={}, circlemarker={}, polyline={}, marker={},
                                  edit=True, remove=True)
        self.draw.on_draw(self._on_draw)
        self.map.add(self.draw)
        self._set_basemap("Esri street map")
        self.msg = W.HTML()
        # one panel with every way of choosing the AOI
        self.path_txt = W.Text(placeholder="path to .gpkg/.geojson/.shp/.zip", description="Path",
                               layout=W.Layout(width="320px"))
        self.upload = W.FileUpload(accept="", multiple=False, description="Upload")
        self.load_btn = W.Button(description="Load file")
        self.load_btn.on_click(lambda _: self._guard(lambda: self.set_file(self._file_path())))
        self.upload.observe(lambda _: self._guard(lambda: self.set_file(self._file_path())), "value")
        self.place_txt = W.Text(placeholder="e.g. Panama City, Panama", description="Place",
                                layout=W.Layout(width="320px"))
        self.search_btn = W.Button(description="Search")
        self.search_btn.on_click(lambda _: self._guard(lambda: self.set_place(self.place_txt.value)))
        self.bb = [W.FloatText(value=v, description=n, layout=W.Layout(width="150px"))
                   for n, v in zip(("minx", "miny", "maxx", "maxy"), (0.0, 0.0, 0.0, 0.0))]
        self.bb_btn = W.Button(description="Use bbox")
        self.bb_btn.on_click(lambda _: self._guard(
            lambda: self.set_bbox([b.value for b in self.bb])))
        self.undo_btn = W.Button(description="Undo", icon="undo", disabled=True)
        self.undo_btn.on_click(lambda _: self._guard(self.undo))
        self.reset_btn = W.Button(description="Reset", icon="refresh", disabled=True)
        self.reset_btn.on_click(lambda _: self._guard(self.reset))
        self.clear_btn = W.Button(description="Clear AOI", icon="trash", disabled=True)
        self.clear_btn.on_click(lambda _: self._guard(self.clear))
        self.accept_btn = W.Button(description="Accept AOI", button_style="success", disabled=True)
        self.accept_btn.on_click(lambda _: self._guard(self.accept))
        help_ = W.HTML("<small>Use the map toolbar to <b>draw</b> a polygon/rectangle, "
                       "<b>edit</b> (drag the corners, then Save) or <b>delete</b> the AOI. "
                       "Undo steps back, Reset returns to the original AOI.</small>")
        self.widget = W.VBox([
            W.HBox([W.HTML("<b>File</b>"), self.upload, self.path_txt, self.load_btn]),
            W.HBox([W.HTML("<b>Place</b>"), self.place_txt, self.search_btn]),
            W.HBox([W.HTML("<b>BBox</b>"), *self.bb, self.bb_btn],
                   layout=W.Layout(flex_flow="row wrap")),
            help_, W.HBox([self.basemap, self.legend], layout=W.Layout(align_items='center')), self.map,
            W.HBox([self.undo_btn, self.reset_btn, self.clear_btn, self.accept_btn]), self.msg])
        auto = env_auto_accept(auto_accept)
        try:
            if file is not None:
                self.set_file(file)
            elif place is not None:
                self.set_place(place)
            elif bbox is not None:
                self.set_bbox(bbox)
            if auto and self._candidate is not None:
                self.accept()
        except Exception as e:  # keep widget usable; headless runs fail on a missing AOI
            self._say(f"Error: {e}", "red")
            if auto:
                raise

    # -- helpers
    def _say(self, text, color="black"):
        self.msg.value = f"<span style='color:{color}'>{text}</span>"

    def _guard(self, fn):
        try:
            fn()
        except Exception as e:
            logger.exception("Widget action failed")
            self._say(f"Error: {e}", "red")

    def _file_path(self):
        if self.upload.value:
            item = self.upload.value[0] if isinstance(self.upload.value, (tuple, list)) \
                else next(iter(self.upload.value.values()))
            name = item["name"] if isinstance(item, dict) else item.name
            content = item["content"] if isinstance(item, dict) else item.content
            d = Path(tempfile.mkdtemp(prefix="fancymaps_aoi_"))
            p = d / Path(name).name
            p.write_bytes(bytes(content))
            return p
        if self.path_txt.value.strip():
            return self.path_txt.value.strip()
        raise ValueError("Choose a file or type a path")

    def _polygons(self):
        out = []
        for f in (self.draw.data or []):
            g = f.get("geometry") or {}
            if g.get("type") in ("Polygon", "MultiPolygon"):
                out.append(shape(g))
        return out

    def _on_draw(self, _ctl, action, geo_json):
        def run():
            if action == "created":
                geom = shape(geo_json["geometry"])
            else:  # edited / deleted: read the draw layer's current state
                polys = self._polygons()
                if not polys:
                    self._set_candidate(None, record=True)
                    self._say("AOI deleted. Draw a new one, or load a file / place / bbox.")
                    return
                cur = self._candidate
                # the touched polygon is the one that differs from the selected AOI
                changed = [g for g in polys if cur is None or not g.equals_exact(cur, 1e-9)]
                geom = (changed or polys)[-1]
            label = "Edited polygon" if action == "edited" else "Drawn polygon"
            self._show(geom, label, fit=False, original=False)
            self._load_draw(self._candidate)  # exactly one editable polygon: the selected AOI
        self._guard(run)

    def _set_candidate(self, geom, record=True):
        if record:
            self._history.append(self._candidate)
        self._candidate = geom
        has = geom is not None
        self.accept_btn.disabled = not has
        self.clear_btn.disabled = not has
        self.undo_btn.disabled = not self._history
        self.reset_btn.disabled = self._original is None
        self._update_reference()

    def _load_draw(self, geom):
        feats = [] if geom is None else [{"type": "Feature", "properties": {"style": {
            "color": CURRENT_COLOR, "weight": 4, "fillOpacity": 0.25}}, "geometry":
            gpd.GeoSeries([geom], crs=4326).__geo_interface__["features"][0]["geometry"]}]
        self.draw.data = feats

    def _zoom_to(self, geom, margin: float = 0.6):
        """Zoom to ``geom`` with a margin around it (a fraction of its size on every side)."""
        minx, miny, maxx, maxy = geom.bounds
        dx, dy = max(maxx - minx, 1e-4) * margin, max(maxy - miny, 1e-4) * margin
        fit_map(self.map, max(minx - dx, -180), max(miny - dy, -85), min(maxx + dx, 180), min(maxy + dy, 85))

    def _zoom_world(self):
        self.map.center, self.map.zoom = (20, 0), 1

    def _set_basemap(self, name):
        url, attr, maxz = BASEMAPS[name]
        new = self._L.TileLayer(url=url, attribution=attr, max_zoom=24, max_native_zoom=maxz, name=name, base=True)
        for lyr in list(self.map.layers):
            if getattr(lyr, "base", False):
                self.map.remove(lyr)
        self.map.add(new)
        # keep reference AOI above the basemap
        if self._ref_layer is not None:
            self.map.remove(self._ref_layer)
            self.map.add(self._ref_layer)

    def _update_reference(self):
        """Draw the original AOI as a dashed blue outline (hidden while identical to the selected)."""
        if self._ref_layer is not None:
            self.map.remove(self._ref_layer)
            self._ref_layer = None
        o, c = self._original, self._candidate
        if o is not None and (c is None or not o.equals(c)):
            self._ref_layer = self._L.GeoJSON(
                data=gpd.GeoSeries([o], crs=4326).__geo_interface__,
                style={"color": ORIGINAL_COLOR, "weight": 5, "dashArray": "12 8",
                       "fill": False, "fillOpacity": 0, "opacity": 1})
            self.map.add(self._ref_layer)

    def _show(self, geom, label, fit=True, original=True, record=True):
        geom = clean_polygon(geom)
        self._set_candidate(geom, record)
        if original:
            self._original = geom
            self.reset_btn.disabled = False
            self._update_reference()
        if fit or original:
            self._load_draw(geom)
        self._update_reference()
        if fit:
            self._zoom_to(geom)
        a = area_km2(geom)
        warn = ""
        if self.max_area_km2 and a > self.max_area_km2:
            warn = (f" <b style='color:#b45f06'>Warning: {a:,.0f} km2 exceeds {self.max_area_km2:g} "
                    "km2; building-level pipelines may be very slow.</b>")
            warnings.warn(f"AOI is {a:,.0f} km2 (> {self.max_area_km2:g} km2)")
        self._say(f"{label}: {a:,.2f} km2.{warn} Press 'Accept AOI'.")
        self.accept_btn.disabled = False

    # -- public
    def set_file(self, path):
        """Load the AOI candidate from a vector file."""
        self._show(read_polygon_file(path), f"File {Path(path).name}")

    def set_place(self, place: str):
        """Geocode ``place`` and show the resulting polygon as the candidate."""
        geom, name = geocode_place(place)
        self.place_txt.value = place
        self._show(geom, name)

    def set_bbox(self, bbox):
        """Set the candidate from ``(minx, miny, maxx, maxy)`` in EPSG:4326."""
        for w, v in zip(self.bb, bbox):
            w.value = float(v)
        self._show(bbox_to_polygon(*bbox), "Bounding box")

    def undo(self):
        """Step back to the previous AOI state (or none)."""
        if not self._history:
            return
        prev = self._history.pop()
        self._candidate = prev
        self._load_draw(prev)
        self._set_candidate(prev, record=False)
        if prev is None:
            self._zoom_world()
            self._say("No AOI. Draw one, or load a file / place / bbox.")
        else:
            self._show(prev, "Undone", fit=True, original=False, record=False)

    def reset(self):
        """Return to the last AOI loaded from file / place / bbox."""
        if self._original is not None:
            self._show(self._original, "Reset to original AOI", fit=True, original=False)

    def clear(self):
        """Delete the displayed AOI (can be undone)."""
        self._load_draw(None)
        self._set_candidate(None)
        self._zoom_world()
        self._say("AOI cleared. Draw a new one, or load a file / place / bbox.")

    def accept(self):
        """Accept the displayed candidate as the AOI."""
        if self._candidate is None:
            raise ValueError("No AOI to accept yet")
        self._aoi = gpd.GeoDataFrame({"name": ["aoi"]}, geometry=[self._candidate], crs=4326)
        self._say(f"AOI accepted ({area_km2(self._candidate):,.2f} km2).", "green")
        self.accept_btn.disabled = True
        return self._aoi

    @property
    def aoi(self) -> gpd.GeoDataFrame | None:
        """Accepted AOI (GeoDataFrame, EPSG:4326).

        Continuing past the map counts as acceptance: if a polygon is displayed but the
        button was not pressed, the displayed (possibly edited) polygon is accepted now.
        """
        if self._candidate is not None and (
                self._aoi is None or not self._aoi.geometry.iloc[0].equals(self._candidate)):
            self.accept()
        return self._aoi

    @property
    def polygon(self) -> BaseGeometry | None:
        """Accepted polygon (EPSG:4326) or None."""
        a = self.aoi
        return None if a is None else a.geometry.iloc[0]

    @property
    def bounds(self) -> tuple[float, float, float, float] | None:
        """Accepted ``(minx, miny, maxx, maxy)`` or None."""
        a = self.aoi
        return None if a is None else tuple(a.total_bounds)

    def _ipython_display_(self):
        _display(self.widget)


def select_aoi(file=None, place=None, bbox=None, auto_accept=None,
               max_area_km2: float | None = 50.0, confirm: bool = True) -> AOISelector:
    """Show the AOI selector (file / place / bbox) and return it.

    Args:
        file: Polygon file path to preload.
        place: Place name to geocode and preload.
        bbox: ``(minx, miny, maxx, maxy)`` EPSG:4326 to preload.
        auto_accept: Accept immediately; default from env ``FANCYMAPS_AUTO_ACCEPT``.
        max_area_km2: Warn when the AOI is larger than this (None disables).
        confirm: ``False`` accepts the preloaded AOI at once and shows no map. A map with the AOI and the
            Accept button is shown for a file, a place, a bbox or a drawing, unless auto-accept is on.

    Returns:
        AOISelector; read ``.aoi`` (GeoDataFrame EPSG:4326) after accepting.
    """
    sel = AOISelector(file, place, bbox, auto_accept if confirm else True, max_area_km2)
    if sel._aoi is None or not (confirm is False or env_auto_accept(auto_accept)):
        _display(sel.widget)
    return sel


# -- file picker ---------------------------------------------------------------
class FilePicker:
    """Upload or type a path; ``.path`` holds the resulting local path."""

    def __init__(self, label="Choose a file", types: Sequence[str] | None = None, preset=None):
        import ipywidgets as W

        _setup_colab()
        self.path: str | None = None
        self.types = list(types or [])
        self.upload = W.FileUpload(accept=",".join(self.types), multiple=False, description="Upload")
        self.txt = W.Text(placeholder="or type a local path", description="Path")
        self.out = W.HTML()
        self.upload.observe(self._on_upload, "value")
        self.txt.continuous_update = False
        self.txt.observe(lambda c: self.set(c["new"]), "value")
        self.widget = W.VBox([W.HTML(f"<b>{label}</b>"), W.HBox([self.upload, self.txt]), self.out])
        if preset:
            self.set(preset)

    def set(self, path):
        """Set the path (must exist)."""
        p = Path(str(path)).expanduser()
        if not p.exists():
            self.out.value = f"<span style='color:red'>Not found: {p}</span>"
            return
        self.path = str(p)
        self.out.value = f"<span style='color:green'>Selected: {p}</span>"

    def _on_upload(self, _):
        v = self.upload.value
        item = v[0] if isinstance(v, (tuple, list)) else next(iter(v.values()))
        name = item["name"] if isinstance(item, dict) else item.name
        content = item["content"] if isinstance(item, dict) else item.content
        d = Path(tempfile.mkdtemp(prefix="fancymaps_file_"))
        (d / Path(name).name).write_bytes(bytes(content))
        self.set(d / Path(name).name)

    def _ipython_display_(self):
        _display(self.widget)


def pick_file(label: str = "Choose a file", types: Sequence[str] | None = None,
              preset: str | None = None) -> FilePicker:
    """Show a file chooser (upload or path); read ``.path`` afterwards.

    Args:
        label: Text shown above the chooser.
        types: Accepted extensions, e.g. ``[".gpkg", ".geojson"]``.
        preset: Local path to preselect (headless use).

    Returns:
        FilePicker with ``.path`` (str or None).
    """
    fp = FilePicker(label, types, preset)
    _display(fp.widget)
    return fp


# -- class matcher ---------------------------------------------------------------
class ClassMatcher:
    """Match integer cluster ids to labels on a map. See :func:`match_classes`."""

    def __init__(self, clusters, labels, preset=None, auto_accept=None, column="cluster",
                 raster_bounds=None, title="Match each cluster to a label", unique=False):
        import ipyleaflet as L
        import ipywidgets as W

        _setup_colab()
        self.labels = list(labels)
        self.unique = unique
        self._mapping: dict[int, str] | None = None
        self.column = column
        gdf, raster = None, None
        if isinstance(clusters, gpd.GeoDataFrame):
            gdf = clusters.to_crs(4326)
            ids = sorted(int(i) for i in gdf[column].dropna().unique())
        else:
            from .rasters import RasterLayer
            raster = clusters if isinstance(clusters, RasterLayer) else RasterLayer(
                clusters, "clusters", bounds=raster_bounds)
            arr = self._raster_values(raster)
            ids = sorted(int(i) for i in np.unique(arr[np.isfinite(arr)]))
        self.ids = ids
        self.colors = {i: PALETTE[n % len(PALETTE)] for n, i in enumerate(ids)}
        self.map = L.Map(center=(0, 0), zoom=2, max_zoom=24, scroll_wheel_zoom=True, basemap=_base_layer(L, "Esri satellite"),
                         layout=W.Layout(height="450px"))
        self._draw_clusters(L, gdf, raster)
        self.dropdowns = {i: W.Dropdown(options=[""] + self.labels, value="",
                                        description=f"id {i}") for i in ids}
        legend = "".join(f"<span style='background:{c};padding:0 8px;margin-right:4px'>&nbsp;</span>"
                         f"id {i} &nbsp; " for i, c in self.colors.items())
        self.msg = W.HTML()
        self.confirm_btn = W.Button(description="Confirm", button_style="success")
        self.confirm_btn.on_click(lambda _: self._try_confirm())
        self.basemap = _basemap_dropdown(self.map, L, W)
        self.widget = W.VBox([W.HTML(f"<b>{title}</b><br>{legend}"), self.basemap, self.map,
                              W.HBox([W.HBox([W.HTML(f"<span style='display:inline-block;width:22px;height:22px;border-radius:4px;"
                                                    f"background:{self.colors[i]};border:1px solid #444'></span>",
                                                    layout=W.Layout(width="28px")), d],
                                                   layout=W.Layout(align_items="center", margin="0 14px 4px 0"))
                                       for i, d in self.dropdowns.items()], layout=W.Layout(flex_flow="row wrap")),
                              self.msg, self.confirm_btn])
        if preset:
            for i, lab in preset.items():
                if int(i) in self.dropdowns:
                    self.dropdowns[int(i)].value = lab
        if env_auto_accept(auto_accept):
            self.confirm()

    @staticmethod
    def _raster_values(raster):
        if isinstance(raster.source, (str, Path)):
            import rasterio
            with rasterio.open(raster.source) as s:
                a = s.read(1, masked=True).astype("float64")
                return np.asarray(a.filled(np.nan))
        a = np.asarray(raster.source, dtype="float64")
        return a[0] if a.ndim == 3 else a

    def _draw_clusters(self, L, gdf, raster):
        if gdf is not None:
            feats = gdf[[self.column, "geometry"]].copy()
            feats["_c"] = feats[self.column].map(lambda v: self.colors.get(int(v), "#888") if not math.isnan(v) else "#888")
            gj = L.GeoJSON(
                data=feats.__geo_interface__,
                style_callback=lambda f: {"color": f["properties"]["_c"],
                                          "fillColor": f["properties"]["_c"], "weight": 1,
                                          "fillOpacity": 0.6})
            self.map.add(gj)
            minx, miny, maxx, maxy = gdf.total_bounds
        else:
            from .rasters import RasterLayer
            r = RasterLayer(raster.source, raster.name, classes=self.colors, opacity=0.8,
                            bounds=raster.bounds, max_pixels=raster.max_pixels, nodata=raster.nodata)
            d = r.to_js()
            (w, n), (e, _), _, (_, s) = d["coordinates"]
            self.map.add(L.ImageOverlay(url=d["url"], bounds=((s, w), (n, e)), opacity=0.8))
            minx, miny, maxx, maxy = w, s, e, n
        fit_map(self.map, minx, miny, maxx, maxy)

    def _try_confirm(self):
        try:
            self.confirm()
        except ValueError as e:
            self.msg.value = f"<span style='color:red'>{e}</span>"

    def confirm(self) -> dict[int, str]:
        """Validate the dropdowns and fix ``.mapping``."""
        m = {i: d.value for i, d in self.dropdowns.items()}
        self._mapping = validate_mapping(m, self.ids, self.labels, self.unique)
        self.msg.value = ("<span style='color:green'>Confirmed: "
                          + ", ".join(f"id {i} = {v}" for i, v in self._mapping.items()) + "</span>")
        return self._mapping

    @property
    def mapping(self) -> dict[int, str] | None:
        """Confirmed ``{id: label}``. Continuing past the map counts as confirming: if Confirm
        was not pressed but every dropdown holds a valid label, those labels are confirmed now."""
        if self._mapping is None or self._mapping != {i: d.value for i, d in self.dropdowns.items()}:
            try:
                self.confirm()
            except ValueError:
                pass
        return self._mapping

    def _ipython_display_(self):
        _display(self.widget)


def match_classes(clusters, labels: Sequence[str], preset: dict[int, str] | None = None,
                  auto_accept: bool | None = None, column: str = "cluster",
                  raster_bounds=None, title: str = "Match each cluster to a label",
                  unique: bool = False) -> ClassMatcher:
    """Show clusters on a map with one label dropdown per id and a Confirm button.

    Args:
        clusters: GeoDataFrame (ids in ``column``) or RasterLayer / array / GeoTIFF of ids.
        labels: Allowed labels, e.g. ``["dark_shadow", "metalic", "light_concrete", "asphalt"]``.
        preset: ``{id: label}`` prefill; with auto-accept it is confirmed immediately.
        auto_accept: Confirm immediately; default from env ``FANCYMAPS_AUTO_ACCEPT``.
        column: Cluster id column for GeoDataFrames.
        raster_bounds: ``(w, s, e, n)`` EPSG:4326, required for array rasters.
        title: Heading text.
        unique: Require distinct labels per id.

    Returns:
        ClassMatcher; read ``.mapping`` ({id: label}, None until confirmed).
    """
    cm = ClassMatcher(clusters, labels, preset, auto_accept, column, raster_bounds, title, unique)
    _display(cm.widget)
    return cm
