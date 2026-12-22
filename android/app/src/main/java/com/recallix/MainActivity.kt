package com.recallix

import android.content.Intent
import android.graphics.Rect
import android.os.Build
import android.os.Bundle
import android.view.View
import android.view.WindowManager
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint.fabricEnabled
import com.facebook.react.defaults.DefaultReactActivityDelegate

class MainActivity : ReactActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
    val content = findViewById<View>(android.R.id.content)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.VANILLA_ICE_CREAM) {
      content.contentSensitivity = View.CONTENT_SENSITIVITY_NOT_SENSITIVE
    }
    val originalBottom = content.paddingBottom

    // Edge-to-edge windows can overlap the IME even with adjustResize. Only
    // add padding for the part that Android has not already resized away.
    fun applyKeyboardInset(insets: WindowInsetsCompat) {
      val ime = insets.getInsets(WindowInsetsCompat.Type.ime())
      val overlap = if (insets.isVisible(WindowInsetsCompat.Type.ime()) && ime.bottom > 0 && content.height > 0) {
        val keyboardTop = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
          windowManager.currentWindowMetrics.bounds.bottom - ime.bottom
        } else {
          Rect().also { content.getWindowVisibleDisplayFrame(it) }.bottom
        }
        val position = IntArray(2)
        content.getLocationOnScreen(position)
        (position[1] + content.height - keyboardTop).coerceAtLeast(0)
      } else 0

      val bottom = originalBottom + overlap
      if (content.paddingBottom != bottom) {
        content.setPadding(content.paddingLeft, content.paddingTop, content.paddingRight, bottom)
      }
    }

    ViewCompat.setOnApplyWindowInsetsListener(content) { _, insets ->
      applyKeyboardInset(insets)
      insets
    }
    content.addOnLayoutChangeListener { _, _, _, _, _, _, _, _, _ ->
      ViewCompat.getRootWindowInsets(content)?.let { applyKeyboardInset(it) }
    }
    ViewCompat.requestApplyInsets(content)
  }

  override fun onResume() {
    super.onResume()
    window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
  }

  override fun onNewIntent(intent: Intent) {
    setIntent(intent)
    super.onNewIntent(intent)
    if (intent.action == Intent.ACTION_SEND) {
      (application as MainApplication).reactHost.currentReactContext
        ?.emitDeviceEvent("RecallixShareReceived", null)
    }
  }

  /**
   * Returns the name of the main component registered from JavaScript. This is used to schedule
   * rendering of the component.
   */
  override fun getMainComponentName(): String = "Recallix"

  /**
   * Returns the instance of the [ReactActivityDelegate]. We use [DefaultReactActivityDelegate]
   * which allows you to enable New Architecture with a single boolean flags [fabricEnabled]
   */
  override fun createReactActivityDelegate(): ReactActivityDelegate =
      DefaultReactActivityDelegate(this, mainComponentName, fabricEnabled)
}
