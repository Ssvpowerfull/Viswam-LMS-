/** Kept as a pure transform so local native builds and Expo prebuild agree. */
function withTvFocusTracking(source) {
  if (source.includes('// @generated begin tv-focus-tracking')) return source;
  source = source.replace('    super.onCreate(null)', `    super.onCreate(null)
    window.decorView.viewTreeObserver.addOnGlobalFocusChangeListener { _, _ ->
      window.decorView.post { reportTvFocus() }
    }`);
  source = source.replace('    return super.dispatchKeyEvent(event)', `    val handled = super.dispatchKeyEvent(event)
    if (event.keyCode in listOf(KeyEvent.KEYCODE_DPAD_UP, KeyEvent.KEYCODE_DPAD_DOWN,
        KeyEvent.KEYCODE_DPAD_LEFT, KeyEvent.KEYCODE_DPAD_RIGHT, KeyEvent.KEYCODE_DPAD_CENTER)) {
      tvRemoteActive = true
      window.decorView.post { reportTvFocus() }
    }
    return handled`);
  const code = `  // @generated begin tv-focus-tracking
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

`;
  return source.replace('  override fun getMainComponentName()', code + '  override fun getMainComponentName()');
}
module.exports = { withTvFocusTracking };
