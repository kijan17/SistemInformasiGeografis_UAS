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

---

# Pembaruan 4 — Fokus Kelurahan dari Insight

Diperbarui: 2 Desember 2026

## Masalah

Klik kelurahan di kartu Insight sudah menyaring daftar usaha, tetapi peta Jelajah
kembali ke view sebelumnya. Penyebabnya: `applyAndRender({ fit: true })` memanggil
`fitItems` saat section Jelajah masih `hidden` (ukuran peta 0), lalu view lama
dipulihkan/dipertahankan. Poligon kecil di mini-choropleth juga bisa tertutup
poligon tetangga sehingga klik areanya gagal.

## Perbaikan

- `pendingMapFit` di `src/main.js` menunda fit sampai section Jelajah terlihat dan
  `map.updateSize()` sudah dijalankan.
- `focusKelurahan(name)` menjadi satu jalur untuk kartu **Sebaran per kelurahan**
  (poligon + label), **Kelurahan terbanyak**, dan **Skor tertinggi**: menyaring
  usaha, berpindah ke Jelajah, lalu memperbesar ke extent poligon kelurahan.
- `fitKelurahan` baru di `src/map.js` memakai extent geometri batas kelurahan
  (bukan hanya titik UMKM), dengan padding desktop/mobile dan `maxZoom` 14,8.
- Kelurahan terpilih diberi garis tepi tebal (`setSelectedKelurahan`) agar area yang
  dituju terlihat jelas.
- Label mini-choropleth dibungkus `<g class="choropleth__place">` dengan kotak klik
  transparan, sehingga kelurahan kecil tetap bisa diklik; hover/fokus memberi latar
  tipis. Baris daftar mendapat chevron sebagai penanda aksi.
- Kelurahan tanpa sampel UMKM: peta tetap diarahkan ke wilayahnya, filter kelurahan
  tidak dipaksakan (menghindari daftar kosong dan select kosong).

## Verifikasi

Chrome headless 1440×950, mulai dari Insight dengan view lama 0,6; 101,5:

| Target klik | Kelurahan | Pusat peta | Hasil |
| --- | --- | --- | --- |
| Poligon/area | Umban Sari | 0,58007; 101,41522 | 10 usaha, chip aktif |
| Label mini-map | Rintis | 0,53048; 101,45342 | 2 usaha, chip aktif |
| Baris Kelurahan terbanyak | Sidomulyo Timur | 0,47255; 101,43625 | 4 usaha, chip aktif |
| Baris Skor tertinggi | Sialangmunggu | 0,44926; 101,39624 | 1 usaha, chip aktif |

Pusat peta sama dengan centroid poligon (selisih 0,00000), bukan view lama; tidak
ada `pageerror`. `vite build` exit 0.

### Berkas yang berubah

`src/main.js`, `src/map.js`, `src/ui/insight.js`, `src/styles/pages.css`.

---

# Pembaruan 5 — Zoom Roda Mouse yang Mulus

Diperbarui: 2 Desember 2026

## Masalah

Zoom in/out dengan roda mouse terasa patah-patah. Handler `map.on("wheel")` memanggil
`view.cancelAnimations()` pada setiap event wheel, padahal `MouseWheelZoom` OpenLayers
sedang menganimasikan zoom 250 ms. Animasi dibatalkan di tengah jalan, lalu dimulai
lagi dari resolusi saat itu, sehingga gerakan melompat.

## Perbaikan

- `src/map.js`: hapus pembatalan animasi pada event `wheel`; pembatalan saat
  `pointerdrag` tetap dipertahankan agar flyTo berhenti ketika peta digeser.
- `MouseWheelZoom` dibiarkan mengelola animasinya sendiri (termasuk pembatalan
  animasi lama saat zoom baru dimulai).

## Verifikasi

Chrome headless 1440×900, 14 event wheel berjarak 50 ms, zoom disampel tiap 16 ms:

| Metrik | Sebelum | Sesudah |
| --- | --- | --- |
| Frame zoom berubah | 34 | 90 |
| Lompatan > 0,12 level | 3 | 0 |
| Langkah terbesar | 0,390 | 0,071 |
| Arah berbalik | 0 | 0 |

Uji fungsional tanpa hook debug: 5 wheel masuk → `z` 14,64; 2 wheel keluar → `z`
13,84; tidak ada `pageerror`. `vite build` exit 0.

### Berkas yang berubah

`src/map.js`, `PERUBAHAN.md`.

---

# Pembaruan 6 — Tombol Zoom & FlyTo Bebas Bentrok

Diperbarui: 2 Desember 2026

## Masalah

