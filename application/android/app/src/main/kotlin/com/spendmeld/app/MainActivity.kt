package com.spendmeld.app

import android.content.Intent
import android.view.WindowManager
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : FlutterActivity() {
    private var pending: Pair<ByteArray, MethodChannel.Result>? = null
    private val saveQr = 5081

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        SmsInbox(this, flutterEngine)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "com.spendmeld.app/locker")
            .setMethodCallHandler { call, result ->
                if (call.method != "secure") {
                    result.notImplemented()
                } else {
                    val flag = WindowManager.LayoutParams.FLAG_SECURE
                    if (call.arguments == true) window.addFlags(flag) else window.clearFlags(flag)
                    result.success(null)
                }
            }
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "com.spendmeld.app/qr")
            .setMethodCallHandler { call, result ->
                val bytes = call.arguments as? ByteArray
                when {
                    call.method != "save" -> result.notImplemented()
                    pending != null || bytes == null -> result.error("busy", "Cannot export", null)
                    else -> {
                        pending = bytes to result
                        try {
                            startActivityForResult(Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
                                addCategory(Intent.CATEGORY_OPENABLE)
                                type = "image/png"
                                putExtra(Intent.EXTRA_TITLE, "SpendMeld-UPI.png")
                            }, saveQr)
                        } catch (_: Exception) {
                            pending = null
                            result.error("picker", "Cannot open Files", null)
                        }
                    }
                }
            }
    }

    private var smsPermission: MethodChannel.Result? = null

    fun requestInboxAccess(result: MethodChannel.Result) {
        if (smsPermission != null) return result.success(false)
        smsPermission = result
        requestPermissions(arrayOf(android.Manifest.permission.READ_SMS), 5082)
    }

    override fun onRequestPermissionsResult(code: Int, permissions: Array<out String>, grants: IntArray) {
        if (code != 5082) return super.onRequestPermissionsResult(code, permissions, grants)
        smsPermission?.success(grants.firstOrNull() == android.content.pm.PackageManager.PERMISSION_GRANTED)
        smsPermission = null
    }

    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        if (requestCode != saveQr) return super.onActivityResult(requestCode, resultCode, data)
        val (bytes, result) = pending ?: return
        pending = null
        val uri = data?.data
        if (resultCode != RESULT_OK || uri == null) return result.success(false)
        Thread {
            try {
                requireNotNull(contentResolver.openOutputStream(uri, "wt")).use { it.write(bytes) }
                result.success(true)
            } catch (_: Exception) {
                result.error("write", "Cannot save image", null)
            }
        }.start()
    }
}
