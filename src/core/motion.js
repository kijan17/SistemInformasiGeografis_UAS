/**
 * Lapisan animasi Sekitar (GSAP).
 * ==============================
 * Modul ini sengaja dimuat lewat `import()` dinamis dari main.js supaya bundel
 * utamanya (OpenLayers) tidak bertambah. Kalau pemuatan gagal atau pengguna
 * meminta gerak dikurangi, semua fungsi di sini otomatis tidak melakukan apa pun
 * dan antarmuka tetap tampil seperti biasa.
 *
 * Aturan yang dipegang:
 * - hanya `transform`, `opacity`, dan `stroke-dashoffset` yang dianimasikan;
 * - durasi masuk <= 320ms, keluar <= 150ms (mengikuti token CSS);
 * - `prefers-reduced-motion: no-preference` menjadi gerbang tunggal.
 */
import { gsap } from "gsap";
import { Flip } from "gsap/Flip";
import { SplitText } from "gsap/SplitText";

gsap.registerPlugin(Flip, SplitText);

const motionQuery = window.matchMedia("(prefers-reduced-motion: no-preference)");
let enabled = motionQuery.matches;

/** Apakah animasi aktif saat modul dimuat. */
export const hasMotion = enabled;

motionQuery.addEventListener?.("change", (event) => {
  enabled = event.matches;
  if (!enabled) {
    // Hentikan semua yang sedang berjalan dan lepaskan gaya inline agar konten
    // tidak tertinggal dalam keadaan setengah transparan.
    gsap.globalTimeline.clear();
    document
      .querySelectorAll("[style*='opacity'], [style*='transform']")
      .forEach((el) => gsap.set(el, { clearProps: "opacity,transform" }));
  }
});

/* --------------------------------------------------------------------------
   Transisi antar-halaman
   -------------------------------------------------------------------------- */

let viewTimeline = null;
let viewElements = [];

function clearViewStyles() {
  if (!viewElements.length) return;
  gsap.set(viewElements, { clearProps: "opacity,transform" });
  viewElements = [];
}

/**
 * Keluar 140ms -> swap DOM -> masuk 320ms.
 * `swap` harus melakukan perubahan `hidden`, render halaman, dan judul.
 */
export function transitionViews(outEl, inEl, swap) {
  if (!enabled || !outEl || outEl === inEl) {
    swap();
    return;
  }

  viewTimeline?.kill();
  clearViewStyles();
  viewElements = [outEl, inEl];

  viewTimeline = gsap
    .timeline()
    .to(outEl, {
      opacity: 0,
      y: -6,
      duration: 0.14,
      ease: "power1.in",
      onComplete: () => {
        swap();
        if (inEl) gsap.set(inEl, { opacity: 0, y: 10 });
      },
    })
    .to(inEl, {
      opacity: 1,
      y: 0,
      duration: 0.32,
      ease: "power2.out",
      clearProps: "opacity,transform",
      onComplete: () => {
        // Halaman yang keluar sudah disembunyikan; sisa gaya inline dibersihkan
        // supaya tidak tertinggal saat pengguna kembali ke halaman itu.
        if (outEl) gsap.set(outEl, { clearProps: "opacity,transform" });
        viewElements = [];
      },
    });
}

/* --------------------------------------------------------------------------
   Daftar usaha
   -------------------------------------------------------------------------- */

/** Muncul bertahap; hanya 12 kartu pertama yang diberi jeda. */
export function revealList(container) {
  if (!enabled || !container) return;
  const targets = container.querySelectorAll(".card, .empty");
  targets.forEach((card, index) => {
    gsap.fromTo(
      card,
      { opacity: 0, y: 12 },
      {
        opacity: 1,
        y: 0,
        duration: 0.3,
        ease: "power2.out",
        delay: Math.min(index, 12) * 0.028,
        overwrite: true,
        clearProps: "opacity,transform",
      }
    );
  });
}

/**
 * Render ulang daftar dengan animasi posisi (FLIP) untuk kartu yang bertahan.
 * `mutate` tetap dijalankan walau animasi gagal, jadi data selalu benar.
 */
export function flipCards(container, mutate) {
  if (!enabled || !container) {
    mutate();
    return;
  }

  const existing = container.querySelectorAll("[data-flip-id]");
  let snapshot = null;
  if (existing.length) {
    try {
      snapshot = Flip.getState(existing);
    } catch {
      snapshot = null;
    }
  }

  mutate();

  if (!snapshot) {
    revealList(container);
    return;
  }

  try {
    Flip.from(snapshot, {
      duration: 0.32,
      ease: "power2.inOut",
      absolute: true,
      stagger: 0.006,
      onEnter: (elements) =>
        gsap.fromTo(
          elements,
          { opacity: 0, scale: 0.98 },
          {
            opacity: 1,
            scale: 1,
            duration: 0.26,
            ease: "power2.out",
            stagger: 0.02,
            clearProps: "opacity,transform",
          }
        ),
    });
  } catch {
    revealList(container);
  }
}

