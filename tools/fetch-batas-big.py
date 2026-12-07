#!/usr/bin/env python3
"""
Ambil batas wilayah resmi Kota Pekanbaru dari BIG
=================================================
Sumber: ArcGIS REST Service BATAS_WILAYAH milik Badan Informasi Geospasial
(geoservices.big.go.id), layer:

  1  Batas Wilayah Kecamatan          -> 15 poligon
  2  Batas Wilayah Kelurahan/Desa     -> 83 poligon

Data ini menggantikan `polygon_riau.json` yang hanya memuat 49 kelurahan dalam
8 kecamatan (pembagian lama, sebelum pemekaran Perda 2/2020) dan menempelkan
banyak kelurahan ke kecamatan yang salah.

Keluaran:
  data/raw/polygon_pekanbaru_big.json      83 kelurahan (dipakai tools/etl.py)
  data/raw/kecamatan_pekanbaru_big.json    15 kecamatan

Hanya memakai pustaka standar Python, tanpa pip.

Jalankan dari root proyek:
    python tools/fetch-batas-big.py
"""

from __future__ import annotations

import json
import math
import time
import urllib.parse
import urllib.request
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw"
SERVICE = "https://geoservices.big.go.id/gis/rest/services/BAPANAS/Batas_Administrasi/MapServer"
WHERE = "WADMKK LIKE '%Pekanbaru%'"
OUT_FIELDS = "NAMOBJ,WADMKC,WADMKK,KDPKAB,KDCPUM,LUAS,TIPADM"
KABUPATEN = "Pekan Baru"  # dipakai tools/etl.py sebagai penyaring
EXPECT = {"kelurahan": 83, "kecamatan": 15}
LUAS_KOTA_BPS_KM2 = 632.26

# Luas kecamatan menurut BPS "Kota Pekanbaru Dalam Angka" (km2) untuk validasi.
BPS_LUAS_KEC = {
    "Payung Sekaki": 35.55,
    "Tuahmadani": 29.84,
    "Binawidya": 36.59,
    "Bukit Raya": 22.05,
    "Marpoyan Damai": 29.74,
    "Tenayan Raya": 114.40,
    "Kulim": 56.87,
    "Lima Puluh": 4.04,
    "Sail": 3.26,
    "Pekanbaru Kota": 2.26,
    "Sukajadi": 3.76,
    "Senapelan": 6.65,
}


def fetch_layer(layer_id: int) -> list[dict]:
    params = {
        "where": WHERE,
        "outFields": OUT_FIELDS,
        "returnGeometry": "true",
        "outSR": "4326",
        "geometryPrecision": "6",
        "f": "geojson",
    }
    url = f"{SERVICE}/{layer_id}/query?" + urllib.parse.urlencode(params)
    last = None
    for attempt in range(1, 4):
        try:
            with urllib.request.urlopen(url, timeout=180) as response:
                payload = json.loads(response.read().decode("utf-8"))
            features = payload.get("features") or []
            if not features:
                raise ValueError(f"layer {layer_id} mengembalikan 0 fitur")
            return features
        except Exception as error:  # noqa: BLE001 - dicoba ulang lalu dilaporkan
            last = error
            print(f"  percobaan {attempt} gagal: {error}")
            time.sleep(3 * attempt)
    raise SystemExit(f"Gagal mengunduh layer {layer_id}: {last}")


def clean_name(value) -> str:
    text = " ".join(str(value or "").split())
    return text.title() if text.isupper() else text


def ring_area_km2(rings) -> float:
    total = 0.0
    for ring in rings:
        s = 0.0
        for i in range(len(ring) - 1):
            x1, y1 = ring[i][0], ring[i][1]
            x2, y2 = ring[i + 1][0], ring[i + 1][1]
            s += math.radians(x2 - x1) * (2 + math.sin(math.radians(y1)) + math.sin(math.radians(y2)))
        total += abs(s) * 6378137.0 ** 2 / 2.0
    return total / 1e6


def geometry_area_km2(geometry) -> float:
    if geometry["type"] == "Polygon":
        return ring_area_km2(geometry["coordinates"])
    return sum(ring_area_km2(poly) for poly in geometry["coordinates"])


