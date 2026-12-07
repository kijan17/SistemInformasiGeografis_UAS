import { icon } from "../lib/icons.js";
import { compactRupiah, dateID, escapeHtml, number } from "../lib/format.js";

const SPATIAL_LAYERS = [
  ["Titik (Point)", "umkm.geojson", "30 titik", "Lokasi UMKM Pekanbaru, dikelompokkan saat peta diperkecil."],
  ["Garis (Polyline)", "jalan-utama.geojson", "645 ruas", "Jaringan jalan utama dari OpenStreetMap."],
  ["Area (Polygon)", "pekanbaru-kelurahan.geojson", "83 area", "Batas kelurahan resmi BIG 2022 di 15 kecamatan."],
  ["Hasil analisis (Buffer)", "buffer-aksesibilitas.geojson", "1.010 area", "Zona jangkauan 250 meter di kiri dan kanan jalan utama."],
  ["Hasil analisis (Potensi)", "analisis-potensi-umkm.geojson", "83 area", "Skor potensi UMKM per kelurahan dari 0 sampai 100."],
];

const TECH_SPECS = [
  [
    "Three.js",
    "Maket 3D Home",
    "Merender 83 poligon kelurahan Pekanbaru secara 3D, mengatur tinggi blok sesuai kepadatan UMKM, pin kategori, orbit/zoom/pan kamera, serta efek burung 3D dan cincin radar.",
  ],
  [
    "OpenLayers",
    "Peta 2D Jelajah",
    "Menjalankan peta interaktif dengan pilihan basemap terang dan citra satelit, pengelompokan titik (cluster), 5 layer vektor GeoJSON, popup skor potensi, dan kontrol zoom/reset.",
  ],
  [
    "GSAP",
    "Animasi & transisi",
    "Mengatur transisi antarhalaman, animasi masuk kartu dan grafik Insight, efek perpindahan kartu daftar (FLIP), dan hitung angka otomatis dengan dukungan prefers-reduced-motion.",
  ],
  [
    "Canvas 2D & SVG",
    "Topografi & grafik",
    "Kanvas 2D dipakai untuk garis kontur topografi interaktif di latar Home; SVG kustom dipakai untuk choropleth 83 kelurahan, donut marketplace, dan scatter plot skala log di Insight.",
  ],
  [
    "Vanilla JS + Vite",
    "Arsitektur aplikasi",
    "Dibangun memakai JavaScript ES Modules murni tanpa framework berat (tanpa React/Vue/Tailwind), dibundel dengan Vite dan sistem design tokens CSS agar ringan dan cepat dimuat.",
  ],
  [
    "Supabase & GeoJSON",
    "Database & API data",
    "Mengambil data UMKM lewat REST API Supabase (PostgreSQL) menggunakan @supabase/supabase-js dengan aturan baca publik, serta fallback otomatis ke GeoJSON lokal jika API tidak aktif.",
  ],
  [
    "Python ETL & Playwright",
    "Olah data & pengujian",
    "Skrip Python memproses survei GIS.xlsx, memvalidasi koordinat terhadap batas resmi BIG 2022, dan menghitung skor potensi; Playwright menguji 27 skenario antarmuka desktop dan mobile.",
  ],
];

const FIELDS = [
  ["ID", "ID survei", "P01–P30, unik per usaha."],
  ["Title", "Nama usaha", "Ditampilkan apa adanya; spasi berlebih dibersihkan."],
  ["Date Created", "Tanggal dicatat", "Tanggal digitalisasi/survei, bukan tanggal usaha berdiri."],
  ["Latitude / Longitude", "Koordinat", "Direkonstruksi dari angka tanpa desimal, lalu divalidasi."],
  ["Northing / Easting", "UTM zona 47N", "Dihitung ulang dari koordinat titik (EPSG:32647), galat < 1 m."],
  ["Elevation", "Elevasi", "Dikonversi ke meter; hanya pelengkap data spasial."],
  ["Digitalisasi", "Status digitalisasi", "0/1; ditampilkan sebagai “sudah/belum terdata”."],
  ["Jenis", "Kategori asli", "Label mentah disimpan sebagai konteks."],
  ["Jumlah pekerja", "Pekerja", "Dua baris kosong ditampilkan sebagai “Belum diisi”."],
  ["Lama usaha", "Lama usaha", "Dalam tahun, dihitung dari data survei."],
  ["Marketplace", "Marketplace", "0/1; badge “Terhubung marketplace”."],
  ["Omzet", "Tier omzet", "Angka asli tetap tersedia di panel detail."],
];

