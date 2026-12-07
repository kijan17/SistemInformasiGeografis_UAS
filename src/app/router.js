/**
 * Router view.
 * ============
 * Empat view: home, explore, insight, tentang. Transisi memakai GSAP bila
 * tersedia, dan tetap bekerja tanpa animasi. URL memakai `?view=`.
 */
import { app, titles } from "./store.js";
import { updateSheetOffset } from "./sheet.js";
import { applyAndRender, renderDetailPane, syncDetailFromState } from "./render.js";
import { toast } from "./toast.js";
import { CATEGORY_LABELS } from "../lib/icons.js";
import { writeState } from "../core/state.js";
import { renderLegend } from "../views/explore.js";
import {
  ensureBoundariesData,
  ensurePotensiData,
  ensureRoadsData,
} from "./data.js";

/** Muat maket 3D Home secara malas (lazy) paralel dengan data potensi. */
async function ensureHomeScene() {
  const { els, items } = app;
  if (!els.home) return;
  if (app.homeScene) {
    app.homeScene.resume();
    return;
  }
  if (app.homeLoading) return;
  app.homeLoading = true;
  try {
    const [potensi, { mountHomeScene }] = await Promise.all([
      ensurePotensiData(),
      import("../core/home-scene.js"),
    ]);
    if (!potensi) return;
    app.homeScene = mountHomeScene({
      root: els.home,
      potensi,
      items,
    });
    if (app.state?.view !== "home") {
      app.homeScene.pause();
    }
  } catch (error) {
    console.warn("Maket 3D Home gagal dimuat:", error);
    const loadEl = els.home.querySelector("#homeLoad");
    if (loadEl) loadEl.hidden = true;
  } finally {
    app.homeLoading = false;
  }
}

let mapInitPromise = null;

/** Muat OpenLayers + layer GeoJSON Jelajah secara malas saat Jelajah pertama kali dibuka. */
async function ensureExploreMap() {
  if (app.map) {
    ensureMapVisible();
    return;
  }
  if (!mapInitPromise) {
    mapInitPromise = Promise.all([
      import("./map-init.js"),
      ensureBoundariesData(),
      ensureRoadsData(),
      ensurePotensiData(),
    ])
      .then(([{ initMap }]) => {
        if (!app.potensi?.features?.length && app.els.togglePotensi) {
          app.els.togglePotensi.closest("label").hidden = true;
        }
        renderLegend(app.els.legendBody, app.meta, app.potensi);
        initMap();
        app.map.setFeatures(app.filtered);
        app.map.setOrigin(app.state.origin, app.state.radius);
        app.map.setSelected(app.detailItem?.id ?? null);
        app.map.setSelectedKelurahan(
          app.state.kelurahan !== "semua" && app.state.kelurahan !== "luar"
            ? app.state.kelurahan
            : null
        );
        ensureMapVisible();
      })
      .catch((error) => {
        console.error("Peta gagal dimuat:", error);
        if (app.els.mapLoading) {
          app.els.mapLoading.innerHTML = "<span>Peta gagal dimuat. Muat ulang halaman.</span>";
        }
        mapInitPromise = null;
      });
  }
  return mapInitPromise;
}

let insightLoading = false;
async function ensureInsightRendered() {
  const { els, meta, items } = app;
  if (!meta || els.insight.dataset.rendered || insightLoading) return;
  insightLoading = true;
  els.insight.innerHTML =
    '<div class="page__head"><div><p class="eyebrow"><span class="eyebrow__dot" aria-hidden="true"></span>Potret wilayah</p><h1 id="insightTitle">Memuat <em>insight…</em></h1></div></div>';
  try {
    const [{ renderInsight, bindInsightInteractions }, boundaries, potensi] = await Promise.all([
      import("../views/insight.js"),
      ensureBoundariesData(),
      ensurePotensiData(),
    ]);
    renderInsight(els.insight, { meta, items, boundaries, potensi });
    bindInsightInteractions(els.insight, { meta, items, potensi });
    els.insight.dataset.rendered = "1";
    app.motion?.animateCharts(els.insight, ".panel-card, .stat-card");
    app.motion?.splitHeading(els.insight.querySelector("#insightTitle"));
    els.insight.querySelectorAll("[data-count-to]").forEach((node) => {
      app.motion?.countUp(node, Number(node.dataset.countTo), { from: 0, duration: 0.9 });
    });
  } finally {
    insightLoading = false;
  }
}

let aboutLoading = false;
async function ensureAboutRendered() {
  const { els, meta } = app;
  if (!meta || els.tentang.dataset.rendered || aboutLoading) return;
  aboutLoading = true;
  try {
    const { renderAbout } = await import("../views/about.js");
    renderAbout(els.tentang, meta);
    els.tentang.dataset.rendered = "1";
    app.motion?.animateCharts(els.tentang, ".about-hero, .about-tile, .about-section, .about-note");
    app.motion?.splitHeading(els.tentang.querySelector("#aboutTitle"));
  } finally {
    aboutLoading = false;
  }
}

/** Posisikan indikator morphing pill di belakang link navigasi aktif atau yang di-hover. */
export function positionNavPill(targetLink = null, { instant = false } = {}) {
  const nav = document.getElementById("mainNav");
  const pill = document.getElementById("navPill");
  if (!nav || !pill) return;
  const link = targetLink || nav.querySelector(".nav__link.is-active");
  if (!link) return;

  if (instant) pill.classList.add("is-instant");
  pill.style.setProperty("--pill-x", `${link.offsetLeft}px`);
  pill.style.setProperty("--pill-w", `${link.offsetWidth}px`);
  pill.classList.add("is-ready");
  if (instant) {
    // Force reflow agar transisi berikutnya tetap halus
    void pill.offsetWidth;
    pill.classList.remove("is-instant");
  }
}

