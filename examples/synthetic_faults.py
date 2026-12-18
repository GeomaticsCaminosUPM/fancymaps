"""Synthetic faults and earthquakes on a 3D map. No real data is used.

Run it, then open ``faults.html``. The 3D view shows the fault planes and the hypocentres below the
terrain. Tick "Underground view" in the panel to make the terrain translucent, and use the section
button to draw a cross-section.
"""

import geopandas as gpd
import numpy as np
from shapely.geometry import LineString, Point, Polygon

import fancymaps as fm


def synthetic_data(seed: int = 1):
    """Six faults (traces and dipping planes) and 300 earthquakes."""
    rng = np.random.default_rng(seed)
    lon0, lat0 = -105.5, 39.7
    kinds = ["normal", "reverse", "strike-slip"]
    traces, planes = [], []
    for i in range(6):
        x, y = lon0 + rng.uniform(-0.25, 0.25), lat0 + rng.uniform(-0.2, 0.2)
        az = np.radians(rng.uniform(0, 180))
        length = rng.uniform(0.15, 0.35)
        pts = [
            (
                x + t * length * np.sin(az) + rng.normal(0, 0.005),
                y + t * length * np.cos(az) + rng.normal(0, 0.005),
            )
            for t in np.linspace(0, 1, 6)
        ]
        dip, depth = rng.uniform(40, 85), rng.uniform(8, 18)
        off = (
            depth / np.tan(np.radians(dip)) / 111.0
        )  # horizontal shift of the bottom edge, in degrees
        top = [(a, b, 0.0) for a, b in pts]
        bottom = [(a + np.cos(az) * off, b - np.sin(az) * off, depth) for a, b in pts[::-1]]
        row = {"id": i, "name": f"Fault {i}", "slip_type": kinds[i % 3], "dip": round(dip),
               "slip_rate_mm_yr": round(rng.uniform(0.1, 3), 2)}  # fmt: skip
        traces.append({**row, "geometry": LineString(pts)})
        planes.append({**row, "geometry": Polygon(top + bottom)})  # Z is the depth in km
    n = 300
    quakes = gpd.GeoDataFrame(
        {"magnitude": np.round(rng.exponential(0.6, n) + 2.5, 1), "depth": rng.uniform(1, 20, n).round(1),
         "year": rng.integers(1980, 2024, n)},
        geometry=[Point(lon0 + rng.normal(0, 0.15), lat0 + rng.normal(0, 0.12)) for _ in range(n)],
        crs=4326,
    )  # fmt: skip
    return gpd.GeoDataFrame(traces, crs=4326), gpd.GeoDataFrame(planes, crs=4326), quakes


traces, planes, quakes = synthetic_data()
slip = fm.CategoricalAttribute(
    "slip_type", "Slip type", {"normal": "#54a24b", "reverse": "#e45756", "strike-slip": "#4c78a8"}
)
rate = fm.ContinuousAttribute("slip_rate_mm_yr", "Slip rate", unit=" mm/yr")
depth = fm.ContinuousAttribute("depth", "Depth", ["#fde725", "#21918c", "#440154"], unit=" km")
popup = ["name", "slip_type", "slip_rate_mm_yr", "dip"]

layers = [
    fm.LineLayer(traces, "Fault traces", attributes=[slip, rate], color_by="slip_type", width=3, popup=popup),
    fm.SurfaceLayer(planes, "Fault planes", attributes=[slip, rate], color_by="slip_type", popup=popup,
                 depth_shading=True, info="Synthetic planes. Z is the depth in km."),
    fm.PointLayer(quakes, "Earthquakes", attributes=[depth], color_by="depth", size_by="magnitude",
                  size_scale="magnitude", depth_col="depth", popup=["magnitude", "depth", "year"],
                  drop_lines=True, info="Synthetic events. No real data is used."),
]  # fmt: skip
topics = [
    fm.Topic(
        "Faults",
        info="Fault traces and planes.",
        layers=["Fault traces", "Fault planes"],
        buildings=False,
    ),
    fm.Topic(
        "Earthquakes",
        info="Hypocentres as spheres at depth.",
        layers=["Earthquakes", "Fault traces"],
        buildings=False,
    ),
]
fm.map_buildings(None, layers=layers, topics=topics, title="Synthetic faults", basemap="esri_topo",
                 out_html="faults.html")  # fmt: skip
