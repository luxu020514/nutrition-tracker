// v2.8.2 Apple HIG 无障碍/UI 审查回归
const fs=require("fs"),assert=require("assert");
const html=fs.readFileSync("app/src/main/assets/index.html","utf8");
const manifest=fs.readFileSync("app/src/main/AndroidManifest.xml","utf8");
assert(html.includes('APP_VERSION="2.8.2"')&&manifest.includes('versionCode="26"')&&manifest.includes('versionName="2.8.2"'));
assert(!html.includes("maximum-scale"),"zoom must not be blocked");
assert(html.includes("viewport-fit=cover")&&html.includes("safe-area-inset-bottom"));
for(const s of ["min-height:44px","min-height:48px","min-height:56px","prefers-reduced-motion","prefers-reduced-transparency","prefers-contrast:more","focus-visible",'aria-label="主导航"',"aria-current"])
  assert(html.includes(s),"missing "+s);
// 主按钮渐变两端白字对比度 >=4.5 (accent #0f6b3d 6.58, accent2 #14804a 4.98)
assert(html.includes("--accent:#0f6b3d")&&html.includes("--accent2:#14804a"));
assert(!html.includes("opacity:.55"),"badge text must not be faded");
console.log("test_a11y ALL PASS");
