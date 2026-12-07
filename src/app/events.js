/**
 * Pemasangan event.
 * =================
 * Semua listener DOM dikumpulkan di satu tempat: pencarian, kategori, filter,
 * kontrol peta, panel bawah, detail, navigasi tautan, riwayat, dan keyboard.
 * Handler hanya memanggil modul aksi; tidak ada logika render di sini.
 */
import { app } from "./store.js";
import { onMobileChange } from "../lib/viewport.js";
import { toast, copyText } from "./toast.js";
import { hydrateIcons } from "../lib/icons.js";
import { defaultOrigin, readState, shareUrl, writeState } from "../core/state.js";
import { storeOrigin } from "./origin.js";
import {
  applyAndRender,
  renderDetailPane,
  resetFilters,
  syncDetailFromState,
} from "./render.js";
import { navigateHref, positionNavPill, setView } from "./router.js";
import { closeDetail, focusKelurahan, focusSearch, openItem } from "./actions.js";
import { currentSheet, cycleSheet, setSheet, updateSheetOffset } from "./sheet.js";
import { applyFilterDialog, openFilterDialog, resetFilterDialog } from "./filters.js";
import { locate } from "./geolocate.js";
import { ensureBuffersData } from "./data.js";

export function bindStatic() {
  const { els } = app;
  hydrateIcons();

  // ---------------------------------------------------------------- Pencarian
  els.searchInput.addEventListener("input", () => {
    const value = els.searchInput.value;
    els.searchClear.hidden = !value;
    window.clearTimeout(app.timers.search);
    app.timers.search = window.setTimeout(() => {
      app.state.q = value.trim();
      writeState(app.state);
      applyAndRender();
    }, 170);
  });
  els.searchInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      window.clearTimeout(app.timers.search);
      app.state.q = els.searchInput.value.trim();
      writeState(app.state);
      applyAndRender();
    }
  });
  els.searchClear.addEventListener("click", () => {
    els.searchInput.value = "";
    els.searchClear.hidden = true;
    app.state.q = "";
    writeState(app.state);
    applyAndRender();
    els.searchInput.focus();
  });

  // ---------------------------------------------------------------- Kategori
  els.categoryChips.addEventListener("click", (event) => {
    const chip = event.target.closest("[data-kategori]");
    if (!chip) return;
    app.state.kategori = chip.dataset.kategori;
    writeState(app.state);
    applyAndRender();
  });

  // ------------------------------------------------------------ Radius + urut
  els.radiusSelect.addEventListener("change", () => {
    app.state.radius = Number(els.radiusSelect.value);
    writeState(app.state);
    applyAndRender({ fit: true });
  });
  els.sortSelect.addEventListener("change", () => {
    app.state.sort = els.sortSelect.value;
    writeState(app.state);
    applyAndRender();
  });

  els.resetFilters.addEventListener("click", resetFilters);

  // ---------------------------------------------------------------- Lokasi
  els.locateBtn.addEventListener("click", locate);
  els.mapLocate.addEventListener("click", locate);
  els.locNote.addEventListener("click", (event) => {
    if (event.target.closest("[data-reset-origin]")) {
      app.state.origin = defaultOrigin(app.meta);
      storeOrigin(app.state.origin);
      app.state.radius = 0;
      writeState(app.state);
      applyAndRender({ fit: true });
      app.map?.setOrigin(app.state.origin, app.state.radius);
      toast("Jarak dihitung dari pusat Pekanbaru.");
    }
    if (event.target.closest("[data-locate-inline]")) locate();
  });

  // ---------------------------------------------------------------- Filter
  [els.filterBtn, els.sheetFilterBtn].forEach((button) => {
    button?.addEventListener("click", openFilterDialog);
  });
  els.filterClose.addEventListener("click", () => els.filterDialog.close());
  els.filterReset.addEventListener("click", resetFilterDialog);
  els.filterForm.addEventListener("submit", (event) => {
    event.preventDefault();
    applyFilterDialog();
  });
  els.filterDialog.addEventListener("click", (event) => {
    if (event.target === els.filterDialog) els.filterDialog.close();
  });

  // ------------------------------------------------------------ Kontrol peta
  els.zoomIn.addEventListener("click", () => app.map?.zoomBy(0.8));
  els.zoomOut.addEventListener("click", () => app.map?.zoomBy(-0.8));
  els.mapResetView?.addEventListener("click", () => {
    app.state.viewLat = null;
    app.state.viewLng = null;
    app.state.viewZoom = null;
    writeState(app.state);
    app.map?.fitAll(true);
  });

  document.querySelectorAll("[data-basemap]").forEach((button) => {
    button.addEventListener("click", () => {
      const kind = button.dataset.basemap;
      document.querySelectorAll("[data-basemap]").forEach((other) => {
        other.setAttribute("aria-pressed", String(other === button));
      });
      app.map?.setBasemap(kind);
    });
  });

  els.layerBtn.addEventListener("click", (event) => {
    event.stopPropagation();
    const open = els.layerMenu.hidden;
    els.layerMenu.hidden = !open;
    els.layerBtn.setAttribute("aria-expanded", String(open));
  });
  document.addEventListener("click", (event) => {
    if (!event.target.closest(".layer-wrap")) {
      els.layerMenu.hidden = true;
      els.layerBtn.setAttribute("aria-expanded", "false");
    }
  });
  els.toggleBoundary.addEventListener("change", () => {
    app.map?.setBoundaryVisible(els.toggleBoundary.checked);
  });
  els.toggleClusters.addEventListener("change", () => {
    app.map?.setClustersEnabled(els.toggleClusters.checked);
  });
  els.toggleRoads.addEventListener("change", () => {
    app.map?.setRoadsVisible(els.toggleRoads.checked);
  });
  els.toggleBuffer.addEventListener("change", async () => {
    const visible = els.toggleBuffer.checked;
    if (visible && !app.buffers) {
      const buffers = await ensureBuffersData();
      if (buffers) app.map?.setBufferData(buffers);
    }
    app.map?.setBufferVisible(visible);
  });
  els.togglePotensi?.addEventListener("change", () => {
    const visible = els.togglePotensi.checked;
    app.map?.setPotensiVisible(visible);
    const legend = document.getElementById("legendPotensi");
    if (legend) legend.hidden = !visible;
  });

  els.legendToggle.addEventListener("click", () => {
    const expanded = els.legendToggle.getAttribute("aria-expanded") === "true";
    els.legendToggle.setAttribute("aria-expanded", String(!expanded));
  });

  els.mapFullscreen.addEventListener("click", async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await els.mapShell.requestFullscreen();
      }
    } catch {
      toast("Layar penuh tidak didukung di peramban ini.");
    }
    window.setTimeout(() => app.map?.updateSize(), 260);
  });

  // ------------------------------------------------------------ Panel bawah
  els.sheetHandle.addEventListener("click", cycleSheet);
  els.sheetSummary?.addEventListener("click", (event) => {
    if (event.target.closest("#sheetFilterBtn")) return;
    if (currentSheet() === "peek") setSheet("half");
  });

  // ---------------------------------------------------------------- Detail
  els.detail.addEventListener("click", async (event) => {
    if (event.target.closest("[data-close]")) {
      event.preventDefault();
      closeDetail();
      return;
    }

    const reveal = event.target.closest("[data-reveal]");
    if (reveal) {
      const exact = els.detail.querySelector("[data-omzet-exact]");
      if (exact) {
        const show = exact.hidden;
        exact.hidden = !show;
        reveal.textContent = show ? "Sembunyikan angka" : "Lihat angka";
        reveal.setAttribute("aria-expanded", String(show));
      }
      return;
    }

    const copyCoord = event.target.closest("[data-copy-coord]");
    if (copyCoord && app.detailItem) {
      event.preventDefault();
      await copyText(
        `${app.detailItem.lat.toFixed(6)}, ${app.detailItem.lon.toFixed(6)}`,
        "Koordinat disalin."
      );
      return;
    }

    const copy = event.target.closest("[data-copy]");
    if (copy && app.detailItem) {
      event.preventDefault();
      await copyText(shareUrl(app.state, app.detailItem.slug), "Tautan usaha disalin.");
      return;
    }

    const share = event.target.closest("[data-share]");
    if (share && app.detailItem) {
      event.preventDefault();
      const url = shareUrl(app.state, app.detailItem.slug);
      if (navigator.share) {
        try {
          await navigator.share({
            title: app.detailItem.nama,
            text: `${app.detailItem.nama} — ${app.detailItem.kategori} di Pekanbaru`,
            url,
          });
        } catch {
          /* dibatalkan pengguna */
        }
      } else {
        await copyText(url, "Tautan disalin untuk dibagikan.");
      }
    }
  });

  // ---------------------------------------------------------------- Insight
  els.insight.addEventListener("click", (event) => {
    const category = event.target.closest("[data-cat-filter]");
    if (category) {
      const key = category.dataset.catFilter;
      app.state.kategori = key;
      app.state.usaha = null;
      app.detailItem = null;
      renderDetailPane();
      writeState(app.state, { push: true });
      setView("explore");
      applyAndRender({ fit: true });
      toast(`Menampilkan kategori ${app.meta.kategori[key]?.label || key}.`);
      return;
    }

    const kelurahan = event.target.closest("[data-kel-filter]");
    if (kelurahan) {
      focusKelurahan(kelurahan.dataset.kelFilter);
      return;
    }

    const point = event.target.closest("[data-umkm-id]");
    if (point) {
      openItem(app.byId.get(point.dataset.umkmId));
    }
  });

  els.insight.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    const target = event.target.closest("[data-cat-filter], [data-kel-filter], [data-umkm-id]");
    if (!target) return;
    event.preventDefault();
    target.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });

  // ------------------------------------------------- Tautan internal + riwayat
  document.addEventListener("click", (event) => {
    if (event.defaultPrevented) return;
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    const link = event.target.closest('a[href^="?"]');
    if (!link || link.target === "_blank") return;
    event.preventDefault();
    navigateHref(link.getAttribute("href"), {
      fromHomeExplore: link.hasAttribute("data-home-explore"),
    });
  });

  window.addEventListener("popstate", () => {
    if (!app.meta) return;
    const fresh = readState();
    Object.assign(app.state, fresh);
    setView(fresh.view);
    syncDetailFromState();
    applyAndRender();
    if (fresh.viewLat != null && fresh.viewLng != null) {
      app.map?.restoreView({
        lat: fresh.viewLat,
        lng: fresh.viewLng,
        zoom: fresh.viewZoom,
      });
    }
  });

  // ---------------------------------------------------------------- Keyboard
  document.addEventListener("keydown", (event) => {
    const tag = event.target?.tagName;
    const typing =
      tag === "INPUT" ||
      tag === "TEXTAREA" ||
      tag === "SELECT" ||
      event.target?.isContentEditable;

    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      focusSearch();
      return;
    }
    if (event.key === "/" && !typing) {
      event.preventDefault();
      focusSearch();
      return;
    }
    if (event.key === "Escape") {
      if (els.filterDialog.open) return;
      const tip = document.getElementById("insightTip");
      if (tip && !tip.hidden) {
        tip.classList.remove("is-visible");
        tip.hidden = true;
        return;
      }
      if (!els.layerMenu.hidden) {
        els.layerMenu.hidden = true;
        els.layerBtn.setAttribute("aria-expanded", "false");
        els.layerBtn.focus();
        return;
      }
      if (app.state.usaha) closeDetail();
    }
  });

  // ------------------------------------------------ Morphing pill navbar
  const mainNav = document.getElementById("mainNav");
  if (mainNav) {
    mainNav.addEventListener("pointerover", (event) => {
      const link = event.target.closest(".nav__link");
      if (link) positionNavPill(link);
    });
    mainNav.addEventListener("pointerleave", () => positionNavPill());
    mainNav.addEventListener("focusin", (event) => {
      const link = event.target.closest(".nav__link");
      if (link) positionNavPill(link);
    });
    mainNav.addEventListener("focusout", (event) => {
      if (!mainNav.contains(event.relatedTarget)) positionNavPill();
    });
    document.fonts?.ready.then(() => positionNavPill(null, { instant: true }));
  }

  // ---------------------------------------------------------------- Layout
  if (typeof ResizeObserver !== "undefined") {
    const observer = new ResizeObserver(() => updateSheetOffset());
    observer.observe(els.panel);
  }
  window.addEventListener("resize", () => {
    app.map?.updateSize();
    updateSheetOffset();
    positionNavPill(null, { instant: true });
  });
  onMobileChange(() => {
    updateSheetOffset();
    app.map?.updateSize();
    positionNavPill(null, { instant: true });
  });
}
