"""Line, surface and point layers: schema of the generated config."""

import json
import re

import geopandas as gpd
import pytest
from shapely.geometry import LineString, Point, Polygon

import fancymaps as fm


def _payload(html):
    m = re.search(r'<script id="payload" type="application/json">(.*?)</script>', html, re.DOTALL)
    return json.loads(m.group(1).replace("<\\/", "</"))


@pytest.fixture
def faults():
    lines = gpd.GeoDataFrame(
        {"id": [1, 2], "slip_type": ["normal", "reverse"], "rate": [0.5, 2.0]},
        geometry=[LineString([(0, 0), (0.1, 0.1)]), LineString([(0.2, 0), (0.3, 0.1)])],
        crs=4326,
    )
    planes = gpd.GeoDataFrame(
        {"id": [1], "slip_type": ["normal"], "dip": [60.0]},
        geometry=[Polygon([(0, 0, 0), (0.1, 0.1, 0), (0.12, 0.1, 10), (0.02, 0, 10)])],
        crs=4326,
    )
    quakes = gpd.GeoDataFrame(
        {"magnitude": [3.1, 5.2, 4.0], "depth": [5.0, 12.0, 30.0]},
        geometry=[Point(0.05, 0.05), Point(0.06, 0.02), Point(0.1, 0.0)],
        crs=4326,
    )
    return lines, planes, quakes


def test_layers_only_map_schema(faults):
    lines, planes, quakes = faults
    layers = [
        fm.LineLayer(lines, "Traces", color_by="slip_type", width=3, dash=(3, 2), popup=["rate"]),
        fm.SurfaceLayer(planes, "Planes", color_by="slip_type"),
        fm.PointLayer(quakes, "Quakes", size_by="magnitude", size_scale="magnitude", color_by="depth",
                      depth_col="depth"),
    ]  # fmt: skip
    topics = [fm.Topic("Faults", layers=["Traces", "Planes"], buildings=False),
              fm.Topic("Quakes", layers=["Quakes"], buildings=False)]  # fmt: skip
    P = _payload(fm.map_buildings(None, layers=layers, topics=topics).html)
    assert P["noBuildings"] is True and P["hasHeight"] is False and P["can3d"] is True
    line, surf, pts = P["layers"]
    assert (line["kind"], surf["kind"], pts["kind"]) == ("line", "surface", "point")
    assert line["width"] == 3 and line["widthUnit"] == "pixels" and line["dash"] == [3, 2]
    assert line["colorBy"] == "slip_type" and line["popup"] == ["rate"]
    assert line["data"]["cols"]["slip_type"] == ["normal", "reverse"]
    assert all(f["properties"] == {} for f in line["data"]["features"])
    assert (
        surf["depthFactor"] == 1000.0
        and surf["data"]["features"][0]["geometry"]["coordinates"][0][2][2] == 10
    )
    assert (
        pts["sizeBy"] == "magnitude"
        and pts["sizeScale"] == "magnitude"
        and pts["depthCol"] == "depth"
    )
    assert pts["minSize"] < pts["maxSize"] and pts["sizeRange"] is None
    assert [t["layers"] for t in P["topics"]] == [["Traces", "Planes"], ["Quakes"]]
    assert all(t["buildings"] is False for t in P["topics"])
    w, _s, e, n = (*P["bounds"][0], *P["bounds"][1])
    assert w <= 0 and e >= 0.3 and n >= 0.1


def test_layers_next_to_buildings_keep_building_topics(faults):
    lines, _, _ = faults
    b = gpd.GeoDataFrame(
        {"id": [1], "height": [5.0]},
        geometry=[Polygon([(0, 0), (0, 1e-4), (1e-4, 1e-4)])],
        crs=4326,
    )
    P = _payload(fm.map_buildings(b, color_by="height", layers=[fm.LineLayer(lines, "T")],
                                  topics=[fm.Topic("H", "height")]).html)  # fmt: skip
    assert P["noBuildings"] is False and P["hasHeight"] is True
    assert P["topics"][0]["buildings"] is True and P["topics"][0]["layers"] == []


def test_validation(faults):
    lines, planes, quakes = faults
    with pytest.raises(ValueError, match="need"):
        fm.map_buildings(None, layers=[fm.LineLayer(quakes, "x")])
    with pytest.raises(ValueError, match="Z"):
        fm.map_buildings(
            None, layers=[fm.SurfaceLayer(planes.assign(geometry=planes.force_2d()), "x")]
        )
    with pytest.raises(ValueError, match="unknown layers"):
        fm.map_buildings(
            None, layers=[fm.LineLayer(lines, "T")], topics=[fm.Topic("a", layers=["nope"])]
        )
    with pytest.raises(ValueError, match="size_scale"):
        fm.map_buildings(None, layers=[fm.PointLayer(quakes, "x", size_scale="cubic")])
    with pytest.raises(ValueError, match="color_by"):
        fm.map_buildings(None, layers=[fm.LineLayer(lines, "x", color_by="missing")])
    with pytest.raises(ValueError, match="unique"):
        fm.map_buildings(None, layers=[fm.LineLayer(lines, "x"), fm.LineLayer(lines, "x")])
    with pytest.raises(ValueError, match="at least one"):
        fm.map_buildings(None)


def test_info_depth_shading_and_drop_lines():
    import geopandas as gpd
    from shapely.geometry import Point, Polygon

    plane = gpd.GeoDataFrame(
        {"a": [1]}, geometry=[Polygon([(0, 0, 0), (1, 0, 0), (1, 0.1, 10), (0, 0.1, 10)])], crs=4326
    )
    pts = gpd.GeoDataFrame({"depth": [5.0], "m": [4.0]}, geometry=[Point(0.5, 0.5)], crs=4326)
    s = fm.SurfaceLayer(plane, "p", depth_shading=True, info="Plane note.").to_js()
    assert s["depthShading"] is True and s["info"] == "Plane note."
    q = fm.PointLayer(pts, "q", depth_col="depth", size_by="m", drop_lines=True).to_js()
    assert q["dropLines"] is True and q["info"] == ""


def test_topic_info_and_description_alias():
    assert fm.Topic("x", info="Note.").to_js()["info"] == "Note."
    assert fm.Topic("x", description="Old.").to_js()["info"] == "Old."


def test_underground_and_auto_exaggeration_in_payload():
    import json
    import re

    import geopandas as gpd
    from shapely.geometry import LineString

    ln = gpd.GeoDataFrame({"a": [1]}, geometry=[LineString([(0, 0), (1, 1)])], crs=4326)
    html = fm.map_buildings(None, layers=[fm.LineLayer(ln, "l")], underground=True, bearing=30).html
    payload = json.loads(
        re.search(r'id="payload" type="application/json">(.*?)</script>', html, re.DOTALL).group(1)
    )
    assert payload["underground"] is True and payload["bearing"] == 30
    assert payload["terrainExaggeration"] is None
