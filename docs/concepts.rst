Concepts
========

Single HTML
-----------

Data and rasters are embedded in the output, so maps work in Jupyter, Colab
and from disk. Basemap tiles and the JavaScript libraries load from CDNs,
so internet is needed to view them.

.. code-block:: python

   import fancymaps as fm

   fm.map_buildings(gdf)  # attributes auto-detected from column names
   fm.map_buildings(gdf, color_by="rs_roof",
                    rasters=[fm.RasterLayer("dsm.tif", "DSM", hillshade=True)])

``map_buildings`` returns a :class:`~fancymaps.BuildingMap` with
``.save(path)``, ``.html`` and inline notebook display. ``gdf`` may be a
``{name: gdf}`` dict to get a dataset dropdown.

Attributes
----------

Three attribute classes describe how a column is styled:

.. list-table::
   :header-rows: 1
   :widths: 40 60

   * - Class
     - Purpose
   * - ``CategoricalAttribute(name, label, colors, order, labels, aliases)``
     - Discrete classes.
   * - ``ContinuousAttribute(name, label, palette, vmin, vmax, unit, integer)``
     - Numeric values on a palette.
   * - ``NormAttribute(name, label, limit, worse_is_high, unit, criteria)``
     - Numeric values against a code limit, green to red.

``auto_attributes(gdf)`` builds attributes for the known columns present.

Presets
-------

:mod:`fancymaps.presets` holds ready-made attributes: ``HEIGHT``,
``N_FLOORS``, ``YEAR``, ``FIRST_YEAR``, ``LAST_YEAR``, ``ROOF_MATERIAL``
(``dark_shadow``, ``metallic``, ``light_concrete``, ``asphalt``, ``tile``,
``concrete``, aliases ``metalic``, ``bright_concrete``), ``ROOF_TYPE``,
``ROOF_INCLINATION``, ``CODE_QUALITY``, ``CONSTRUCTION_QUALITY``, ``STRUCTURAL_SYSTEM`` (group), ``STRUCTURAL_SYSTEM_DETAIL``,
``RELATIVE_POSITION``, the source columns ``GEOMETRY_SOURCE``, ``HEIGHT_SOURCE``,
``N_FLOORS_SOURCE``, ``HEIGHT_COLUMN`` (one fixed colour per source, other names are grey) and ``FOOTPRINT_NORMS`` (the footprint_attributes
shape/regularity indices with their code limits).

Rasters
-------

``RasterLayer(source, name, cmap, opacity, max_pixels, vmin, vmax, classes,
rgb, hillshade, bounds)`` reprojects a GeoTIFF or array to Web Mercator,
downsamples it to ``max_pixels`` (default 600 000) and embeds it as a PNG
overlay with an opacity slider, keeping typical maps at 1-5 MB.

.. code-block:: python

   fm.map_buildings(
       gdf,
       rasters=[
           fm.RasterLayer("dsm.tif", "DSM hillshade", hillshade=True, opacity=0.5),
           fm.RasterLayer("sentinel.tif", "Sentinel-2 RGB", rgb=(3, 2, 1)),
           fm.RasterLayer("clusters.tif", "Clusters", classes={0: "#8744ad", 1: "#4299e1"}),
       ],
   )

Topics
------

A **topic** is a named preset in the "Topic" dropdown that switches everything at once: the attributes
offered in "Color by", the 2D or 3D view, the rasters shown and listed, the arrows and the popup.

.. code-block:: python

   fm.Topic("Building sizes", color_by="sizeL1", view="2d", popup=["sizeL1", "sizeL2"],
            arrows=[fm.Arrow(segments="_arr_L1", label="L1", bidirectional=True)])

A topic switches every raster off and only its ``default_rasters`` on (``rasters`` when that is None).
``fixed_color="#d9d9d9"`` paints all buildings one light gray without a colour legend.
3D is disabled when no building has a height. A click on a building opens its own panel (next to the plots, which
stay open) with the topic's ``popup``
columns. Every other column sits behind an "All columns" expander (columns whose name starts with
``_`` are never listed).

