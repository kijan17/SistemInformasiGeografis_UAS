/**
 * Store aplikasi.
 * ===============
 * Satu objek `app` berisi semua yang dibagi antar-modul: elemen DOM, data hasil
 * fetch, state URL, dan hasil render. Modul lain tidak menyimpan salinan state
 * sendiri, jadi tidak ada dua sumber kebenaran.
 *
 * Aturan: hanya modul di `src/app/` yang boleh menulis ke sini. Modul `core/`,
 * `views/`, dan `lib/` menerima data lewat parameter atau lewat `app` saat dipanggil.
 */

const el = (id) => document.getElementById(id);

/** Elemen DOM yang dipakai berulang. Dikumpulkan sekali saat modul dimuat. */
const els = {
  home: el("home"),
  explore: el("explore"),
  insight: el("insight"),
  tentang: el("tentang"),
  panel: el("panel"),
  panelScroll: el("panelScroll"),
  mapShell: el("mapShell"),
  mapLoading: el("mapLoading"),
  categoryChips: el("categoryChips"),
  searchInput: el("searchInput"),
  searchClear: el("searchClear"),
  radiusSelect: el("radiusSelect"),
  sortSelect: el("sortSelect"),
  filterBtn: el("filterBtn"),
  filterCount: el("filterCount"),
  filterDialog: el("filterDialog"),
  filterForm: el("filterForm"),
  filterTier: el("filterTier"),
  filterKelurahan: el("filterKelurahan"),
  filterMarketplace: el("filterMarketplace"),
  filterClose: el("filterClose"),
  filterReset: el("filterReset"),
  filterApply: el("filterApply"),
  activeFilters: el("activeFilters"),
  resultList: el("resultList"),
  resultCount: el("resultCount"),
  resetFilters: el("resetFilters"),
  locateBtn: el("locateBtn"),
  locateLabel: el("locateLabel"),
  locNote: el("locNote"),
  mapLocate: el("mapLocate"),
  zoomIn: el("zoomIn"),
  zoomOut: el("zoomOut"),
  mapResetView: el("mapResetView"),
  mapFullscreen: el("mapFullscreen"),
  layerBtn: el("layerBtn"),
  layerMenu: el("layerMenu"),
  toggleBoundary: el("toggleBoundary"),
  toggleClusters: el("toggleClusters"),
  toggleRoads: el("toggleRoads"),
  toggleBuffer: el("toggleBuffer"),
  togglePotensi: el("togglePotensi"),
  legendToggle: el("legendToggle"),
  legendBody: el("legendBody"),
  sheetHandle: el("sheetHandle"),
  sheetSummary: document.querySelector(".sheet-summary"),
  sheetFilterBtn: el("sheetFilterBtn"),
  sheetCount: el("sheetCount"),
  sheetSub: el("sheetSub"),
  mapCount: el("mapCount"),
  headerCount: el("headerCount"),
  detail: el("detail"),
  toast: el("toast"),
  introSub: el("introSub"),
};

/** Judul dokumen per view. */
export const titles = {
  home: "Sekitar — Temukan usaha lokal di sekitarmu",
  explore: "Jelajah — Sekitar",
  insight: "Insight — Sekitar",
  tentang: "Tentang — Sekitar",
};

/** State bersama. `meta`, `items`, dan `state` baru terisi setelah boot. */
export const app = {
  els,

  // Data
  meta: null,
  items: [],
  boundaries: null,
  roads: null,
  buffers: null,
  potensi: null,
  byId: new Map(),
  bySlug: new Map(),

  // State URL + hasil render
  state: null,
  filtered: [],
  detailItem: null,

  // Layanan
  map: null,
  motion: null,
  homeScene: null,
  homeLoading: false,
  mapViewInitialized: false,
  // Fit ditunda sampai section Jelajah terlihat, karena peta tersembunyi berukuran 0.
  pendingMapFit: null,

  // Timer debounce/delay
  timers: { toast: 0, search: 0, view: 0, detailFly: 0 },
};