Setelah pembatalan animasi wheel dihapus, animasi kamera lain perlu diperiksa.
Klik tombol + beruntun memulai beberapa animasi `View` sekaligus; OpenLayers
menyimpan tiap animasi sebagai seri terpisah dan semuanya menulis
`targetResolution_`, sehingga zoom melompat (0,59 level dalam satu frame).
FlyTo ke usaha juga tersendat: animasi peta berjalan bersamaan dengan drawer detail
yang masuk, memicu jeda frame ~200 ms lalu lompatan ~2 level zoom.

## Perbaikan

- `src/map.js`: helper `animateView()` membatalkan animasi kamera yang berjalan
  sebelum memulai animasi baru. Dipakai oleh `zoomBy`, `flyTo`, `flyToItem`,
  `fitItems`, `fitKelurahan`, dan `fitAll`; `restoreView` juga membatalkan animasi.
- `src/main.js`: `flyToItemAfterOpen()` menjadwalkan flyTo 360 ms setelah drawer
  detail dibuka (150 ms saat `prefers-reduced-motion`), supaya animasi peta tidak
  berebut frame dengan transisi drawer. Bila drawer sudah terbuka (pilih usaha lain
  dari panel), flyTo langsung dijalankan. Timer dibatalkan saat detail ditutup.

## Verifikasi

Chrome headless 1440×900, GPU NVIDIA GTX 1650, halaman dihangatkan lebih dulu:

| Skenario | Langkah zoom terbesar | Catatan |
| --- | --- | --- |
| Tombol + 3× (250 ms) | 0,133 | mulus, berakhir 14,87 |
| Tombol − 2× (120 ms) | 0,172 | mulus, kembali 13,28 |
| Wheel lalu tombol + | 0,131 | mulus, berakhir 14,09 |
| FlyTo dari kartu | 0,111 | berakhir tepat di usaha, z 16 |
| FlyTo lalu wheel | 0,065 | wheel tetap bekerja, z 16,38 |

Sebelum perbaikan, klik + beruntun mencapai 0,593 level/frame dan flyTo 2,096
level/frame disertai jeda ~200 ms. Semua skenario berakhir dengan animasi berhenti
(`getAnimating()` false), URL menyimpan koordinat usaha yang benar, dan tidak ada
`pageerror`. `vite build` exit 0.

### Berkas yang berubah

`src/map.js`, `src/main.js`, `PERUBAHAN.md`.

---

# Pembaruan 7 — Seluruh Kelurahan Tampil di Peta

Diperbarui: 2 Desember 2026

## Masalah

Data batas memang memuat 83 kelurahan, tetapi dua tampilan memotongnya:

- Peta Jelajah saat pertama dibuka memakai `fitAll()` dengan extent 30 titik UMKM
  (zoom ~12,7), sehingga sebagian kelurahan di pinggir kota berada di luar viewport.
- Kartu **Sebaran per kelurahan** memakai viewBox yang difokuskan ke 13 kelurahan
  berdata; 5 poligon jatuh di luar viewBox dan sisanya tampak terpotong.

## Perbaikan

- `src/map.js`: `fitAll()` memakai extent seluruh layer batas kelurahan (fallback ke
  extent UMKM bila batas tidak tersedia), jadi tampilan awal Jelajah memuat 83
  kelurahan.
- `src/ui/insight.js`: viewBox choropleth dihitung dari extent seluruh batas dengan
  padding 14 dan rasio 1,28; tidak ada lagi pemotongan ke area berdata.
- Kartu menampilkan tag dinamis **83 kelurahan** dan catatan bahwa 13 di antaranya
  punya sampel UMKM, agar cakupan data jelas.

## Verifikasi

Chrome headless 1440×950:

- Jelajah: viewport awal `z=11,86`, pusat 0,5557; 101,46417; seluruh **83/83**
  poligon kelurahan beririsan dengan viewport.
- Insight: **83 path** `choropleth__area`, **0** di luar viewBox
  (`viewBox 54,9 6 650,2 508`), tag "83 kelurahan", catatan 13 kelurahan berdata.
- Regresi: klik Umban Sari dari kartu tetap membuka Jelajah pada `z=14,41` dengan
  10 usaha; filter kategori tetap berjalan; tidak ada `pageerror`.

### Berkas yang berubah

`src/map.js`, `src/ui/insight.js`, `PERUBAHAN.md`.

---

## 4 Desember 2026 — Perapian struktur, design token, dan pembersihan

Cakupan: struktur folder, dokumentasi, dan token desain. Tidak ada perubahan perilaku
aplikasi dan tidak ada dependensi baru.

### Struktur baru

| Sebelum | Sesudah |
| --- | --- |
| `src/main.js` | `src/app/main.js` |
| `src/ui/` | `src/views/` |
| `src/state.js`, `src/map.js`, `src/motion.js` | `src/core/` |
| `sig-apps.md` | `docs/penelitian.md` |
| `design/screenshots/` | `docs/screenshots/` |

