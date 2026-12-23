// v2.7.0 营养成分表拍照识别测试：换算纯函数 + DOM mock 全流程 + 接线
const fs=require("fs"),assert=require("assert");
const html=fs.readFileSync(__dirname+"/app/src/main/assets/index.html","utf8");
const manifest=fs.readFileSync(__dirname+"/app/src/main/AndroidManifest.xml","utf8");
const script=html.match(/<script>([\s\S]*)<\/script>/)[1];
new Function(script.replace(/seedIfNeeded\(\);[\s\S]*$/,""));console.log("syntax ok");
function extract(name){const m=script.match(new RegExp("(async )?function "+name+"\\([\\s\\S]*?\\n\\}"));assert(m,"missing "+name);return m[0]}
const nm=script.match(/const NUTRIENTS=\[[\s\S]*?\];/);assert(nm);eval(nm[0].replace("const ","global."));
const els={};
function el(id){if(!els[id])els[id]={id,value:"",textContent:"",clicked:false,click(){this.clicked=true},
  classList:{add(){},remove(){},toggle(){}}};return els[id]}
global.document={getElementById:el};
global.LS_SET="nutrition_settings_v1";
const storeData={};
global.localStorage={getItem:k=>k in storeData?storeData[k]:null,
  setItem:(k,v)=>{storeData[k]=String(v)},removeItem:k=>{delete storeData[k]}};
for(const f of ["readSettings","normalizeAiBaseUrl","aiHttpErrorMessage","nutritionLabelPrompt",
  "scaleNutritionLabel","labelRecognize","onLabelPhoto"])eval(extract(f));
let opened=null,tabShown=null,settingsPage=null;
global.openForm=(type,prefill)=>{opened={type,prefill}};
global.showTab=t=>{tabShown=t};
global.openSettingsPage=p=>{settingsPage=p};
global.FileReader=class{readAsDataURL(){this.onload&&this.onload()}};
// prompt 要点
const prompt=nutritionLabelPrompt();
for(const s of ["营养成分表","只抄印刷数值","per100g","per_serving","basis_quantity","4.184","NRV","sodium_mg","kcal","protein_g"])
  assert(prompt.includes(s),"prompt missing "+s);
console.log("prompt ok");
// 每100克 + 实际食用量50克 -> 半量；未知键/负数/非数字过滤；数字字符串可解析
let r=scaleNutritionLabel({type:"meal",name:"饼干",basis:"per100g",basis_quantity:100,
  nutrients:{kcal:500,protein_g:"10",fat_g:20,sodium_mg:400,unknown_x:9,sugar_g:-1,fiber_g:"abc"}},50);
