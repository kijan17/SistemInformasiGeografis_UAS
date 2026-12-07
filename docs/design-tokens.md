# Design Token — Sekitar

Sumber tunggal: **`src/styles/tokens.css`**. Dokumen ini menjelaskan isinya; kalau
keduanya berbeda, `tokens.css` yang benar.

## Prinsip

- **Hanya yang dipakai.** Token ditambahkan saat ada pemakaian pertama, bukan
  sebagai cadangan. Skala spekulatif (spasi, ikon, tinggi kontrol, z-index UI)
  sengaja dihapus supaya file ini tidak menjadi janji palsu.
- **Tiga lapisan.** Primitif (palet) → semantik (peran) → konteks (kategori).
- **Tanpa warna mentah** di `base.css`, `app.css`, `map.css`, `pages.css`.
  Transparansi memakai `color-mix()`. Dijaga oleh `npm run lint:tokens`.

## Warna

### Primitif

| Kelompok | Token | Nilai |
| --- | --- | --- |
| Kertas | `--paper-50` … `--paper-600` | `#ffffff` → `#d6ccba` |
| Tinta | `--ink-900`, `--ink-700`, `--ink-500`, `--ink-400` | `#16211b` → `#98a29b` |
| Hijau pandan | `--green-700`, `--green-600`, `--green-100`, `--green-50` | `#0b4438` … `#f0f7f3` |
| Marigold | `--amber-900`, `--amber-600`, `--amber-100` | `#4a2c00`, `#f2a63b`, `#fdf1da` |
| Tanah | `--clay-600`, `--clay-100` | merah tanah untuk kesalahan |

Primitif hanya dipakai oleh token semantik; komponen memakai lapisan semantik.

### Semantik

| Token | Peran |
| --- | --- |
| `--bg`, `--bg-deep` | Latar halaman dan latar dalam |
| `--surface`, `--surface-2`, `--surface-3` | Kartu, panel, isian |
| `--surface-warm` | Panel putih hangat di atas kertas |
| `--ink`, `--ink-2` | Teks utama dan teks sekunder kuat |
| `--muted`, `--faint` | Teks penjelas dan teks nonaktif |
| `--line`, `--line-strong` | Garis pemisah dan batas kontrol |
| `--brand`, `--brand-strong` | Aksi utama, tautan aktif |
| `--brand-soft`, `--brand-tint` | Latar chip dan sorotan lembut |
| `--brand-light` | Garis peta dan choropleth |
| `--accent`, `--accent-soft`, `--accent-ink` | Penanda penting dan label di atasnya |
| `--danger`, `--danger-soft` | Kesalahan dan tindakan merusak |
| `--success` | Konfirmasi dan status berhasil |
| `--map-canvas` | Latar kanvas peta sebelum ubin termuat |

### Kategori

`--cat` dan `--cat-soft` diisi otomatis oleh `[data-cat="…"]`, jadi satu komponen
cukup menulis `color: var(--cat)`: `kuliner`, `retail`, `jasa`, `sembako`, `galon`.
Tanpa atribut, nilainya jatuh ke `--brand`.

## Tipografi

| Kelompok | Token |
| --- | --- |
| Keluarga | `--font` (Plus Jakarta Sans), `--font-display` (Fraunces) |
| Ukuran UI | `--fs-2xs` 10, `--fs-xs` 11, `--fs-sm` 12, `--fs-base` 13.5, `--fs-md` 15, `--fs-lg` 17, `--fs-xl` 21 |
| Ukuran judul | ditulis langsung sebagai `clamp()` di `pages.css` (31–48 px dan 32–50 px) karena tiap heading punya rentang sendiri |

Berat, tinggi baris, dan spasi huruf ditulis langsung di CSS karena setiap
komponen memakai kombinasi yang berbeda.

## Radius dan elevasi

- Radius `--r-xs` 8, `--r-sm` 10, `--r-md` 14, `--r-lg` 18, `--r-xl` 24,
  `--r-pill` 999.
- `--shadow-sm` kartu diam, `--shadow-md` kartu terangkat/tooltip,
  `--shadow-lg` dialog dan panel detail, `--shadow-sheet` bottom sheet.

## Gerak

| Token | Nilai | Pakai untuk |
| --- | --- | --- |
| `--t-fast` | 140 ms | Hover dan keluar |
| `--t-base` | 200 ms | Perubahan kecil |
| `--t-slow` | 320 ms | Masuk dan transisi view |
| `--ease` | `cubic-bezier(.22,.8,.24,1)` | Gerak standar |
| `--ease-out` | `cubic-bezier(.16,1,.3,1)` | Gerak masuk |

Semua gerak berhenti saat `prefers-reduced-motion: reduce`; batas durasi juga
tertulis di `src/core/motion.js`.

## Tata letak

`--header-h` 64 (58 di ≤ 880 px), `--panel-w` 408 (372 di ≤ 1180 px),
`--detail-w` 430 (400 di ≤ 1180 px).

Batas 880 px dipakai bersama oleh media query CSS dan `src/lib/viewport.js`.
Karena media query tidak bisa membaca `var()`, angkanya ditulis di kedua tempat.

## Transparansi

Warna transparan ditulis sebagai campuran token:

```css
box-shadow: 0 6px 16px -8px color-mix(in srgb, var(--brand) 70%, transparent);
```

Angka persen adalah alpha × 100 (0,09 → 9%).

## Menambah token

1. Tulis dulu pemakaiannya, lalu tambahkan token yang dibutuhkan — jangan
   menambah skala untuk kemungkinan masa depan.
2. Beri nama peran di lapisan semantik (`--warning`, bukan `--orange`).
3. Jalankan `npm run lint:tokens`.

Warna peta dan ikon di `src/lib/icons.js` serta `src/core/map.js` masih berupa hex
di JavaScript karena dipakai OpenLayers. Kalau salah satunya diubah, ubah juga
token kategori di `tokens.css` agar peta, chip, dan kartu tetap sewarna.
