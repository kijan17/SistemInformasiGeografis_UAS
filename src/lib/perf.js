/**
 * Pemantau Web Vitals ringan (tanpa dependency).
 * ==============================================
 * Mengumpulkan FCP, LCP, CLS, INP, dan durasi boot di `window.__SEKITAR_PERF__`
 * agar tim dapat mengukur p75/bottleneck nyata langsung dari browser.
 */

const metrics = {
  fcpMs: null,
  lcpMs: null,
  cls: 0,
  inpMs: 0,
  bootMs: null,
};

let started = false;

export function initPerfMonitor() {
  if (started || typeof window === "undefined" || typeof PerformanceObserver === "undefined") {
    return;
  }
  started = true;
  window.__SEKITAR_PERF__ = metrics;

  const observe = (type, onEntry) => {
    try {
      const po = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) onEntry(entry);
      });
      po.observe({ type, buffered: true });
    } catch {
      /* tipe tidak didukung browser ini */
    }
  };

  observe("paint", (entry) => {
    if (entry.name === "first-contentful-paint") {
      metrics.fcpMs = Math.round(entry.startTime);
    }
  });

  observe("largest-contentful-paint", (entry) => {
    metrics.lcpMs = Math.round(entry.startTime);
  });

  observe("layout-shift", (entry) => {
    if (!entry.hadRecentInput) {
      metrics.cls = Number((metrics.cls + entry.value).toFixed(4));
    }
  });

  observe("event", (entry) => {
    if (entry.interactionId && entry.duration > metrics.inpMs) {
      metrics.inpMs = Math.round(entry.duration);
    }
  });
}

export function markBootDone() {
  if (typeof performance !== "undefined") {
    metrics.bootMs = Math.round(performance.now());
  }
}