assert.strictEqual(r.scale,0.5);assert.strictEqual(r.nutrients.kcal,250);
assert.strictEqual(r.nutrients.protein_g,5);assert.strictEqual(r.nutrients.sodium_mg,200);
assert(!("unknown_x" in r.nutrients)&&!("sugar_g" in r.nutrients)&&!("fiber_g" in r.nutrients));
assert(r.note.includes("每100克")&&r.note.includes("50"));
// 每100毫升不填量 -> 原值
r=scaleNutritionLabel({basis:"per100ml",basis_quantity:100,nutrients:{kcal:60,carbs_g:10}},"");
assert.strictEqual(r.scale,1);assert.strictEqual(r.nutrients.kcal,60);assert(r.note.includes("每100毫升"));
// 每份30克，吃60克 -> 2倍
r=scaleNutritionLabel({basis:"per_serving",basis_quantity:30,serving_quantity:30,nutrients:{kcal:150}},60);
assert.strictEqual(r.scale,2);assert.strictEqual(r.nutrients.kcal,300);assert(r.note.includes("每份 30"));
// 每份没印克数、不填量 -> 按每份原值
r=scaleNutritionLabel({basis:"per_serving",basis_quantity:null,serving_quantity:null,nutrients:{kcal:150}},null);
assert.strictEqual(r.scale,1);assert.strictEqual(r.nutrients.kcal,150);
// basis_quantity 缺失时用 serving_quantity 兜底
r=scaleNutritionLabel({basis:"per_serving",serving_quantity:25,nutrients:{kcal:100}},50);
assert.strictEqual(r.nutrients.kcal,200);
// energy_kj 兜底换算 kcal
r=scaleNutritionLabel({basis:"per100g",basis_quantity:100,nutrients:{energy_kj:2092,protein_g:8}},100);
assert.strictEqual(r.nutrients.kcal,500);
// 无数值/空对象 -> null；type/name 兜底
assert.strictEqual(scaleNutritionLabel({nutrients:{}},100),null);
assert.strictEqual(scaleNutritionLabel(null,100),null);
r=scaleNutritionLabel({type:"bogus",name:"  ",nutrients:{kcal:10}},0);
assert.strictEqual(r.type,"meal");assert.strictEqual(r.name,"包装食品");
console.log("scale ok");
// DOM mock：没 Key 跳设置；有 Key 走原生请求预填；失败提示
(async()=>{
  delete storeData[LS_SET];opened=null;tabShown=null;settingsPage=null;
  labelRecognize();
  assert(el("labelMsg").textContent.includes("还没填 API Key"));
  assert.strictEqual(tabShown,"settings");assert.strictEqual(settingsPage,"ai");
  storeData[LS_SET]=JSON.stringify({base:"https://api.example.com/v1/",key:"k",model:"vision-x"});
  labelRecognize();assert(el("labelInput").clicked);
  let req=null;
  global.nativeHttpFetch=async(url,opts)=>{req={url,opts};return {ok:true,status:200,
    json:async()=>({choices:[{message:{content:JSON.stringify({type:"meal",name:"苏打饼干",
      basis:"per100g",basis_quantity:100,serving_quantity:25,
      nutrients:{kcal:480,protein_g:8,sodium_mg:600}})}}]})}};
  el("labelQty").value="25";opened=null;
  const input={files:[{name:"label.jpg"}],value:"x"};
  await onLabelPhoto(input);
  assert.strictEqual(req.url,"https://api.example.com/v1/chat/completions");
  const body=JSON.parse(req.opts.body);
  assert.strictEqual(body.model,"vision-x");
  assert(body.messages[0].content[0].text.includes("营养成分表"));
  assert.strictEqual(req.opts.headers.Authorization,"Bearer k");
  assert(opened&&opened.type==="meal"&&opened.prefill.name==="苏打饼干");
  assert.strictEqual(opened.prefill.nutrients.kcal,120);
  assert.strictEqual(opened.prefill.nutrients.sodium_mg,150);
  assert(el("formMsg").textContent.includes("对照包装核对"));
  assert.strictEqual(input.value,"");
  // 接口报错 -> 提示且不打开表单
  global.nativeHttpFetch=async()=>({ok:false,status:401,json:async()=>({error:{message:"bad key"}})});
  opened=null;await onLabelPhoto({files:[{}],value:"x"});
  assert.strictEqual(opened,null);
  assert(el("labelMsg").textContent.includes("成分表识别失败"));
  // 读不到数值 -> 提示拍正拍全
  global.nativeHttpFetch=async()=>({ok:true,status:200,
    json:async()=>({choices:[{message:{content:'{"nutrients":{}}'}}]})});
  opened=null;await onLabelPhoto({files:[{}],value:"x"});
  assert.strictEqual(opened,null);
  assert(el("labelMsg").textContent.includes("没读到成分表数值"));
  console.log("dom ok");
  for(const s of ["拍成分表","labelRecognize()","onLabelPhoto(this)","labelQty","labelMsg",
    "成分表实际食用量","只发送到你配置的 AI 接口","拍成分表用你自己的 AI 接口"])
    assert(html.includes(s),"missing "+s);
  assert(html.includes('const APP_VERSION="2.8.2"'));assert(html.includes("v2.8.2"));
  assert(manifest.includes('android:versionCode="26"'));
  assert(manifest.includes('android:versionName="2.8.2"'));
  console.log("wiring ok");console.log("ALL PASS");
})().catch(e=>{console.error(e);process.exit(1)});
