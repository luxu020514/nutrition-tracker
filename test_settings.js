// 设置目录化测试：目录/子页导航 DOM mock + 原功能接线保留
const fs = require("fs");
const assert = require("assert");
const html = fs.readFileSync(__dirname + "/app/src/main/assets/index.html", "utf8");
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
new Function(script.replace(/seedIfNeeded\(\);[\s\S]*$/, ""));
console.log("syntax ok");
function extract(name) {
  const m = script.match(new RegExp("function " + name + "\\([\\s\\S]*?\\n\\}"));
  assert(m, "missing " + name); return m[0];
}

// DOM mock：classList add/remove/toggle/contains
(function () {
  const els = {};
  const mkEl = (id) => els[id] || (els[id] = { id, _cls: new Set(id.startsWith("settingsPage-") ? ["hidden"] : []),
    classList: null });
  const wire = (el) => { el.classList = {
    add: c => el._cls.add(c), remove: c => el._cls.delete(c),
    contains: c => el._cls.has(c),
    toggle: (c, force) => { if (force === undefined) force = !el._cls.has(c);
      force ? el._cls.add(c) : el._cls.delete(c); return force; } }; return el; };
  ["settingsMenu", "settingsPage-sync", "settingsPage-ai", "settingsPage-goals",
   "settingsPage-reminders", "settingsPage-data", "settingsPage-about"].forEach(id => wire(mkEl(id)));
  let scrolls = 0;
  const pagesDecl = script.match(/const SETTINGS_PAGES=\[[^\]]*\];/)[0];
  const sandbox = new Function("document", "window",
    pagesDecl + extract("openSettingsPage") + extract("closeSettingsPage") +
    ";return {openSettingsPage,closeSettingsPage,SETTINGS_PAGES};"
  )({ getElementById: id => els[id] }, { scrollTo: () => { scrolls++; } });

  assert.deepStrictEqual(sandbox.SETTINGS_PAGES, ["sync", "ai", "goals", "reminders", "data", "about"]);
  const visible = () => sandbox.SETTINGS_PAGES.filter(p => !els["settingsPage-" + p]._cls.has("hidden"));
  // 初始：目录可见、子页全隐藏
  assert(!els.settingsMenu._cls.has("hidden")); assert.deepStrictEqual(visible(), []);
  // 逐项点进去：只显示该页、目录隐藏
  for (const p of sandbox.SETTINGS_PAGES) {
    sandbox.openSettingsPage(p);
    assert(els.settingsMenu._cls.has("hidden"), "menu hidden on " + p);
    assert.deepStrictEqual(visible(), [p], "only " + p + " visible");
  }
  // 返回目录
  sandbox.closeSettingsPage();
  assert(!els.settingsMenu._cls.has("hidden")); assert.deepStrictEqual(visible(), []);
  // 非法页名不改变状态
  sandbox.openSettingsPage("nope"); sandbox.openSettingsPage("");
  assert(!els.settingsMenu._cls.has("hidden")); assert.deepStrictEqual(visible(), []);
  assert(scrolls >= 6, "scrolls to top");
  console.log("dom mock ok");
})();

// 接线：目录 5 项、子页初始隐藏、每页返回按钮、原字段/功能全保留且不重复
for (const p of ["sync", "ai", "goals", "reminders", "data", "about"]) {
  assert(html.includes(`onclick="openSettingsPage('${p}')"`), "menu item " + p);
  assert(html.includes(`id="settingsPage-${p}" class="settings-page hidden"`), "page hidden " + p);
}
assert.strictEqual((html.match(/onclick="closeSettingsPage\(\)"/g) || []).length, 6, "6 back buttons");
assert(html.includes("‹ 返回设置"));
for (const label of ["同步", "AI 识别", "每日目标", "提醒", "数据导入导出", "关于与更新",
                     "账号同步（统一后端 · 内测）", "自动同步（你自己的 GitHub 私有仓库）",
                     "拍照识别设置", "导入 / 导出 JSON"]) {
  assert(html.includes(label), "label " + label);
}
const ids = ["goalKcal", "goalProtein", "goalWater", "goalMsg", "sBase", "sKey", "sModel", "setMsg",
  "acctBase", "acctEmail", "acctPassword", "acctInvite", "acctCode", "acctAuto", "acctMsg",
  "gOwner", "gRepo", "gPath", "gToken", "gAuto", "syncMsg", "ioText", "ioMsg", "curVersion", "updateMsg"];
for (const id of ids) {
  assert.strictEqual((html.match(new RegExp(`id="${id}"`, "g")) || []).length, 1, "id once " + id);
}
for (const fn of ["saveGoals()", "saveSettings()", "acctRegister()", "acctVerify()", "acctLogin()",
                  "acctLogout()", "acctSyncNow(true)", "saveSyncSettings()", "syncNow(true)",
                  "exportJSON()", "importJSON()", "checkUpdate(true)"]) {
  assert(html.includes(`onclick="${fn}"`), "handler " + fn);
}
// 进设置先回目录；没 Key 拍照直达 AI 页
assert(script.includes('if(t==="settings")closeSettingsPage();'));
assert(script.includes('showTab("settings");openSettingsPage("ai");'));
assert(html.includes('const APP_VERSION="2.3.0"'), "APP_VERSION not 2.3.0");
assert(html.includes("v2.3.0"), "version label not 2.3.0");
console.log("wiring ok");
console.log("ALL PASS");
