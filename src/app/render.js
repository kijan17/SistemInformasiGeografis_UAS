/**
 * Render hasil pencarian dan panel detail.
 * =======================================
 * Modul ini yang menyinkronkan state → DOM. Semua fungsi di sini mengandalkan
 * `app.state` yang sudah terisi (dipanggil setelah boot).
 */
import { app } from "./store.js";
import { toast } from "./toast.js";
import { setSheet } from "./sheet.js";
import { isMobileViewport } from "../lib/viewport.js";
import { haversine } from "../lib/geo.js";
import {
  buildSearch,
  writeState,
  applyFilters,
  activeFilterList,
  countActiveFilters,
} from "../core/state.js";
import { renderChips, renderCards, renderActiveFilters, resultLabel } from "../views/explore.js";
import { renderDetail } from "../views/detail.js";

/** Terapkan filter ke `app.items`, lalu gambar ulang panel, kartu, dan peta. */
export function applyAndRender({ fit = false } = {}) {
  const { els, state } = app;
  if (!app.meta) return;

  app.filtered = applyFilters(app.items, state);

  renderChips(els.categoryChips, app.meta, state.kategori);
  renderActiveFilters(els.activeFilters, activeFilterList(state, app.meta), removeFilter);

  const drawCards = () =>
    renderCards(els.resultList, app.filtered, {
      selectedId: app.detailItem?.id ?? null,
      query: state.q,
      hrefFor: (item) => buildSearch(state, { view: "explore", usaha: item.slug }),
      onReset: resetFilters,
    });

  // FLIP menjaga kartu yang bertahan agar tidak melompat saat filter berubah.
  if (app.motion) app.motion.flipCards(els.resultList, drawCards);
  else drawCards();

  els.resultCount.innerHTML = resultLabel(app.filtered.length, state);
  app.motion?.countUp(els.resultCount, app.filtered.length);
  els.sheetCount.textContent = `${app.filtered.length} usaha`;
  els.sheetSub.textContent =
    state.origin?.source === "user" ? "di sekitar lokasi Anda" : "di Pekanbaru";
  els.mapCount.textContent = `${app.filtered.length} titik`;

  const filterCount = countActiveFilters(state);
  els.filterCount.textContent = filterCount;
  els.filterCount.hidden = filterCount === 0;

  els.resetFilters.hidden = !filterCount && !state.q && state.kategori === "semua";

  if (document.activeElement !== els.searchInput) {
    els.searchInput.value = state.q;
  }
  els.searchClear.hidden = !state.q;
  els.radiusSelect.value = String(state.radius);
  els.sortSelect.value = state.sort;

  updateOriginNote();

  if (app.map) {
    app.map.setFeatures(app.filtered);
    app.map.setOrigin(state.origin, state.radius);
    app.map.setSelected(app.detailItem?.id ?? null);
    app.map.setSelectedKelurahan(
      state.kelurahan !== "semua" && state.kelurahan !== "luar" ? state.kelurahan : null
    );
    if (fit) {
      const fitResults = () => {
        if (app.filtered.length) app.map.fitItems(app.filtered, true);
        else app.map.flyTo(state.origin.lat, state.origin.lon, 13.6);
      };
      if (els.explore.hidden) app.pendingMapFit = fitResults;
      else fitResults();
    }
  }
}

/** Teks kecil di bawah tombol lokasi, mengikuti asal jarak yang aktif. */
function updateOriginNote() {
  const { els, state } = app;
  if (state.origin?.source === "user") {
    els.locateLabel.textContent = "Lokasi aktif";
    els.locNote.innerHTML =
      'Jarak dihitung dari lokasi Anda. <button type="button" data-reset-origin>Pakai pusat kota</button>';
  } else {
    els.locateLabel.textContent = "Lokasi saya";
    els.locNote.innerHTML =
      'Jarak dihitung dari pusat Pekanbaru. <button type="button" data-locate-inline>Aktifkan lokasi</button>';
  }
}

