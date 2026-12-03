# fancymaps

Self-contained interactive **3D building maps** (MapLibre + deck.gl) for footprint
attributes, heights, roofs and construction years. One `map_buildings` call returns a
map that displays inline in Jupyter/Colab and saves to a single standalone `.html`
(data embedded, no server needed).

[![Docs](https://img.shields.io/badge/docs-GitHub%20Pages-blue)](https://geomaticscaminosupm.github.io/fancymaps/)
[![Open in Colab](https://colab.research.google.com/assets/colab-badge.svg)](https://colab.research.google.com/github/GeomaticsCaminosUPM/fancymaps/blob/main/examples/example.ipynb)

## Installation

```bash
pip install git+https://github.com/GeomaticsCaminosUPM/fancymaps
# or, with uv
uv add git+https://github.com/GeomaticsCaminosUPM/fancymaps
```

The HTML loads MapLibre, deck.gl, elevation and basemap tiles (Esri, Google; never OpenStreetMap's own tiles) from public CDNs, so viewing needs internet.

## Quick start

```python
import geopandas as gpd
import fancymaps as fm

gdf = gpd.read_file("buildings.gpkg")  # any CRS, needs a "height" column for 3D
fm.map_buildings(gdf, color_by="height")  # inline in a notebook
fm.map_buildings(gdf, out_html="map.html")  # standalone file
```

Known columns are styled automatically (see [Presets](#presets)); any other numeric or
low-cardinality text column gets a generic attribute.

## Naming conventions

Presets recognise `height`, `n_floors`, `year`, `first_construction_year`, `last_modification_year`, `roof_material`, `roof_type`, `code_quality`, `structural_system`, `blockPosition` and the `{NORM}_{param}` norm columns; other columns work as generic attributes. Columns starting with `_` are hidden from the popup (used by `Arrow(segments=...)`). Basemap ids, `Topic` and `Arrow` arguments: [Naming conventions](https://geomaticscaminosupm.github.io/fancymaps/naming.html).

## API

| Name | Purpose |
|---|---|
| `map_buildings(gdf, color_by, height_col, attributes, rasters, basemap, title, out_html, ...)` | Build the map. `gdf` may be `{name: gdf}` for a dataset dropdown. |
| `BuildingMap` | Result: `.save(path)`, `.html`, inline display. |
| `CategoricalAttribute(name, label, colors, order, labels, aliases)` | Discrete classes. |
| `ContinuousAttribute(name, label, palette, vmin, vmax, unit, integer)` | Numeric on a palette. |
| `NormAttribute(name, label, limit, worse_is_high, unit, criteria)` | Numeric vs a code limit, green to red; its chart is the cumulative share of buildings equal or better than each value. |
| `Topic(name, color_by, attributes, view, rasters, arrows, popup, ...)` | Dropdown preset: attributes, 2D/3D, rasters, arrows and popup columns together. |
| `Arrow(segments, col, style, width, dash, gray, ...)` | Arrows or dimension lines on every building, told apart by pattern, width and grey level (never colour). |
| `RasterLayer(source, name, cmap, opacity, max_pixels, vmin, vmax, classes, rgb, hillshade, bounds)` | Downsampled GeoTIFF/array overlay with opacity slider. |
| `auto_attributes(gdf)` | Attributes for the known columns present. |

### Rasters

```python
fm.map_buildings(
    gdf,
    rasters=[
        fm.RasterLayer("dsm.tif", "DSM hillshade", hillshade=True, opacity=0.5),
        fm.RasterLayer("sentinel.tif", "Sentinel-2 RGB", rgb=(3, 2, 1)),
        fm.RasterLayer("clusters.tif", "Clusters", classes={0: "#8744ad", 1: "#4299e1"}),
    ],
)
```

Rasters are reprojected to Web Mercator and downsampled to `max_pixels` (default 600 000)
and embedded as PNG, keeping typical maps at 1-5 MB.

### Presets

`fancymaps.presets` holds ready-made attributes: `HEIGHT`, `N_FLOORS`, `YEAR`,
`FIRST_YEAR`, `LAST_YEAR`, `ROOF_MATERIAL` (`dark_shadow`, `metallic`, `light_concrete`,
`asphalt`, `tile`, `concrete`; aliases `metalic`, `bright_concrete`), `ROOF_TYPE`,
`ROOF_INCLINATION`, `CODE_QUALITY`, `STRUCTURAL_SYSTEM`, `RELATIVE_POSITION`, the source columns
`GEOMETRY_SOURCE`, `HEIGHT_SOURCE`, `N_FLOORS_SOURCE`, `HEIGHT_COLUMN` (fixed colours per source: `overture`, `osm`,
`gba`, `microsoft`, `cadaster`, `vantor`, `photo`, `user_survey`, `height`; other names are grey), and
`FOOTPRINT_NORMS` (the footprint_attributes shape/regularity indices with their code limits).

### Size and performance

Coordinates are rounded to `precision` (1e-6 deg ≈ 0.1 m); pass `simplify=<metres>` to
simplify geometries. Hundreds of thousands of buildings render smoothly via WebGL, but
the HTML grows ~0.3 KB per building.

## Development

```bash
uv sync
uv run pytest
uv run ruff check .
```

A pre-commit guard (`.githooks/pre-commit`, enabled with
`git config core.hooksPath .githooks`) rejects commits with files over 10 MB on the first
attempt (commit again to confirm) and always rejects files over 50 MB.

Documentation: <https://geomaticscaminosupm.github.io/fancymaps/>. Build locally with
`uv sync --group docs && uv run sphinx-build -b html docs site`.

License: EUPL-1.2.

## Notebook widgets

`pip install "fancymaps[widgets]"` adds `fm.select_aoi()` (file / place name / bbox, always shown on a map),
`fm.pick_file()` and `fm.match_classes()` (cluster id to label on a map). Set `FANCYMAPS_AUTO_ACCEPT=1`
(or pass `auto_accept=True` with preset arguments) to run notebooks unattended.
