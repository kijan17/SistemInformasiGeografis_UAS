/**
 * Pemeriksa design token.
 * =======================
 * Memastikan base.css, app.css, map.css, dan pages.css tidak menyimpan warna
 * mentah. Semua warna harus lewat token di src/styles/tokens.css, dan transparansi
 * memakai color-mix() terhadap token.
 *
 * Jalankan: npm run lint:tokens
 */
import { readFileSync } from "node:fs";

const FILES = ["base.css", "app.css", "home.css", "map.css", "pages.css"];
const RULES = [
  { name: "hex", pattern: /#[0-9a-fA-F]{3,8}\b/g },
  { name: "rgb/hsl", pattern: /\b(?:rgb|rgba|hsl|hsla)\(/g },
];

let problems = 0;

for (const file of FILES) {
  const path = new URL(`../src/styles/${file}`, import.meta.url);
  const lines = readFileSync(path, "utf8").split("\n");

  lines.forEach((line, index) => {
    for (const rule of RULES) {
      rule.pattern.lastIndex = 0;
      const found = line.match(rule.pattern);
      if (!found) continue;
      problems += found.length;
      console.log(
        `src/styles/${file}:${index + 1}  ${rule.name}  ${found.join(", ")}  → ${line.trim()}`
      );
    }
  });
}

if (problems) {
  console.log(`\n${problems} warna mentah ditemukan. Pakai token dari src/styles/tokens.css.`);
  process.exit(1);
}

console.log("Bersih: tidak ada hex/rgb/hsl mentah di CSS fitur.");
