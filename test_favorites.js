// 常用收藏测试：纯函数 + DOM mock + 同步/累计隔离接线
const fs = require("fs");
const assert = require("assert");
const html = fs.readFileSync(__dirname + "/app/src/main/assets/index.html", "utf8");
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
new Function(script.replace(/seedIfNeeded\(\);[\s\S]*$/, ""));
console.log("syntax ok");
function extract(name) {
  const m = script.match(new RegExp("function " + name + "\\([\\s\\S]*?\\n\\}"));
  assert(m, "missing " + name); return m[0];
}
eval(extract("favoriteEntries")); eval(extract("makeFavoriteRecord"));
eval(extract("upsertFavorite")); eval(extract("uniqueId")); eval(extract("makeRecordFromFavorite"));

const meal = { id: 1, type: "meal", name: "早餐", date: "2026-12-23", time: "08:02",
  nutrients: { kcal: 515, protein_g: 28, water_ml: 350 }, updatedAt: 100 };
const water = { id: 2, type: "water", name: "一杯水", date: "2026-12-23", time: "08:24",
  nutrients: { water_ml: 500 }, updatedAt: 200 };

// 收藏生成：独立类型、保留营养、深拷贝
let fav = makeFavoriteRecord(meal, 1000);
assert.strictEqual(fav.type, "favorite"); assert.strictEqual(fav.baseType, "meal");
assert.strictEqual(fav.date, ""); assert.deepStrictEqual(fav.nutrients, meal.nutrients);
fav.nutrients.kcal = 1; assert.strictEqual(meal.nutrients.kcal, 515, "nutrients copied");
// 体重/收藏本身不能收藏
assert.strictEqual(makeFavoriteRecord({ type: "weight", name: "体重" }, 1), null);
assert.strictEqual(makeFavoriteRecord(fav, 1), null);
assert.strictEqual(makeFavoriteRecord(null, 1), null);

// upsert：新增、同名同类型更新不重复、不同类型同名并存
let res = upsertFavorite([meal], meal, 1000);
assert.strictEqual(res.updated, false); assert.strictEqual(res.records.length, 2);
const meal2 = Object.assign({}, meal, { nutrients: { kcal: 600 } });
res = upsertFavorite(res.records, meal2, 2000);
assert.strictEqual(res.updated, true); assert.strictEqual(res.records.length, 2);
assert.strictEqual(favoriteEntries(res.records)[0].nutrients.kcal, 600);
res = upsertFavorite(res.records,
  { id: 9, type: "coffee", name: "早餐", nutrients: { kcal: 5 } }, 3000);
assert.strictEqual(res.records.length, 3);
assert.strictEqual(favoriteEntries(res.records).length, 2);
// 收藏按更新时间倒序
assert.strictEqual(favoriteEntries(res.records)[0].baseType, "coffee");
console.log("upsert ok");

// 再记一遍：新 id、指定日期时间、原类型、营养深拷贝
const favMeal = favoriteEntries(res.records).find(f => f.baseType === "meal");
let again = makeRecordFromFavorite(favMeal, "2026-12-24", "08:10", 4000);
assert.strictEqual(again.id, 4000); assert.strictEqual(again.type, "meal");
assert.strictEqual(again.date, "2026-12-24"); assert.strictEqual(again.time, "08:10");
assert.strictEqual(again.nutrients.kcal, 600);
again.nutrients.kcal = 2; assert.strictEqual(favMeal.nutrients.kcal, 600);
assert.strictEqual(makeRecordFromFavorite(meal, "2026-12-24", "08:10", 1), null);
assert.strictEqual(uniqueId([{id:100},{id:101}],100),102);
assert.strictEqual(uniqueId([],100),100);
console.log("record again ok");

