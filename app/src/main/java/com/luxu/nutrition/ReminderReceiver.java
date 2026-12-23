package com.luxu.nutrition;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** 提醒触发与开机恢复：发通知后按配置续排下一次；开机后重新排程。 */
public class ReminderReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent == null ? null : intent.getAction();
        if (Intent.ACTION_BOOT_COMPLETED.equals(action)) {
            ReminderScheduler.scheduleAll(context);
            return;
        }
        String kind = intent == null ? "water" : intent.getStringExtra(ReminderScheduler.EXTRA_KIND);
        String label = intent == null ? "" : intent.getStringExtra(ReminderScheduler.EXTRA_LABEL);
        ReminderScheduler.showNotification(context, kind == null ? "water" : kind, label);
        ReminderScheduler.scheduleAll(context);
    }
}
