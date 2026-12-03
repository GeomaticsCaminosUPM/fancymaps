import geopandas as gpd
import shapely

from fancymaps import auto_attributes


def test_footprint_attributes_and_year_presets_are_known():
    gdf = gpd.GeoDataFrame(
        {
            "blockPosition": ["isolated", "corner"],
            "first_construction_wsf": [1985, 1990],
            "first_construction_year": [1985, 2000],
            "roof_material": ["asphalt", None],
        },
        geometry=[shapely.box(0, 0, 1, 1), shapely.box(2, 2, 3, 3)],
        crs=4326,
    )
    attrs = {a.name: a for a in auto_attributes(gdf)}
    assert attrs["blockPosition"].label == "Block position"
    assert attrs["first_construction_year"].vmin == 1975
    assert "first_construction_wsf" in attrs and "roof_material" in attrs


def test_source_columns_have_fixed_colours():
    from fancymaps.presets import SOURCE_COLORS

    gdf = gpd.GeoDataFrame(
        {"geometry_source": ["osm", "user_survey"], "height_source": ["photo", "gba"],
         "height_column": ["overture_n_floors", "gba_height"], "n_floors_source": ["height", "cadaster"]},
        geometry=[shapely.box(0, 0, 1, 1), shapely.box(2, 2, 3, 3)], crs=4326,
    )
    attrs = {a.name: a for a in auto_attributes(gdf)}
    assert {"geometry_source", "height_source", "height_column", "n_floors_source"} <= set(attrs)
    assert attrs["geometry_source"].colors["osm"] == SOURCE_COLORS["osm"]
    assert attrs["height_source"].colors["photo"] == SOURCE_COLORS["photo"]
    assert attrs["height_column"].colors["overture_n_floors"] == SOURCE_COLORS["overture"]
    assert attrs["n_floors_source"].colors["height"] == SOURCE_COLORS["height"]
    assert len(set(SOURCE_COLORS.values())) == len(SOURCE_COLORS)
