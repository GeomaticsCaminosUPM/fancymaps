"""Ready-made attributes for the columns produced by the exposure packages."""

from __future__ import annotations

import pandas as pd

from .attributes import (
    Attribute,
    CategoricalAttribute,
    ContinuousAttribute,
    NormAttribute,
)

BLUES = ["#cde2fb", "#9ec5f4", "#6da7ec", "#3987e5", "#1c5cab"]
YEAR_RAMP = ["#59305c", "#564c8c", "#568c9e", "#8cbf6e", "#e8c547"]

#: Roof classes; aliases cover the spellings used across the packages.
ROOF_MATERIAL = CategoricalAttribute(
    "rs_roof", "Roof material",
    colors={
        "dark_shadow": "#8744ad", "metallic": "#4299e1", "light_concrete": "#f2e3b3",
        "asphalt": "#6b7280", "tile": "#c8553d", "concrete": "#b8b8b0", "unknown": "#c9c9c2",
    },
    aliases={"metalic": "metallic", "metal": "metallic", "bright_concrete": "light_concrete"},
)  # fmt: skip

HEIGHT = ContinuousAttribute("height", "Height", BLUES, vmin=0, unit=" m")
N_FLOORS = ContinuousAttribute("nFloors", "Number of floors", BLUES, vmin=1, integer=True)
YEAR = ContinuousAttribute("year", "Construction year", YEAR_RAMP, integer=True)
FIRST_YEAR = ContinuousAttribute(
    "rs_firstConstructionYear", "First construction year", YEAR_RAMP, vmin=1975, vmax=2015, integer=True
)
WSF_YEAR = ContinuousAttribute(
    "wsf_firstConstructionYear", "Year (WSF Evolution)", YEAR_RAMP, vmin=1985, vmax=2015, integer=True
)
GHSL_YEAR = ContinuousAttribute(
    "ghsl_firstConstructionYear", "Year (GHS-BUILT-S)", YEAR_RAMP, vmin=1975, vmax=2015, integer=True
)
LAST_YEAR = ContinuousAttribute(
    "rs_lastModificationYear", "Last modification year", YEAR_RAMP, integer=True
)
DECADE = ContinuousAttribute("decade", "Construction decade", YEAR_RAMP, integer=True)
ROOF_TYPE = CategoricalAttribute(
    "roofType", "Roof type",
    colors={"flat": "#4299e1", "inclined": "#e2793f", "gable": "#e2a33f",
            "hip": "#4fbf8f", "mixed": "#8744ad", "unknown": "#9e9d94"},
)  # fmt: skip
ROOF_INCLINATION = ContinuousAttribute(
    "roofInclination", "Roof inclination", ["#cde2fb", "#e2c23f", "#c0392b"], vmin=0, unit="°"
)
CODE_QUALITY = CategoricalAttribute(
    "codeQuality", "Code quality",
    colors={"pre_code": "#c0392b", "low_code": "#e2a33f", "medium_code": "#4fbf8f",
            "high_code": "#3987e5"},
)  # fmt: skip
STRUCTURAL_SYSTEM = CategoricalAttribute(
    "structuralSystem", "Structural system",
    colors={"ADO": "#8744ad", "CR": "#4299e1", "M": "#e2a33f", "W": "#4fbf8f"},
)  # fmt: skip
RELATIVE_POSITION = CategoricalAttribute(
    "relativePosition", "Block position",
    colors={"isolated": "#E4E4E4", "lateral": "#A8CBE6", "corner": "#BCA9D8",
            "confined": "#7DBBAE", "torque": "#DE95A3"},
)  # fmt: skip

#: Same classes as ``RELATIVE_POSITION`` under the column name used by footprint_attributes.
BLOCK_POSITION = CategoricalAttribute(
    "blockPosition", "Block position",
    colors={"isolated": "#4299e1", "lateral": "#e2a33f", "corner": "#4fbf8f",
            "confined": "#8744ad", "torque": "#e57a44"},
)  # fmt: skip

#: One fixed colourblind-safe colour per source (Okabe-Ito based), shared by every source column.
SOURCE_COLORS = {
    "overture": "#0072B2", "osm": "#009E73", "gba": "#E69F00", "microsoft": "#CC79A7",
    "cadaster": "#56B4E9", "vantor": "#F0E442", "photo": "#7B3294", "user_survey": "#D55E00",
    "height": "#9e9d94",  # nFloorsSource / nFloorsColumn = "height": derived from the height, not counted
}  # fmt: skip
_SRC_LABELS = {"user_survey": "User survey", "osm": "OSM", "gba": "GBA"}
GEOMETRY_SOURCE = CategoricalAttribute(
    "geometrySource", "Geometry source",
    colors={k: v for k, v in SOURCE_COLORS.items() if k != "height" and k != "photo"}, labels=_SRC_LABELS,
)
HEIGHT_SOURCE = CategoricalAttribute(
    "heightSource", "Height source",
    colors={k: v for k, v in SOURCE_COLORS.items() if k != "height"}, labels=_SRC_LABELS,
)
N_FLOORS_SOURCE = CategoricalAttribute("nFloorsSource", "Floors source", colors=dict(SOURCE_COLORS), labels=_SRC_LABELS)


def _column_colors(kind: str) -> dict[str, str]:
    prefix = {"photo": "photo", "cadaster": "cadaster", "vantor": "vantor", "survey": "user_survey",
              "overture": "overture", "osm": "osm", "gba": "gba", "microsoft": "microsoft"}
    return {f"{p}_{kind}": SOURCE_COLORS[s] for p, s in prefix.items()}