Arah impor sekarang satu arah: `app` → `views`/`core` → `lib`. Semua impor relatif
diperbarui; `index.html` menunjuk `/src/app/main.js`.

Dokumen baru:

- `AGENTS.md` — peta proyek, perintah, alur data, konvensi, dan larangan.
- `docs/design-tokens.md` — penjelasan tiap kelompok token dan aturan pemakaian.

### Design token

`src/styles/tokens.css` ditulis ulang menjadi tiga lapisan (primitif, semantik,
konteks) dan dilengkapi:

- tipografi: keluarga, berat 400–800, skala 10–46 px + `--fs-display`, tinggi baris,
  spasi huruf, `--measure`;
- spasi `--sp-0`–`--sp-11`, radius, ketebalan garis, cincin fokus;
- elevasi `--shadow-*`, gerak `--t-*` + `--ease-in-out`/`--ease-spring`, `--lift`;
- ikon `--icon-*`, kontrol `--ctl-h-*`;
- tata letak (`--content-max`), breakpoint `--bp-*`, opasitas `--op-*`;
- urutan layer peta `--z-layer-*` dan tumpukan UI `--z-*`.

Nama token lama dipertahankan agar seluruh CSS tetap berjalan; tidak ada nilai warna
yang berubah.

### Dihapus

- `tools/_probe.mjs`, `_probe2.mjs`, `_probe3.mjs` — skrip probe sekali pakai.
- `tools/_zoom-flyto.png` — tangkapan layar pengujian.
- `tools/__pycache__/` — cache Python.
- `dist/` — hasil build lama (dibuat ulang oleh `npm run build`).

Di luar proyek: folder prototipe header `proto-header/` dihapus atas permintaan.

### Verifikasi

- `npm run build` exit 0: `index-CRjwbWwy.js` 642,85 kB (182,54 kB gzip),
  `motion-Pd78OSjE.js` 105,30 kB (40,31 kB gzip), CSS 59,83 kB (12,38 kB gzip).
- Dev server `http://127.0.0.1:5173`: 30 kartu usaha, peta 30 titik, legenda
  potensi 2/11/70, ubin ArcGIS 200, tanpa `pageerror`.
- Token terbaca di peramban: `--brand` `#12594a`, `--ink` `#16211b`, latar panel
  `#faf7f1`.

---

## 4 Desember 2026 — Warna lewat token + `main.js` dipecah per area

Cakupan: kebersihan warna CSS dan struktur `src/app/`. Tidak ada perubahan perilaku
yang disengaja; seluruh alur diuji ulang.

### Warna CSS

Sebelumnya empat file CSS fitur masih menyimpan 20 hex dan 42 `rgba()` mentah,
padahal `AGENTS.md` dan `docs/design-tokens.md` mengklaim sebaliknya. Sekarang:

- 20 hex diganti token: `--surface`, `--surface-warm`, `--brand-soft-hover`,
  `--brand-light`, `--bg-soft`, `--bg-deep`, `--line-mid`, `--map-canvas`.
- 42 `rgba()` diganti `color-mix(in srgb, var(--token) N%, transparent)`, dengan
  N = alpha × 100 sehingga nilai visual tidak berubah.
- Token baru ditambahkan ke `tokens.css`: `--surface-warm`, `--bg-soft`,
  `--brand-soft-hover`, `--brand-light`, `--line-mid`, `--map-canvas`.
- `tools/check-tokens.mjs` + `npm run lint:tokens` menjaga aturan ini; perintah
  gagal bila ada hex/rgb/hsl mentah di `base.css`, `app.css`, `map.css`, `pages.css`.

### Struktur `src/app/`

`src/app/main.js` turun dari 1.227 baris menjadi 96 baris, dipecah menjadi:

| Berkas | Baris | Isi |
| --- | --- | --- |
| `main.js` | 96 | Entry: impor CSS, `loadData`, render pertama |
| `store.js` | 105 | `app` + `els`: state bersama dan elemen DOM |
| `data.js` | 63 | Fetch GeoJSON + fallback Supabase |
| `render.js` | 213 | Chip, kartu, panel detail, reset/lepas filter |
| `router.js` | 117 | `setView`/`applyView`, tautan `?…`, ukuran peta |
| `actions.js` | 101 | Buka usaha, sorot kelurahan, tutup detail, cari |
| `filters.js` | 79 | Dialog filter + daftar kelurahan |
| `geolocate.js` | 99 | Izin lokasi + penerapan radius |
| `map-init.js` | 56 | Pembuatan peta + semua callback |
| `sheet.js` | 37 | Panel bawah seluler |
| `events.js` | 344 | Seluruh pemasangan event DOM |
| `toast.js` | 42 | Notifikasi + clipboard |
| `origin.js` | 41 | Titik asal jarak (sessionStorage) |

