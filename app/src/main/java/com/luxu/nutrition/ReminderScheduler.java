package com.luxu.nutrition;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import org.json.JSONObject;

import java.util.Calendar;

/** 喝水 / 记餐本地提醒：配置存 SharedPreferences，AlarmManager 排下一次，触发后自续排。 */
public class ReminderScheduler {
    public static final String PREFS = "nutrition_reminders";
    public static final String KEY_JSON = "config";
    public static final String CHANNEL = "nutrition_reminders";
    public static final String EXTRA_KIND = "kind"; // water / meal
    public static final String EXTRA_LABEL = "label";
    private static final int REQ_WATER = 2001;
    private static final int REQ_MEAL = 2002;

    public static void saveConfig(Context ctx, String json) {
        String value = json == null ? "{}" : json;
        SharedPreferences sp = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        if (value.equals(sp.getString(KEY_JSON, null))) return; // 未变化不重置喝水计时
        sp.edit().putString(KEY_JSON, value).apply();
        scheduleAll(ctx);
    }

    public static JSONObject loadConfig(Context ctx) {
        try {
            String s = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                    .getString(KEY_JSON, "{}");
            return new JSONObject(s == null ? "{}" : s);
        } catch (Exception e) {
            return new JSONObject();
        }
    }

    private static PendingIntent pending(Context ctx, int req, String kind, String label) {
        Intent i = new Intent(ctx, ReminderReceiver.class);
        i.putExtra(EXTRA_KIND, kind);
        i.putExtra(EXTRA_LABEL, label);
        return PendingIntent.getBroadcast(ctx, req, i,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static void cancel(Context ctx, int req, String kind) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am != null) am.cancel(pending(ctx, req, kind, ""));
    }

    private static void setAlarm(Context ctx, long atMs, PendingIntent pi) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        try {
            if (Build.VERSION.SDK_INT >= 31 && am.canScheduleExactAlarms()) {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, atMs, pi);
            } else {
                // 无精确闹钟权限时用非精确闹钟，系统可能延后几分钟，不强求权限
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, atMs, pi);
            }
        } catch (Exception e) {
            try { am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, atMs, pi); }
            catch (Exception ignored) { }
        }
    }

    static int parseMinutes(String hhmm, int fallback) {
        try {
            String[] p = hhmm.trim().split(":");
            int h = Integer.parseInt(p[0]), m = Integer.parseInt(p[1]);
            if (h < 0 || h > 23 || m < 0 || m > 59) return fallback;
            return h * 60 + m;
        } catch (Exception e) { return fallback; }
    }

    /** 下一次喝水提醒时间：now+间隔；落在提醒时段外则顺延到时段开始（当天或次日）。 */
    static long nextWaterAt(long nowMs, int intervalMin, int startMin, int endMin) {
        if (intervalMin < 15) intervalMin = 15;
        if (endMin <= startMin) endMin = startMin + 60;
        long next = nowMs + intervalMin * 60000L;
        Calendar c = Calendar.getInstance();
        c.setTimeInMillis(next);
        int mins = c.get(Calendar.HOUR_OF_DAY) * 60 + c.get(Calendar.MINUTE);
        if (mins < startMin) {
            c.set(Calendar.HOUR_OF_DAY, startMin / 60);
            c.set(Calendar.MINUTE, startMin % 60);
            c.set(Calendar.SECOND, 0); c.set(Calendar.MILLISECOND, 0);
            return c.getTimeInMillis();
        }
        if (mins >= endMin) {
            c.add(Calendar.DAY_OF_YEAR, 1);
            c.set(Calendar.HOUR_OF_DAY, startMin / 60);
            c.set(Calendar.MINUTE, startMin % 60);
            c.set(Calendar.SECOND, 0); c.set(Calendar.MILLISECOND, 0);
            return c.getTimeInMillis();
        }
        return next;
    }

    /** 下一次记餐提醒：三餐时间里最近的未来时刻，返回 {时间ms, 下标}。 */
    static long[] nextMealAt(long nowMs, int[] mealMins) {
        long best = Long.MAX_VALUE; int bestIdx = -1;
        for (int i = 0; i < mealMins.length; i++) {
            if (mealMins[i] < 0) continue;
            Calendar c = Calendar.getInstance();
            c.setTimeInMillis(nowMs);
            c.set(Calendar.HOUR_OF_DAY, mealMins[i] / 60);
            c.set(Calendar.MINUTE, mealMins[i] % 60);
            c.set(Calendar.SECOND, 0); c.set(Calendar.MILLISECOND, 0);
            long t = c.getTimeInMillis();
            if (t <= nowMs) t += 24L * 3600 * 1000;
            if (t < best) { best = t; bestIdx = i; }
        }
        return new long[]{best, bestIdx};
    }

    public static void scheduleAll(Context ctx) {
        JSONObject cfg = loadConfig(ctx);
        long now = System.currentTimeMillis();
        // 喝水
        cancel(ctx, REQ_WATER, "water");
        if (cfg.optBoolean("waterOn", false)) {
            int interval = cfg.optInt("waterIntervalMin", 60);
            int start = parseMinutes(cfg.optString("waterStart", "08:00"), 8 * 60);
            int end = parseMinutes(cfg.optString("waterEnd", "22:00"), 22 * 60);
            long at = nextWaterAt(now, interval, start, end);
            setAlarm(ctx, at, pending(ctx, REQ_WATER, "water", "喝水"));
        }
        // 记餐
        cancel(ctx, REQ_MEAL, "meal");
        if (cfg.optBoolean("mealOn", false)) {
            String[] labels = {"早餐", "午餐", "晚餐"};
            String[] keys = {"breakfast", "lunch", "dinner"};
            String[] defs = {"08:00", "12:00", "18:30"};
            int[] mins = new int[3];
            for (int i = 0; i < 3; i++) mins[i] = parseMinutes(cfg.optString(keys[i], defs[i]), -1);
            long[] nm = nextMealAt(now, mins);
            if (nm[1] >= 0) {
                setAlarm(ctx, nm[0], pending(ctx, REQ_MEAL, "meal", labels[(int) nm[1]]));
            }
        }
    }

    public static void showNotification(Context ctx, String kind, String label) {
        NotificationManager nm = (NotificationManager)
                ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel ch = new NotificationChannel(CHANNEL, "喝水记餐提醒",
                    NotificationManager.IMPORTANCE_DEFAULT);
            ch.setDescription("喝水间隔与记餐时间提醒");
            nm.createNotificationChannel(ch);
        }
        Intent open = new Intent(ctx, MainActivity.class);
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pi = PendingIntent.getActivity(ctx, 3000, open,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        String title, text;
        if ("water".equals(kind)) {
            title = "该喝水了";
            text = "喝一杯水，回来在「营养记录」里记上。";
        } else {
            title = "记一餐";
            text = (label == null || label.isEmpty() ? "这一餐" : label)
                    + "吃了什么？打开「营养记录」记上。";
        }
        Notification.Builder b = Build.VERSION.SDK_INT >= 26
                ? new Notification.Builder(ctx, CHANNEL)
                : new Notification.Builder(ctx);
        b.setSmallIcon(android.R.drawable.ic_dialog_info)
                .setContentTitle(title)
                .setContentText(text)
                .setAutoCancel(true)
                .setContentIntent(pi);
        try {
            nm.notify("water".equals(kind) ? 4001 : 4002, b.build());
        } catch (Exception ignored) { }
    }
}
