#!/usr/bin/env python3
"""
ETL SIG UMKM Pekanbaru
======================
Mengubah data mentah GIS.xlsx + batas kelurahan (BIG) menjadi aset web:

  public/data/umkm.geojson
  public/data/pekanbaru-kelurahan.geojson
  public/data/meta.json
  docs/validation-report.md

Hanya memakai Python standard library (zipfile + ElementTree), tanpa pip.

Jalankan dari root proyek:
    python tools/etl.py
"""

from __future__ import annotations

import argparse
import json
import math
import re
import unicodedata
import zipfile
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from xml.etree import ElementTree as ET

NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_XLSX = ROOT / "data" / "raw" / "GIS.xlsx"
# Batas resmi BIG (15 kecamatan / 83 kelurahan); dibuat oleh tools/fetch-batas-big.py
DEFAULT_BOUNDARY = ROOT / "data" / "raw" / "polygon_pekanbaru_big.json"
DEFAULT_REFERENCE = ROOT / "data" / "raw" / "dataSurvey-reference.json"
DEFAULT_ROADS = ROOT / "data" / "raw" / "jalan-utama-overpass.json"
OUT_DIR = ROOT / "public" / "data"
DOCS_DIR = ROOT / "docs"

BUFFER_RADIUS_M = 250  # radius buffer aksesibilitas jalan utama

# ---------------------------------------------------------------------------
# Kategori
# ---------------------------------------------------------------------------

KATEGORI = {
    "kuliner": {"label": "Kuliner", "icon": "utensils"},
    "retail": {"label": "Toko & Retail", "icon": "shopping-bag"},
    "jasa": {"label": "Jasa", "icon": "wrench"},
    "sembako": {"label": "Sembako", "icon": "wheat"},
    "galon": {"label": "Isi Ulang Galon", "icon": "droplets"},
}

# Pemetaan label mentah -> id kategori
JENIS_MAP = {
    "kuliner": "kuliner",
    "warung kuliner": "kuliner",
    "toko": "retail",
    "toko buah baif": "retail",
    "jasa": "jasa",
    "sembako": "sembako",
    "isi ulang galon": "galon",
}

# Koreksi kategori yang jelas keliru di data mentah (didokumentasikan di laporan)
KOREKSI_NAMA = {
    "malay mini market": ("retail", "Nama usaha minimarket, bukan kuliner"),
    "toko buku media sukses": ("retail", "Toko buku termasuk retail"),
    "toko buku parker": ("retail", "Toko buku termasuk retail"),
    "suzanna elektronik": ("retail", "Toko elektronik termasuk retail"),
}

OMZET_TIER = [
    (2_000_000, "t1", "Di bawah Rp2 jt"),
    (5_000_000, "t2", "Rp2–5 jt"),
    (15_000_000, "t3", "Rp5–15 jt"),
    (math.inf, "t4", "Di atas Rp15 jt"),
]


# ---------------------------------------------------------------------------
# Baca XLSX
# ---------------------------------------------------------------------------


def read_xlsx(path: Path):
    with zipfile.ZipFile(path) as z:
        shared = []
        if "xl/sharedStrings.xml" in z.namelist():
            root = ET.fromstring(z.read("xl/sharedStrings.xml"))
            for si in root.findall(f"{NS}si"):
                shared.append("".join(t.text or "" for t in si.iter(f"{NS}t")))

        sheet = ET.fromstring(z.read("xl/worksheets/sheet1.xml"))
        table = []
        for row in sheet.iter(f"{NS}row"):
            cells = {}
            for cell in row.findall(f"{NS}c"):
                col = re.match(r"[A-Z]+", cell.get("r", "")).group()
                kind = cell.get("t")
                value = cell.find(f"{NS}v")
                inline = cell.find(f"{NS}is")
                if kind == "s" and value is not None:
                    cells[col] = shared[int(value.text)]
                elif kind == "inlineStr" and inline is not None:
                    cells[col] = "".join(t.text or "" for t in inline.iter(f"{NS}t"))
                elif value is not None:
                    cells[col] = value.text
                else:
                    cells[col] = ""
            table.append(cells)

    header = table[0]
    return [dict(zip(header.values(), [r.get(k, "") for k in header.keys()])) for r in table[1:]]


# ---------------------------------------------------------------------------
# Utilitas
# ---------------------------------------------------------------------------


