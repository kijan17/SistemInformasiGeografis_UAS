import { CATEGORY_COLORS, CATEGORY_LABELS, icon } from "../lib/icons.js";
import {
  compactRupiah,
  dateID,
  escapeHtml,
  number,
  years,
} from "../lib/format.js";
import { POTENSI_KELAS, potensiColor, scoreLabel, tierLabel } from "../lib/geo.js";

const SHORT_KELURAHAN = {
  "Pekanbaru Luar Kota/Tampan": "Tampan",
  "Umban Sari": "Umban Sari",
  "Simpang Baru": "Simpang Baru",
  "Meranti Pandak": "Meranti Pandak",
  "Labuh Baru": "Labuh Baru",
  "Kedungsari": "Kedungsari",
  "Harjosari": "Harjosari",
};

function polygonsOf(geometry) {
  return geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
}

function choroplethSVG(boundaries, counts) {
  const W = 760;
  const H = 520;
  const PAD = 20;
  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  for (const feature of boundaries.features) {
    for (const polygon of polygonsOf(feature.geometry)) {
      for (const ring of polygon) {
        for (const [lon, lat] of ring) {
          if (lon < minLon) minLon = lon;
          if (lon > maxLon) maxLon = lon;
          if (lat < minLat) minLat = lat;
          if (lat > maxLat) maxLat = lat;
        }
      }
    }
  }

  const midLat = ((minLat + maxLat) / 2) * (Math.PI / 180);
  const k = Math.cos(midLat);
  const spanX = (maxLon - minLon) * k;
  const spanY = maxLat - minLat;
  const scale = Math.min((W - PAD * 2) / spanX, (H - PAD * 2) / spanY);
  const offX = (W - spanX * scale) / 2;
  const offY = (H - spanY * scale) / 2;
  const x = (lon) => offX + (lon - minLon) * k * scale;
  const y = (lat) => offY + (maxLat - lat) * scale;

  const fillFor = (count) => {
    if (!count) return "#EDE6D8";
    if (count <= 2) return "#DCEBE3";
    if (count <= 4) return "#B3D6C6";
    if (count <= 6) return "#7BB6A0";
    return "#12594A";
  };

  const padView = 14;
  const contentW = x(maxLon) - x(minLon);
  const contentH = y(minLat) - y(maxLat);
  const aspect = 1.28;
  let viewW = contentW + padView * 2;
  let viewH = contentH + padView * 2;
  if (viewW / viewH < aspect) viewW = viewH * aspect;
  else viewH = viewW / aspect;
  const viewX = (x(minLon) + x(maxLon)) / 2 - viewW / 2;
  const viewY = (y(maxLat) + y(minLat)) / 2 - viewH / 2;

  const paths = [];
  const candidates = [];

  for (const feature of boundaries.features) {
    const name = feature.properties.kelurahan;
    const count = counts[name] || 0;
    let d = "";
    let cx = 0;
    let cy = 0;
    let bestRingLength = 0;
    let bestRing = null;

    for (const polygon of polygonsOf(feature.geometry)) {
      for (const [ringIndex, ring] of polygon.entries()) {
        if (!ring.length) continue;
        d += `M${ring
          .map(([lon, lat]) => `${x(lon).toFixed(1)},${y(lat).toFixed(1)}`)
          .join("L")}Z`;
        if (ringIndex === 0 && ring.length > bestRingLength) {
          bestRingLength = ring.length;
          bestRing = ring;
        }
      }
    }

    if (bestRing) {
      const total = bestRing.reduce(
        (acc, [lon, lat]) => {
          acc.x += x(lon);
          acc.y += y(lat);
          return acc;
        },
        { x: 0, y: 0 }
      );
      cx = total.x / bestRing.length;
      cy = total.y / bestRing.length;
    }

    paths.push(
      `<path class="choropleth__area" d="${d}" fill="${fillFor(count)}" fill-rule="evenodd" data-kel-filter="${escapeHtml(name)}" data-kel-name="${escapeHtml(name)}" data-kel-count="${count}" tabindex="0" role="button" aria-label="Kelurahan ${escapeHtml(name)}, ${count} UMKM"></path>`
    );

    if (count > 0) {
      candidates.push({ name, count, cx, cy });
    }
  }

  candidates.sort((a, b) => b.count - a.count);
  const placed = [];
  const labels = [];
  const fontSize = 8.8;

  for (const candidate of candidates) {
    const text = SHORT_KELURAHAN[candidate.name] || candidate.name;
    const halfW = (text.length * fontSize * 0.56) / 2 + 1.5;
    const halfH = fontSize / 2 + 1.5;
    const box = {
      x0: candidate.cx - halfW,
      y0: candidate.cy - halfH,
      x1: candidate.cx + halfW,
      y1: candidate.cy + halfH,
    };
    const collides = placed.some(
      (other) =>
        !(
          box.x1 < other.x0 ||
          box.x0 > other.x1 ||
          box.y1 < other.y0 ||
          box.y0 > other.y1
        )
    );
    if (collides) continue;
    placed.push(box);
    labels.push(
      `<g class="choropleth__place" data-kel-filter="${escapeHtml(candidate.name)}" data-kel-name="${escapeHtml(candidate.name)}" data-kel-count="${candidate.count}" tabindex="0" role="button" aria-label="Buka Kel. ${escapeHtml(candidate.name)} di peta Jelajah, ${candidate.count} UMKM">
        <rect class="choropleth__place-hit" x="${box.x0.toFixed(1)}" y="${box.y0.toFixed(1)}" width="${(box.x1 - box.x0).toFixed(1)}" height="${(box.y1 - box.y0).toFixed(1)}" rx="3" />
        <text class="choropleth__label${candidate.count >= 5 ? " choropleth__label--light" : ""}" x="${candidate.cx.toFixed(1)}" y="${(candidate.cy + fontSize * 0.35).toFixed(1)}" text-anchor="middle">${escapeHtml(text)}</text>
      </g>`
    );
  }

  return `<svg class="choropleth-svg" viewBox="${viewX.toFixed(1)} ${viewY.toFixed(1)} ${viewW.toFixed(1)} ${viewH.toFixed(1)}" role="img" aria-label="Peta choropleth jumlah UMKM per kelurahan di Pekanbaru">
    ${paths.join("")}
    ${labels.join("")}
  </svg>`;
}

