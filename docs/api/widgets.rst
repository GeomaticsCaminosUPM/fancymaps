widgets
=======

Notebook widgets (install with ``pip install "fancymaps[widgets]"``). All accept preset
arguments and ``auto_accept`` (or ``FANCYMAPS_AUTO_ACCEPT=1``) for unattended runs.

.. code-block:: python

   aoi = fm.select_aoi(place="Panama City", auto_accept=False)   # then press "Accept AOI"
   aoi.aoi          # GeoDataFrame, EPSG:4326
   path = fm.pick_file("Footprints", [".gpkg"]).path
   cm = fm.match_classes(clusters_gdf, ["dark_shadow", "metalic", "light_concrete", "asphalt"])
   cm.mapping       # {0: "metalic", ...}

.. automodule:: fancymaps.widgets
   :members: select_aoi, pick_file, match_classes, AOISelector, FilePicker, ClassMatcher, bbox_to_polygon, validate_mapping
