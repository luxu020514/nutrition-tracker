// v2.4.0 历史搜索 + 复制昨天测试：纯函数 + DOM mock + 接线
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
eval(constLine.replace("const COPYABLE_TYPES","globalThis.COPYABLE_TYPES"));
eval(extract("uniqueId")); eval(extract("searchHistory"));
eval(extract("copyableDayRecords")); eval(extract("makeCopiedRecord"));
eval(extract("copyDayRecords")); eval(extract("dateOffsetStr"));

const recs = [
  { id: 1, type: "meal", name: "早餐粥", date: "2026-12-22", time: "08:02", nutrients: { kcal: 515, protein_g: 28 }, updatedAt: 100 },
  { id: 2, type: "water", name: "一杯水", date: "2026-12-22", time: "10:00", nutrients: { water_ml: 500 }, updatedAt: 200 },
  { id: 3, type: "meal", name: "早餐面", date: "2026-12-21", time: "07:30", nutrients: { kcal: 600 }, updatedAt: 300 },
  { id: 4, type: "coffee", name: "美式 Coffee", date: "2026-12-22", time: "09:00", nutrients: { kcal: 5, caffeine_mg: 120 }, updatedAt: 400 },
  { id: 5, type: "weight", name: "体重早餐", date: "2026-12-22", time: "07:00", nutrients: {}, weightKg: 88 },
  { id: 6, type: "favorite", baseType: "meal", name: "早餐收藏", date: "", time: "", nutrients: { kcal: 1 } },
  { id: 7, type: "meal", name: "午餐", date: "2026-12-23", time: "12:00", nutrients: { kcal: 950 } },
];

// 搜索：子串、倒序、排除体重/收藏、空查询、大小写、limit
let hits = searchHistory(recs, "早餐");
assert.deepStrictEqual(hits.map(r => r.id), [1, 3]);
assert.deepStrictEqual(searchHistory(recs, "  "), []);
assert.deepStrictEqual(searchHistory(recs, "不存在"), []);
assert.deepStrictEqual(searchHistory(recs, "coffee").map(r => r.id), [4]);
assert.deepStrictEqual(searchHistory(recs, "早餐", 1).map(r => r.id), [1]);
console.log("search ok");

// 昨天可复制列表：只含四类、按时间升序
assert.deepStrictEqual(copyableDayRecords(recs, "2026-12-22").map(r => r.id), [1, 4, 2]);
assert.deepStrictEqual(copyableDayRecords(recs, "2026-12-20"), []);
assert.strictEqual(dateOffsetStr("2026-12-23", -1), "2026-12-22");
assert.strictEqual(dateOffsetStr("2027-01-01", -1), "2026-12-31");
console.log("copyable ok");

// 复制单条：新 id/日期、保留时间类型、营养深拷贝、非法类型拒绝
let one = makeCopiedRecord(recs[0], "2026-12-23", 900, 5000);
assert.strictEqual(one.id, 900); assert.strictEqual(one.date, "2026-12-23");
assert.strictEqual(one.time, "08:02"); assert.strictEqual(one.type, "meal");
one.nutrients.kcal = 1; assert.strictEqual(recs[0].nutrients.kcal, 515);
assert.strictEqual(makeCopiedRecord(recs[4], "2026-12-23", 1, 1), null);
assert.strictEqual(makeCopiedRecord(null, "2026-12-23", 1, 1), null);
console.log("copy one ok");

// 复制整天：全选/勾选子集/同日拒绝/id 不撞车
let res = copyDayRecords(recs, "2026-12-22", "2026-12-23", null, 1000);
assert.strictEqual(res.copied.length, 3);
assert.strictEqual(res.records.length, recs.length + 3);
assert(res.copied.every(r => r.date === "2026-12-23"));
assert.strictEqual(new Set(res.records.map(r => r.id)).size, res.records.length, "ids unique");
res = copyDayRecords(recs, "2026-12-22", "2026-12-23", [1, 2], 2000);
assert.deepStrictEqual(res.copied.map(r => r.name), ["早餐粥", "一杯水"]);
res = copyDayRecords(recs, "2026-12-22", "2026-12-23", [], 3000);
assert.strictEqual(res.copied.length, 0);
res = copyDayRecords(recs, "2026-12-22", "2026-12-22", null, 4000);
assert.strictEqual(res.copied.length, 0, "same day refused");
// now 与已有 id 撞车时自动避开
res = copyDayRecords(recs, "2026-12-22", "2026-12-23", [1], 1);
assert(!recs.some(r => r.id === res.copied[0].id));
console.log("copy day ok");