function categoryBars(meta) {
  const entries = Object.entries(meta.kategori).sort((a, b) => b[1].jumlah - a[1].jumlah);
  const max = Math.max(...entries.map(([, info]) => info.jumlah), 1);
  const total = meta.jumlah || 1;
  return entries
    .map(([key, info], index) => {
      const share = Math.round((info.jumlah / total) * 100);
      return `<button class="bar-row" type="button" data-cat-filter="${key}" data-tip-cat="${key}" data-tip-label="${escapeHtml(info.label)}" data-tip-count="${info.jumlah}" data-tip-share="${share}">
        <span class="bar-row__label"><span class="bar-row__dot" style="background:${CATEGORY_COLORS[key]}"></span>${escapeHtml(info.label)}</span>
        <span class="bar-row__track"><span class="bar-row__fill" style="width:${(info.jumlah / max) * 100}%;background:${CATEGORY_COLORS[key]};animation-delay:${index * 45}ms"></span></span>
        <span class="bar-row__value">${info.jumlah}<small>${share}%</small></span>
      </button>`;
    })
    .join("");
}

function kecamatanBars(meta) {
  const entries = Object.entries(meta.kecamatan).sort((a, b) => b[1] - a[1]);
  const max = Math.max(...entries.map(([, count]) => count), 1);
  const total = meta.jumlah || 1;
  const inside = entries.reduce((sum, [, count]) => sum + count, 0);
  const outside = meta.jumlah - inside;
  const rows = entries
    .map(([name, count]) => {
      const share = Math.round((count / total) * 100);
      return `<div class="kec-row" data-tip-kec="${escapeHtml(name)}" data-tip-count="${count}" data-tip-share="${share}">
        <span class="kec-row__name">${escapeHtml(name)}</span>
        <span class="kec-row__track"><span class="kec-row__fill" style="width:${(count / max) * 100}%"></span></span>
        <span class="kec-row__value">${count}<small>${share}%</small></span>
      </div>`;
    })
    .join("");
  return `${rows}
    ${
      outside > 0
        ? `<div class="kec-row" data-tip-kec="Luar batas" data-tip-count="${outside}" data-tip-share="${Math.round((outside / total) * 100)}">
            <span class="kec-row__name kec-row__name--muted">Luar batas</span>
            <span class="kec-row__track"><span class="kec-row__fill kec-row__fill--muted" style="width:${(outside / max) * 100}%"></span></span>
            <span class="kec-row__value">${outside}<small>${Math.round((outside / total) * 100)}%</small></span>
          </div>`
        : ""
    }`;
}

