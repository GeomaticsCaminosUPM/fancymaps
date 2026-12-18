Naming conventions
==================

Which column names ``fancymaps`` recognises, which it hides, and the ids of its basemaps, topics and arrows.
Any other column still works: numeric columns become a continuous attribute and text columns with at most 12
distinct values a categorical one (``auto_attributes(gdf, generic=True)``). ``geometry``, ``id``, ``fid``,
``index``, ``osm_id`` and ``osmid`` are never offered as attributes.

Columns with a preset
---------------------

.. list-table::
   :header-rows: 1
   :widths: 34 16 50

   * - Column
     - Kind
     - Notes
   * - ``height``
     - continuous
     - metres. Also the extrusion height (``height_col``, default ``"height"``). 3D is off without heights
   * - ``nFloors``
     - continuous
     - count of floors
   * - ``year``, ``rs_firstConstructionYear``, ``rs_lastModificationYear``, ``decade``
     - continuous
     - years (``rs_firstConstructionYear`` is drawn on 1975 to 2015)
   * - ``wsf_firstConstructionYear``, ``ghsl_firstConstructionYear``
     - continuous
     - WSF Evolution (1985 to 2015) and GHS-BUILT-S years
   * - ``rs_roof``
     - categorical
     - ``dark_shadow``, ``metallic``, ``light_concrete``, ``asphalt``, ``tile``, ``concrete``, ``unknown``.
       ``metalic``, ``metal`` and ``bright_concrete`` are accepted
   * - ``roofType``
     - categorical
     - ``flat``, ``inclined``, ``gable``, ``hip``, ``mixed``, ``unknown``
   * - ``roofInclination``
     - continuous
     - degrees
   * - ``codeQuality``
     - categorical
     - ``pre-code``, ``low-code``, ``medium-code``, ``high-code``
   * - ``constructionQuality``
     - categorical
     - ``poor``, ``medium``, ``good``, ``very good``
   * - ``structuralSystemDetail``, ``structuralSystem``
     - categorical
     - every code and group of the exposure_database standard, including ``I`` (informal building, near black). Other values get automatic colours. ``structuralSystemDetail`` is the specific code and ``structuralSystem`` is the broad group (exposure_database)
   * - ``blockPosition``, ``relativePosition``
     - categorical
     - ``isolated``, ``lateral``, ``corner``, ``confined``, ``torque``

Norm columns
------------

Columns named like ``footprint_attributes`` outputs (``{NORM}_{param}``) are drawn green to red against the
code limit. The chart is the share of buildings equal or better than each value.

.. list-table::
   :header-rows: 1
   :widths: 40 20 40

   * - Column
     - Limit
     - Regular when
   * - ``EC8_eccentricityRatio``
     - 0.30
     - at most the limit
   * - ``EC8_radiusRatio``, ``EC8_compactness``
     - 1.0, 0.95
     - at least the limit
   * - ``ASCE7_setbackRatio``, ``ASCE7_holeRatio``, ``ASCE7_parallelityAngle``
     - 0.20, 0.25, 10
     - at most the limit
   * - ``GNDTII_beta1_mainShapeSlenderness``, ``GNDTII_beta6_setbackSlenderness``
     - 0.4, 0.25
     - at least the limit
   * - ``GNDTII_beta2_setbackRatio``, ``GNDTII_beta4_eccentricityRatio``
     - 0.3, 0.4
     - at most the limit
   * - ``CSCR2010_eccentricityRatio``, ``NTC23_setbackRatio``, ``NTC23_holeRatio``
     - 0.25, 0.4, 0.4
     - at most the limit
   * - ``slendernessBbox``, ``slendernessInertia``
     - 4.0
     - at most the limit

Hidden columns
--------------

A column whose name starts with ``_`` is embedded in the map but **never listed** in the popup or its "All
columns" expander. ``Arrow(segments="_arr_L1")`` reads such a column: per building a flat list of integers
``[x1, y1, x2, y2, ...]`` in decimetres east and north of the centre of the building's bounding box
(``fm.pack_segments``).

Basemap ids
-----------

.. list-table::
   :header-rows: 1
   :widths: 30 70

   * - ``basemap=``
     - Layer
   * - ``light``, ``dark``
     - Esri light-gray and dark-gray canvases
   * - ``esri_street``, ``esri_topo``
     - Esri street and topographic maps
   * - ``satellite``, ``esri_clarity``
     - Esri World Imagery and its sharper Clarity version
   * - ``google_hybrid``, ``google_satellite``
     - Google tiles
   * - ``sentinel2``
     - Sentinel-2 cloudless (EOX)

OpenStreetMap's own tiles are not offered (``"osm"`` maps to ``esri_street``).

Topic and Arrow arguments
-------------------------

.. list-table::
   :header-rows: 1
   :widths: 22 78

   * - Class
     - Arguments
   * - ``Topic``
     - ``name``, ``color_by``, ``attributes``, ``view`` (``"2d"`` or ``"3d"``), ``rasters``, ``available_rasters``,
       ``default_rasters``, ``fixed_color``, ``arrows``, ``popup``, ``basemap``, ``description``, ``layers``,
       ``buildings``
   * - ``Arrow``
     - ``segments`` or ``col`` (+ ``length_col``, ``length_m``, ``scale``), ``label``, ``bidirectional``,
       ``style`` (``"arrow"`` or ``"dimension"``), ``width``, ``dash``, ``gray``, ``note``, ``visible``

Vector layer arguments
----------------------

.. list-table::
   :header-rows: 1
   :widths: 22 78

   * - Class
     - Arguments
   * - all layers
     - ``gdf``, ``name`` (unique, used by ``Topic.layers``), ``attributes``, ``color_by``, ``color``, ``popup``,
       ``visible``, ``opacity``, ``depth_unit`` (``"m"`` or ``"km"``)
   * - ``LineLayer``
     - ``width``, ``width_unit`` (``"pixels"`` or ``"meters"``), ``dash``
   * - ``SurfaceLayer``
     - ``edge_width``, ``edge_color``. Needs Z (depth, positive down)
   * - ``PointLayer``
     - ``size_by``, ``size_range``, ``size_scale`` (``"linear"``, ``"sqrt"`` or ``"magnitude"``), ``min_size``,
       ``max_size``, ``depth_col``, ``size_label``

Z values and ``depth_col`` are depths below the surface, positive down. Layer geometries must be LineString,
Polygon or Point (and their Multi versions).

Source prefixes
---------------

``fancymaps`` uses your column names as they are. The full naming convention (camelCase words, ``rs_`` for
remote sensing) lives in the exposure_database documentation. Source columns there are
``<source>_<quantity>`` (``survey_height``, ``cadaster_nFloors``, ``photo_height``, ...): ``survey_`` field
survey, ``cadaster_`` cadaster, ``photo_`` photogrammetry or lidar, ``vantor_``, ``overture_``, ``osm_``,
``gba_``, ``microsoft_``. Map their consolidated results (``height``, ``nFloors``, ``year``) with the presets.
