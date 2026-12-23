// v2.4.0 套餐模板测试：纯函数 + DOM mock + 接线
const fs = require("fs");
const assert = require("assert");
const html = fs.readFileSync(__dirname + "/app/src/main/assets/index.html", "utf8");
const manifest = fs.readFileSync(__dirname + "/app/src/main/AndroidManifest.xml", "utf8");
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
new Function(script.replace(/seedIfNeeded\(\);[\s\S]*$/, ""));
console.log("syntax ok");
function extract(name) {
  const m = script.match(new RegExp("function " + name + "\\([\\s\\S]*?\\n\\}"));
  assert(m, "missing " + name); return m[0];
}
const constLine = script.match(/const COPYABLE_TYPES=\[[^\]]*\];/)[0];
eval(constLine.replace("const COPYABLE_TYPES", "globalThis.COPYABLE_TYPES"));
["uniqueId", "comboEntries", "makeComboRecord", "upsertCombo", "comboTotals",
 "makeRecordsFromCombo", "applyCombo", "searchHistory", "copyableDayRecords",
 "makeFavoriteRecord"].forEach(n => { globalThis[n] = eval("(" + extract(n) + ")"); });

const recs = [
  { id: 1, type: "meal", name: "杂粮粥", date: "2026-12-23", time: "08:02", nutrients: { kcal: 515, protein_g: 28, water_ml: 350 }, updatedAt: 100 },
  { id: 2, type: "coffee", name: "美式咖啡", date: "2026-12-23", time: "09:00", nutrients: { kcal: 5, protein_g: 0, water_ml: 300, caffeine_mg: 120 }, updatedAt: 200 },
  { id: 3, type: "water", name: "一杯水", date: "2026-12-23", time: "10:00", nutrients: { water_ml: 500 }, updatedAt: 300 },
  { id: 4, type: "weight", name: "体重", date: "2026-12-23", time: "07:00", nutrients: {}, weightKg: 88 },
  { id: 5, type: "favorite", baseType: "meal", name: "收藏粥", date: "", time: "", nutrients: { kcal: 1 } },
];

// 建套餐：过滤体重/收藏、营养深拷贝、空名/空项拒绝
let combo = makeComboRecord(" 常吃早餐 ", [recs[0], recs[1], recs[3], recs[4]], 1000);
assert.strictEqual(combo.type, "combo"); assert.strictEqual(combo.name, "常吃早餐");
assert.strictEqual(combo.items.length, 2); assert.strictEqual(combo.date, "");
combo.items[0].nutrients.kcal = 1; assert.strictEqual(recs[0].nutrients.kcal, 515);
assert.strictEqual(makeComboRecord("  ", [recs[0]], 1), null);
assert.strictEqual(makeComboRecord("x", [], 1), null);
assert.strictEqual(makeComboRecord("x", [recs[3]], 1), null);
console.log("make combo ok");

// upsert：同名更新保留 id、新名新增、列表倒序
let res = upsertCombo(recs, "常吃早餐", [recs[0], recs[1]], 1000);
assert.strictEqual(res.updated, false); assert.strictEqual(res.records.length, recs.length + 1);
let res2 = upsertCombo(res.records, "常吃早餐", [recs[0], recs[1], recs[2]], 2000);
assert.strictEqual(res2.updated, true); assert.strictEqual(res2.records.length, res.records.length);
assert.strictEqual(res2.combo.id, res.combo.id); assert.strictEqual(res2.combo.items.length, 3);
res2 = upsertCombo(res2.records, "晚餐套餐", [recs[0]], 3000);
assert.deepStrictEqual(comboEntries(res2.records).map(c => c.name), ["晚餐套餐", "常吃早餐"]);
assert.strictEqual(upsertCombo(recs, "", [recs[0]], 1), null);
console.log("upsert ok");

// 合计
assert.deepStrictEqual(comboTotals(res.combo), { kcal: 520, protein_g: 28, water_ml: 650 });
assert.deepStrictEqual(comboTotals(null), { kcal: 0, protein_g: 0, water_ml: 0 });
console.log("totals ok");

// 一键记：整组新记录、所选日期+当前时间、id 不撞车、营养深拷贝
let applied = applyCombo(res.records, res.combo.id, "2026-12-24", "08:15", 1000);
assert.strictEqual(applied.created.length, 2);
assert(applied.created.every(r => r.date === "2026-12-24" && r.time === "08:15"));
assert.deepStrictEqual(applied.created.map(r => r.name), ["杂粮粥", "美式咖啡"]);
assert.strictEqual(new Set(applied.records.map(r => r.id)).size, applied.records.length, "ids unique");
applied.created[0].nutrients.kcal = 9;
assert.strictEqual(comboEntries(applied.records)[0].items[0].nutrients.kcal, 515, "combo snapshot intact");
assert.strictEqual(applyCombo(res.records, 99999, "2026-12-24", "08:15", 1).created.length, 0);
assert.deepStrictEqual(makeRecordsFromCombo(recs[0], "2026-12-24", "08:15", [], 1), []);
console.log("apply ok");

// 套餐不参与搜索/复制昨天/收藏
const withCombo = res.records;
assert(!searchHistory(withCombo, "常吃").some(r => r.type === "combo"));
assert(!copyableDayRecords(withCombo, "2026-12-23").some(r => r.type === "combo"));
assert.strictEqual(makeFavoriteRecord(res.combo, 1), null);
console.log("exclusions ok");

