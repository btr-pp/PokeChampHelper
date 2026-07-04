/**
 * normalize-abilities.js
 *
 * fetch-champions-data.js 從 Serebii 抓到的特性是「顯示名字串」（例如 "Lightning Rod"），
 * 但前端 index.html 需要的是 PokeAPI 風格的物件 { id, isHidden, slot }（例如 "lightning-rod"）。
 * 本腳本把 data/champions-pokemon.json 內所有 abilities 由字串正規化成物件，
 * 並用 data/abilities.json 驗證每個 id 是否有對應的中英文名/說明。
 *
 * 管線順序：
 *   1) node scripts/fetch-champions-data.js   # 產生 roster/種族值/招式/字串特性（含 fooben 修正）
 *   2) node scripts/normalize-abilities.js     # 把特性字串轉成 { id, isHidden, slot }
 * 若步驟 2 報告有 id 不在 abilities.json，請到 abilities.json 補上該特性
 * （PokeAPI 沒有的《Champions》限定特性如 eelevate / fire-mane 需手動維護）。
 *
 * 本腳本具冪等性：若 abilities 已是物件則原樣保留。
 * 使用方式：node scripts/normalize-abilities.js
 */

const fs = require("fs");
const path = require("path");

const POKE_PATH = path.join(__dirname, "..", "data", "champions-pokemon.json");
const POKE_JS_PATH = path.join(__dirname, "..", "data", "champions-pokemon.js");
const ABIL_PATH = path.join(__dirname, "..", "data", "abilities.json");

// Serebii 與 PokeAPI 拼法不同的少數例外
const SLUG_ALIAS = { compoundeyes: "compound-eyes" };
const slug = (name) => {
  const s = String(name).toLowerCase().replace(/['.]/g, "").replace(/\s+/g, "-");
  return SLUG_ALIAS[s] || s;
};

const poke = JSON.parse(fs.readFileSync(POKE_PATH, "utf-8"));
const abil = JSON.parse(fs.readFileSync(ABIL_PATH, "utf-8"));

// 既有物件特性 → 記錄 isHidden/slot，供字串轉換時沿用
const metaById = new Map();
const noteMeta = (list) =>
  (list || []).forEach((a) => {
    if (a && typeof a === "object" && a.id && !metaById.has(a.id))
      metaById.set(a.id, { isHidden: !!a.isHidden, slot: a.slot || 1 });
  });
poke.pokemon.forEach((p) => {
  noteMeta(p.abilities);
  (p.forms || []).forEach((f) => noteMeta(f.abilities));
});

const missing = new Set();
function normalize(list) {
  return (list || []).map((a, i) => {
    if (a && typeof a === "object" && a.id) return a; // 已是物件，保留
    const id = slug(a);
    if (!abil[id]) missing.add(id + "  ⟵ " + a);
    const meta = metaById.get(id);
    return { id, isHidden: meta ? meta.isHidden : false, slot: meta ? meta.slot : i + 1 };
  });
}

let converted = 0;
poke.pokemon.forEach((p) => {
  const before = JSON.stringify(p.abilities);
  p.abilities = normalize(p.abilities);
  if (JSON.stringify(p.abilities) !== before) converted++;
  (p.forms || []).forEach((f) => (f.abilities = normalize(f.abilities)));
});

fs.writeFileSync(POKE_PATH, JSON.stringify(poke, null, 2), "utf-8");
fs.writeFileSync(POKE_JS_PATH, "var CHAMPIONS_DATA = " + JSON.stringify(poke) + ";", "utf-8");

console.log(`✅ 正規化完成：${poke.pokemon.length} 隻寶可夢（${converted} 筆特性由字串轉物件）`);
if (missing.size) {
  console.log(`\n⚠️ 以下特性 id 不在 abilities.json，請手動補上 (${missing.size})：`);
  [...missing].sort().forEach((x) => console.log("  " + x));
  process.exitCode = 1;
} else {
  console.log("所有特性 id 皆有 abilities.json 對應。");
}
