/**
 * Titik masuk aplikasi.
 * =====================
 * Berkas ini sengaja pendek: impor CSS, muat data, rangkai modul, lalu jalankan
 * render pertama. Logika per area ada di modul sebelah:
 *
 *   store.js      elemen DOM + state bersama
 *   data.js       fetch GeoJSON / Supabase
 *   render.js     state → panel, kartu, detail
 *   router.js     perpindahan view + tautan internal
 *   actions.js    buka usaha, sorot kelurahan, tutup detail, cari
 *   filters.js    dialog filter
 *   geolocate.js  izin lokasi + radius
 *   map-init.js   inisialisasi peta + callback
 *   sheet.js      panel bawah seluler
 *   events.js     seluruh pemasangan event
 */
import "../styles/tokens.css";
import "../styles/base.css";
import "../styles/app.css";
import "../styles/home.css";
import "../styles/map.css";
import "../styles/pages.css";

import { app } from "./store.js";
import { icon } from "../lib/icons.js";
import { initPerfMonitor, markBootDone } from "../lib/perf.js";
import { readState } from "../core/state.js";
import { renderLegend, renderSkeleton } from "../views/explore.js";
import { loadCoreData } from "./data.js";
import { loadStoredOrigin } from "./origin.js";
import { applyAndRender, syncDetailFromState } from "./render.js";
import { setView } from "./router.js";
import { fillKelurahanOptions } from "./filters.js";
import { updateSheetOffset } from "./sheet.js";
import { bindStatic } from "./events.js";

async function boot() {
  initPerfMonitor();
  const { els } = app;

  renderSkeleton(els.resultList);
  bindStatic();

  // GSAP dimuat paralel dengan data inti, bukan di jalur kritis first paint.
  const motionPromise = import("../core/motion.js").catch((error) => {
    console.warn("Animasi dilewati:", error);
    return null;
  });

  const loaded = await loadCoreData();
  if (!loaded) {
    els.mapLoading.innerHTML = "<span>Data tidak dapat dimuat.</span>";
    els.resultCount.textContent = "Data gagal dimuat";
    els.resultList.innerHTML = `<div class="empty">
      <span class="empty__art">${icon("database")}</span>
      <h3>Data belum tersedia</h3>
      <p>Jalankan <code>npm run etl</code> lalu muat ulang halaman untuk membangun dataset.</p>
    </div>`;
    return;
  }

  for (const item of app.items) {
    app.byId.set(item.id, item);
    app.bySlug.set(item.slug, item);
  }

  app.state = {
    ...readState(),
    origin: loadStoredOrigin(),
  };

  app.motion = await motionPromise;

  // Nilai akhir ditulis dulu; countUp akan menganimasikan dari 0 bila aktif.
  els.headerCount.textContent = app.meta.jumlah;
  els.introSub.textContent = `${app.meta.jumlah} usaha di ${
    Object.keys(app.meta.kelurahan).length
  } kelurahan, siap dijelajahi.`;

  renderLegend(els.legendBody, app.meta, app.potensi);
  fillKelurahanOptions();
  els.searchInput.value = app.state.q;
  els.searchClear.hidden = !app.state.q;

  applyAndRender();
  syncDetailFromState();
  setView(app.state.view, { initial: true });
  app.motion?.countUp(els.headerCount, app.meta.jumlah, { from: 0 });
  updateSheetOffset();
  markBootDone();
}

boot();
