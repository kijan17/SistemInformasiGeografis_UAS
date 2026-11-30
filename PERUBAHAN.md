# Catatan Perubahan — Layer Jalan & Analisis Potensi UMKM

Ditambahkan: 30 November 2026
Cakupan: melengkapi kebutuhan *layer data* dan *analisis spasial* pada Project SIG.

## Ringkasan

Sebelumnya aplikasi hanya punya dua layer data (batas kelurahan + titik UMKM) dan
analisis spasialnya masih tersembunyi di dalam proses ETL. Perubahan ini menambah
**satu layer garis (jaringan jalan utama)**, **satu layer hasil analisis (buffer
aksesibilitas)**, dan **satu file hasil analisis potensi per kelurahan** yang
menyimpan angka keputusan di dalam atributnya.

## File baru

| File | Isi |
| --- | --- |
| `data/raw/jalan-utama-overpass.json` | Data mentah Overpass API (645 way, 596 KB) |
| `public/data/jalan-utama.geojson` | Layer garis jalan `trunk/primary/secondary`, 645 fitur, 268,5 km |
| `public/data/buffer-aksesibilitas.geojson` | Buffer 250 m jalan, 1.010 poligon |
| `public/data/analisis-potensi-umkm.geojson` | 49 poligon kelurahan + atribut analisis potensi |
| `tools/fetch-jalan-utama.py` | Pengambil data jalan dari Overpass (grid 4×4 + multi-mirror) |
| `PERUBAHAN.md` | Dokumen ini |

## File yang diubah

| File | Perubahan |
| --- | --- |
| `tools/etl.py` | Fungsi `read_roads`, `buffer_network`, `distance_to_lines`, `analisis_potensi`, `panjang_km`; menulis 3 aset baru; bab baru di laporan validasi |
| `index.html` | Dua checkbox baru di menu lapisan: **Jalan utama** dan **Buffer 250 m** |
| `src/map.js` | Layer `roadLayer` (zIndex 4) dan `bufferLayer` (zIndex 1.5) + `setRoadsVisible`/`setBufferVisible` |
| `src/main.js` | Memuat dua GeoJSON baru secara opsional (tidak mematikan aplikasi bila file hilang) + wiring checkbox |
| `src/ui/about.js` | Kredit "Jaringan jalan: OpenStreetMap contributors (Overpass API)" |
| `docs/validation-report.md` | Bab "Layer tambahan" dan tabel "Analisis potensi per kelurahan" |

## Sumber & lisensi data jalan

- Query: `way["highway"~"^(trunk|primary|secondary)$"]` pada bbox area studi
  (Tampan, Rumbai, Sukajadi + margin), sama seperti instruksi Overpass Turbo.
- Diambil per grid 4×4 karena server Overpass publik menolak satu query besar
  (502/504); script mencoba beberapa mirror dan menggabungkan hasilnya tanpa duplikat.
- Lisensi: **© OpenStreetMap contributors, ODbL 1.0**. Atribusi ditampilkan pada
  layer peta dan halaman Tentang.

## Atribut hasil analisis

Setiap poligon pada `analisis-potensi-umkm.geojson`:

| Atribut | Arti |
| --- | --- |
| `kelurahan`, `kecamatan` | Identitas wilayah |
| `jumlah_umkm` | Jumlah titik UMKM di dalam poligon |
| `rata_omzet` | Rata-rata omzet bulanan (Rp) |
| `rasio_digital` | Porsi usaha yang terhubung marketplace (0–1) |
| `skor_potensi` | 0–100, lihat rumus di bawah |
| `kelas_potensi` | `Tinggi` / `Sedang` / `Rendah` / `Tidak Ada Data` |
| `jarak_jalan_utama_m` | Jarak centroid kelurahan ke jalan utama terdekat (meter) |

Rumus:

```
skor_potensi = 100 × ( 0,40 × n(jumlah_umkm)
                     + 0,35 × n(rata_omzet)
                     + 0,25 × n(rasio_digital) )
```

`n(...)` adalah normalisasi min–max antar kelurahan yang punya data.
Kelas: **Tinggi** ≥ 66,7 · **Sedang** ≥ 33,4 · **Rendah** < 33,4.

Hasil: Simpang Baru 55,0 (Sedang) · Umban Sari 43,3 (Sedang) ·
Pekanbaru Luar Kota/Tampan 36,4 (Sedang) · empat kelurahan lain Rendah.

Kelurahan tanpa UMKM pada survei diberi kelas **"Tidak Ada Data"** dan
`skor_potensi: null` — bukan "Rendah" — supaya tidak menyimpulkan potensi
wilayah yang tidak punya sampel.

