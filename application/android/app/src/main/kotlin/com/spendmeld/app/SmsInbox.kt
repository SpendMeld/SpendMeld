package com.spendmeld.app

import android.Manifest
import android.content.pm.PackageManager
import android.provider.Telephony
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

// Foreground only. No SMS receiver, notification access or network requests.
class SmsInbox(private val activity: MainActivity, engine: FlutterEngine) {
    init {
        MethodChannel(engine.dartExecutor.binaryMessenger, "com.spendmeld.app/sms")
            .setMethodCallHandler { call, result ->
                when (call.method) {
                    "authorize" -> {
                        if (allowed()) result.success(true)
                        else {
                            activity.requestInboxAccess(result)
                        }
                    }
                    "scan" -> {
                        val since = call.arguments as? Number
                        if (!allowed() || since == null) result.error("permission", "SMS access unavailable", null)
                        else Thread {
                            try {
                                result.success(scan(since.toLong()))
                            } catch (_: Exception) {
                                result.error("scan", "Could not read inbox", null)
                            }
                        }.start()
                    }
                    else -> result.notImplemented()
                }
            }
    }

    private fun allowed() = activity.checkSelfPermission(Manifest.permission.READ_SMS) ==
        PackageManager.PERMISSION_GRANTED

    private fun scan(since: Long): List<Map<String, Any>> {
        val messages = mutableListOf<Map<String, Any>>()
        val transaction = Regex("""(?i)\b(debited|spent|paid|withdrawn|credited)\b""")
        val privateText = Regex("""(?i)\b(otp|pin|one.time|password|verification|cvv)\b""")
        val uri = Telephony.Sms.Inbox.CONTENT_URI
        val cursor = activity.contentResolver.query(
            uri, arrayOf("date", "body"), "date >= ?", arrayOf(since.toString()), "date ASC"
        ) ?: error("No inbox")
        cursor.use {
            while (it.moveToNext()) {
                val body = it.getString(1) ?: continue
                if (body.length <= 800 && transaction.containsMatchIn(body) && !privateText.containsMatchIn(body)) {
                    messages.add(mapOf("time" to it.getLong(0), "text" to body))
                    if (messages.size > 2000) error("Choose a shorter import period")
                }
            }
        }
        return messages
    }
}
