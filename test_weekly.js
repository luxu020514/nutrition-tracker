// v2.1.0 周报图测试：7天汇总 + Canvas绘制mock + 分享接线
const fs=require("fs"),assert=require("assert");
const html=fs.readFileSync(__dirname+"/app/src/main/assets/index.html","utf8");
const manifest=fs.readFileSync(__dirname+"/app/src/main/AndroidManifest.xml","utf8");
const main=fs.readFileSync(__dirname+"/app/src/main/java/com/luxu/nutrition/MainActivity.java","utf8");
const provider=fs.readFileSync(__dirname+"/app/src/main/java/com/luxu/nutrition/ApkProvider.java","utf8");
const script=html.match(/<script>([\s\S]*)<\/script>/)[1];
new Function(script.replace(/seedIfNeeded\(\);[\s\S]*$/,"")); console.log("syntax ok");
function extract(name){const m=script.match(new RegExp("function "+name+"\\([\\s\\S]*?\\n\\}"));assert(m,"missing "+name);return m[0]}
eval(extract("fmt"));eval(extract("todayStr"));eval(extract("weightEntries"));
eval(extract("dateOffsetStr"));eval(extract("calcWeeklyReport"));eval(extract("weeklyReportText"));eval(extract("drawWeeklyReport"));
const recs=[
 {id:1,type:"meal",date:"2026-12-17",nutrients:{kcal:1000,protein_g:50,water_ml:500}},
 {id:2,type:"water",date:"2026-12-23",nutrients:{kcal:0,protein_g:0,water_ml:550}},
 {id:3,type:"meal",date:"2026-12-23",nutrients:{kcal:1500,protein_g:80,water_ml:300}},
 {id:4,type:"favorite",date:"2026-12-23",nutrients:{kcal:9999,protein_g:999,water_ml:9999}},
 {id:5,type:"meal",date:"2026-12-16",nutrients:{kcal:9999,protein_g:999,water_ml:9999}},
 {id:6,type:"weight",date:"2026-12-18",weightKg:88,nutrients:{}},
 {id:7,type:"weight",date:"2026-12-23",weightKg:86.5,nutrients:{}},
 {id:8,type:"weight",date:"2026-12-10",weightKg:90,nutrients:{}},
];
let r=calcWeeklyReport(recs,"2026-12-23");
assert.strictEqual(r.startDate,"2026-12-17");assert.strictEqual(r.endDate,"2026-12-23");
assert.strictEqual(r.days.length,7);assert.strictEqual(r.recordedDays,2);assert.strictEqual(r.recordCount,3);
assert.strictEqual(r.totalKcal,2500);assert.strictEqual(r.totalProtein,130);assert.strictEqual(r.totalWater,1350);
assert.strictEqual(r.avgKcal,357.14);assert.strictEqual(r.latestWeight,86.5);assert.strictEqual(r.weightChange,-1.5);
assert(weeklyReportText(r).includes("记录 2/7 天"));assert(weeklyReportText(r).includes("-1.5 千克"));
r=calcWeeklyReport([],"2026-12-23");
assert.strictEqual(r.totalKcal,0);assert.strictEqual(r.latestWeight,null);assert.strictEqual(r.weightChange,null);
assert(weeklyReportText(r).includes("体重暂无记录"));
console.log("calc ok");
// Canvas mock
const texts=[];let rects=0;
const grad={addColorStop(){}};
const ctx={createLinearGradient:()=>grad,createRadialGradient:()=>grad,fillRect(){rects++},
 beginPath(){},roundRect(){},fill(){},stroke(){},fillText(t){texts.push(String(t))},
 set fillStyle(v){},set strokeStyle(v){},set lineWidth(v){},set font(v){},set textAlign(v){}};
const canvas={width:0,height:0,getContext:()=>ctx};
drawWeeklyReport(canvas,calcWeeklyReport(recs,"2026-12-23"));
assert.strictEqual(canvas.width,1080);assert.strictEqual(canvas.height,1350);
for(const s of ["营养记录 · 周报","日均热量","每日热量","体重","86.5"])assert(texts.some(t=>t.includes(s)),"canvas text "+s);
assert(rects>=3);console.log("canvas ok");
// wiring + version + native share
for(const s of ["周报图（近 7 天）","generateWeeklyReport()","shareWeeklyReport()","renderWeeklySummary(records,date)","AndroidBridge.shareImage","weeklyImg"])assert(html.includes(s),"missing "+s);
assert(html.includes('const APP_VERSION="2.1.0"'));assert(manifest.includes('android:versionCode="16"'));assert(manifest.includes('android:versionName="2.1.0"'));
assert(main.includes("public void shareImage"));assert(main.includes("Intent.ACTION_SEND"));assert(main.includes('"image/png"'));
assert(provider.includes('"share"'));assert(provider.includes('"image/png"'));assert(provider.includes('endsWith(".png")'));
console.log("wiring ok");console.log("ALL PASS");
