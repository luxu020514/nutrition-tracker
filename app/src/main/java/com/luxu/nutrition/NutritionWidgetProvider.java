package com.luxu.nutrition;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.widget.RemoteViews;

import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/** 桌面小组件：今日热量 / 蛋白质 / 水与目标进度，点开 App。 */
public class NutritionWidgetProvider extends AppWidgetProvider {
    public static final String PREFS = "nutrition_widget";
    public static final String KEY_JSON = "summary_json";

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] appWidgetIds) {
        for (int id : appWidgetIds) {
            manager.updateAppWidget(id, buildViews(context));
        }
    }

    /** App 内数据变化时由 Bridge 调用，立即刷新全部小组件。 */
    public static void refreshAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(
                new ComponentName(context, NutritionWidgetProvider.class));
        for (int id : ids) {
            manager.updateAppWidget(id, buildViews(context));
        }
    }

    static RemoteViews buildViews(Context context) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_nutrition);
        double kcal = 0, protein = 0, water = 0;
        double kcalGoal = 0, proteinGoal = 0, waterGoal = 0;
        try {
            SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            String json = prefs.getString(KEY_JSON, "");
            if (json != null && !json.isEmpty()) {
                JSONObject o = new JSONObject(json);
                kcalGoal = o.optDouble("kcalGoal", 0);
                proteinGoal = o.optDouble("proteinGoal", 0);
                waterGoal = o.optDouble("waterGoal", 0);
                String today = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
                // 跨天后旧汇总作废，显示 0，目标保留；打开 App 后自动刷新为今日数据
                if (today.equals(o.optString("date", ""))) {
                    kcal = o.optDouble("kcal", 0);
                    protein = o.optDouble("protein_g", 0);
                    water = o.optDouble("water_ml", 0);
                }
            }
        } catch (Exception ignored) {
        }
        views.setTextViewText(R.id.widgetKcal, line("热量", kcal, kcalGoal, "千卡"));
        views.setTextViewText(R.id.widgetProtein, line("蛋白质", protein, proteinGoal, "克"));
        views.setTextViewText(R.id.widgetWater, line("水", water, waterGoal, "毫升"));
        views.setProgressBar(R.id.widgetKcalBar, 100, pct(kcal, kcalGoal), false);
        views.setProgressBar(R.id.widgetProteinBar, 100, pct(protein, proteinGoal), false);
        views.setProgressBar(R.id.widgetWaterBar, 100, pct(water, waterGoal), false);

        Intent open = new Intent(context, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pi = PendingIntent.getActivity(context, 0, open,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        views.setOnClickPendingIntent(R.id.widgetRoot, pi);
        return views;
    }

    static String line(String label, double current, double goal, String unit) {
        if (goal > 0) {
            return label + " " + fmt(current) + " / " + fmt(goal) + " " + unit
                    + " · " + pct(current, goal) + "%";
        }
        return label + " " + fmt(current) + " " + unit;
    }

    static int pct(double current, double goal) {
        if (goal <= 0) return 0;
        int p = (int) Math.round(current * 100.0 / goal);
        if (p < 0) return 0;
        return Math.min(p, 100);
    }

    static String fmt(double v) {
        if (v == Math.floor(v)) return String.valueOf((long) v);
        return String.valueOf(Math.round(v * 100.0) / 100.0);
    }
}
