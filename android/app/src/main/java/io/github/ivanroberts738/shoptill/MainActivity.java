package io.github.ivanroberts738.shoptill;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothSocket;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.provider.Settings;
import android.util.Base64;
import android.util.Log;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.webkit.WebViewAssetLoader;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONObject;

/** Shows the Shop Till web app from files inside the APK and gives it printing, saving and sharing. */
public class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String START = "https://" + HOST + "/assets/www/index.html";
    private static final UUID SERIAL = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB");
    private static final int ASK_CAMERA = 1, ASK_BLUETOOTH = 2, PICK_FILE = 3, SAVE_FILE = 4, ASK_NOTIFY = 5;

    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private WebView web;
    private PermissionRequest cameraRequest;
    private ValueCallback<Uri[]> fileCallback;
    private String bluetoothCall, notifyCall, saveCall, saveText;
    private volatile String openTarget = "";

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.page));
        setContentView(web);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMediaPlaybackRequiresUserGesture(false);

        final WebViewAssetLoader files = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this)).build();
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                return files.shouldInterceptRequest(r.getUrl());
            }

            // Only the app's own pages may open here, because they can reach the printer and files.
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                return !HOST.equals(r.getUrl().getHost());
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(PermissionRequest request) {
                boolean camera = false;
                for (String x : request.getResources()) camera |= PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(x);
                if (!camera || !HOST.equals(request.getOrigin().getHost())) { request.deny(); return; }
                if (has(Manifest.permission.CAMERA)) { allowCamera(request); return; }
                cameraRequest = request;
                requestPermissions(new String[] {Manifest.permission.CAMERA}, ASK_CAMERA);
            }

            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> callback, FileChooserParams p) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = callback;
                try {
                    startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT)
                            .addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"), PICK_FILE);
                } catch (RuntimeException e) {
                    fileCallback = null;
                    return false;
                }
                return true;
            }

            @Override
            public boolean onConsoleMessage(ConsoleMessage m) {
                Log.println(m.messageLevel() == ConsoleMessage.MessageLevel.ERROR ? Log.ERROR : Log.INFO, "ShopTill", m.message());
                return true;
            }
        });
        web.addJavascriptInterface(new Bridge(), "ShopNative");
        web.loadUrl(START);

        Notifier.makeChannels(this);
        Alarms.schedule(this);
        if (state == null && (getIntent().getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) == 0) readTarget(getIntent());
        if (System.currentTimeMillis() - Notifier.prefs(this).getLong("checked", 0) > 20L * 3600 * 1000)
            worker.execute(() -> Notifier.checkUpdate(getApplicationContext()));
    }

    private void readTarget(Intent i) {
        String t = i.getStringExtra(Notifier.OPEN);
        openTarget = t == null ? "" : t;
    }

    /** A notification was tapped while the app was already open. */
    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        readTarget(i);
        web.evaluateJavascript("window.nativeWake&&nativeWake()", null);
    }

    private boolean has(String permission) {
        return checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED;
    }

    private static void allowCamera(PermissionRequest r) {
        r.grant(new String[] {PermissionRequest.RESOURCE_VIDEO_CAPTURE});
    }

    /** Gives the page the result of a call it made earlier. */
    private void done(String id, boolean ok, String value) {
        String js = "nativeDone(" + JSONObject.quote(id) + "," + ok + "," + JSONObject.quote(value) + ")";
        runOnUiThread(() -> { if (!isDestroyed()) web.evaluateJavascript(js, null); });
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] names, int[] results) {
        boolean ok = results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED;
        if (code == ASK_CAMERA && cameraRequest != null) {
            if (ok) allowCamera(cameraRequest); else cameraRequest.deny();
            cameraRequest = null;
        } else if (code == ASK_NOTIFY && notifyCall != null) {
            done(notifyCall, true, ok ? "on" : "off");
            notifyCall = null;
        } else if (code == ASK_BLUETOOTH && bluetoothCall != null) {
            String id = bluetoothCall;
            bluetoothCall = null;
            if (ok) sendPrinters(id);
            else done(id, false, "Allow Nearby devices for Shop Till in your phone settings, then try again.");
        }
    }

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
        if (code == PICK_FILE && fileCallback != null) {
            fileCallback.onReceiveValue(uri == null ? null : new Uri[] {uri});
            fileCallback = null;
        } else if (code == SAVE_FILE && saveCall != null) {
            String id = saveCall, text = saveText;
            saveCall = saveText = null;
            if (uri == null) { done(id, true, ""); return; }
            worker.execute(() -> {
                try (OutputStream out = getContentResolver().openOutputStream(uri, "wt")) {
                    if (out == null) throw new IOException();
                    out.write(text.getBytes(StandardCharsets.UTF_8));
                    out.flush();
                } catch (IOException | RuntimeException e) {
                    done(id, false, "The file could not be saved there. Choose another place.");
                    return;
                }
                done(id, true, "saved");
            });
        }
    }

    @Override
    public void onBackPressed() {
        web.evaluateJavascript("window.appBack?appBack():false", r -> { if (!"true".equals(r)) moveTaskToBack(true); });
    }

    @Override
    protected void onDestroy() {
        worker.shutdown();
        web.destroy();
        super.onDestroy();
    }

    private BluetoothAdapter bluetooth() {
        BluetoothManager m = getSystemService(BluetoothManager.class);
        return m == null ? null : m.getAdapter();
    }

    @SuppressLint("MissingPermission")
    private void sendPrinters(String id) {
        try {
            BluetoothAdapter a = bluetooth();
            if (a == null) { done(id, false, "This phone has no Bluetooth."); return; }
            if (!a.isEnabled()) { done(id, false, "Turn on Bluetooth, then try again."); return; }
            JSONArray list = new JSONArray();
            for (BluetoothDevice d : a.getBondedDevices()) {
                JSONObject o = new JSONObject();
                o.put("name", d.getName() == null ? d.getAddress() : d.getName());
                o.put("address", d.getAddress());
                list.put(o);
            }
            done(id, true, list.toString());
        } catch (Exception e) {
            done(id, false, "Could not read the paired Bluetooth devices.");
        }
    }

    @SuppressLint("MissingPermission")
    private void print(String id, String address, byte[] bytes) {
        try {
            BluetoothAdapter a = bluetooth();
            if (a == null || !a.isEnabled()) { done(id, false, "Turn on Bluetooth, then print again."); return; }
            BluetoothDevice d = a.getRemoteDevice(address);
            BluetoothSocket socket = d.createRfcommSocketToServiceRecord(SERIAL);
            try {
                socket.connect();
            } catch (IOException first) {
                // Some low-cost printers only accept the simpler kind of connection.
                close(socket);
                socket = d.createInsecureRfcommSocketToServiceRecord(SERIAL);
                try {
                    socket.connect();
                } catch (IOException second) {
                    close(socket);
                    done(id, false, "Could not connect to the printer. Check it is on, nearby and paired.");
                    return;
                }
            }
            try {
                OutputStream out = socket.getOutputStream();
                for (int i = 0; i < bytes.length; i += 256) {
                    out.write(bytes, i, Math.min(256, bytes.length - i));
                    out.flush();
                    Thread.sleep(40);
                }
                Thread.sleep(600); // let the printer empty its memory before the link closes
            } finally {
                close(socket);
            }
            done(id, true, "");
        } catch (Exception e) {
            done(id, false, "The printer stopped responding. Check paper and power, then print again.");
        }
    }

    private static void close(BluetoothSocket s) {
        try { s.close(); } catch (IOException ignored) { }
    }

    /** What the web page can call. */
    private class Bridge {
        /** Matches the bars at the top and bottom of the phone to the chosen theme. */
        @JavascriptInterface
        public void barColor(String hex) {
            runOnUiThread(() -> {
                try {
                    int c = Color.parseColor(hex);
                    getWindow().setStatusBarColor(c);
                    getWindow().setNavigationBarColor(c);
                } catch (IllegalArgumentException ignored) { }
            });
        }

        /** Keeps the totals and choices that notifications need while the app is closed. */
        @JavascriptInterface
        public void sync(String json) {
            Notifier.prefs(MainActivity.this).edit().putString("state", json).apply();
            Alarms.schedule(getApplicationContext());
        }

        @JavascriptInterface
        public void notify(String channel, int number, String title, String text, String target) {
            Notifier.show(getApplicationContext(), channel, number, title, text, target);
        }

        @JavascriptInterface
        public String notifyState() {
            return Notifier.allowed(MainActivity.this) ? "on" : "off";
        }

        @JavascriptInterface
        public void askNotify(String id) {
            runOnUiThread(() -> {
                if (Build.VERSION.SDK_INT >= 33 && !has(Manifest.permission.POST_NOTIFICATIONS)) {
                    notifyCall = id;
                    requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, ASK_NOTIFY);
                } else {
                    done(id, true, notifyState());
                }
            });
        }

        @JavascriptInterface
        public void notifySettings() {
            Intent i = Build.VERSION.SDK_INT >= 26
                    ? new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName())
                    : new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName()));
            runOnUiThread(() -> startActivity(i));
        }

        @JavascriptInterface
        public String takeInbox() {
            return Notifier.takeInbox(getApplicationContext());
        }

        @JavascriptInterface
        public String takeOpen() {
            String t = openTarget;
            openTarget = "";
            return t;
        }

        @JavascriptInterface
        public void openUpdate() {
            runOnUiThread(() -> {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(Notifier.DOWNLOAD)));
                } catch (RuntimeException ignored) { }
            });
        }

        @JavascriptInterface
        public void share(String text) {
            runOnUiThread(() -> startActivity(Intent.createChooser(
                    new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text), "Share receipt")));
        }

        @JavascriptInterface
        public void saveFile(String id, String name, String type, String text) {
            runOnUiThread(() -> {
                saveCall = id;
                saveText = text;
                try {
                    startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                            .setType(type).putExtra(Intent.EXTRA_TITLE, name), SAVE_FILE);
                } catch (RuntimeException e) {
                    saveCall = saveText = null;
                    done(id, false, "This phone has no app for saving files.");
                }
            });
        }

        @JavascriptInterface
        public void printPage(int widthMm, int heightMm) {
            runOnUiThread(() -> {
                PrintManager pm = getSystemService(PrintManager.class);
                if (pm == null) return;
                PrintAttributes.MediaSize size = new PrintAttributes.MediaSize("RECEIPT_" + widthMm, "Receipt " + widthMm + " mm",
                        Math.round(widthMm * 39.37f), Math.round(heightMm * 39.37f));
                pm.print("Shop Till receipt", web.createPrintDocumentAdapter("receipt"), new PrintAttributes.Builder()
                        .setMediaSize(size).setMinMargins(PrintAttributes.Margins.NO_MARGINS).build());
            });
        }

        @JavascriptInterface
        public void printers(String id) {
            runOnUiThread(() -> {
                if (Build.VERSION.SDK_INT >= 31 && !has(Manifest.permission.BLUETOOTH_CONNECT)) {
                    bluetoothCall = id;
                    requestPermissions(new String[] {Manifest.permission.BLUETOOTH_CONNECT}, ASK_BLUETOOTH);
                } else {
                    sendPrinters(id);
                }
            });
        }

        @JavascriptInterface
        public void printBytes(String id, String address, String base64) {
            worker.execute(() -> print(id, address, Base64.decode(base64, Base64.DEFAULT)));
        }
    }
}
