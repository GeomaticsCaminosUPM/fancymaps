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
   fm.map_buildings(gdf, color_by="roof_material",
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
``concrete``; aliases ``metalic``, ``bright_concrete``), ``ROOF_TYPE``,
``ROOF_INCLINATION``, ``CODE_QUALITY``, ``STRUCTURAL_SYSTEM``,
``RELATIVE_POSITION`` and ``FOOTPRINT_NORMS`` (the footprint_attributes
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

Size and performance
--------------------

Coordinates are rounded to ``precision`` (1e-6 deg is about 0.1 m); pass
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
