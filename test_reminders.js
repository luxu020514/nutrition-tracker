// 喝水记餐提醒测试：纯函数（配置归一/下一次时间）+ 页面与原生接线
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
eval(["parseTimeMinutes", "fmtTimeMinutes", "normalizeReminderConfig",
      "nextWaterReminder", "nextMealReminder", "reminderNextText"].map(extract).join("\n"));

// 配置归一：默认、非法间隔、结束<=开始、非法时间
let c = normalizeReminderConfig(null);
assert.deepStrictEqual(c, { waterOn: false, waterIntervalMin: 60, waterStart: "08:00",
  waterEnd: "22:00", mealOn: false, breakfast: "08:00", lunch: "12:00", dinner: "18:30" });
c = normalizeReminderConfig({ waterOn: 1, waterIntervalMin: 45, waterStart: "9:00",
  waterEnd: "08:00", mealOn: true, breakfast: "bad", lunch: "25:99", dinner: "19:15" });
assert.strictEqual(c.waterOn, true);
assert.strictEqual(c.waterIntervalMin, 60); // 非法间隔回落 60
assert.strictEqual(c.waterStart, "09:00");
assert.strictEqual(c.waterEnd, "10:00"); // 结束<=开始自动顺延 1 小时
assert.strictEqual(c.breakfast, "08:00");
assert.strictEqual(c.lunch, "12:00");
assert.strictEqual(c.dinner, "19:15");
console.log("normalize ok");

const at = (h, m) => new Date(2026, 11, 23, h, m, 0, 0).getTime();
const hm = (ms) => { const d = new Date(ms);
  return d.getDate() + " " + String(d.getHours()).padStart(2, "0") + ":" +
    String(d.getMinutes()).padStart(2, "0"); };
// 喝水：时段内按间隔；未开启 null；夜间顺延次日开始；清晨顺延当天开始
const water = { waterOn: true, waterIntervalMin: 60, waterStart: "08:00", waterEnd: "22:00" };
assert.strictEqual(nextWaterReminder(at(10, 0), { waterOn: false }), null);
assert.strictEqual(hm(nextWaterReminder(at(10, 0), water)), "23 11:00");
assert.strictEqual(hm(nextWaterReminder(at(21, 30), water)), "24 08:00"); // 22:30 超结束
assert.strictEqual(hm(nextWaterReminder(at(6, 0), water)), "23 08:00"); // 07:00 未开始
assert.strictEqual(hm(nextWaterReminder(at(7, 30), { ...water, waterIntervalMin: 30 })), "23 08:00");
// 记餐：最近未来一餐；全过则明天早餐；未开启 null
const meal = { mealOn: true, breakfast: "08:00", lunch: "12:00", dinner: "18:30" };
assert.strictEqual(nextMealReminder(at(7, 0), { mealOn: false }), null);
assert.deepStrictEqual(nextMealReminder(at(7, 0), meal), { at: at(8, 0), label: "早餐" });
assert.deepStrictEqual(nextMealReminder(at(12, 0), meal), { at: at(18, 30), label: "晚餐" }); // 整点已过不重复
const nm = nextMealReminder(at(20, 0), meal);
assert.strictEqual(nm.label, "早餐"); assert.strictEqual(hm(nm.at), "24 08:00");
// 下一次文案
assert(reminderNextText({ ...water, ...meal }, at(10, 0)).includes("下一次喝水提醒约 今天 11:00"));
assert(reminderNextText({}, at(10, 0)).includes("提醒未开启"));
console.log("next time ok");

// 页面接线：目录项、子页、字段、按钮、桥调用
assert(html.includes(`onclick="openSettingsPage('reminders')"`), "menu reminders");
assert(html.includes(`id="settingsPage-reminders" class="settings-page hidden"`), "page reminders");
for (const id of ["remWaterOn", "remWaterInterval", "remWaterStart", "remWaterEnd",
                  "remMealOn", "remBreakfast", "remLunch", "remDinner",
                  "remMsg", "remNext", "remPermStatus"]) {
  assert.strictEqual((html.match(new RegExp(`id="${id}"`, "g")) || []).length, 1, "id once " + id);
}
for (const fn of ["saveReminders()", "requestReminderPermission()", "openReminderSettings()",
                  "testReminder()", "openExactAlarmSettings()"]) {
  assert(html.includes(`onclick="${fn}"`), "handler " + fn);
}
for (const call of ["AndroidBridge.saveReminders", "AndroidBridge.getReminderStatus",
                    "AndroidBridge.requestNotificationPermission",
                    "AndroidBridge.openNotificationSettings",
                    "AndroidBridge.openExactAlarmSettings", "AndroidBridge.testReminder",
                    "__reminderPermResult", "fillReminderSettings();pushReminders(readSettings().reminders)"]) {
  assert(script.includes(call), "bridge " + call);
}
assert(script.includes('const SETTINGS_PAGES=["sync","ai","goals","reminders","data","about"];'));
assert(html.includes('const APP_VERSION="2.2.0"'), "APP_VERSION 2.2.0");
assert(html.includes("v2.2.0"), "version label 2.2.0");
console.log("page wiring ok");

// 原生接线：权限、Receiver、调度与通知
const manifest = fs.readFileSync(__dirname + "/app/src/main/AndroidManifest.xml", "utf8");
assert(manifest.includes('android:versionCode="17"'));
assert(manifest.includes('android:versionName="2.2.0"'));
for (const perm of ["POST_NOTIFICATIONS", "RECEIVE_BOOT_COMPLETED", "SCHEDULE_EXACT_ALARM"]) {
  assert(manifest.includes("android.permission." + perm), "perm " + perm);
}
assert(manifest.includes(".ReminderReceiver"));
assert(manifest.includes("android.intent.action.BOOT_COMPLETED"));
const sched = fs.readFileSync(__dirname +
  "/app/src/main/java/com/luxu/nutrition/ReminderScheduler.java", "utf8");
for (const kw of ["setExactAndAllowWhileIdle", "setAndAllowWhileIdle", "canScheduleExactAlarms",
                  "nextWaterAt", "nextMealAt", "NotificationChannel", "showNotification",
                  "未变化不重置喝水计时"]) {
  assert(sched.includes(kw), "scheduler " + kw);
}
const recv = fs.readFileSync(__dirname +
  "/app/src/main/java/com/luxu/nutrition/ReminderReceiver.java", "utf8");
assert(recv.includes("ACTION_BOOT_COMPLETED") && recv.includes("scheduleAll"));
const main = fs.readFileSync(__dirname +
  "/app/src/main/java/com/luxu/nutrition/MainActivity.java", "utf8");
for (const kw of ["saveReminders", "getReminderStatus", "requestNotificationPermission",
                  "ACTION_APP_NOTIFICATION_SETTINGS", "ACTION_REQUEST_SCHEDULE_EXACT_ALARM",
                  "onRequestPermissionsResult", "__reminderPermResult", "testReminder"]) {
  assert(main.includes(kw), "main " + kw);
}
console.log("native wiring ok");
console.log("ALL PASS");
