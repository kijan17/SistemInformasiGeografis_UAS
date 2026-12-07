/**
 * Maket 3D Pekanbaru — Halaman Home Sekitar.
 * ==========================================
 * Dimuat secara dinamis (lazy import) saat view Home aktif agar Three.js tidak
 * membebani bundel Jelajah, Insight, atau Tentang.
 *
 * Catatan durasi gerak:
 * - Pengecualian khusus adegan 3D: animasi intro, fokus kamera, ratakan/timbulkan,
 *   dan kembali ke utara berdurasi 0,4–1,4 detik agar perpindahan spasial tetap
 *   nyaman dibaca. Elemen UI (kartu, tombol, transisi view) tetap ≤ 320 ms.
 * - Tidak ada gerak ambient (awan, cahaya bergerak, pin melayang).
 * - Saat `prefers-reduced-motion: reduce`, seluruh animasi dimatikan dan adegan
 *   langsung tampil pada kondisi akhir.
 */
import * as THREE from "three";
import { gsap } from "gsap";
import { CATEGORY_LABELS, categoryIconSvg } from "../lib/icons.js";
import { potensiColor } from "../lib/geo.js";
import { isMobileViewport } from "../lib/viewport.js";

const CAT_KEYS = ["kuliner", "retail", "jasa", "sembako", "galon"];
const MAX_PINS = 80;
const CAP_PER_KEL = 12;
const MIN_PIN_DIST = 0.34;
const PITCH_MIN = -0.35;
const PITCH_MAX = 0.25;
const ZOOM_MIN = 0.8;
const ZOOM_MAX = 2.2;
const ZOOM_STEP = 0.25;
const TAU = Math.PI * 2;
const RETURN_IDLE_MS = 5000;
const RADAR_COUNT = 3;
const RADAR_PERIOD = 3.6;
const BIRD_COUNT = 6;

function readToken(name, fallback = "") {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || fallback;
}

function readCategoryColors() {
  const map = {};
  const probe = document.createElement("i");
  probe.hidden = true;
  document.body.appendChild(probe);
  for (const key of CAT_KEYS) {
    probe.setAttribute("data-cat", key);
    const val = getComputedStyle(probe).getPropertyValue("--cat").trim();
    map[key] = val || readToken("--brand");
  }
  probe.remove();
  return map;
}

function outerRing(geometry) {
  if (!geometry) return null;
  if (geometry.type === "Polygon") return geometry.coordinates?.[0] || null;
  if (geometry.type === "MultiPolygon") {
    let best = null;
    for (const poly of geometry.coordinates || []) {
      const ring = poly?.[0];
      if (ring && (!best || ring.length > best.length)) best = ring;
    }
    return best;
  }
  return null;
}

function computeBounds(features) {
  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  for (const feature of features) {
    const ring = outerRing(feature.geometry);
    if (!ring) continue;
    for (const [lon, lat] of ring) {
      if (lon < minLon) minLon = lon;
      if (lon > maxLon) maxLon = lon;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    }
  }
  const cLon = (minLon + maxLon) / 2;
  const cLat = (minLat + maxLat) / 2;
  const cosLat = Math.cos((cLat * Math.PI) / 180);
  const spanX = (maxLon - minLon) * cosLat;
  const spanY = maxLat - minLat;
  const scale = 11.4 / Math.max(spanX, spanY, 1e-6);
  return { cLon, cLat, cosLat, scale };
}

