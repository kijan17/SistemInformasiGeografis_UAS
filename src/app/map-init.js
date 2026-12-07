/**
 * Inisialisasi peta.
 * ==================
 * Semua callback peta (klik titik, klik poligon, klik latar, perubahan view,
 * kegagalan ubin) disambungkan di sini agar main.js tetap tipis.
 */
import { app } from "./store.js";
import { createMap } from "../core/map.js";
import { toast } from "./toast.js";
import { openItem, closeDetail } from "./actions.js";
import { applyAndRender, renderDetailPane } from "./render.js";
import { writeState } from "../core/state.js";

export function initMap() {
  const { els, state } = app;

  app.map = createMap({
    target: "map",
    items: app.items,
    boundaries: app.boundaries,
    roads: app.roads,
    buffers: app.buffers,
    potensi: app.potensi,
    onSelect: (id) => {
      const item = app.byId.get(id);
      if (item) openItem(item);
    },
    onBoundaryClick: (kelurahan, jumlah) => {
      state.kelurahan = kelurahan;
      state.usaha = null;
      app.detailItem = null;
      state.view = "explore";
      renderDetailPane();
      writeState(state);
      applyAndRender({ fit: true });
      toast(`Menampilkan ${jumlah} usaha di Kel. ${kelurahan}.`);
    },
    onBackgroundClick: () => {
      if (state.usaha) closeDetail();
      els.layerMenu.hidden = true;
      els.layerBtn.setAttribute("aria-expanded", "false");
    },
    onViewChange: ({ lat, lng, zoom }) => {
      state.viewLat = lat;
      state.viewLng = lng;
      state.viewZoom = zoom;
      window.clearTimeout(app.timers.view);
      app.timers.view = window.setTimeout(() => {
        writeState(state);
      }, 380);
    },
    onTileError: () => {
      toast("Peta dasar gagal dimuat. Periksa koneksi internet — data usaha tetap tersedia.");
    },
  });
}