## Tampilan di aplikasi

![Layer jalan dan buffer pada peta](docs/perubahan-layer-jalan.png)

1. Buka halaman **Jelajah**.
2. Klik tombol **Lapisan** (ikon tumpukan) di kanan peta.
3. Centang **Jalan utama** untuk menampilkan jaringan jalan (aktif secara default).
4. Centang **Buffer 250 m** untuk menampilkan jangkauan aksesibilitas jalan.

## Cara membangun ulang

```bash
python tools/fetch-jalan-utama.py   # unduh ulang data jalan (butuh internet)
python tools/etl.py                 # bangun ulang semua aset di public/data
```

`etl.py` akan berhenti dengan pesan yang jelas bila file raw jalan belum ada.

## Batasan yang diketahui

- Buffer dibuat sebagai pendekatan **persegi memanjang per segmen garis** dan belum
  di-union (polygon-nya saling tumpang tindih). Agar tumpang tindih itu tidak tampak
  sebagai gumpalan gelap, layer memakai **fill solid + opacity layer (0,16)** sehingga
  warna tidak menumpuk per fitur. Jarak titik ke jalan dihitung eksak (proyeksi
  lokal), bukan dari poligon perkiraan itu.
- `analisis-potensi-umkm.geojson` kini divisualkan: choropleth kelas potensi di peta
  Jelajah dan kartu ringkasan di Insight (lihat Pembaruan 3).
- Folder `dist/` belum dibangun ulang; jalankan `npm run build` bila ingin
  menyajikan versi produksi yang memuat perubahan ini.

---

# Pembaruan 2 — Integrasi Supabase & Perapian Koordinat

Ditambahkan: 30 November 2026

## 1. Integrasi Supabase (BaaS)

Tabel `umkm` sekarang bisa menjadi sumber data utama aplikasi. Bila kredensial
belum diisi, aplikasi tetap berjalan memakai GeoJSON lokal — tidak ada halaman
blank, hanya berganti sumber.

### File baru

| File | Fungsi |
| --- | --- |
| `src/lib/supabase.js` | Klien Supabase, `rowToItem()` (snake_case → bentuk UI), `fetchUmkmRows()` |
| `supabase/schema.sql` | DDL tabel `umkm`, indeks, RLS, policy baca publik |
| `tools/seed-supabase.py` | Upsert 30 baris hasil ETL ke tabel `umkm` |
| `.env.example` | Contoh variabel lingkungan |
| `.gitignore` | Mencegah `.env` dan `node_modules` ikut ter-commit |

### Alur data

```
GIS.xlsx → tools/etl.py → public/data/umkm.geojson
                              │
                              ├─ tools/seed-supabase.py → Supabase (tabel umkm)
                              └─ fallback aplikasi bila Supabase kosong/gagal
```

### Konfigurasi

1. Jalankan `supabase/schema.sql` di SQL Editor dashboard Supabase.
2. Salin `.env.example` menjadi `.env`, isi `VITE_SUPABASE_URL` dan
   `VITE_SUPABASE_ANON_KEY` (Project Settings → API).
3. Isi juga `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` untuk seeding.
4. `npm run seed` lalu restart `npm run dev`.

Halaman **Tentang** menampilkan sumber data aktif (`Supabase` atau `GeoJSON lokal`)
pada kartu dataset.

### Catatan keamanan

- Kunci anon memang publik di aplikasi Vite; yang membatasi akses adalah RLS.
  Policy pada `schema.sql` hanya mengizinkan `select`.
- `SUPABASE_SERVICE_ROLE_KEY` hanya dipakai `tools/seed-supabase.py` dan tidak
  pernah masuk ke kode browser.
- **Teknis:** skema dan seed sudah diuji (30 baris masuk, `Content-Range: 0-29/30`).
  Pembacaan dari browser belum berhasil karena `VITE_SUPABASE_ANON_KEY` diisi
  secret key, sehingga aplikasi menolaknya dan memakai GeoJSON lokal.
- `src/lib/supabase.js` kini mengabaikan kunci `sb_secret_...` dan memberi
  peringatan di konsol, agar kunci server tidak pernah dipakai di browser.

## 2. Perapian Northing / Easting pada `GIS.xlsx`

### Temuan

Kolom **Northing (F)** identik dengan **Latitude (D)** dan **Easting (G)** identik
dengan **Longitude (E)**. Nilainya hanya salinan koordinat geografis dengan skala
yang berbeda-beda antar baris (×10⁶, ×10¹², ×10¹⁵), sehingga tidak bisa dipakai
sebagai koordinat proyeksi. Tujuh baris (P01–P07) masih salinan persis; sisanya
sudah teracak.