// DOM mock：收藏、再记一遍、删除收藏、累计隔离
(function () {
  const store = { nutrition_records_v1: JSON.stringify([meal, water]),
    nutrition_tombstones_v1: "[]" };
  const els = {};
  const mkEl = (id) => els[id] || (els[id] = { id, value: "", textContent: "", innerHTML: "" });
  ["favList", "favMsg", "datePick"].forEach(mkEl);
  mkEl("datePick").value = "2026-12-23";
  let syncScheduled = 0, renders = 0;
  const sandbox = new Function("document", "localStorage", "render", "scheduleSync", "confirm",
    "const LS_KEY='nutrition_records_v1',LS_TOMB='nutrition_tombstones_v1';" +
    "const TYPE_NAME={meal:'餐食',water:'水',coffee:'咖啡',alcohol:'酒',weight:'体重',favorite:'收藏'};" +
    "const NUTRIENTS=[['kcal'],['protein_g'],['water_ml']];" +
    extract("fmt") + extract("todayStr") + extract("nowTime") + extract("escapeHtml") +
    extract("favoriteEntries") + extract("makeFavoriteRecord") + extract("upsertFavorite") +
    extract("uniqueId") + extract("makeRecordFromFavorite") + extract("sumDay") +
    "function load(){try{return JSON.parse(localStorage.getItem(LS_KEY)||'[]')}catch(e){return[]}}" +
    "function store(r){localStorage.setItem(LS_KEY,JSON.stringify(r));scheduleSync()}" +
    "function loadTomb(){try{return JSON.parse(localStorage.getItem(LS_TOMB)||'[]')}catch(e){return[]}}" +
    "function addTombstone(id){const t=loadTomb().filter(x=>x.id!==id);t.push({id:id,at:Date.now()});localStorage.setItem(LS_TOMB,JSON.stringify(t))}" +
    extract("renderFavorites") + extract("addFavorite") +
    extract("recordFavoriteAgain") + extract("deleteFavorite") +
    ";return {addFavorite,recordFavoriteAgain,deleteFavorite,renderFavorites,load,sumDay};"
  )({ getElementById: mkEl },
    { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = v; } },
    () => { renders++; }, () => { syncScheduled++; }, () => true);

  sandbox.addFavorite(1);
  let saved = sandbox.load();
  assert.strictEqual(saved.length, 3);
  const f = saved.find(r => r.type === "favorite");
  assert(f && f.name === "早餐"); assert(syncScheduled >= 1, "favorite schedules sync");
  assert(mkEl("favMsg").textContent.includes("已收藏"));
  // 收藏不计入当日累计（515 而非 1030）
  assert.strictEqual(sandbox.sumDay(saved, "2026-12-23").kcal, 515);
  // 渲染列表含再记一遍/删除
  sandbox.renderFavorites(saved);
  assert(mkEl("favList").innerHTML.includes("再记一遍"));
  assert(mkEl("favList").innerHTML.includes("recordFavoriteAgain("));
  // 再记一遍：多一条餐食，累计翻倍
  sandbox.recordFavoriteAgain(f.id);
  saved = sandbox.load();
  assert.strictEqual(saved.filter(r => r.type === "meal").length, 2);
  assert.strictEqual(sandbox.sumDay(saved, "2026-12-23").kcal, 1030);
  assert(mkEl("favMsg").textContent.includes("已再记一遍"));
  // 重复收藏同名更新不重复
  sandbox.addFavorite(1);
  assert.strictEqual(sandbox.load().filter(r => r.type === "favorite").length, 1);
  // 删除收藏：墓碑写入，已记记录保留
  sandbox.deleteFavorite(f.id);
  saved = sandbox.load();
  assert.strictEqual(saved.filter(r => r.type === "favorite").length, 0);
  assert.strictEqual(saved.filter(r => r.type === "meal").length, 2);
  assert.strictEqual(JSON.parse(store.nutrition_tombstones_v1).length, 1);
  // 空收藏提示
  sandbox.renderFavorites(saved);
  assert(mkEl("favList").innerHTML.includes("还没有收藏"));
  assert(renders >= 3);
  console.log("dom mock ok");
})();

// 接线：看板卡片、记录收藏按钮、render 联动、累计/列表排除收藏、同步走 records
for (const s of ["常用收藏", "renderFavorites(records)", "addFavorite(${r.id})",
                 "recordFavoriteAgain(", "deleteFavorite(", 'r.type!=="favorite"',
                 'type:"favorite"', "Object.assign({},r,"]) {
  assert(html.includes(s), "missing wiring " + s);
}
assert(html.includes('const APP_VERSION="2.2.0"'), "APP_VERSION not 2.2.0");
assert(html.includes("v2.2.0"), "version label not 2.2.0");
console.log("wiring ok");
console.log("ALL PASS");
