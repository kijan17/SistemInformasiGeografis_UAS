/**
 * Titik asal jarak.
 * Disimpan di sessionStorage supaya pilihan "Lokasi saya" bertahan selama sesi,
 * tetapi tidak membekas setelah tab ditutup.
 */
import { app } from "./store.js";
import { defaultOrigin } from "../core/state.js";

const ORIGIN_KEY = "sekitar:origin";

/** Titik asal aktif: lokasi pengguna bila tersimpan, kalau tidak pusat kota. */
export function loadStoredOrigin() {
  try {
    const raw = sessionStorage.getItem(ORIGIN_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Number.isFinite(parsed.lat) && Number.isFinite(parsed.lon)) {
        return { ...parsed, source: "user" };
      }
    }
  } catch {
    /* sessionStorage bisa diblokir; abaikan */
  }
  return defaultOrigin(app.meta);
}

/** Simpan hanya lokasi pengguna; asal bawaan menghapus simpanan. */
export function storeOrigin(origin) {
  try {
    if (origin.source === "user") {
      sessionStorage.setItem(
        ORIGIN_KEY,
        JSON.stringify({ lat: origin.lat, lon: origin.lon, label: origin.label })
      );
    } else {
      sessionStorage.removeItem(ORIGIN_KEY);
    }
  } catch {
    /* abaikan */
  }
}
