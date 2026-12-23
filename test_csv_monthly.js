// v2.5.0 导出 CSV / 月报测试：月报汇总 + CSV 生成/转义 + 分享接线
const fs=require("fs"),assert=require("assert");
const html=fs.readFileSync(__dirname+"/app/src/main/assets/index.html","utf8");
const manifest=fs.readFileSync(__dirname+"/app/src/main/AndroidManifest.xml","utf8");
const main=fs.readFileSync(__dirname+"/app/src/main/java/com/luxu/nutrition/MainActivity.java","utf8");
const provider=fs.readFileSync(__dirname+"/app/src/main/java/com/luxu/nutrition/ApkProvider.java","utf8");
const script=html.match(/<script>([\s\S]*)<\/script>/)[1];
new Function(script.replace(/seedIfNeeded\(\);[\s\S]*$/,"")); console.log("syntax ok");
function extract(name){const m=script.match(new RegExp("function "+name+"\\([\\s\\S]*?\\n\\}"));assert(m,"missing "+name);return m[0]}
eval(script.slice(script.indexOf("const NUTRIENTS="),script.indexOf("const MAIN=")).replace("const NUTRIENTS=","global.NUTRIENTS="));
eval(script.match(/const TYPE_NAME=\{[^}]*\};/)[0].replace("const TYPE_NAME=","global.TYPE_NAME="));
assert.strictEqual(NUTRIENTS.length,40);
for(const f of ["fmt","todayStr","weightEntries","monthOfDate","daysInMonth","calcMonthlyReport",
  "monthlyReportText","csvEscape","buildCsv","renderMonthlySummary","shareCsvFile",
  "exportMonthlyCsv","exportAllCsv","escapeHtml"]) eval(extract(f));