function createPinTexture(catKey, fillColor, strokeColor) {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 160;
  const ctx = canvas.getContext("2d");

  const drawBase = () => {
    ctx.clearRect(0, 0, 128, 160);
    ctx.shadowColor = "rgba(0,0,0,0.3)";
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 3;
    ctx.beginPath();
    ctx.moveTo(64, 152);
    ctx.bezierCurveTo(30, 112, 14, 92, 14, 60);
    ctx.arc(64, 60, 50, Math.PI, 0);
    ctx.bezierCurveTo(114, 92, 98, 112, 64, 152);
    ctx.closePath();
    ctx.fillStyle = fillColor;
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.lineWidth = 5;
    ctx.strokeStyle = strokeColor;
    ctx.stroke();
  };

  drawBase();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;

  const svgMarkup = categoryIconSvg(catKey, strokeColor);
  const img = new Image();
  img.onload = () => {
    drawBase();
    ctx.drawImage(img, 36, 32, 56, 56);
    texture.needsUpdate = true;
  };
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkup)}`;

  return texture;
}

function createShadowTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, "rgba(0,0,0,0.32)");
  grad.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * Latar kontur topografi interaktif 60 FPS (zero-allocation marching squares):
 * - 15 level kontur rapat membentuk bukit & lembah organik.
 * - Label elevasi khas Pekanbaru (15m–55m) terjangkar pada kolom tetap agar
 *   meluncur mulus tanpa melompat saat kursor bergerak.
 * - Kursor mengangkat bukit halus di medan elevasi; klik memancarkan riak gelombang.
 */
function createTopoRenderer(topoCanvas, paperColor, accentColor, bgColor) {
  if (!topoCanvas) {
    return { resize() {}, draw() {}, setCursor() {}, leaveCursor() {}, addRipple() {} };
  }
  const ctx = topoCanvas.getContext("2d");
  if (!ctx) {
    return { resize() {}, draw() {}, setCursor() {}, leaveCursor() {}, addRipple() {} };
  }

  let width = 1;
  let height = 1;
  let cols = 56;
  let rows = 34;
  let grid = new Float32Array((cols + 1) * (rows + 1));
  let labelCols = [10, 24, 38, 48];

  let targetX = -9999;
  let targetY = -9999;
  let cursorX = -9999;
  let cursorY = -9999;
  let cursorTargetStrength = 0;
  let cursorStrength = 0;
  const ripples = [];

  const CASES = [
    [],
    [3, 2],
    [2, 1],
    [3, 1],
    [0, 1],
    [0, 3, 2, 1],
    [0, 2],
    [0, 3],
    [0, 3],
    [0, 2],
    [0, 1, 3, 2],
    [0, 1],
    [3, 1],
    [2, 1],
    [3, 2],
    [],
  ];

  const LEVELS = [
    -1.05, -0.9, -0.75, -0.6, -0.45, -0.3, -0.15, 0.0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.9, 1.05,
  ];
  const INDEX_LABELS = {
    2: "15m",
    5: "25m",
    8: "35m",
    11: "45m",
    14: "55m",
  };

  function resize(w, h) {
    width = Math.max(1, w);
    height = Math.max(1, h);
    topoCanvas.width = Math.round(width);
    topoCanvas.height = Math.round(height);
    cols = Math.max(36, Math.min(62, Math.round(width / 23)));
    rows = Math.max(24, Math.min(38, Math.round(height / 23)));
    grid = new Float32Array((cols + 1) * (rows + 1));
    labelCols = [
      Math.round(cols * 0.18),
      Math.round(cols * 0.42),
      Math.round(cols * 0.68),
      Math.round(cols * 0.86),
    ];
  }

  function setCursor(x, y) {
    if (cursorStrength < 0.01) {
      cursorX = x;
      cursorY = y;
    }
    targetX = x;
    targetY = y;
    cursorTargetStrength = 1;
  }

  function leaveCursor() {
    cursorTargetStrength = 0;
  }

  function addRipple(x, y, nowSec) {
    ripples.push({ x, y, t0: nowSec });
    if (ripples.length > 4) ripples.shift();
  }

  // Buffer hasil label tanpa alokasi ulang tiap frame
  const maxLabels = 24;
  const lbX = new Float32Array(maxLabels);
  const lbY = new Float32Array(maxLabels);
  const lbA = new Float32Array(maxLabels);
  const lbT = new Array(maxLabels);

  function draw(t, interactive = true) {
    if (interactive) {
      cursorX += (targetX - cursorX) * 0.22;
      cursorY += (targetY - cursorY) * 0.22;
      cursorStrength += (cursorTargetStrength - cursorStrength) * 0.14;
    } else {
      cursorStrength = 0;
      ripples.length = 0;
    }

    for (let i = ripples.length - 1; i >= 0; i--) {
      if (t - ripples[i].t0 > 2.6) ripples.splice(i, 1);
    }

    const stride = cols + 1;
    const cellW = width / cols;
    const cellH = height / rows;
    const uScale = (width / height) * 0.78 / cols;
    const invRows = 1 / rows;
    const invSigma2 = 1 / (2 * 135 * 135);
    const maxCursorD2 = 2 * 135 * 135 * 4.5;
    const hasCursor = cursorStrength > 0.004;
    const cursorAmp = 0.58 * cursorStrength;
    const rippleCount = ripples.length;

    const t1 = t * 0.12;
    const t2 = t * 0.09;
    const t3 = t * 0.08;
    const t4 = t * 0.06;
    const t5 = t * 0.1;
    const t6 = t * 0.07;

    for (let r = 0; r <= rows; r++) {
      const py = r * cellH;
      const v = r * invRows;
      const cosV = Math.cos(v * 2.4 - t2) * 0.52;
      const rowOffset = r * stride;
      const dv1 = v - 0.48;
      const dv2 = v - 0.62;
      const dv1Sq = dv1 * dv1;
      const dv2Sq = dv2 * dv2;
      const dyC = py - cursorY;
      const dyCSq = dyC * dyC;

      for (let c = 0; c <= cols; c++) {
        const px = c * cellW;
        const u = c * uScale;
        const du1 = u - 0.55;
        const du2 = u - 1.25;
        let val =
          Math.sin(u * 2.6 + t1) * cosV +
          Math.sin((u * 1.9 - v * 2.2) * 1.55 + t3) * 0.34 +
          Math.cos((u * 3.8 + v * 3.1) * 0.85 - t4) * 0.22 +
          Math.sin(Math.sqrt(du1 * du1 + dv1Sq) * 5.2 - t5) * 0.28 +
          Math.cos(Math.sqrt(du2 * du2 + dv2Sq) * 4.6 + t6) * 0.24;

        if (hasCursor) {
          const dxC = px - cursorX;
          const d2 = dxC * dxC + dyCSq;
          if (d2 < maxCursorD2) {
            val += cursorAmp * Math.exp(-d2 * invSigma2);
          }
        }

        for (let ri = 0; ri < rippleCount; ri++) {
          const rp = ripples[ri];
          const age = t - rp.t0;
          const radius = age * 260;
          const dist = Math.hypot(px - rp.x, py - rp.y);
          const diff = dist - radius;
          if (diff > -150 && diff < 150) {
            const env = Math.exp(-(diff * diff) / 4232) * (1 - age / 2.6);
            val += Math.sin(diff * 0.065) * 0.42 * env;
          }
        }

        grid[rowOffset + c] = val;
      }
    }

    ctx.clearRect(0, 0, width, height);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    let lbCount = 0;
    const minY = 85;
    const maxY = height - 65;

    for (let li = 0; li < LEVELS.length; li++) {
      const level = LEVELS[li];
      const labelText = INDEX_LABELS[li] || null;
      const isIndex = labelText !== null;

      ctx.beginPath();

      for (let r = 0; r < rows; r++) {
        const row0 = r * stride;
        const row1 = row0 + stride;
        const y0 = r * cellH;
        const y1 = y0 + cellH;

        for (let c = 0; c < cols; c++) {
          const tl = grid[row0 + c];
          const tr = grid[row0 + c + 1];
          const br = grid[row1 + c + 1];
          const bl = grid[row1 + c];

          // Lewati sel kosong secara cepat sebelum cek bitmask
          if (
            (tl < level && tr < level && br < level && bl < level) ||
            (tl >= level && tr >= level && br >= level && bl >= level)
          ) {
            continue;
          }

          const mask =
            (tl >= level ? 8 : 0) |
            (tr >= level ? 4 : 0) |
            (br >= level ? 2 : 0) |
            (bl >= level ? 1 : 0);

          const segs = CASES[mask];
          const x0 = c * cellW;
          const x1 = x0 + cellW;
          const isLabelCol =
            isIndex &&
            lbCount < maxLabels &&
            (c === labelCols[0] || c === labelCols[1] || c === labelCols[2] || c === labelCols[3]);

          for (let s = 0; s < segs.length; s += 2) {
            const e1 = segs[s];
            const e2 = segs[s + 1];

            let px1;
            let py1;
            if (e1 === 0) {
              const d = tr - tl;
              px1 = x0 + (Math.abs(d) < 1e-6 ? 0.5 : (level - tl) / d) * cellW;
              py1 = y0;
            } else if (e1 === 1) {
              const d = br - tr;
              px1 = x1;
              py1 = y0 + (Math.abs(d) < 1e-6 ? 0.5 : (level - tr) / d) * cellH;
            } else if (e1 === 2) {
              const d = br - bl;
              px1 = x0 + (Math.abs(d) < 1e-6 ? 0.5 : (level - bl) / d) * cellW;
              py1 = y1;
            } else {
              const d = bl - tl;
              px1 = x0;
              py1 = y0 + (Math.abs(d) < 1e-6 ? 0.5 : (level - tl) / d) * cellH;
            }

            let px2;
            let py2;
            if (e2 === 0) {
              const d = tr - tl;
              px2 = x0 + (Math.abs(d) < 1e-6 ? 0.5 : (level - tl) / d) * cellW;
              py2 = y0;
            } else if (e2 === 1) {
              const d = br - tr;
              px2 = x1;
              py2 = y0 + (Math.abs(d) < 1e-6 ? 0.5 : (level - tr) / d) * cellH;
            } else if (e2 === 2) {
              const d = br - bl;
              px2 = x0 + (Math.abs(d) < 1e-6 ? 0.5 : (level - bl) / d) * cellW;
              py2 = y1;
            } else {
              const d = bl - tl;
              px2 = x0;
              py2 = y0 + (Math.abs(d) < 1e-6 ? 0.5 : (level - tl) / d) * cellH;
            }

            ctx.moveTo(px1, py1);
            ctx.lineTo(px2, py2);

            if (isLabelCol) {
              const mx = (px1 + px2) * 0.5;
              const my = (py1 + py2) * 0.5;
              if (my > minY && my < maxY) {
                let tooClose = false;
                for (let k = 0; k < lbCount; k++) {
                  const dx = lbX[k] - mx;
                  const dy = lbY[k] - my;
                  if (dx * dx + dy * dy < 32400) {
                    tooClose = true;
                    break;
                  }
                }
                if (!tooClose) {
                  let angle = Math.atan2(py2 - py1, px2 - px1);
                  if (angle > Math.PI / 2) angle -= Math.PI;
                  if (angle < -Math.PI / 2) angle += Math.PI;
                  lbX[lbCount] = mx;
                  lbY[lbCount] = my;
                  lbA[lbCount] = angle;
                  lbT[lbCount] = labelText;
                  lbCount++;
                }
              }
            }
          }
        }
      }

      ctx.strokeStyle = isIndex ? accentColor : paperColor;
      ctx.globalAlpha = isIndex ? 0.2 : 0.1;
      ctx.lineWidth = isIndex ? 1.15 : 0.85;
      ctx.stroke();
    }

    if (lbCount > 0) {
      ctx.font = '600 10px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (let i = 0; i < lbCount; i++) {
        ctx.save();
        ctx.translate(lbX[i], lbY[i]);
        ctx.rotate(lbA[i]);
        ctx.globalAlpha = 0.85;
        ctx.fillStyle = bgColor;
        ctx.fillRect(-15, -6, 30, 12);
        ctx.globalAlpha = 0.42;
        ctx.fillStyle = accentColor;
        ctx.fillText(lbT[i], 0, 0.5);
        ctx.restore();
      }
    }

    ctx.globalAlpha = 1;
  }

  return { resize, draw, setCursor, leaveCursor, addRipple };
}

/**
 * Pasang maket 3D dan seluruh interaksi halaman Home.
 * @returns {{ pause: () => void, resume: () => void }}
 */
export function mountHomeScene({ root, potensi, items }) {
  const topoCanvas = root.querySelector("#homeTopo");
  const canvas = root.querySelector("#homeCanvas");
  const pillsEl = root.querySelector("#homePills");
  const capEl = root.querySelector("#homeCap");
  const exploreBtn = root.querySelector("#homeExploreBtn");
  const reliefBtn = root.querySelector("#homeReliefBtn");
  const loadEl = root.querySelector("#homeLoad");
  const loadCountEl = root.querySelector("#homeLoadCount");
  const loadBarEl = root.querySelector("#homeLoadBar");
  const compassEl = root.querySelector("#homeCompass");
  const zoomInBtn = root.querySelector("#homeZoomIn");
  const zoomOutBtn = root.querySelector("#homeZoomOut");
  const panBtn = root.querySelector("#homePanBtn");
  const vfxBtn = root.querySelector("#homeVfxBtn");
  const cardEl = root.querySelector("#homeCard");
  const cardCloseEl = root.querySelector("#homeCardClose");
  const cardNameEl = root.querySelector("#homeCardName");
  const cardKecEl = root.querySelector("#homeCardKec");
  const cardMetaEl = root.querySelector("#homeCardMeta");
  const cardLinkEl = root.querySelector("#homeCardLink");
  const titleLines = root.querySelectorAll("#homeTitle span");

  const reduceQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  let reduced = reduceQuery.matches;

  // Hitung jumlah per kategori dan per (kategori, kelurahan)
  const catCounts = Object.fromEntries(CAT_KEYS.map((k) => [k, 0]));
  const perCatKel = Object.fromEntries(CAT_KEYS.map((k) => [k, {}]));
  for (const item of items) {
    if (!Object.hasOwn(catCounts, item.kategori)) continue;
    catCounts[item.kategori]++;
    const bucket = perCatKel[item.kategori];
    bucket[item.kelurahan] = (bucket[item.kelurahan] || 0) + 1;
  }

  let curCat = null; // null = Semua
  let flat = false;
  let capped = false;
  let selCell = null;

  function exploreHrefFor(catKey) {
    return catKey ? `?view=explore&kat=${encodeURIComponent(catKey)}` : "?view=explore";
  }

  function kelurahanHrefFor(name, catKey) {
    const params = new URLSearchParams({ view: "explore", kel: name });
    if (catKey) params.set("kat", catKey);
    return `?${params.toString()}`;
  }

  function updateCaption() {
    const label = curCat ? `usaha ${CATEGORY_LABELS[curCat].toLowerCase()}` : "usaha";
    capEl.textContent =
      (flat
        ? `Tampilan rata. Pin tetap menandai lokasi ${label}.`
        : `Tinggi blok menunjukkan jumlah ${label} di tiap kelurahan.`) +
      (capped ? " Pin mewakili sebagian usaha." : "");
  }

  function updateLinks() {
    if (exploreBtn) exploreBtn.setAttribute("href", exploreHrefFor(curCat));
    if (selCell && cardLinkEl) {
      cardLinkEl.setAttribute("href", kelurahanHrefFor(selCell.name, curCat));
    }
  }

  // Bangun chip kategori (Semua + 5 kategori)
  pillsEl.innerHTML = "";
  const allCats = [
    { key: null, label: "Semua", count: items.length },
    ...CAT_KEYS.map((key) => ({ key, label: CATEGORY_LABELS[key], count: catCounts[key] })),
  ];
  const pillButtons = allCats.map((entry, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "home__pill" + (idx === 0 ? " is-active" : "");
    btn.setAttribute("aria-pressed", String(idx === 0));
    if (entry.key) btn.setAttribute("data-cat", entry.key);
    btn.innerHTML = `<i aria-hidden="true"></i><span>${entry.label}</span><small>${entry.count}</small>`;
    pillsEl.appendChild(btn);
    return { btn, key: entry.key };
  });

  // Inisialisasi WebGL dengan fallback aman bila tidak tersedia
  let renderer = null;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  } catch (error) {
    console.warn("WebGL tidak tersedia untuk maket 3D Home:", error);
    if (loadEl) loadEl.hidden = true;
    titleLines.forEach((line) => line.classList.add("is-filled"));
    updateCaption();
    updateLinks();
    pillButtons.forEach(({ btn, key }) => {
      btn.addEventListener("click", () => {
        curCat = key;
        pillButtons.forEach((p) => {
          const active = p.key === curCat;
          p.btn.classList.toggle("is-active", active);
          p.btn.setAttribute("aria-pressed", String(active));
        });
        updateCaption();
        updateLinks();
      });
    });
    return { pause() {}, resume() {} };
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
  camera.position.set(0, 13, 5.2);
  camera.lookAt(0, 0, 0);

  const hemi = new THREE.HemisphereLight(0xffffff, 0x887766, 1.45);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 1.15);
  sun.position.set(6, 12, 5);
  scene.add(sun);

  const island = new THREE.Group();
  const body = new THREE.Group();
  island.add(body);
  scene.add(island);

  // Warna mengikuti Legenda (kategori dari token [data-cat], potensi dari geo.js)
  const catColors = readCategoryColors();
  const palette = {
    empty: potensiColor("Tidak Ada Data"),
    sedang: potensiColor("Sedang"),
    rendah: potensiColor("Rendah"),
    paper: readToken("--paper-50"),
    accent: readToken("--accent"),
  };
  const emptyColor = new THREE.Color(palette.empty);

  // Proyeksi 83 poligon kelurahan dari analisis-potensi-umkm.geojson
  const features = potensi?.features || [];
  const bounds = computeBounds(features);
  const project = (lon, lat) => ({
    x: (lon - bounds.cLon) * bounds.cosLat * bounds.scale,
    y: (lat - bounds.cLat) * bounds.scale,
  });

  const cells = [];
  const byName = new Map();

  for (const feature of features) {
    const ring = outerRing(feature.geometry);
    if (!ring || ring.length < 3) continue;
    const props = feature.properties || {};
    const pts = ring.map(([lon, lat]) => project(lon, lat));
    let cx = 0;
    let cy = 0;
    for (const pt of pts) {
      cx += pt.x;
      cy += pt.y;
    }
    cx /= pts.length;
    cy /= pts.length;

    const shape = new THREE.Shape();
    pts.forEach((pt, idx) => {
      const sx = cx + (pt.x - cx) * 0.965;
      const sy = cy + (pt.y - cy) * 0.965;
      if (idx === 0) shape.moveTo(sx, sy);
      else shape.lineTo(sx, sy);
    });

    const jumlah = Number(props.jumlah_umkm) || 0;
    const kelas = props.kelas_potensi || "Tidak Ada Data";
    const has = jumlah > 0;
    const height = has ? 0.1 + Math.sqrt(jumlah) * 0.17 : 0.1;

    const baseColor = new THREE.Color(has ? potensiColor(kelas) : palette.empty);
    const mesh = new THREE.Mesh(
      new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false }),
      new THREE.MeshLambertMaterial({ color: baseColor.clone() })
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.scale.z = reduced ? height : 0.02;
    body.add(mesh);

    const cell = {
      name: props.kelurahan || "",
      kec: props.kecamatan || "",
      u: jumlah,
      kelas,
      has,
      h: height,
      x: cx,
      z: -cy,
      mesh,
      base: baseColor,
    };
    mesh.userData.cell = cell;
    cells.push(cell);
    byName.set(cell.name, cell);
  }

  // Bayangan lembut di bawah maket
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(13, 13),
    new THREE.MeshBasicMaterial({
      map: createShadowTexture(),
      transparent: true,
      depthWrite: false,
    })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = -3.4;
  island.add(shadow);

  // Pin usaha dari umkm.geojson / app.items dengan sampling & anti-tumpuk
  const grouped = new Map();
  for (const item of items) {
    if (item.lon == null || item.lat == null) continue;
    const list = grouped.get(item.kelurahan) || [];
    list.push(item);
    grouped.set(item.kelurahan, list);
  }

  let pins = [];
  for (const [kelName, list] of grouped.entries()) {
    const sorted = list
      .slice()
      .sort((a, b) => CAT_KEYS.indexOf(a.kategori) - CAT_KEYS.indexOf(b.kategori));
    let picked = sorted;
    if (sorted.length > CAP_PER_KEL) {
      picked = [];
      for (let t = 0; t < CAP_PER_KEL; t++) {
        picked.push(sorted[Math.floor(((t + 0.5) * sorted.length) / CAP_PER_KEL)]);
      }
    }
    const cell = byName.get(kelName) || null;
    for (const item of picked) {
      const pt = project(item.lon, item.lat);
      const top = (cell ? cell.h : 0.1) + 0.34;
      pins.push({
        x: pt.x,
        z: -pt.y,
        cell,
        top,
        cat: item.kategori,
        y: reduced ? top : 12,
        s: 1,
        lift: 0,
        vis: reduced,
        sp: null,
      });
    }
  }

  if (pins.length > MAX_PINS) {
    const step = Math.ceil(pins.length / MAX_PINS);
    pins = pins.filter((_, idx) => idx % step === 0);
  }
  capped = items.length > pins.length;

  // Jarak halus agar pin yang berdekatan tidak saling menumpuk
  for (let iter = 0; iter < 24; iter++) {
    for (let i = 0; i < pins.length; i++) {
      for (let j = i + 1; j < pins.length; j++) {
        let dx = pins[j].x - pins[i].x;
        let dz = pins[j].z - pins[i].z;
        let dist = Math.hypot(dx, dz);
        if (dist < MIN_PIN_DIST) {
          const push = MIN_PIN_DIST - dist;
          if (dist < 1e-4) {
            dx = Math.cos(i * 2.4);
            dz = Math.sin(i * 2.4);
            dist = 1;
          }
          const ux = dx / dist;
          const uz = dz / dist;
          pins[i].x -= (ux * push) / 2;
          pins[i].z -= (uz * push) / 2;
          pins[j].x += (ux * push) / 2;
          pins[j].z += (uz * push) / 2;
        }
      }
    }
  }

  // Sprite billboard tetesan dengan ikon kategori dari icons.js
  const pinMats = {};
  for (const key of CAT_KEYS) {
    pinMats[key] = new THREE.SpriteMaterial({
      map: createPinTexture(key, catColors[key], palette.paper),
      transparent: true,
    });
  }
  for (const pin of pins) {
    const mat = pinMats[pin.cat] || pinMats.kuliner;
    const sprite = new THREE.Sprite(mat);
    sprite.center.set(0.5, 0);
    sprite.visible = reduced;
    body.add(sprite);
    pin.sp = sprite;
  }

  function writePins() {
    for (const pin of pins) {
      const s = pin.vis ? pin.s : 0;
      pin.sp.visible = s > 0.02;
      if (!pin.sp.visible) continue;
      pin.sp.scale.set(0.34 * s, 0.425 * s, 1);
      pin.sp.position.set(pin.x, pin.y - 0.31 + pin.lift, pin.z);
    }
  }

  // Cincin pulse saat memilih kategori atau kelurahan
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.9, 1, 48),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(palette.accent),
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
    })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.2;
  body.add(ring);

  // VFX kartografis: latar kontur topografi interaktif, sorotan cahaya kursor, dan cincin radar halus
  let vfxEnabled = !reduced;
  let topoTime = 0;
  const topo = createTopoRenderer(
    topoCanvas,
    palette.paper,
    palette.accent,
    readToken("--brand-strong")
  );

  const cursorLight = new THREE.PointLight(
    new THREE.Color(palette.accent),
    vfxEnabled ? 2.2 : 0,
    8.5,
    1.5
  );
  cursorLight.position.set(0, 2.6, 0);
  body.add(cursorLight);
  const cursorTarget = new THREE.Vector3(0, 2.6, 0);
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const planeHit = new THREE.Vector3();

  const radarRings = [];
  for (let i = 0; i < RADAR_COUNT; i++) {
    const mesh = new THREE.Mesh(
      new THREE.RingGeometry(0.16, 0.21, 40),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(palette.sedang),
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.visible = false;
    body.add(mesh);
    radarRings.push({ mesh, offset: (i / RADAR_COUNT) * RADAR_PERIOD, lastCycle: -1 });
  }

  let activeRadarCells = [];

  // Kawanan 6 burung 3D low-poly kartografi (badan, kepala/paruh, ekor V, sayap 2 ruas, bayangan)
  // dengan siklus, titik awal, titik akhir, dan lengkungan terbang acak 360°.
  const flockGroup = new THREE.Group();
  flockGroup.visible = vfxEnabled;
  island.add(flockGroup);

  const birdShadowGroup = new THREE.Group();
  birdShadowGroup.visible = vfxEnabled;
  island.add(birdShadowGroup);

  const birdBodyMat = new THREE.MeshLambertMaterial({
    color: new THREE.Color(palette.paper),
    transparent: true,
    opacity: 0.92,
    flatShading: true,
  });
  const birdWingMat = new THREE.MeshLambertMaterial({
    color: new THREE.Color(palette.paper),
    transparent: true,
    opacity: 0.88,
    side: THREE.DoubleSide,
    flatShading: true,
  });
  const birdBeakMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(palette.accent),
    transparent: true,
    opacity: 0.9,
  });

  // Geometri bersama: badan ramping, kepala/paruh, ekor bercabang (V-tail), dan sayap 2 ruas
  const bodyGeom = new THREE.ConeGeometry(0.042, 0.24, 5);
  bodyGeom.rotateX(Math.PI / 2);

  const headGeom = new THREE.ConeGeometry(0.026, 0.09, 5);
  headGeom.rotateX(Math.PI / 2);

  const tailGeom = new THREE.BufferGeometry();
  tailGeom.setAttribute(
    "position",
    new THREE.BufferAttribute(
      new Float32Array([
        0, 0, -0.08, -0.075, 0.01, -0.2, 0, 0, -0.14,
        0, 0, -0.08, 0, 0, -0.14, 0.075, 0.01, -0.2,
      ]),
      3
    )
  );
  tailGeom.computeVertexNormals();

  // Sayap ruas pangkal (inner wing) & ruas ujung (outer wingtip) kiri/kanan
  const innerLGeom = new THREE.BufferGeometry();
  innerLGeom.setAttribute(
    "position",
    new THREE.BufferAttribute(
      new Float32Array([
        0, 0, 0.06, -0.16, 0.01, 0.01, -0.15, 0, -0.07,
        0, 0, 0.06, -0.15, 0, -0.07, 0, 0, -0.06,
      ]),
      3
    )
  );
  innerLGeom.computeVertexNormals();

  const outerLGeom = new THREE.BufferGeometry();
  outerLGeom.setAttribute(
    "position",
    new THREE.BufferAttribute(
      new Float32Array([0, 0.01, 0.01, -0.19, 0.005, -0.06, 0, 0, -0.07]),
      3
    )
  );
  outerLGeom.computeVertexNormals();

  const innerRGeom = new THREE.BufferGeometry();
  innerRGeom.setAttribute(
    "position",
    new THREE.BufferAttribute(
      new Float32Array([
        0, 0, 0.06, 0.15, 0, -0.07, 0.16, 0.01, 0.01,
        0, 0, 0.06, 0, 0, -0.06, 0.15, 0, -0.07,
      ]),
      3
    )
  );
  innerRGeom.computeVertexNormals();

  const outerRGeom = new THREE.BufferGeometry();
  outerRGeom.setAttribute(
    "position",
    new THREE.BufferAttribute(
      new Float32Array([0, 0.01, 0.01, 0, 0, -0.07, 0.19, 0.005, -0.06]),
      3
    )
  );
  outerRGeom.computeVertexNormals();

  const birdShadowTex = createShadowTexture();
  const birdShadowMat = new THREE.MeshBasicMaterial({
    map: birdShadowTex,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
  });
  const birdShadowGeom = new THREE.PlaneGeometry(0.42, 0.32);

  // Formasi V organik (6 burung): tiap burung mengikuti kurva sendiri dengan jeda (lag) & offset lateral
  const flockOffsets = [
    { side: 0.0, y: 0.06, lag: 0.0, s: 1.05, phase: 0.0, speed: 6.1, glideSeed: 0.4 },
    { side: -0.48, y: 0.16, lag: 0.024, s: 0.92, phase: 1.15, speed: 6.4, glideSeed: 1.7 },
    { side: 0.46, y: -0.04, lag: 0.027, s: 0.96, phase: 2.25, speed: 5.9, glideSeed: 2.9 },
    { side: -0.94, y: 0.24, lag: 0.049, s: 0.86, phase: 3.35, speed: 6.7, glideSeed: 4.1 },
    { side: 0.9, y: 0.1, lag: 0.052, s: 0.88, phase: 4.4, speed: 6.2, glideSeed: 5.2 },
    { side: -0.22, y: -0.1, lag: 0.062, s: 0.8, phase: 5.3, speed: 6.8, glideSeed: 3.4 },
  ];

  const birds = [];
  for (let i = 0; i < BIRD_COUNT; i++) {
    const cfg = flockOffsets[i];
    const bird = new THREE.Group();

    const fuselage = new THREE.Mesh(bodyGeom, birdBodyMat);
    const head = new THREE.Mesh(headGeom, birdBeakMat);
    head.position.set(0, 0.005, 0.155);
    const tail = new THREE.Mesh(tailGeom, birdWingMat);

    const innerL = new THREE.Group();
    innerL.position.set(-0.025, 0.01, 0.01);
    innerL.add(new THREE.Mesh(innerLGeom, birdWingMat));
    const outerL = new THREE.Group();
    outerL.position.set(-0.155, 0.005, -0.02);
    outerL.add(new THREE.Mesh(outerLGeom, birdWingMat));
    innerL.add(outerL);

    const innerR = new THREE.Group();
    innerR.position.set(0.025, 0.01, 0.01);
    innerR.add(new THREE.Mesh(innerRGeom, birdWingMat));
    const outerR = new THREE.Group();
    outerR.position.set(0.155, 0.005, -0.02);
    outerR.add(new THREE.Mesh(outerRGeom, birdWingMat));
    innerR.add(outerR);

    bird.add(fuselage, head, tail, innerL, innerR);
    bird.scale.setScalar(cfg.s);
    flockGroup.add(bird);

    const shadowMesh = new THREE.Mesh(birdShadowGeom, birdShadowMat);
    shadowMesh.rotation.x = -Math.PI / 2;
    shadowMesh.scale.setScalar(cfg.s);
    birdShadowGroup.add(shadowMesh);

    birds.push({
      group: bird,
      innerL,
      outerL,
      innerR,
      outerR,
      tail,
      shadow: shadowMesh,
      cfg,
      bank: 0,
      pitch: 0,
    });
  }

  // Generator jalur terbang berkelok acak 360° (CatmullRomCurve3, 2–3 belokan S-curve) + jeda 10–18 dtk
  const flockPass = {
    curve: null,
    duration: 15,
    startAt: 0,
    nextAt: 0,
    maxLag: 0.065,
  };
  const flockPos = new THREE.Vector3();
  const flockTan = new THREE.Vector3();
  const flockTanAhead = new THREE.Vector3();

  function scheduleFlockPass(nowSec, initial = false) {
    const startAngle = Math.random() * TAU;
    const endAngle = startAngle + Math.PI + (Math.random() - 0.5) * 1.1;
    const radius = 8.6;
    const sx = Math.cos(startAngle) * radius;
    const sz = Math.sin(startAngle) * radius;
    const ex = Math.cos(endAngle) * radius;
    const ez = Math.sin(endAngle) * radius;

    const dx = ex - sx;
    const dz = ez - sz;
    const len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len;
    const nz = dx / len;

    const turns = Math.random() < 0.5 ? 2 : 3;
    const startSign = Math.random() < 0.5 ? 1 : -1;
    const baseAlt = 2.0 + Math.random() * 0.75;

    const pts = [new THREE.Vector3(sx, baseAlt - 0.15, sz)];
    for (let k = 1; k <= turns; k++) {
      const frac = k / (turns + 1) + (Math.random() - 0.5) * 0.06;
      const side = startSign * (k % 2 === 1 ? 1 : -1);
      const swing = side * (1.8 + Math.random() * 1.7);
      const mx = sx + dx * frac + nx * swing;
      const mz = sz + dz * frac + nz * swing;
      const my = baseAlt + (Math.random() - 0.3) * 0.6;
      pts.push(new THREE.Vector3(mx, my, mz));
    }
    pts.push(new THREE.Vector3(ex, baseAlt - 0.15, ez));

    flockPass.curve = new THREE.CatmullRomCurve3(pts, false, "catmullrom", 0.5);
    flockPass.curve.getLengths(120);
    flockPass.duration = 14 + Math.random() * 6; // 14–20 detik kecepatan konstan
    const rest = 10 + Math.random() * 8; // jeda tenang 10–18 detik
    flockPass.startAt = initial ? nowSec - flockPass.duration * 0.22 : nowSec;
    flockPass.nextAt =
      flockPass.startAt + flockPass.duration * (1 + flockPass.maxLag) + rest;
    for (const b of birds) {
      b.bank = 0;
      b.pitch = 0;
    }
  }
  scheduleFlockPass(performance.now() / 1000, true);

  function refreshRadarCells() {
    activeRadarCells = cells
      .filter((c) => (curCat ? (perCatKel[curCat][c.name] || 0) > 0 : c.has))
      .sort((a, b) => {
        const ca = curCat ? perCatKel[curCat][a.name] || 0 : a.u;
        const cb = curCat ? perCatKel[curCat][b.name] || 0 : b.u;
        return cb - ca;
      })
      .slice(0, 6);
    for (const r of radarRings) r.lastCycle = -1;
  }
  refreshRadarCells();

  function syncVfxUi() {
    if (!vfxBtn) return;
    vfxBtn.hidden = reduced;
    vfxBtn.classList.toggle("is-paused", !vfxEnabled);
    const label = vfxEnabled ? "Jeda efek visual" : "Aktifkan efek visual";
    vfxBtn.setAttribute("aria-label", label);
    vfxBtn.setAttribute("aria-pressed", String(!vfxEnabled));
    vfxBtn.setAttribute("title", label);
    cursorLight.intensity = vfxEnabled ? 2.2 : 0;
    flockGroup.visible = vfxEnabled;
    birdShadowGroup.visible = vfxEnabled;
    if (!vfxEnabled) {
      for (const r of radarRings) r.mesh.visible = false;
    }
  }
  syncVfxUi();

  vfxBtn?.addEventListener("click", () => {
    if (reduced) return;
    vfxEnabled = !vfxEnabled;
    syncVfxUi();
  });

  function pulse(colorValue, cell) {
    if (reduced) return;
    ring.material.color.set(colorValue);
    ring.position.set(cell ? cell.x : 0, 0.2, cell ? cell.z : 0);
    gsap.fromTo(ring.scale, { x: 1, y: 1, z: 1 }, { x: 7, y: 7, z: 7, duration: 1.1, ease: "power2.out" });
    gsap.fromTo(ring.material, { opacity: 0.7 }, { opacity: 0, duration: 1.1 });
  }

  function liftCell(cell, value) {
    if (reduced) {
      cell.mesh.position.y = value;
      for (const pin of pins) {
        if (pin.cell === cell) pin.lift = value;
      }
      return;
    }
    gsap.to(cell.mesh.position, { y: value, duration: 0.28, ease: "power2.out" });
    for (const pin of pins) {
      if (pin.cell === cell) gsap.to(pin, { lift: value, duration: 0.28, ease: "power2.out" });
    }
  }

  function heightFor(cell) {
    if (flat) return cell.has ? 0.16 : 0.1;
    const count = curCat ? perCatKel[curCat][cell.name] || 0 : cell.u;
    return count > 0 ? 0.1 + Math.sqrt(count) * 0.17 : 0.1;
  }

  function applyRelief(duration) {
    const dur = reduced ? 0 : duration;
    for (const cell of cells) {
      cell.h = heightFor(cell);
      if (dur === 0) cell.mesh.scale.z = cell.h;
      else gsap.to(cell.mesh.scale, { z: cell.h, duration: dur, ease: "power2.inOut" });
    }
    for (const pin of pins) {
      const targetY = (pin.cell ? heightFor(pin.cell) : 0.1) + 0.34;
      pin.top = targetY;
      if (dur === 0) pin.y = targetY;
      else gsap.to(pin, { y: targetY, duration: dur, ease: "power2.inOut" });
    }
  }

  function applyCategoryVisuals(catKey) {
    const durPin = reduced ? 0 : 0.4;
    const durCol = reduced ? 0 : 0.5;
    for (const pin of pins) {
      const on = !catKey || pin.cat === catKey;
      if (durPin === 0) pin.s = on ? 1 : 0;
      else gsap.to(pin, { s: on ? 1 : 0, duration: durPin, ease: "power2.inOut" });
    }
    const catColor = catKey ? new THREE.Color(catColors[catKey]) : null;
    for (const cell of cells) {
      const target = !catKey
        ? cell.base
        : perCatKel[catKey][cell.name]
          ? catColor
          : emptyColor;
      if (durCol === 0) {
        cell.mesh.material.color.copy(target);
      } else {
        gsap.to(cell.mesh.material.color, {
          r: target.r,
          g: target.g,
          b: target.b,
          duration: durCol,
        });
      }
    }
  }

  function chooseCategory(catKey) {
    curCat = catKey;
    pillButtons.forEach(({ btn, key }) => {
      const active = key === curCat;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", String(active));
    });
    applyCategoryVisuals(catKey);
    refreshRadarCells();
    if (catKey) pulse(catColors[catKey], null);
    applyRelief(0.7);
    updateCaption();
    updateLinks();
  }

  pillButtons.forEach(({ btn, key }) => {
    btn.addEventListener("click", () => chooseCategory(key));
  });

  const reliefLabel = reliefBtn.querySelector(".home__relief-label");
  reliefBtn.addEventListener("click", () => {
    flat = !flat;
    if (reliefLabel) reliefLabel.textContent = flat ? "Timbulkan" : "Ratakan";
    else reliefBtn.textContent = flat ? "Timbulkan" : "Ratakan";
    reliefBtn.setAttribute("aria-pressed", String(flat));
    applyRelief(0.7);
    updateCaption();
  });

  // Zoom bebas (0,8×–2,2×) dan geser (pan) proporsional terhadap tingkat zoom
  let baseScale = 1;
  let baseX = 0;
  let baseY = 0;
  let worldHCache = 10;
  let worldWCache = 16;
  let zoomLevel = 1;
  let targetZoom = 1;
  let panX = 0;
  let panZ = 0;
  let targetPanX = 0;
  let targetPanZ = 0;
  let panMode = false;

  function maxPanRange() {
    return Math.max(0, (targetZoom - 1) * 5.2);
  }

  function clampPan() {
    const limitX = maxPanRange();
    const limitZ = Math.max(0, (targetZoom - 1) * 6.0);
    targetPanX = Math.max(-limitX, Math.min(limitX, targetPanX));
    targetPanZ = Math.max(-limitZ, Math.min(limitZ, targetPanZ));
  }

  function syncZoomButtons() {
    if (zoomInBtn) zoomInBtn.disabled = targetZoom >= ZOOM_MAX - 0.01;
    if (zoomOutBtn) zoomOutBtn.disabled = targetZoom <= ZOOM_MIN + 0.01;
  }

  function syncPanButton() {
    if (!panBtn) return;
    panBtn.classList.toggle("is-active", panMode);
    panBtn.setAttribute("aria-pressed", String(panMode));
    canvas.style.cursor = panMode ? "grab" : "default";
  }

  function setZoom(next, immediate = false) {
    targetZoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, next));
    clampPan();
    if (immediate || reduced) {
      zoomLevel = targetZoom;
      panX = targetPanX;
      panZ = targetPanZ;
      island.scale.setScalar(baseScale * zoomLevel);
      island.position.set(baseX + panX, baseY, panZ);
    }
    syncZoomButtons();
  }

  zoomInBtn?.addEventListener("click", () => setZoom(targetZoom + ZOOM_STEP));
  zoomOutBtn?.addEventListener("click", () => setZoom(targetZoom - ZOOM_STEP));
  panBtn?.addEventListener("click", () => {
    panMode = !panMode;
    if (panMode && targetZoom < 1.25) setZoom(1.45);
    syncPanButton();
  });
  syncZoomButtons();
  syncPanButton();

  // Tata letak responsif (batas 880 px selaras viewport.js)
  function layout(immediate = false) {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const stack = isMobileViewport() || w / h < 0.9;
    root.classList.toggle("is-stack", stack);
    topo.resize(w, h);
    topo.draw(topoTime, vfxEnabled);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = stack ? 52 : 40;
    camera.updateProjectionMatrix();

    const dist = Math.hypot(13, 5.2);
    const worldH = 2 * dist * Math.tan((camera.fov * Math.PI) / 360);
    const worldW = worldH * camera.aspect;
    worldHCache = worldH;
    worldWCache = worldW;
    let s;
    let x;
    let y;
    if (stack) {
      s = Math.min(0.66, (0.86 * worldW) / 11.6);
      x = 0;
      y = worldH * 0.24;
      root.style.setProperty("--home-gx", "50%");
    } else {
      const colRight = (w * 0.06 + Math.min(w * 0.48, 540)) / w;
      const centerFrac = Math.max((colRight + 1) / 2, 0.65);
      const avail = 1 - colRight;
      const maxWidthScale = (avail * worldW * 0.94) / 11.4;
      const maxHeightScale = (worldH * 0.85) / 11.4;
      s = Math.min(0.94, maxWidthScale, maxHeightScale);
      x = (centerFrac - 0.5) * worldW;
      y = -worldH * 0.025;
      root.style.setProperty("--home-gx", `${centerFrac * 100}%`);
    }
    baseScale = s;
    baseX = x;
    baseY = y;
    clampPan();
    const totalScale = baseScale * zoomLevel;
    if (immediate || reduced) {
      island.scale.setScalar(totalScale);
    } else {
      gsap.to(island.scale, {
        x: totalScale,
        y: totalScale,
        z: totalScale,
        duration: 0.4,
        ease: "power2.out",
      });
    }
    island.position.set(baseX + panX, baseY, panZ);
  }

  // Interaksi putar, miring, kompas, kembali ke utara
  let tiltX = 0;
  let tiltZ = 0;
  let spin = 0;
  let yaw = 0;
  let pitch = 0;
  let dragging = false;
  let moved = 0;
  let lastX = 0;
  let lastY = 0;
  let vel = 0;
  let hitLimit = false;
  let pitchTween = null;
  let homeTween = null;
  let idleTimer = 0;

  function goNorth(duration) {
    if (homeTween) homeTween.kill();
    spin = 0;
    const y0 = yaw;
    const y1 = Math.round(yaw / TAU) * TAU;
    const p0 = pitch;
    if (reduced || duration === 0) {
      yaw = y1;
      pitch = 0;
      return;
    }
    const proxy = { t: 0 };
    homeTween = gsap.to(proxy, {
      t: 1,
      duration,
      ease: "power2.inOut",
      onUpdate() {
        yaw = y0 + (y1 - y0) * proxy.t;
        pitch = p0 * (1 - proxy.t);
      },
    });
  }

  function armReturnNorth() {
    window.clearTimeout(idleTimer);
    idleTimer = window.setTimeout(() => {
      if (!dragging) goNorth(1.4);
    }, RETURN_IDLE_MS);
  }

  function resetPitch(duration) {
    if (pitchTween) pitchTween.kill();
    const p0 = pitch;
    if (reduced || duration === 0) {
      pitch = 0;
      return;
    }
    const proxy = { t: 0 };
    pitchTween = gsap.to(proxy, {
      t: 1,
      duration,
      ease: "power2.out",
      onUpdate() {
        pitch = p0 * (1 - proxy.t);
      },
    });
  }

  compassEl.addEventListener("click", () => {
    closeSelection();
    goNorth(0.8);
    targetPanX = 0;
    targetPanZ = 0;
    setZoom(1);
  });

  // Fokus kamera & kartu ringkasan kelurahan
  const focusState = { x: 0, z: 0, k: 0 };
  let focusTween = null;
  const projVec = new THREE.Vector3();

  function placeCard() {
    if (!selCell || cardEl.hidden) return;
    scene.updateMatrixWorld(true);
    projVec.set(selCell.x, selCell.h, selCell.z);
    body.localToWorld(projVec);
    projVec.project(camera);
    const px = (projVec.x * 0.5 + 0.5) * window.innerWidth;
    const py = (-projVec.y * 0.5 + 0.5) * window.innerHeight;
    cardEl.style.left = `${Math.max(12, Math.min(px + 30, window.innerWidth - 240))}px`;
    cardEl.style.top = `${Math.max(70, Math.min(py - 70, window.innerHeight - 190))}px`;
  }

  function applyFocus() {
    const sc = 1 + 0.7 * focusState.k;
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    body.scale.setScalar(sc);
    body.position.x = -focusState.k * sc * (focusState.x * cy + focusState.z * sy);
    body.position.z = -focusState.k * sc * (-focusState.x * sy + focusState.z * cy);
    placeCard();
  }

  function closeSelection() {
    if (!selCell && focusState.k < 0.001) return;
    selCell = null;
    cardEl.hidden = true;
    if (focusTween) focusTween.kill();
    if (reduced) {
      focusState.k = 0;
      applyFocus();
    } else {
      focusTween = gsap.to(focusState, { k: 0, duration: 0.8, ease: "power3.inOut" });
    }
  }

  cardCloseEl.addEventListener("click", closeSelection);

  // Raycaster untuk hover dan klik kelurahan
  const raycaster = new THREE.Raycaster();
  const pointerNDC = new THREE.Vector2();
  const cellMeshes = cells.map((c) => c.mesh);
  let hovered = null;
  let pickQueued = false;

  function pickCell(event) {
    pointerNDC.set(
      (event.clientX / window.innerWidth) * 2 - 1,
      -(event.clientY / window.innerHeight) * 2 + 1
    );
    raycaster.setFromCamera(pointerNDC, camera);
    const hits = raycaster.intersectObjects(cellMeshes, false);
    return hits.length ? hits[0].object.userData.cell : null;
  }

  let active = true;

  window.addEventListener("pointermove", (event) => {
    if (!active) return;
    if (!reduced) {
      const mult = dragging ? 1.6 : 1;
      tiltZ = -(event.clientX / window.innerWidth - 0.5) * 0.24 * mult;
      tiltX = (event.clientY / window.innerHeight - 0.5) * 0.18 * mult;
    }
    if (vfxEnabled && !dragging) {
      topo.setCursor(event.clientX, event.clientY);
      pointerNDC.set(
        (event.clientX / window.innerWidth) * 2 - 1,
        -(event.clientY / window.innerHeight) * 2 + 1
      );
      raycaster.setFromCamera(pointerNDC, camera);
      if (raycaster.ray.intersectPlane(groundPlane, planeHit)) {
        body.worldToLocal(planeHit);
        cursorTarget.set(
          Math.max(-6, Math.min(6, planeHit.x)),
          2.6,
          Math.max(-6, Math.min(6, planeHit.z))
        );
      }
    }
    if (pickQueued || dragging || event.target !== canvas) return;
    pickQueued = true;
    requestAnimationFrame(() => {
      pickQueued = false;
      if (!active || dragging) return;
      const hit = pickCell(event);
      if (hit === hovered) return;
      if (hovered) liftCell(hovered, 0);
      if (hit) liftCell(hit, 0.14);
      hovered = hit;
      canvas.style.cursor = hit ? "pointer" : "default";
    });
  });

  root.addEventListener(
    "wheel",
    (event) => {
      if (!active) return;
      event.preventDefault();
      setZoom(targetZoom * Math.exp(-event.deltaY * 0.0012));
    },
    { passive: false }
  );

  // Dukungan drag putar (klik kiri), geser/pan (klik kanan / Shift / mode geser / 2 jari), dan pinch-to-zoom
  const activePointers = new Map();
  let lastPinchDist = 0;
  let lastMidX = 0;
  let lastMidY = 0;
  let dragKind = "rotate"; // "rotate" | "pan"

  canvas.addEventListener("contextmenu", (event) => event.preventDefault());

  function pinchMetrics() {
    const pts = [...activePointers.values()];
    if (pts.length < 2) return null;
    return {
      dist: Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y),
      midX: (pts[0].x + pts[1].x) * 0.5,
      midY: (pts[0].y + pts[1].y) * 0.5,
    };
  }

  function applyPanDelta(dxPx, dyPx) {
    if (maxPanRange() <= 0) return;
    targetPanX += (dxPx / window.innerWidth) * worldWCache;
    // Geser vertikal memindahkan maket sepanjang bidang tanah (sumbu Z):
    // seret ke bawah (+dy) menggeser ke +Z (selatan/bawah layar), seret ke atas (-dy) ke -Z.
    targetPanZ += (dyPx / window.innerHeight) * worldHCache * 1.15;
    clampPan();
  }

  canvas.addEventListener("pointerdown", (event) => {
    activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    canvas.setPointerCapture(event.pointerId);

    if (activePointers.size === 2) {
      dragging = false;
      const m = pinchMetrics();
      lastPinchDist = m ? m.dist : 0;
      lastMidX = m ? m.midX : 0;
      lastMidY = m ? m.midY : 0;
      return;
    }

    dragging = true;
    dragKind = event.button === 2 || event.shiftKey || panMode ? "pan" : "rotate";
    moved = 0;
    lastX = event.clientX;
    lastY = event.clientY;
    vel = 0;
    hitLimit = false;
    if (dragKind === "rotate") {
      if (pitchTween) pitchTween.kill();
      if (homeTween) homeTween.kill();
      window.clearTimeout(idleTimer);
    }
  });

  canvas.addEventListener("pointermove", (event) => {
    if (activePointers.has(event.pointerId)) {
      activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    }
    if (activePointers.size === 2) {
      const m = pinchMetrics();
      if (m && lastPinchDist > 0 && m.dist > 0) {
        setZoom(targetZoom * (m.dist / lastPinchDist));
        applyPanDelta(m.midX - lastMidX, m.midY - lastMidY);
      }
      if (m) {
        lastPinchDist = m.dist;
        lastMidX = m.midX;
        lastMidY = m.midY;
      }
      moved = 10;
      return;
    }
    if (!dragging) return;
    const dx = event.clientX - lastX;
    const dy = event.clientY - lastY;
    lastX = event.clientX;
    lastY = event.clientY;
    moved += Math.abs(dx) + Math.abs(dy);
    if (moved > 6) {
      canvas.style.cursor = "grabbing";
      if (hovered) {
        liftCell(hovered, 0);
        hovered = null;
      }
    }
    if (dragKind === "pan") {
      if (targetZoom < 1.05 && moved > 6) setZoom(1.35);
      applyPanDelta(dx, dy);
      return;
    }
    if (moved > 6) {
      const nextPitch = pitch + dy * 0.006;
      if (nextPitch <= PITCH_MIN || nextPitch >= PITCH_MAX) hitLimit = true;
      pitch = Math.max(PITCH_MIN, Math.min(PITCH_MAX, nextPitch));
    }
    yaw += dx * 0.004;
    vel = dx * 0.004;
  });

  function endDrag(event) {
    if (event) activePointers.delete(event.pointerId);
    if (activePointers.size < 2) lastPinchDist = 0;
    if (!dragging) return;
    dragging = false;
    if (dragKind === "rotate") {
      if (hitLimit) {
        hitLimit = false;
        resetPitch(0.9);
      }
      armReturnNorth();
      spin = Math.max(-0.03, Math.min(0.03, vel * 0.3));
    }
    canvas.style.cursor = panMode ? "grab" : "default";
  }

  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);

  canvas.addEventListener("dblclick", () => {
    closeSelection();
    goNorth(0.7);
    targetPanX = 0;
    targetPanZ = 0;
    setZoom(1);
  });

  canvas.addEventListener("click", (event) => {
    if (moved > 6) {
      moved = 0;
      return;
    }
    if (vfxEnabled) topo.addRipple(event.clientX, event.clientY, topoTime);
    const cell = pickCell(event);
    if (!cell) {
      if (selCell) closeSelection();
      return;
    }
    selCell = cell;
    targetPanX = 0;
    targetPanZ = 0;
    const pulseColor =
      curCat && perCatKel[curCat][cell.name]
        ? catColors[curCat]
        : cell.has
          ? potensiColor(cell.kelas)
          : palette.empty;
    pulse(pulseColor, cell);
    cardNameEl.textContent = cell.name;
    cardKecEl.textContent = `Kec. ${cell.kec}`;
    cardMetaEl.textContent = cell.has
      ? `${cell.u} UMKM terdata, potensi ${cell.kelas.toLowerCase()}`
      : "Belum ada data survei";
    cardLinkEl.setAttribute("href", kelurahanHrefFor(cell.name, curCat));
    cardEl.hidden = false;

    if (focusTween) focusTween.kill();
    if (focusState.k < 0.05) {
      focusState.x = cell.x;
      focusState.z = cell.z;
    }
    if (reduced) {
      focusState.x = cell.x;
      focusState.z = cell.z;
      focusState.k = 1;
      applyFocus();
    } else {
      focusTween = gsap.to(focusState, {
        x: cell.x,
        z: cell.z,
        k: 1,
        duration: 0.9,
        ease: "power3.inOut",
      });
      gsap.fromTo(cardEl, { opacity: 0 }, { opacity: 1, duration: 0.24, clearProps: "opacity" });
      placeCard();
    }
  });

  window.addEventListener("keydown", (event) => {
    if (!active) return;
    if (event.key === "Escape" && selCell) {
      closeSelection();
    }
  });

  document.addEventListener("mouseleave", () => topo.leaveCursor());

  window.addEventListener("resize", () => {
    if (active) layout();
  });

  // Animasi pembuka (atau langsung ke kondisi akhir bila reduced motion)
  const revealTargets = root.querySelectorAll(
    "#homeSub, #homePills, #homeCap, #homeExploreBtn, #homeReliefBtn, #homeHelp, .home__tools"
  );
  let introTl = null;

  function snapToFinalState() {
    if (introTl) {
      introTl.kill();
      introTl = null;
    }
    if (loadEl) loadEl.hidden = true;
    gsap.set(revealTargets, { clearProps: "opacity,transform" });
    titleLines.forEach((line) => line.classList.add("is-filled"));
    for (const cell of cells) {
      cell.mesh.scale.z = cell.h;
    }
    for (const pin of pins) {
      pin.vis = true;
      pin.y = pin.top;
    }
    tiltX = 0;
    tiltZ = 0;
  }

  if (reduced) {
    snapToFinalState();
  } else {
    gsap.set(revealTargets, { opacity: 0 });
    const progress = { v: 0 };
    introTl = gsap.timeline({ defaults: { ease: "power2.out" } });
    introTl
      .to(progress, {
        v: 100,
        duration: 1.4,
        ease: "power1.inOut",
        onUpdate() {
          if (loadCountEl) loadCountEl.textContent = String(Math.round(progress.v));
          if (loadBarEl) loadBarEl.style.setProperty("--p", String(progress.v / 100));
        },
      })
      .to(loadEl, {
        opacity: 0,
        duration: 0.28,
        onComplete() {
          if (loadEl) loadEl.hidden = true;
        },
      });

    const sortedCells = cells.slice().sort((a, b) => a.x - b.x);
    sortedCells.forEach((cell, idx) => {
      introTl.to(
        cell.mesh.scale,
        { z: cell.h, duration: 0.9, ease: "power3.out" },
        idx === 0 ? "-=0.1" : "-=0.89"
      );
    });

    titleLines.forEach((line, idx) => {
      introTl.to(
        line,
        {
          color: palette.paper,
          duration: 0.85,
          ease: "power1.in",
          onComplete() {
            line.classList.add("is-filled");
            gsap.set(line, { clearProps: "color" });
          },
        },
        1.9 + idx * 0.24
      );
    });

    introTl
      .call(
        () => {
          for (const pin of pins) pin.vis = true;
        },
        null,
        2.2
      )
      .add(() => {
        pins.forEach((pin, idx) => {
          gsap.to(pin, {
            y: pin.top,
            duration: 0.7,
            delay: idx * 0.02,
            ease: "bounce.out",
          });
        });
      }, 2.2)
      .to(
        revealTargets,
        {
          opacity: 1,
          duration: 0.32,
          stagger: 0.06,
          clearProps: "opacity",
        },
        2.5
      );
  }

  reduceQuery.addEventListener?.("change", (event) => {
    reduced = event.matches;
    if (reduced) {
      vfxEnabled = false;
      snapToFinalState();
    } else {
      vfxEnabled = true;
    }
    syncVfxUi();
  });

  updateCaption();
  updateLinks();
  layout(true);

  let lastTime = performance.now();

  function tick(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;
    const elapsed = now / 1000;

    compassEl.style.setProperty("--r", `${(-yaw * 180) / Math.PI}deg`);
    spin *= 0.94;
    yaw += spin;
    body.rotation.y = yaw;

    // Interpolasi zoom & pan halus
    if (Math.abs(targetZoom - zoomLevel) > 0.0005) {
      zoomLevel += (targetZoom - zoomLevel) * (reduced ? 1 : 0.14);
      island.scale.setScalar(baseScale * zoomLevel);
    }
    if (Math.abs(targetPanX - panX) > 0.0005 || Math.abs(targetPanZ - panZ) > 0.0005) {
      const k = reduced ? 1 : 0.18;
      panX += (targetPanX - panX) * k;
      panZ += (targetPanZ - panZ) * k;
      island.position.set(baseX + panX, baseY, panZ);
    }

    applyFocus();
    if (reduced) {
      island.rotation.x = pitch;
      island.rotation.z = 0;
    } else {
      island.rotation.x += (tiltX + pitch - island.rotation.x) * 0.08;
      island.rotation.z += (tiltZ - island.rotation.z) * 0.06;
    }

    // VFX kartografis 60 FPS penuh (kontur topografi interaktif, sorotan kursor, cincin radar halus)
    if (vfxEnabled) {
      topoTime += dt;
      topo.draw(topoTime, true);

      cursorLight.position.lerp(cursorTarget, 0.1);

      if (activeRadarCells.length > 0) {
        for (let i = 0; i < radarRings.length; i++) {
          const r = radarRings[i];
          const t = elapsed + r.offset;
          const cycle = Math.floor(t / RADAR_PERIOD);
          const frac = (t % RADAR_PERIOD) / RADAR_PERIOD;
          if (cycle !== r.lastCycle) {
            r.lastCycle = cycle;
            const cell = activeRadarCells[(cycle + i) % activeRadarCells.length];
            r.mesh.position.set(cell.x, cell.h + 0.04, cell.z);
            const col = curCat ? catColors[curCat] : potensiColor(cell.kelas);
            r.mesh.material.color.set(col);
          }
          r.mesh.visible = true;
          const eased = 1 - Math.pow(1 - frac, 2);
          const sc = 1 + eased * 2.6;
          r.mesh.scale.setScalar(sc);
          r.mesh.material.opacity = Math.sin(frac * Math.PI) * 0.36;
        }
      } else {
        for (const r of radarRings) r.mesh.visible = false;
      }

      // Kawanan 6 burung: follow-the-leader independen pada kurva arc-length (tiap burung belok & banking sendiri)
      if (elapsed >= flockPass.nextAt) {
        scheduleFlockPass(elapsed, false);
      }
      const pLead = (elapsed - flockPass.startAt) / flockPass.duration;
      const inFlight = Boolean(flockPass.curve) && pLead >= 0 && pLead <= 1 + flockPass.maxLag;
      flockGroup.visible = inFlight;
      birdShadowGroup.visible = inFlight;
      if (inFlight) {
        const masterFade = Math.sin(
          Math.max(0, Math.min(1, pLead / (1 + flockPass.maxLag))) * Math.PI
        );
        birdBodyMat.opacity = masterFade * 0.94;
        birdWingMat.opacity = masterFade * 0.9;
        birdBeakMat.opacity = masterFade * 0.92;
        birdShadowMat.opacity = masterFade * 0.24;

        for (let i = 0; i < birds.length; i++) {
          const b = birds[i];
          const pi = pLead - b.cfg.lag;
          if (pi < 0 || pi > 1) {
            b.group.visible = false;
            b.shadow.visible = false;
            continue;
          }
          b.group.visible = true;
          b.shadow.visible = true;

          flockPass.curve.getPointAt(pi, flockPos);
          flockPass.curve.getTangentAt(pi, flockTan);
          flockPass.curve.getTangentAt(Math.min(1, pi + 0.025), flockTanAhead);

          const heading = Math.atan2(flockTan.x, flockTan.z);
          const horiz = Math.hypot(flockTan.x, flockTan.z) || 1;
          const targetPitch = -Math.atan2(flockTan.y, horiz) * 0.5;
          const crossY = flockTan.x * flockTanAhead.z - flockTan.z * flockTanAhead.x;
          const targetBank = Math.max(-0.42, Math.min(0.42, crossY * 6.5));

          b.bank += (targetBank - b.bank) * 0.1;
          b.pitch += (targetPitch - b.pitch) * 0.1;

          // Offset lateral tegak lurus arah masing-masing burung agar formasi melengkung alami
          const sideX = flockTan.z / horiz;
          const sideZ = -flockTan.x / horiz;
          const sway = Math.sin(elapsed * 0.85 + b.cfg.phase) * 0.08;
          const lateral = b.cfg.side + sway;

          const glideGate = 0.55 + 0.45 * Math.sin(elapsed * 0.65 + b.cfg.glideSeed);
          const rawPhase = elapsed * b.cfg.speed + b.cfg.phase;
          const innerFlap = Math.sin(rawPhase) * (0.3 + 0.25 * glideGate);
          const outerFlap = Math.sin(rawPhase - 0.72) * (0.24 + 0.25 * glideGate);

          b.innerL.rotation.z = innerFlap;
          b.outerL.rotation.z = outerFlap;
          b.innerR.rotation.z = -innerFlap;
          b.outerR.rotation.z = -outerFlap;
          b.tail.rotation.x = -innerFlap * 0.22;

          const bx = flockPos.x + sideX * lateral;
          const by = flockPos.y + b.cfg.y - innerFlap * 0.045;
          const bz = flockPos.z + sideZ * lateral;
          b.group.position.set(bx, by, bz);
          b.group.rotation.set(b.pitch, heading, b.bank, "YXZ");

          b.shadow.position.set(bx - 0.32, 0.3, bz - 0.28);
          b.shadow.rotation.z = -heading;
        }
      }
    }

    writePins();
    renderer.render(scene, camera);
  }

  renderer.setAnimationLoop(tick);

  return {
    pause() {
      active = false;
      window.clearTimeout(idleTimer);
      renderer.setAnimationLoop(null);
    },
    resume() {
      if (active) return;
      active = true;
      lastTime = performance.now();
      layout(true);
      renderer.setAnimationLoop(tick);
    },
  };
}

if (import.meta.hot) {
  import.meta.hot.dispose(() => window.location.reload());
}