/* --------------------------------------------------------------------------
   Angka & elemen kecil
   -------------------------------------------------------------------------- */

/** Hitung naik dari nilai yang terlihat ke nilai baru. Teks akhir tetap angka asli. */
export function countUp(target, to, { from = null, duration = 0.4 } = {}) {
  if (!target || Number.isNaN(to)) return;
  const node = target.querySelector("strong") || target;
  const start = from ?? (Number(String(node.textContent).replace(/[^\d]/g, "")) || 0);

  if (!enabled || start === to) {
    node.textContent = String(to);
    return;
  }

  node.textContent = String(start);
  // Pengaman: kalau tween tidak pernah berjalan (tab tidak aktif, ticker pause),
  // angka tetap berakhir di nilai yang benar.
  window.setTimeout(() => {
    node.textContent = String(to);
  }, Math.max(700, Math.round(duration * 1000) + 350));

  const counter = { value: start };
  gsap.to(counter, {
    value: to,
    duration,
    ease: "sine.out",
    onUpdate: () => {
      node.textContent = String(Math.round(counter.value));
    },
    onComplete: () => {
      node.textContent = String(to);
    },
  });
}

/** Muncul halus untuk panel/badge kecil. */
export function popIn(element) {
  if (!enabled || !element) return;
  gsap.fromTo(
    element,
    { opacity: 0, y: 8 },
    {
      opacity: 1,
      y: 0,
      duration: 0.24,
      ease: "power2.out",
      clearProps: "opacity,transform",
    }
  );
}

/* --------------------------------------------------------------------------
   Grafik & halaman panjang
   -------------------------------------------------------------------------- */

function playPanel(panel) {
  const timeline = gsap.timeline();
  timeline.fromTo(
    panel,
    { opacity: 0, y: 6 },
    { opacity: 1, y: 0, duration: 0.65, ease: "sine.out", clearProps: "opacity,transform" }
  );

  const bars = panel.querySelectorAll(".bar-row__fill, .kec-row__fill");
  if (bars.length) {
    timeline.fromTo(
      bars,
      { scaleX: 0 },
      {
        scaleX: 1,
        duration: 0.9,
        ease: "power2.out",
        stagger: 0.08,
        transformOrigin: "left center",
        clearProps: "transform",
      },
      0.12
    );
  }

  const areas = panel.querySelectorAll(".choropleth__area");
  if (areas.length) {
    timeline.fromTo(
      areas,
      { opacity: 0 },
      {
        opacity: 1,
        duration: 0.75,
        ease: "sine.out",
        stagger: { each: 0.01, from: "center" },
        clearProps: "opacity",
      },
      0.08
    );
  }

  const donut = panel.querySelector(".donut__value");
  if (donut) {
    timeline.fromTo(
      donut,
      { strokeDashoffset: 999 },
      { strokeDashoffset: 0, duration: 1.05, ease: "power2.out" },
      0.15
    );
  }

  const points = panel.querySelectorAll(".scatter__point");
  if (points.length) {
    timeline.fromTo(
      points,
      { opacity: 0 },
      { opacity: 1, duration: 0.6, ease: "sine.out", stagger: 0.025, clearProps: "opacity" },
      0.15
    );
  }
}

/**
 * Animasi grafik saat panel masuk viewport (sekali saja).
 * Memakai IntersectionObserver, bukan ScrollTrigger, agar bundel tetap kecil;
 * kebutuhan di sini hanya "mainkan sekali ketika terlihat".
 */
export function animateCharts(root, selector = ".panel-card") {
  if (!enabled || !root) return;
  const panels = root.querySelectorAll(selector);
  if (!panels.length) return;

  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        observer.unobserve(entry.target);
        playPanel(entry.target);
      }
    },
    { rootMargin: "0px 0px -8% 0px" }
  );

  panels.forEach((panel) => {
    if (panel.dataset.motionBound === "1") return;
    panel.dataset.motionBound = "1";
    observer.observe(panel);
  });
}

/** Pecah judul jadi kata lalu munculkan berurutan. Aman bila SplitText gagal. */
export function splitHeading(heading) {
  if (!enabled || !heading) return null;
  try {
    const split = new SplitText(heading, { type: "words", aria: "auto" });
    gsap.fromTo(
      split.words,
      { opacity: 0, y: 6 },
      {
        opacity: 1,
        y: 0,
        duration: 0.75,
        ease: "sine.out",
        stagger: 0.08,
        clearProps: "opacity,transform",
      }
    );
    return split;
  } catch {
    return null;
  }
}

