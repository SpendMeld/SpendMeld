package com.spendmeld.app

import android.Manifest
import android.app.Activity
import android.content.pm.PackageManager
import android.provider.Telephony
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

/** Foreground, user-authorized imports only. No receiver or notification listener. */
class BankAlerts(private val activity: Activity) {
    private val requestId = 5082
    private val permission = Manifest.permission.READ_SMS
    private var pending: MethodChannel.Result? = null

    // Read the actual installed manifest, including on builds without this capability.
    @Suppress("DEPRECATION")
    private val supported by lazy {
        val info = activity.packageManager.getPackageInfo(activity.packageName, PackageManager.GET_PERMISSIONS)
        info.requestedPermissions?.contains(permission) == true
    }

    private fun allowed() = supported &&
        activity.checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED

    fun attach(engine: FlutterEngine) {
        MethodChannel(engine.dartExecutor.binaryMessenger, "com.spendmeld.app/bank-alerts")
            .setMethodCallHandler { call, result ->
                when (call.method) {
                    "supported" -> result.success(supported)
                    "authorize" -> when {
                        !supported || pending != null -> result.success(false)
                        allowed() -> result.success(true)
                        else -> {
                            pending = result
                            try {
                                activity.requestPermissions(arrayOf(permission), requestId)
                            } catch (_: RuntimeException) {
                                pending = null
                                result.success(false)
                            }
                        }
                    }
                    "read" -> {
                        val from = call.argument<Number>("from")?.toLong()
                        val until = call.argument<Number>("until")?.toLong()
                        if (!allowed()) {
                            result.error("denied", "SMS access unavailable", null)
                        } else if (from == null || until == null || from > until) {
                            result.error("range", "Invalid time range", null)
                        } else {
                            Thread {
                                try {
                                    result.success(read(from, until))
                                } catch (_: SecurityException) {
                                    result.error("denied", "SMS access unavailable", null)
                                } catch (_: Exception) {
                                    result.error("read", "Unable to read alerts", null)
                                }
                            }.start()
                        }
                    }
                    else -> result.notImplemented()
                }
            }
    }

    fun permissionResult(code: Int) {
        if (code != requestId) return
        val reply = pending
        pending = null
        reply?.success(allowed())
    }

    // Only consider business sender IDs and short codes. These are heuristics,
    // never authentication. A person must review each match before posting.
    private val sender = Regex("""(?i)(?:[A-Z]{2}-)?[A-Z][A-Z0-9]{2,10}(?:-[STG])?|[0-9]{3,6}""")
    private val event = Regex("""(?i)\b(debited|spent|paid|withdrawn|credited)\b""")
    private val sensitive = Regex("""(?i)\b(otp|pin|password|one.time|verification|cvv|passcode)\b""")
    private val rupees = Regex("""(?i)(₹|\bINR|\bRs\.?)\s*\d""")

    private fun read(from: Long, until: Long): List<Map<String, Any>> {
        val start = maxOf(from, until - 30L * 86_400_000L)
        val alerts = mutableListOf<Map<String, Any>>()
        val cursor = activity.contentResolver.query(
            Telephony.Sms.Inbox.CONTENT_URI, arrayOf("address", "date", "body"),
            "date >= ? AND date < ?", arrayOf(start.toString(), until.toString()), "date ASC"
        ) ?: error("No SMS provider")
        cursor.use {
            while (it.moveToNext()) {
                if (!sender.matches(it.getString(0) ?: continue)) continue
                val body = it.getString(2) ?: continue
                if (body.length > 800 || sensitive.containsMatchIn(body) ||
                    !event.containsMatchIn(body) || !rupees.containsMatchIn(body)) continue
                alerts.add(mapOf("at" to it.getLong(1), "text" to body))
                if (alerts.size > 2000) error("Too many alerts")
            }
        }
        return alerts
    }
}
