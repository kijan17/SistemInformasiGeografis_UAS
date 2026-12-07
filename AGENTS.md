# AGENTS.md — Sekitar (SIG UMKM Pekanbaru)

Panduan kerja untuk programmer dan agen otomatis. Baca ini sebelum mengubah apa pun.

## Apa proyek ini

SPA tanpa framework untuk memetakan 30 UMKM Pekanbaru: halaman Home (maket 3D
Pekanbaru dengan Three.js + GSAP), halaman Jelajah (peta OpenLayers, filter, panel
detail), halaman Insight (agregat), dan halaman Tentang (metode + kredit data).
Bahasa antarmuka **Indonesia**. Tidak ada backend: data dibaca dari `public/data/`
(Supabase opsional bila `.env` diisi).

## Perintah

| Perintah | Kegunaan |
| --- | --- |
| `npm install` | Pasang dependensi (sekali) |
| `npm run dev` | Server dev di `http://127.0.0.1:5173` |
| `npm run build` | Bundel produksi ke `dist/` |
| `npm run lint:tokens` | Gagal bila CSS fitur memuat warna mentah (hex/rgb/hsl) |
| `npm run smoke` | Uji alur utama di Chrome headless (desktop + seluler) |
| `npm run preview` | Cek hasil build di `http://127.0.0.1:4173` |
| `npm run etl` | Bangun ulang `public/data/*` dari `data/raw/` (Python stdlib) |
| `npm run seed` | Isi Supabase dari GeoJSON (butuh kunci service role) |
| `npm run fix-coords` | Perbaiki koordinat survey yang kehilangan titik desimal |

Verifikasi minimal setelah mengubah kode: `npm run build` harus exit 0, lalu
`npm run smoke`. Perintah smoke menyalakan server dev sendiri bila belum jalan,
memeriksa 15 alur (jelajah, detail, insight, tentang, filter, pencarian, panel
bawah), dan gagal bila ada error konsol atau warna mentah di CSS.

## Struktur

```
sig-apps/
├── index.html                 # Markup shell: topbar, panel, peta, dialog, detail
├── src/
│   ├── app/                   # Orkestrasi: state bersama, aksi, event, boot
│   │   ├── main.js            # Entry tipis: impor CSS → loadData → render pertama
│   │   ├── store.js           # `app` + `els`: elemen DOM dan state bersama
│   │   ├── data.js            # fetch GeoJSON + fallback Supabase
│   │   ├── render.js          # state → chip, kartu, panel detail, reset filter
│   │   ├── router.js          # setView/applyView, tautan `?…`, ukuran peta
│   │   ├── actions.js         # buka usaha, sorot kelurahan, tutup detail, cari
│   │   ├── filters.js         # dialog filter + daftar kelurahan
│   │   ├── geolocate.js       # izin lokasi + penerapan radius
│   │   ├── map-init.js        # ciptakan peta + semua callback peta
│   │   ├── sheet.js           # panel bawah seluler (peek/half/full)
│   │   ├── events.js          # seluruh pemasangan event DOM
│   │   ├── toast.js           # notifikasi + clipboard
│   │   └── origin.js          # titik asal jarak (sessionStorage)
│   ├── views/                 # Render per halaman (fungsi murni → HTML string/DOM)
│   │   ├── explore.js         # chip, kartu hasil, filter aktif, legenda, skeleton
│   │   ├── detail.js          # panel detail usaha
│   │   ├── insight.js         # kartu statistik, grafik, choropleth
│   │   └── about.js           # metode, sumber data, kredit
│   ├── core/                  # Layanan aplikasi (bukan tampilan)
│   │   ├── state.js           # state URL, filter, jarak, URL builder
│   │   ├── home-scene.js      # Three.js + GSAP: maket 3D Home (lazy chunk)
│   │   ├── map.js             # OpenLayers: layer, style, hover, popup, fit
│   │   └── motion.js          # GSAP: transisi view, Flip, count-up (chunk terpisah)
│   ├── lib/                   # Utilitas murni tanpa state
│   │   ├── format.js          # rupiah, angka, tanggal, escapeHtml
│   │   ├── geo.js             # haversine, bbox, tier, warna potensi
│   │   ├── icons.js           # ikon SVG + label/warna kategori
│   │   ├── viewport.js        # breakpoint seluler untuk JavaScript
│   │   └── supabase.js        # klien opsional + pemetaan baris → item
│   └── styles/
│       ├── tokens.css         # SATU-SATUNYA sumber warna/ukuran/gerak
│       ├── base.css           # reset, tipografi, kontrol dasar
│       ├── app.css            # topbar, panel, kartu, dialog, detail, toast
│       ├── home.css           # halaman Home (maket 3D + topbar adaptif)
│       ├── map.css            # tampilan peta, kontrol, legenda, tooltip
│       └── pages.css          # halaman Insight dan Tentang
├── public/data/               # Aset runtime: umkm, batas, jalan, buffer, potensi, meta
├── data/raw/                  # Data mentah: GIS.xlsx, BIG, Overpass, referensi survei
├── tools/                     # ETL/fetch Python, shots.mjs, check-tokens.mjs
├── supabase/schema.sql        # Skema tabel + RLS
└── docs/                      # Penelitian, laporan validasi, token, tangkapan layar
```

