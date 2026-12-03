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
     - metres; also the extrusion height (``height_col``, default ``"height"``); 3D is off without heights
   * - ``n_floors``
     - continuous
     - count of floors
   * - ``year``, ``first_construction_year``, ``last_modification_year``, ``decade``
     - continuous
     - years (``first_construction_year`` is drawn on 1975 to 2015)
   * - ``first_construction_wsf``, ``first_construction_ghsl``
     - continuous
     - WSF Evolution (1985 to 2015) and GHS-BUILT-S years
   * - ``roof_material``
     - categorical
     - ``dark_shadow``, ``metallic``, ``light_concrete``, ``asphalt``, ``tile``, ``concrete``, ``unknown``;
       ``metalic``, ``metal`` and ``bright_concrete`` are accepted
   * - ``roof_type``
     - categorical
     - ``flat``, ``inclined``, ``gable``, ``hip``, ``mixed``, ``unknown``
   * - ``roof_inclination``
     - continuous
     - degrees
   * - ``code_quality``
     - categorical
     - ``pre_code``, ``low_code``, ``medium_code``, ``high_code``
   * - ``structural_system``
     - categorical
     - ``ADO``, ``CR``, ``M``, ``W`` (other codes get automatic colours)
   * - ``blockPosition``, ``relativePosition``
     - categorical
     - ``isolated``, ``lateral``, ``corner``, ``confined``, ``torque`` (``relativePosition`` is the old name)

Norm columns
------------

Columns named like ``footprint_attributes`` outputs (``{NORM}_{param}``) are drawn green to red against the
code limit; the chart is the share of buildings equal or better than each value.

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
   * - ``slenderness_bbox``, ``slenderness_inertia``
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
       ``arrows``, ``popup``, ``basemap``, ``description``
   * - ``Arrow``
     - ``segments`` or ``col`` (+ ``length_col``, ``length_m``, ``scale``), ``label``, ``bidirectional``,
       ``style`` (``"arrow"`` or ``"dimension"``), ``width``, ``dash``, ``gray``, ``note``, ``visible``

Source prefixes
---------------

``fancymaps`` uses your column names as they are. In the other packages source columns are
``<source>_<quantity>`` (``survey_height``, ``cadaster_n_floors``, ``photo_height``, ...): ``survey_`` field
survey, ``cadaster_`` cadaster, ``photo_`` photogrammetry or lidar, ``vantor_``, ``overture_``, ``osm_``,
``gba_``, ``microsoft_``. Map their consolidated results (``height``, ``n_floors``, ``year``) with the presets.
