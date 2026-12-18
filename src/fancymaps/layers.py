"""Line, surface and point layers drawn next to (or instead of) the buildings."""

from __future__ import annotations

import json
from collections.abc import Sequence
from dataclasses import dataclass
from typing import ClassVar

import geopandas as gpd
import numpy as np
import pandas as pd
import shapely

from .attributes import Attribute
from .presets import auto_attributes

#: Metres per depth unit.
DEPTH_UNITS = {"m": 1.0, "km": 1000.0}
#: Size scales accepted by :class:`PointLayer`.
SIZE_SCALES = ("linear", "sqrt", "magnitude")


def _xy_round(geoms, decimals: int = 6):
    """Round x and y, leave Z (depth) untouched."""

    def fn(a):
        out = a.copy()
        out[:, :2] = np.round(out[:, :2], decimals)
        return out

    return shapely.transform(geoms, fn, include_z=True)


@dataclass
class _VectorLayer:
    """Common arguments of the vector layers.

    Args:
        gdf: Features in any CRS.
        name: Name in the "Vector layers" list, the legend and the topics.
        attributes: Attribute specs (see :mod:`fancymaps.presets`). Default: found automatically
            in the columns.
        color_by: Column (among the attributes) that colours the features at start. ``None`` draws
            every feature in ``color``.
        color: Hex colour used when ``color_by`` is None.
        popup: Columns shown when a feature is clicked (default: the attribute columns).
        visible: Initial state of the visibility checkbox.
        opacity: Initial opacity, 0 to 1.
        depth_unit: Unit of Z values and of ``depth_col``, ``"m"`` or ``"km"``.
        generic: Add generic attributes for unknown numeric and text columns.
        plots: Add the attributes of the layer to the plots panel. Turn it off for a layer that repeats another one.
        group: Layers with the same group name share one row in the layer list. One checkbox, one colour
            menu and one opacity slider (of the surfaces) control all of them.
        legend: Show the layer in the legend. Turn it off for a plain reference line such as an outline.
        info: Explanation or citation shown behind the "i" button next to the layer name in the legend.
            Plain text, with optional ``[text](https://...)`` links.
    """

    gdf: gpd.GeoDataFrame
    name: str
    attributes: Sequence[Attribute] | None = None
    color_by: str | None = None
    color: str = "#4c78a8"
    popup: Sequence[str] | None = None
    visible: bool = True
    opacity: float = 1.0
    depth_unit: str = "m"
    generic: bool = True
    info: str = ""
    plots: bool = True
    legend: bool = True
    group: str | None = None

    kind: ClassVar[str] = ""
    _geom_types: ClassVar[tuple[str, ...]] = ()

    def _extra_cols(self) -> list[str]:
        return []

    def _extra(self) -> dict:
        return {}

    def _check(self) -> None:
        if self.depth_unit not in DEPTH_UNITS:
            raise ValueError(f"depth_unit must be one of {sorted(DEPTH_UNITS)}")
        if self.gdf.crs is None:
            raise ValueError(f"layer {self.name!r}: GeoDataFrame has no CRS")
        bad = sorted(set(self.gdf.geometry.geom_type) - set(self._geom_types))
        if bad:
            raise ValueError(
                f"layer {self.name!r}: {self.kind} layers need {self._geom_types}, found {bad}"
            )

    def attribute_list(self) -> list[Attribute]:
        """The attribute specs of the layer."""
        if self.attributes is not None:
            attrs = list(self.attributes)
        else:
            attrs = auto_attributes(self.gdf, generic=self.generic)
        return [a for a in attrs if a.name in self.gdf.columns]

    def _prepared(self, attrs: list[Attribute]) -> gpd.GeoDataFrame:
        g = self.gdf
        if g.crs.to_epsg() != 4326:
            g = g.to_crs(4326)
        g = g[~g.geometry.is_empty & g.geometry.notna()].copy()
        if self.kind == "point":
            g = g.explode(index_parts=False)
        g["geometry"] = _xy_round(g.geometry.values, 6)
        if "id" not in g.columns:
            g["id"] = np.arange(len(g))
        want = ["id"] + [a.name for a in attrs] + list(self.popup or []) + self._extra_cols()
        keep = [c for c in dict.fromkeys(want) if c in g.columns and c != g.geometry.name]
        out = g[keep + [g.geometry.name]].copy()
        for c in out.columns:
            if pd.api.types.is_float_dtype(out[c]):
                out[c] = out[c].round(4)
            elif pd.api.types.is_datetime64_any_dtype(out[c]):
                out[c] = out[c].dt.strftime("%Y-%m-%d")
        return out

    def to_js(self) -> dict:
        """JSON-able dict for the page (columnar data, attributes and drawing options)."""
        self._check()
        attrs = self.attribute_list()
        names = [a.name for a in attrs]
        if self.color_by is not None and self.color_by not in names:
            raise ValueError(
                f"layer {self.name!r}: color_by={self.color_by!r} not among attributes {names}"
            )
        prepared = self._prepared(attrs)
        fc = json.loads(prepared.to_json(drop_id=True, na="null"))
        cols = [c for c in prepared.columns if c != prepared.geometry.name]
        fc["cols"] = {c: [f["properties"].get(c) for f in fc["features"]] for c in cols}
        for f in fc["features"]:
            f["properties"] = {}
        base = {
            "kind": self.kind, "name": self.name, "data": fc, "attributes": [a.to_js() for a in attrs],
            "colorBy": self.color_by, "color": self.color, "popup": list(self.popup) if self.popup else None,
            "visible": self.visible, "opacity": self.opacity, "info": self.info, "plots": self.plots, "legend": self.legend, "group": self.group, "depthFactor": DEPTH_UNITS[self.depth_unit],
            "bounds": [float(v) for v in prepared.total_bounds],
        }  # fmt: skip
        base.update(self._extra())
        return base


