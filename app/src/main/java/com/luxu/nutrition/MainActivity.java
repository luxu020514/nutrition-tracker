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
import android.provider.Settings;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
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
        public String getVersionName() {
            try {
                return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
            } catch (Exception e) { return ""; }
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
