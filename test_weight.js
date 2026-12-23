// 体重趋势测试：纯函数 + DOM mock + 同步兼容接线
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
eval(extract("weightEntries")); eval(extract("validateWeight"));
eval(extract("calcWeightStats")); eval(extract("weightChartSvg"));

const recs = [
  { id: 1, type: "meal", date: "2026-12-23", nutrients: { kcal: 500 } },
  { id: 2, type: "weight", date: "2026-11-20", weightKg: 90, nutrients: {} },
  { id: 3, type: "weight", date: "2026-11-24", weightKg: 88.5, bodyFatPct: 25, nutrients: {} },
  { id: 4, type: "weight", date: "2026-12-23", weightKg: 86.2, bodyFatPct: 24.1, nutrients: {} },
  { id: 5, type: "weight", date: "bad", weightKg: "x" },
];
assert.strictEqual(weightEntries(recs).length, 3);
let st = calcWeightStats(recs, 82, "2026-12-23");
// 近30天窗口从 11-24 起，排除 11-20
assert.strictEqual(st.window30.length, 2);
assert.strictEqual(st.latest.weightKg, 86.2);
assert.strictEqual(st.change30, -2.3);
assert.strictEqual(st.diffToTarget, 4.2);
st = calcWeightStats(recs, "", "2026-12-23");
assert.strictEqual(st.targetKg, null); assert.strictEqual(st.diffToTarget, null);
st = calcWeightStats([], 82, "2026-12-23");
assert.strictEqual(st.latest, null); assert.strictEqual(st.change30, null);
// 选历史日期只看到当时为止
st = calcWeightStats(recs, 82, "2026-11-24");
assert.strictEqual(st.latest.weightKg, 88.5);
console.log("stats ok");

assert.strictEqual(validateWeight(82.5, ""), "");
assert.strictEqual(validateWeight(82.5, 24), "");
assert(validateWeight("", "").includes("20–500"));
assert(validateWeight(10, "").includes("20–500"));
assert(validateWeight(82, 100).includes("体脂率"));
assert(validateWeight(82, "abc").includes("体脂率"));
console.log("validate ok");

let svg = weightChartSvg(calcWeightStats(recs, 82, "2026-12-23").window30, 82);
assert(svg.includes("<polyline") && svg.includes("target-line") && svg.includes("目标 82"));
assert.strictEqual((svg.match(/<circle/g) || []).length, 2);
svg = weightChartSvg([{ date: "2026-12-23", weightKg: 86 }], 0);
assert(svg.includes("<circle") && !svg.includes("<polyline") && !svg.includes("target-line"));
assert(weightChartSvg([], 82).includes("还没有体重记录"));
console.log("chart ok");

// DOM mock：保存体重（同日更新不重复）、目标保存不冲其他设置、渲染联动
(function () {
  const store = { nutrition_records_v1: "[]",
    nutrition_settings_v1: JSON.stringify({ key: "k", goals: { kcal: 2000 } }) };
  const els = {};
  const mkEl = (id) => els[id] || (els[id] = { id, value: "", textContent: "", innerHTML: "" });
  ["wDate","wKg","wFat","wTarget","weightMsg","weightSummary","weightChart","weightList","datePick"].forEach(mkEl);
  let syncScheduled = 0;
  const sandbox = new Function("document", "localStorage", "render", "scheduleSync",
    "const LS_KEY='nutrition_records_v1',LS_SET='nutrition_settings_v1';" +
    extract("fmt") + extract("todayStr") + extract("nowTime") +
    extract("weightEntries") + extract("validateWeight") + extract("calcWeightStats") +
    extract("weightChartSvg") + extract("readSettings") +
    "function load(){try{return JSON.parse(localStorage.getItem(LS_KEY)||'[]')}catch(e){return[]}}" +
    "function store(r){localStorage.setItem(LS_KEY,JSON.stringify(r));scheduleSync()}" +
    extract("renderWeight") + extract("saveWeight") + extract("saveWeightTarget") +
    ";return {saveWeight,saveWeightTarget,renderWeight,load};"
  )({ getElementById: mkEl, activeElement: null },
    { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = v; } },
    () => {}, () => { syncScheduled++; });
  mkEl("wDate").value = "2026-12-23"; mkEl("wKg").value = "86.2"; mkEl("wFat").value = "24.1";
  sandbox.saveWeight();
  let saved = sandbox.load();
  assert.strictEqual(saved.length, 1);
  assert.strictEqual(saved[0].type, "weight"); assert.strictEqual(saved[0].weightKg, 86.2);
  assert.deepStrictEqual(saved[0].nutrients, {});
  assert(syncScheduled >= 1, "weight save schedules sync");
  // 同日再记 = 更新，不重复
  mkEl("wKg").value = "85.9"; mkEl("wFat").value = "";
  sandbox.saveWeight();
  saved = sandbox.load();
  assert.strictEqual(saved.length, 1); assert.strictEqual(saved[0].weightKg, 85.9);
  assert.strictEqual(saved[0].bodyFatPct, null);
  // 非法体重不保存
  mkEl("wKg").value = "5"; sandbox.saveWeight();
  assert.strictEqual(sandbox.load().length, 1);
  assert(mkEl("weightMsg").textContent.includes("20–500"));
  // 目标体重保存，保留其他设置
  mkEl("wTarget").value = "82"; sandbox.saveWeightTarget();
  const set = JSON.parse(store.nutrition_settings_v1);
  assert.strictEqual(set.weightTargetKg, 82); assert.strictEqual(set.key, "k");
  assert.deepStrictEqual(set.goals, { kcal: 2000 });
  // 渲染：最近体重、距目标、图表、列表删除按钮
  sandbox.renderWeight(sandbox.load(), "2026-12-23");
  assert(mkEl("weightSummary").innerHTML.includes("85.9 千克"));
  assert(mkEl("weightSummary").innerHTML.includes("还差 3.9 千克"));
  assert(mkEl("weightChart").innerHTML.includes("weight-chart"));
  assert(mkEl("weightList").innerHTML.includes("deleteRecord("));
  console.log("dom mock ok");
})();

// 接线：看板卡片、render 联动、当日记录排除体重、同步走 records 载荷、导入保留字段
for (const s of ["体重趋势（近 30 天）", "saveWeight()", "saveWeightTarget()",
                 "renderWeight(records,date)", 'r.type!=="weight"',
                 "weightTargetKg", "Object.assign({},r,"]) {
  assert(html.includes(s), "missing wiring " + s);
}
assert(html.includes('const APP_VERSION="1.9.0"'), "APP_VERSION not 1.9.0");
console.log("wiring ok");
console.log("ALL PASS");
