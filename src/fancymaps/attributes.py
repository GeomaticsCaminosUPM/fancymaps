"""Attribute specs: how one column is colored on the map."""

from __future__ import annotations

from dataclasses import dataclass, field

#: Neutral color for missing / unrecognised values.
UNLABELED_COLOR = "#c4c2b8"

#: Default categorical palette for classes without a fixed color.
AUTO_PALETTE = [
    "#0072b2", "#e69f00", "#009e73", "#cc79a7", "#56b4e9",
    "#d55e00", "#f0e442", "#6b7280", "#7b3294", "#8c6d4f",
]  # fmt: skip


@dataclass
class CategoricalAttribute:
    """Discrete classes, one color each.

    Args:
        name: Column name.
        label: Display label.
        colors: ``{class: "#rrggbb"}``. A missing class falls back to gray.
        order: Legend order (default: order of *colors*).
        labels: ``{class: display label}`` (default: prettified class name).
        aliases: ``{value_in_data: class}`` to map alternative spellings.
        family: Optional dropdown grouping key.
    """

    name: str
    label: str
    colors: dict[str, str]
    order: list[str] | None = None
    labels: dict[str, str] | None = None
    aliases: dict[str, str] = field(default_factory=dict)
    family: str | None = None

    @classmethod
    def auto(cls, name: str, values, label: str | None = None) -> CategoricalAttribute:
        """Build with an automatic palette from the distinct *values*."""
        cats = [str(v) for v in dict.fromkeys(values) if v is not None and str(v) != "nan"]
        colors = {c: AUTO_PALETTE[i % len(AUTO_PALETTE)] for i, c in enumerate(cats)}
        return cls(name, label or _pretty(name), colors)

    def to_js(self) -> dict:
        order = list(self.order or self.colors)
        labels = {k: _pretty(k) for k in order}
        labels.update(self.labels or {})
        return {
            "kind": "categorical", "name": self.name, "label": self.label,
            "colors": self.colors, "order": order, "labels": labels,
            "aliases": self.aliases, "family": self.family or self.name,
        }  # fmt: skip


@dataclass
class ContinuousAttribute:
    """Numeric column colored along a palette.

    Args:
        name: Column name.
        label: Display label.
        palette: Hex colors, low to high.
        vmin: Value for the first color (default: 2nd percentile).
        vmax: Value for the last color (default: 98th percentile).
        unit: Unit suffix shown in legend and popup.
        integer: Show values as integers (e.g. years).
        family: Optional dropdown grouping key.
    """

    name: str
    label: str
    palette: list[str] = field(
        default_factory=lambda: ["#cde2fb", "#9ec5f4", "#6da7ec", "#3987e5", "#1c5cab"]
    )
    vmin: float | None = None
    vmax: float | None = None
    unit: str = ""
    integer: bool = False
    family: str | None = None

    def to_js(self) -> dict:
        return {
            "kind": "continuous", "name": self.name, "label": self.label,
            "palette": self.palette, "vmin": self.vmin, "vmax": self.vmax,
            "unit": self.unit, "integer": self.integer, "family": self.family or self.name,
        }  # fmt: skip


@dataclass
class NormAttribute:
    """Numeric column judged against a code limit: green (good) to red (bad).

    Args:
        name: Column name.
        label: Display label.
        limit: Reference limit; the color turns yellow at the limit.
        worse_is_high: ``False`` if values *below* the limit are the bad ones.
        unit: Unit suffix.
        criteria: Explanation shown behind the "i" button of the legend (older name of ``info``).
        info: Same as ``criteria``. Used when set.
        family: Optional dropdown grouping key.
    """

    name: str
    label: str
    limit: float
    worse_is_high: bool = True
    unit: str = ""
    criteria: str = ""
    family: str | None = None
    info: str = ""

    def to_js(self) -> dict:
        return {
            "kind": "norm", "name": self.name, "label": self.label, "limit": self.limit,
            "worseIsHigh": self.worse_is_high, "unit": self.unit,
            "criteria": self.info or self.criteria, "family": self.family or self.name,
        }  # fmt: skip


Attribute = CategoricalAttribute | ContinuousAttribute | NormAttribute


def _pretty(text: str) -> str:
    return str(text).replace("_", " ").strip().capitalize()