def num(value, default=None):
    if value is None:
        return default
    text = str(value).strip()
    if not text:
        return default
    try:
        return float(text)
    except ValueError:
        return default


def slugify(text: str) -> str:
    text = unicodedata.normalize("NFKD", text)
    text = text.encode("ascii", "ignore").decode("ascii")
    text = text.lower().replace("'", "").replace("&", " dan ")
    text = re.sub(r"[^a-z0-9]+", "-", text).strip("-")
    return text or "umkm"


def parse_coordinate(raw: str, is_lon: bool, nama: str) -> float:
    """Data ArcGIS kehilangan titik desimal. Rekonstruksi + validasi ketat."""
    value = float(str(raw))
    digits = len(str(int(abs(value))))
    # Latitude: 0.xxxxx (digit = jumlah angka di belakang desimal)
    # Longitude: 101.xxxxx (3 digit di depan desimal)
    result = value / (10 ** (digits - 3 if is_lon else digits))
    return result


def haversine(lat1, lon1, lat2, lon2):
    radius = 6_371_000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = p2 - p1
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * radius * math.asin(math.sqrt(a))


def tier_for(omzet: float):
    for limit, tier_id, label in OMZET_TIER:
        if omzet < limit:
            return tier_id, label
    return "t4", "Di atas Rp15 jt"


# ---------------------------------------------------------------------------
# Geometri
# ---------------------------------------------------------------------------


def ring_contains(x, y, ring) -> bool:
    inside = False
    n = len(ring)
    for i in range(n):
        x1, y1 = ring[i][0], ring[i][1]
        x2, y2 = ring[(i + 1) % n][0], ring[(i + 1) % n][1]
        if (y1 > y) != (y2 > y):
            xin = (x2 - x1) * (y - y1) / (y2 - y1) + x1
            if x < xin:
                inside = not inside
    return inside


def geometry_contains_point(geometry, x, y) -> bool:
    polygons = [geometry["coordinates"]] if geometry["type"] == "Polygon" else geometry["coordinates"]
    for polygon in polygons:
        if ring_contains(x, y, polygon[0]) and not any(ring_contains(x, y, hole) for hole in polygon[1:]):
            return True
    return False


def polygon_rings(geometry):
    if geometry["type"] == "Polygon":
        return [geometry["coordinates"][0]]
    return [poly[0] for poly in geometry["coordinates"]]


def point_segment_distance(px, py, ax, ay, bx, by):
    dx, dy = bx - ax, by - ay
    if dx == 0 and dy == 0:
        return math.hypot(px - ax, py - ay)
    t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
    return math.hypot(px - (ax + t * dx), py - (ay + t * dy))


def nearest_kelurahan(lon, lat, features):
    best = None
    for feat in features:
        for ring in polygon_rings(feat["geometry"]):
            for i in range(len(ring) - 1):
                d = point_segment_distance(lon, lat, ring[i][0], ring[i][1], ring[i + 1][0], ring[i + 1][1])
                if best is None or d < best[0]:
                    best = (d, feat)
    # derajat -> meter (perkiraan)
    return best[1] if best else None, (best[0] * 111_320 if best else None)


def douglas_peucker(points, tolerance):
    if len(points) < 4:
        return points
    first, last = points[0], points[-1]
    dmax, index = 0.0, 0
    for i in range(1, len(points) - 1):
        d = point_segment_distance(points[i][0], points[i][1], first[0], first[1], last[0], last[1])
        if d > dmax:
            dmax, index = d, i
    if dmax > tolerance:
        left = douglas_peucker(points[: index + 1], tolerance)
        right = douglas_peucker(points[index:], tolerance)
        return left[:-1] + right
    return [first, last]


def simplify_ring(ring, tolerance):
    # ring tertutup: buka, sederhanakan, tutup kembali
    open_ring = ring[:-1] if ring[0] == ring[-1] else ring[:]
    if len(open_ring) < 4:
        return ring
    simplified = douglas_peucker(open_ring, tolerance)
    simplified.append(simplified[0])
    return [[round(p[0], 6), round(p[1], 6)] for p in simplified]


