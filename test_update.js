// 检查更新逻辑测试：从 index.html 提取纯函数 + mock Release 响应
const fs = require("fs");
const assert = require("assert");
const html = fs.readFileSync(__dirname + "/app/src/main/assets/index.html", "utf8");

// JS 语法校验（整段 script）
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
new Function(script.replace(/seedIfNeeded\(\);[\s\S]*$/, ""));
console.log("syntax ok");

// 提取纯函数
function extract(name) {
  const re = new RegExp("function " + name + "\\([\\s\\S]*?\\n\\}");
  const m = script.match(re);
  assert(m, "missing " + name);
  return m[0];
}
eval(extract("parseVersion"));
eval(extract("compareVersion"));
eval(extract("pickApkAsset"));
eval(extract("summarizeNotes"));
eval(extract("previewNotes"));

// 版本比对
assert.strictEqual(compareVersion("v1.4.0", "1.4.0"), 0);
assert.strictEqual(compareVersion("v1.4.1", "1.4.0"), 1);
assert.strictEqual(compareVersion("v1.4.1", "1.4.1"), 0);
assert.strictEqual(compareVersion("v1.5.0", "1.4.9"), 1);
assert.strictEqual(compareVersion("v2.2.0", "1.9.9"), 1);
assert.strictEqual(compareVersion("v1.3.0", "1.4.0"), -1);
assert.strictEqual(compareVersion("1.4", "1.4.0"), 0);
assert.strictEqual(compareVersion("garbage", "1.4.0"), 0);
console.log("compareVersion ok");

// mock Release：有新版
const relNew = {
  tag_name: "v1.5.0",
  body: "# 营养记录 v1.5.0\n\n## 新增\n- **检查更新** 测试\n- `code` 示例",
  assets: [
    { name: "Source code (zip)", browser_download_url: "https://example.com/src.zip" },
    { name: "nutrition-tracker-v1.5.0.apk", browser_download_url: "https://example.com/app.apk" },
  ],
};
assert(compareVersion(relNew.tag_name, "1.4.0") > 0);
assert.strictEqual(pickApkAsset(relNew.assets).name, "nutrition-tracker-v1.5.0.apk");
const notes = summarizeNotes(relNew.body);
assert(notes.includes("检查更新") && !notes.includes("#") && !notes.includes("**"));
console.log("mock new release ok:", notes.split("\n")[0]);

// mock Release：已最新 / 无 APK
const relSame = { tag_name: "v1.4.1", body: "", assets: relNew.assets };
assert.strictEqual(compareVersion(relSame.tag_name, "1.4.1"), 0);
assert.strictEqual(pickApkAsset([{ name: "x.zip", browser_download_url: "u" }]), null);
assert.strictEqual(pickApkAsset(null), null);
assert(summarizeNotes("").includes("GitHub"));
assert.strictEqual(summarizeNotes("x".repeat(1000)).length, 1000);
const longPreview=previewNotes(Array.from({length:30},(_,i)=>"第"+(i+1)+"行说明内容").join("\n"),6,260);
assert.strictEqual(longPreview.truncated,true);
assert(longPreview.text.split("\n").length<=6 && longPreview.text.endsWith("…"));
const shortPreview=previewNotes("只有一行",6,260);
assert.deepStrictEqual(shortPreview,{text:"只有一行",truncated:false});
const charPreview=previewNotes("x".repeat(1000),6,260);
assert(charPreview.truncated && charPreview.text.length<=261);
console.log("mock same/no-apk ok");


// v1.4.1 回归：弹窗隐藏样式必须压过 .modal 的 display:flex
assert(/\.modal\.hidden\{display:none!important\}/.test(html), "modal.hidden override missing");
assert(html.indexOf(".modal.hidden") > html.indexOf(".modal{"), "modal.hidden must come after .modal");
console.log("modal hidden css ok");