function donut(meta) {
  const total = meta.jumlah || 1;
  const connected = meta.marketplace;
  const notConnected = meta.jumlah - connected;
  const pct = connected / total;
  const pctInt = Math.round(pct * 100);
  const notPctInt = 100 - pctInt;
  const r = 56;
  const c = 2 * Math.PI * r;
  const gap = 5;
  const connLen = Math.max(0, pct * c - gap);
  const restLen = Math.max(0, (1 - pct) * c - gap);
  const restOffset = -(pct * c);

  return `<div class="donut-wrap" data-donut-root data-default-pct="${pctInt}%" data-default-sub="${connected} dari ${meta.jumlah}" data-default-label="Terhubung">
    <div class="donut-center">
      <svg class="donut" viewBox="0 0 144 144" role="img" aria-label="${pctInt} persen usaha terhubung marketplace">
        <circle class="donut__track" cx="72" cy="72" r="${r}" />
        <circle
          class="donut__seg donut__seg--rest"
          cx="72"
          cy="72"
          r="${r}"
          stroke-dasharray="${restLen.toFixed(1)} ${c.toFixed(1)}"
          stroke-dashoffset="${restOffset.toFixed(1)}"
          data-donut-seg="rest"
          data-pct="${notPctInt}%"
          data-sub="${notConnected} dari ${meta.jumlah}"
          data-label="Belum terhubung"
          tabindex="0"
          role="button"
          aria-label="Belum terhubung marketplace: ${notConnected} usaha (${notPctInt}%)"
        />
        <circle
          class="donut__seg donut__value"
          cx="72"
          cy="72"
          r="${r}"
          stroke-dasharray="${connLen.toFixed(1)} ${c.toFixed(1)}"
          data-donut-seg="connected"
          data-pct="${pctInt}%"
          data-sub="${connected} dari ${meta.jumlah}"
          data-label="Sudah terhubung"
          tabindex="0"
          role="button"
          aria-label="Sudah terhubung marketplace: ${connected} usaha (${pctInt}%)"
        />
      </svg>
      <div class="donut-center__inner" aria-live="polite">
        <strong data-donut-pct>${pctInt}%</strong>
        <span data-donut-sub>${connected} dari ${meta.jumlah}</span>
        <em data-donut-label>Terhubung</em>
      </div>
    </div>
    <div class="donut-legend">
      <button class="donut-legend__item" type="button" data-donut-legend="connected">
        <span class="donut-legend__swatch donut-legend__swatch--brand"></span>
        <span>Sudah terhubung</span>
        <span class="donut-legend__value">${connected} <small>${pctInt}%</small></span>
      </button>
      <button class="donut-legend__item" type="button" data-donut-legend="rest">
        <span class="donut-legend__swatch donut-legend__swatch--rest"></span>
        <span>Belum terhubung</span>
        <span class="donut-legend__value">${notConnected} <small>${notPctInt}%</small></span>
      </button>
    </div>
  </div>
  <p class="donut-note">Arahkan kursor pada cincin atau legenda untuk melihat proporsi detail. Sebagian besar UMKM pada data masih mengandalkan penjualan langsung.</p>`;
}

function scatter(items) {
  const W = 640;
  const H = 360;
  const left = 56;
  const right = 18;
  const top = 24;
  const bottom = 44;
  const plotW = W - left - right;
  const plotH = H - top - bottom;
  const xMax = 25;
  const logMin = Math.log10(5e5);
  const logMax = Math.log10(1e8);

  const x = (value) => left + (value / xMax) * plotW;
  const y = (value) =>
    top + (1 - (Math.log10(Math.max(value, 5e5)) - logMin) / (logMax - logMin)) * plotH;

  const xTicks = [0, 5, 10, 15, 20, 25];
  const yTicks = [1e6, 3e6, 1e7, 3e7];

  const grid = [
    ...yTicks.map(
      (value) =>
        `<line class="scatter__grid" x1="${left}" x2="${W - right}" y1="${y(value).toFixed(1)}" y2="${y(value).toFixed(1)}" />`
    ),
    ...xTicks.map(
      (value) =>
        `<line class="scatter__grid" x1="${x(value).toFixed(1)}" x2="${x(value).toFixed(1)}" y1="${top}" y2="${H - bottom}" />`
    ),
  ].join("");

  const xLabels = xTicks
    .map(
      (value) =>
        `<text class="scatter__axis" x="${x(value).toFixed(1)}" y="${H - bottom + 16}" text-anchor="middle">${value}</text>`
    )
    .join("");

  const yLabels = yTicks
    .map(
      (value) =>
        `<text class="scatter__axis" x="${left - 8}" y="${(y(value) + 3).toFixed(1)}" text-anchor="end">${compactRupiah(value).replace("Rp", "")}</text>`
    )
    .join("");

  const points = items
    .map((item) => {
      const radius = 5.2 + Math.sqrt(item.pekerja || 1) * 1.7;
      const cx = x(item.lamaUsaha || 0);
      const cy = y(item.omzet);
      const color = CATEGORY_COLORS[item.kategori] || "#12594A";
      return `<circle
        class="scatter__point"
        cx="${cx.toFixed(1)}"
        cy="${cy.toFixed(1)}"
        r="${radius.toFixed(1)}"
        fill="${color}"
        fill-opacity="0.88"
        data-umkm-id="${item.id}"
        data-cat="${item.kategori}"
        data-cx="${cx.toFixed(1)}"
        data-cy="${cy.toFixed(1)}"
        data-r="${radius.toFixed(1)}"
        data-x-label="${escapeHtml(years(item.lamaUsaha))}"
        data-y-label="${escapeHtml(tierLabel(item.omzetTier))}"
        tabindex="0"
        role="button"
        aria-label="${escapeHtml(item.nama)}, ${years(item.lamaUsaha)}, omzet ${tierLabel(item.omzetTier)}"
      ></circle>`;
    })
    .join("");

  const catFilters = [
    `<button class="scatter-pill is-active" type="button" data-scatter-cat="semua" aria-pressed="true">Semua</button>`,
    ...Object.entries(CATEGORY_LABELS).map(
      ([key, label]) =>
        `<button class="scatter-pill" type="button" data-scatter-cat="${key}" data-cat="${key}" aria-pressed="false"><i aria-hidden="true"></i>${escapeHtml(label)}</button>`
    ),
  ].join("");

  return `<div class="scatter-pills" role="group" aria-label="Sorot kategori pada scatter plot">${catFilters}</div>
  <svg class="scatter" viewBox="0 0 ${W} ${H}" data-plot-left="${left}" data-plot-right="${W - right}" data-plot-top="${top}" data-plot-bottom="${H - bottom}" role="img" aria-label="Sebaran lama usaha dan omzet bulanan UMKM">
    ${grid}
    <line x1="${left}" x2="${left}" y1="${top}" y2="${H - bottom}" stroke="var(--line-strong)" />
    <line x1="${left}" x2="${W - right}" y1="${H - bottom}" y2="${H - bottom}" stroke="var(--line-strong)" />
    ${xLabels}${yLabels}
    <text class="scatter__axis-title" x="${left}" y="${top - 9}">Omzet / bulan (skala log)</text>
    <text class="scatter__axis-title" x="${W - right}" y="${H - 8}" text-anchor="end">Lama usaha (tahun)</text>
    <g class="scatter__crosshair" data-scatter-crosshair hidden>
      <line class="scatter__guide" data-guide-x x1="${left}" x2="${left}" y1="${top}" y2="${H - bottom}" />
      <line class="scatter__guide" data-guide-y x1="${left}" x2="${W - right}" y1="${top}" y2="${top}" />
      <circle class="scatter__halo" data-guide-halo cx="0" cy="0" r="10" />
    </g>
    <g class="scatter__points" data-scatter-points>${points}</g>
  </svg>`;
}

