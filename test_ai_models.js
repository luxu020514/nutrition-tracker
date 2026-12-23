// AI 接口测试 + 模型下拉测试
const fs=require("fs"), assert=require("assert");
const html=fs.readFileSync(__dirname+"/app/src/main/assets/index.html","utf8");
const manifest=fs.readFileSync(__dirname+"/app/src/main/AndroidManifest.xml","utf8");
const script=html.match(/<script>([\s\S]*)<\/script>/)[1];
new Function(script.replace(/seedIfNeeded\(\);[\s\S]*$/,""));
console.log("syntax ok");
function extract(name){const m=script.match(new RegExp("(async )?function "+name+"\\([\\s\\S]*?\\n\\}"));assert(m,"missing "+name);return m[0]}

// DOM mock for select/settings
function makeEl(id){return {id,value:"",textContent:"",disabled:false,children:[],selectedIndex:-1,
 set innerHTML(v){if(v===""){this.children=[];this.value="";this.selectedIndex=-1}},
 get innerHTML(){return ""},
 appendChild(c){this.children.push(c); if(this.children.length===1){this.value=c.value;this.selectedIndex=0} return c}}}
const els={};["sBase","sKey","sModel","setMsg","aiTestBtn"].forEach(id=>els[id]=makeEl(id));
const store={};
const documentMock={getElementById:id=>els[id],createElement:()=>({value:"",textContent:""})};
const localStorageMock={getItem:k=>store[k]||null,setItem:(k,v)=>store[k]=String(v)};
let fetchImpl=null;
const code=["normalizeAiBaseUrl","extractModelIds","aiHttpErrorMessage","fetchAiModels","populateModelSelect","onAiModelChange","testAiConnection","readSettings","saveSettings"].map(extract).join("\n")
 +';const LS_SET="nutrition_settings_v1";return {normalizeAiBaseUrl,extractModelIds,fetchAiModels,populateModelSelect,testAiConnection,saveSettings};';
// LS_SET is referenced by readSettings/saveSettings; declare before functions via wrapper instead
const api=new Function("document","localStorage","fetch", 'const LS_SET="nutrition_settings_v1";\n'+["normalizeAiBaseUrl","extractModelIds","aiHttpErrorMessage","fetchAiModels","populateModelSelect","onAiModelChange","testAiConnection","readSettings","saveSettings"].map(extract).join("\n")+';return {normalizeAiBaseUrl,extractModelIds,fetchAiModels,populateModelSelect,testAiConnection,saveSettings};')(documentMock,localStorageMock,(...a)=>fetchImpl(...a));

(async()=>{
 assert.strictEqual(api.normalizeAiBaseUrl(" https://x.test/v1/// "),"https://x.test/v1");
 assert.strictEqual(api.normalizeAiBaseUrl("https://x.test/v1/chat/completions"),"https://x.test/v1");
 assert.strictEqual(api.normalizeAiBaseUrl("https://x.test/v1/models/"),"https://x.test/v1");
 assert.deepStrictEqual(api.extractModelIds({data:[{id:"a"},{id:"b"},{id:"a"},{name:"c"},"d",{}]}),["a","b","c","d"]);
 assert.deepStrictEqual(api.extractModelIds({models:[{model:"m1"}]}),["m1"]);

 // success: GET /models, auth header, dropdown defaults first, user changes, save final selected
 let seen=null;
 fetchImpl=async(url,opts)=>{seen={url,opts};return {ok:true,status:200,json:async()=>({data:[{id:"vision-a"},{id:"vision-b"},{id:"text-c"}]})}};
 els.sBase.value="https://api.example.com/v1/"; els.sKey.value="secret-key";
 await api.testAiConnection();
 assert.strictEqual(seen.url,"https://api.example.com/v1/models");
 assert.strictEqual(seen.opts.method,"GET");
 assert.strictEqual(seen.opts.headers.Authorization,"Bearer secret-key");
 assert.deepStrictEqual(els.sModel.children.map(x=>x.value),["vision-a","vision-b","text-c"]);
 assert.strictEqual(els.sModel.value,"vision-a"); assert.strictEqual(els.sModel.selectedIndex,0);
 assert(els.setMsg.textContent.includes("连接成功")&&els.setMsg.textContent.includes("默认选择第一个"));
 els.sModel.value="vision-b"; els.sModel.selectedIndex=1;
 api.saveSettings();
 const saved=JSON.parse(store.nutrition_settings_v1);
 assert.strictEqual(saved.base,"https://api.example.com/v1");
 assert.strictEqual(saved.key,"secret-key");
 assert.strictEqual(saved.model,"vision-b");
 assert(els.setMsg.textContent.includes("最终使用模型：vision-b"));

 // failures report reason, do not overwrite saved model
 for(const [status,body,needle] of [
   [401,{error:{message:"bad key"}},"API Key 无效"],
   [404,{message:"not found"},"Base URL"],
   [429,{},"请求太频繁"],
   [500,{},"服务商暂时异常"]]){
   fetchImpl=async()=>({ok:false,status,json:async()=>body});
   await api.testAiConnection();
   assert(els.setMsg.textContent.includes("HTTP "+status),els.setMsg.textContent);
   assert(els.setMsg.textContent.includes(needle),els.setMsg.textContent);
   assert.strictEqual(JSON.parse(store.nutrition_settings_v1).model,"vision-b");
 }
 fetchImpl=async()=>{throw new Error("Failed to fetch")};
 await api.testAiConnection(); assert(els.setMsg.textContent.includes("网络不通"));
 fetchImpl=async()=>({ok:true,status:200,json:async()=>({data:[]})});
 await api.testAiConnection(); assert(els.setMsg.textContent.includes("没拿到可用模型"));
 els.sKey.value=""; await api.testAiConnection(); assert(els.setMsg.textContent.includes("请先填 API Key"));
 els.sBase.value="not a url"; els.sKey.value="k"; await api.testAiConnection(); assert(els.setMsg.textContent.includes("Base URL 格式不对"));
 assert.strictEqual(els.aiTestBtn.disabled,false);

 // wiring/version
 assert(html.includes('<select id="sModel" onchange="onAiModelChange()">'));
 assert(html.includes('id="aiTestBtn" onclick="testAiConnection()"'));
 assert(html.includes("测试连接并获取模型"));
 assert(html.includes('const APP_VERSION="1.9.1"')); assert(html.includes("v1.9.1"));
 assert(manifest.includes('android:versionCode="14"')); assert(manifest.includes('android:versionName="1.9.1"'));
 console.log("ai models ok"); console.log("ALL PASS");
})().catch(e=>{console.error(e);process.exit(1)});
