import { createClient } from "@supabase/supabase-js";

// Dashboard Supabase menampilkan URL dengan akhiran /rest/v1; createClient hanya
// menerima URL dasar project, jadi akhiran itu dibuang bila ikut tersalin.
const url = (import.meta.env.VITE_SUPABASE_URL || "")
  .trim()
  .replace(/\/+$/, "")
  .replace(/\/rest\/v1$/, "");
const rawKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || "").trim();

// Kunci `sb_secret_...` hanya untuk server. Menaruhnya di VITE_ berarti kunci itu
// ikut terkirim ke browser, jadi kunci seperti itu diabaikan dan tidak dipakai.
if (rawKey.startsWith("sb_secret_")) {
  console.warn(
    "[Supabase] VITE_SUPABASE_ANON_KEY berisi secret key. Ganti dengan publishable key " +
      "(sb_publishable_...) atau anon key; aplikasi memakai GeoJSON lokal sampai diperbaiki."
  );
}
const anonKey = rawKey.startsWith("sb_secret_") ? "" : rawKey;

export const isSupabaseConfigured = Boolean(url && anonKey);

export const supabase = isSupabaseConfigured
  ? createClient(url, anonKey, { auth: { persistSession: false } })
  : null;

/** Baris tabel `umkm` → bentuk properti yang dipakai seluruh UI. */
export function rowToItem(row) {
  return {
    id: row.id,
    slug: row.slug,
    nama: row.nama,
    kategori: row.kategori,
    jenisAsli: row.jenis_asli,
    lat: Number(row.lat),
    lon: Number(row.lon),
    kelurahan: row.kelurahan,
    kecamatan: row.kecamatan,
    dalamBatas: row.dalam_batas,
    jarakBatasM: row.jarak_batas_m,
    omzet: Number(row.omzet),
    omzetTier: row.omzet_tier,
    omzetLabel: row.omzet_label,
    pekerja: row.pekerja,
    lamaUsaha: row.lama_usaha == null ? null : Number(row.lama_usaha),
    marketplace: row.marketplace,
    digitalisasi: row.digitalisasi,
    elevasi: row.elevasi == null ? null : Number(row.elevasi),
    dicatatPada: row.dicatat_pada ?? "",
    titikBersama: row.titik_bersama ?? 1,
  };
}

const UMKM_COLUMNS =
  "id,slug,nama,kategori,jenis_asli,lat,lon,kelurahan,kecamatan,dalam_batas,jarak_batas_m,omzet,omzet_tier,omzet_label,pekerja,lama_usaha,marketplace,digitalisasi,elevasi,dicatat_pada,titik_bersama";

/** Ambil semua UMKM dari Supabase (kolom eksplisit + timeout). Melempar error bila gagal. */
export async function fetchUmkmRows({ timeoutMs = 5000 } = {}) {
  if (!supabase) return null;
  let query = supabase.from("umkm").select(UMKM_COLUMNS).order("id");
  if (typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function") {
    query = query.abortSignal(AbortSignal.timeout(timeoutMs));
  }
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data;
}