// DOM mock：搜索渲染、再记一遍、复制昨天勾选、累计联动
(function () {
  const store = { nutrition_records_v1: JSON.stringify(recs) };
  const els = {};
  const mkEl = (id) => els[id] || (els[id] = { id, value: "", textContent: "", innerHTML: "" });
  ["histQuery", "histResults", "histMsg", "copyYesterdayList", "copyMsg", "datePick"].forEach(mkEl);
  mkEl("datePick").value = "2026-12-23";
  let boxes = [];
  let syncScheduled = 0, renders = 0;
  const sandbox = new Function("document", "localStorage", "render", "scheduleSync", "confirm",
    "const LS_KEY='nutrition_records_v1';" +
    "const TYPE_NAME={meal:'餐食',water:'水',coffee:'咖啡',alcohol:'酒',weight:'体重',favorite:'收藏'};" +
    "const NUTRIENTS=[['kcal'],['protein_g'],['water_ml']];" +
    constLine +
    extract("fmt") + extract("todayStr") + extract("escapeHtml") +
    extract("uniqueId") + extract("searchHistory") + extract("copyableDayRecords") +
    extract("makeCopiedRecord") + extract("copyDayRecords") + extract("dateOffsetStr") +
    extract("sumDay") +
    "function load(){try{return JSON.parse(localStorage.getItem(LS_KEY)||'[]')}catch(e){return[]}}" +
    "function store(r){localStorage.setItem(LS_KEY,JSON.stringify(r));scheduleSync()}" +
    extract("historyResultHtml") + extract("renderHistorySearch") +
    extract("recordHistoryAgain") + extract("renderCopyYesterday") +
    extract("copyYesterday") +
    ";return {renderHistorySearch,recordHistoryAgain,renderCopyYesterday,copyYesterday,load,sumDay};"
  )({ getElementById: mkEl, querySelectorAll: () => boxes },
    { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = v; } },
    () => { renders++; }, () => { syncScheduled++; }, () => true);

  // 空查询提示 / 搜索命中 / 无结果
  mkEl("histQuery").value = "";
  sandbox.renderHistorySearch();
  assert(mkEl("histResults").innerHTML.includes("输入名称搜索"));
  mkEl("histQuery").value = "早餐";
  sandbox.renderHistorySearch();
  assert(mkEl("histResults").innerHTML.includes("早餐粥"));
  assert(mkEl("histResults").innerHTML.includes("recordHistoryAgain(1)"));
  assert(!mkEl("histResults").innerHTML.includes("早餐收藏"), "favorite excluded");
  mkEl("histQuery").value = "披萨";
  sandbox.renderHistorySearch();
  assert(mkEl("histResults").innerHTML.includes("没搜到"));

  // 再记一遍到所选日期，累计增加
  const before = sandbox.sumDay(sandbox.load(), "2026-12-23").kcal;
  sandbox.recordHistoryAgain(1);
  let saved = sandbox.load();
  const again = saved[saved.length - 1];
  assert.strictEqual(again.date, "2026-12-23"); assert.strictEqual(again.time, "08:02");
  assert.strictEqual(sandbox.sumDay(saved, "2026-12-23").kcal, before + 515);
  assert(mkEl("histMsg").textContent.includes("已再记一遍"));
  assert(syncScheduled >= 1);

  // 复制昨天列表：3 条默认勾选
  sandbox.renderCopyYesterday(saved, "2026-12-23");
  assert(mkEl("copyYesterdayList").innerHTML.includes("2026-12-22 共 3 条"));
  assert.strictEqual((mkEl("copyYesterdayList").innerHTML.match(/copyYestCheck/g) || []).length, 3);
  assert(mkEl("copyYesterdayList").innerHTML.includes("checked"));
  // 无记录日提示
  sandbox.renderCopyYesterday(saved, "2026-12-20");
  assert(mkEl("copyYesterdayList").innerHTML.includes("没有可复制"));

  // 勾选子集复制（只勾 id 2 水）
  boxes = [{ value: "1", checked: false }, { value: "4", checked: false }, { value: "2", checked: true }];
  const countBefore = sandbox.load().length;
  sandbox.copyYesterday();
  saved = sandbox.load();
  assert.strictEqual(saved.length, countBefore + 1);
  assert.strictEqual(saved[saved.length - 1].name, "一杯水");
  assert.strictEqual(saved[saved.length - 1].date, "2026-12-23");
  assert(mkEl("copyMsg").textContent.includes("已复制 1 条"));

  // 全不勾不复制
  boxes = [{ value: "1", checked: false }];
  sandbox.copyYesterday();
  assert.strictEqual(sandbox.load().length, saved.length);
  assert(mkEl("copyMsg").textContent.includes("没有勾选"));
  assert(renders >= 2);
  console.log("dom mock ok");
})();

// 接线与版本
for (const s of ["历史搜索与复制昨天", "histQuery", "renderHistorySearch()",
                 "recordHistoryAgain(", "renderCopyYesterday(records,date)",
                 "copyYesterday()", "copyYestCheck"]) {
  assert(html.includes(s), "missing wiring " + s);
}
assert(html.includes('const APP_VERSION="2.4.0"'), "APP_VERSION 2.4.0");
assert(html.includes("v2.4.0"), "version label 2.4.0");
assert(manifest.includes('android:versionCode="20"'), "versionCode 20");
assert(manifest.includes('android:versionName="2.4.0"'), "versionName 2.4.0");
console.log("wiring ok");
console.log("ALL PASS");
