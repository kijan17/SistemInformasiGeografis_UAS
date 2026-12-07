/**
 * Aksi pengguna yang mengubah konteks: buka usaha, sorot kelurahan, tutup detail,
 * dan lompat ke kolom pencarian.
 */
import { app } from "./store.js";
import { toast } from "./toast.js";
import { setView } from "./router.js";
import {
  applyAndRender,
  flyToItemAfterOpen,
  renderDetailPane,
  syncDetailFromState,
} from "./render.js";
import { setSheet } from "./sheet.js";
import { isMobileViewport } from "../lib/viewport.js";
import { writeState } from "../core/state.js";

/** Buka satu usaha: pindah ke Jelajah, buka detail, arahkan peta. */
export function openItem(item) {
  if (!item) return;
  const { state, els } = app;
  state.view = "explore";
  state.usaha = item.slug;
  writeState(state, { push: true });
  if (els.explore.hidden) setView("explore");
  const wasOpen = els.detail.classList.contains("is-open");
  app.detailItem = item;
  renderDetailPane({ focus: true });
  app.map?.setSelected(item.id);
  if (wasOpen) {
    window.clearTimeout(app.timers.detailFly);
    app.map?.flyToItem(item);
  } else {
    flyToItemAfterOpen(item);
  }
  if (isMobileViewport()) setSheet("peek");
}

/** Saring satu kelurahan dari kartu Insight dan arahkan peta ke wilayahnya. */
export function focusKelurahan(name) {
  if (!name) return;
  const { state, els } = app;
  const count = app.meta?.kelurahan?.[name] ?? 0;
  state.kelurahan = count > 0 ? name : "semua";
  state.usaha = null;
  state.view = "explore";
  app.detailItem = null;
  renderDetailPane();
  writeState(state, { push: true });

  const revealArea = () => {
    if (app.map?.fitKelurahan(name, true)) return;
    if (app.filtered.length) app.map?.fitItems(app.filtered, true);
    else app.map?.fitAll(true);
  };

  if (els.explore.hidden) {
    // Tunggu transisi selesai dan peta punya ukuran sebelum di-fit.
    app.pendingMapFit = revealArea;
    setView("explore");
    applyAndRender();
  } else {
    applyAndRender();
    revealArea();
  }

  toast(
    count > 0
      ? `Menampilkan ${app.filtered.length} usaha di Kel. ${name}. Peta diarahkan ke wilayah itu.`
      : `Kel. ${name} belum punya sampel UMKM. Peta diarahkan ke wilayahnya.`
  );
}

/** Tutup panel detail tanpa mengubah filter lain. */
export function closeDetail() {
  const { state } = app;
  if (!state.usaha && !app.detailItem) return;
  window.clearTimeout(app.timers.detailFly);
  state.usaha = null;
  app.detailItem = null;
  writeState(state);
  renderDetailPane();
  app.map?.setSelected(null);
}

/** Pindah ke Jelajah dan fokuskan kolom pencarian (⌘K atau /). */
export function focusSearch() {
  const { state, els } = app;
  if (state.view !== "explore") {
    state.view = "explore";
    state.usaha = null;
    writeState(state, { replace: true });
    setView("explore");
    syncDetailFromState();
  }
  if (isMobileViewport()) setSheet("half");
  window.setTimeout(() => {
    els.searchInput.focus({ preventScroll: true });
    els.searchInput.select();
  }, 80);
}
