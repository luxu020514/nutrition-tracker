package com.luxu.nutrition;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;

import java.io.File;
import java.io.FileNotFoundException;

/**
 * 零依赖 FileProvider 等价实现：仅暴露 cache/updates 下下载好的 APK
 * 与 cache/share 下生成的周报 PNG、导出 CSV，供系统安装器/分享目标临时读取。
 */
public class ApkProvider extends ContentProvider {
    public static final String AUTHORITY = "com.luxu.nutrition.fileprovider";

    public static Uri uriFor(File file) {
        return new Uri.Builder().scheme("content").authority(AUTHORITY)
                .appendPath(file.getName()).build();
    }

    private File fileFor(Uri uri) throws FileNotFoundException {
        String name = uri.getLastPathSegment();
        String lower = name == null ? "" : name.toLowerCase();
        boolean apk = lower.endsWith(".apk");
        boolean png = lower.endsWith(".png");
        boolean csv = lower.endsWith(".csv");
        if (name == null || name.contains("/") || name.contains("..") || (!apk && !png && !csv)) {
            throw new FileNotFoundException("bad uri");
        }
        File dir = new File(getContext().getCacheDir(), apk ? "updates" : "share");
        File f = new File(dir, name);
        try {
            if (!f.getCanonicalPath().startsWith(dir.getCanonicalPath())) {
                throw new FileNotFoundException("bad path");
            }
        } catch (java.io.IOException e) {
            throw new FileNotFoundException("bad path");
        }
        if (!f.isFile()) throw new FileNotFoundException(name);
        return f;
    }

    @Override public boolean onCreate() { return true; }

    @Override
    public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        if (!"r".equals(mode)) throw new FileNotFoundException("read only");
        return ParcelFileDescriptor.open(fileFor(uri), ParcelFileDescriptor.MODE_READ_ONLY);
    }

    @Override
    public Cursor query(Uri uri, String[] projection, String selection,
                        String[] selectionArgs, String sortOrder) {
        MatrixCursor c = new MatrixCursor(
                new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE});
        try {
            File f = fileFor(uri);
            c.addRow(new Object[]{f.getName(), f.length()});
        } catch (FileNotFoundException ignored) { }
        return c;
    }

    @Override public String getType(Uri uri) {
        String name = uri.getLastPathSegment();
        if (name != null && name.toLowerCase().endsWith(".png")) return "image/png";
        if (name != null && name.toLowerCase().endsWith(".csv")) return "text/csv";
        return "application/vnd.android.package-archive";
    }
    @Override public Uri insert(Uri uri, ContentValues values) { return null; }
    @Override public int delete(Uri uri, String s, String[] a) { return 0; }
    @Override public int update(Uri uri, ContentValues v, String s, String[] a) { return 0; }
}
