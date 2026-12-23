// 每日目标进度计算测试：从 index.html 提取纯函数
const fs = require("fs");
const assert = require("assert");
const html = fs.readFileSync(__dirname + "/app/src/main/assets/index.html", "utf8");

// JS 语法校验（整段 script）
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
new Function(script.replace(/seedIfNeeded\(\);[\s\S]*$/, ""));
console.log("syntax ok");

function extract(name) {
  const re = new RegExp("function " + name + "\\([\\s\\S]*?\\n\\}");
  const m = script.match(re);
  assert(m, "missing " + name);
  return m[0];
}
eval(extract("calcGoalProgress"));
eval(extract("goalStatusText"));

// 未设目标：留空 / 0 / 负数 / 非数字 -> null（不显示进度）
for (const g of ["", 0, "0", -100, null, undefined, "abc", NaN]) {
  assert.strictEqual(calcGoalProgress(500, g), null, "goal=" + g);
}
assert.strictEqual(goalStatusText(null, "千卡"), "");
console.log("no-goal ok");

// 未达目标
let p = calcGoalProgress(1200, 2000);
assert.strictEqual(p.status, "under");
assert.strictEqual(p.pct, 60);
assert.strictEqual(p.pctDisplay, 60);
assert.strictEqual(p.barPct, 60);
assert.strictEqual(p.remain, 800);
assert.strictEqual(p.over, 0);
assert.strictEqual(goalStatusText(p, "千卡"), "还差 800 千卡");
// 0 摄入
p = calcGoalProgress(0, 2000);
assert.strictEqual(p.pct, 0);
assert.strictEqual(p.status, "under");
// 接近但未达：百分比不虚报 100
p = calcGoalProgress(1999, 2000);
assert.strictEqual(p.pctDisplay, 99);
assert.strictEqual(p.status, "under");
console.log("under ok");

// 刚好达标
p = calcGoalProgress(2000, 2000);
assert.strictEqual(p.status, "met");
assert.strictEqual(p.pct, 100);
assert.strictEqual(p.pctDisplay, 100);
assert.strictEqual(p.over, 0);
assert.strictEqual(p.remain, 0);
assert.strictEqual(goalStatusText(p, "千卡"), "✓ 已达目标");
// 蛋白质小数刚好达标
p = calcGoalProgress(90.5, 90.5);
assert.strictEqual(p.status, "met");
console.log("met ok");

// 超目标：真实百分比可超 100，显示与进度条封顶 100，文案报超出量
p = calcGoalProgress(2400, 2000);
assert.strictEqual(p.status, "over");
assert.strictEqual(p.pct, 120);
assert.strictEqual(p.pctDisplay, 100);
assert.strictEqual(p.barPct, 100);
assert.strictEqual(p.over, 400);
assert.strictEqual(goalStatusText(p, "千卡"), "已超目标 400 千卡");
// 大幅超目标封顶
p = calcGoalProgress(6000, 2000);
assert.strictEqual(p.pct, 300);
assert.strictEqual(p.pctDisplay, 100);
assert.strictEqual(p.barPct, 100);
// 水超目标文案单位
p = calcGoalProgress(2350, 2000);
assert.strictEqual(goalStatusText(p, "毫升"), "已超目标 350 毫升");
// 小数超出量
p = calcGoalProgress(95.25, 90);
assert.strictEqual(goalStatusText(p, "克"), "已超目标 5.25 克");
console.log("over ok");

// 异常摄入值按 0 处理，不崩
for (const c of ["abc", null, undefined, NaN, -50]) {
  p = calcGoalProgress(c, 2000);
  assert.strictEqual(p.current, 0, "current=" + c);
  assert.strictEqual(p.pct, 0);
}
// 字符串数字目标（设置页输入值）可算
p = calcGoalProgress(1000, "2000");
assert.strictEqual(p.pct, 50);
console.log("edge ok");

// DOM mock：渲染与保存（未设不显示 / 超目标标红 / 保存目标不冲掉其他设置）
(function () {
  const store = { nutrition_settings_v1: JSON.stringify({ base: "https://x/v1", key: "k", model: "m" }) };
  const els = {};
  const mkEl = (id) => els[id] || (els[id] = { id, value: "", textContent: "", innerHTML: "" });
  ["goalKcal", "goalProtein", "goalWater", "goalMsg", "goalProgress"].forEach(mkEl);
  const sandbox = new Function(
    "document", "localStorage", "render",
    "const LS_SET='nutrition_settings_v1';" +
    "const GOAL_DEFS=[[\"kcal\",\"热量\",\"千卡\",\"goalKcal\"],[\"protein_g\",\"蛋白质\",\"克\",\"goalProtein\"],[\"water_ml\",\"水\",\"毫升\",\"goalWater\"]];" +
    extract("fmt") + extract("calcGoalProgress") + extract("goalStatusText") +
    extract("readSettings") + extract("saveGoals") + extract("renderGoals") +
    ";return {saveGoals, renderGoals};"
  )({ getElementById: mkEl },
    { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = v; } },
    () => {});
  // 未设目标：看板不显示
  sandbox.renderGoals({ kcal: 3000, protein_g: 200, water_ml: 3000 });
  assert.strictEqual(mkEl("goalProgress").innerHTML, "");
  // 保存目标：热量 2000、水 2000，蛋白质留空不设
  mkEl("goalKcal").value = "2000"; mkEl("goalProtein").value = ""; mkEl("goalWater").value = "2000";
  sandbox.saveGoals();
  const saved = JSON.parse(store.nutrition_settings_v1);
  assert.deepStrictEqual(saved.goals, { kcal: 2000, protein_g: 0, water_ml: 2000 });
  assert.strictEqual(saved.key, "k", "photo settings preserved");
  assert(mkEl("goalMsg").textContent.includes("已保存"));
  // 渲染：热量超目标标红文案、水未达、蛋白质不出现
  sandbox.renderGoals({ kcal: 2400, protein_g: 200, water_ml: 1500 });
  const out = mkEl("goalProgress").innerHTML;
  assert(out.includes("每日目标进度") && out.includes("goal over"), out);
  assert(out.includes("2400 / 2000 千卡 · 100%") && out.includes("已超目标 400 千卡"), out);
  assert(out.includes("1500 / 2000 毫升 · 75%") && out.includes("还差 500 毫升"), out);
  assert(!out.includes("蛋白质目标"), out);
  // 填 0 取消目标后不显示
  mkEl("goalKcal").value = "0"; mkEl("goalWater").value = "0";
  sandbox.saveGoals();
  sandbox.renderGoals({ kcal: 2400, protein_g: 200, water_ml: 1500 });
  assert.strictEqual(mkEl("goalProgress").innerHTML, "");
  console.log("dom mock ok");
})();

// 关键接线存在：设置页三项输入、保存、看板容器、目标只存本机设置不进同步
for (const s of ["goalKcal", "goalProtein", "goalWater", "saveGoals()",
                 "goalProgress", "renderGoals(s)", "s.goals=goals",
                 "每日目标进度", "已超目标"]) {
  assert(html.includes(s), "missing wiring " + s);
}
// 同步载荷不应包含 goals（records/deleted 之外不带目标）
assert(!/records:load\(\),deleted:loadTomb\(\),goals/.test(html), "goals leaked into sync payload");
assert(html.includes('const APP_VERSION="2.0.0"'), "APP_VERSION not 2.0.0");
console.log("wiring ok");
console.log("ALL PASS");
