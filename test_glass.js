// v2.6.0 液态玻璃 UI 静态回归测试
const fs = require("fs");
const assert = require("assert");
const html = fs.readFileSync("app/src/main/assets/index.html", "utf8");
const manifest = fs.readFileSync("app/src/main/AndroidManifest.xml", "utf8");

// 版本
assert(html.includes('const APP_VERSION="2.8.2"'), "APP_VERSION 2.8.2");
assert(html.includes("v2.8.2"), "version label");
assert(manifest.includes('android:versionCode="26"'));
assert(manifest.includes('android:versionName="2.8.2"'));

// 玻璃核心样式
for (const s of ["backdrop-filter:blur(", "saturate(", "linear-gradient(160deg", "radial-gradient(",
  "prefers-color-scheme:dark", "--glass:", "border-radius:24px", "border-radius:999px"]) {
  assert(html.includes(s), "missing glass style " + s);
}
// 关键组件玻璃化
for (const sel of ["header{", "nav{", ".modal .box{", "nav button.on{"]) {
  const i = html.indexOf(sel);
  assert(i >= 0, "missing " + sel);
  assert(html.slice(i, i + 500).includes("var(--glass") || html.slice(i, i + 500).includes("linear-gradient"),
    sel + " not glass");
}
// 内容层卡片不再用 backdrop 玻璃（HIG 层级纪律），玻璃只在悬浮功能层
const cardCss=html.slice(html.indexOf(".card{"),html.indexOf(".big{"));
assert(!cardCss.includes("backdrop-filter"),"content card should not use glass blur");
assert(cardCss.includes("var(--glass)"),"card material");
// 弹窗限高/按钮固定回归（v1.5.1 修复不能丢）
assert(html.includes(".modal.hidden{display:none!important}"), "modal hidden rule");
assert(html.includes("max-height:calc(100dvh - 32px)"), "modal max-height");
assert(html.includes(".modal .update-head,.modal .update-actions{flex:0 0 auto}"), "update actions fixed");
// 功能接线未动（抽查）
for (const fn of ["function render", "function checkUpdate", "function saveSettings"]) {
  assert(html.includes(fn), "missing " + fn);
}
// 无残留旧版号
assert(!html.includes("1.9.1"), "stale version in html");
console.log("test_glass ALL PASS");