def simplify_geometry(geometry, tolerance):
    """Sederhanakan geometri tanpa merusak struktur Polygon/MultiPolygon."""
    def simplify_polygon(rings):
        out = []
        for ring in rings:
            simple = simplify_ring(ring, tolerance)
            if len(simple) >= 4:
                out.append(simple)
        return out

    if geometry["type"] == "Polygon":
        rings = simplify_polygon(geometry["coordinates"])
        return {"type": "Polygon", "coordinates": rings} if rings else None

    polygons = []
    for polygon in geometry["coordinates"]:
        rings = simplify_polygon(polygon)
        if rings:
            polygons.append(rings)
    return {"type": "MultiPolygon", "coordinates": polygons} if polygons else None


def bbox_of(coords):
    xs, ys = [], []
    for ring in coords:
        for x, y in ring:
            xs.append(x)
            ys.append(y)
    return [min(xs), min(ys), max(xs), max(ys)]


# ---------------------------------------------------------------------------
# Jaringan jalan & analisis potensi
# ---------------------------------------------------------------------------


def read_roads(path: Path, tolerance: float = 0.00015):
    """Ubah hasil Overpass (out geom) menjadi FeatureCollection garis."""
    payload = json.loads(path.read_text(encoding="utf-8"))
    features = []
    lines = []

    for element in payload.get("elements", []):
        geometry = element.get("geometry") or []
        points = [[p["lon"], p["lat"]] for p in geometry if p.get("lon") is not None]
        if len(points) < 2:
            continue
        simplified = douglas_peucker(points, tolerance) if len(points) > 3 else points
        if len(simplified) < 2:
            continue
        coords = [[round(x, 6), round(y, 6)] for x, y in simplified]
        tags = element.get("tags", {})
        features.append(
            {
                "type": "Feature",
                "properties": {
                    "osmId": element.get("id"),
                    "nama": tags.get("name") or "Jalan tanpa nama",
                    "kelas": tags.get("highway"),
                    "ref": tags.get("ref") or "",
                },
                "geometry": {"type": "LineString", "coordinates": coords},
            }
        )
        lines.append(coords)

    collection = {
        "type": "FeatureCollection",
        "name": "jalan_utama_pekanbaru",
        "metadata": {
            "sumber": "OpenStreetMap via Overpass API — way highway=trunk|primary|secondary",
            "lisensi": "© OpenStreetMap contributors, ODbL 1.0",
            "diambilPada": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
            "jumlahWay": len(features),
        },
        "features": features,
    }
    return collection, lines


def buffer_network(lines, radius_m: float):
    """Buffer jalan sebagai pendekatan persegi memanjang per segmen (tanpa union)."""
    lat0 = sum(lat for line in lines for _, lat in line) / max(
        1, sum(len(line) for line in lines)
    )
    kx = 111_320.0 * math.cos(math.radians(lat0))
    ky = 111_320.0

    features = []
    for coords in lines:
        for i in range(len(coords) - 1):
            lon1, lat1 = coords[i]
            lon2, lat2 = coords[i + 1]
            x1, y1 = lon1 * kx, lat1 * ky
            x2, y2 = lon2 * kx, lat2 * ky
            dx, dy = x2 - x1, y2 - y1
            length = math.hypot(dx, dy)
            if length < 1:
                continue
            ux, uy = dx / length, dy / length
            nx, ny = -uy, ux
            # ujung segmen diperpanjang sepanjang radius agar sambungan antar segmen tertutup
            ring = [
                [x1 + nx * radius_m - ux * radius_m, y1 + ny * radius_m - uy * radius_m],
                [x2 + nx * radius_m + ux * radius_m, y2 + ny * radius_m + uy * radius_m],
                [x2 - nx * radius_m + ux * radius_m, y2 - ny * radius_m + uy * radius_m],
                [x1 - nx * radius_m - ux * radius_m, y1 - ny * radius_m - uy * radius_m],
                [x1 + nx * radius_m - ux * radius_m, y1 + ny * radius_m - uy * radius_m],
            ]
            polygon = [[round(x / kx, 6), round(y / ky, 6)] for x, y in ring]
            features.append(
                {
                    "type": "Feature",
                    "properties": {"radiusM": int(radius_m)},
                    "geometry": {"type": "Polygon", "coordinates": [polygon]},
                }
            )

    return {
        "type": "FeatureCollection",
        "name": "buffer_aksesibilitas_jalan_utama",
        "metadata": {
            "radiusM": int(radius_m),
            "metode": "Pendekatan per segmen garis (persegi memanjang), belum di-union.",
            "sumber": "© OpenStreetMap contributors, ODbL 1.0",
        },
        "features": features,
    }