#: Winning column (e.g. ``overture_nFloors``), coloured like its source.
HEIGHT_COLUMN = CategoricalAttribute(
    "heightColumn", "Height column",
    colors={**_column_colors("height"), **{k: v for k, v in _column_colors("nFloors").items()}},
)
N_FLOORS_COLUMN = CategoricalAttribute(
    "nFloorsColumn", "Floors column", colors={**_column_colors("nFloors"), "height": SOURCE_COLORS["height"]}
)

# (column, label, limit, worse_is_high, unit, criteria, family) -- the best-grade ("regular" / grade A) boundary of
# the footprint_attributes compliance limits (footprint_attributes.config), so maps and compliance columns agree.
_NORMS = [
    ("EC8_eccentricityRatio", "EC8 eccentricity ratio", 0.30, True, "", "EC8: eccentricity <= 0.30", "EC8"),
    ("EC8_radiusRatio", "EC8 radius ratio", 1.0, False, "", "EC8: radius ratio r_t / l_s >= 1.00", "EC8"),
    ("EC8_compactness", "EC8 compactness", 0.95, False, "", "EC8: compactness >= 0.95", "EC8"),
    ("ASCE7_setbackRatio", "ASCE 7 setback ratio", 0.2, True, "", "ASCE 7: setback ratio <= 0.20", "ASCE7"),
    ("ASCE7_holeRatio", "ASCE 7 hole ratio", 0.25, True, "", "ASCE 7: hole ratio <= 0.25", "ASCE7"),
    ("ASCE7_parallelityAngle", "ASCE 7 parallelity angle", 5, True, "°", "ASCE 7: angle <= 5°", "ASCE7"),
    ("GNDTII_beta1_mainShapeSlenderness", "GNDT-II β1", 0.8, False, "", "GNDT-II β1 >= 0.8 (grade A)", "GNDTII"),
    ("GNDTII_beta2_setbackRatio", "GNDT-II β2", 0.1, True, "", "GNDT-II β2 <= 0.1 (grade A)", "GNDTII"),
    ("GNDTII_beta4_eccentricityRatio", "GNDT-II β4", 0.2, True, "", "GNDT-II β4 <= 0.2 (grade A)", "GNDTII"),
    ("GNDTII_beta6_setbackSlenderness", "GNDT-II β6", 0.5, False, "", "GNDT-II β6 >= 0.5 (grade A)", "GNDTII"),
    ("CSCR2010_eccentricityRatio", "CSCR-2010 eccentricity ratio", 0.05, True, "", "CSCR-2010: eccentricity <= 0.05", "CSCR2010"),
    ("NTC23_setbackRatio", "NTC-23 setback ratio", 0.4, True, "", "NTC-23: setback ratio <= 0.40", "NTC23"),
    ("NTC23_holeRatio", "NTC-23 hole ratio", 0.4, True, "", "NTC-23: hole ratio <= 0.40", "NTC23"),
    ("NTC23_heightSlenderness", "NTC-23 height slenderness", 2.5, True, "", "NTC-23: H / B <= 2.5", "NTC23"),
    ("slendernessBbox", "Slenderness (bbox)", 4.0, True, "", "Slenderness (bbox) <= 4.0", "slenderness"),
    ("slendernessInertia", "Slenderness (inertia)", 4.0, True, "", "Slenderness (inertia) <= 4.0", "slenderness"),
]  # fmt: skip
FOOTPRINT_NORMS = [NormAttribute(c, lb, li, w, u, cr, f) for c, lb, li, w, u, cr, f in _NORMS]

#: Known columns in the order they appear in the "Color by" dropdown.
KNOWN: list[Attribute] = [
    HEIGHT, N_FLOORS, ROOF_MATERIAL, ROOF_TYPE, ROOF_INCLINATION, YEAR, FIRST_YEAR, WSF_YEAR, GHSL_YEAR,
    LAST_YEAR, DECADE, CODE_QUALITY, STRUCTURAL_SYSTEM, RELATIVE_POSITION, BLOCK_POSITION,
    GEOMETRY_SOURCE, HEIGHT_SOURCE, HEIGHT_COLUMN, N_FLOORS_SOURCE, N_FLOORS_COLUMN, *FOOTPRINT_NORMS,
]  # fmt: skip

_SKIP = {"geometry", "id", "fid", "index", "osm_id", "osmid"}


def auto_attributes(gdf, generic: bool = True, max_classes: int = 12) -> list[Attribute]:
    """Build attributes for the known columns present in *gdf*.

    Args:
        gdf: GeoDataFrame to inspect.
        generic: Also add a generic attribute for every other numeric column or
            low-cardinality text column.
        max_classes: Max distinct values for a text column to count as categorical.

    Returns:
        Attributes in dropdown order.
    """
    out: list[Attribute] = [a for a in KNOWN if a.name in gdf.columns]
    known = {a.name for a in out}
    if generic:
        for col in gdf.columns:
            if col in known or col in _SKIP or col == gdf.geometry.name:
                continue
            s = gdf[col]
            if pd.api.types.is_bool_dtype(s) or not pd.api.types.is_numeric_dtype(s):
                vals = s.dropna().astype(str).unique()
                if 0 < len(vals) <= max_classes:
                    out.append(CategoricalAttribute.auto(col, vals))
            elif s.notna().any():
                out.append(ContinuousAttribute(col, col.replace("_", " ").capitalize()))
    return out


def structural_system_for(values) -> CategoricalAttribute:
    """Structural-system attribute: fixed colors for known codes, auto for the rest."""
    base = dict(STRUCTURAL_SYSTEM.colors)
    extra = CategoricalAttribute.auto("structuralSystem", values).colors
    for k, v in extra.items():
        base.setdefault(k, v)
    return CategoricalAttribute("structuralSystem", "Structural system", base)
