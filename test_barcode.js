// v2.2.0 条形码扫码测试：校验码 + EAN解码 + 像素解码 + OFF映射/查询mock + 接线
const fs=require("fs"),assert=require("assert");
const html=fs.readFileSync(__dirname+"/app/src/main/assets/index.html","utf8");
const manifest=fs.readFileSync(__dirname+"/app/src/main/AndroidManifest.xml","utf8");
const script=html.match(/<script>([\s\S]*)<\/script>/)[1];
new Function(script.replace(/seedIfNeeded\(\);[\s\S]*$/,""));console.log("syntax ok");
function extract(name){const m=script.match(new RegExp("function "+name+"\\([\\s\\S]*?\\n\\}"));assert(m,"missing "+name);return m[0]}
for(const c of ["BARCODE_L","BARCODE_G","BARCODE_R","BARCODE_PARITY"]){
  const m=script.match(new RegExp("const "+c+"=\\[[^\\]]*\\];"));assert(m,c);eval(m[0].replace("const ","global."));
}
for(const f of ["normalizeBarcode","barcodeChecksumValid","decodeEanBits","decodeBarcodeLine",
  "decodeBarcodeFromPixels","offNumber","mapOffProduct"])eval(extract(f));
eval("async "+extract("fetchBarcodeProduct").replace(/^function /,"function "));
// 校验码：已知有效 EAN-13 / EAN-8 / UPC-A，改一位失效
assert.strictEqual(normalizeBarcode(" 690-1234 567890 "),"6901234567890");
assert(barcodeChecksumValid("3017620422003")); // Nutella 示例码
assert(barcodeChecksumValid("96385074"));      // EAN-8 示例
assert(barcodeChecksumValid("036000291452"));  // UPC-A 示例
assert(!barcodeChecksumValid("3017620422004"));
assert(!barcodeChecksumValid("12345"));
assert.strictEqual(normalizeBarcode("abc"),"");
console.log("checksum ok");
// 编码器（测试内）生成 bits 再解码
function encodeEan13(code){
  const d=code.split("").map(Number);let bits="101";
  const parity=BARCODE_PARITY[d[0]];
  for(let i=0;i<6;i++)bits+=(parity[i]==="L"?BARCODE_L:BARCODE_G)[d[1+i]];
  bits+="01010";
  for(let i=0;i<6;i++)bits+=BARCODE_R[d[7+i]];
  return bits+"101";
}
function encodeEan8(code){
  const d=code.split("").map(Number);let bits="101";
  for(let i=0;i<4;i++)bits+=BARCODE_L[d[i]];
  bits+="01010";
  for(let i=0;i<4;i++)bits+=BARCODE_R[d[4+i]];
  return bits+"101";
}
assert.strictEqual(decodeEanBits(encodeEan13("3017620422003")),"3017620422003");
assert.strictEqual(decodeEanBits(encodeEan13("6901234567892")),"6901234567892");
assert.strictEqual(decodeEanBits(encodeEan8("96385074")),"96385074");
assert.strictEqual(decodeEanBits(encodeEan13("3017620422003").split("").reverse().join("")),"");
assert.strictEqual(decodeEanBits("101010"),"");
console.log("bits ok");
// 像素解码：合成条码图（白底黑条，含边距与上下空白），横/竖两种方向
function makeImage(code,modulePx,rotate){
  const bits=code.length===8?encodeEan8(code):encodeEan13(code);
  const quiet=10,w=(bits.length+quiet*2)*modulePx,h=120;
  const W=rotate?h:w,H=rotate?w:h;
  const gray=new Uint8Array(W*H).fill(255);
  for(let i=0;i<bits.length;i++){
    if(bits[i]!=="1")continue;
    for(let dx=0;dx<modulePx;dx++)for(let y=20;y<h-20;y++){
      const x=(quiet+i)*modulePx+dx;
      if(rotate)gray[x*W+y]=0;else gray[y*W+x]=0;
    }
  }
  return {gray,width:W,height:H};
}
for(const [code,mp,rot] of [["3017620422003",3,false],["96385074",4,false],["3017620422003",3,true]]){
  const img=makeImage(code,mp,rot);
  assert.strictEqual(decodeBarcodeFromPixels(img.gray,img.width,img.height),code,code+" rot="+rot);
}
assert.strictEqual(decodeBarcodeFromPixels(new Uint8Array(100*100).fill(255),100,100),"");
assert.strictEqual(decodeBarcodeFromPixels(null,0,0),"");
console.log("pixels ok");
// OFF 映射：每100g -> 食用量缩放、单位换算、盐推钠、饮料水分
const product={product_name:"测试饼干",brands:"牌子,其他",serving_quantity:50,
  categories_tags:["en:snacks"],nutriments:{
  "energy-kcal_100g":500,"proteins_100g":10,"carbohydrates_100g":60,"fat_100g":20,
  "saturated-fat_100g":8,"fiber_100g":5,"sugars_100g":30,"salt_100g":1.25,
  "cholesterol_100g":0.05,"calcium_100g":0.12,"vitamin-d_100g":0.000005}};