/** Ganti view dengan transisi (bila animasi aktif). */
export function setView(view, { initial = false } = {}) {
  const { els } = app;
  const target = els[view] || els.home;
  const current = [els.home, els.explore, els.insight, els.tentang].find(
    (section) => section && !section.hidden
  );

  if (initial || !app.motion || current === target) {
    applyView(view, { initial });
    return;
  }
  app.motion.transitionViews(current, target, () => applyView(view, { initial }));
}

/** Tulis view ke DOM: section terlihat, nav aktif, judul, render pertama. */
function applyView(view, { initial = false } = {}) {
  const { els, meta, items, boundaries, potensi } = app;
  app.state.view = view;
  document.body.dataset.view = view;
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta) {
    themeMeta.setAttribute("content", view === "home" ? "#0B4438" : "#FAF7F1");
  }
  if (els.home) els.home.hidden = view !== "home";
  els.explore.hidden = view !== "explore";
  els.insight.hidden = view !== "insight";
  els.tentang.hidden = view !== "tentang";
  document.title = titles[view] || titles.home;

  document.querySelectorAll("[data-nav]").forEach((link) => {
    const active = link.dataset.nav === view;
    link.classList.toggle("is-active", active);
    if (active) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  requestAnimationFrame(() => positionNavPill(null, { instant: initial }));

  if (view === "home") {
    if (app.detailItem) {
      app.state.usaha = null;
      app.detailItem = null;
      renderDetailPane();
    }
    ensureHomeScene();
    if (!initial) window.scrollTo({ top: 0, behavior: "auto" });
  } else {
    app.homeScene?.pause();
  }

  if (view === "insight" && meta) {
    ensureInsightRendered();
  }
  if (view === "tentang" && meta) {
    ensureAboutRendered();
  }

  if (view === "explore") {
    ensureExploreMap();
  } else if (view !== "home" && !initial) {
    window.scrollTo({ top: 0, behavior: "auto" });
  }
}

/**
 * Pastikan peta punya ukuran setelah section-nya terlihat, lalu pulihkan
 * posisi terakhir atau fit seluruh wilayah.
 */
function ensureMapVisible() {
  if (!app.map) return;
  requestAnimationFrame(() => {
    app.map.updateSize();
    updateSheetOffset();
    if (app.pendingMapFit) {
      const fit = app.pendingMapFit;
      app.pendingMapFit = null;
      app.mapViewInitialized = true;
      fit();
      return;
    }
    if (!app.mapViewInitialized) {
      app.mapViewInitialized = true;
      const restored =
        app.state.viewLat != null &&
        app.state.viewLng != null &&
        app.map.restoreView({
          lat: app.state.viewLat,
          lng: app.state.viewLng,
          zoom: app.state.viewZoom,
        });
      if (!restored) app.map.fitAll(false);
      if (app.detailItem) {
        window.setTimeout(() => app.map.flyToItem(app.detailItem), 320);
      }
    }
  });
}

/** Navigasi lewat tautan `?…` tanpa memuat ulang halaman. */
export function navigateHref(href, { fromHomeExplore = false } = {}) {
  const { state, els } = app;
  const raw = href.startsWith("?") ? href.slice(1) : href.split("?")[1] || "";
  const params = new URLSearchParams(raw);
  const nextView = params.get("view") || state.view;
  const nextUsaha = params.has("usaha")
    ? params.get("usaha")
    : params.has("view")
      ? null
      : state.usaha;

  const hasKel = params.has("kel");
  const hasKat = params.has("kat");
  const rawKel = hasKel ? params.get("kel") : null;
  const rawKat = hasKat ? params.get("kat") : null;
  const validKat = rawKat && Object.hasOwn(CATEGORY_LABELS, rawKat) ? rawKat : "semua";

  const changedView = nextView !== state.view;
  state.view = nextView;
  state.usaha = nextUsaha || null;

  let shouldRender = false;
  let kelToFocus = null;

  if (hasKel && nextView === "explore") {
    const count = app.meta?.kelurahan?.[rawKel] ?? 0;
    state.kelurahan = count > 0 ? rawKel : "semua";
    state.kategori = hasKat ? validKat : "semua";
    state.q = "";
    state.radius = 0;
    state.tier = "semua";
    state.marketplace = false;
    kelToFocus = { name: rawKel, count };
    shouldRender = true;
  } else if ((fromHomeExplore || hasKat) && nextView === "explore") {
    state.kategori = hasKat ? validKat : "semua";
    if (fromHomeExplore) state.kelurahan = "semua";
    shouldRender = true;
  }

  writeState(state, { push: true });

  if (kelToFocus) {
    const revealArea = () => {
      if (app.map?.fitKelurahan(kelToFocus.name, true)) return;
      if (app.filtered.length) app.map?.fitItems(app.filtered, true);
      else app.map?.fitAll(true);
    };
    if (els.explore.hidden || changedView) {
      app.pendingMapFit = revealArea;
      setView("explore");
      applyAndRender();
    } else {
      applyAndRender();
      revealArea();
    }
    toast(
      kelToFocus.count > 0
        ? `Menampilkan ${app.filtered.length} usaha di Kel. ${kelToFocus.name}. Peta diarahkan ke wilayah itu.`
        : `Kel. ${kelToFocus.name} belum punya sampel UMKM. Peta diarahkan ke wilayahnya.`
    );
  } else {
    if (changedView) setView(nextView);
    if (shouldRender) applyAndRender({ fit: true });
  }

  syncDetailFromState({ fly: Boolean(nextUsaha), focus: Boolean(nextUsaha) });
}
