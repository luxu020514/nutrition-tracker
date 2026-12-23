// v2.6.0 条码本地缓存测试：存/取/淘汰/清空/损坏容错 + DOM mock 命中不联网 + 接线
const fs=require("fs"),assert=require("assert");
const html=fs.readFileSync(__dirname+"/app/src/main/assets/index.html","utf8");
const manifest=fs.readFileSync(__dirname+"/app/src/main/AndroidManifest.xml","utf8");
const script=html.match(/<script>([\s\S]*)<\/script>/)[1];
new Function(script.replace(/seedIfNeeded\(\);[\s\S]*$/,""));console.log("syntax ok");
function extract(name){const m=script.match(new RegExp("(async )?function "+name+"\\([\\s\\S]*?\\n\\}"));assert(m,"missing "+name);return m[0]}
// localStorage / document mock
const storeData={};
global.localStorage={getItem:k=>k in storeData?storeData[k]:null,setItem:(k,v)=>{storeData[k]=String(v)},removeItem:k=>{delete storeData[k]}};
const els={};
function el(id){if(!els[id])els[id]={id,value:"",textContent:"",classList:{add(){},remove(){},toggle(){}}};return els[id]}
global.document={getElementById:el};
global.lastBarcodeProduct=null;
for(const c of ["BARCODE_L","BARCODE_G","BARCODE_R","BARCODE_PARITY"]){
  const m=script.match(new RegExp("const "+c+"=\\[[^\\]]*\\];"));eval(m[0].replace("const ","global."));
}
for(const c of ["LS_BARCODE_CACHE","BARCODE_CACHE_MAX"]){
  const m=script.match(new RegExp("const "+c+"=[^;]+;"));assert(m,c);eval(m[0].replace("const ","global."));
}
for(const f of ["normalizeBarcode","barcodeChecksumValid","offNumber","mapOffProduct",
  "loadBarcodeCache","persistBarcodeCache","barcodeCacheCount","saveBarcodeCacheEntry",
  "getCachedBarcodeProduct","clearBarcodeCache","renderBarcodeCacheInfo"])eval(extract(f));
eval(extract("fetchBarcodeProduct"));
eval(extract("barcodeLookup"));
let opened=null;
global.openForm=(type,prefill)=>{opened={type,prefill}};

const product={product_name:"测试饼干",brands:"牌子",serving_quantity:50,categories_tags:["en:snacks"],
  nutriments:{"energy-kcal_100g":500,"proteins_100g":10}};
// 存取往返 + 深拷贝隔离
assert.strictEqual(barcodeCacheCount(),0);
assert(saveBarcodeCacheEntry("3017620422003",product,1000));
assert.strictEqual(barcodeCacheCount(),1);
let hit=getCachedBarcodeProduct("3017620422003",2000);
assert(hit&&hit.product.product_name==="测试饼干"&&hit.cachedAt===1000);
hit.product.product_name="改掉";
assert.strictEqual(getCachedBarcodeProduct("3017620422003",3000).product.product_name,"测试饼干");
// 无效条码/空产品不存；未命中返回 null
assert(!saveBarcodeCacheEntry("3017620422004",product));
assert(!saveBarcodeCacheEntry("3017620422003",null));
assert.strictEqual(getCachedBarcodeProduct("6901234567892"),null);
assert.strictEqual(barcodeCacheCount(),1);
// 同码更新保留 cachedAt、更新 product
const product2=JSON.parse(JSON.stringify(product));product2.product_name="新版饼干";
assert(saveBarcodeCacheEntry("3017620422003",product2,5000));
hit=getCachedBarcodeProduct("3017620422003",6000);
assert.strictEqual(hit.product.product_name,"新版饼干");assert.strictEqual(hit.cachedAt,1000);
console.log("store ok");
// 淘汰：塞满 200 后再加一条，最久未用被淘汰；刚用过的保留
function ean13(base12){let s=0;for(let i=0;i<12;i++)s+=Number(base12[i])*((12-i)%2===1?3:1);return base12+String((10-s%10)%10)}
clearBarcodeCache();assert.strictEqual(barcodeCacheCount(),0);
const codes=[];
for(let i=0;i<200;i++){const c=ean13("690"+String(100000000+i));codes.push(c);
  assert(saveBarcodeCacheEntry(c,{product_name:"P"+i,nutriments:{}},10000+i));}
