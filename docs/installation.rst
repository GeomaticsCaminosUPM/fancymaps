Installation
============

.. code-block:: bash

    pip install git+https://github.com/GeomaticsCaminosUPM/fancymaps
    # or, with uv
    uv add git+https://github.com/GeomaticsCaminosUPM/fancymaps

Dependencies: ``geopandas``, ``shapely>=2.0``, ``numpy``, ``pandas``,
``jinja2``, ``rasterio``, ``pillow``, ``matplotlib``.

Optional, for notebooks: ``ipython``, ``ipykernel`` (``pip install
"fancymaps[notebook] @ git+https://github.com/GeomaticsCaminosUPM/fancymaps"``).

The generated HTML loads MapLibre, deck.gl and basemap tiles from public
CDNs, so viewing a map needs internet access.

Development
-----------

.. code-block:: bash

    uv sync
    uv run pytest
    uv run ruff check .

Build these docs with:

.. code-block:: bash

    uv sync --group docs
    uv run sphinx-build -b html docs site

A pre-commit guard (``.githooks/pre-commit``, enabled once per clone with
``git config core.hooksPath .githooks``) rejects commits with files over
10 MB on the first attempt (commit again to confirm) and always rejects
files over 50 MB.
