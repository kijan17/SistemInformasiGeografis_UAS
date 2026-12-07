
## 3.1 Judul dan Deskripsi Singkat Penelitian

**Judul:** Sistem Informasi Geografis (SIG) UMKM Pekanbaru — Pemetaan, Analisis
Spasial, dan Visualisasi Potensi Usaha Mikro, Kecil, dan Menengah.

Penelitian ini membangun aplikasi web SIG yang memetakan 30 UMKM di Kota Pekanbaru,
menggabungkannya dengan batas administrasi resmi (83 kelurahan / 15 kecamatan), jaringan
jalan utama, buffer aksesibilitas, serta hasil analisis potensi per kelurahan. Aplikasi
dijalankan di peramban (browser) tanpa memerlukan instalasi, dengan peta interaktif
berbasis OpenLayers, dan dilengkapi analitik ringkas (Insight) serta panel detail usaha.

Tujuan penelitian:

1. Menyediakan peta interaktif sebaran UMKM Pekanbaru yang dapat disaring berdasarkan
   kategori, kecamatan, kelurahan, omzet, dan status digitalisasi.
2. Menghitung dan memvisualisasikan aksesibilitas UMKM terhadap jaringan jalan utama
   (buffer 250 m).
3. Menghitung skor potensi UMKM per kelurahan dari tiga komponen (jumlah usaha,
   rata-rata omzet, rasio digitalisasi) dan menyajikannya sebagai choropleth.
4. Menyediakan dashboard ringkas (Insight) untuk pengambilan keputusan cepat.

## 3.2 Jenis dan Pendekatan Penelitian

Penelitian ini bersifat **deskriptif-kuantitatif berbasis spasial** (SIG). Pendekatan
yang digunakan:

- **Pendekatan SIG (Geographic Information System)**: data tabular dan spasial diintegrasikan
  dalam satu sistem peta interaktif.
- **Analisis spasial**: penentuan wilayah administrasi titik (point-in-polygon), jarak ke
  jalan utama (nearest segment), buffer jaringan jalan, dan agregasi per kelurahan.
- **Pengembangan perangkat lunak iteratif**: perubahan fitur (layer jalan, buffer, potensi)
  ditambahkan secara bertahap dan divalidasi dengan laporan otomatis.

## 3.3 Sumber dan Jenis Data

### 3.3.1 Data primer

| Sumber | Isi | Jumlah |
|---|---|---|
| Survei lapangan UMKM (`data/raw/GIS.xlsx`) | 30 usaha dengan koordinat, kategori, omzet, jumlah pekerja, lama usaha, status marketplace/digitalisasi | 30 baris |
| `data/raw/dataSurvey-reference.json` | Koordinat referensi survei untuk verifikasi | 30 titik |

Kolom utama: `ID`, `Title`, `Jenis`, `Latitude`, `Longitude`, `Omzet`,
`Jumlah pekerja`, `Lama usaha`, `Marketplace`, `Digitalisasi`, `Elevation`,
`Date Created`.

### 3.3.2 Data sekunder

| Sumber | Isi | Keterangan |
|---|---|---|
| BIG — BATAS_WILAYAH edisi 2022 (ArcGIS REST) | Batas kelurahan/desa dan kecamatan Kota Pekanbaru | 83 kelurahan, 15 kecamatan, 642,6 km² |
| OpenStreetMap via Overpass API | Jaringan jalan `trunk`/`primary`/`secondary` | 645 way, 268,5 km, lisensi ODbL 1.0 |
| BPS Kota Pekanbaru | Jumlah kelurahan per kecamatan (validasi luas) | Referensi validasi |

### 3.3.3 Data turunan (hasil ETL)

| Berkas | Isi |
|---|---|
| `public/data/umkm.geojson` | 30 titik UMKM dengan atribut |
| `public/data/pekanbaru-kelurahan.geojson` | 83 poligon kelurahan (tersederhanakan) |
| `public/data/jalan-utama.geojson` | 645 segmen jalan |
| `public/data/buffer-aksesibilitas.geojson` | 1.010 poligon buffer 250 m |
| `public/data/analisis-potensi-umkm.geojson` | 83 poligon + atribut analisis potensi |
| `public/data/meta.json` | Metadata agregat (kategori, kecamatan, kelurahan, bbox, dll) |

## 3.4 Teknik Pengumpulan Data

1. **Survei lapangan** UMKM Pekanbaru: pengisian formulir (koordinat GPS, jenis usaha,
   omzet bulanan, jumlah pekerja, lama usaha, status marketplace/digitalisasi).
2. **Pengunduhan batas wilayah resmi** dari layanan ArcGIS REST Badan Informasi
   Geospasial (BIG), layer 1 (kecamatan) dan layer 2 (kelurahan/desa), disaring
   `WADMKK LIKE '%Pekanbaru%'`. Skrip: `tools/fetch-batas-big.py`.
