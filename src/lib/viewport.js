/**
 * Breakpoint seluler.
 * Nilainya harus sama dengan `--bp` yang dipakai media query di CSS (880 px).
 */
const MOBILE_QUERY = "(max-width: 880px)";
const mobile = window.matchMedia(MOBILE_QUERY);

/** Apakah tata letak seluler (panel bawah) sedang aktif. */
export function isMobileViewport() {
  return mobile.matches;
}

/** Jalankan handler saat breakpoint berubah, misalnya untuk memperbarui layout. */
export function onMobileChange(handler) {
  mobile.addEventListener("change", handler);
}
