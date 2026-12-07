/**
 * Notifikasi dan clipboard.
 * Dipakai hampir semua modul, jadi dipisah agar tidak bergantung pada render.
 */
import { app } from "./store.js";

/** Tampilkan pesan singkat di pojok. Durasi bawaan 3,2 detik. */
export function toast(message, duration = 3200) {
  const { toast: node } = app.els;
  if (!node) return;
  node.textContent = message;
  node.classList.add("is-visible");
  window.clearTimeout(app.timers.toast);
  app.timers.toast = window.setTimeout(() => {
    node.classList.remove("is-visible");
  }, duration);
}

/** Salin teks, dengan cadangan `execCommand` untuk peramban tanpa Clipboard API. */
export async function copyText(text, message) {
  try {
    if (!navigator.clipboard?.writeText) throw new Error("no clipboard");
    await navigator.clipboard.writeText(text);
    toast(message);
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    try {
      document.execCommand("copy");
      toast(message);
    } catch {
      toast("Tidak bisa menyalin otomatis. Salin manual dari teks.");
    } finally {
      area.remove();
    }
  }
}
