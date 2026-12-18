import geopandas as gpd
import numpy as np
import pytest
from shapely.geometry import box

import fancymaps as fm
from fancymaps import widgets as w


def test_bbox_to_polygon():
    assert w.bbox_to_polygon(-1, 40, 0, 41).bounds == (-1, 40, 0, 41)
    with pytest.raises(ValueError):
        w.bbox_to_polygon(1, 40, 0, 41)


def test_parse_geocode():
    g, n = w.parse_geocode({"display_name": "X", "geojson": box(0, 0, 1, 1).__geo_interface__})
    assert n == "X" and g.area == 1
    g, _ = w.parse_geocode({"boundingbox": ["1", "2", "3", "4"], "lat": 0, "lon": 0})
    assert g.bounds == (3, 1, 4, 2)
    g, _ = w.parse_geocode({"lat": "10", "lon": "20"})
    assert g.contains(g.centroid)


def test_geocode_not_found(monkeypatch):
    pytest.importorskip("geopy")
    from geopy.geocoders import Nominatim

    monkeypatch.setattr(Nominatim, "geocode", lambda *a, **k: None)
    with pytest.raises(ValueError):
        w.geocode_place("nowhere")


def test_validate_mapping():
    L = ["a", "b"]
    assert w.validate_mapping({0: "a", 1: "b"}, [0, 1], L, unique=True) == {0: "a", 1: "b"}
    with pytest.raises(ValueError):
        w.validate_mapping({0: "a"}, [0, 1], L)
    with pytest.raises(ValueError):
        w.validate_mapping({0: "a", 1: "a"}, [0, 1], L, unique=True)


def test_auto_accept_env(monkeypatch):
    monkeypatch.setenv("FANCYMAPS_AUTO_ACCEPT", "1")
    assert w.env_auto_accept() and not w.env_auto_accept(False)


def test_clean_and_area():
    p = box(0, 0, 0.1, 0.1)
    assert w.clean_polygon(p).equals(p)
    assert 100 < w.area_km2(p) < 130


def test_read_polygon_file(tmp_path):
    f = tmp_path / "a.gpkg"
    gpd.GeoDataFrame(geometry=[box(0, 0, 1, 1)], crs=4326).to_file(f)
    assert w.read_polygon_file(f).area == pytest.approx(1)


def test_select_aoi_headless():
    pytest.importorskip("ipyleaflet")
    s = fm.select_aoi(bbox=(-0.1, 40, -0.09, 40.01), auto_accept=True, max_area_km2=None)
    assert s.aoi.crs.to_epsg() == 4326 and len(s.aoi) == 1
    assert s.bounds[0] == pytest.approx(-0.1)


def test_match_classes_headless():
    pytest.importorskip("ipyleaflet")
    g = gpd.GeoDataFrame({"cluster": [0, 1]}, geometry=[box(0, 0, 1, 1), box(1, 0, 2, 1)], crs=4326)
    m = fm.match_classes(g, ["x", "y"], preset={0: "x", 1: "y"}, auto_accept=True)
    assert m.mapping == {0: "x", 1: "y"}
    r = fm.match_classes(
        np.array([[0, 1], [1, 0]]),
        ["x", "y"],
        raster_bounds=(0, 0, 1, 1),
        preset={0: "x", 1: "y"},
        auto_accept=True,
    )
    assert r.mapping == {0: "x", 1: "y"}


def test_pick_file_preset(tmp_path):
    pytest.importorskip("ipywidgets")
    f = tmp_path / "a.txt"
    f.write_text("x")
    assert fm.pick_file(preset=str(f)).path == str(f)


def test_select_aoi_file_centres_map(tmp_path):
    pytest.importorskip("ipyleaflet")
    f = tmp_path / "aoi.gpkg"
    gpd.GeoDataFrame(geometry=[box(-79.54, 8.97, -79.52, 8.99)], crs=4326).to_file(f)
    s = fm.select_aoi(file=f, auto_accept=False, max_area_km2=None)
    assert s.map.zoom > 2
    assert s.map.center == pytest.approx((8.98, -79.53), abs=0.01)


def test_select_aoi_bbox_and_confirm_false():
    pytest.importorskip("ipyleaflet")
    s = fm.select_aoi(bbox=(10, 20, 10.1, 20.1), auto_accept=False, max_area_km2=None)
    assert s.map.zoom > 2 and s.map.center == pytest.approx((20.05, 10.05), abs=0.01)
    s = fm.select_aoi(bbox=(10, 20, 10.1, 20.1), confirm=False, max_area_km2=None)
    assert s.aoi is not None


def test_class_matcher_centres_overlay():
    pytest.importorskip("ipyleaflet")
    g = gpd.GeoDataFrame(
        {"cluster": [0, 1]},
        geometry=[box(-79.54, 8.97, -79.53, 8.98), box(-79.53, 8.97, -79.52, 8.98)],
        crs=4326,
    )
    m = fm.match_classes(g, ["x", "y"])
    assert m.map.zoom > 2 and m.map.center == pytest.approx((8.975, -79.53), abs=0.01)