let pre=mapOffProduct(product,50);
assert.strictEqual(pre.name,"牌子 测试饼干");assert.strictEqual(pre.type,"meal");
assert.strictEqual(pre.nutrients.kcal,250);assert.strictEqual(pre.nutrients.protein_g,5);
assert.strictEqual(pre.nutrients.sugar_g,15);assert.strictEqual(pre.nutrients.sodium_mg,250);
assert.strictEqual(pre.nutrients.cholesterol_mg,25);assert.strictEqual(pre.nutrients.calcium_mg,60);
assert.strictEqual(pre.nutrients.vitamin_d_mcg,2.5);assert.strictEqual(pre.quantity,50);
pre=mapOffProduct(product); // 无食用量用 serving_quantity
assert.strictEqual(pre.quantity,50);assert.strictEqual(pre.nutrients.kcal,250);
const drink=mapOffProduct({product_name_zh:"冰咖啡",categories_tags:["en:beverages","en:coffee"],
  nutriments:{"energy-kj_100g":418.4,"caffeine_100g":0.04}},250);
assert.strictEqual(drink.type,"coffee");assert.strictEqual(drink.nutrients.kcal,250);
assert.strictEqual(drink.nutrients.caffeine_mg,100);assert.strictEqual(drink.nutrients.water_ml,250);
const empty=mapOffProduct({product_name:"无营养",nutriments:{}},100);
assert.deepStrictEqual(empty.nutrients,{});
console.log("mapping ok");
// 查询 mock：成功 / 404 / status0 / 网络失败 / 无效条码不发请求
(async()=>{
  let calls=0;
  const okFetch=async(url)=>{calls++;assert(url.includes("world.openfoodfacts.org/api/v2/product/3017620422003"));
    return {ok:true,status:200,json:async()=>({status:1,product:product})}};
  let r=await fetchBarcodeProduct("3017620422003",okFetch,50);
  assert(r.found&&r.hasNutrients&&r.prefill.nutrients.kcal===250);
  r=await fetchBarcodeProduct("3017620422003",async()=>({ok:false,status:404,json:async()=>({})}),100);
  assert(!r.found&&r.reason==="notfound");
  r=await fetchBarcodeProduct("3017620422003",async()=>({ok:true,status:200,json:async()=>({status:0})}),100);
  assert(!r.found&&r.reason==="notfound");
  r=await fetchBarcodeProduct("3017620422003",async()=>{throw new Error("offline")},100);
  assert(!r.found&&r.reason==="network");
  const before=calls;
  r=await fetchBarcodeProduct("3017620422004",okFetch,100);
  assert(!r.found&&r.reason==="invalid"&&calls===before);
  console.log("fetch ok");
  // 接线 + 版本
  for(const s of ["扫条形码","barcodeScan()","barcodeInput","onBarcodePhoto(this)","barcodeCode",
    "barcodeQty","barcodeLookup()","Open Food Facts","查不到会转手动填写","照片只在本机解码"])
    assert(html.includes(s),"missing "+s);
  assert(html.includes('const APP_VERSION="2.2.0"'));
  assert(manifest.includes('android:versionCode="17"'));
  assert(manifest.includes('android:versionName="2.2.0"'));
  console.log("wiring ok");console.log("ALL PASS");
})().catch(e=>{console.error(e);process.exit(1)});