### Perbaikan

`tools/fix_northing_easting.py` menimpa F dan G dengan **UTM zona 47N
(EPSG:32647)** yang dihitung dari koordinat titik hasil rekonstruksi, lalu
memverifikasi dengan transformasi balik.

| Sebelum | Sesudah |
| --- | --- |
| `Northing` = 457656716684466 (salinan latitude) | `Northing` = 50629.940 m |
| `Easting` = 101410784859229 (salinan longitude) | `Easting` = 768331.207 m |

- 30 baris dirapikan, rentang Easting 766.209–776.375 m, Northing 50.000–63.808 m.
- Galat transformasi balik maksimum **0,001 m**.
- Hasil ETL tidak berubah (ETL memakai kolom D/E), sudah diverifikasi ulang.
- Cadangan file asli: `data/raw/GIS.backup.xlsx`.
- Kamus data di halaman Tentang diperbarui: Northing/Easting kini "UTM zona 47N".

Jalankan ulang kapan saja: `npm run fix-coords` (idempoten).

## 3. Batas wilayah resmi BIG — 83 kelurahan / 15 kecamatan

### Masalah

Batas wilayah sebelumnya berasal dari `data/raw/polygon_riau.json`. Untuk Kota
Pekanbaru file itu hanya memuat **49 poligon** yang dilabeli **8 kecamatan**,
padahal pembagian resmi (Perda Kota Pekanbaru No. 2/2020) adalah **15 kecamatan
dan 83 kelurahan**. Akibatnya:

- Tujuh kecamatan tidak muncul sama sekali: Marpoyan Damai, Payung Sekaki,
  Tenayan Raya, Rumbai Barat, Rumbai Timur, Tuahmadani, Binawidya.
- Atribut kecamatan tertukar: Kel. Sail masuk "Bukit Raya", Kel. Labuh Baru masuk
  "Tampan", Tengkerang Barat/Tengah/Selatan/Utara masuk "Bukit Raya" (aslinya
  Marpoyan Damai), dan ada poligon bernama "Pekanbaru Luar Kota/Tampan" yang
  bukan nama kelurahan.
- Satu titik (P04 Faiz Jaya) tercatat di luar batas karena poligonnya tidak ada.

### Perbaikan

Sumber baru: **BIG — BATAS_WILAYAH edisi 2022** (Badan Informasi Geospasial),
diakses lewat ArcGIS REST Service `geoservices.big.go.id`, layer 1 (kecamatan)
dan layer 2 (kelurahan/desa), disaring `WADMKK LIKE '%Pekanbaru%'`.

| File | Isi |
| --- | --- |
| `tools/fetch-batas-big.py` | Pengunduh + validator: 83 kelurahan, 15 kecamatan, cek duplikat nama, cek luas total, bandingkan luas per kecamatan dengan BPS |
| `data/raw/polygon_pekanbaru_big.json` | 83 kelurahan, atribut `DESA`/`KECAMATAN`/`KODE`/`LUAS_HA` (336 KB) |
| `data/raw/kecamatan_pekanbaru_big.json` | 15 poligon kecamatan (181 KB) |
| `public/data/pekanbaru-kelurahan.geojson` | Hasil ETL: 83 poligon tersederhanakan, 97 KB |

Perubahan kode:

- `tools/etl.py`: `DEFAULT_BOUNDARY` menunjuk ke batas BIG; meta mendapat
  `titikLuarBatas`; catatan "1 titik di luar batas" tidak lagi di-hardcode;
  laporan validasi mencantumkan sumber batas.
- `src/main.js`: opsi filter "Luar batas kelurahan" hanya muncul bila memang ada
  titik di luar batas.
- `src/ui/about.js` dan `src/ui/insight.js`: angka 49 poligon / "satu titik di
  luar batas" / "3 kecamatan" diganti dengan nilai yang dihitung dari data.

### Hasil

- **30/30 titik** kini berada di dalam batas (sebelumnya 29/30).
- Kelurahan berisi data naik dari **7 → 13**, kecamatan dari **3 → 8**.
- Luas total geometri 642,6 km², selisih **1,6%** dari luas BPS 632,26 km².
- Jumlah kelurahan per kecamatan sama persis dengan tabel BPS (mis. Tenayan Raya 8,
  Sukajadi 7, Payung Sekaki 6, Tuahmadani 5, Binawidya 5).

