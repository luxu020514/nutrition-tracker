package com.luxu.nutrition;

import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import android.os.Build;
import android.util.Base64;
import android.provider.Settings;
import android.app.AlarmManager;
import android.app.NotificationManager;
import android.content.pm.PackageManager;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.ByteArrayOutputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Iterator;
import org.json.JSONObject;
import java.net.HttpURLConnection;
import java.net.URL;

public class MainActivity extends Activity {
    private WebView webView;
    private ValueCallback<Uri[]> fileCallback;
    private static final int FILE_REQ = 1001;
    private File pendingInstall;

    public class Bridge {
        @JavascriptInterface
        public void copyText(String text) {
            ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
            if (cm != null) {
                cm.setPrimaryClip(ClipData.newPlainText("nutrition", text));
            }
            runOnUiThread(() -> Toast.makeText(MainActivity.this, "已复制", Toast.LENGTH_SHORT).show());
        }

        @JavascriptInterface
        public void updateWidget(String json) {
            try {
                getSharedPreferences(NutritionWidgetProvider.PREFS, Context.MODE_PRIVATE)
                        .edit().putString(NutritionWidgetProvider.KEY_JSON, json).apply();
                NutritionWidgetProvider.refreshAll(MainActivity.this);
            } catch (Exception ignored) {
            }
        }


        @JavascriptInterface
        public void saveReminders(String json) {
            try { ReminderScheduler.saveConfig(MainActivity.this, json); } catch (Exception ignored) { }
        }

        @JavascriptInterface
        public String getReminderStatus() {
            boolean notif = true;
            if (Build.VERSION.SDK_INT >= 33) {
                notif = checkSelfPermission("android.permission.POST_NOTIFICATIONS")
                        == PackageManager.PERMISSION_GRANTED;
            } else {
                NotificationManager nm = (NotificationManager)
                        getSystemService(Context.NOTIFICATION_SERVICE);
                notif = nm == null || nm.areNotificationsEnabled();
            }
            boolean exact = true;
            if (Build.VERSION.SDK_INT >= 31) {
                AlarmManager am = (AlarmManager) getSystemService(Context.ALARM_SERVICE);
                exact = am != null && am.canScheduleExactAlarms();
            }
            return "{\"sdk\":" + Build.VERSION.SDK_INT
                    + ",\"notifGranted\":" + notif
                    + ",\"exactAllowed\":" + exact + "}";
        }

        @JavascriptInterface
        public void requestNotificationPermission() {
            if (Build.VERSION.SDK_INT >= 33) {
                runOnUiThread(() -> requestPermissions(
                        new String[]{"android.permission.POST_NOTIFICATIONS"}, 1002));
            }
        }

        @JavascriptInterface
        public void openNotificationSettings() {
            runOnUiThread(() -> {
                try {
                    Intent i = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
                    i.putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName());
                    startActivity(i);
                } catch (Exception e) { openAppSettings(); }
            });
        }