## Alur data

1. `data/raw/` → `npm run etl` → `public/data/*.geojson` + `meta.json`.
2. `src/app/main.js` mengambil `meta.json`, `umkm.geojson`, batas kelurahan, dan
   layer opsional (jalan, buffer, potensi) lewat `fetch`.
3. Bila `VITE_SUPABASE_URL` + anon key ada, baris Supabase dipakai; kalau gagal
   atau kosong, GeoJSON lokal jadi fallback. Jangan menghapus fallback ini.
4. State disimpan di URL (`?view=`, `?q=`, `?kat=`, `?kel=`, `?usaha=`), sehingga
   tampilan bisa dibagikan dan tombol Back bekerja.

## Konvensi

- **ES modules, tanpa framework.** Jangan menambah React/Vue/Tailwind tanpa diminta.
- **Satu arah impor:** `app` → `views`/`core` → `lib`. `lib` tidak boleh mengimpor
  `core`, `views`, atau `app`.
- **Tampilan vs logika:** `views/*` hanya membangun markup; keputusan filter, peta,
  dan URL tinggal di `core/*` dan `app/main.js`.
- **CSS hanya memakai token** dari `src/styles/tokens.css`. Tidak ada hex/rgb/hsl
  mentah di file CSS lain — transparansi memakai `color-mix(in srgb, var(--token) N%,
  transparent)`. Kalau butuh warna baru, tambahkan token semantik lebih dulu, lalu
  jalankan `npm run lint:tokens`.
- **Animasi lewat `core/motion.js`** dan wajib menghormati
  `prefers-reduced-motion: reduce`. Durasi UI masuk ≤ 320 ms, keluar ≤ 150 ms.
  Pengecualian terdokumentasi: adegan maket 3D Home (`core/home-scene.js`) memakai
  durasi spasial 0,4–1,4 dtk dan berhenti total saat `prefers-reduced-motion: reduce`.
- **Teks UI berbahasa Indonesia**, kalimat pendek, sapaan netral.
- **Aksesibilitas:** setiap kontrol punya label; ikon dekoratif `aria-hidden`;
  hasil pencarian diumumkan lewat `aria-live`; jangan menghapus `skip-link`.
- **Privasi data:** omzet ditampilkan sebagai tier, bukan angka mentah, kecuali
  pengguna menekan "Lihat angka" di panel detail.

## Di mana mengubah apa

| Kebutuhan | Berkas |
| --- | --- |
| Warna, ukuran, bayangan, durasi | `src/styles/tokens.css` |
| Markup shell / tombol baru | `index.html` + `src/styles/app.css` |
| Aturan filter atau parameter URL | `src/core/state.js` |
| Gaya titik, layer, popup peta | `src/core/map.js` + `src/styles/map.css` |
| Isi kartu hasil / chip / legenda | `src/views/explore.js` |
| Halaman Insight | `src/views/insight.js` + `src/styles/pages.css` |
| Animasi | `src/core/motion.js` |
| Data dan agregat | `tools/etl.py` lalu `public/data/` |
| Perpindahan view / tautan `?…` | `src/app/router.js` |
| Event DOM baru (klik, keyboard) | `src/app/events.js` |
| Pemuatan data / fallback Supabase | `src/app/data.js` |
| State bersama antar-modul | `src/app/store.js` |

## Jangan

- Jangan mengubah nama berkas di `public/data/` — path-nya dipakai `main.js`.
- Jangan menaruh kunci Supabase service role di kode browser atau di `.env` yang
  di-commit. Hanya `VITE_*` yang boleh sampai ke klien.
- Jangan menghapus `dist/` dari `.gitignore`, dan jangan commit hasil build.
- Jangan menambah dependensi untuk hal yang bisa diselesaikan CSS atau SVG.
- Jangan menambah halaman baru tanpa memperbarui `views`, `state.js` (`VIEWS`),
  nav di `index.html`, dan dokumentasi ini.