| | Sebelum | Sesudah |
| --- | --- | --- |
| Poligon kelurahan | 49 | 83 |
| Poligon kecamatan | 8 | 15 |
| Titik dalam batas | 29/30 | 30/30 |
| Kelurahan berisi data | 7 | 13 |

Sebaran kecamatan setelah perbaikan: Rumbai 11, Marpoyan Damai 5, Tenayan Raya 5,
Tuahmadani 3, Rumbai Timur 2, Lima Puluh 2, Payung Sekaki 1, Bukit Raya 1.
Simpang Baru kini tercatat di **Binawidya** dan Labuh Baru di **Payung Sekaki**,
sesuai pemekaran 2020.

### Catatan

Luas beberapa kecamatan masih berbeda dari angka BPS (Lima Puluh +41%,
Senapelan −55%, Binawidya −15%); kemungkinan karena perbedaan delineasi garis
pantai/sungai dan pembulatan BPS. Nama dan kode wilayah mengikuti BIG, jadi
aman untuk pengelompokan, tetapi jangan pakai luas geometri ini untuk klaim
luas resmi.

### Cara membangun ulang

```bash
python tools/fetch-batas-big.py   # unduh + validasi batas BIG
python tools/etl.py               # join ulang titik, tulis aset web
npm run seed                      # perbarui Supabase
```

## 4. Lapisan animasi (GSAP)

### Yang ditambahkan

`gsap@3.15` dengan plugin `Flip` dan `SplitText`, dibungkus satu modul baru
`src/motion.js` yang dimuat lewat `import()` dinamis. Bundel utama tidak
bertambah: GSAP berada di chunk terpisah `motion-*.js` (**105 kB / 40,3 kB gzip**)
dan baru diunduh bersamaan dengan fetch data, bukan di jalur first paint.

| Efek | Tempat | Detail |
| --- | --- | --- |
| Transisi antar-halaman | `setView` (`main.js`) | Keluar 140ms → tukar DOM → masuk 320ms; timeline lama di-`kill()` bila pengguna klik cepat |
| Stagger daftar usaha | `revealList` | 28ms per kartu, hanya 12 kartu pertama, hanya saat render/filter diterapkan |
| Posisi kartu saat filter berubah | `flipCards` (GSAP Flip) | Kartu yang bertahan dianimasikan ke posisi baru, kartu baru muncul halus |
| Count-up angka | `countUp` | `#resultCount` dan `#headerCount`, 400ms; watchdog 700ms menjamin angka akhir benar |
| Grafik Insight | `animateCharts` | Bar tumbuh via `scaleX`, donut `stroke-dashoffset`, choropleth fade bertahap, titik scatter muncul berurutan |
| Judul | `splitHeading` (SplitText) | Hanya `#insightTitle` dan `#aboutTitle`; `aria-label` dipertahankan SplitText |
| Peta | `map.js` | Easing `view.animate` disamakan dengan token `--ease-out`; animasi dibatalkan saat pengguna geser/zoom |
| Panel detail | `popIn` | Muncul 240ms saat dibuka |

### Keputusan saat implementasi

- **ScrollTrigger dibuang, diganti `IntersectionObserver`.** Plugin itu 17,6 kB
  gzip dan membuat total chunk 57,4 kB, melewati anggaran 45 kB. Kebutuhan di sini
  hanya "mainkan sekali saat panel terlihat", yang bisa dilakukan IntersectionObserver
  tanpa biaya. Chunk akhirnya 40,3 kB gzip dan risiko konten tertahan di
  `opacity: 0` (trigger dihitung saat section `hidden`) ikut hilang.
- `SplitText` (3,6 kB) dan `Flip` (9,5 kB) dipertahankan karena keduanya yang
  membuat kode animasi tetap sedikit.
- `fade-up`, `grow-bar`, `donut-in` dihapus dari CSS agar tidak ada dua sistem
  berebut properti. `shimmer`, `spin`, dan `soft-pulse` tetap CSS.

### Hasil pengukuran

Diuji di Chrome headless dengan dua mode gerak (`no-preference` dan `reduce`):

- Bar grafik `scaleX` 0 → 0,39 → 0,66 → 0,88 → 0,999 dalam ~600ms.
- Donut `stroke-dashoffset` 999 → 864 → 577 → 306 → 46 → 0.
- Panel Insight opacity 0 → 0,80 → 0,97 → 1.
- Kartu daftar: opacity berjenjang (1,00 → 0,98 → 0,95 → … → 0,00) lalu settle ke 1.
- `#headerCount` berakhir **30** di kedua mode; tidak ada elemen tersangkut 0% opacity
  setelah 5× ganti halaman berurutan.