assert.strictEqual(barcodeCacheCount(),200);
getCachedBarcodeProduct(codes[0],99999); // 刷新最旧一条
const extra=ean13("690999999999");
assert(saveBarcodeCacheEntry(extra,{product_name:"新",nutriments:{}},100000));
assert.strictEqual(barcodeCacheCount(),200);
assert(getCachedBarcodeProduct(codes[0]),"recently used kept");
assert.strictEqual(getCachedBarcodeProduct(codes[1]),null,"least recently used evicted");
assert(getCachedBarcodeProduct(extra));
console.log("evict ok");
// 损坏数据容错
storeData[LS_BARCODE_CACHE]="{坏了";
assert.deepStrictEqual(loadBarcodeCache(),{});
assert.strictEqual(barcodeCacheCount(),0);
storeData[LS_BARCODE_CACHE]='[1,2]';
assert.deepStrictEqual(loadBarcodeCache(),{});
console.log("corrupt ok");
// DOM mock：命中缓存不联网直接预填；未命中联网并存缓存；强制刷新联网；断网回退缓存
(async()=>{
  clearBarcodeCache();opened=null;
  let fetchCalls=0;
  global.fetch=async()=>{fetchCalls++;return {ok:true,status:200,json:async()=>({status:1,product:product})}};
  el("barcodeCode").value="3017620422003";el("barcodeQty").value="50";
  await barcodeLookup(); // 未命中 -> 联网
  assert.strictEqual(fetchCalls,1);assert(opened&&opened.prefill.nutrients.kcal===250);
  assert(el("formMsg").textContent.includes("已存本机缓存"));
  assert.strictEqual(barcodeCacheCount(),1);
  opened=null;
  await barcodeLookup(); // 命中 -> 不联网
  assert.strictEqual(fetchCalls,1,"cache hit must not fetch");
  assert(opened&&opened.prefill.nutrients.kcal===250);
  assert(el("formMsg").textContent.includes("命中本机缓存"));
  assert(el("barcodeCacheInfo").textContent.includes("已缓存 1 条"));
  opened=null;
  await barcodeLookup(true); // 强制刷新 -> 联网
  assert.strictEqual(fetchCalls,2);
  // 断网 + 强制刷新 -> 回退缓存
  global.fetch=async()=>{fetchCalls++;throw new Error("offline")};
  opened=null;
  await barcodeLookup(true);
  assert(opened&&opened.prefill.nutrients.kcal===250);
  assert(el("formMsg").textContent.includes("改用本机缓存"));
  // 清空后断网 -> 手动填写
  clearBarcodeCache();opened=null;
  await barcodeLookup();
  assert(opened&&opened.prefill.name==="条码 3017620422003");
  assert(el("barcodeCacheMsg").textContent.includes("已清空"));
  console.log("dom ok");
  for(const s of ["barcodeLookup(true)","重新联网查询","命中本机缓存","条码本地缓存",
    "clearBarcodeCache()","barcodeCacheInfo","最多保留最近使用的 200 条","再扫同一条码直接秒出"])
    assert(html.includes(s),"missing "+s);
  assert(html.includes('const APP_VERSION="2.8.1"'));assert(html.includes("v2.8.1"));
  assert(manifest.includes('android:versionCode="25"'));
  assert(manifest.includes('android:versionName="2.8.1"'));
  console.log("wiring ok");console.log("ALL PASS");
})().catch(e=>{console.error(e);process.exit(1)});
