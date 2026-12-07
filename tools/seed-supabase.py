#!/usr/bin/env python3
"""
Seed tabel `umkm` di Supabase dari hasil ETL
============================================
Membaca public/data/umkm.geojson lalu mengirimnya ke PostgREST dengan mode
upsert (on_conflict=id), sehingga aman dijalankan berulang.

Butuh (di environment atau file .env pada root proyek):
    SUPABASE_URL=https://xxxx.supabase.co
    SUPABASE_SERVICE_ROLE_KEY=...        # service role, JANGAN dipakai di browser
    VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY  (dipakai aplikasi, opsional di sini)

Nilai kunci tidak pernah dicetak oleh skrip ini.

Jalankan dari root proyek:
    python tools/seed-supabase.py
"""

from __future__ import annotations

import json
import os
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "public" / "data" / "umkm.geojson"
ENV_FILE = ROOT / ".env"
CHUNK = 50


def load_env() -> dict[str, str]:
    env = dict(os.environ)
    if ENV_FILE.exists():
        for line in ENV_FILE.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            env.setdefault(key.strip(), value.strip().strip('"').strip("'"))
    return env


def normalize_base(url: str) -> str:
    """Buang akhiran /rest/v1 dan garis miring, supaya URL dasar selalu bersih."""
    base = url.strip().rstrip("/")
    if base.endswith("/rest/v1"):
        base = base[: -len("/rest/v1")].rstrip("/")
    return base


def to_row(props: dict) -> dict:
    return {
        "id": props["id"],
        "slug": props["slug"],
        "nama": props["nama"],
        "kategori": props["kategori"],
        "jenis_asli": props.get("jenisAsli"),
        "lat": props["lat"],
        "lon": props["lon"],
        "kelurahan": props.get("kelurahan"),
        "kecamatan": props.get("kecamatan"),
        "dalam_batas": props.get("dalamBatas", True),
        "jarak_batas_m": props.get("jarakBatasM"),
        "omzet": props.get("omzet", 0),
        "omzet_tier": props.get("omzetTier"),
        "omzet_label": props.get("omzetLabel"),
        "pekerja": props.get("pekerja"),
        "lama_usaha": props.get("lamaUsaha"),
        "marketplace": props.get("marketplace", False),
        "digitalisasi": props.get("digitalisasi", False),
        "elevasi": props.get("elevasi"),
        "dicatat_pada": props.get("dicatatPada") or None,
        "titik_bersama": props.get("titikBersama", 1),
    }


def main() -> int:
    env = load_env()
    url = env.get("SUPABASE_URL") or env.get("VITE_SUPABASE_URL")
    key = env.get("SUPABASE_SERVICE_ROLE_KEY")

    if not url or not key:
        print(
            "SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY belum diisi.\n"
            "Tambahkan ke .env (lihat .env.example) lalu jalankan ulang."
        )
        return 1

    if not SOURCE.exists():
        print(f"{SOURCE} belum ada. Jalankan dulu: python tools/etl.py")
        return 1

    features = json.loads(SOURCE.read_text(encoding="utf-8"))["features"]
    rows = [to_row(f["properties"]) for f in features]
    endpoint = f"{normalize_base(url)}/rest/v1/umkm?on_conflict=id"
    headers = {
        "apikey": key,
        "Authorization": f"Bearer {key}",
        "Content-Type": "application/json",
        "Prefer": "resolution=merge-duplicates,return=minimal",
    }

    sent = 0
    for start in range(0, len(rows), CHUNK):
        chunk = rows[start : start + CHUNK]
        request = urllib.request.Request(
            endpoint, data=json.dumps(chunk).encode("utf-8"), headers=headers, method="POST"
        )
        try:
            with urllib.request.urlopen(request, timeout=60) as response:
                if response.status not in (200, 201, 204):
                    print(f"Gagal: HTTP {response.status}")
                    return 1
        except urllib.error.HTTPError as error:
            detail = error.read().decode("utf-8", "replace")[:300]
            print(f"Gagal HTTP {error.code}: {detail}")
            print("Pastikan supabase/schema.sql sudah dijalankan dan kuncinya service role.")
            return 1
        except urllib.error.URLError as error:
            print(f"Tidak dapat menghubungi Supabase: {error.reason}")
            return 1
        sent += len(chunk)

    print(f"OK  {sent} baris dikirim ke tabel umkm (upsert per id).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