- Mode `reduce`: semua konten langsung tampil (opacity 1, lebar bar normal),
  tidak ada animasi. Ini juga kondisi yang dilaporkan browser pada panel preview
  mesin ini, jadi animasi memang sengaja tidak berjalan di sana.
- Pencarian "laundry" → 1 hasil, panel detail terbuka, reset kembali 30 hasil.
- Nama aksesibel judul setelah SplitText: `aria-label="Pekanbaru dalam angka."`.

Build: `vite build` exit 0. Chunk `index-*.js` tetap 634 kB (180 kB gzip) — isinya
OpenLayers + Supabase, tidak berubah karena GSAP; hanya bertambah satu chunk
`motion-*.js` 40,3 kB gzip.

### Berkas yang berubah

`package.json` (+gsap), `src/motion.js` (baru), `src/main.js`, `src/map.js`,
`src/ui/explore.js`, `src/styles/app.css`, `src/styles/pages.css`.
Tangkapan layar: `docs/animasi-insight.png`.

---

# Pembaruan 3 — Choropleth Kelas Potensi

Ditambahkan: 30 November 2026

Sumber data: `public/data/analisis-potensi-umkm.geojson` (83 kelurahan; 2 Sedang,
11 Rendah, 70 Tidak Ada Data).

## 1. Layer peta Jelajah

- Menu **Lapisan** mendapat centang **Potensi UMKM** (`#togglePotensi`), aktif secara
  bawaan. Bila file analisis tidak termuat, baris centang disembunyikan.
- Layer vektor `potensiLayer` (`src/map.js`) berada di `zIndex: 1.8`, opacity 0,62:
  di atas buffer jalan, di bawah batas kelurahan dan pin UMKM. Vertikal: `0,16` buffer
  < `1,8` potensi < `2` batas < `4` jalan < `5` UMKM.
- Warna per `kelas_potensi`: Sedang `#2F7F6B`, Rendah `#9CC7B7`, Tidak Ada Data
  `#E8DFCB` (konstanta `POTENSI_KELAS` di `src/lib/geo.js`). Hover menebalkan garis
  tepi (`#12594A`).
- Klik wilayah saat choropleth aktif membuka popup skor (bukan langsung menyaring):
  nama kelurahan/kecamatan, badge kelas, skor /100, jumlah UMKM, rata-rata omzet,
  rasio digital, jarak ke jalan utama, dan tombol **Tampilkan N usaha** yang memanggil
  filter kelurahan yang sudah ada. Kelurahan tanpa sampel menampilkan “Belum ada
  sampel UMKM” tanpa tombol.
- Tooltip hover batas kelurahan ikut menampilkan kelas dan skor bila layer aktif.
- Legenda peta mendapat grup **Potensi UMKM** (`#legendPotensi`) berisi tiga swatch
  beserta jumlah kelurahan; grup ikut disembunyikan saat centang dimatikan.

## 2. Ringkasan di Insight

Kartu lebar **Potensi UMKM per kelurahan** (setelah “Sebaran per kelurahan”) memuat:
distribusi tiga kelas dengan bar dan jumlah, catatan rumus (0,40 jumlah + 0,35 omzet
+ 0,25 rasio digital, min–max antar kelurahan berdata) serta penegasan bahwa 70
kelurahan tanpa sampel berkelas “Tidak Ada Data”, dan lima skor tertinggi
(Umban Sari 43,4; Sialangmunggu 35,0; Rintis 30,9; Lembah Sari 27,7; Limbungan Baru
26,5) sebagai tombol `data-kel-filter` yang membuka daftar usaha kelurahan tersebut.

## 3. Verifikasi

- `vite build` exit 0 (`dist/assets/index-*.js` 641 kB, css 57,1 kB).
- Chrome headless 1440×900: legenda membaca 2/11/70; klik poligon Umban Sari membuka
  popup skor 43,4 (badge Sedang, 10 UMKM, Rp2,8jt/bln, digital 10%, jalan 800 m);
  tombol popup menyaring 10 usaha (`?kel=Umban+Sari`) dan toast menyebut kelurahan
  yang benar; centang dimatikan menyembunyikan layer, popup, dan grup legenda.
- Halaman Insight menampilkan kartu dengan 13 kelurahan berdata dan lima skor tertinggi.

### Berkas yang berubah

`index.html`, `src/main.js`, `src/map.js`, `src/lib/geo.js`, `src/ui/explore.js`,
`src/ui/insight.js`, `src/styles/map.css`, `src/styles/pages.css`.
