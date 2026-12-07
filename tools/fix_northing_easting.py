#!/usr/bin/env python3
"""
Rapikan kolom Northing / Easting pada data/raw/GIS.xlsx
======================================================
Temuan: pada data mentah, kolom Northing (F) hanya duplikat Latitude (D) dan
kolom Easting (G) hanya duplikat Longitude (E), dengan skala berbeda-beda per
baris. Kolom itu bukan koordinat proyeksi sama sekali.

Skrip ini menimpa F dan G dengan koordinat UTM zona 47N (EPSG:32647) yang
dihitung dari koordinat titik (D/E) yang sudah direkonstruksi, lalu
memverifikasi hasilnya dengan transformasi balik.

Hanya memakai standard library. Jalankan dari root proyek:
    python tools/fix_northing_easting.py
"""

from __future__ import annotations

import math
import re
import zipfile
from pathlib import Path
from xml.etree import ElementTree as ET

ROOT = Path(__file__).resolve().parent.parent
XLSX = ROOT / "data" / "raw" / "GIS.xlsx"
NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
SHEET = "xl/worksheets/sheet1.xml"
ZONE = 47  # Pekanbaru: 99°–105° BT, belahan utara


# ---------------------------------------------------------------------------
# UTM (Transverse Mercator) — forward & inverse
# ---------------------------------------------------------------------------


def utm_forward(lat, lon, zone=ZONE):
    a = 6378137.0
    f = 1 / 298.257223563
    e2 = f * (2 - f)
    ep2 = e2 / (1 - e2)
    k0 = 0.9996
    lon0 = math.radians(zone * 6 - 183)
    lat_r = math.radians(lat)
    lon_r = math.radians(lon)

    n = a / math.sqrt(1 - e2 * math.sin(lat_r) ** 2)
    t = math.tan(lat_r) ** 2
    c = ep2 * math.cos(lat_r) ** 2
    aa = math.cos(lat_r) * (lon_r - lon0)

    m = a * (
        (1 - e2 / 4 - 3 * e2**2 / 64 - 5 * e2**3 / 256) * lat_r
        - (3 * e2 / 8 + 3 * e2**2 / 32 + 45 * e2**3 / 1024) * math.sin(2 * lat_r)
        + (15 * e2**2 / 256 + 45 * e2**3 / 1024) * math.sin(4 * lat_r)
        - (35 * e2**3 / 3072) * math.sin(6 * lat_r)
    )

    easting = k0 * n * (
        aa
        + (1 - t + c) * aa**3 / 6
        + (5 - 18 * t + t**2 + 72 * c - 58 * ep2) * aa**5 / 120
    ) + 500000.0

    northing = k0 * (
        m
        + n
        * math.tan(lat_r)
        * (
            aa**2 / 2
            + (5 - t + 9 * c + 4 * c**2) * aa**4 / 24
            + (61 - 58 * t + t**2 + 600 * c - 330 * ep2) * aa**6 / 720
        )
    )
    return easting, northing


def utm_inverse(easting, northing, zone=ZONE):
    a = 6378137.0
    f = 1 / 298.257223563
    e2 = f * (2 - f)
    ep2 = e2 / (1 - e2)
    k0 = 0.9996
    lon0 = math.radians(zone * 6 - 183)

    x = easting - 500000.0
    y = northing
    m = y / k0
    mu = m / (a * (1 - e2 / 4 - 3 * e2**2 / 64 - 5 * e2**3 / 256))
    e1 = (1 - math.sqrt(1 - e2)) / (1 + math.sqrt(1 - e2))

    phi1 = (
        mu
        + (3 * e1 / 2 - 27 * e1**3 / 32) * math.sin(2 * mu)
        + (21 * e1**2 / 16 - 55 * e1**4 / 32) * math.sin(4 * mu)
        + (151 * e1**3 / 96) * math.sin(6 * mu)
    )
    n1 = a / math.sqrt(1 - e2 * math.sin(phi1) ** 2)
    t1 = math.tan(phi1) ** 2
    c1 = ep2 * math.cos(phi1) ** 2
    r1 = a * (1 - e2) / (1 - e2 * math.sin(phi1) ** 2) ** 1.5
    d = x / (n1 * k0)

    lat = phi1 - (n1 * math.tan(phi1) / r1) * (
        d**2 / 2
        - (5 + 3 * t1 + 10 * c1 - 4 * c1**2 - 9 * ep2) * d**4 / 24
        + (61 + 90 * t1 + 298 * c1 + 45 * t1**2 - 252 * ep2 - 3 * c1**2) * d**6 / 720
    )
    lon = lon0 + (
        d
        - (1 + 2 * t1 + c1) * d**3 / 6
        + (5 - 2 * c1 + 28 * t1 - 3 * c1**2 + 8 * ep2 + 24 * t1**2) * d**5 / 120
    ) / math.cos(phi1)
    return math.degrees(lat), math.degrees(lon)


# ---------------------------------------------------------------------------
# Baca / tulis XLSX tanpa library tambahan
# ---------------------------------------------------------------------------


def read_shared_strings(archive: zipfile.ZipFile) -> list[str]:
    if "xl/sharedStrings.xml" not in archive.namelist():
        return []
    root = ET.fromstring(archive.read("xl/sharedStrings.xml"))
    return ["".join(t.text or "" for t in si.iter(f"{NS}t")) for si in root.findall(f"{NS}si")]


