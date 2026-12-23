// v2.8.2 首页瘦身测试：看板只留概览+快速记录，功能分开到「功能」页签目录
const fs=require("fs"),assert=require("assert");
const html=fs.readFileSync(__dirname+"/app/src/main/assets/index.html","utf8");
const manifest=fs.readFileSync(__dirname+"/app/src/main/AndroidManifest.xml","utf8");
const script=html.match(/<script>([\s\S]*)<\/script>/)[1];
new Function(script.replace(/seedIfNeeded\(\);[\s\S]*$/,""));console.log("syntax ok");

function section(id){
  const m=html.match(new RegExp('<section id="'+id+'"[^>]*>([\\s\\S]*?)\\n</section>'));
  assert(m,"missing section "+id);return m[1];
}
const board=section("tab-board"),features=section("tab-features");
// 看板只留日期、今日概览、快速记录
for(const s of ["datePick","sumKcal","sumGrid","goalProgress","快速记录",
  "openForm('meal')","photoRecognize()","barcodeScan()","labelRecognize()"])
  assert(board.includes(s),"board missing "+s);
assert.strictEqual((board.match(/class="card"/g)||[]).length,2,"board should have exactly 2 cards");
// 其余功能全部移出看板
for(const s of ["favList","comboList","histQuery","copyYesterdayList","recList","id=\"trend\"",
  "weeklySummary","monthlySummary","achievementSummary","weightSummary","allNutrients",
  "常用收藏","套餐模板","历史搜索与复制昨天","当日记录","月报与 CSV 导出","连续记录成就","体重趋势"])
  assert(!board.includes(s),"board should not contain "+s);
// 快速记录瘦身：三按钮一行，条码手输/食用量折叠
assert(board.includes('class="quick3"'));
const more=board.match(/<details class="quick-more">([\s\S]*?)<\/details>/);
assert(more,"quick-more details missing");
for(const s of ["barcodeCode","barcodeQty","labelQty","barcodeLookup()","barcodeLookup(true)"])
  assert(more[1].includes(s),"details missing "+s);
assert(!more[0].includes("<details open"),"details should start collapsed");
console.log("board ok");

// 功能页签：目录 + 7 个分项页，卡片各归其位
assert(features.includes('id="featuresMenu"'));
assert(features.includes('id="featuresDateLabel"'));
const pages={records:["recList","当日记录"],
  favcombo:["favList","comboList","常用收藏","套餐模板"],
  history:["histQuery","copyYesterdayList","历史搜索与复制昨天"],
  trend:["id=\"trend\"","weeklySummary","周报图"],
  monthly:["monthlySummary","exportMonthlyCsv()","月报与 CSV 导出"],
  achievements:["achievementSummary","连续记录成就"],
  weight:["weightSummary","allNutrients","体重趋势","全营养当日累计"]};
for(const [page,marks] of Object.entries(pages)){
  assert(features.includes("openFeaturesPage('"+page+"')"),"menu missing "+page);
  const m=features.match(new RegExp('id="featuresPage-'+page+'"[^>]*>([\\s\\S]*?)(?=\\n  </div>\\n  <div id="featuresPage-|\\n  </div>\\n</section>|$)'));
  assert(m,"missing featuresPage "+page);
  for(const s of marks)assert(m[1].includes(s),page+" missing "+s);
  assert(m[1].includes("closeFeaturesPage()"),page+" missing back");
}
console.log("features ok");

// 底部导航四页签顺序：看板 记录 功能 设置
const nav=html.match(/<nav[^>]*>([\s\S]*?)<\/nav>/)[1];
const order=["nav-board","nav-form","nav-features","nav-settings"].map(id=>nav.indexOf(id));
assert(order.every(i=>i>=0)&&order[0]<order[1]&&order[1]<order[2]&&order[2]<order[3],"nav order");
assert(nav.includes("showTab('features')")&&nav.includes(">功能</button>"));

// id 全局唯一（搬家没复制出重复 id）
const ids=[...html.matchAll(/ id="([^"]+)"/g)].map(m=>m[1]);
const dup=ids.filter((v,i)=>ids.indexOf(v)!==i);
assert.deepStrictEqual([...new Set(dup)],[],"duplicate ids "+dup);
console.log("nav/id ok");

// DOM mock：showTab / openFeaturesPage / closeFeaturesPage 行为
function extract(name){const m=script.match(new RegExp("(async )?function "+name+"\\([\\s\\S]*?\\n\\}"));assert(m,"missing "+name);return m[0]}
const els={};
function el(id){
  if(!els[id]){const set=new Set(id.startsWith("tab-")&&id!=="tab-board"?["hidden"]:[]);
    els[id]={id,value:"",innerHTML:"",textContent:"",
      setAttribute(){},removeAttribute(){},classList:{add:c=>set.add(c),remove:c=>set.delete(c),
        toggle:(c,f)=>{f?set.add(c):set.delete(c)},contains:c=>set.has(c)}}}
  return els[id];
}
global.document={getElementById:el};
global.window={scrollTo(){}};
let renders=0;global.render=()=>{renders++};
global.closeSettingsPage=()=>{};
eval(script.match(/const FEATURE_PAGES=\[[^\]]*\];/)[0].replace("const ","global."));
for(const f of ["showTab","openFeaturesPage","closeFeaturesPage"])eval(extract(f));
showTab("features");
assert(!el("tab-features").classList.contains("hidden"));
assert(el("tab-board").classList.contains("hidden"));
assert(el("nav-features").classList.contains("on"));
assert(!el("featuresMenu").classList.contains("hidden"),"menu shown first");
openFeaturesPage("history");
assert(el("featuresMenu").classList.contains("hidden"));
assert(!el("featuresPage-history").classList.contains("hidden"));
assert(el("featuresPage-records").classList.contains("hidden"));
openFeaturesPage("bogus"); // 无效页不动作
assert(!el("featuresPage-history").classList.contains("hidden"));
closeFeaturesPage();
assert(!el("featuresMenu").classList.contains("hidden"));
assert(el("featuresPage-history").classList.contains("hidden"));
showTab("board");
assert(!el("tab-board").classList.contains("hidden"));
assert(el("tab-features").classList.contains("hidden"));
assert(el("nav-board").classList.contains("on"));
assert(renders>=3,"render called on tab switches");
console.log("dom ok");

assert(html.includes('const APP_VERSION="2.8.2"'));assert(html.includes("v2.8.2"));
assert(manifest.includes('android:versionCode="26"'));
assert(manifest.includes('android:versionName="2.8.2"'));
console.log("wiring ok");console.log("ALL PASS");
