"""fancymaps: self-contained interactive 3D building maps.

Quick start:
    >>> import fancymaps as fm
    >>> fm.map_buildings(gdf, color_by="height")          # inline in Jupyter
    >>> fm.map_buildings(gdf, out_html="map.html")        # standalone file
"""

from . import presets
from .attributes import CategoricalAttribute, ContinuousAttribute, NormAttribute
from .layers import LineLayer, PointLayer, SurfaceLayer
from .map import BASEMAPS, BuildingMap, map_buildings
from .presets import auto_attributes
from .rasters import RasterLayer
from .topics import Arrow, Topic, pack_segments
from .widgets import AOISelector, ClassMatcher, FilePicker, match_classes, pick_file, select_aoi

__version__ = "0.1.0"
__all__ = [
    "BASEMAPS",
    "AOISelector",
    "Arrow",
    "BuildingMap",
    "CategoricalAttribute",
    "ClassMatcher",
    "ContinuousAttribute",
    "FilePicker",
    "LineLayer",
    "NormAttribute",
    "PointLayer",
    "RasterLayer",
    "SurfaceLayer",
    "Topic",
    "auto_attributes",
    "map_buildings",
    "match_classes",
    "pack_segments",
    "pick_file",
    "presets",
    "select_aoi",
]  # fmt: skip
