/**
 * Panel bawah di layar seluler.
 * Tiga posisi: peek (ringkas), half (setengah), full (penuh). Peta diberi
 * offset `--sheet-offset` supaya tombol peta tidak tertutup panel.
 */
import { app } from "./store.js";
import { isMobileViewport } from "../lib/viewport.js";

const SHEET_ORDER = ["peek", "half", "full"];

export function setSheet(mode) {
  if (!isMobileViewport()) return;
  app.els.panel.classList.remove("is-peek", "is-half", "is-full");
  app.els.panel.classList.add(`is-${mode}`);
  window.setTimeout(() => {
    app.map?.updateSize();
    updateSheetOffset();
  }, 340);
}

export function currentSheet() {
  if (app.els.panel.classList.contains("is-peek")) return "peek";
  if (app.els.panel.classList.contains("is-full")) return "full";
  return "half";
}

export function cycleSheet() {
  const index = SHEET_ORDER.indexOf(currentSheet());
  setSheet(SHEET_ORDER[(index + 1) % SHEET_ORDER.length]);
}

/** Tinggi panel yang menutupi peta, dalam piksel (0 di desktop). */
export function updateSheetOffset() {
  if (!app.els.mapShell) return;
  const offset = isMobileViewport() ? Math.max(0, app.els.panel.offsetHeight - 10) : 0;
  app.els.mapShell.style.setProperty("--sheet-offset", `${offset}px`);
}
