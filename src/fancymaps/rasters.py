"""Lightweight raster overlays: GeoTIFF -> small georeferenced PNG."""

from __future__ import annotations

import base64
import io
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np

_R = 6378137.0


def _merc(lon, lat):
    x = np.radians(lon) * _R
    y = np.log(np.tan(np.pi / 4 + np.radians(lat) / 2)) * _R
    return x, y


def _unmerc(x, y):
    return np.degrees(x / _R), np.degrees(2 * np.arctan(np.exp(y / _R)) - np.pi / 2)


@dataclass
class RasterLayer:
    """A raster drawn under the buildings, toggled from the layer panel.

    Args:
        source: GeoTIFF path, or a 2D / 3D (bands, rows, cols) array.
        name: Layer name in the panel.
        cmap: Matplotlib colormap name, or a list of hex colours, for single-band data (ignored for RGB).
        opacity: Initial opacity 0-1.
        max_pixels: Downsample so rows*cols <= this (keeps the HTML small).
        vmin: Value for the colormap low end (default: 2nd percentile).
        vmax: Value for the colormap high end (default: 98th percentile).
        classes: ``{pixel_value: "#rrggbb"}`` for categorical rasters (overrides cmap).
        class_labels: Optional ``{pixel_value: "name"}`` shown in the legend instead of the value.
        rgb: Bands (1-based) used as red, green, blue; default: first 3 if >= 3 bands.
        hillshade: Render a single band as a hillshade (for DSM/DTM).
        bounds: ``(west, south, east, north)`` in EPSG:4326; required for arrays.
        nodata: Extra nodata value (file nodata is always honored).
        visible: Initially checked.
        unit: Unit suffix for the colorbar.
        info: Explanation or citation shown behind the "i" button of the layer.
    """

    source: Any
    name: str
    cmap: str | Sequence[str] = "viridis"
    opacity: float = 0.7
    max_pixels: int = 600_000
    vmin: float | None = None
    vmax: float | None = None
    classes: dict[int, str] | None = None
    class_labels: dict[int, str] | None = None
    rgb: tuple[int, int, int] | None = None
    hillshade: bool = False
    bounds: tuple[float, float, float, float] | None = None
    nodata: float | None = None
    visible: bool = False
    unit: str = ""
    info: str = ""

    def to_js(self) -> dict:
        """Render to a JSON-able dict with a PNG data URI."""
        bands, bounds = self._read()
        img, legend = self._colorize(bands)
        from PIL import Image

        buf = io.BytesIO()
        Image.fromarray(img, "RGBA").save(buf, format="PNG", optimize=True)
        uri = "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode()
        w, s, e, n = bounds
        return {
            "name": self.name, "info": self.info, "url": uri, "opacity": self.opacity, "visible": self.visible,
            "coordinates": [[w, n], [e, n], [e, s], [w, s]], "legend": legend, "hist": self._hist(bands, legend),
        }  # fmt: skip

    def _hist(self, bands, legend) -> dict | None:
        """Counts of the values of a single band raster for the plots panel: classes or 20 value bins."""
        if legend is None or self.hillshade:
            return None
        v = bands[0][np.isfinite(bands[0])]
        if not v.size:
            return None
        if legend["type"] == "classes":
            return {"type": "classes", "items": [{"label": str(i["value"]), "color": i["color"], "n": int((v == k).sum())}
                                                 for k, i in zip(self.classes, legend["items"])]}
        lo, hi = float(np.min(v)), float(np.max(v))
        if hi - lo < 1e-9 * max(1.0, abs(lo), abs(hi)):  # a constant raster, or one that differs by rounding only
            hi = lo + 1.0
        n, edges = np.histogram(v.astype("float64"), bins=20, range=(lo, hi))
        return {"type": "bins", "edges": [float(x) for x in edges], "counts": [int(x) for x in n], "stops": legend["stops"],
                "lo": legend["min"], "hi": legend["max"], "unit": self.unit}  # fmt: skip

    # -- reading ---------------------------------------------------------
    def _read(self):
        if isinstance(self.source, (str, Path)):
            return self._read_file(Path(self.source))
        arr = np.asarray(self.source, dtype="float64")
        if arr.ndim == 2:
            arr = arr[None]
        if self.bounds is None:
            raise ValueError("bounds=(west, south, east, north) is required for array input")
        return self._mask(list(arr)), self.bounds

    def _read_file(self, path: Path):
        import rasterio
        from rasterio.transform import from_bounds
        from rasterio.warp import (
            Resampling,
            calculate_default_transform,
            reproject,
            transform_bounds,
        )

        with rasterio.open(path) as src:
            if src.crs is None:
                raise ValueError(f"{path} has no CRS")
            west, south, east, north = transform_bounds(src.crs, "EPSG:4326", *src.bounds)
            south, north = max(south, -85.0), min(north, 85.0)
            x0, y0 = _merc(west, south)
            x1, y1 = _merc(east, north)
            ratio = (x1 - x0) / (y1 - y0)
            rows = max(2, int(np.sqrt(self.max_pixels / ratio)))
            cols = max(2, int(rows * ratio))
            if self.classes:
                res = Resampling.nearest
            else:
                res = Resampling.bilinear
            dst_t = from_bounds(x0, y0, x1, y1, cols, rows)
            nd = src.nodata
            out = []
            for b in range(1, src.count + 1):
                dst = np.full((rows, cols), np.nan, dtype="float64")
                reproject(
                    rasterio.band(src, b), dst, src_transform=src.transform, src_crs=src.crs,
                    src_nodata=nd, dst_transform=dst_t, dst_crs="EPSG:3857",
                    dst_nodata=np.nan, resampling=res,
                )  # fmt: skip
                out.append(dst)
            del calculate_default_transform
        w, s = _unmerc(x0, y0)
        e, n = _unmerc(x1, y1)
        return self._mask(out), (float(w), float(s), float(e), float(n))

    def _mask(self, bands):
        if self.nodata is not None:
            bands = [np.where(b == self.nodata, np.nan, b) for b in bands]
        return bands

    # -- coloring --------------------------------------------------------
    def _colorize(self, bands):
        import matplotlib

        rgb = self.rgb or ((1, 2, 3) if len(bands) >= 3 and not self.classes else None)
        if rgb and not self.classes:
            ch = [bands[i - 1] for i in rgb]
            valid = np.isfinite(ch[0]) & np.isfinite(ch[1]) & np.isfinite(ch[2])
            lo = self.vmin if self.vmin is not None else _pct(np.stack(ch), 2)
            hi = self.vmax if self.vmax is not None else _pct(np.stack(ch), 98)
            if np.nanmax(ch[0]) <= 255 and np.nanmin(ch[0]) >= 0 and self.vmin is None:
                lo, hi = 0.0, 255.0 if np.nanmax(ch[0]) > 1.5 else 1.0
            img = np.zeros(ch[0].shape + (4,), dtype="uint8")
            for i, c in enumerate(ch):
                img[..., i] = np.clip(np.nan_to_num((c - lo) / max(hi - lo, 1e-9)) * 255, 0, 255)
            img[..., 3] = np.where(valid, 255, 0)
            return img, None

        band = bands[0]
        valid = np.isfinite(band)
        if self.classes:
            img = np.zeros(band.shape + (4,), dtype="uint8")
            legend = {"type": "classes", "items": []}
            for val, color in self.classes.items():
                m = valid & (band == val)
                r, g, b = _hex(color)
                img[m] = (r, g, b, 255)
                legend["items"].append({"value": (self.class_labels or {}).get(val, val), "color": color})
            return img, legend
        if self.hillshade:
            gy, gx = np.gradient(np.nan_to_num(band, nan=float(np.nanmean(band))))
            slope = np.pi / 2 - np.arctan(np.hypot(gx, gy))
            aspect = np.arctan2(-gx, gy)
            az, alt = np.radians(315), np.radians(45)
            hs = np.sin(alt) * np.sin(slope) + np.cos(alt) * np.cos(slope) * np.cos(az - aspect)
            g = np.clip(hs, 0, 1) * 255
            img = np.stack([g, g, g, np.where(valid, 255, 0)], -1).astype("uint8")
            return img, None
        lo = self.vmin if self.vmin is not None else _pct(band, 2)
        hi = self.vmax if self.vmax is not None else _pct(band, 98)
        norm = np.clip((band - lo) / max(hi - lo, 1e-9), 0, 1)
        if isinstance(self.cmap, str):
            cm = matplotlib.colormaps[self.cmap]
        else:
            cm = __import__("matplotlib.colors").colors.LinearSegmentedColormap.from_list("raster", list(self.cmap))
        img = (cm(np.nan_to_num(norm)) * 255).astype("uint8")
        img[..., 3] = np.where(valid, 255, 0)
        stops = [matplotlib.colors.to_hex(cm(t)) for t in np.linspace(0, 1, 5)]
        return img, {"type": "gradient", "stops": stops, "min": float(lo), "max": float(hi),
                     "unit": self.unit}  # fmt: skip


def _pct(a, q):
    a = np.asarray(a)
    a = a[np.isfinite(a)]
    return float(np.percentile(a, q)) if a.size else 0.0


def _hex(c: str):
    c = c.lstrip("#")
    return int(c[0:2], 16), int(c[2:4], 16), int(c[4:6], 16)
