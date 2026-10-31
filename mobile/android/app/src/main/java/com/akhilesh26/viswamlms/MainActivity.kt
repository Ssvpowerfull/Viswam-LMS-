package com.akhilesh26.viswamlms

import android.os.Build
import android.os.Bundle
import android.app.UiModeManager
import android.content.Context
import android.content.pm.ActivityInfo
import android.content.res.Configuration
import android.view.KeyEvent

import com.facebook.react.bridge.Arguments
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.modules.core.DeviceEventManagerModule
import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint.fabricEnabled
import com.facebook.react.defaults.DefaultReactActivityDelegate

import expo.modules.ReactActivityDelegateWrapper

class MainActivity : ReactActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    // @generated begin AndroidTvLandscape
    applyClassroomPanelOrientation()
    // @generated end AndroidTvLandscape
    // Do not use SplashScreenManager.registerOnActivity: its OnPreDrawListener
    // returns false until CONTENT_APPEARED, which never fires on this RN 0.86
    // release APK, so the first frame never draws and the splash hangs.
    setTheme(R.style.AppTheme)
    super.onCreate(null)
    // Initialize while the Activity is starting so Cast observes its foreground lifecycle.
    com.reactnative.googlecast.api.RNGCCastContext.getSharedInstance(this)
    window.decorView.viewTreeObserver.addOnGlobalFocusChangeListener { _, _ ->
      window.decorView.post { reportTvFocus() }
    }
  }

  /**
   * Standard React Native does not expose TVEventHandler on Android. Forward
   * remote keys to JavaScript while still calling super so Android's native
   * focus engine can move between focusable controls.
   */
  override fun dispatchKeyEvent(event: KeyEvent): Boolean {
    if (event.action == KeyEvent.ACTION_DOWN) {
      val eventType = when (event.keyCode) {
        KeyEvent.KEYCODE_DPAD_UP -> "up"
        KeyEvent.KEYCODE_DPAD_DOWN -> "down"
        KeyEvent.KEYCODE_DPAD_LEFT -> "left"
        KeyEvent.KEYCODE_DPAD_RIGHT -> "right"
        KeyEvent.KEYCODE_DPAD_CENTER,
        KeyEvent.KEYCODE_ENTER,
        KeyEvent.KEYCODE_NUMPAD_ENTER -> "select"
        KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE,
        KeyEvent.KEYCODE_HEADSETHOOK -> "playPause"
        KeyEvent.KEYCODE_MEDIA_PLAY -> "play"
        KeyEvent.KEYCODE_MEDIA_PAUSE -> "pause"
        KeyEvent.KEYCODE_MEDIA_REWIND -> "rewind"
        KeyEvent.KEYCODE_MEDIA_FAST_FORWARD -> "fastForward"
        else -> null
      }

      if (eventType != null) {
        val payload = Arguments.createMap().apply {
          putString("eventType", eventType)
          putInt("keyCode", event.keyCode)
          putInt("repeatCount", event.repeatCount)
        }
        reactHost?.currentReactContext
          ?.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
          ?.emit("AndroidTvRemoteKey", payload)
      }
    }
    val handled = super.dispatchKeyEvent(event)
    if (event.keyCode in listOf(KeyEvent.KEYCODE_DPAD_UP, KeyEvent.KEYCODE_DPAD_DOWN,
        KeyEvent.KEYCODE_DPAD_LEFT, KeyEvent.KEYCODE_DPAD_RIGHT, KeyEvent.KEYCODE_DPAD_CENTER)) {
      tvRemoteActive = true
      window.decorView.post { reportTvFocus() }
    }
    return handled
  }

  /**
   * Returns the name of the main component registered from JavaScript. This is used to schedule
   * rendering of the component.
   */
  // @generated begin tv-focus-tracking
  private var tvRemoteActive = false

  private fun reportTvFocus() {
    val isTv = (resources.configuration.uiMode and Configuration.UI_MODE_TYPE_MASK) == Configuration.UI_MODE_TYPE_TELEVISION
    if (!tvRemoteActive && !isTv) return
    val focused = currentFocus
    val bounds = android.graphics.Rect()
    val valid = focused != null && focused.isShown && focused.getGlobalVisibleRect(bounds)
    val density = resources.displayMetrics.density
    val payload = Arguments.createMap().apply {
      putBoolean("valid", valid)
      if (valid) {
        putDouble("x", bounds.left.toDouble() / density)
        putDouble("y", bounds.top.toDouble() / density)
        putDouble("width", bounds.width().toDouble() / density)
        putDouble("height", bounds.height().toDouble() / density)
      }
    }
    reactHost?.currentReactContext
      ?.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
      ?.emit("AndroidTvFocus", payload)
  }
  // @generated end tv-focus-tracking

  // @generated begin AndroidTvPanelOrientation
  override fun onResume() {
    super.onResume()
    applyClassroomPanelOrientation()
  }

  /**
   * These wall panels are already upright. Their natural "landscape" is
   * physically upside down; the manufacturer only corrects that when an app
   * does not request a direction. Sensor, user, and fixed landscape all pick
   * the inverted one, so the window (and the keyboard) draw 180° off.
   * Leave orientation unspecified — the same rotation as the Android home screen.
   */
  private fun applyClassroomPanelOrientation() {
    val uiModeManager = getSystemService(Context.UI_MODE_SERVICE) as UiModeManager
    val television = uiModeManager.currentModeType == Configuration.UI_MODE_TYPE_TELEVISION
    val cfg = resources.configuration
    val shortDp = minOf(cfg.screenWidthDp, cfg.screenHeightDp)
    val longDp = maxOf(cfg.screenWidthDp, cfg.screenHeightDp)
    val aspect = if (shortDp > 0) longDp.toFloat() / shortDp else 0f
    val classroomPanel = shortDp >= 600 && aspect >= 1.7f
    if (!television && !classroomPanel) return
    if (requestedOrientation != ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED) {
      requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
    }
  }
  // @generated end AndroidTvPanelOrientation

  override fun getMainComponentName(): String = "main"

  /**
   * Returns the instance of the [ReactActivityDelegate]. We use [DefaultReactActivityDelegate]
   * which allows you to enable New Architecture with a single boolean flags [fabricEnabled]
   */
  override fun createReactActivityDelegate(): ReactActivityDelegate {
    return ReactActivityDelegateWrapper(
          this,
          BuildConfig.IS_NEW_ARCHITECTURE_ENABLED,
          object : DefaultReactActivityDelegate(
              this,
              mainComponentName,
              fabricEnabled
          ){})
  }

  /**
    * Align the back button behavior with Android S
    * where moving root activities to background instead of finishing activities.
    * @see <a href="https://developer.android.com/reference/android/app/Activity#onBackPressed()">onBackPressed</a>
    */
  override fun invokeDefaultOnBackPressed() {
      if (Build.VERSION.SDK_INT <= Build.VERSION_CODES.R) {
          if (!moveTaskToBack(false)) {
              // For non-root activities, use the default implementation to finish them.
              super.invokeDefaultOnBackPressed()
          }
          return
      }

      // Use the default back button implementation on Android S
      // because it's doing more than [Activity.moveTaskToBack] in fact.
      super.invokeDefaultOnBackPressed()
  }
}