export function renderInsight(container, { meta, items, boundaries, potensi }) {
  const topCategory = Object.entries(meta.kategori).sort((a, b) => b[1].jumlah - a[1].jumlah)[0];
  const marketplacePct = Math.round((meta.marketplace / meta.jumlah) * 100);
  const kelurahanCount = Object.keys(meta.kelurahan).length;
  const kecamatanCount = Object.keys(meta.kecamatan).length;
  const topKecamatan = Object.entries(meta.kecamatan)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([name]) => name)
    .join(" dan ");
  const ranking = Object.entries(meta.kelurahan).sort((a, b) => b[1] - a[1]);
  const maxKel = Math.max(...ranking.map(([, count]) => count), 1);

  const legend = [
    ["0", "#EDE6D8"],
    ["1–2", "#DCEBE3"],
    ["3–4", "#B3D6C6"],
    ["5–6", "#7BB6A0"],
    ["7+", "#12594A"],
  ]
    .map(
      ([label, color]) =>
        `<span class="legend-scale__row"><span class="legend-scale__swatch" style="background:${color}"></span>${label} UMKM</span>`
    )
    .join("");

  const topList = ranking
    .slice(0, 5)
    .map(
      ([name, count]) => `<button class="top-list__item" type="button" data-kel-filter="${escapeHtml(name)}" data-kel-name="${escapeHtml(name)}" data-kel-count="${count}" aria-label="Buka Kel. ${escapeHtml(name)} di peta Jelajah, ${count} UMKM">
        <span class="top-list__name">${escapeHtml(name)}</span>
        <span class="top-list__bar"><span style="width:${(count / maxKel) * 100}%"></span></span>
        <span class="top-list__value">${count}</span>
      </button>`
    )
    .join("");

  const potensiRows = (potensi?.features || []).map((feature) => feature.properties).filter(Boolean);
  const potensiRanked = potensiRows
    .filter((row) => row.skor_potensi != null)
    .sort((a, b) => b.skor_potensi - a.skor_potensi);
  const potensiKelas = POTENSI_KELAS.map(({ kelas, color }) => ({
    kelas,
    color,
    count: potensiRows.filter((row) => row.kelas_potensi === kelas).length,
  }));
  const potensiTotal = potensiRows.length || 1;

  const potensiCard = potensiRows.length
    ? `<article class="panel-card panel-card--wide">
      <div class="panel-card__head">
        <div>
          <h2>Potensi UMKM per kelurahan</h2>
          <p>Skor gabungan jumlah usaha, rata-rata omzet, dan rasio digital tiap kelurahan.</p>
        </div>
        <span class="panel-card__tag">${potensiRanked.length} kelurahan berdata</span>
      </div>
      <div class="choropleth-layout">
        <div class="potensi-dist" data-dim-group>
          ${potensiKelas
            .map((row) => {
              const share = Math.round((row.count / potensiTotal) * 100);
              return `<div class="potensi-row" data-tip-potensi-kelas="${escapeHtml(row.kelas)}" data-tip-count="${row.count}" data-tip-share="${share}" data-tip-color="${row.color}">
                <span class="potensi-row__swatch" style="background:${row.color}"></span>
                <span class="potensi-row__name">${escapeHtml(row.kelas)}</span>
                <span class="potensi-row__track"><span style="width:${(row.count / potensiTotal) * 100}%;background:${row.color}"></span></span>
                <span class="potensi-row__value">${row.count}<small>${share}%</small></span>
              </div>`;
            })
            .join("")}
          <p class="chart-note">${icon("info")}Skor 0–100 = 0,40 jumlah UMKM + 0,35 rata-rata omzet + 0,25 rasio digital, dinormalisasi min–max antar kelurahan berdata. ${potensiKelas.find((row) => row.kelas === "Tidak Ada Data")?.count || 0} kelurahan tanpa sampel survei diberi kelas “Tidak Ada Data”, bukan “Rendah”.</p>
        </div>
        <aside class="choropleth-side">
          <h3>Skor tertinggi</h3>
          <div class="top-list" data-dim-group>
            ${potensiRanked
              .slice(0, 5)
              .map(
                (row) => `<button class="top-list__item" type="button" data-kel-filter="${escapeHtml(row.kelurahan)}" data-tip-potensi-kel="${escapeHtml(row.kelurahan)}" aria-label="Buka Kel. ${escapeHtml(row.kelurahan)} di peta Jelajah, skor ${scoreLabel(row.skor_potensi)}">
                  <span class="top-list__name">${escapeHtml(row.kelurahan)}</span>
                  <span class="top-list__bar"><span style="width:${row.skor_potensi}%;background:${potensiColor(row.kelas_potensi)}"></span></span>
                  <span class="top-list__value">${scoreLabel(row.skor_potensi)}</span>
                </button>`
              )
              .join("")}
          </div>
          <p class="choropleth-side__note">Klik nama kelurahan untuk membuka serta memperbesar wilayah itu di peta Jelajah.</p>
        </aside>
      </div>
    </article>`
    : "";

  const topCatPct = Math.round((topCategory[1].jumlah / (meta.jumlah || 1)) * 100);
  const kelSharePct = Math.round((kelurahanCount / (boundaries.features.length || 1)) * 100);

  container.innerHTML = `<div class="page__head">
    <div>
      <p class="eyebrow"><span class="eyebrow__dot" aria-hidden="true"></span>Potret wilayah</p>
      <h1 id="insightTitle">Pekanbaru dalam <em>angka.</em></h1>
      <p class="page__lead">${meta.jumlah} UMKM yang tersebar di ${kelurahanCount} kelurahan, dilihat dari kategori, skala omzet, dan jejak digitalnya.</p>
    </div>
    <div class="page__aside">
      <span class="data-pill"><span class="dot" aria-hidden="true"></span>Data survei · ${dateID(meta.dibuatPada)}</span>
      <span class="page__date">Sumber: <span translate="no">GIS.xlsx</span> · ${meta.jumlah} titik</span>
    </div>
  </div>

  <div class="stat-row">
    <div class="stat-card">
      <span class="stat-card__label">Usaha terdata</span>
      <strong class="stat-card__value" data-count-to="${meta.jumlah}">${meta.jumlah}</strong>
      <span class="stat-card__sub">di ${kelurahanCount} kelurahan dan ${kecamatanCount} kecamatan</span>
      <span class="stat-card__meter" aria-hidden="true"><span style="width:${Math.max(12, kelSharePct)}%"></span></span>
    </div>
    <div class="stat-card">
      <span class="stat-card__label">Kategori terbanyak</span>
      <strong class="stat-card__value"><span data-count-to="${topCategory[1].jumlah}">${topCategory[1].jumlah}</span> <small>usaha</small></strong>
      <span class="stat-card__sub">${escapeHtml(topCategory[1].label)} (${topCatPct}% dari total)</span>
      <span class="stat-card__meter stat-card__meter--kuliner" aria-hidden="true"><span style="width:${topCatPct}%"></span></span>
    </div>
    <div class="stat-card">
      <span class="stat-card__label">Jejak digital</span>
      <strong class="stat-card__value"><span data-count-to="${marketplacePct}">${marketplacePct}</span>%</strong>
      <span class="stat-card__sub">${meta.marketplace} usaha sudah terhubung marketplace</span>
      <span class="stat-card__meter stat-card__meter--accent" aria-hidden="true"><span style="width:${marketplacePct}%"></span></span>
    </div>
    <div class="stat-card">
      <span class="stat-card__label">Median omzet</span>
      <strong class="stat-card__value">${compactRupiah(meta.medianOmzet)}</strong>
      <span class="stat-card__sub">per bulan, dari ${meta.jumlah} catatan survei</span>
      <span class="stat-card__meter stat-card__meter--jasa" aria-hidden="true"><span style="width:62%"></span></span>
    </div>
  </div>

  <div class="insight-grid">
    <article class="panel-card">
      <div class="panel-card__head">
        <div>
          <h2>Kategori usaha</h2>
          <p>Komposisi jenis usaha pada dataset.</p>
        </div>
        <span class="panel-card__tag">Klik untuk filter</span>
      </div>
      <div class="bar-list" data-dim-group>${categoryBars(meta)}</div>
      <p class="chart-note">${icon("info")}Kuliner dan warung kuliner digabung; toko buku dan elektronik dipetakan ke Toko &amp; Retail.</p>
    </article>

    <article class="panel-card">
      <div class="panel-card__head">
        <div>
          <h2>Jejak marketplace</h2>
          <p>Berapa banyak yang sudah go-digital?</p>
        </div>
        <span class="panel-card__tag">Interaktif</span>
      </div>
      ${donut(meta)}
    </article>

    <article class="panel-card panel-card--wide">
      <div class="panel-card__head">
        <div>
          <h2>Sebaran per kelurahan</h2>
          <p>Jumlah UMKM terdata di tiap kelurahan Pekanbaru.</p>
        </div>
        <span class="panel-card__tag">${boundaries.features.length} kelurahan</span>
      </div>
      <div class="choropleth-layout" data-choropleth-root>
        <div>
          <div class="choropleth-frame">${choroplethSVG(boundaries, meta.kelurahan)}</div>
          <div class="legend-scale">${legend}</div>
        </div>
        <aside class="choropleth-side">
          <h3>Kelurahan terbanyak</h3>
          <div class="top-list" data-dim-group>${topList}</div>
          <p class="choropleth-side__note">Peta memuat seluruh ${boundaries.features.length} kelurahan; ${Object.keys(meta.kelurahan).length} di antaranya punya sampel UMKM. Arahkan kursor untuk sorot silang, atau klik untuk membuka wilayah itu di Jelajah.</p>
        </aside>
      </div>
    </article>

    ${potensiCard}

    <article class="panel-card">
      <div class="panel-card__head">
        <div>
          <h2>Lama usaha vs omzet</h2>
          <p>Apakah usaha yang lebih tua punya omzet lebih besar?</p>
        </div>
        <span class="panel-card__tag" data-scatter-count>${items.length} titik</span>
      </div>
      <div class="scatter-wrap" data-scatter-root>${scatter(items)}</div>
      <p class="chart-note">${icon("info")}Ukuran titik = jumlah pekerja. Sumbu omzet memakai skala log; arahkan kursor untuk crosshair &amp; klik titik untuk buka detail.</p>
    </article>

    <article class="panel-card">
      <div class="panel-card__head">
        <div>
          <h2>Sebaran kecamatan</h2>
          <p>${topKecamatan} memuat hampir seluruh titik.</p>
        </div>
        <span class="panel-card__tag">${kecamatanCount} kecamatan</span>
      </div>
      <div class="kec-list" data-dim-group>${kecamatanBars(meta)}</div>
      <p class="chart-note">${icon("map-pin")}${(meta.titikLuarBatas ?? 0) === 0 ? "Seluruh titik masuk batas kelurahan, jadi semua terhitung pada bar kecamatan." : `${meta.titikLuarBatas} titik berada di luar batas kelurahan acuan dan tidak dihitung pada bar kecamatan.`}</p>
    </article>
  </div>

  <div class="insight-foot">${icon("database")}
    <span>Angka dihitung langsung dari <strong>${meta.jumlah} baris survei</strong>. Omzet ditampilkan sebagai tier pada antarmuka untuk menjaga kewajaran data usaha. Baca <a href="?view=tentang">metode dan kamus data</a> untuk detailnya.</span>
  </div>

  <div class="chart-tip" id="insightTip" role="tooltip" hidden></div>`;
}