def validate(kelurahan: list[dict], kecamatan: list[dict]) -> None:
    if len(kelurahan) != EXPECT["kelurahan"]:
        raise SystemExit(f"Jumlah kelurahan {len(kelurahan)}, seharusnya {EXPECT['kelurahan']}")
    if len(kecamatan) != EXPECT["kecamatan"]:
        raise SystemExit(f"Jumlah kecamatan {len(kecamatan)}, seharusnya {EXPECT['kecamatan']}")

    nama = Counter(f["properties"]["NAMOBJ"] for f in kelurahan)
    if dup := [n for n, c in nama.items() if c > 1]:
        raise SystemExit(f"Nama kelurahan duplikat: {dup}")

    kec_kel = {f["properties"]["WADMKC"] for f in kelurahan}
    kec_pol = {f["properties"]["WADMKC"] for f in kecamatan}
    if kec_kel != kec_pol:
        raise SystemExit(f"Kecamatan tidak konsisten: {kec_kel ^ kec_pol}")

    luas = sum(geometry_area_km2(f["geometry"]) for f in kelurahan)
    if not 600 <= luas <= 680:
        raise SystemExit(f"Luas total {luas:.1f} km2 di luar rentang wajar Kota Pekanbaru")


def main() -> int:
    RAW.mkdir(parents=True, exist_ok=True)
    print("Mengunduh batas kelurahan (layer 2)...")
    kel_features = fetch_layer(2)
    print("Mengunduh batas kecamatan (layer 1)...")
    kec_features = fetch_layer(1)
    validate(kel_features, kec_features)

    kelurahan = {
        "type": "FeatureCollection",
        "name": "kelurahan_pekanbaru_big",
        "metadata": {
            "sumber": "Badan Informasi Geospasial (BIG) - BATAS_WILAYAH, edisi 2022",
            "layanan": f"{SERVICE}/2",
            "kabupaten": KABUPATEN,
            "jumlah": len(kel_features),
        },
        "features": [
            {
                "type": "Feature",
                "properties": {
                    "DESA": clean_name(f["properties"].get("NAMOBJ")),
                    "KECAMATAN": clean_name(f["properties"].get("WADMKC")),
                    "KABUPATEN": KABUPATEN,
                    "KODE": f["properties"].get("KDCPUM"),
                    "LUAS_HA": f["properties"].get("LUAS"),
                },
                "geometry": f["geometry"],
            }
            for f in kel_features
        ],
    }

    kecamatan = {
        "type": "FeatureCollection",
        "name": "kecamatan_pekanbaru_big",
        "metadata": {
            "sumber": "Badan Informasi Geospasial (BIG) - BATAS_WILAYAH, edisi 2022",
            "layanan": f"{SERVICE}/1",
            "kabupaten": KABUPATEN,
            "jumlah": len(kec_features),
        },
        "features": [
            {
                "type": "Feature",
                "properties": {
                    "KECAMATAN": clean_name(f["properties"].get("WADMKC")),
                    "KABUPATEN": KABUPATEN,
                    "KODE": f["properties"].get("KDCPUM"),
                },
                "geometry": f["geometry"],
            }
            for f in kec_features
        ],
    }

    out_kel = RAW / "polygon_pekanbaru_big.json"
    out_kec = RAW / "kecamatan_pekanbaru_big.json"
    out_kel.write_text(json.dumps(kelurahan, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    out_kec.write_text(json.dumps(kecamatan, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    luas_total = sum(geometry_area_km2(f["geometry"]) for f in kelurahan["features"])
    print(f"\nOK  {len(kelurahan['features'])} kelurahan, {len(kecamatan['features'])} kecamatan")
    print(f"    luas total geometri  : {luas_total:.1f} km2")
    print(f"    luas BPS (632,26)    : selisih {abs(luas_total - LUAS_KOTA_BPS_KM2) / LUAS_KOTA_BPS_KM2 * 100:.1f}%")
    print(f"    {out_kel.name}: {out_kel.stat().st_size / 1024:.0f} KB")
    print(f"    {out_kec.name}: {out_kec.stat().st_size / 1024:.0f} KB")

    print("\nPerbandingan luas per kecamatan (geometri vs BPS):")
    per_kec = Counter()
    for f in kelurahan["features"]:
        per_kec[f["properties"]["KECAMATAN"]] += geometry_area_km2(f["geometry"])
    for kec in sorted(per_kec):
        bps = BPS_LUAS_KEC.get(kec)
        selisih = f"{abs(per_kec[kec] - bps) / bps * 100:5.1f}%" if bps else "   - "
        bps_text = f"{bps:6.2f}" if bps else "   ..."
        print(f"  {kec:16} {per_kec[kec]:7.2f} km2   BPS {bps_text}   selisih {selisih}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