Ditambah `src/lib/viewport.js` (breakpoint seluler untuk JavaScript). Arah impor
tetap satu arah: `app` → `views`/`core` → `lib`, tanpa impor melingkar.

### Verifikasi

- `npm run build` exit 0: `index-Bf3o7z3W.js` 644,75 kB (184,10 kB gzip),
  `motion-Pd78OSjE.js` 105,30 kB, CSS 61,97 kB (12,53 kB gzip).
- `npm run lint:tokens`: bersih.
- Chrome headless 1440×900 dan 390×844, 15 pemeriksaan lolos tanpa `pageerror`:
  30 kartu, detail buka/tutup (`?usaha=`), nav Insight (judul + poligon),
  nav Tentang, filter kuliner 14 usaha, pencarian "burger", panel bawah
  peek→half→full, offset peta, detail mobile.

---

## 4 Desember 2026 — Tinjauan ulang: penyederhanaan + `npm run smoke`

Cakupan: membersihkan sisa berlebihan dari pemecahan modul dan penulisan token
sebelumnya, lalu menjadikan pemeriksaan alur sebagai perintah tetap.

### Kode yang disederhanakan

- `store.js` tidak lagi mengekspor `els` terpisah — satu jalan akses saja: `app.els`.
- `router.js`: `applyView` dan `ensureMapVisible` jadi fungsi internal; yang diekspor
  hanya `setView` dan `navigateHref`.
- `render.js`: `updateOriginNote` dan `updateSelectedCard` jadi internal.
- `lib/viewport.js`: `MOBILE_QUERY` internal dan `onMobileChange` tidak lagi
  mengembalikan fungsi pembersih yang tidak pernah dipakai.

### Token yang dipangkas

File token sebelumnya memuat banyak skala yang tidak dikonsumsi apa pun. Sekarang
**setiap token yang didefinisikan dipakai** (diverifikasi dengan membandingkan
`var(--…)` di CSS terhadap definisi di `tokens.css`):

- Dihapus: `--sp-0…11`, `--fw-*`, `--lh-*`, `--ls-*`, `--measure`, `--bw*`,
  `--shadow-focus`, `--lift`, `--t-instant`, `--t-slower`, `--ease-in-out`,
  `--ease-spring`, `--icon-*`, `--ctl-h-*`, `--bp-*`, `--op-*`, `--z-*`,
  `--map-point*`, `--map-halo`, `--map-*-width`, `--map-potensi-opacity`,
  `--map-buffer-opacity`, `--content-max`, `--fs-2xl`, `--fs-3xl`, `--fs-4xl`,
  `--fs-display`.
- Token sekali pakai yang menduplikasi semantik terdekat digabung:
  `--brand-soft-hover` → `--brand-soft`, `--line-mid` → `--line-strong`,
  `--bg-soft` → `--bg`.
- **Perbaikan:** `--success` (dan primitif `--leaf-600`) sempat ikut terhapus padahal
  dipakai `pages.css:64`; sudah dikembalikan. Audit silang token-lawan-pemakaian
  kini bersih: tidak ada `var()` tanpa definisi selain variabel runtime
  (`--sheet-offset`, `--kelas-color`).

Dampak visual kecil dan disengaja: hover tombol lembut memakai `--brand-soft`,
garis choropleth memakai `--line-strong`, dan gradien latar Insight mulai dari `--bg`.

### `npm run smoke`

`tools/smoke.mjs`: menjalankan `check-tokens`, menyalakan server dev sendiri bila
belum berjalan (dan mematikannya lagi), lalu 16 pemeriksaan di Chrome headless:

- desktop 1440×900: 30 kartu, view explore, detail buka/tutup + `?usaha=`, nav
  Insight (judul + choropleth), nav Tentang, filter kuliner 14 usaha, peta terpasang,
  pencarian "burger";
- seluler 390×844: panel bawah peek→half→full, `--sheet-offset` terisi, detail terbuka;
- gagal bila ada error konsol atau `pageerror`.

### Verifikasi

- `npm run build` exit 0: `index-jcPnrmOK.js` 644,70 kB (184,09 kB gzip),
  CSS `index--C4Q2Erd.css` 60,55 kB (11,92 kB gzip — turun 1,4 kB dari pemangkasan).
- `npm run smoke` 16/16 lolos, diuji dua kali: dengan server yang sudah jalan, dan
  dari keadaan server mati (perintah menyalakannya sendiri lalu membersihkannya).