3. **Pengunduhan jaringan jalan** dari Overpass API dengan query
   `way["highway"~"^(trunk|primary|secondary)$"]` pada bbox area studi. Karena server
   publik menolak query besar, pengambilan dilakukan per grid 4×4 dengan beberapa mirror.
   Skrip: `tools/fetch-jalan-utama.py`.
4. **Koordinat survei** direkonstruksi dari data mentah yang kehilangan titik desimal,
   lalu divalidasi terhadap bbox dan layer referensi (selisih maksimum 0,001 m).

## 3.5 Pra-pemrosesan dan ETL

ETL dijalankan dengan `python tools/etl.py` (hanya standard library Python). Tahapan:

1. **Baca `GIS.xlsx`** tanpa library eksternal (zipfile + ElementTree).
2. **Filter baris** yang `ID`-nya diawali `P` (30 UMKM).
3. **Rekonstruksi koordinat** `parse_coordinate` (membagi berdasarkan jumlah digit) dan
   validasi terhadap bbox Pekanbaru (`0.3 < lat < 0.7`, `101.2 < lon < 101.6`).
4. **Validasi koordinat** terhadap referensi survei (toleransi ≤ 1 m).
5. **Pemetaan kategori** dari label mentah (`JENIS_MAP`) dengan koreksi manual yang
   terdokumentasi (4 koreksi).
6. **Penentuan kelurahan/kecamatan** tiap titik dengan point-in-polygon terhadap batas
   BIG; titik di luar batas dicatat (pada data final: 0).
7. **Penghitungan omzet tier** (4 tingkat) dan status digitalisasi/marketplace.
8. **Penyederhanaan geometri** batas kelurahan dengan Douglas–Peucker (toleransi 0,00018°).
9. **Pembuatan aset web**: `umkm.geojson`, `pekanbaru-kelurahan.geojson`, `meta.json`.
10. **Pembuatan layer jalan**: simplifikasi garis (Douglas–Peucker), penulisan
    `jalan-utama.geojson`.
11. **Buffer aksesibilitas**: buffer 250 m per segmen jalan (pendekatan persegi
    memanjang, belum di-union) → `buffer-aksesibilitas.geojson`.
12. **Analisis potensi per kelurahan** (lihat 3.6).
13. **Penulisan laporan validasi** otomatis: `docs/validation-report.md`.

## 3.6 Analisis Spasial

### 3.6.1 Penentuan wilayah administrasi (point-in-polygon)

Setiap titik UMKM diuji terhadap 83 poligon kelurahan (ray casting). Titik yang tidak
berada di dalam poligon mana pun dicatat sebagai "luar batas" beserta jarak ke kelurahan
terdekat (nearest segment). Hasil final: 30/30 titik berada di dalam batas.

### 3.6.2 Jarak ke jalan utama

Jarak Euclidean (proyeksi lokal, meter) dari centroid kelurahan ke segmen jalan utama
terdekat. Digunakan sebagai atribut `jarak_jalan_utama_m`.

### 3.6.3 Buffer aksesibilitas

Buffer 250 m di sekitar jaringan jalan utama, dibuat per segmen (persegi memanjang)
tanpa union. Dipakai sebagai layer visual jangkauan aksesibilitas.

### 3.6.4 Skor potensi per kelurahan

Skor dihitung dari agregasi UMKM per kelurahan dengan tiga komponen:

\[
\text{skor} = 100 \times (0{,}40 \cdot n(\text{jumlah\_umkm}) + 0{,}35 \cdot n(\text{rata\_omzet}) + 0{,}25 \cdot n(\text{rasio\_digital}))
\]

dengan \(n(\cdot)\) normalisasi min–max antar kelurahan yang memiliki data. Kelas:

- Tinggi: skor ≥ 66,7
- Sedang: skor ≥ 33,4
- Rendah: skor < 33,4
- Tidak Ada Data: kelurahan tanpa sampel UMKM (skor `null`)

Hasil: 2 kelurahan Sedang (Umban Sari 43,4; Sialangmunggu 35,0), 11 Rendah,
70 Tidak Ada Data.

## 3.7 Perancangan Sistem

### 3.7.1 Arsitektur

Aplikasi adalah SPA (Single Page Application) berbasis Vite + JavaScript (ES modules),
dengan peta OpenLayers 10. Tidak ada backend khusus; data disajikan sebagai berkas
GeoJSON/JSON statis di `public/data/`. Supabase (PostgreSQL) bersifat opsional sebagai
sumber data alternatif; bila kredensial tidak tersedia, aplikasi memakai GeoJSON lokal
(fallback).

Lapisan peta (z-index): buffer jalan (1,5) < potensi (1,8) < batas kelurahan (2) <
jalan utama (4) < titik UMKM (5) < radius (di atas).