def distance_to_lines(lon, lat, lines):
    """Jarak meter dari titik ke segmen jalan terdekat (proyeksi lokal)."""
    kx = 111_320.0 * math.cos(math.radians(lat))
    ky = 111_320.0
    px, py = lon * kx, lat * ky
    best = None
    for coords in lines:
        for i in range(len(coords) - 1):
            lon1, lat1 = coords[i]
            lon2, lat2 = coords[i + 1]
            d = point_segment_distance(
                px, py, lon1 * kx, lat1 * ky, lon2 * kx, lat2 * ky
            )
            if best is None or d < best:
                best = d
    return best


def exterior_ring(geometry):
    if geometry["type"] == "Polygon":
        return geometry["coordinates"][0]
    return geometry["coordinates"][0][0]


def analisis_potensi(kelurahan_features, records, road_lines):
    """Skor potensi UMKM per kelurahan: 0,40 jumlah + 0,35 omzet + 0,25 rasio digital."""
    grouped = defaultdict(list)
    for rec in records:
        if rec["kelurahan"]:
            grouped[rec["kelurahan"]].append(rec)

    stats = {}
    for name, rows in grouped.items():
        omzet = [r["omzet"] for r in rows]
        stats[name] = {
            "jumlah": len(rows),
            "rata": sum(omzet) / len(omzet),
            "digital": sum(1 for r in rows if r["marketplace"]) / len(rows),
        }

    def normalizer(key):
        values = [s[key] for s in stats.values()]
        lo, hi = (min(values), max(values)) if values else (0.0, 0.0)
        span = hi - lo
        return lambda value: 0.0 if span == 0 else (value - lo) / span

    norm_jumlah = normalizer("jumlah")
    norm_rata = normalizer("rata")
    norm_digital = normalizer("digital")

    for s in stats.values():
        skor = 100 * (
            0.40 * norm_jumlah(s["jumlah"])
            + 0.35 * norm_rata(s["rata"])
            + 0.25 * norm_digital(s["digital"])
        )
        s["skor"] = round(skor, 1)
        s["kelas"] = "Tinggi" if skor >= 66.7 else "Sedang" if skor >= 33.4 else "Rendah"

    features = []
    for feat in kelurahan_features:
        name = feat["properties"]["kelurahan"]
        s = stats.get(name)
        ring = exterior_ring(feat["geometry"])
        cx = sum(p[0] for p in ring) / len(ring)
        cy = sum(p[1] for p in ring) / len(ring)
        jarak = distance_to_lines(cx, cy, road_lines)
        features.append(
            {
                "type": "Feature",
                "properties": {
                    "kelurahan": name,
                    "kecamatan": feat["properties"]["kecamatan"],
                    "jumlah_umkm": s["jumlah"] if s else 0,
                    "rata_omzet": round(s["rata"]) if s else None,
                    "rasio_digital": round(s["digital"], 3) if s else None,
                    "skor_potensi": s["skor"] if s else None,
                    "kelas_potensi": s["kelas"] if s else "Tidak Ada Data",
                    "jarak_jalan_utama_m": round(jarak) if jarak is not None else None,
                },
                "geometry": feat["geometry"],
            }
        )

    return {
        "type": "FeatureCollection",
        "name": "analisis_potensi_umkm",
        "metadata": {
            "dibuatPada": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
            "sumber": "Turunan dari umkm.geojson, pekanbaru-kelurahan.geojson, jalan-utama.geojson",
            "metode": "Min-max per komponen, skor 0-100",
            "bobot": {"jumlah_umkm": 0.40, "rata_omzet": 0.35, "rasio_digital": 0.25},
            "kelas": {"Tinggi": ">= 66.7", "Sedang": ">= 33.4", "Rendah": "< 33.4"},
            "catatan": "rasio_digital = porsi usaha terhubung marketplace; kelurahan tanpa UMKM diberi kelas 'Tidak Ada Data'.",
        },
        "features": features,
    }


def panjang_km(lines) -> float:
    total = 0.0
    for coords in lines:
        for i in range(len(coords) - 1):
            total += haversine(coords[i][1], coords[i][0], coords[i + 1][1], coords[i + 1][0])
    return total / 1000


