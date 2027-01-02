package io.github.ivanroberts738.shoptill;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import java.net.HttpURLConnection;
import java.net.URL;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Shows phone notifications and remembers them for the bell inside the app. */
final class Notifier {
    static final String DOWNLOAD = "https://github.com/ivanroberts738/shop-till/releases/latest";
    static final String OPEN = "open";
    private static final String[][] CHANNELS = {
        {"stock", "Low stock"}, {"sales", "Daily sales total"}, {"remind", "Reminders"}, {"update", "New versions"}};

    private Notifier() { }

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("notify", Context.MODE_PRIVATE);
    }

    /** The latest settings and totals given by the page. */
    static JSONObject state(Context c) {
        try {
            return new JSONObject(prefs(c).getString("state", "{}"));
        } catch (JSONException e) {
            return new JSONObject();
        }
    }

    static boolean allowed(Context c) {
        NotificationManager m = c.getSystemService(NotificationManager.class);
        return m != null && m.areNotificationsEnabled();
    }

    static void makeChannels(Context c) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager m = c.getSystemService(NotificationManager.class);
        for (String[] x : CHANNELS) m.createNotificationChannel(new NotificationChannel(x[0], x[1], NotificationManager.IMPORTANCE_HIGH));
    }

    @SuppressWarnings("deprecation")
    static void show(Context c, String channel, int id, String title, String text, String target) {
        if (!allowed(c)) return;
        makeChannels(c);
        Intent open = new Intent(c, MainActivity.class).putExtra(OPEN, target)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent tap = PendingIntent.getActivity(c, id, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c, channel)
                : new Notification.Builder(c).setPriority(Notification.PRIORITY_HIGH).setDefaults(Notification.DEFAULT_ALL);
        c.getSystemService(NotificationManager.class).notify(id, b.setSmallIcon(R.drawable.ic_note).setColor(0xFFD93A0B)
                .setContentTitle(title).setContentText(text).setStyle(new Notification.BigTextStyle().bigText(text))
                .setContentIntent(tap).setAutoCancel(true).build());
    }

    /** For notifications made while the page is closed: also keep them for the bell. */
    static void showAndKeep(Context c, String channel, int id, String title, String text, String target) {
        synchronized (Notifier.class) {
            try {
                JSONArray inbox = new JSONArray(prefs(c).getString("inbox", "[]"));
                inbox.put(new JSONObject().put("title", title).put("text", text).put("target", target).put("at", System.currentTimeMillis()));
                while (inbox.length() > 50) inbox.remove(0);
                prefs(c).edit().putString("inbox", inbox.toString()).commit();
            } catch (JSONException ignored) { }
        }
        show(c, channel, id, title, text, target);
    }

    static String takeInbox(Context c) {
        synchronized (Notifier.class) {
            String all = prefs(c).getString("inbox", "[]");
            prefs(c).edit().remove("inbox").commit();
            return all;
        }
    }

    /** Looks for a newer release on GitHub. Call off the main thread. Says so once per version. */
    static void checkUpdate(Context c) {
        if (!state(c).optBoolean("update", true)) return;
        HttpURLConnection h = null;
        try {
            h = (HttpURLConnection) new URL(DOWNLOAD).openConnection();
            h.setInstanceFollowRedirects(false);
            h.setConnectTimeout(4000);
            h.setReadTimeout(4000);
            String to = h.getHeaderField("Location"); // .../releases/tag/v1.0.12
            if (to == null || !to.contains("/tag/v1.0.")) return;
            int latest = Integer.parseInt(to.substring(to.lastIndexOf('.') + 1));
            int mine = c.getPackageManager().getPackageInfo(c.getPackageName(), 0).versionCode;
            prefs(c).edit().putLong("checked", System.currentTimeMillis()).apply();
            if (latest <= mine || latest <= prefs(c).getInt("told", 0)) return;
            prefs(c).edit().putInt("told", latest).apply();
            showAndKeep(c, "update", 4, "New version of Shop Till", "Version 1.0." + latest + " is ready. Tap to download it. Your records stay.", "update");
        } catch (Exception offline) {
            // No internet or no release yet: try again next time.
        } finally {
            if (h != null) h.disconnect();
        }
    }
}