### 3.7.2 Teknologi

| Komponen | Teknologi |
|---|---|
| Build tool | Vite 8 |
| Bahasa | JavaScript (ES modules), Python 3 (ETL) |
| Peta | OpenLayers 10 |
| Animasi | GSAP 3 (Flip, SplitText) — chunk terpisah |
| Basis data opsional | Supabase (PostgreSQL + RLS) |
| Penyimpanan aset | GeoJSON/JSON statis (`public/data/`) |
| Pengujian UI | Playwright (Chrome headless) |

### 3.7.3 Struktur folder (ringkas)

```
sig-apps/
├── index.html
├── src/
│   ├── app/             # main, store, data, render, router, actions,
│   │                    # filters, geolocate, map-init, sheet, events, toast, origin
│   ├── views/           # explore, detail, insight, about (pembangun markup)
│   ├── core/            # state, map (OpenLayers), motion (GSAP)
│   ├── lib/             # format, geo, icons, viewport, supabase
│   └── styles/          # tokens, base, app, map, pages
├── public/data/         # aset GeoJSON/JSON
├── data/raw/            # data mentah survei, BIG, Overpass
├── tools/               # etl.py, fetch-*.py, seed-supabase.py
└── docs/                # penelitian, laporan validasi, token, tangkapan layar
```

## 3.8 Implementasi Antarmuka

- **Halaman Jelajah**: peta dengan menu Lapisan (UMKM, batas kelurahan, potensi UMKM,
  jalan utama, buffer 250 m), filter kategori/kecamatan/kelurahan/omzet/digitalisasi,
  pencarian (⌘K), daftar hasil, panel detail, popup skor potensi.
- **Halaman Insight**: kartu statistik, grafik kategori, choropleth jumlah UMKM per
  kelurahan, ringkasan potensi UMKM (distribusi kelas + 5 skor tertinggi), lama usaha
  vs omzet, sebaran kecamatan.
- **Halaman Tentang**: sumber data, metode, kredit (OSM, BIG).
- **Animasi**: transisi halaman, stagger daftar, Flip, count-up, grafik (IntersectionObserver).

## 3.9 Pengujian dan Validasi

1. **Validasi data** otomatis (`docs/validation-report.md`): 30 UMKM, 30/30 dalam batas,
   0 duplikat koordinat, selisih koordinat ≤ 0,001 m, omzet median Rp3.500.000.
2. **Validasi layer tambahan**: 645 way / 268,5 km jalan; 1.010 poligon buffer;
   83 kelurahan analisis potensi (13 berisi data).
3. **Build**: `npm run build` exit 0 (641 kB JS, 57,3 kB CSS).
4. **Pengujian fungsional** di Chrome headless 1440×900:
   - legenda membaca 2/11/70;
   - klik poligon Umban Sari membuka popup skor 43,4 (Sedang, 10 UMKM, Rp2,8 jt/bln,
     digital 10%, jalan 800 m);
   - tombol popup menyaring 10 usaha (`?kel=Umban+Sari`) dengan toast benar;
   - mematikan centang menyembunyikan layer, popup, dan grup legenda;
   - kartu Insight menampilkan 13 kelurahan berdata dan 5 skor tertinggi;
   - tanpa error konsol.
5. **Aksesibilitas**: mode `prefers-reduced-motion: reduce` menonaktifkan animasi.

## 3.10 Etika dan Keterbatasan

- Data survei UMKM digunakan untuk kepentingan akademik; omzet ditampilkan sebagai tier
  untuk menjaga privasi.
- Batas wilayah mengikuti BIG 2022; luas geometri tidak diklaim sebagai luas resmi
  (selisih hingga 41% pada beberapa kecamatan).
- Jaringan jalan © OpenStreetMap contributors, ODbL 1.0; atribusi ditampilkan.
- Buffer belum di-union, sehingga visual tumpang tindih (diatasi dengan opacity layer).
- Skor potensi hanya berlaku untuk kelurahan yang memiliki sampel; kelurahan tanpa sampel
  diberi "Tidak Ada Data", bukan "Rendah".
- Supabase browser read belum berhasil karena kunci secret dipakai; aplikasi tetap
  berjalan dengan GeoJSON lokal (fallback).
- Volume data (30 UMKM) terbatas; kesimpulan potensi bersifat indikatif.

## 3.11 Daftar Pustaka (ringkas)

- Badan Informasi Geospasial (BIG). BATAS_WILAYAH edisi 2022. ArcGIS REST Service.
- OpenStreetMap contributors. Data jaringan jalan, lisensi ODbL 1.0, via Overpass API.
- BPS Kota Pekanbaru. Statistik wilayah.
- OpenLayers. https://openlayers.org/
- Vite. https://vitejs.dev/
- GSAP. https://gsap.com/
- Supabase. https://supabase.com/