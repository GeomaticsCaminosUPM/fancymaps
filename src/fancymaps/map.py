"""Build a self-contained interactive 3D building map."""

from __future__ import annotations

import html as _html
import json
from collections.abc import Sequence
from importlib import resources
from pathlib import Path

import geopandas as gpd
import numpy as np
import pandas as pd
import shapely

from .attributes import Attribute
from .presets import auto_attributes
from .topics import Topic
from .rasters import RasterLayer

#: Basemap ids accepted by ``basemap=``.
_ESRI = "https://server.arcgisonline.com/ArcGIS/rest/services/{}/MapServer/tile/{{z}}/{{y}}/{{x}}"
BASEMAPS = {
    "dark": ("Dark gray", _ESRI.format("Canvas/World_Dark_Gray_Base"), "Esri, HERE, Garmin", 16),
    "light": ("Light gray", _ESRI.format("Canvas/World_Light_Gray_Base"), "Esri, HERE, Garmin", 16),
    "esri_street": ("Esri street map", _ESRI.format("World_Street_Map"), "Esri, HERE, Garmin", 19),
    "esri_topo": ("Esri topographic", _ESRI.format("World_Topo_Map"), "Esri, HERE, Garmin", 19),
    "google_hybrid": ("Google hybrid", "https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}", "© Google", 20),
    "google_satellite": ("Google satellite", "https://mt1.google.com/vt/lyrs=s&x={x}&y={y}&z={z}", "© Google", 20),
    "esri_clarity": ("Esri Clarity (sharper satellite)",
                     "https://clarity.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
                     "Esri, Maxar, Earthstar Geographics", 19),
    "sentinel2": ("Sentinel-2 cloudless (EOX)",
                  "https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2021_3857/default/g/{z}/{y}/{x}.jpg",
                  "Sentinel-2 cloudless by EOX", 15),
    "satellite": ("Esri satellite", _ESRI.format("World_Imagery"),
                  "Esri, Maxar, Earthstar Geographics", 19),
}  # fmt: skip
_ALIASES = {"carto-dark": "dark", "carto-light": "light", "osm": "esri_street"}  # OSM raster tiles are not offered


class BuildingMap:
    """A rendered map. Displays inline in Jupyter/Colab; use :meth:`save` for a file.

    Attributes:
        html: The full standalone HTML document.
    """

    def __init__(self, html: str, height: int = 650):
        self.html = html
        self.height = height

    def save(self, path: str | Path) -> Path:
        """Write the HTML to *path* and return it."""
        path = Path(path)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(self.html, encoding="utf-8")
        return path

    def _repr_html_(self) -> str:
        # Single-quoted attribute: the page is mostly JSON with double quotes, so escaping only
        # "&" and "'" keeps the inline output about 15% smaller than html.escape(quote=True).
        doc = self.html.replace("&", "&amp;").replace("'", "&#39;")
        return (
            f"<iframe srcdoc='{doc}' width=\"100%\" "
            f'height="{self.height}" style="border:0;border-radius:6px" '
            'allow="fullscreen" allowfullscreen></iframe>'
        )

    def __repr__(self) -> str:
        return f"BuildingMap({len(self.html) / 1e6:.1f} MB html)"


def _prepare(gdf, cols, height_col, simplify, precision):
    gdf = gdf.copy()
    if gdf.crs is not None and gdf.crs.to_epsg() != 4326:
        gdf = gdf.to_crs(4326)
    elif gdf.crs is None:
        raise ValueError("GeoDataFrame has no CRS")
    if simplify:
        gdf["geometry"] = gdf.geometry.simplify(simplify / 111_320.0)
    gdf["geometry"] = shapely.set_precision(gdf.geometry.values, precision)
    gdf = gdf[~gdf.geometry.is_empty & gdf.geometry.notna()]
    if "id" not in gdf.columns:
        gdf["id"] = np.arange(len(gdf))
    keep = ["id"] + [c for c in cols if c != "id"]
    keep = list(dict.fromkeys(keep))
    out = gdf[keep + ["geometry"]].copy()
    if height_col in out.columns and height_col != "height":
        out = out.rename(columns={height_col: "height"})
    for c in out.columns:
        if pd.api.types.is_float_dtype(out[c]):
            out[c] = out[c].round(3)
    return out


