package km.pointage.rh;

import android.app.Activity;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Bundle;
import android.util.Base64;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;

import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;

/** Coque Android : affiche l'interface (assets/index.html) et stocke les données dans SQLite. */
public class MainActivity extends Activity {
    private static final int REQ_SAVE = 1, REQ_OPEN = 2, REQ_PHOTO = 3;

    private WebView web;
    private Db db;
    private volatile String pendingText;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (state != null) pendingText = state.getString("pendingText");
        db = new Db(this);
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setAllowContentAccess(false);
        s.setTextZoom(100);
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, String url) {
                return true; // jamais de navigation hors de l'application
            }
        });
        web.addJavascriptInterface(new Bridge(), "Native");
        setContentView(web);
        web.loadUrl("file:///android_asset/index.html");
    }

    @Override
    public void onBackPressed() {
        web.evaluateJavascript("window.onBack && window.onBack()", null);
    }

    @Override
    protected void onDestroy() {
        web.destroy();
        db.close();
        super.onDestroy();
    }

    private void reply(final String event, final String value) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                String v = value == null ? "null" : JSONObject.quote(value);
                web.evaluateJavascript("window.onNative(" + JSONObject.quote(event) + "," + v + ")", null);
            }
        });
    }

    private void launch(final Intent i, final int req, final String event) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                try {
                    startActivityForResult(i, req);
                } catch (Exception e) {
                    reply(event, "ERR");
                }
            }
        });
    }

    @Override
    protected void onActivityResult(int req, int result, Intent data) {
        super.onActivityResult(req, result, data);
        String event = req == REQ_SAVE ? "saved" : req == REQ_OPEN ? "opened" : "photo";
        if (result != RESULT_OK || data == null) {
            reply(event, null);
            return;
        }
        try {
            if (req == REQ_SAVE) {
                OutputStream out = getContentResolver().openOutputStream(data.getData(), "w");
                try {
                    out.write(pendingText.getBytes("UTF-8"));
                } finally {
                    out.close();
                }
                pendingText = null;
                reply(event, "OK");
            } else if (req == REQ_OPEN) {
                Uri uri = data.getData();
                InputStream in = getContentResolver().openInputStream(uri);
                ByteArrayOutputStream buf = new ByteArrayOutputStream();
                try {
                    byte[] b = new byte[16384];
                    int n;
                    while ((n = in.read(b)) > 0) buf.write(b, 0, n);
                } finally {
                    in.close();
                }
                reply(event, buf.toString("UTF-8"));
            } else {
                Bitmap bmp = data.getExtras() == null ? null : (Bitmap) data.getExtras().get("data");
                if (bmp == null) {
                    reply(event, "ERR");
                    return;
                }
                ByteArrayOutputStream buf = new ByteArrayOutputStream();
                bmp.compress(Bitmap.CompressFormat.JPEG, 85, buf);
                reply(event, "data:image/jpeg;base64," + Base64.encodeToString(buf.toByteArray(), Base64.NO_WRAP));
            }
        } catch (Exception e) {
            reply(event, "ERR");
        }
    }

    /** Méthodes appelées par l'interface. */
    private class Bridge {
        @JavascriptInterface
        public String loadAll() throws Exception {
            JSONArray out = new JSONArray();
            Cursor c = db.getReadableDatabase().rawQuery("SELECT coll,id,json FROM docs", null);
            try {
                while (c.moveToNext()) {
                    out.put(new JSONArray().put(c.getString(0)).put(c.getString(1)).put(c.getString(2)));
                }
            } finally {
                c.close();
            }
            return out.toString();
        }

        @JavascriptInterface
        public boolean put(String coll, String id, String json) {
            try {
                put(db.getWritableDatabase(), coll, id, json);
                return true;
            } catch (Exception e) {
                return false;
            }
        }

        private void put(SQLiteDatabase d, String coll, String id, String json) {
            ContentValues v = new ContentValues();
            v.put("coll", coll);
            v.put("id", id);
            v.put("json", json);
            d.insertWithOnConflict("docs", null, v, SQLiteDatabase.CONFLICT_REPLACE);
            // insertWithOnConflict renvoie -1 en silence si l'écriture échoue : on vérifie.
            Cursor c = d.rawQuery("SELECT 1 FROM docs WHERE coll=? AND id=? AND json=?", new String[]{coll, id, json});
            try {
                if (!c.moveToFirst()) throw new IllegalStateException("write failed");
            } finally {
                c.close();
            }
        }

        @JavascriptInterface
        public boolean del(String coll, String id) {
            try {
                db.getWritableDatabase().delete("docs", "coll=? AND id=?", new String[]{coll, id});
                return true;
            } catch (Exception e) {
                return false;
            }
        }

        /** Restauration : tout ou rien. Le code du responsable (coll "secret") est conservé. */
        @JavascriptInterface
        public boolean replaceAll(String docs) {
            SQLiteDatabase d = db.getWritableDatabase();
            d.beginTransaction();
            try {
                JSONArray a = new JSONArray(docs);
                d.delete("docs", "coll NOT IN ('secret','licence')", null);
                for (int i = 0; i < a.length(); i++) {
                    JSONArray r = a.getJSONArray(i);
                    put(d, r.getString(0), r.getString(1), r.getString(2));
                }
                d.setTransactionSuccessful();
                return true;
            } catch (Exception e) {
                return false;
            } finally {
                d.endTransaction();
            }
        }

        @JavascriptInterface
        public String hashPin(String pin, String salt) throws Exception {
            PBEKeySpec spec = new PBEKeySpec(pin.toCharArray(), salt.getBytes("UTF-8"), 60000, 160);
            byte[] h = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA1").generateSecret(spec).getEncoded();
            return Base64.encodeToString(h, Base64.NO_WRAP);
        }

        @JavascriptInterface
        public void saveFile(String name, String mime, String text) {
            pendingText = text;
            Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
            i.addCategory(Intent.CATEGORY_OPENABLE);
            i.setType(mime);
            i.putExtra(Intent.EXTRA_TITLE, name);
            launch(i, REQ_SAVE, "saved");
        }

        @JavascriptInterface
        public void openFile() {
            Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
            i.addCategory(Intent.CATEGORY_OPENABLE);
            i.setType("*/*");
            launch(i, REQ_OPEN, "opened");
        }

        @JavascriptInterface
        public void takePhoto() {
            launch(new Intent("android.media.action.IMAGE_CAPTURE"), REQ_PHOTO, "photo");
        }

        @JavascriptInterface
        public void fullscreen(final boolean on) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    getWindow().getDecorView().setSystemUiVisibility(on
                            ? View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN
                              | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                            : View.SYSTEM_UI_FLAG_VISIBLE);
                }
            });
        }
    }

    private static class Db extends SQLiteOpenHelper {
        Db(Context c) {
            super(c, "pointage.db", null, 1);
        }

        @Override
        public void onCreate(SQLiteDatabase d) {
            d.execSQL("CREATE TABLE docs(coll TEXT NOT NULL,id TEXT NOT NULL,json TEXT NOT NULL,PRIMARY KEY(coll,id))");
        }

        @Override
        public void onUpgrade(SQLiteDatabase d, int a, int b) {
        }
    }
}