# ---------------------------------------------------------------------------
# Proses utama
# ---------------------------------------------------------------------------


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--xlsx", type=Path, default=DEFAULT_XLSX)
    parser.add_argument("--boundary", type=Path, default=DEFAULT_BOUNDARY)
    parser.add_argument("--reference", type=Path, default=DEFAULT_REFERENCE)
    parser.add_argument("--roads", type=Path, default=DEFAULT_ROADS)
    parser.add_argument("--tolerance", type=float, default=0.00018)
    args = parser.parse_args()

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    DOCS_DIR.mkdir(parents=True, exist_ok=True)

    if not args.roads.exists():
        raise SystemExit(
            f"File jalan tidak ditemukan: {args.roads}\n"
            "Jalankan dulu: python tools/fetch-jalan-utama.py"
        )

    rows = read_xlsx(args.xlsx)
    rows = [r for r in rows if str(r.get("ID", "")).strip().startswith("P")]

    reference = {}
    if args.reference.exists():
        ref = json.loads(args.reference.read_text(encoding="utf-8"))
        for feat in ref.get("features", []):
            name = feat["properties"].get("Name", "").strip()
            coords = feat["geometry"]["coordinates"]
            reference[name] = (coords[0], coords[1])

    boundary = json.loads(args.boundary.read_text(encoding="utf-8"))
    pekanbaru = [
        f for f in boundary["features"]
        if str(f["properties"].get("KABUPATEN", "")).strip().lower() == "pekan baru"
    ]

    records = []
    validation = {
        "rows": len(rows),
        "missing_pekerja": [],
        "coordinate_checks": [],
        "category_corrections": [],
        "outside_boundary": [],
        "duplicate_coordinates": [],
        "unknown_jenis": [],
    }

    for row in rows:
        rid = str(row["ID"]).strip()
        nama = str(row["Title"]).strip()
        lat = parse_coordinate(row["Latitude"], False, nama)
        lon = parse_coordinate(row["Longitude"], True, nama)

        if not (0.3 < lat < 0.7 and 101.2 < lon < 101.6):
            raise ValueError(f"Koordinat {rid} {nama} di luar bbox Pekanbaru: {lat}, {lon}")

        if nama in reference:
            rlon, rlat = reference[nama]
            diff = haversine(lat, lon, rlat, rlon)
            validation["coordinate_checks"].append((rid, nama, diff))
            if diff > 1.0:
                raise ValueError(f"Koordinat {rid} beda {diff:.1f} m dari referensi")

        jenis_asli = str(row.get("Jenis", "")).strip()
        kategori = JENIS_MAP.get(jenis_asli.lower())
        if kategori is None:
            validation["unknown_jenis"].append((rid, jenis_asli))
            kategori = "retail"
        if nama.lower() in KOREKSI_NAMA:
            new_cat, reason = KOREKSI_NAMA[nama.lower()]
            if new_cat != kategori:
                validation["category_corrections"].append((rid, nama, kategori, new_cat, reason))
            kategori = new_cat

        pekerja = num(row.get("Jumlah pekerja"))
        if pekerja is None:
            validation["missing_pekerja"].append((rid, nama))

        omzet = num(row.get("Omzet"), 0.0)
        tier_id, tier_label = tier_for(omzet)

        kelurahan = kecamatan = None
        dalam_batas = False
        jarak_batas = None
        for feat in pekanbaru:
            if geometry_contains_point(feat["geometry"], lon, lat):
                kelurahan = str(feat["properties"].get("DESA", "")).strip()
                kecamatan = str(feat["properties"].get("KECAMATAN", "")).strip()
                dalam_batas = True
                break

        if not dalam_batas:
            feat, jarak_batas = nearest_kelurahan(lon, lat, pekanbaru)
            if feat:
                jarak_batas = round(jarak_batas or 0, 0)
                validation["outside_boundary"].append(
                    (rid, nama, float(row["Latitude"]), float(row["Longitude"]), jarak_batas,
                     str(feat["properties"].get("DESA", "")).strip())
                )

        digitalisasi = int(num(row.get("Digitalisasi"), 0) or 0)
        record = {
            "id": rid,
            "slug": slugify(nama),
            "nama": nama,
            "kategori": kategori,
            "jenisAsli": jenis_asli,
            "lat": round(lat, 6),
            "lon": round(lon, 6),
            "kelurahan": kelurahan,
            "kecamatan": kecamatan,
            "dalamBatas": dalam_batas,
            "jarakBatasM": jarak_batas if not dalam_batas else 0,
            "omzet": int(round(omzet)),
            "omzetTier": tier_id,
            "omzetLabel": tier_label,
            "pekerja": int(pekerja) if pekerja is not None else None,
            "lamaUsaha": num(row.get("Lama usaha")),
            "marketplace": bool(int(num(row.get("Marketplace"), 0) or 0)),
            "digitalisasi": bool(digitalisasi),
            "elevasi": round(num(row.get("Elevation"), 0) / 1e6, 1),
            "dicatatPada": str(row.get("Date Created", "")).strip()[:10],
        }
        records.append(record)

    # Duplikat koordinat (untuk penanganan cluster/spiderfy di UI)
    buckets = defaultdict(list)
    for rec in records:
        buckets[(round(rec["lat"], 6), round(rec["lon"], 6))].append(rec["id"])
    for key, ids in buckets.items():
        exact = len(ids) > 1
        if exact:
            validation["duplicate_coordinates"].append((key, ids))
    for rec in records:
        key = (round(rec["lat"], 6), round(rec["lon"], 6))
        rec["titikBersama"] = len(buckets[key])

    # Fitur GeoJSON UMKM
    features = []
    for rec in records:
        props = {k: v for k, v in rec.items() if k not in ("lat", "lon")}
        props["lat"] = rec["lat"]
        props["lon"] = rec["lon"]
        features.append({
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": [rec["lon"], rec["lat"]]},
            "properties": props,
        })

    umkm = {
        "type": "FeatureCollection",
        "name": "umkm_pekanbaru",
        "features": features,
    }
    (OUT_DIR / "umkm.geojson").write_text(
        json.dumps(umkm, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )

    # Sebaran per kelurahan / kecamatan
    per_kelurahan = Counter(r["kelurahan"] for r in records if r["kelurahan"])
    per_kecamatan = Counter(r["kecamatan"] for r in records if r["kecamatan"])

    kelurahan_features = []
    for feat in pekanbaru:
        props = feat["properties"]
        kel = str(props.get("DESA", "")).strip()
        kec = str(props.get("KECAMATAN", "")).strip()
        geometry = simplify_geometry(feat["geometry"], args.tolerance)
        if not geometry:
            continue
        kelurahan_features.append({
            "type": "Feature",
            "properties": {
                "kelurahan": kel,
                "kecamatan": kec,
                "jumlah": per_kelurahan.get(kel, 0),
            },
            "geometry": geometry,
        })

    kelurahan_fc = {
        "type": "FeatureCollection",
        "name": "kelurahan_pekanbaru",
        "features": kelurahan_features,
    }
    (OUT_DIR / "pekanbaru-kelurahan.geojson").write_text(
        json.dumps(kelurahan_fc, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )

    # Layer jaringan jalan utama + buffer aksesibilitas
    jalan_fc, jalan_lines = read_roads(args.roads)
    (OUT_DIR / "jalan-utama.geojson").write_text(
        json.dumps(jalan_fc, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )
    buffer_fc = buffer_network(jalan_lines, BUFFER_RADIUS_M)
    (OUT_DIR / "buffer-aksesibilitas.geojson").write_text(
        json.dumps(buffer_fc, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )

    # Hasil analisis spasial per kelurahan
    analisis_fc = analisis_potensi(kelurahan_features, records, jalan_lines)
    (OUT_DIR / "analisis-potensi-umkm.geojson").write_text(
        json.dumps(analisis_fc, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )

    # Meta
    omzet_values = sorted(r["omzet"] for r in records)
    median_omzet = omzet_values[len(omzet_values) // 2] if omzet_values else 0
    lats = [r["lat"] for r in records]
    lons = [r["lon"] for r in records]
    meta = {
        "judul": "SIG UMKM Pekanbaru",
        "sumber": "Survei lapangan UMKM (GIS.xlsx)",
        "dibuatPada": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
        "jumlah": len(records),
        "kategori": {
            key: {
                "label": val["label"],
                "icon": val["icon"],
                "jumlah": sum(1 for r in records if r["kategori"] == key),
            }
            for key, val in KATEGORI.items()
        },
        "kecamatan": dict(per_kecamatan.most_common()),
        "kelurahan": dict(per_kelurahan.most_common()),
        "marketplace": sum(1 for r in records if r["marketplace"]),
        "digitalisasi": sum(1 for r in records if r["digitalisasi"]),
        "medianOmzet": median_omzet,
        "totalOmzet": sum(r["omzet"] for r in records),
        "bbox": [min(lons), min(lats), max(lons), max(lats)],
        "titikGanda": sum(1 for r in records if r["titikBersama"] > 1),
        "titikLuarBatas": len(validation["outside_boundary"]),
        "catatan": [
            "Omzet ditampilkan sebagai tier; angka persis bersifat opsional di panel detail.",
            "Tidak tersedia jam buka, rating, telepon, atau foto usaha pada dataset.",
            (
                f"{len(validation['outside_boundary'])} titik berada di luar batas kelurahan Pekanbaru "
                "dan ditandai di antarmuka."
                if validation["outside_boundary"]
                else "Semua titik berada di dalam batas kelurahan Pekanbaru (BIG, 83 kelurahan)."
            ),
            "Batas wilayah: BIG - BATAS_WILAYAH edisi 2022 (15 kecamatan, 83 kelurahan).",
        ],
    }
    (OUT_DIR / "meta.json").write_text(
        json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8"
    )

    # Laporan validasi
    max_diff = max((c[2] for c in validation["coordinate_checks"]), default=0)
    path_sizes = {
        p.name: p.stat().st_size
        for p in [
            OUT_DIR / "umkm.geojson",
            OUT_DIR / "pekanbaru-kelurahan.geojson",
            OUT_DIR / "meta.json",
            OUT_DIR / "jalan-utama.geojson",
            OUT_DIR / "buffer-aksesibilitas.geojson",
            OUT_DIR / "analisis-potensi-umkm.geojson",
        ]
    }
    lines = [
        "# Laporan Validasi Data",
        "",
        f"Digenerate: {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M UTC')}",
        "",
        "## Ringkasan",
        "",
        f"- Baris UMKM: **{len(records)}**",
        f"- Bbox: `{meta['bbox']}`",
        f"- Titik dalam batas kelurahan: **{sum(1 for r in records if r['dalamBatas'])}/{len(records)}**",
        f"- Titik di luar batas: **{len(validation['outside_boundary'])}**",
        f"- Titik berbagi koordinat: **{meta['titikGanda']}**",
        (
            f"- Batas wilayah: **BIG - BATAS_WILAYAH 2022 "
            f"({len(pekanbaru)} kelurahan, {len({f['properties'].get('KECAMATAN') for f in pekanbaru})} kecamatan)**"
        ),
        f"- Selisih koordinat maksimum vs referensi survei: **{max_diff:.3f} m**",
        f"- Omzet median: **Rp{median_omzet:,.0f}**".replace(",", "."),
        "",
        "## Sebaran kategori",
        "",
    ]
    for key, val in meta["kategori"].items():
        lines.append(f"- {val['label']}: **{val['jumlah']}**")
    lines += ["", "## Sebaran kecamatan", ""]
    for key, val in meta["kecamatan"].items():
        lines.append(f"- {key}: **{val}**")
    lines += ["", "## Sebaran kelurahan", ""]
    for key, val in meta["kelurahan"].items():
        lines.append(f"- {key}: **{val}**")

    berdata = [f for f in analisis_fc["features"] if f["properties"]["skor_potensi"] is not None]
    lines += [
        "",
        "## Layer tambahan",
        "",
        f"- jalan-utama.geojson: **{len(jalan_fc['features'])} way**, panjang **{panjang_km(jalan_lines):.1f} km** (OpenStreetMap, ODbL).",
        f"- buffer-aksesibilitas.geojson: **{len(buffer_fc['features'])}** poligon persegi, radius **{BUFFER_RADIUS_M} m**, belum di-union.",
        f"- analisis-potensi-umkm.geojson: **{len(analisis_fc['features'])}** poligon kelurahan, **{len(berdata)}** berisi data UMKM.",
        "",
        "## Analisis potensi per kelurahan",
        "",
        "Skor = 0,40 × jumlah UMKM + 0,35 × rata-rata omzet + 0,25 × rasio marketplace (min–max, 0–100). "
        "Kelas: Tinggi ≥ 66,7 · Sedang ≥ 33,4 · Rendah < 33,4. Kelurahan tanpa UMKM ditandai “Tidak Ada Data”.",
        "",
        "| Kelurahan | UMKM | Rata omzet | Rasio digital | Skor | Kelas |",
        "| --- | --- | --- | --- | --- | --- |",
    ]
    for feat in sorted(
        analisis_fc["features"],
        key=lambda f: (f["properties"]["skor_potensi"] is None, -(f["properties"]["skor_potensi"] or 0)),
    ):
        p = feat["properties"]
        omzet = f"Rp{p['rata_omzet']:,.0f}".replace(",", ".") if p["rata_omzet"] is not None else "—"
        rasio = f"{p['rasio_digital']:.0%}" if p["rasio_digital"] is not None else "—"
        skor = (
            f"{p['skor_potensi']:.1f}".replace(".", ",")
            if p["skor_potensi"] is not None
            else "—"
        )
        lines.append(
            f"| {p['kelurahan']} | {p['jumlah_umkm']} | {omzet} | {rasio} | {skor} | {p['kelas_potensi']} |"
        )

    lines += ["", "## Catatan kualitas data", ""]
    lines.append("- Koordinat xlsx kehilangan titik desimal; direkonstruksi dan divalidasi terhadap bbox + layer survei.")
    if validation["missing_pekerja"]:
        names = ", ".join(f"{r[0]} {r[1]}" for r in validation["missing_pekerja"])
        lines.append(f"- Jumlah pekerja kosong: {names} (ditampilkan sebagai “Belum diisi”).")
    if validation["outside_boundary"]:
        for rid, nama, lat, lon, jarak, kel in validation["outside_boundary"]:
            lines.append(f"- {rid} {nama} di luar batas ({jarak:.0f} m dari Kel. {kel}); koordinat mentah {lat}, {lon}.")
    if validation["duplicate_coordinates"]:
        for key, ids in validation["duplicate_coordinates"]:
            lines.append(f"- Koordinat identik {key}: {', '.join(ids)}.")
    if validation["category_corrections"]:
        lines.append("")
        lines.append("### Koreksi kategori")
        lines.append("")
        for rid, nama, old, new, reason in validation["category_corrections"]:
            lines.append(f"- {rid} {nama}: `{old}` → `{new}` ({reason}).")
    if validation["unknown_jenis"]:
        lines.append("")
        lines.append("### Jenis tidak dikenal")
        lines.append("")
        for rid, jenis in validation["unknown_jenis"]:
            lines.append(f"- {rid}: `{jenis}` → fallback retail.")
    lines += [
        "",
        "## Ukuran aset",
        "",
        f"- umkm.geojson: **{path_sizes['umkm.geojson'] / 1024:.1f} KB**",
        f"- pekanbaru-kelurahan.geojson: **{path_sizes['pekanbaru-kelurahan.geojson'] / 1024:.1f} KB**",
        f"- meta.json: **{path_sizes['meta.json'] / 1024:.1f} KB**",
        f"- jalan-utama.geojson: **{path_sizes['jalan-utama.geojson'] / 1024:.1f} KB**",
        f"- buffer-aksesibilitas.geojson: **{path_sizes['buffer-aksesibilitas.geojson'] / 1024:.1f} KB**",
        f"- analisis-potensi-umkm.geojson: **{path_sizes['analisis-potensi-umkm.geojson'] / 1024:.1f} KB**",
        "",
    ]
    (DOCS_DIR / "validation-report.md").write_text("\n".join(lines), encoding="utf-8")

    print(f"OK  {len(records)} UMKM, {len(kelurahan_features)} kelurahan")
    print(f"    bbox {meta['bbox']}")
    print(f"    kategori {dict((k, v['jumlah']) for k, v in meta['kategori'].items())}")
    print(f"    ukuran {path_sizes}")
    print(f"    selisih koordinat maks {max_diff:.3f} m")
    print(f"    jalan {len(jalan_fc['features'])} way / {panjang_km(jalan_lines):.1f} km")
    print(f"    buffer {len(buffer_fc['features'])} poligon @ {BUFFER_RADIUS_M} m")
    print(f"    analisis {len(analisis_fc['features'])} kelurahan ({len(berdata)} berisi data)")


if __name__ == "__main__":
    main()