def map_buildings(
    gdf: gpd.GeoDataFrame | dict[str, gpd.GeoDataFrame],
    color_by: str | None = None,
    height_col: str | None = "height",
    attributes: Sequence[Attribute] | None = None,
    rasters: Sequence[RasterLayer] | None = None,
    basemap: str = "light",
    title: str = "Buildings",
    out_html: str | Path | None = None,
    popup_cols: Sequence[str] | None = None,
    height_exaggeration: float = 1.0,
    default_height: float = 8.0,
    simplify: float = 0.0,
    precision: float = 1e-6,
    tour: bool = False,
    pitch: float = 55.0,
    notebook_height: int = 650,
    generic: bool = True,
    terrain: bool = True,
    terrain_exaggeration: float = 1.5,
    topics: Sequence[Topic] | None = None,
    all_columns: bool = False,
) -> BuildingMap:
    """Render building footprints as an interactive, self-contained 3D map.

    Args:
        gdf: Footprints (any CRS), or ``{name: gdf}`` for a dataset dropdown.
        color_by: Column to color by at start (default: first known attribute).
        height_col: Column with heights in metres for extrusion; ``None`` or
            missing uses *default_height*.
        attributes: Attribute specs (see :mod:`fancymaps.presets`). Default:
            :func:`~fancymaps.presets.auto_attributes` on the data.
        rasters: Raster overlays drawn under the buildings.
        basemap: One of ``"light"``, ``"dark"``, ``"esri_street"``, ``"esri_topo"``, ``"satellite"``, ``"google_hybrid"``,
            ``"google_satellite"``.
        title: Title shown in the panel.
        out_html: If given, also save the HTML here.
        popup_cols: Columns shown on click (default: all attribute columns).
        height_exaggeration: Vertical multiplier for extrusion.
        default_height: Extrusion height for buildings without a height.
        simplify: Simplification tolerance in metres (0 = none) to shrink output.
        precision: Coordinate rounding in degrees (1e-6 is about 0.1 m).
        tour: Start an auto-rotating tour cycling the attributes.
        pitch: Initial camera pitch in degrees.
        notebook_height: Inline iframe height in pixels.
        generic: Add generic attributes for unknown numeric/text columns.
        topics: :class:`~fancymaps.topics.Topic` presets shown in a "Topic" dropdown; each
            switches attributes, 2D/3D view, rasters and direction arrows at once.
        all_columns: Embed every column (shown in the popup's "All columns" expander).
        terrain_exaggeration: Initial vertical exaggeration of the terrain (a slider in the page changes it).
        terrain: In 3D mode, also show terrain relief (open AWS elevation tiles) and place the
            buildings on it. 3D mode is disabled when no building has a height.

    Returns:
        A :class:`BuildingMap` (displays inline in notebooks).

    Example:
        >>> import fancymaps as fm
        >>> fm.map_buildings(gdf, color_by="rs_roof", out_html="map.html")
    """
    basemap = _ALIASES.get(basemap, basemap)
    if basemap not in BASEMAPS:
        raise ValueError(f"basemap must be one of {sorted(BASEMAPS)}")
    datasets = gdf if isinstance(gdf, dict) else {title: gdf}
    first = next(iter(datasets.values()))
    if attributes is None:
        merged: dict[str, Attribute] = {}
        for g in datasets.values():
            for a in auto_attributes(g, generic=generic):
                merged.setdefault(a.name, a)
        attributes = list(merged.values())
    attributes = [a for a in attributes if any(a.name in g.columns for g in datasets.values())]
    attr_cols = [a.name for a in attributes]
    cols = list(dict.fromkeys(attr_cols + list(popup_cols or []) + [c for t in (topics or []) for a in t.arrow_list() for c in (a.col, a.segments) if c]
                         + [a.length_col for t in (topics or []) for a in t.arrow_list() if a.length_col]
                         + [c for t in (topics or []) for c in (t.popup or [])]))
    if not attributes:
        raise ValueError("no attribute to color by: pass attributes= or add known columns")
    if color_by is not None and color_by not in attr_cols:
        raise ValueError(f"color_by={color_by!r} not among attributes {attr_cols}")

    data = {}
    for name, g in datasets.items():
        prepared = _prepare(
            g, [c for c in (list(g.columns) if all_columns else cols) if c in g.columns and c != g.geometry.name],
            height_col or "", simplify, precision
        )
        fc = json.loads(prepared.to_json(drop_id=True, na="null"))
        # columnar layout (keys stored once, nulls skipped); the page rebuilds the properties
        names = [c for c in prepared.columns if c != prepared.geometry.name]
        fc["cols"] = {c: [f["properties"].get(c) for f in fc["features"]] for c in names}
        for f in fc["features"]:
            f["properties"] = {}
        data[name] = fc
    w, s, e, n = pd.concat([g.to_crs(4326).geometry for g in datasets.values()]).total_bounds
    dataset_bounds = {
        k: [[float(b[0]), float(b[1])], [float(b[2]), float(b[3])]]
        for k, b in ((k, g.to_crs(4326).total_bounds) for k, g in datasets.items())
    }

    payload = {
        "title": title, "datasets": data, "attributes": [a.to_js() for a in attributes],
        "popupCols": list(popup_cols) if popup_cols else None, "colorBy": color_by,
        "rasters": [r.to_js() for r in (rasters or [])], "basemaps": {
            k: {"label": v[0], "tiles": v[1], "attribution": v[2], "maxzoom": v[3]} for k, v in BASEMAPS.items()
        }, "basemap": basemap, "bounds": [[float(w), float(s)], [float(e), float(n)]], "datasetBounds": dataset_bounds,
        "exaggeration": height_exaggeration, "defaultHeight": default_height,
        "tour": tour, "pitch": pitch, "terrain": terrain, "terrainExaggeration": terrain_exaggeration,
        "topics": [t.to_js() for t in (topics or [])],
        "hasHeight": bool(height_col) and any(
            height_col in g.columns and g[height_col].notna().any() for g in datasets.values()),
    }  # fmt: skip
    del first
    assets = resources.files("fancymaps") / "_assets"
    doc = (assets / "template.html").read_text(encoding="utf-8")
    blob = json.dumps(payload, separators=(",", ":"), allow_nan=False).replace("</", "<\\/")
    doc = (
        doc.replace("/*__CSS__*/", (assets / "style.css").read_text(encoding="utf-8"))
        .replace("/*__JS__*/", (assets / "app.js").read_text(encoding="utf-8"))
        .replace("__TITLE__", _html.escape(title))
        .replace("__PAYLOAD__", blob)
    )
    result = BuildingMap(doc, notebook_height)
    if out_html:
        result.save(out_html)
    return result
