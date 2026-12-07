/**
 * Pemuatan data (inti + on-demand).
 * =================================
 * - Data inti (`meta.json` + UMKM dari Supabase / GeoJSON lokal) dimuat saat boot.
 * - Layer GeoJSON berat (`potensi`, `boundaries`, `roads`, `buffers`) dimuat malas
 *   hanya saat halaman/fitur yang membutuhkannya dibuka.
 * - Setiap fetch memakai deduplikasi in-flight + batas waktu (timeout).
 */
import { app } from "./store.js";

const inFlight = new Map();

function hasValidSupabaseEnv() {
  const url = (import.meta.env.VITE_SUPABASE_URL || "").trim();
  const key = (import.meta.env.VITE_SUPABASE_ANON_KEY || "").trim();
  if (key.startsWith("sb_secret_")) {
    console.warn(
      "[Supabase] VITE_SUPABASE_ANON_KEY berisi secret key. Ganti dengan publishable key " +
        "(sb_publishable_...) atau anon key; aplikasi memakai GeoJSON lokal sampai diperbaiki."
    );
    return false;
  }
  return Boolean(url && key);
}

/** Fetch JSON dengan deduplikasi request bersamaan dan batas waktu (timeout). */
function fetchJson(path, { timeoutMs = 8000, optional = false } = {}) {
  const url = `${import.meta.env.BASE_URL}data/${path}`;
  if (inFlight.has(url)) return inFlight.get(url);

  const signal =
    typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
      ? AbortSignal.timeout(timeoutMs)
      : undefined;

  const promise = fetch(url, { signal })
    .then((response) => {
      if (!response.ok) {
        if (optional) return null;
        throw new Error(`Gagal memuat ${path} (${response.status})`);
      }
      return response.json();
    })
    .catch((error) => {
      if (optional) return null;
      throw error;
    })
    .finally(() => {
      inFlight.delete(url);
    });

  inFlight.set(url, promise);
  return promise;
}

/** Muat data inti wajib: meta.json + daftar UMKM (Supabase paralel / GeoJSON fallback). */
export async function loadCoreData() {
  try {
    const useSupabase = hasValidSupabaseEnv();
    const metaPromise = fetchJson("meta.json");

    if (useSupabase) {
      const supabasePromise = import("../lib/supabase.js")
        .then(async ({ fetchUmkmRows, rowToItem }) => {
          const rows = await fetchUmkmRows({ timeoutMs: 5000 });
          return rows?.length ? rows.map(rowToItem) : null;
        })
        .catch((error) => {
          console.warn("Supabase gagal dibaca, memakai GeoJSON lokal.", error);
          return null;
        });

      const [meta, supaItems] = await Promise.all([metaPromise, supabasePromise]);
      app.meta = meta;
      if (supaItems?.length) {
        app.items = supaItems;
        app.meta.sumberData = "Supabase";
        return true;
      }

      const umkmGeo = await fetchJson("umkm.geojson");
      app.items = umkmGeo.features.map((feature) => ({ ...feature.properties }));
      app.meta.sumberData = "GeoJSON lokal";
      return true;
    }

    const [meta, umkmGeo] = await Promise.all([metaPromise, fetchJson("umkm.geojson")]);
    app.meta = meta;
    app.items = umkmGeo.features.map((feature) => ({ ...feature.properties }));
    app.meta.sumberData = "GeoJSON lokal";
    return true;
  } catch (error) {
    console.error(error);
    return false;
  }
}

export async function ensurePotensiData() {
  if (app.potensi) return app.potensi;
  app.potensi = await fetchJson("analisis-potensi-umkm.geojson", { optional: true });
  return app.potensi;
}

export async function ensureBoundariesData() {
  if (app.boundaries) return app.boundaries;
  app.boundaries = await fetchJson("pekanbaru-kelurahan.geojson");
  return app.boundaries;
}

export async function ensureRoadsData() {
  if (app.roads) return app.roads;
  app.roads = await fetchJson("jalan-utama.geojson", { optional: true });
  return app.roads;
}

export async function ensureBuffersData() {
  if (app.buffers) return app.buffers;
  app.buffers = await fetchJson("buffer-aksesibilitas.geojson", { optional: true });
  return app.buffers;
}
