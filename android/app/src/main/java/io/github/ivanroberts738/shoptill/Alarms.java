package io.github.ivanroberts738.shoptill;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;
import org.json.JSONObject;

/** Wakes up each evening for the sales total and each morning for reminders, even when the app is closed. */
public class Alarms extends BroadcastReceiver {
    static final String EVENING = "shoptill.EVENING", MORNING = "shoptill.MORNING";

    static void schedule(Context c) {
        String[] t = Notifier.state(c).optString("time", "20:00").split(":");
        int hour = 20, minute = 0;
        try {
            hour = Integer.parseInt(t[0]);
            minute = Integer.parseInt(t[1]);
        } catch (RuntimeException ignored) { }
        set(c, EVENING, hour, minute);
        set(c, MORNING, 9, 0);
    }

    private static void set(Context c, String action, int hour, int minute) {
        Calendar at = Calendar.getInstance();
        at.set(Calendar.HOUR_OF_DAY, hour);
        at.set(Calendar.MINUTE, minute);
        at.set(Calendar.SECOND, 0);
        at.set(Calendar.MILLISECOND, 0);
        if (at.getTimeInMillis() <= System.currentTimeMillis()) at.add(Calendar.DATE, 1);
        PendingIntent p = PendingIntent.getBroadcast(c, 0, new Intent(c, Alarms.class).setAction(action),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        c.getSystemService(AlarmManager.class).setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at.getTimeInMillis(), p);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        Context c = context.getApplicationContext();
        String action = intent.getAction();
        schedule(c);
        JSONObject s = Notifier.state(c);
        if (EVENING.equals(action) && s.optBoolean("daily", true) && s.has("day")) {
            boolean today = s.optString("day").equals(new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date()));
            int n = today ? s.optInt("count") : 0;
            Notifier.showAndKeep(c, "sales", 1, n == 0 ? "No sales recorded today" : "Today's sales: " + s.optString("total"),
                    n == 0 ? "Open Shop Till to record any sales you missed." : n + (n == 1 ? " sale" : " sales") + " today. Tap to see the report.", "reports");
        } else if (MORNING.equals(action)) {
            if (s.optBoolean("remind", true) && Calendar.getInstance().get(Calendar.DAY_OF_WEEK) == Calendar.MONDAY) {
                int owed = s.optInt("owedCount");
                if (owed > 0) Notifier.showAndKeep(c, "remind", 2, "Customers owe you " + s.optString("owed"),
                        owed + (owed == 1 ? " credit sale is" : " credit sales are") + " not paid yet. Tap to see who.", "owed");
                long week = 7L * 24 * 3600 * 1000;
                if (s.optBoolean("hasSales") && System.currentTimeMillis() - s.optLong("lastBackup") > week)
                    Notifier.showAndKeep(c, "remind", 3, "Time to save a backup", "Your records are only on this phone. Tap to save a copy.", "backup");
            }
            PendingResult finish = goAsync();
            new Thread(() -> {
                try { Notifier.checkUpdate(c); } finally { finish.finish(); }
            }).start();
        }
    }
}
