package com.recallix

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.OpenableColumns
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.uimanager.ViewManager
import java.io.File
import java.util.UUID
import java.util.concurrent.Executors

class ShareInbox(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  private val worker = Executors.newSingleThreadExecutor()

  override fun getName() = "RecallixShareInbox"

  @ReactMethod
  fun consume(promise: Promise) {
    val activity = context.currentActivity ?: run {
      promise.resolve(null)
      return
    }
    activity.runOnUiThread {
      val intent = activity.intent
      if (intent?.action != Intent.ACTION_SEND) {
        promise.resolve(null)
        return@runOnUiThread
      }
      activity.intent = Intent(activity, MainActivity::class.java).setAction(Intent.ACTION_MAIN)
      worker.execute {
        try {
          val uri = if (Build.VERSION.SDK_INT >= 33) intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
            else @Suppress("DEPRECATION") intent.getParcelableExtra<Uri>(Intent.EXTRA_STREAM)
          val payload = Arguments.createMap()
          if (uri != null) {
            require(uri.scheme == "content")
            val resolver = context.contentResolver
            val mime = resolver.getType(uri) ?: intent.type ?: "application/octet-stream"
            val name = resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)
              ?.use { cursor -> if (cursor.moveToFirst()) cursor.getString(0) else null }
              ?.take(120) ?: "Shared attachment"
            val safeName = name.replace(Regex("[^A-Za-z0-9_.-]"), "_").takeLast(100)
            val target = File(context.filesDir, "share-${UUID.randomUUID()}-$safeName")
            try {
              val stream = resolver.openInputStream(uri) ?: error("Missing attachment")
              stream.use { input ->
                target.outputStream().use { output ->
                  val buffer = ByteArray(64 * 1024)
                  var bytes = 0L
                  while (true) {
                    val count = input.read(buffer)
                    if (count < 0) break
                    bytes += count
                    require(bytes <= 25L * 1024 * 1024)
                    output.write(buffer, 0, count)
                  }
                  require(bytes > 0)
                }
              }
            } catch (error: Exception) {
              target.delete()
              throw error
            }
            payload.putString("name", name)
            payload.putString("mime", mime)
            payload.putString("uri", Uri.fromFile(target).toString())
          } else {
            val text = intent.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString()?.trim()?.take(20000)
            if (text.isNullOrEmpty()) {
              promise.resolve(null)
              return@execute
            }
            payload.putString("text", text)
          }
          promise.resolve(payload)
        } catch (error: Exception) {
          promise.reject("share_import_failed", "Could not read the shared item.", error)
        }
      }
    }
  }
}

class ShareInboxPackage : ReactPackage {
  override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> =
    listOf(ShareInbox(context))

  override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> = emptyList()
}
