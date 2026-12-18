"""Topics: named presets that switch the map's attributes, view, rasters, arrows and popup together."""

from __future__ import annotations

import re
from collections.abc import Sequence
from dataclasses import dataclass, field


@dataclass
class Arrow:
    """Arrows or dimension lines drawn on every building.

    Arrows are never coloured: sets are told apart by line pattern, thickness and grey level, so
    maps stay readable in black and white and for colour-blind readers.

    Two ways to place them:

    - ``segments``: name of a column holding, per building, a flat list ``[x1, y1, x2, y2, ...]`` of
      segments in **decimetres east and north of the centre of the building's bounding box** (integers). Use
      :func:`pack_segments` to build it. Every segment becomes one arrow or dimension line, so one
      building can carry several (one per contact wall, for instance).
    - ``col`` (+ ``length_col`` / ``length_m``): a direction in degrees clockwise from north drawn at the
      centroid.

    Args:
        segments: Column with the packed segments (preferred; names starting with ``_`` stay out of the
            popup).
        col: Column with a direction in degrees clockwise from north (centroid arrows).
        length_col: With ``col``: column with the arrow length in metres (default: ``length_m``).
        length_m: With ``col``: fixed length in metres.
        scale: With ``col``: multiplier for ``length_col`` values.
        label: Legend text.
        bidirectional: Marks at both ends (heads or ticks) instead of only at the tip.
        style: ``"arrow"`` (thick line with an arrow head) or ``"dimension"`` (thin line ending in a
            short perpendicular tick at both ends and no head, like a dimension line in a drawing).
            With ``dash`` a dimension line is dotted/dashed.
        width: Line width in pixels (thickness distinguishes sets).
        dash: ``(dash, gap)`` pattern in multiples of the width, or None for a solid line.
        gray: Grey level, 0 = black (default) to 1 = white; mirrored in dark mode.
        note: Text shown behind the "i" button of the "Arrows" legend heading (e.g. the arrow scale).
        visible: Initial state of the legend checkbox.
        segments: Column with the packed segments (see above).
    """

    col: str | None = None
    length_col: str | None = None
    length_m: float = 14.0
    scale: float = 1.0
    label: str = ""
    bidirectional: bool = False
    style: str = "arrow"
    width: float = 2.2
    dash: tuple[float, float] | None = None
    gray: float = 0.0
    note: str = ""
    segments: str | None = None
    visible: bool = True

    def to_js(self) -> dict:
        """JSON-able dict for the page."""
        return {"segments": self.segments, "col": self.col, "lengthCol": self.length_col,
                "length": self.length_m, "scale": self.scale, "label": self.label or self.segments or self.col,
                "bidir": self.bidirectional, "style": self.style, "width": self.width,
                "dash": list(self.dash) if self.dash else None, "gray": self.gray, "note": self.note,
                "visible": self.visible}


def pack_segments(x1, y1, x2, y2, centre_x, centre_y):
    """Pack one segment (metres, any projected frame) as integers in decimetres relative to a centre.

    Args:
        x1, y1, x2, y2: Segment end points in metres, east/north.
        centre_x, centre_y: Centre of the building's bounding box in the same frame.

    Returns:
        ``[dx1, dy1, dx2, dy2]`` rounded to integer decimetres, ready to be concatenated per building.
    """
    return [round((v - c) * 10) for v, c in ((x1, centre_x), (y1, centre_y), (x2, centre_x), (y2, centre_y))]


@dataclass
class Topic:
    """One entry of the map's "Topic" dropdown.

    Args:
        name: Label in the dropdown, e.g. ``"Height"``.
        color_by: Attribute (column) coloured when the topic is chosen.
        attributes: Attribute names offered in "Color by" for this topic (default: all).
        view: ``"3d"`` or ``"2d"``. The first topic starts in this view. Later, choosing a ``"2d"``
            topic switches to the flat view and any other topic keeps the view and camera of the user.
            Falls back to 2D when no building has a height.
        rasters: Names (or name fragments) of the raster layers listed for this topic (and switched
            on when ``default_rasters`` is None).
        arrows: ``Arrow`` specs (or a column name for a simple arrow).
        available_rasters: Raster names (or fragments) listed in the "Raster layers" section for
            this topic (default: the ones in ``rasters``). Other layers are hidden from the list.
        default_rasters: Raster names (or fragments) switched on when the topic is chosen. Choosing a
            topic first switches EVERY raster off, then only these on (None: the ``rasters`` ones; an
            empty list: none).
        fixed_color: Hex colour (e.g. ``"#d9d9d9"``) for every building: no colour legend or chart, the
            buildings stay clickable and "Color by" offers "None (light gray)" plus the attributes.
        popup: Columns shown when a building is clicked; all others sit behind an
            "All columns" expander. Default: the topic's attributes.
        basemap: Optional basemap key to switch to (e.g. ``"satellite"``).
        info: Explanation shown in a popover when the "i" button next to the Topic dropdown is clicked.
            Plain text, with optional ``[text](https://...)`` links and blank lines for paragraphs.
        description: Older name of ``info``. Used as ``info`` when that is empty.
        layers: Names of the vector layers (``LineLayer``, ``SurfaceLayer``, ``PointLayer``) shown when the
            topic is chosen. Choosing a topic first switches EVERY vector layer off, then only these on
            (None or empty: none).
        buildings: Draw the building footprints in this topic (False for topics that only show layers).
        distributions: ``{column: [label columns]}``. The building popup draws the column (a dict such as
            ``{"RC": 0.7, "MUR": 0.3}`` or its JSON text) as bars, and marks the class held by the first
            label column that has a value.
    """

    name: str
    color_by: str | None = None
    attributes: Sequence[str] | None = None
    view: str = "3d"
    rasters: Sequence[str] = field(default_factory=list)
    arrows: Sequence[Arrow] | str | None = None
    popup: Sequence[str] | None = None
    basemap: str | None = None
    description: str = ""
    available_rasters: Sequence[str] | None = None
    default_rasters: Sequence[str] | None = None
    fixed_color: str | None = None
    layers: Sequence[str] | None = None
    buildings: bool = True
    info: str = ""
    distributions: dict[str, Sequence[str]] | None = None

    def arrow_list(self) -> list[Arrow]:
        """Arrows as a list of :class:`Arrow`."""
        if self.arrows is None:
            return []
        if isinstance(self.arrows, str):
            return [Arrow(col=self.arrows, label=self.arrows)]
        return list(self.arrows)

    def to_js(self) -> dict:
        """JSON-able dict for the page."""
        if self.view not in ("2d", "3d"):
            raise ValueError("view must be '2d' or '3d'")
        if self.fixed_color is not None and not re.fullmatch(r"#[0-9a-fA-F]{6}", self.fixed_color):
            raise ValueError("fixed_color must be a hex colour such as '#d9d9d9'")
        return {"name": self.name, "colorBy": self.color_by,
                "attributes": list(self.attributes) if self.attributes else None,
                "view": self.view, "rasters": list(self.rasters),
                "arrows": [a.to_js() for a in self.arrow_list()],
                "popup": list(self.popup) if self.popup else None,
                "basemap": self.basemap, "info": self.info or self.description,
                "availableRasters": list(self.available_rasters) if self.available_rasters is not None else None,
                "defaultRasters": list(self.default_rasters) if self.default_rasters is not None else None,
                "fixedColor": self.fixed_color,
                "layers": list(self.layers) if self.layers else [], "buildings": self.buildings,
                "distributions": {k: list(v) for k, v in (self.distributions or {}).items()}}