@dataclass
class LineLayer(_VectorLayer):
    """LineStrings such as fault traces.

    In 3D mode the lines drape on the terrain. When the coordinates carry Z, Z is the depth below
    the surface (positive down, in ``depth_unit``) and the line goes under the terrain.

    Args:
        width: Line width, in pixels or metres (see ``width_unit``).
        width_unit: ``"pixels"`` or ``"meters"``.
        dash: ``(dash, gap)`` pattern in multiples of the width, or None for a solid line.
        symbols: Names of three columns ``(slip_type, dip, dip_dir)``. In 2D the lines then carry the
            geological fault symbols: triangles on the hanging wall of thrusts, ticks on the hanging wall of
            normal faults, paired half arrows on strike-slip faults and the dip angle. ``slip_type`` holds
            ``normal``, ``reverse``, ``dextral``, ``sinistral`` (with an optional ``-normal`` or ``-reverse``
            component), ``dip`` is in degrees and ``dip_dir`` is the azimuth of the dip in degrees.
        gdf, name, attributes, color_by, color, popup, visible, opacity, depth_unit, generic, info: See
            :class:`fancymaps.layers._VectorLayer`.
    """

    width: float = 2.0
    width_unit: str = "pixels"
    dash: tuple[float, float] | None = None
    symbols: tuple[str, str, str] | None = None

    kind: ClassVar[str] = "line"
    _geom_types: ClassVar[tuple[str, ...]] = ("LineString", "MultiLineString")

    def _extra_cols(self) -> list[str]:
        return list(self.symbols or ())

    def _extra(self) -> dict:
        if self.width_unit not in ("pixels", "meters"):
            raise ValueError("width_unit must be 'pixels' or 'meters'")
        return {
            "width": self.width,
            "widthUnit": self.width_unit,
            "dash": list(self.dash) if self.dash else None,
            "symbols": dict(zip(("slip", "dip", "dipDir"), self.symbols)) if self.symbols else None,
        }


