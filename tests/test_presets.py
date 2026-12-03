import geopandas as gpd
import shapely

from fancymaps import auto_attributes


def test_footprint_attributes_and_year_presets_are_known():
    gdf = gpd.GeoDataFrame(
        {
            "blockPosition": ["isolated", "corner"],
            "wsf_firstConstructionYear": [1985, 1990],
            "rs_firstConstructionYear": [1985, 2000],
            "rs_roof": ["asphalt", None],
        },
        geometry=[shapely.box(0, 0, 1, 1), shapely.box(2, 2, 3, 3)],
        crs=4326,
    )
    attrs = {a.name: a for a in auto_attributes(gdf)}
    assert attrs["blockPosition"].label == "Block position"
    assert attrs["rs_firstConstructionYear"].vmin == 1975
    assert "wsf_firstConstructionYear" in attrs and "rs_roof" in attrs


def test_source_columns_have_fixed_colours():
    from fancymaps.presets import SOURCE_COLORS

    gdf = gpd.GeoDataFrame(
        {"geometrySource": ["osm", "user_survey"], "heightSource": ["photo", "gba"],
         "heightColumn": ["overture_nFloors", "gba_height"], "nFloorsSource": ["height", "cadaster"]},
        geometry=[shapely.box(0, 0, 1, 1), shapely.box(2, 2, 3, 3)], crs=4326,
    )
    attrs = {a.name: a for a in auto_attributes(gdf)}
    assert {"geometrySource", "heightSource", "heightColumn", "nFloorsSource"} <= set(attrs)
    assert attrs["geometrySource"].colors["osm"] == SOURCE_COLORS["osm"]
    assert attrs["heightSource"].colors["photo"] == SOURCE_COLORS["photo"]
    assert attrs["heightColumn"].colors["overture_nFloors"] == SOURCE_COLORS["overture"]
    assert attrs["nFloorsSource"].colors["height"] == SOURCE_COLORS["height"]
    assert len(set(SOURCE_COLORS.values())) == len(SOURCE_COLORS)