/**
 * Pasang interaksi ala Bklit UI untuk seluruh grafik Insight:
 * floating tooltip, hover dimming, crosshair scatter, donut interaktif,
 * dan sorot silang choropleth ↔ daftar kelurahan.
 */
export function bindInsightInteractions(container, { meta, items, potensi }) {
  if (!container || container.dataset.insightBound === "1") return;
  container.dataset.insightBound = "1";

  const tip = container.querySelector("#insightTip");
  const itemById = new Map(items.map((it) => [it.id, it]));
  const potensiByKel = new Map(
    (potensi?.features || [])
      .map((f) => f.properties)
      .filter(Boolean)
      .map((p) => [p.kelurahan, p])
  );

  function positionTip(clientX, clientY) {
    if (!tip || tip.hidden) return;
    const rect = tip.getBoundingClientRect();
    const pad = 12;
    const gap = 24;
    let left = clientX + gap;
    let top = clientY - rect.height - gap;
    if (left + rect.width > window.innerWidth - pad) {
      left = clientX - rect.width - gap;
    }
    if (top < pad) {
      top = clientY + gap;
    }
    left = Math.max(pad, Math.min(left, window.innerWidth - rect.width - pad));
    top = Math.max(pad, Math.min(top, window.innerHeight - rect.height - pad));
    tip.style.left = `${left}px`;
    tip.style.top = `${top}px`;
  }

  function showTip(html, event) {
    if (!tip) return;
    tip.innerHTML = html;
    tip.hidden = false;
    tip.classList.add("is-visible");
    if (event && typeof event.clientX === "number" && (event.clientX || event.clientY)) {
      positionTip(event.clientX, event.clientY);
    } else if (event?.target?.getBoundingClientRect) {
      const r = event.target.getBoundingClientRect();
      positionTip(r.left + r.width / 2, r.top);
    }
  }

  function hideTip() {
    if (!tip) return;
    tip.classList.remove("is-visible");
    tip.hidden = true;
  }

  function tipMarkup({ title, badge, color, rows = [], hint = "" }) {
    const dot = color ? `<span class="chart-tip__dot" style="background:${color}"></span>` : "";
    const badgeHtml = badge ? `<span class="chart-tip__badge">${escapeHtml(badge)}</span>` : "";
    const rowsHtml = rows
      .map(
        ([k, v]) =>
          `<div class="chart-tip__row"><span>${escapeHtml(k)}</span><strong>${escapeHtml(String(v))}</strong></div>`
      )
      .join("");
    const hintHtml = hint ? `<div class="chart-tip__hint">${escapeHtml(hint)}</div>` : "";
    return `<div class="chart-tip__head">${dot}<strong>${escapeHtml(title)}</strong>${badgeHtml}</div>
      ${rowsHtml ? `<div class="chart-tip__body">${rowsHtml}</div>` : ""}
      ${hintHtml}`;
  }

  // 1. Posisi tooltip mengikuti kursor (hanya aktif untuk peta Choropleth & titik Scatter Plot)
  window.addEventListener("scroll", hideTip, { passive: true });
  container.addEventListener("pointermove", (event) => {
    if (!tip?.hidden) positionTip(event.clientX, event.clientY);
  });

  // 2. Donut marketplace interaktif (expand segmen + morph angka tengah, tanpa tooltip mengambang)
  const donutRoot = container.querySelector("[data-donut-root]");
  if (donutRoot) {
    const pctEl = donutRoot.querySelector("[data-donut-pct]");
    const subEl = donutRoot.querySelector("[data-donut-sub]");
    const lblEl = donutRoot.querySelector("[data-donut-label]");
    const segs = donutRoot.querySelectorAll("[data-donut-seg]");
    const legends = donutRoot.querySelectorAll("[data-donut-legend]");

    const setDonutFocus = (key) => {
      if (!key) {
        donutRoot.classList.remove("has-focus");
        segs.forEach((s) => s.classList.remove("is-active"));
        legends.forEach((l) => l.classList.remove("is-active"));
        pctEl.textContent = donutRoot.dataset.defaultPct;
        subEl.textContent = donutRoot.dataset.defaultSub;
        lblEl.textContent = donutRoot.dataset.defaultLabel;
        return;
      }
      donutRoot.classList.add("has-focus");
      let activeSeg = null;
      segs.forEach((s) => {
        const on = s.dataset.donutSeg === key;
        s.classList.toggle("is-active", on);
        if (on) activeSeg = s;
      });
      legends.forEach((l) => l.classList.toggle("is-active", l.dataset.donutLegend === key));
      if (activeSeg) {
        pctEl.textContent = activeSeg.dataset.pct;
        subEl.textContent = activeSeg.dataset.sub;
        lblEl.textContent = activeSeg.dataset.label;
      }
    };

    segs.forEach((seg) => {
      seg.addEventListener("pointerenter", () => setDonutFocus(seg.dataset.donutSeg));
      seg.addEventListener("focus", () => setDonutFocus(seg.dataset.donutSeg));
      seg.addEventListener("pointerleave", () => setDonutFocus(null));
      seg.addEventListener("blur", () => setDonutFocus(null));
      seg.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          const active = seg.classList.contains("is-active");
          setDonutFocus(active ? null : seg.dataset.donutSeg);
        }
      });
    });
    legends.forEach((leg) => {
      leg.addEventListener("pointerenter", () => setDonutFocus(leg.dataset.donutLegend));
      leg.addEventListener("focus", () => setDonutFocus(leg.dataset.donutLegend));
      leg.addEventListener("pointerleave", () => setDonutFocus(null));
      leg.addEventListener("blur", () => setDonutFocus(null));
    });
  }

  // 3. Sorot silang Choropleth ↔ Daftar Kelurahan (tooltip hanya muncul saat hover poligon peta SVG)
  const coroRoot = container.querySelector("[data-choropleth-root]");
  if (coroRoot) {
    const svg = coroRoot.querySelector(".choropleth-svg");
    const areas = coroRoot.querySelectorAll(".choropleth__area");
    const topRows = coroRoot.querySelectorAll(".top-list__item");
    const total = meta.jumlah || 1;

    const highlightKel = (name, count, event, withTooltip = false) => {
      if (!name) {
        svg?.classList.remove("has-hover");
        areas.forEach((a) => a.classList.remove("is-highlighted"));
        topRows.forEach((r) => r.classList.remove("is-highlighted"));
        hideTip();
        return;
      }
      svg?.classList.add("has-hover");
      areas.forEach((a) => a.classList.toggle("is-highlighted", a.dataset.kelName === name));
      topRows.forEach((r) => r.classList.toggle("is-highlighted", r.dataset.kelName === name));
      if (!withTooltip) {
        hideTip();
        return;
      }
      const num = Number(count) || 0;
      const share = Math.round((num / total) * 100);
      showTip(
        tipMarkup({
          title: `Kel. ${name}`,
          rows: [
            ["Usaha terdata", num > 0 ? `${num} UMKM` : "Belum ada sampel"],
            ...(num > 0 ? [["Porsi dataset", `${share}%`]] : []),
          ],
          hint: "Klik untuk lihat wilayah di peta Jelajah",
        }),
        event
      );
    };

    coroRoot.addEventListener("pointerover", (event) => {
      const target = event.target.closest("[data-kel-name]");
      if (!target || !coroRoot.contains(target)) {
        highlightKel(null);
        return;
      }
      const isMapShape = Boolean(target.closest(".choropleth-svg"));
      highlightKel(target.dataset.kelName, target.dataset.kelCount, event, isMapShape);
    });
    coroRoot.addEventListener("pointerleave", () => highlightKel(null));
    coroRoot.addEventListener("focusin", (event) => {
      const target = event.target.closest("[data-kel-name]");
      if (!target) return;
      const isMapShape = Boolean(target.closest(".choropleth-svg"));
      highlightKel(target.dataset.kelName, target.dataset.kelCount, event, isMapShape);
    });
    coroRoot.addEventListener("focusout", (event) => {
      if (!coroRoot.contains(event.relatedTarget)) highlightKel(null);
    });
  }

  // 5. Scatter Plot: crosshair interaktif, filter kategori, dan tooltip privasi (tier omzet)
  const scatterRoot = container.querySelector("[data-scatter-root]");
  if (scatterRoot) {
    const svg = scatterRoot.querySelector(".scatter");
    const crosshair = scatterRoot.querySelector("[data-scatter-crosshair]");
    const guideX = scatterRoot.querySelector("[data-guide-x]");
    const guideY = scatterRoot.querySelector("[data-guide-y]");
    const halo = scatterRoot.querySelector("[data-guide-halo]");
    const pointsGroup = scatterRoot.querySelector("[data-scatter-points]");
    const points = [...scatterRoot.querySelectorAll(".scatter__point")];
    const pills = [...scatterRoot.querySelectorAll("[data-scatter-cat]")];
    const countTag = scatterRoot.closest(".panel-card")?.querySelector("[data-scatter-count]");

    let activeCat = "semua";

    pills.forEach((pill) => {
      pill.addEventListener("click", () => {
        activeCat = pill.dataset.scatterCat;
        pills.forEach((p) => {
          const on = p === pill;
          p.classList.toggle("is-active", on);
          p.setAttribute("aria-pressed", String(on));
        });
        let visibleCount = 0;
        points.forEach((pt) => {
          const match = activeCat === "semua" || pt.dataset.cat === activeCat;
          pt.style.removeProperty("opacity");
          pt.classList.toggle("is-muted", !match);
          if (match) visibleCount++;
        });
        if (countTag) countTag.textContent = `${visibleCount} titik`;
      });
    });

    const focusPoint = (pt, event) => {
      if (!pt) {
        pointsGroup?.classList.remove("has-hover");
        points.forEach((p) => p.classList.remove("is-hovered"));
        if (crosshair) crosshair.hidden = true;
        hideTip();
        return;
      }
      const item = itemById.get(pt.dataset.umkmId);
      if (!item) return;

      pointsGroup?.classList.add("has-hover");
      points.forEach((p) => p.classList.toggle("is-hovered", p === pt));

      if (crosshair && guideX && guideY && halo) {
        const cx = pt.dataset.cx;
        const cy = pt.dataset.cy;
        const r = Number(pt.dataset.r) + 4.5;
        guideX.setAttribute("x1", cx);
        guideX.setAttribute("x2", cx);
        guideY.setAttribute("y1", cy);
        guideY.setAttribute("y2", cy);
        halo.setAttribute("cx", cx);
        halo.setAttribute("cy", cy);
        halo.setAttribute("r", r.toFixed(1));
        halo.style.stroke = CATEGORY_COLORS[item.kategori] || "";
        crosshair.hidden = false;
      }

      showTip(
        tipMarkup({
          title: item.nama,
          badge: CATEGORY_LABELS[item.kategori] || item.kategori,
          color: CATEGORY_COLORS[item.kategori],
          rows: [
            ["Lama usaha", years(item.lamaUsaha)],
            ["Skala omzet", `${tierLabel(item.omzetTier)} / bln`],
            ["Tenaga kerja", `${number(item.pekerja || 1)} orang`],
            ["Wilayah", `Kel. ${item.kelurahan}`],
          ],
          hint: "Klik titik untuk buka detail usaha",
        }),
        event
      );
    };

    svg?.addEventListener("pointerover", (event) => {
      const pt = event.target.closest(".scatter__point");
      if (pt) focusPoint(pt, event);
    });
    svg?.addEventListener("pointerout", (event) => {
      const pt = event.target.closest(".scatter__point");
      if (pt) focusPoint(null);
    });
    svg?.addEventListener("focusin", (event) => {
      const pt = event.target.closest(".scatter__point");
      if (pt) focusPoint(pt, event);
    });
    svg?.addEventListener("focusout", (event) => {
      if (!svg.contains(event.relatedTarget)) focusPoint(null);
    });
  }
}
