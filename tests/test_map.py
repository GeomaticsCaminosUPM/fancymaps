import json
import re

import geopandas as gpd
import numpy as np
import pytest
import rasterio
from rasterio.transform import from_origin
from shapely.geometry import box

import fancymaps as fm


@pytest.fixture
def gdf():
    geoms = [box(-79.52 + i * 1e-4, 8.98, -79.5199 + i * 1e-4, 8.9801) for i in range(20)]
    return gpd.GeoDataFrame(
        {
            "height": np.linspace(3, 30, 20),
            "rs_roof": ["metalic", "light_concrete", "asphalt", "dark_shadow"] * 5,
            "year": np.linspace(1950, 2020, 20),
            "EC8_eccentricityRatio": np.linspace(0, 0.6, 20),
            "other": ["a", "b"] * 10,
        },
        geometry=geoms,
        crs=4326,
    )


def _payload(html):
    return json.loads(
        re.search(r'id="payload" type="application/json">(.*?)</script>', html, re.DOTALL).group(1)
    )


def test_auto_attributes(gdf):
    names = [a.name for a in fm.auto_attributes(gdf)]
    assert names[:4] == ["height", "rs_roof", "year", "EC8_eccentricityRatio"]
    assert "other" in names


def test_map_embeds_data(gdf, tmp_path):
    m = fm.map_buildings(gdf, color_by="rs_roof", out_html=tmp_path / "m.html")
    p = _payload(m.html)
    assert len(p["datasets"]["Buildings"]["features"]) == 20
    assert p["colorBy"] == "rs_roof"
    assert (tmp_path / "m.html").exists()
    assert "srcdoc" in m._repr_html_()
    assert "http.server" not in m.html


def test_projected_input_and_multi_dataset(gdf):
    m = fm.map_buildings({"a": gdf.to_crs(32617), "b": gdf}, simplify=1)
    assert set(_payload(m.html)["datasets"]) == {"a", "b"}


def test_bad_color_by(gdf):
    with pytest.raises(ValueError):
        fm.map_buildings(gdf, color_by="nope")


def test_raster_layer(gdf, tmp_path):
    path = tmp_path / "r.tif"
    data = np.random.rand(1, 50, 60).astype("float32")
    with rasterio.open(
        path,
        "w",
        driver="GTiff",
        height=50,
        width=60,
        count=1,
        dtype="float32",
        crs="EPSG:4326",
        transform=from_origin(-79.521, 8.982, 5e-5, 5e-5),
    ) as dst:
        dst.write(data)
    m = fm.map_buildings(gdf, rasters=[fm.RasterLayer(path, "R", max_pixels=2000)])
    r = _payload(m.html)["rasters"][0]
    assert r["url"].startswith("data:image/png;base64,") and len(r["coordinates"]) == 4
    arr = fm.RasterLayer(data[0], "A", bounds=(-79.52, 8.98, -79.51, 8.99), hillshade=True).to_js()
    assert arr["name"] == "A"


def test_topic_default_rasters_and_fixed_color():
    import pytest

    t = fm.Topic("Sizes", fixed_color="#d9d9d9", default_rasters=["DTM"], rasters=["DTM", "DSM"])
    js = t.to_js()
    assert js["fixedColor"] == "#d9d9d9" and js["defaultRasters"] == ["DTM"]
    assert fm.Topic("x").to_js()["defaultRasters"] is None   # None: the `rasters` ones stay the active ones
    assert fm.Topic("x", default_rasters=[]).to_js()["defaultRasters"] == []
    with pytest.raises(ValueError):
        fm.Topic("bad", fixed_color="gray").to_js()


def test_html_has_no_hillshade_basemap_and_separate_popup(tmp_path):
    import geopandas as gpd
    from shapely.geometry import box

    g = gpd.GeoDataFrame({"id": ["a"], "height": [9.0]}, geometry=[box(-79.5, 9.0, -79.4999, 9.0001)], crs=4326)
    html = fm.map_buildings(g, out_html=tmp_path / "m.html").html
    assert "world_hillshade" not in html.lower()
    assert '<aside id="popup"' in html and 'id="right"' in html


def test_height_is_kept_when_it_is_not_an_attribute(gdf):
    p = _payload(fm.map_buildings(gdf, color_by="year", attributes=[fm.ContinuousAttribute("year", "Year", ["#fff", "#000"])]).html)
    name = next(iter(p["datasets"]))
    assert "height" in p["datasets"][name]["cols"]


def test_histogram_of_a_nearly_constant_raster():
    import numpy as np

    data = np.full((8, 8), 0.3, "float32")
    data[0, 0] = np.nextafter(np.float32(0.3), np.float32(1.0))  # differs in the last bit
    js = fm.RasterLayer(data, "A", bounds=(0, 0, 1, 1)).to_js()
    assert js["hist"]["type"] == "bins" and sum(js["hist"]["counts"]) == 64
