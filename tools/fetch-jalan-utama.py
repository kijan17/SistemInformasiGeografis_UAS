#!/usr/bin/env python3
"""
Ambil jaringan jalan utama Pekanbaru dari Overpass API
======================================================
Setara dengan query Overpass Turbo pada ketentuan proyek:

    way["highway"~"primary|secondary|trunk"]({{bbox}});
    (._;>;);
    out body;

Server Overpass publik membatasi satu query besar, jadi area studi dibagi
menjadi grid 4x4 dan hasilnya digabung (dedupe per id way). Hasil mentah
disimpan di data/raw/jalan-utama-overpass.json, lalu tools/etl.py
mengubahnya menjadi public/data/jalan-utama.geojson.

Hanya memakai standard library (urllib), tanpa pip.

Jalankan dari root proyek:
    python tools/fetch-jalan-utama.py
"""

from __future__ import annotations

import json
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "raw" / "jalan-utama-overpass.json"

# Bbox area studi: Tampan, Rumbai, Sukajadi + margin tipis.
SOUTH, WEST, NORTH, EAST = 0.44, 101.38, 0.59, 101.49
ROWS, COLS = 4, 4

HIGHWAYS = "trunk|primary|secondary"

ENDPOINTS = [
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
    "https://overpass-api.de/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
]


def query_for(south: float, west: float, north: float, east: float) -> str:
    return (
        f'[out:json][timeout:60];'
        f'way["highway"~"^({HIGHWAYS})$"]({south:.5f},{west:.5f},{north:.5f},{east:.5f});'
        f'out geom;'
    )


def fetch(url: str, query: str) -> dict:
    data = urllib.parse.urlencode({"data": query}).encode("utf-8")
    request = urllib.request.Request(
        url,
        data=data,
        headers={"User-Agent": "sig-apps/1.0 (project SIG UMKM Pekanbaru)"},
    )
    with urllib.request.urlopen(request, timeout=90) as response:
        payload = json.loads(response.read().decode("utf-8"))
    if "elements" not in payload:
        raise ValueError("respons bukan JSON Overpass")
    return payload


def tiles():
    dlat = (NORTH - SOUTH) / ROWS
    dlon = (EAST - WEST) / COLS
    pad = 0.001  # sedikit tumpang tindih agar jalan di batas tile tidak terpotong
    for row in range(ROWS):
        for col in range(COLS):
            yield (
                SOUTH + row * dlat - pad,
                WEST + col * dlon - pad,
                SOUTH + (row + 1) * dlat + pad,
                WEST + (col + 1) * dlon + pad,
                row,
                col,
            )


def main() -> int:
    ways: dict[int, dict] = {}
    failed = []

    for south, west, north, east, row, col in tiles():
        label = f"tile {row + 1}/{ROWS}.{col + 1}/{COLS}"
        payload = None
        for attempt in range(3):
            for endpoint in ENDPOINTS:
                try:
                    payload = fetch(endpoint, query_for(south, west, north, east))
                    break
                except (urllib.error.URLError, urllib.error.HTTPError, TimeoutError, ValueError) as exc:
                    print(f"  {label}: {endpoint.split('/')[2]} gagal ({exc})")
            if payload:
                break
            time.sleep(4)

        if not payload:
            failed.append(label)
            continue

        added = 0
        for element in payload.get("elements", []):
            if element.get("type") != "way" or not element.get("geometry"):
                continue
            ways[element["id"]] = element
            added += 1
        print(f"{label}: {added} way (total {len(ways)})")

    if not ways:
        print("Tidak ada data jalan yang berhasil diambil.", flush=True)
        return 1

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(
        json.dumps({"elements": sorted(ways.values(), key=lambda w: w["id"])}, ensure_ascii=False),
        encoding="utf-8",
    )
    print(f"OK  {len(ways)} way tersimpan di {OUT.relative_to(ROOT)}")
    if failed:
        print(f"    tile gagal: {', '.join(failed)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
