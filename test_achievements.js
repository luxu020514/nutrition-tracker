// v2.8.2 连续记录成就测试：连续/累计纯函数 + 成就解锁 + DOM mock 渲染 + 接线
const fs=require("fs"),assert=require("assert");
const html=fs.readFileSync(__dirname+"/app/src/main/assets/index.html","utf8");
const manifest=fs.readFileSync(__dirname+"/app/src/main/AndroidManifest.xml","utf8");
const script=html.match(/<script>([\s\S]*)<\/script>/)[1];
new Function(script.replace(/seedIfNeeded\(\);[\s\S]*$/,""));console.log("syntax ok");
function extract(name){const m=script.match(new RegExp("(async )?function "+name+"\\([\\s\\S]*?\\n\\}"));assert(m,"missing "+name);return m[0]}
const am=script.match(/const ACHIEVEMENTS=\[[\s\S]*?\];/);assert(am);eval(am[0].replace("const ","global."));
const els={};
function el(id){if(!els[id])els[id]={id,value:"",innerHTML:"",textContent:"",
  classList:{add(){},remove(){},toggle(){}}};return els[id]}
global.document={getElementById:el};
for(const f of ["todayStr","dateOffsetStr","escapeHtml","recordedDateSet","calcAchievements","renderAchievements"])
  eval(extract(f));
let seq=0;
const rec=(date,type)=>({id:++seq,date:date,type:type||"meal",name:"x",nutrients:{kcal:100}});
// 空记录
let r=calcAchievements([],"2026-12-23");
assert.strictEqual(r.currentStreak,0);assert.strictEqual(r.longestStreak,0);
assert.strictEqual(r.totalDays,0);assert.strictEqual(r.todayRecorded,false);
assert.strictEqual(r.unlockedCount,0);assert.strictEqual(r.next.id,"streak3");
assert.strictEqual(r.next.remaining,3);
// 今天已记：连续3天解锁三日之约；同日多条只算1天；体重/收藏/套餐不算
r=calcAchievements([rec("2026-12-21"),rec("2026-12-22","water"),rec("2026-12-23"),
  rec("2026-12-23","coffee"),rec("2026-12-20","weight"),rec("2026-12-20","favorite"),
  rec("2026-12-20","combo"),rec("bad-date"),null,{}],"2026-12-23");
assert.strictEqual(r.currentStreak,3);assert.strictEqual(r.longestStreak,3);
assert.strictEqual(r.totalDays,3);assert.strictEqual(r.recordCount,4);
assert.strictEqual(r.todayRecorded,true);assert.strictEqual(r.weekRecorded,3);
assert.strictEqual(r.badges.find(b=>b.id==="streak3").unlocked,true);
assert.strictEqual(r.unlockedCount,1);
// 今天没记、昨天记了：连续保留到昨天
r=calcAchievements([rec("2026-12-20"),rec("2026-12-21"),rec("2026-12-22")],"2026-12-23");
assert.strictEqual(r.currentStreak,3);assert.strictEqual(r.todayRecorded,false);
// 断了两天：当前0，但最长与已解锁成就保留
r=calcAchievements([rec("2026-12-17"),rec("2026-12-18"),rec("2026-12-19"),
  rec("2026-12-20"),rec("2026-12-21"),rec("2026-12-22"),rec("2026-12-23")],"2026-12-26");
assert.strictEqual(r.currentStreak,0);assert.strictEqual(r.longestStreak,7);
assert.strictEqual(r.badges.find(b=>b.id==="streak7").unlocked,true);
assert.strictEqual(r.badges.find(b=>b.id==="total7").unlocked,true);
assert.strictEqual(r.unlockedCount,3);
// 跨月/跨年连续
r=calcAchievements([rec("2026-12-30"),rec("2026-12-31"),rec("2027-01-01")],"2027-01-01");
assert.strictEqual(r.currentStreak,3);assert.strictEqual(r.longestStreak,3);
// 累计天数成就与下一个成就（差得最少）
const many=[];for(let i=0;i<29;i++)many.push(rec(dateOffsetStr("2026-12-23",-i*2)));
r=calcAchievements(many,"2026-12-23");
assert.strictEqual(r.totalDays,29);assert.strictEqual(r.longestStreak,1);
assert.strictEqual(r.badges.find(b=>b.id==="total7").unlocked,true);
assert.strictEqual(r.badges.find(b=>b.id==="total30").unlocked,false);
assert.strictEqual(r.next.id,"total30");assert.strictEqual(r.next.remaining,1);
console.log("calc ok");
// DOM mock 渲染：空状态 / 今天未记提示 / 徽章解锁与进度
renderAchievements([],"2026-12-23");
assert(el("achievementSummary").innerHTML.includes("还没有记录"));
assert(el("achievementSummary").innerHTML.includes("当前连续"));
assert(el("achievementSummary").innerHTML.includes("进度 0 / 3 天"));
renderAchievements([rec("2026-12-21"),rec("2026-12-22")],"2026-12-23");
assert(el("achievementSummary").innerHTML.includes("今天还没记录"));
assert(el("achievementSummary").innerHTML.includes("2 天"));
renderAchievements([rec("2026-12-21"),rec("2026-12-22"),rec("2026-12-23")],"2026-12-23");
assert(el("achievementSummary").innerHTML.includes("今天已记录"));
assert(el("achievementSummary").innerHTML.includes("✓ 已解锁"));
assert(el("achievementSummary").innerHTML.includes("三日之约"));
assert(el("achievementSummary").innerHTML.includes("已解锁成就 1/10"));
console.log("dom ok");
for(const s of ["连续记录成就","achievementSummary","renderAchievements(records)",
  "今天还没记时，连续天数先保留到昨天","成就由本机记录实时推导","badge-grid"])
  assert(html.includes(s),"missing "+s);
assert(html.includes('const APP_VERSION="2.8.2"'));assert(html.includes("v2.8.2"));
assert(manifest.includes('android:versionCode="26"'));
assert(manifest.includes('android:versionName="2.8.2"'));
console.log("wiring ok");console.log("ALL PASS");