def read_sheet_rows(xml: str, shared: list[str] | None = None):
    """Kembalikan {nomor_baris: {kolom: nilai_teks}} dari sheet XML."""
    shared = shared or []
    root = ET.fromstring(xml)
    rows = {}
    for row in root.iter(f"{NS}row"):
        number = int(row.get("r"))
        cells = {}
        for cell in row.findall(f"{NS}c"):
            ref = cell.get("r", "")
            col = re.match(r"[A-Z]+", ref).group()
            value = cell.find(f"{NS}v")
            inline = cell.find(f"{NS}is")
            if value is not None:
                if cell.get("t") == "s":
                    cells[col] = shared[int(value.text)]
                else:
                    cells[col] = value.text or ""
            elif inline is not None:
                cells[col] = "".join(t.text or "" for t in inline.iter(f"{NS}t"))
            else:
                cells[col] = ""
        rows[number] = cells
    return rows


def parse_point(lat_raw: str, lon_raw: str):
    """Rekonstruksi koordinat yang kehilangan titik desimal (lihat tools/etl.py)."""
    lat_value = float(lat_raw)
    lon_value = float(lon_raw)
    lat = lat_value / (10 ** len(str(int(abs(lat_value)))))
    lon = lon_value / (10 ** (len(str(int(abs(lon_value)))) - 3))
    return lat, lon


def set_cell(xml: str, ref: str, value: float) -> str:
    pattern = re.compile(r'(<c r="%s"[^>]*>)(<v>[^<]*</v>)(</c>)' % ref)
    text = f"{value:.3f}"
    new_xml, count = pattern.subn(lambda m: f"{m.group(1)}<v>{text}</v>{m.group(3)}", xml)
    if count != 1:
        raise ValueError(f"sel {ref} tidak ditemukan tepat satu kali ({count})")
    return new_xml


# ---------------------------------------------------------------------------
# Proses
# ---------------------------------------------------------------------------


def main() -> int:
    with zipfile.ZipFile(XLSX) as archive:
        shared = read_shared_strings(archive)
        xml = archive.read(SHEET).decode("utf-8")
        rows = read_sheet_rows(xml, shared)
        header = rows[min(rows)]

        # F = Northing, G = Easting (dicek dari header, bukan diasumsikan)
        col_northing = next(c for c, v in header.items() if v.strip().lower() == "northing")
        col_easting = next(c for c, v in header.items() if v.strip().lower() == "easting")
        col_id = next(c for c, v in header.items() if v.strip().lower() == "id")
        col_lat = next(c for c, v in header.items() if v.strip().lower() == "latitude")
        col_lon = next(c for c, v in header.items() if v.strip().lower() == "longitude")

        duplicates = 0
        changed = 0
        eastings = []
        northings = []

        for number, cells in sorted(rows.items()):
            rid = (cells.get(col_id) or "").strip()
            if not rid.upper().startswith("P"):
                continue
            lat, lon = parse_point(cells[col_lat], cells[col_lon])
            northing_old = cells.get(col_northing, "")
            easting_old = cells.get(col_easting, "")
            if northing_old == cells[col_lat] and easting_old == cells[col_lon]:
                duplicates += 1

            easting, northing = utm_forward(lat, lon)
            xml = set_cell(xml, f"{col_easting}{number}", easting)
            xml = set_cell(xml, f"{col_northing}{number}", northing)
            eastings.append((rid, easting))
            northings.append((rid, northing))
            changed += 1

    tmp = XLSX.with_suffix(".xlsx.tmp")
    with zipfile.ZipFile(XLSX) as source, zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED) as target:
        for item in source.infolist():
            data = source.read(item.filename)
            if item.filename == SHEET:
                data = xml.encode("utf-8")
            target.writestr(item, data)
    tmp.replace(XLSX)

    # Verifikasi: baca ulang file, transformasi balik UTM -> lat/lon
    with zipfile.ZipFile(XLSX) as archive:
        rows = read_sheet_rows(archive.read(SHEET).decode("utf-8"), read_shared_strings(archive))
    header = rows[min(rows)]
    worst = 0.0
    for number, cells in sorted(rows.items()):
        if not (cells.get(col_id) or "").strip().upper().startswith("P"):
            continue
        lat, lon = parse_point(cells[col_lat], cells[col_lon])
        back_lat, back_lon = utm_inverse(
            float(cells[col_easting]), float(cells[col_northing])
        )
        dlat = (back_lat - lat) * 111_320
        dlon = (back_lon - lon) * 111_320 * math.cos(math.radians(lat))
        worst = max(worst, math.hypot(dlat, dlon))

    print(f"OK  {changed} baris dirapikan (UTM zona {ZONE}N / EPSG:326{ZONE})")
    print(f"    baris yang sebelumnya hanya duplikat lat/lon: {duplicates}/{changed}")
    print(f"    rentang Easting : {min(e for _, e in eastings):,.1f} – {max(e for _, e in eastings):,.1f} m")
    print(f"    rentang Northing: {min(n for _, n in northings):,.1f} – {max(n for _, n in northings):,.1f} m")
    print(f"    galat transformasi balik maksimum: {worst:.3f} m")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