// v1.5.1 回归：弹窗限高、说明滚动、按钮固定底部、摘要可展开
assert(/\.modal \.box\{[^}]*max-height:calc\(100dvh - 32px\)[^}]*display:flex[^}]*flex-direction:column[^}]*overflow:hidden/.test(html),"modal box must be height-limited flex column");
assert(/\.modal \.notes\{[^}]*overflow-y:auto[^}]*min-height:0[^}]*flex:1 1 auto/.test(html),"notes must scroll within modal");
assert(/\.modal \.update-actions\{flex:0 0 auto/.test(html),"actions must stay fixed at modal bottom");
assert(html.indexOf('id="updateNotes"') < html.indexOf('class="update-actions"'),"actions must follow scrollable notes");
assert(html.indexOf('class="update-actions"') < html.indexOf('id="updateDownloadBtn"'),"download button inside fixed actions");
assert(html.indexOf('id="updateDownloadBtn"') < html.indexOf("稍后再说"),"snooze button inside fixed actions");
for(const x of ["updateExpandBtn","toggleUpdateNotes()","展开全部说明","previewNotes(updateNotesFull,6,260)"]) assert(html.includes(x),"missing expand wiring "+x);
console.log("modal layout css ok");

// 稍后再说：同一版本当天静默不弹，手动可弹，新版本/新一天可弹
eval(extract("shouldShowUpdate"));
assert.strictEqual(shouldShowUpdate(false,"v1.5.0","v1.5.0","2026-12-23","2026-12-23"), false);
assert.strictEqual(shouldShowUpdate(true,"v1.5.0","v1.5.0","2026-12-23","2026-12-23"), true);
assert.strictEqual(shouldShowUpdate(false,"v1.5.1","v1.5.0","2026-12-23","2026-12-23"), true);
assert.strictEqual(shouldShowUpdate(false,"v1.5.0","v1.5.0","2026-12-23","2026-12-24"), true);
assert.strictEqual(shouldShowUpdate(false,"v1.5.0",undefined,undefined,"2026-12-23"), true);
console.log("snooze ok");

// 按钮点击 mock：模拟 DOM + AndroidBridge，点下载应调用桥并显示进度；无 pending 时给反馈并重查
(function(){
  const els={};
  function mkEl(id){return els[id]||(els[id]={id,textContent:"",disabled:false,classList:{add(){this._h=true},remove(){this._h=false}}})}
  let bridgeCalls=[], rechecks=0;
  const sandbox={
    document:{getElementById:mkEl},
    window:{},
    localStorage:{getItem:()=>null,setItem:()=>{}},
    checkUpdate:()=>{rechecks++},
    todayStr:()=>"2026-12-23",
    updateMsg:()=>{},
  };
  sandbox.window.AndroidBridge={downloadAndInstall:(u,n)=>bridgeCalls.push([u,n])};
  sandbox.AndroidBridge=sandbox.window.AndroidBridge;
  let code=extract("startUpdateDownload")+"\n;startUpdateDownload;";
  let fn=new Function("document","window","AndroidBridge","checkUpdate","pendingUpdate",code+";return startUpdateDownload;");
  // 有 pending：正常下载
  let start=fn(sandbox.document,sandbox.window,sandbox.AndroidBridge,sandbox.checkUpdate,
    {tag:"v1.5.0",url:"https://example.com/app.apk",name:"app.apk"});
  start();
  assert.deepStrictEqual(bridgeCalls,[["https://example.com/app.apk","app.apk"]]);
  assert.strictEqual(mkEl("updateDownloadBtn").disabled,true);
  assert(mkEl("updateProgress").textContent.includes("下载中"));
  // 无 pending：不再没反应，给提示并重新检查
  bridgeCalls=[];mkEl("updateDownloadBtn").disabled=false;
  let start2=fn(sandbox.document,sandbox.window,sandbox.AndroidBridge,sandbox.checkUpdate,null);
  start2();
  assert.strictEqual(bridgeCalls.length,0);
  assert.strictEqual(rechecks,1);
  assert(mkEl("updateProgress").textContent.includes("重新检查"));
  // 桥抛错：恢复按钮并提示
  const badBridge={downloadAndInstall:()=>{throw new Error("bridge boom")}};
  sandbox.window.AndroidBridge=badBridge;
  let start3=fn(sandbox.document,sandbox.window,badBridge,sandbox.checkUpdate,
    {tag:"v1.5.0",url:"https://example.com/app.apk",name:"app.apk"});
  start3();
  assert.strictEqual(mkEl("updateDownloadBtn").disabled,false);
  assert(mkEl("updateProgress").textContent.includes("下载启动失败"));
  console.log("download button mock ok");
})();

// 关键接线存在
for (const s of ["releases/latest", "downloadAndInstall", "silentCheckUpdate",
                 "nutrition_update_check_v1", "nutrition_update_dismiss_v1", "checkUpdate(true)", "closeUpdateModal(true)"]) {
  assert(html.includes(s), "missing wiring " + s);
}
console.log("wiring ok");
console.log("ALL PASS");