/** Buka atau tutup panel detail. `focus` memindahkan fokus ke tombol tutup. */
export function renderDetailPane({ focus = false } = {}) {
  const { els, state } = app;

  if (!app.detailItem) {
    els.detail.classList.remove("is-open");
    els.detail.setAttribute("aria-hidden", "true");
    els.detail.innerHTML = "";
    return;
  }

  const jarak = haversine(
    state.origin.lat,
    state.origin.lon,
    app.detailItem.lat,
    app.detailItem.lon
  );
  const nearby = app.items
    .filter((other) => other.id !== app.detailItem.id)
    .map((other) => ({
      ...other,
      jarak: haversine(app.detailItem.lat, app.detailItem.lon, other.lat, other.lon),
    }))
    .sort((a, b) => a.jarak - b.jarak)
    .slice(0, 3);

  renderDetail(els.detail, { ...app.detailItem, jarak }, nearby, {
    hrefFor: (other) => buildSearch(state, { view: "explore", usaha: other.slug }),
  });

  els.detail.classList.add("is-open");
  els.detail.setAttribute("aria-hidden", "false");
  app.motion?.popIn(els.detail.querySelector(".detail__scroll"));
  updateSelectedCard();

  if (focus) {
    els.detail.querySelector("[data-close]")?.focus({ preventScroll: true });
  }
}

/** Tandai kartu di daftar yang sedang terbuka di panel detail. */
function updateSelectedCard() {
  const selectedId = app.detailItem?.id ?? null;
  app.els.resultList.querySelectorAll(".card").forEach((card) => {
    card.classList.toggle("is-selected", card.dataset.id === selectedId);
  });
}

/**
 * FlyTo setelah drawer detail selesai membuka. Animasi drawer (transform + popIn)
 * memakai frame yang sama; menjalankannya bersamaan membuat zoom peta tersendat.
 */
export function flyToItemAfterOpen(item) {
  window.clearTimeout(app.timers.detailFly);
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  app.timers.detailFly = window.setTimeout(
    () => {
      if (app.detailItem?.id === item.id) app.map?.flyToItem(item);
    },
    reduced ? 150 : 360
  );
}

/** Selaraskan panel detail dengan `?usaha=` di URL. */
export function syncDetailFromState({ fly = false, focus = false } = {}) {
  const { els, state } = app;
  let item = state.usaha ? app.bySlug.get(state.usaha) : null;
  if (state.usaha && !item) {
    state.usaha = null;
    writeState(state, { replace: true });
    toast("Usaha yang diminta tidak ditemukan.");
  }
  const wasOpen = els.detail.classList.contains("is-open");
  app.detailItem = item || null;
  renderDetailPane({ focus });
  app.map?.setSelected(app.detailItem?.id ?? null);
  if (item && fly) {
    if (wasOpen) {
      window.clearTimeout(app.timers.detailFly);
      app.map?.flyToItem(item);
    } else {
      flyToItemAfterOpen(item);
    }
  }
  if (item && isMobileViewport()) setSheet("peek");
}

/** Kembalikan semua filter ke keadaan awal, termasuk detail yang terbuka. */
export function resetFilters() {
  const { state, els } = app;
  state.q = "";
  state.kategori = "semua";
  state.radius = 0;
  state.tier = "semua";
  state.kelurahan = "semua";
  state.marketplace = false;
  state.sort = "terdekat";
  state.usaha = null;
  app.detailItem = null;
  writeState(state);
  renderDetailPane();
  app.map?.setSelected(null);
  applyAndRender({ fit: true });
  els.searchInput.value = "";
}

/** Cabut satu filter aktif dari baris chip ringkasan. */
export function removeFilter(key) {
  const { state } = app;
  if (key === "radius") state.radius = 0;
  if (key === "tier") state.tier = "semua";
  if (key === "kelurahan") state.kelurahan = "semua";
  if (key === "marketplace") state.marketplace = false;
  writeState(state);
  applyAndRender({ fit: key === "radius" });
}