Arrows
------

``fm.Arrow`` draws arrows or dimension lines on every building. They are **never coloured**: sets are told
apart by line **pattern** (``dash``), **thickness** (``width``) and **grey level** (``gray``, mirrored in dark
mode), so the maps work in black and white and for colour-blind readers. Each set has a legend checkbox.

- ``style="arrow"``: a small arrow head (``bidirectional=True`` for both ends), e.g. building sides and forces.
- ``style="dimension"``: a line ending in short perpendicular ticks, like a drawing's dimension line.
- ``segments``: column with the segments of each building, as integer **decimetres east and north of the
  centre of its bounding box** (``fm.pack_segments``). Every segment becomes one arrow, so a building can
  carry several, and they sit exactly where they were measured. Alternatively ``col`` (a bearing in degrees)
  with ``length_col`` or ``length_m`` draws one arrow from the centre.

Line, surface and point layers
------------------------------

Besides buildings, a map can draw faults, earthquakes and similar data. There are three layer classes, all
built from a GeoDataFrame and passed with ``layers=[...]``. Colour comes from the same attribute classes as
the buildings (``CategoricalAttribute``, ``ContinuousAttribute``, ``NormAttribute``). Pass ``None`` instead of
the buildings when the map only has layers.

``fm.LineLayer``
   LineStrings such as fault traces. ``width`` is in pixels or metres (``width_unit``). ``dash`` makes a dashed
   line. In 3D mode the lines drape on the terrain. If the coordinates have Z, Z is the **depth below the
   surface** (positive down) and the line runs under the terrain.

``fm.SurfaceLayer``
   Polygons with Z, such as fault planes from the top trace down to the bottom depth. In 3D mode they are
   semi transparent surfaces with edge lines, placed below the terrain. The top edge follows the terrain. In 2D
   mode only the top edge (the fault trace) is drawn. ``depth_shading=True`` colours the plane in depth bands.
   The "Colour by" list of the layer offers "Depth" as well.

``fm.PointLayer``
   Points such as hypocentres. ``size_by`` sets the size and ``color_by`` the colour. With ``depth_col``
   (or Z) a point sits at its depth below the terrain in 3D mode. In 2D it is a circle. In 3D it is a shaded
   sphere with a true size in space. ``drop_lines=True`` adds thin lines up to the surface.

Depths are in ``depth_unit`` (``"m"`` or ``"km"``, surfaces and points default to ``"km"``). In 3D mode a depth
is multiplied by ``depth_exaggeration`` (a slider in the panel). The terrain exaggeration does not apply to depths.
The terrain exaggeration is 1 by default, the true scale. The slider goes from 1 to 6. Pass
``terrain_exaggeration`` to start higher. Maps without buildings also draw a soft shaded
relief in 3D, so that the terrain reads on flat basemaps.

Point sizes run from ``min_size`` to ``max_size`` pixels over ``size_range`` (default 2nd to 98th percentile).
``size_scale`` is ``"linear"`` (size grows with the value), ``"sqrt"`` (area grows with the value) or
``"magnitude"`` (``min_size * 10 ** (0.15 * (m - low))``, a factor 1.4 per magnitude unit, clipped at
``max_size``). For time use a numeric column such as the year.

Underground view
   Objects below the ground are hidden by an opaque terrain. This is the depth test. The "Underground view"
   switch in the panel (or ``underground=True``) makes the basemap translucent and draws the layers without that
   test, so fault planes and hypocentres show through the ground. Topics with surfaces or points at depth start
   in this view. The camera cannot go below the ground: the pitch is limited to 85 degrees. Use the "Side" button
   for a grazing view and the cross-section for a true side view.