// DOM mock：渲染、勾选存套餐、无名/无勾选提示、一键记累计联动、删除
(function () {
  const store = { nutrition_records_v1: JSON.stringify(recs) };
  const els = {};
  const mkEl = (id) => els[id] || (els[id] = { id, value: "", textContent: "", innerHTML: "" });
  ["comboList", "comboName", "comboPickList", "comboMsg", "datePick"].forEach(mkEl);
  mkEl("datePick").value = "2026-12-23";
  let boxes = [];
  let syncScheduled = 0, renders = 0, tombstones = [];
  const sandbox = new Function("document", "localStorage", "render", "scheduleSync", "confirm", "addTombstone",
    "const LS_KEY='nutrition_records_v1';" +
    "const TYPE_NAME={meal:'餐食',water:'水',coffee:'咖啡',alcohol:'酒',weight:'体重',favorite:'收藏',combo:'套餐'};" +
    "const NUTRIENTS=[['kcal'],['protein_g'],['water_ml']];" +
    constLine +
    extract("fmt") + extract("todayStr") + extract("nowTime") + extract("escapeHtml") +
    extract("uniqueId") + extract("copyableDayRecords") + extract("sumDay") +
    extract("comboEntries") + extract("makeComboRecord") + extract("upsertCombo") +
    extract("comboTotals") + extract("makeRecordsFromCombo") + extract("applyCombo") +
    "function load(){try{return JSON.parse(localStorage.getItem(LS_KEY)||'[]')}catch(e){return[]}}" +
    "function store(r){localStorage.setItem(LS_KEY,JSON.stringify(r));scheduleSync()}" +
    extract("renderCombos") + extract("saveComboFromPicked") +
    extract("recordCombo") + extract("deleteCombo") +
    ";return {renderCombos,saveComboFromPicked,recordCombo,deleteCombo,load,sumDay};"
  )({ getElementById: mkEl, querySelectorAll: () => boxes },
    { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = v; } },
    () => { renders++; }, () => { syncScheduled++; }, () => true, id => tombstones.push(id));

  // 空状态 + 勾选列表只含当日四类记录
  sandbox.renderCombos(sandbox.load(), "2026-12-23");
  assert(mkEl("comboList").innerHTML.includes("还没有套餐"));
  assert.strictEqual((mkEl("comboPickList").innerHTML.match(/comboPickCheck/g) || []).length, 3);
  sandbox.renderCombos(sandbox.load(), "2026-12-20");
  assert(mkEl("comboPickList").innerHTML.includes("还没有可存入套餐"));

  // 无名 / 无勾选不保存
  mkEl("comboName").value = "  ";
  boxes = [{ value: "1", checked: true }];
  sandbox.saveComboFromPicked();
  assert(mkEl("comboMsg").textContent.includes("起个名称"));
  assert.strictEqual(sandbox.load().length, recs.length);
  mkEl("comboName").value = "常吃早餐";
  boxes = [{ value: "1", checked: false }];
  sandbox.saveComboFromPicked();
  assert(mkEl("comboMsg").textContent.includes("勾选至少一条"));
  assert.strictEqual(sandbox.load().length, recs.length);

  // 勾选两条存套餐
  boxes = [{ value: "1", checked: true }, { value: "2", checked: true }, { value: "3", checked: false }];
  sandbox.saveComboFromPicked();
  let saved = sandbox.load();
  const savedCombo = saved.find(r => r.type === "combo");
  assert(savedCombo && savedCombo.items.length === 2);
  assert(mkEl("comboMsg").textContent.includes("已保存套餐：常吃早餐（2 项）"));
  assert.strictEqual(mkEl("comboName").value, "");
  // 套餐本身不计入当日累计
  assert.strictEqual(sandbox.sumDay(saved, "2026-12-23").kcal, 520);

  // 渲染套餐卡片：合计与一键按钮
  sandbox.renderCombos(saved, "2026-12-23");
  assert(mkEl("comboList").innerHTML.includes("常吃早餐"));
  assert(mkEl("comboList").innerHTML.includes("2 项 · 520 千卡"));
  assert(mkEl("comboList").innerHTML.includes("recordCombo(" + savedCombo.id + ")"));

  // 一键记到所选日期，累计增加整组
  mkEl("datePick").value = "2026-12-24";
  sandbox.recordCombo(savedCombo.id);
  saved = sandbox.load();
  assert.strictEqual(saved.filter(r => r.date === "2026-12-24").length, 2);
  assert.strictEqual(sandbox.sumDay(saved, "2026-12-24").kcal, 520);
  assert(mkEl("comboMsg").textContent.includes("已一键记套餐：常吃早餐，2 项记到 2026-12-24"));
  assert(syncScheduled >= 2);

  // 删除套餐走墓碑、已记记录不受影响
  sandbox.deleteCombo(savedCombo.id);
  saved = sandbox.load();
  assert(!saved.some(r => r.type === "combo"));
  assert.strictEqual(saved.filter(r => r.date === "2026-12-24").length, 2);
  assert.deepStrictEqual(tombstones, [savedCombo.id]);
  assert(renders >= 3);
  console.log("dom mock ok");
})();

// 接线与版本
for (const s of ["套餐模板", "comboList", "comboName", "comboPickCheck",
                 "saveComboFromPicked()", "recordCombo(", "deleteCombo(",
                 "renderCombos(records,date)", "一键记套餐"]) {
  assert(html.includes(s), "missing wiring " + s);
}
assert(html.includes('const APP_VERSION="2.4.0"'), "APP_VERSION 2.4.0");
assert(html.includes("v2.4.0"), "version label 2.4.0");
assert(manifest.includes('android:versionCode="20"'), "versionCode 20");
assert(manifest.includes('android:versionName="2.4.0"'), "versionName 2.4.0");
console.log("wiring ok");
console.log("ALL PASS");