@dataclass
class SurfaceLayer(_VectorLayer):
    """Polygons with Z, drawn as semi-transparent surfaces under the terrain (fault planes).

    Z is the depth below the surface (positive down, in ``depth_unit``). In 3D mode the polygon is
    drawn with its edge lines. In 2D mode only the top edge is drawn (the fault trace). The top
    edge of a plane that reaches the surface follows the terrain.

    Surfaces below the ground are visible when the terrain is translucent (the "Underground view"
    switch of the map) and hidden by it when the terrain is opaque.

    Args:
        depth_shading: Colour the surface by depth (bands from yellow at the top to purple at the
            bottom) instead of by attribute. The "Colour by" menu of the layer can switch it.
        edge_width: Width of the edge lines in pixels (0 hides them).
        edge_color: Hex colour of the edges (default: the colour of the surface, darker).
        symbols: Names of three columns ``(slip_type, dip, dip_dir)``. In 3D the planes then carry arrows
            for the movement of the two blocks.
        fade_col: Name of a boolean column. In 3D the surfaces where it is true fade out smoothly
            from ``fade_from`` down to their bottom.
        fade_from: Depth where the fade starts, in ``depth_unit``.
        opacity: Opacity of the filled surface, 0 to 1.
        gdf, name, attributes, color_by, color, popup, visible, depth_unit, generic, info: See
            :class:`fancymaps.layers._VectorLayer`.
    """

    edge_width: float = 1.5
    edge_color: str | None = None
    opacity: float = 0.5
    depth_shading: bool = False
    depth_unit: str = "km"
    symbols: tuple[str, str, str] | None = None
    fade_col: str | None = None
    fade_from: float = 4.0

    kind: ClassVar[str] = "surface"
    _geom_types: ClassVar[tuple[str, ...]] = ("Polygon", "MultiPolygon")

    def _extra_cols(self) -> list[str]:
        return [*(self.symbols or ()), *([self.fade_col] if self.fade_col else [])]

    def _check(self) -> None:
        super()._check()
        if not bool(self.gdf.geometry.has_z.all()):
            raise ValueError(f"layer {self.name!r}: surfaces need Z (depth) in every coordinate")

    def _extra(self) -> dict:
        return {
            "edgeWidth": self.edge_width,
            "edgeColor": self.edge_color,
            "depthShading": self.depth_shading,
            "fadeCol": self.fade_col,
            "fadeFrom": self.fade_from,
            "symbols": dict(zip(("slip", "dip", "dipDir"), self.symbols)) if self.symbols else None,
        }


@dataclass
class PointLayer(_VectorLayer):
    """Points such as earthquakes, sized and coloured by attributes.

    In 2D mode the point is a circle of constant size on screen. In 3D mode it is a shaded sphere
    with a true size in space (set at the zoom of the first view), placed at its depth. Sizes run
    from ``min_size`` to ``max_size`` pixels over the range ``size_range`` of the column ``size_by``
    (default: 2nd and 98th percentile).
    ``size_scale`` shapes that mapping:

    - ``"linear"``: size grows in proportion to the value.
    - ``"sqrt"``: the circle area grows in proportion to the value.
    - ``"magnitude"``: size is ``min_size * 10 ** (0.15 * (v - low))``, a factor 1.4 per magnitude
      unit, clipped at ``max_size``. Use it for magnitudes.

    In 3D mode a point sits at its depth below the terrain, taken from ``depth_col`` or from Z.

    Args:
        size_by: Numeric column that sets the size (None: constant ``min_size``).
        size_range: ``(low, high)`` values mapped to ``min_size`` and ``max_size``.
        size_scale: ``"linear"``, ``"sqrt"`` or ``"magnitude"``.
        min_size: Smallest circle radius in pixels.
        max_size: Largest circle radius in pixels.
        depth_col: Column with the depth below the surface (positive down, in ``depth_unit``). Default:
            the Z of the geometry, if any.
        size_label: Legend title of the size scale (default: the column name).
        drop_lines: In 3D mode, draw a thin line from each point up to the surface above it.
        gdf, name, attributes, color_by, color, popup, visible, opacity, depth_unit, generic, info: See
            :class:`fancymaps.layers._VectorLayer`.
    """

    size_by: str | None = None
    size_range: tuple[float, float] | None = None
    size_scale: str = "linear"
    min_size: float = 3.0
    max_size: float = 16.0
    depth_col: str | None = None
    size_label: str | None = None
    drop_lines: bool = False
    opacity: float = 0.8
    depth_unit: str = "km"

    kind: ClassVar[str] = "point"
    _geom_types: ClassVar[tuple[str, ...]] = ("Point", "MultiPoint")

    def _extra_cols(self) -> list[str]:
        return [c for c in (self.size_by, self.depth_col) if c]

    def _check(self) -> None:
        super()._check()
        if self.size_scale not in SIZE_SCALES:
            raise ValueError(f"size_scale must be one of {SIZE_SCALES}")
        for c in (self.size_by, self.depth_col):
            if c and c not in self.gdf.columns:
                raise ValueError(f"layer {self.name!r}: column {c!r} not found")

    def _extra(self) -> dict:
        return {
            "sizeBy": self.size_by, "sizeRange": list(self.size_range) if self.size_range else None,
            "sizeScale": self.size_scale, "minSize": self.min_size, "maxSize": self.max_size,
            "depthCol": self.depth_col, "sizeLabel": self.size_label or self.size_by, "dropLines": self.drop_lines,
        }  # fmt: skip