Cross-section
   The section button in the map toolbar starts a section. Click two points on the map. A panel shows the
   hypocentres inside the swath (the width is a list in the panel), the cut of each fault plane with the vertical
   plane under the line, and the crossings of the traces. The axes are distance along the line and depth, at
   the same scale. Depth is below the surface, so the terrain relief is not drawn.

Every layer has a visibility checkbox, an opacity slider and a "colour by" list in the "Vector layers" box.
Clicking a feature opens the popup with the ``popup`` columns. The legend shows one block per visible layer
(colours, line or surface swatches and a size legend for points). The Plots tab has one chart per visible
layer. Presentation mode keeps these legends.

.. code-block:: python

   import fancymaps as fm

   layers = [
       fm.LineLayer(traces, "Fault traces", color_by="slip_type", width=3),
       fm.SurfaceLayer(planes, "Fault planes", color_by="slip_type", depth_unit="km"),
       fm.PointLayer(quakes, "Earthquakes", size_by="magnitude", size_scale="magnitude",
                     color_by="depth", depth_col="depth"),
   ]
   topics = [
       fm.Topic("Faults", layers=["Fault traces", "Fault planes"], buildings=False),
       fm.Topic("Earthquakes", layers=["Earthquakes", "Fault traces"], buildings=False),
   ]
   fm.map_buildings(None, layers=layers, topics=topics, out_html="faults.html")

Information
   Explanations and citations never sit in the legend or the plots. ``Topic.info``, the ``info`` argument of
   every layer and of ``RasterLayer`` and ``NormAttribute.criteria`` open in a popover when the small "i" button
   next to the title is clicked. The popover closes on a second click, on a click outside or with Escape. The
   text is plain, with blank lines for paragraphs and ``[text](https://...)`` for links. ``Topic.description``
   is the older name of ``Topic.info``.

A topic chooses the layers. Choosing it switches every vector layer off and only ``Topic.layers`` on.
``Topic.buildings=False`` hides the buildings, so one map can hold topics such as Faults, Earthquakes, Hazard
maps and Geology. Topics without ``layers`` behave as before.

Norm compliance chart
---------------------

For a ``NormAttribute`` the chart in the plots panel is the share of buildings that are **equal or better**
than each value (a cumulative line), with the area under it green, yellow and red like the buildings and a
marker at the code limit, labelled with the share that complies. A histogram would be dominated by the one
bar of buildings that comply.

3D, terrain and basemaps
------------------------

In 3D mode the buildings are extruded and the terrain is real 3D relief (open elevation tiles): the basemap is
draped on the terrain mesh, there is no hillshade shading, and the camera is tilted at least 55 degrees so the relief
is visible. A slider sets the **terrain exaggeration** (``terrain_exaggeration``, default 1.5, flat cities need
more). Buildings sit on the ground.

Basemaps: ``light``, ``dark`` (Esri canvases), ``esri_street``, ``esri_topo``, ``satellite``,
``esri_clarity``, ``sentinel2``, ``google_hybrid`` and ``google_satellite``. OpenStreetMap's own raster
tiles are not offered. The attribution "i" button starts collapsed. Sliders set the opacity of the
basemap, the buildings and each raster.

Size and performance
--------------------

Coordinates are rounded to ``precision`` (1e-6 deg is about 0.1 m). Pass
``simplify=<metres>`` to simplify geometries. Hundreds of thousands of
buildings render smoothly via WebGL, but the HTML grows about 0.3 KB per
building.

Function reference
------------------

.. list-table::
   :header-rows: 1
   :widths: 45 55

   * - Name
     - Purpose
   * - ``map_buildings(gdf, color_by, height_col, attributes, rasters, basemap, title, out_html, ...)``
     - Build the map.
   * - ``BuildingMap``
     - Result: ``.save(path)``, ``.html``, inline display.
   * - ``auto_attributes(gdf)``
     - Attributes for the known columns present.
