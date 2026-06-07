package com.akhilesh26.viswamlms

import android.content.Intent
import androidx.test.espresso.Espresso.onView
import androidx.test.espresso.action.ViewActions.clearText
import androidx.test.espresso.action.ViewActions.click
import androidx.test.espresso.action.ViewActions.closeSoftKeyboard
import androidx.test.espresso.action.ViewActions.typeText
import androidx.test.espresso.assertion.ViewAssertions.matches
import androidx.test.espresso.matcher.ViewMatchers.isDisplayed
import androidx.test.espresso.matcher.ViewMatchers.withContentDescription
import androidx.test.espresso.matcher.ViewMatchers.withText
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.uiautomator.By
import androidx.test.uiautomator.UiDevice
import androidx.test.uiautomator.Until
import org.hamcrest.Matchers.allOf

/** Shared Espresso + UiAutomator helpers for VISWAM LMS login flows. */
object ViswamEspresso {

  private val pkg = TestCredentials.PACKAGE

  fun launchFresh() {
    val instrumentation = InstrumentationRegistry.getInstrumentation()
    val device = UiDevice.getInstance(instrumentation)
    val context = instrumentation.targetContext

    device.pressHome()
    context.packageManager.getLaunchIntentForPackage(pkg)?.let { intent ->
      intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)
      context.startActivity(intent)
    }

    device.wait(Until.hasObject(By.pkg(pkg)), 15_000)
    Thread.sleep(2_500)
  }

  fun openLoginScreen() {
    val device = UiDevice.getInstance(InstrumentationRegistry.getInstrumentation())
    val homeLoginId = "$pkg:id/home_login_button"

    if (device.findObject(By.res(homeLoginId)) != null) {
      onView(withContentDescription("home_login_button")).perform(click())
    } else {
      onView(allOf(withText("Log In"), isDisplayed())).perform(click())
    }

    waitForLoginScreen()
  }

  fun waitForLoginScreen() {
    val device = UiDevice.getInstance(InstrumentationRegistry.getInstrumentation())
    device.wait(Until.findObject(By.res("$pkg:id/login_screen_title")), 10_000)
      ?: throw AssertionError("Login screen (login_screen_title) not visible")
  }

  fun performLogin(email: String, password: String) {
    onView(withContentDescription("email_input")).perform(clearText(), typeText(email), closeSoftKeyboard())
    onView(withContentDescription("password_input")).perform(clearText(), typeText(password), closeSoftKeyboard())
    onView(withContentDescription("login_button")).perform(click())
  }

  fun assertLoginScreenVisible() {
    onView(withContentDescription("email_input")).check(matches(isDisplayed()))
  }

  fun assertTextVisible(text: String, timeoutMs: Long = 15_000) {
    val device = UiDevice.getInstance(InstrumentationRegistry.getInstrumentation())
    device.wait(Until.findObject(By.text(text)), timeoutMs)
      ?: throw AssertionError("Expected text not found: $text")
    onView(withText(text)).check(matches(isDisplayed()))
  }

  fun assertContentDescriptionVisible(desc: String, timeoutMs: Long = 15_000) {
    val device = UiDevice.getInstance(InstrumentationRegistry.getInstrumentation())
    device.wait(Until.findObject(By.desc(desc)), timeoutMs)
      ?: throw AssertionError("Expected contentDescription not found: $desc")
    onView(withContentDescription(desc)).check(matches(isDisplayed()))
  }

  fun tapText(text: String) {
    onView(allOf(withText(text), isDisplayed())).perform(click())
  }

  fun tapContentDescription(desc: String) {
    onView(withContentDescription(desc)).perform(click())
  }

  fun logoutViaSignOutButton() {
    tapContentDescription("Sign out")
    waitForLoginScreen()
    assertLoginScreenVisible()
  }
}
