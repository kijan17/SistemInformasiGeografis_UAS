/**
 * Geolokasi pengguna.
 * ===================
 * Bila pengguna di dalam area data, jarak dihitung dari lokasinya dan radius awal
 * 1 km diterapkan (dilebarkan ke 2 km lalu seluruh kota bila hasilnya kosong).
 */
import { app } from "./store.js";
import { toast } from "./toast.js";
import { applyAndRender, renderDetailPane } from "./render.js";
import { storeOrigin } from "./origin.js";
import { defaultOrigin, writeState } from "../core/state.js";
import { bboxCenter, haversine } from "../lib/geo.js";

export function locate() {
  if (!navigator.geolocation) {
    toast("Peramban ini tidak mendukung geolokasi.");
    return;
  }
  app.els.locateBtn.classList.add("is-loading");
  navigator.geolocation.getCurrentPosition(onLocateSuccess, onLocateError, {
    enableHighAccuracy: true,
    timeout: 12000,
    maximumAge: 60000,
  });
}

function onLocateSuccess(position) {
  const { state, els } = app;
  els.locateBtn.classList.remove("is-loading");
  const { latitude: lat, longitude: lon, accuracy } = position.coords;
  const center = bboxCenter(app.meta.bbox);
  const fromArea = haversine(lat, lon, center.lat, center.lon);

  if (fromArea > 40000) {
    state.origin = defaultOrigin(app.meta);
    storeOrigin(state.origin);
    toast("Lokasi Anda jauh dari area data. Jarak dihitung dari pusat Pekanbaru.");
    writeState(state);
    applyAndRender({ fit: true });
    return;
  }

  state.origin = {
    lat,
    lon,
    label: "Lokasi saya",
    source: "user",
    accuracy: accuracy ? Math.round(accuracy) : null,
  };
  storeOrigin(state.origin);
  state.radius = 1000;
  state.usaha = null;
  app.detailItem = null;
  renderDetailPane();
  writeState(state);

  applyAndRender();

  const onlyRadius =
    !state.q &&
    state.kategori === "semua" &&
    state.tier === "semua" &&
    state.kelurahan === "semua" &&
    !state.marketplace;

  let appliedRadius = 1000;
  if (onlyRadius && !app.filtered.length) {
    appliedRadius = 2000;
    state.radius = 2000;
    writeState(state);
    applyAndRender();
  }
  if (onlyRadius && !app.filtered.length) {
    appliedRadius = 0;
    state.radius = 0;
    writeState(state);
    applyAndRender();
  }

  const accuracyNote = state.origin.accuracy ? ` (±${state.origin.accuracy} m)` : "";
  if (appliedRadius > 0) {
    toast(`Lokasi ditemukan${accuracyNote}. Radius ${appliedRadius / 1000} km diterapkan.`);
  } else {
    toast("Belum ada usaha dalam 2 km. Radius diperluas ke seluruh kota.");
  }

  app.map?.setOrigin(state.origin, state.radius);
  if (app.filtered.length) app.map?.fitItems(app.filtered, true);
  else app.map?.flyTo(lat, lon, 14);
}

function onLocateError(error) {
  app.els.locateBtn.classList.remove("is-loading");
  const message =
    error.code === 1
      ? "Izin lokasi ditolak. Jarak tetap dihitung dari pusat Pekanbaru."
      : "Lokasi tidak tersedia. Jarak tetap dihitung dari pusat Pekanbaru.";
  toast(message);
}
