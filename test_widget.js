// 桌面小组件汇总计算与接线测试：从 index.html 提取纯函数 + 静态检查原生文件
const fs = require("fs");
const assert = require("assert");
const html = fs.readFileSync(__dirname + "/app/src/main/assets/index.html", "utf8");
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
new Function(script.replace(/seedIfNeeded\(\);[\s\S]*$/, ""));
console.log("syntax ok");

function extract(name) {
  const re = new RegExp("function " + name + "\\([\\s\\S]*?\\n\\}");
  const m = script.match(re);
  assert(m, "missing " + name);
  return m[0];
}
eval(extract("calcWidgetSummary"));

const D = "2026-13-23";
const records = [
  { id: 1, type: "meal", date: D, nutrients: { kcal: 515, protein_g: 28, water_ml: 350 } },
  { id: 2, type: "water", date: D, nutrients: { water_ml: 500 } },
  { id: 3, type: "lunch", date: "2026-12-22", nutrients: { kcal: 950, protein_g: 38, water_ml: 300 } },
  { id: 4, type: "favorite", date: "", nutrients: { kcal: 515, protein_g: 28, water_ml: 350 } },
  { id: 5, type: "weight", date: D, nutrients: {} },
  { id: 6, type: "coffee", date: D, nutrients: { kcal: 5.5, protein_g: 0.3 } },
  null,
];
let s = calcWidgetSummary(records, { kcal: 2000, protein_g: 90, water_ml: 2000 }, D);
assert.strictEqual(s.date, D);
assert.strictEqual(s.kcal, 520.5);
assert.strictEqual(s.protein_g, 28.3);
assert.strictEqual(s.water_ml, 850);
assert.strictEqual(s.kcalGoal, 2000);
assert.strictEqual(s.proteinGoal, 90);
assert.strictEqual(s.waterGoal, 2000);
console.log("summary ok");

// 无目标 / 目标非法 -> 0（小组件只显示数值不显示进度百分比）
s = calcWidgetSummary(records, null, D);
assert.strictEqual(s.kcalGoal, 0);
s = calcWidgetSummary(records, { kcal: 0, protein_g: -5, water_ml: "abc" }, D);
assert.strictEqual(s.kcalGoal, 0);
assert.strictEqual(s.proteinGoal, 0);
assert.strictEqual(s.waterGoal, 0);
// 空记录
s = calcWidgetSummary([], {}, D);
assert.strictEqual(s.kcal, 0);
assert.strictEqual(s.water_ml, 0);
console.log("no-goal/empty ok");

// 接线：store 与 render 都推小组件，pushWidget 走 AndroidBridge.updateWidget
assert(script.includes("AndroidBridge.updateWidget"), "bridge call missing");
assert(/function store\(r\)\{[^}]*pushWidget\(\)/.test(script), "store must pushWidget");
assert(script.includes("calcWidgetSummary(load(),readSettings().goals,todayStr())"), "pushWidget payload");
console.log("js wiring ok");

// 原生文件静态检查
const manifest = fs.readFileSync(__dirname + "/app/src/main/AndroidManifest.xml", "utf8");
assert(manifest.includes('android:versionCode="25"'));
assert(manifest.includes('android:versionName="2.8.1"'));
assert(manifest.includes(".NutritionWidgetProvider"));
assert(manifest.includes("android.appwidget.action.APPWIDGET_UPDATE"));
assert(manifest.includes("@xml/widget_nutrition_info"));
const provider = fs.readFileSync(__dirname + "/app/src/main/java/com/luxu/nutrition/NutritionWidgetProvider.java", "utf8");
assert(provider.includes("extends AppWidgetProvider"));
assert(provider.includes("R.layout.widget_nutrition"));
assert(provider.includes("setOnClickPendingIntent")); // 点开 App
assert(provider.includes("MainActivity.class"));
assert(provider.includes("refreshAll"));
const main = fs.readFileSync(__dirname + "/app/src/main/java/com/luxu/nutrition/MainActivity.java", "utf8");
assert(main.includes("public void updateWidget(String json)"));
assert(main.includes("NutritionWidgetProvider.refreshAll"));
const layout = fs.readFileSync(__dirname + "/app/src/main/res/layout/widget_nutrition.xml", "utf8");
for (const id of ["widgetRoot", "widgetKcal", "widgetProtein", "widgetWater",
                  "widgetKcalBar", "widgetProteinBar", "widgetWaterBar"]) {
  assert(layout.includes("@+id/" + id), "layout missing " + id);
  assert(provider.includes("R.id." + id), "provider missing " + id);
}
const info = fs.readFileSync(__dirname + "/app/src/main/res/xml/widget_nutrition_info.xml", "utf8");
assert(info.includes("@layout/widget_nutrition"));
assert(info.includes("updatePeriodMillis"));
console.log("native wiring ok");
console.log("ALL PASS");