        @JavascriptInterface
        public void openExactAlarmSettings() {
            runOnUiThread(() -> {
                try {
                    if (Build.VERSION.SDK_INT >= 31) {
                        Intent i = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,
                                Uri.parse("package:" + getPackageName()));
                        startActivity(i);
                    }
                } catch (Exception e) { openAppSettings(); }
            });
        }

        @JavascriptInterface
        public void openAppSettings() {
            runOnUiThread(() -> {
                try {
                    Intent i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                            Uri.parse("package:" + getPackageName()));
                    startActivity(i);
                } catch (Exception ignored) { }
            });
        }

        @JavascriptInterface
        public void testReminder() {
            ReminderScheduler.showNotification(MainActivity.this, "water", "喝水");
        }

        @JavascriptInterface
        public String getVersionName() {
            try {
                return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
            } catch (Exception e) { return ""; }
        }


        @JavascriptInterface
        public void shareImage(String base64, String fileName) {
            new Thread(() -> {
                try {
                    File dir = new File(getCacheDir(), "share");
                    if (!dir.exists()) dir.mkdirs();
                    String safe = fileName == null ? "nutrition-weekly.png"
                            : fileName.replaceAll("[^A-Za-z0-9._-]", "_");
                    if (!safe.toLowerCase().endsWith(".png")) safe += ".png";
                    File out = new File(dir, safe);
                    byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
                    try (FileOutputStream fos = new FileOutputStream(out)) { fos.write(bytes); }
                    runOnUiThread(() -> {
                        try {
                            Uri uri = ApkProvider.uriFor(out);
                            Intent i = new Intent(Intent.ACTION_SEND);
                            i.setType("image/png");
                            i.putExtra(Intent.EXTRA_STREAM, uri);
                            i.putExtra(Intent.EXTRA_TEXT, "营养记录周报");
                            i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                            startActivity(Intent.createChooser(i, "分享周报图"));
                        } catch (Exception e) {
                            Toast.makeText(MainActivity.this, "分享失败：" + e.getMessage(), Toast.LENGTH_LONG).show();
                        }
                    });
                } catch (Exception e) {
                    runOnUiThread(() -> Toast.makeText(MainActivity.this,
                            "生成分享图失败：" + e.getMessage(), Toast.LENGTH_LONG).show());
                }
            }).start();
        }


        @JavascriptInterface
        public void shareTextFile(String text, String fileName, String mimeType) {
            new Thread(() -> {
                try {
                    File dir = new File(getCacheDir(), "share");
                    if (!dir.exists()) dir.mkdirs();
                    String safe = fileName == null ? "nutrition.csv"
                            : fileName.replaceAll("[^A-Za-z0-9._-]", "_");
                    if (!safe.toLowerCase().endsWith(".csv")) safe += ".csv";
                    File out = new File(dir, safe);
                    try (FileOutputStream fos = new FileOutputStream(out)) {
                        fos.write((text == null ? "" : text).getBytes(StandardCharsets.UTF_8));
                    }
                    String mime = "text/csv".equals(mimeType) ? "text/csv" : "text/plain";
                    final String subject = safe;
                    runOnUiThread(() -> {
                        try {
                            Uri uri = ApkProvider.uriFor(out);
                            Intent i = new Intent(Intent.ACTION_SEND);
                            i.setType(mime);
                            i.putExtra(Intent.EXTRA_STREAM, uri);
                            i.putExtra(Intent.EXTRA_SUBJECT, subject);
                            i.putExtra(Intent.EXTRA_TEXT, "营养记录 CSV 导出");
                            i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                            startActivity(Intent.createChooser(i, "分享 CSV"));
                        } catch (Exception e) {
                            Toast.makeText(MainActivity.this, "分享失败：" + e.getMessage(), Toast.LENGTH_LONG).show();
                        }
                    });
                } catch (Exception e) {
                    runOnUiThread(() -> Toast.makeText(MainActivity.this,
                            "生成 CSV 失败：" + e.getMessage(), Toast.LENGTH_LONG).show());
                }
            }).start();
        }

        @JavascriptInterface
        public void httpRequest(String requestId, String method, String url,
                                String headersJson, String body) {
            new Thread(() -> {
                HttpURLConnection conn = null;
                try {
                    String verb = method == null ? "GET" : method.trim().toUpperCase();
                    if (!"GET".equals(verb) && !"POST".equals(verb)) {
                        throw new Exception("不支持的请求方法：" + verb);
                    }
                    URL target = new URL(url);
                    String protocol = target.getProtocol();
                    if (!"https".equalsIgnoreCase(protocol) && !"http".equalsIgnoreCase(protocol)) {
                        throw new Exception("只支持 http/https 地址");
                    }
                    conn = (HttpURLConnection) target.openConnection();
                    conn.setRequestMethod(verb);
                    conn.setInstanceFollowRedirects(true);
                    conn.setConnectTimeout(15000);
                    conn.setReadTimeout(120000);
                    conn.setUseCaches(false);
                    conn.setRequestProperty("User-Agent", "nutrition-tracker-android");
                    if (headersJson != null && !headersJson.trim().isEmpty()) {
                        JSONObject headers = new JSONObject(headersJson);
                        Iterator<String> keys = headers.keys();
                        while (keys.hasNext()) {
                            String name = keys.next();
                            if ("Authorization".equalsIgnoreCase(name)
                                    || "Accept".equalsIgnoreCase(name)
                                    || "Content-Type".equalsIgnoreCase(name)) {
                                conn.setRequestProperty(name, headers.optString(name, ""));
                            }
                        }
                    }
                    if ("POST".equals(verb)) {
                        byte[] payload = (body == null ? "" : body)
                                .getBytes(StandardCharsets.UTF_8);
                        conn.setDoOutput(true);
                        conn.setFixedLengthStreamingMode(payload.length);
                        try (OutputStream out = conn.getOutputStream()) {
                            out.write(payload);
                        }
                    }
                    int status = conn.getResponseCode();
                    InputStream in = status >= 400 ? conn.getErrorStream() : conn.getInputStream();
                    String responseBody = "";
                    if (in != null) {
                        try (InputStream input = in;
                             ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                            byte[] buf = new byte[8192];
                            int n;
                            while ((n = input.read(buf)) > 0) {
                                if (out.size() + n > 10 * 1024 * 1024) {
                                    throw new Exception("接口返回内容过大");
                                }
                                out.write(buf, 0, n);
                            }
                            responseBody = new String(out.toByteArray(), StandardCharsets.UTF_8);
                        }
                    }
                    JSONObject result = new JSONObject();
                    result.put("status", status);
                    result.put("body", responseBody);
                    jsHttpCallback(requestId, result.toString());
                } catch (Exception e) {
                    try {
                        JSONObject result = new JSONObject();
                        String message = e.getMessage();
                        result.put("error", message == null || message.isEmpty()
                                ? e.getClass().getSimpleName() : message);
                        jsHttpCallback(requestId, result.toString());
                    } catch (Exception ignored) {
                    }
                } finally {
                    if (conn != null) conn.disconnect();
                }
            }).start();
        }

        @JavascriptInterface
        public void downloadAndInstall(String url, String fileName) {
            new Thread(() -> {
                try {
                    File dir = new File(getCacheDir(), "updates");
                    if (!dir.exists()) dir.mkdirs();
                    String safe = fileName == null ? "update.apk"
                            : fileName.replaceAll("[^A-Za-z0-9._-]", "_");
                    if (!safe.toLowerCase().endsWith(".apk")) safe += ".apk";
                    File out = new File(dir, safe);
                    HttpURLConnection conn = (HttpURLConnection) new URL(url).openConnection();
                    conn.setInstanceFollowRedirects(true);
                    conn.setConnectTimeout(15000);
                    conn.setReadTimeout(60000);
                    conn.setRequestProperty("User-Agent", "nutrition-tracker-updater");
                    int code = conn.getResponseCode();
                    if (code < 200 || code >= 300) throw new Exception("HTTP " + code);
                    long total = conn.getContentLengthLong();
                    try (InputStream in = conn.getInputStream();
                         FileOutputStream fos = new FileOutputStream(out)) {
                        byte[] buf = new byte[8192];
                        long done = 0; int n; int lastPct = -1;
                        while ((n = in.read(buf)) > 0) {
                            fos.write(buf, 0, n); done += n;
                            if (total > 0) {
                                int pct = (int) (done * 100 / total);
                                if (pct != lastPct) { lastPct = pct; jsCallback("__updateProgress", pct); }
                            }
                        }
                    }
                    runOnUiThread(() -> installApk(out));
                } catch (Exception e) {
                    jsCallback("__updateError", String.valueOf(e.getMessage()));
                }
            }).start();
        }
    }

    private void jsCallback(String fn, Object arg) {
        String v = arg instanceof Number ? String.valueOf(arg)
                : "'" + String.valueOf(arg).replace("\\", "\\\\").replace("'", "\\'") + "'";
        runOnUiThread(() -> { if (webView != null) webView.evaluateJavascript(
                "window." + fn + "&&window." + fn + "(" + v + ")", null); });
    }


    private void jsHttpCallback(String requestId, String json) {
        String script = "window.__nativeHttpResult&&window.__nativeHttpResult("
                + JSONObject.quote(requestId == null ? "" : requestId) + ","
                + JSONObject.quote(json == null ? "{}" : json) + ")";
        runOnUiThread(() -> { if (webView != null) webView.evaluateJavascript(script, null); });
    }

    private void installApk(File apk) {
        if (Build.VERSION.SDK_INT >= 26 && !getPackageManager().canRequestPackageInstalls()) {
            pendingInstall = apk;
            Toast.makeText(this, "请允许「营养记录」安装未知应用，返回后自动继续安装", Toast.LENGTH_LONG).show();
            try {
                Intent i = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:" + getPackageName()));
                startActivity(i);
            } catch (Exception e) { jsCallback("__updateError", "无法打开未知来源授权设置"); }
            return;
        }
        try {
            Uri uri = ApkProvider.uriFor(apk);
            Intent i = new Intent(Intent.ACTION_VIEW);
            i.setDataAndType(uri, "application/vnd.android.package-archive");
            i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            grantUriPermission("com.android.packageinstaller", uri, Intent.FLAG_GRANT_READ_URI_PERMISSION);
            startActivity(i);
            jsCallback("__updateProgress", 100);
        } catch (Exception e) { jsCallback("__updateError", "拉起安装失败：" + e.getMessage()); }
    }

    @Override protected void onResume() {
        super.onResume();
        if (pendingInstall != null && pendingInstall.isFile()
                && (Build.VERSION.SDK_INT < 26 || getPackageManager().canRequestPackageInstalls())) {
            File f = pendingInstall; pendingInstall = null; installApk(f);
        }
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        webView = new WebView(this);
        webView.setLayoutParams(new android.view.ViewGroup.LayoutParams(
                android.view.ViewGroup.LayoutParams.MATCH_PARENT,
                android.view.ViewGroup.LayoutParams.MATCH_PARENT));
        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        webView.addJavascriptInterface(new Bridge(), "AndroidBridge");
        webView.setWebViewClient(new WebViewClient());
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                             FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = callback;
                Intent intent = params.createIntent();
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                try {
                    startActivityForResult(intent, FILE_REQ);
                } catch (Exception e) {
                    fileCallback = null;
                    return false;
                }
                return true;
            }
        });
        setContentView(webView);
        webView.loadUrl("file:///android_asset/index.html");
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == 1002) {
            boolean granted = grantResults.length > 0
                    && grantResults[0] == PackageManager.PERMISSION_GRANTED;
            jsCallback("__reminderPermResult", granted ? 1 : 0);
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == FILE_REQ && fileCallback != null) {
            Uri[] result = null;
            if (resultCode == RESULT_OK && data != null && data.getData() != null) {
                result = new Uri[]{data.getData()};
            }
            fileCallback.onReceiveValue(result);
            fileCallback = null;
        }
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }
}
