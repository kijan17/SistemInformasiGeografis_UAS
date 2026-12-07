/**
 * Dialog filter.
 * ==============
 * Dialog memuat pilihan radius, tier omzet, kelurahan, dan status marketplace.
 * Nilainya dibaca dari `app.state` saat dibuka, lalu ditulis balik saat diterapkan.
 */
import { app } from "./store.js";
import { applyAndRender } from "./render.js";
import { setSheet } from "./sheet.js";
import { isMobileViewport } from "../lib/viewport.js";
import { writeState } from "../core/state.js";

/** Isi pilihan kelurahan dari `meta.kelurahan`, diurutkan dari yang terbanyak. */
export function fillKelurahanOptions() {
  const { els, meta, items } = app;
  const names = Object.entries(meta.kelurahan)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "id"))
    .map(([name, count]) => {
      const option = document.createElement("option");
      option.value = name;
      option.textContent = `${name} (${count})`;
      return option;
    });

  const frag = document.createDocumentFragment();
  names.forEach((option) => frag.appendChild(option));

  // Opsi ini hanya muncul bila memang ada titik yang jatuh di luar batas kelurahan.
  const luar = items.filter((item) => !item.dalamBatas).length;
  if (luar > 0) {
    const outside = document.createElement("option");
    outside.value = "luar";
    outside.textContent = `Luar batas kelurahan (${luar})`;
    frag.appendChild(outside);
  }
  els.filterKelurahan.appendChild(frag);
}

export function openFilterDialog() {
  const { els, state } = app;
  const checked = els.filterForm.querySelector(
    `input[name="filterRadius"][value="${state.radius}"]`
  );
  els.filterForm.querySelectorAll('input[name="filterRadius"]').forEach((radio) => {
    radio.checked = radio === checked;
  });
  els.filterTier.value = state.tier;
  els.filterKelurahan.value = state.kelurahan;
  els.filterMarketplace.checked = state.marketplace;
  if (!els.filterDialog.open) els.filterDialog.showModal();
}

export function applyFilterDialog() {
  const { els, state } = app;
  const checked = els.filterForm.querySelector('input[name="filterRadius"]:checked');
  const nextRadius = checked ? Number(checked.value) : 0;
  const radiusChanged = nextRadius !== state.radius;

  state.radius = nextRadius;
  state.tier = els.filterTier.value;
  state.kelurahan = els.filterKelurahan.value;
  state.marketplace = els.filterMarketplace.checked;

  if (els.filterDialog.open) els.filterDialog.close();
  writeState(state);
  applyAndRender({ fit: radiusChanged });
  if (radiusChanged && isMobileViewport()) setSheet("half");
}

/** Kembalikan isi dialog ke nilai bawaan tanpa menyentuh state aplikasi. */
export function resetFilterDialog() {
  const { els } = app;
  els.filterForm.querySelectorAll('input[name="filterRadius"]').forEach((radio) => {
    radio.checked = radio.value === "0";
  });
  els.filterTier.value = "semua";
  els.filterKelurahan.value = "semua";
  els.filterMarketplace.checked = false;
}
