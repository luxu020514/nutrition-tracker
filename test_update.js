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

// 版本比对
assert.strictEqual(compareVersion("v1.4.0", "1.4.0"), 0);
assert.strictEqual(compareVersion("v1.4.1", "1.4.0"), 1);
assert.strictEqual(compareVersion("v1.5.0", "1.4.9"), 1);
assert.strictEqual(compareVersion("v2.0.0", "1.9.9"), 1);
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
const relSame = { tag_name: "v1.4.0", body: "", assets: relNew.assets };
assert.strictEqual(compareVersion(relSame.tag_name, "1.4.0"), 0);
assert.strictEqual(pickApkAsset([{ name: "x.zip", browser_download_url: "u" }]), null);
assert.strictEqual(pickApkAsset(null), null);
assert(summarizeNotes("").includes("GitHub"));
assert(summarizeNotes("x".repeat(1000)).length <= 601);
console.log("mock same/no-apk ok");

// 关键接线存在
for (const s of ["releases/latest", "downloadAndInstall", "silentCheckUpdate",
                 "nutrition_update_check_v1", "checkUpdate(true)"]) {
  assert(html.includes(s), "missing wiring " + s);
}
console.log("wiring ok");
console.log("ALL PASS");
