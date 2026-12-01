# Changelog

## Unreleased

- `examples/example.ipynb` rewritten as a step-by-step tour (AOI selector, attributes, rasters, topics, arrows, basemaps, presentation mode, widgets, HTML size tips) with short numbered sections and matplotlib figures.
- `fm.Arrow` (several arrow sets per topic, optional length column in metres), `Topic.popup` (thematic popup
  columns plus an "All columns" expander), `map_buildings(all_columns=True)`, `RasterLayer.class_labels`; the page
  data are embedded column-wise (much smaller HTML); topic raster names match by fragment.
- Map UI redesigned after the structural-system paper: light/dark panels, one horizontal button row
  (theme, 3D, presentation mode, play, plots), presentation mode (`P`, or `?presentation`).
- `Topic` presets (`fm.Topic`) switch attributes, 2D/3D view, rasters and direction arrows together.
- Terrain relief in 3D mode (AWS terrain tiles); 3D is disabled when no building has a height.
- Opacity sliders for basemap, buildings and each raster; Google hybrid/satellite, Esri Clarity and
  Sentinel-2 cloudless basemaps (also in the notebook widgets); panels always above the map.
- AOI selector: single panel, editable polygon (move corners, delete, redraw), Undo/Reset/Clear,
  selected vs original AOI in colourblind-safe colours, basemap switcher.

- Notebook widgets (`widgets` extra): `select_aoi`, `pick_file`, `match_classes`, headless via `FANCYMAPS_AUTO_ACCEPT=1`.

## 0.1.0
- First release: `map_buildings`, attribute classes, presets, `RasterLayer`.
