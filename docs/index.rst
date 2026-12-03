fancymaps
=========

Self-contained interactive **3D building maps** (MapLibre + deck.gl) for
footprint attributes, heights, roofs and construction years. One
:func:`~fancymaps.map_buildings` call returns a map that displays inline in
Jupyter/Colab and saves to a single standalone ``.html`` file (data embedded,
no server needed).

It is part of the toolchain of the `Advanced Geomatics group (AGA)
<https://blogs.upm.es/aga/en/>`_ at the Universidad Politécnica de Madrid.
Source code:
`github.com/GeomaticsCaminosUPM/fancymaps
<https://github.com/GeomaticsCaminosUPM/fancymaps>`_.

.. image:: https://colab.research.google.com/assets/colab-badge.svg
   :target: https://colab.research.google.com/github/GeomaticsCaminosUPM/fancymaps/blob/main/examples/example.ipynb
   :alt: Open in Colab

Quick start
-----------

.. code-block:: bash

   pip install git+https://github.com/GeomaticsCaminosUPM/fancymaps

.. code-block:: python

   import geopandas as gpd
   import fancymaps as fm

   gdf = gpd.read_file("buildings.gpkg")  # any CRS, needs a "height" column for 3D
   fm.map_buildings(gdf, color_by="height")  # inline in a notebook
   fm.map_buildings(gdf, out_html="map.html")  # standalone file

Known columns are styled automatically (see :doc:`concepts`); any other
numeric or low-cardinality text column gets a generic attribute.

.. toctree::
   :maxdepth: 2
   :caption: Contents

   installation
   concepts
   naming
   api/index
   examples
   license
   citation

Indices
-------

* :ref:`genindex`
* :ref:`modindex`
