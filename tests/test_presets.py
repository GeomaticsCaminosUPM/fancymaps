import geopandas as gpd
import shapely

from fancymaps import auto_attributes


def test_footprint_attributes_and_year_presets_are_known():
    gdf = gpd.GeoDataFrame(
        {
            "blockPosition": ["isolated", "corner"],
            "year_first_construction_wsf": [1985, 1990],
            "first_construction_year": [1985, 2000],
            "roof_material": ["asphalt", None],
        },
        geometry=[shapely.box(0, 0, 1, 1), shapely.box(2, 2, 3, 3)],
        crs=4326,
    )
    attrs = {a.name: a for a in auto_attributes(gdf)}
    assert attrs["blockPosition"].label == "Block position"
    assert attrs["first_construction_year"].vmin == 1975
    assert "year_first_construction_wsf" in attrs and "roof_material" in attrs
