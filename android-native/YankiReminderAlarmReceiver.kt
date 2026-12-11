package com.yanki.app

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log

/** Wake the existing foreground service at a reminder deadline. */
class YankiReminderAlarmReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        if (intent?.action != YankiMediaService.ACTION_REMINDER_ALARM) return
        Log.i("YankiReminderAlarm", "hatırlatıcı alarmı teslim edildi")
        YankiMediaService.startIfReady(context, reminderAlarm = true)
    }
}