const recs=[
 {id:1,type:"meal",name:"早餐,鸡蛋\"双份\"",date:"2026-12-01",time:"08:00",nutrients:{kcal:500,protein_g:25,water_ml:300,sodium_mg:600}},
 {id:2,type:"water",name:"一杯水",date:"2026-12-01",time:"09:00",nutrients:{water_ml:500}},
 {id:3,type:"coffee",name:"=美式",date:"2026-12-23",time:"10:00",nutrients:{kcal:5,caffeine_mg:150,water_ml:350}},
 {id:4,type:"alcohol",name:"啤酒",date:"2026-12-23",time:"20:00",nutrients:{kcal:150,alcohol_drinks:1,water_ml:330}},
 {id:5,type:"meal",name:"上月餐",date:"2026-11-30",time:"12:00",nutrients:{kcal:9999,protein_g:999,water_ml:9999}},
 {id:6,type:"favorite",name:"收藏",date:"2026-12-23",time:"",nutrients:{kcal:9999}},
 {id:7,type:"combo",name:"套餐",date:"",time:"",nutrients:{},items:[{type:"meal",name:"x",nutrients:{kcal:1}}]},
 {id:8,type:"weight",name:"体重",date:"2026-12-01",time:"07:00",weightKg:88.1,bodyFatPct:24.9,nutrients:{}},
 {id:9,type:"weight",name:"体重",date:"2026-12-23",time:"07:00",weightKg:86.5,bodyFatPct:null,nutrients:{}},
];
// 月报
let r=calcMonthlyReport(recs,"2026-12-23");
assert.strictEqual(r.month,"2026-12");assert.strictEqual(r.daysInMonth,31);
assert.strictEqual(r.recordedDays,2);assert.strictEqual(r.recordCount,4);
assert.strictEqual(r.totalKcal,655);assert.strictEqual(r.totalProtein,25);assert.strictEqual(r.totalWater,1480);
assert.strictEqual(r.avgKcal,327.5);assert.strictEqual(r.avgProtein,12.5);assert.strictEqual(r.avgWater,740);
assert.deepStrictEqual(r.typeCounts,{meal:1,water:1,coffee:1,alcohol:1});
assert.strictEqual(r.latestWeight,86.5);assert.strictEqual(r.weightChange,-1.6);
assert(monthlyReportText(r).includes("记录 2/31 天"));assert(monthlyReportText(r).includes("按记录天数"));
assert.strictEqual(calcMonthlyReport(recs,"2026-12").month,"2026-12");
assert.strictEqual(daysInMonth("2028-02"),29);assert.strictEqual(daysInMonth("2026-02"),28);
r=calcMonthlyReport([],"2026-12-23");
assert.strictEqual(r.recordedDays,0);assert.strictEqual(r.avgKcal,0);assert.strictEqual(r.latestWeight,null);
assert(monthlyReportText(r).includes("本月暂无体重记录"));
console.log("monthly ok");
// CSV 本月
let out=buildCsv(recs,"2026-12");
assert.strictEqual(out.count,6); // 4 摄入 + 2 体重，收藏/套餐/上月排除
assert(out.csv.startsWith("\ufeff日期,时间,类型,名称,体重(千克),体脂率(%)"));
assert(out.csv.includes("热量(千卡)"));assert(out.csv.includes("酒精饮料(杯)"));
assert.strictEqual(out.csv.trim().split("\r\n").length,7);
assert(out.csv.includes('"早餐,鸡蛋""双份"')); // 逗号+引号转义
assert(out.csv.includes("'=美式")); // 公式注入防护
assert(out.csv.includes("2026-12-01,07:00,体重,体重,88.1,24.9")); // 体重行
assert(!out.csv.includes("上月餐"));assert(!out.csv.includes("收藏"));assert(!out.csv.includes("套餐"));
assert(out.csv.indexOf("2026-12-01")<out.csv.indexOf("2026-12-23")); // 日期排序
// 全部 + 空
out=buildCsv(recs,null);assert.strictEqual(out.count,7);assert(out.csv.includes("上月餐"));
out=buildCsv([],"2026-12");assert.strictEqual(out.count,0);
assert.strictEqual(csvEscape('a"b'),'"a""b"');assert.strictEqual(csvEscape(null),"");assert.strictEqual(csvEscape(0),"0");
console.log("csv ok");
// DOM mock：月报渲染 + 原生分享 + 空月提示
const els={};
function mkEl(id){return els[id]||(els[id]={id,value:"2026-12-23",innerHTML:"",textContent:""})}
global.document={getElementById:mkEl,createElement:()=>({click(){this.clicked=true}})};
let shared=null;
global.window={AndroidBridge:{shareTextFile(csv,name,mime){shared={csv,name,mime}}}};
global.load=()=>recs;
renderMonthlySummary(recs,"2026-12-23");
assert(mkEl("monthlySummary").innerHTML.includes("2026-12"));assert(mkEl("monthlySummary").innerHTML.includes("记录 2/31 天"));
exportMonthlyCsv();
assert(shared&&shared.name==="nutrition-2026-12.csv"&&shared.mime==="text/csv");
assert(shared.csv.includes("早餐"));assert(mkEl("csvMsg").textContent.includes("共 6 条"));
shared=null;exportAllCsv();
assert(shared&&shared.name.startsWith("nutrition-all-"));assert(mkEl("csvMsg").textContent.includes("共 7 条"));
global.load=()=>[];shared=null;exportMonthlyCsv();
assert.strictEqual(shared,null);assert(mkEl("csvMsg").textContent.includes("还没有可导出的记录"));
console.log("dom ok");
// 接线 + 版本 + 原生分享
for(const s of ["月报与 CSV 导出","monthlySummary","exportMonthlyCsv()","exportAllCsv()",
  "renderMonthlySummary(records,date)","AndroidBridge.shareTextFile","导出 CSV / 月报"])assert(html.includes(s),"missing "+s);
assert(html.includes('const APP_VERSION="2.5.0"'));assert(html.includes("v2.5.0"));
assert(manifest.includes('android:versionCode="21"'));assert(manifest.includes('android:versionName="2.5.0"'));
assert(main.includes("public void shareTextFile"));assert(main.includes('"text/csv"'));assert(main.includes("Intent.ACTION_SEND"));
assert(provider.includes('endsWith(".csv")'));assert(provider.includes('"text/csv"'));
console.log("wiring ok");console.log("ALL PASS");
