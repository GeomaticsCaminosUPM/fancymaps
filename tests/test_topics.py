"""Topics, arrows, popup columns and the columnar payload."""

import json
import re

import geopandas as gpd
from shapely.geometry import box

import fancymaps as fm


def _payload(html):
    m = re.search(r'<script id="payload" type="application/json">(.*?)</script>', html, re.S)
    return json.loads(m.group(1).replace("<\\/", "</"))


def test_topics_arrows_and_columnar_payload():
    g = gpd.GeoDataFrame({"id": [1, 2], "height": [5.0, None], "foo": ["a", "b"], "dir": [10.0, 90.0],
                          "len": [8.0, 4.0]}, geometry=[box(0, 0, 1e-4, 1e-4), box(2e-4, 0, 3e-4, 1e-4)], crs=4326)
    t = fm.Topic("Sizes", "height", view="2d", arrows=[fm.Arrow("dir", "len", color="#D55E00", label="L")],
                 popup=["height"], rasters=["DTM"])
    m = fm.map_buildings(g, color_by="height", topics=[t], all_columns=True)
    P = _payload(m.html)
    assert P["topics"][0]["arrows"][0]["lengthCol"] == "len" and P["topics"][0]["popup"] == ["height"]
    ds = next(iter(P["datasets"].values()))
    assert set(ds["cols"]) >= {"height", "foo", "dir", "len"} and ds["cols"]["height"] == [5.0, None]
    assert all(f["properties"] == {} for f in ds["features"])  # rebuilt in the page from ``cols``
    assert P["hasHeight"] is True


def test_no_heights_disables_3d_flag():
    g = gpd.GeoDataFrame({"id": [1], "x": [1.0]}, geometry=[box(0, 0, 1e-4, 1e-4)], crs=4326)
    assert _payload(fm.map_buildings(g, color_by="x", height_col=None).html)["hasHeight"] is False
