"""Topics: named presets that switch the map's attributes, view, rasters, arrows and popup together."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Sequence

#: Colourblind-safe (Okabe-Ito) colours for arrow sets.
ARROW_COLORS = ["#D55E00", "#0072B2", "#009E73", "#CC79A7", "#E69F00", "#56B4E9"]


@dataclass
class Arrow:
    """Arrows drawn on every building.

    Args:
        col: Column with the direction in degrees clockwise from north.
        length_col: Column with the arrow length in metres (default: fixed ``length_m``).
        length_m: Fixed length in metres when ``length_col`` is None.
        scale: Multiplier applied to ``length_col`` values (e.g. metres per unit of force).
        color: CSS colour; also used in the legend.
        label: Legend text.
        bidirectional: Draw an axis (a mark at both ends) instead of a single mark at the tip.
        style: ``"arrow"`` (small arrow head) or ``"dimension"`` (a line ending in short
            perpendicular ticks, like a dimension line in a drawing).
        from_edge: Start at the building centroid (default) and point along ``col``.
    """

    col: str
    length_col: str | None = None
    length_m: float = 14.0
    scale: float = 1.0
    color: str = "#000000"
    label: str = ""
    bidirectional: bool = False
    style: str = "arrow"

    def to_js(self) -> dict:
        """JSON-able dict for the page."""
        return {"col": self.col, "lengthCol": self.length_col, "length": self.length_m,
                "scale": self.scale, "color": self.color, "label": self.label or self.col,
                "bidir": self.bidirectional, "style": self.style}


@dataclass
class Topic:
    """One entry of the map's "Topic" dropdown.

    Args:
        name: Label in the dropdown, e.g. ``"Height"``.
        color_by: Attribute (column) coloured when the topic is chosen.
        attributes: Attribute names offered in "Color by" for this topic (default: all).
        view: ``"3d"`` (extruded, tilted) or ``"2d"`` (flat, top-down). Falls back to 2D
            when no building has a height.
        rasters: Names (or name fragments) of the raster layers switched on for this topic.
        arrows: ``Arrow`` specs (or a column name for a simple arrow).
        available_rasters: Raster names (or fragments) listed in the "Raster layers" section for
            this topic (default: the ones in ``rasters``). Other layers are hidden from the list.
        popup: Columns shown when a building is clicked; all others sit behind an
            "All columns" expander. Default: the topic's attributes.
        basemap: Optional basemap key to switch to (e.g. ``"satellite"``).
        description: One line shown under the Topic dropdown.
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

    def arrow_list(self) -> list[Arrow]:
        """Arrows as a list of :class:`Arrow`."""
        if self.arrows is None:
            return []
        if isinstance(self.arrows, str):
            return [Arrow(self.arrows, color=ARROW_COLORS[0], label=self.arrows)]
        return list(self.arrows)

    def to_js(self) -> dict:
        """JSON-able dict for the page."""
        if self.view not in ("2d", "3d"):
            raise ValueError("view must be '2d' or '3d'")
        return {"name": self.name, "colorBy": self.color_by,
                "attributes": list(self.attributes) if self.attributes else None,
                "view": self.view, "rasters": list(self.rasters),
                "arrows": [a.to_js() for a in self.arrow_list()],
                "popup": list(self.popup) if self.popup else None,
                "basemap": self.basemap, "description": self.description,
                "availableRasters": list(self.available_rasters) if self.available_rasters is not None else None}
