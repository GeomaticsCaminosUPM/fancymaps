# Changelog

## Unreleased

- **Breaking, engine:** the building popup is a separate panel next to the Plots tab. Closing it never closes the plots, and the plots can be open at the same time. 3D mode shows real terrain relief (MapLibre terrain, imagery draped on it, camera tilted to at least 55 degrees). The hillshade layer and its checkbox are gone.
- New `Topic.default_rasters` (choosing a topic switches every raster off, then only these on) and `Topic.fixed_color` (one fixed colour for all buildings, e.g. light gray, no colour legend, "Color by" gets a "None (light gray)" entry).
- Arrows: `"dimension"` is a thin line with a perpendicular tick at both ends and no head (dotted with `dash`). `"arrow"` is a thick line with a head. Dotted lines use butt caps so the dots stay visible. Legend swatches show heads and ticks.
- **Breaking, names:** presets follow the new camelCase convention (`nFloors`, `geometrySource`, `heightSource`, `nFloorsSource`, `heightColumn`, `nFloorsColumn`, `rs_roof`, `rs_firstConstructionYear`, `rs_lastModificationYear`, `wsf_firstConstructionYear`, `ghsl_firstConstructionYear`, `roofType`, `roofInclination`, `codeQuality`, `structuralSystem`, `slendernessBbox`, `slendernessInertia`).

- Presets: `geometry_source`, `height_source`, `n_floors_source`, `height_column` and `n_floors_column` are known categorical attributes with one fixed colourblind-safe colour per source (`overture`, `osm`, `gba`, `microsoft`, `cadaster`, `vantor`, `photo`, `user_survey`, `height`). They replace the former `source` column of the other packages (breaking there, `height_source` now holds the source name).

- Presets: the WSF and GHSL year columns are `wsf_firstConstructionYear` / `ghsl_firstConstructionYear` (what `building_year` writes). The GNDT-II, CSCR-2010 and ASCE 7 parallelity limits are the best-grade boundaries of `footprint_attributes`, so maps and compliance columns agree.

- New documentation page *Naming conventions* (`docs/naming.rst`): recognised columns, norm limits, hidden `_` columns, basemap ids, Topic and Arrow arguments.

- Example notebook: the first code cell after the install defines `OUTPUT = Path("output")` and every file the notebook writes (the example maps) goes below it, so a new project only needs that one name changed. No hard-coded output paths or city names in file names.
- `examples/example.ipynb` rewritten as a step-by-step tour (AOI selector, attributes, rasters, topics, arrows, basemaps, presentation mode, widgets, HTML size tips) with short numbered sections and matplotlib figures.
- `fm.Arrow` (several arrow sets per topic, optional length column in metres), `Topic.popup` (thematic popup
  columns plus an "All columns" expander), `map_buildings(all_columns=True)`, `RasterLayer.class_labels`. The page
  data are embedded column-wise (much smaller HTML). Topic raster names match by fragment.
- Map UI redesigned after the structural-system paper: light/dark panels, one horizontal button row
  (theme, 3D, presentation mode, play, plots), presentation mode (`P`, or `?presentation`).
- `Topic` presets (`fm.Topic`) switch attributes, 2D/3D view, rasters and direction arrows together.
- Terrain relief in 3D mode (AWS terrain tiles). 3D is disabled when no building has a height.
- Opacity sliders for basemap, buildings and each raster. Google hybrid/satellite, Esri Clarity and
  Sentinel-2 cloudless basemaps (also in the notebook widgets). Panels always above the map.
- AOI selector: single panel, editable polygon (move corners, delete, redraw), Undo/Reset/Clear,
  selected vs original AOI in colourblind-safe colours, basemap switcher.

- Notebook widgets (`widgets` extra): `select_aoi`, `pick_file`, `match_classes`, headless via `FANCYMAPS_AUTO_ACCEPT=1`.

## 0.1.0
- First release: `map_buildings`, attribute classes, presets, `RasterLayer`.