export function renderAbout(container, meta) {
  const categoryCount = Object.keys(meta.kategori).length;
  const kelurahanCount = Object.keys(meta.kelurahan).length;
  const kecamatanCount = Object.keys(meta.kecamatan).length;
  const marketplacePct = Math.round((meta.marketplace / (meta.jumlah || 1)) * 100);
  const layerTable = SPATIAL_LAYERS.map(
    ([type, file, count, note]) =>
      `<tr><td><strong>${type}</strong></td><td><code translate="no">${file}</code></td><td>${count}</td><td>${note}</td></tr>`
  ).join("");
  const specTable = TECH_SPECS.map(
    ([tech, role, note]) =>
      `<tr><td translate="no">${tech}</td><td><strong>${role}</strong></td><td>${note}</td></tr>`
  ).join("");
  const table = FIELDS.map(
    ([field, label, note]) =>
      `<tr><td translate="no">${field}</td><td><strong>${label}</strong></td><td>${note}</td></tr>`
  ).join("");

  container.innerHTML = `<div class="about-hero">
    <div>
      <p class="eyebrow"><span class="eyebrow__dot" aria-hidden="true"></span>Tentang proyek</p>
      <h1 id="aboutTitle">Di balik <em>peta.</em></h1>
      <p>Sekitar adalah sistem informasi geografis sederhana untuk menemukan UMKM di Pekanbaru. Semua titik berasal dari satu survei lapangan, lalu dirapikan agar bisa dijelajahi lewat peta, daftar, dan potret statistik.</p>
    </div>
    <aside class="about-card">
      <span class="about-card__label">Dataset aktif</span>
      <strong class="about-card__big">${meta.jumlah}</strong>
      <span class="about-card__sub">UMKM · ${kelurahanCount} kelurahan · ${categoryCount} kategori</span>
      <ul class="about-card__list">
        <li><span>Median omzet</span><strong>${compactRupiah(meta.medianOmzet)}/bln</strong></li>
        <li><span>Marketplace</span><strong>${meta.marketplace} usaha</strong></li>
        <li><span>Diperbarui</span><strong>${dateID(meta.dibuatPada)}</strong></li>
        <li><span>Sumber data</span><strong>${escapeHtml(meta.sumberData || "GeoJSON lokal")}</strong></li>
      </ul>
    </aside>
  </div>

  <div class="about-grid">
    <article class="about-tile">
      <span class="about-tile__icon">${icon("database")}</span>
      <h2>Sumber data</h2>
      <p>Satu berkas survei (<strong>GIS.xlsx</strong>) berisi ${meta.jumlah} usaha. Tidak ada data rating, jam buka, telepon, atau foto di dalamnya — jadi antarmuka tidak menampilkannya.</p>
    </article>
    <article class="about-tile">
      <span class="about-tile__icon">${icon("coins")}</span>
      <h2>Omzet sebagai tier</h2>
      <p>Omzet bulanan dikelompokkan ke empat tier. Angka persis tetap bisa dibuka di panel detail, tetapi tidak ditonjolkan agar data usaha tidak terasa mengekspos pemiliknya.</p>
    </article>
    <article class="about-tile">
      <span class="about-tile__icon">${icon("shield")}</span>
      <h2>Batas & kejujuran</h2>
      <p>${number(meta.jumlah)} titik divalidasi terhadap batas kelurahan resmi (BIG, 15 kecamatan/83 kelurahan); ${(meta.titikLuarBatas ?? 0) === 0 ? "semuanya berada di dalam batas" : `${meta.titikLuarBatas} titik berada di luar batas dan diberi tanda`}. Kolom kosong ditampilkan sebagai “Belum diisi”, bukan angka nol.</p>
    </article>
  </div>

  <section class="about-section">
    <div class="about-section__head">
      <div>
        <h2>Cara kerja peta dan analisis SIG</h2>
        <p>Ringkasan data spasial, fitur filter, metode analisis, dan cara penyimpanan data yang menjalankan Sekitar.</p>
      </div>
    </div>

    <div class="dict-wrap">
      <table class="dict dict--layers">
        <thead><tr><th>Jenis data</th><th>Berkas</th><th>Jumlah</th><th>Fungsi di peta</th></tr></thead>
        <tbody>${layerTable}</tbody>
      </table>
    </div>

    <div class="sig-grid">
      <article class="sig-card">
        <h3>${icon("map")}Halaman pembuka dan peta dasar</h3>
        <p>Pengunjung disambut halaman Home yang memperkenalkan profil Sekitar lewat maket 3D Pekanbaru sebelum membuka peta utama. Peta Jelajah memakai OpenLayers dengan dua pilihan latar (peta jalan terang dan citra satelit) serta lima layer vektor yang bisa dinyalakan lewat kotak centang.</p>
      </article>

      <article class="sig-card">
        <h3>${icon("sliders")}Filter dan tampilan visual</h3>
        <p>Data bisa disaring lewat kotak centang layer, sakelar marketplace, pilihan daftar (radius jarak, urutan, skala omzet, dan kelurahan), serta tombol kategori. Tiap kategori punya warna dan ikon sendiri. Ukuran lingkaran pada peta dan grafik mengikuti jumlah usaha atau pekerja, sementara tinggi blok maket 3D mengikuti kepadatan usaha.</p>
      </article>

      <article class="sig-card">
        <h3>${icon("layers")}Tiga analisis spasial</h3>
        <p>Aplikasi menjalankan buffer 250 meter di sepanjang jalan utama untuk melihat kemudahan akses usaha. Setiap titik juga dicocokkan ke batas kelurahan resmi BIG disertai hitungan jarak lurus dari pusat kota atau posisi pengguna. Hasil akhirnya digabung menjadi skor potensi UMKM per kelurahan.</p>
      </article>

      <article class="sig-card">
        <h3>${icon("database")}Penyimpanan di database</h3>
        <p>Data usaha dikelola memakai database Supabase (PostgreSQL) dengan tabel terindeks dan aturan akses baca publik. Jika koneksi database sedang tidak aktif, aplikasi otomatis membaca salinan GeoJSON lokal supaya peta tetap bisa dibuka.</p>
      </article>
    </div>

    <div class="formula-box">
      <h3>Mengapa rumus potensi memakai 40% + 35% + 25%?</h3>
      <p>Untuk menilai kelurahan mana yang kegiatan UMKM-nya paling aktif, setiap wilayah yang punya sampel dinilai dari tiga hal dengan porsi berbeda:</p>
      <ul class="formula-list">
        <li><strong>40% jumlah UMKM</strong> mendapat porsi terbesar karena banyaknya usaha yang aktif di satu kelurahan paling langsung menunjukkan bahwa kawasan itu ramai dan hidup secara ekonomi.</li>
        <li><strong>35% rata-rata omzet</strong> menjadi porsi kedua agar penilaian ikut melihat kuat tidaknya perputaran uang usaha, bukan sekadar banyak sedikitnya jumlah toko.</li>
        <li><strong>25% rasio digital</strong> menjadi pendorong tambahan untuk melihat kesiapan usaha di wilayah tersebut dalam memanfaatkan pencatatan atau kanal digital.</li>
      </ul>
      <p>Sebelum dijumlahkan, ketiga angka itu disetarakan dulu ke skala 0 sampai 100 di antara kelurahan yang punya data. Cara ini mencegah angka omzet jutaan rupiah langsung menenggelamkan angka jumlah usaha yang hanya belasan. Rentang 0 sampai 100 lalu dibagi tiga sama lebar: <strong>Rendah</strong> (di bawah 33,4), <strong>Sedang</strong> (33,4 sampai 66,6), dan <strong>Tinggi</strong> (66,7 ke atas). Kelurahan yang belum disurvei diberi label <strong>Tidak Ada Data</strong> agar tidak keliru dibaca sebagai wilayah berpotensi rendah.</p>
    </div>
  </section>

  <section class="about-section">
    <div class="about-columns">
      <div class="prose">
        <h2>Apa yang dipetakan</h2>
        <p>Peta menampilkan lokasi usaha, kategori, jarak dari titik awal, skala omzet, jumlah pekerja, lama usaha, dan status marketplace. Klik pin atau kartu untuk membuka detail; klik kelurahan untuk memfilter wilayah.</p>
        <p>Radius pencarian dihitung dari <strong>pusat Pekanbaru</strong> secara default. Jika Anda mengaktifkan “Lokasi saya”, jarak dihitung dari posisi Anda dan radius 1 km langsung diterapkan.</p>

        <h2>Dari spreadsheet ke peta</h2>
        <ul>
          <li>Koordinat xlsx kehilangan titik desimal; nilai direkonstruksi, divalidasi terhadap bbox Pekanbaru, dan dicocokkan dengan layer survei (selisih 0 m).</li>
          <li>Kategori dinormalisasi: kuliner + warung kuliner, toko buku/elektronik/minimarket ke Toko &amp; Retail.</li>
          <li>Titik di-join ke 83 poligon kelurahan (15 kecamatan); 30 dari 30 titik masuk batas.</li>
          <li>Batas kelurahan resmi (BIG, 336 KB) disederhanakan menjadi ±97 KB agar peta tetap ringan.</li>
          <li>Hasil validasi lengkap tersedia di <code translate="no">docs/validation-report.md</code> pada repositori.</li>
        </ul>

        <h2>Cara membaca angka</h2>
        <ul>
          <li><strong>Jarak</strong> memakai haversine dari titik awal, bukan jarak tempuh jalan.</li>
          <li><strong>Omzet</strong> adalah tier bulanan, bukan laba bersih dan bukan klasifikasi resmi usaha mikro/kecil.</li>
          <li><strong>Lama usaha</strong> dihitung dalam tahun; nilai kosong tidak dianggap nol.</li>
          <li><strong>Choropleth</strong> menghitung titik yang jatuh di dalam poligon kelurahan, bukan jumlah usaha yang benar-benar ada di lapangan.</li>
        </ul>
      </div>

      <div>
        <h2 class="about-subhead about-subhead--compact">Kamus data</h2>
        <div class="dict-wrap">
          <table class="dict">
            <thead><tr><th>Kolom</th><th>Dipakai sebagai</th><th>Catatan</th></tr></thead>
            <tbody>${table}</tbody>
          </table>
        </div>
      </div>
    </div>
  </section>

  <section class="about-section">
    <div class="about-section__head">
      <div>
        <h2>Panduan membaca halaman Insight</h2>
        <p>Penjelasan singkat mengenai setiap angka, grafik, dan rumus yang tampil di halaman <a href="?view=insight">Insight</a>.</p>
      </div>
    </div>

    <div class="insight-guide">
      <article class="guide-item">
        <h3>1. Ringkasan KPI (4 kartu teratas)</h3>
        <p>Merangkum <strong>${meta.jumlah} usaha</strong> di ${kelurahanCount} kelurahan dan ${kecamatanCount} kecamatan, kategori terbanyak, persentase marketplace (${marketplacePct}%), serta <strong>median omzet (${compactRupiah(meta.medianOmzet)}/bln)</strong>. Median dipakai alih-alih rata-rata agar nilai omzet yang sangat tinggi tidak menggeser gambaran umum usaha.</p>
      </article>

      <article class="guide-item">
        <h3>2. Kategori usaha</h3>
        <p>Menampilkan jumlah dan porsi persentase dari ${categoryCount} kategori baku hasil penyederhanaan label survei (mis. <em>warung kuliner</em> masuk ke Kuliner; <em>toko buku</em>, <em>elektronik</em>, dan <em>minimarket</em> masuk ke Toko &amp; Retail). Klik salah satu baris untuk langsung menyaring peta di halaman Jelajah.</p>
      </article>

      <article class="guide-item">
        <h3>3. Jejak marketplace (Donut)</h3>
        <p>Membandingkan usaha yang sudah memiliki kanal jualan marketplace (<strong>${meta.marketplace} usaha</strong>) dengan yang belum (<strong>${meta.jumlah - meta.marketplace} usaha</strong>). Ini berbeda dari kolom <em>Digitalisasi</em> (${meta.digitalisasi ?? 28} usaha) yang hanya menandai pencatatan digital, belum tentu aktif berjualan di marketplace.</p>
      </article>

      <article class="guide-item">
        <h3>4. Sebaran per kelurahan (Choropleth)</h3>
        <p>Menghitung jumlah titik survei yang jatuh di dalam masing-masing dari 83 poligon kelurahan resmi BIG. Warna makin gelap berarti sampel makin padat; 70 kelurahan tanpa sampel berwarna krem pucat. Arahkan kursor ke poligon peta untuk ringkasan, atau klik kelurahan untuk memperbesar wilayahnya di Jelajah.</p>
      </article>

      <article class="guide-item">
        <h3>5. Potensi UMKM per kelurahan</h3>
        <p>Skor <strong>0–100</strong> dihitung dari gabungan bobot <strong>40% jumlah UMKM</strong> + <strong>35% rata-rata omzet</strong> + <strong>25% rasio digital</strong> yang dinormalisasi <em>min–max</em> antar ${kelurahanCount} kelurahan berdata, lalu dikelompokkan ke kelas <strong>Sedang</strong> dan <strong>Rendah</strong>. Kelurahan tanpa sampel diberi kelas <strong>Tidak Ada Data</strong> agar tidak keliru dianggap berpotensi rendah.</p>
      </article>

      <article class="guide-item">
        <h3>6. Lama usaha vs omzet (Scatter Plot)</h3>
        <p>Sumbu vertikal memakai <strong>skala logaritmik</strong> supaya usaha beromzet sekitar Rp1 jt hingga puluhan juta sama-sama terbaca tanpa menumpuk. <strong>Ukuran titik</strong> mewakili jumlah pekerja, tombol kategori di atas menyaring titik, dan tooltip menampilkan <strong>tier omzet</strong> demi menjaga privasi usaha.</p>
      </article>

      <article class="guide-item guide-item--wide">
        <h3>7. Sebaran kecamatan</h3>
        <p>Mengelompokkan seluruh titik survei menurut ${kecamatanCount} kecamatan yang terwakili dari total 15 kecamatan di Kota Pekanbaru, lengkap dengan porsi persentase masing-masing untuk melihat konsentrasi sampel survei per wilayah kecamatan.</p>
      </article>
    </div>
  </section>

  <section class="about-section">
    <div class="about-section__head">
      <div>
        <h2>Spesifikasi teknis website</h2>
        <p>Teknologi, pustaka, dan peran masing-masing komponen yang membangun Sekitar.</p>
      </div>
    </div>
    <div class="dict-wrap">
      <table class="dict">
        <thead><tr><th>Teknologi</th><th>Peran utama</th><th>Penggunaan di website</th></tr></thead>
        <tbody>${specTable}</tbody>
      </table>
    </div>
  </section>

  <section class="about-section">
    <h2 class="about-subhead">Catatan kualitas data</h2>
    <div class="about-note">${icon("info")}
      <span><strong>Empat kategori dikoreksi</strong> (Suzanna Elektronik, Malay Mini Market, Toko Buku Media Sukses, Toko Buku Parker → Toko &amp; Retail). <strong>Dua usaha</strong> tidak mencantumkan jumlah pekerja. <strong>Faiz Jaya</strong> yang dulu di luar batas acuan kini masuk Kel. Sialangmunggu (Kec. Tuahmadani). Dataset juga tidak memuat jam buka, rating, atau foto, sehingga aplikasi tidak mengarang data tersebut.</span>
    </div>
    <div class="about-note about-note--brand">${icon("sparkles")}
      <span><strong>Privasi & etika.</strong> Omzet ditampilkan sebagai tier pada daftar dan peta. Angka persis hanya muncul setelah pengguna memilih “Lihat angka” di detail. Untuk publikasi nyata, mintalah izin pemilik usaha dan perbarui data secara berkala.</span>
    </div>

    <h2 class="about-subhead about-subhead--spaced">Sumber & kredit</h2>
    <p class="about-credit-lead">Data usaha berasal dari survei lapangan yang dilampirkan pada proyek ini. Peta dasar dan teknologi pendukung:</p>
    <div class="credit-list">
      <span class="credit"><strong>Data:</strong> survei UMKM Pekanbaru (<span translate="no">GIS.xlsx</span>)</span>
      <span class="credit"><strong>Peta dasar:</strong> <span translate="no">OpenStreetMap · CARTO</span></span>
      <span class="credit"><strong>Citra satelit:</strong> <span translate="no">Esri World Imagery</span></span>
      <span class="credit"><strong>Mesin peta & 3D:</strong> <span translate="no">OpenLayers · Three.js · GSAP</span></span>
      <span class="credit"><strong>Tipografi:</strong> <span translate="no">Plus Jakarta Sans · Fraunces</span></span>
      <span class="credit"><strong>Batas wilayah:</strong> BIG – <span translate="no">BATAS_WILAYAH 2022</span> (15 kecamatan, 83 kelurahan)</span>
      <span class="credit"><strong>Jaringan jalan:</strong> <span translate="no">OpenStreetMap contributors (Overpass API)</span></span>
    </div>

    <div class="about-actions">
      <a class="btn btn--primary" href="?view=insight">${icon("trending-up", "icon--sm")}Lihat halaman Insight</a>
      <a class="btn btn--outline" href="?view=explore">${icon("compass", "icon--sm")}Kembali menjelajah</a>
    </div>
  </section>`;
}
