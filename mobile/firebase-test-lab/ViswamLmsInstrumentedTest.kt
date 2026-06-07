/**
 * Espresso + UIAutomator instrumented tests for VISWAM LMS (com.akhilesh26.viswamlms).
 *
 * Requires testID hooks on login/home screens (email_input, password_input, login_button).
 */
package com.akhilesh26.viswamlms

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.uiautomator.By
import androidx.test.uiautomator.UiDevice
import androidx.test.uiautomator.UiSelector
import androidx.test.uiautomator.Until
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class ViswamLmsInstrumentedTest {

  private lateinit var device: UiDevice
  private val pkg = "com.akhilesh26.viswamlms"

  private val idEmail get() = "$pkg:id/email_input"
  private val idPassword get() = "$pkg:id/password_input"
  private val idLogin get() = "$pkg:id/login_button"
  private val idHomeLogin get() = "$pkg:id/home_login_button"
  private val idLoginTitle get() = "$pkg:id/login_screen_title"

  @Before
  fun launchApp() {
    device = UiDevice.getInstance(InstrumentationRegistry.getInstrumentation())
    device.pressHome()
    val ctx = InstrumentationRegistry.getInstrumentation().targetContext
    ctx.packageManager.getLaunchIntentForPackage(pkg)?.let { intent ->
      intent.addFlags(android.content.Intent.FLAG_ACTIVITY_CLEAR_TASK)
      ctx.startActivity(intent)
    }
    device.wait(Until.hasObject(By.pkg(pkg)), 15_000)
    Thread.sleep(3000)
  }

  private fun openLoginFromHome() {
    device.findObject(UiSelector().resourceId(idHomeLogin))?.click()
      ?: device.findObject(UiSelector().description("home_login_button"))?.click()
      ?: device.findObject(UiSelector().text("Log In"))?.click()
    device.wait(Until.findObject(By.res(idLoginTitle)), 10_000)
      ?: throw AssertionError("Login screen not shown")
  }

  private fun fillLogin(email: String, password: String) {
    val emailField = device.findObject(UiSelector().resourceId(idEmail))
      .also { if (!it.exists()) throw AssertionError("email_input not found") }
    emailField.click()
    emailField.clearTextField()
    emailField.setText(email)

    val passwordField = device.findObject(UiSelector().resourceId(idPassword))
      .also { if (!it.exists()) throw AssertionError("password_input not found") }
    passwordField.click()
    passwordField.clearTextField()
    passwordField.setText(password)

    device.pressBack()
    device.findObject(UiSelector().resourceId(idLogin)).click()
  }

  private fun tapText(text: String, timeoutMs: Long = 10_000) {
    device.wait(Until.findObject(By.text(text)), timeoutMs)
      ?: throw AssertionError("Text not found: $text")
    device.findObject(UiSelector().text(text)).click()
  }

  private fun tapContentDesc(desc: String, timeoutMs: Long = 10_000) {
    device.wait(Until.findObject(By.desc(desc)), timeoutMs)
      ?: throw AssertionError("contentDescription not found: $desc")
    device.findObject(UiSelector().description(desc)).click()
  }

  @Test
  fun superAdmin_login_navigate_logout() {
    openLoginFromHome()
    fillLogin("amenityforge@gmail.com", "Amenity")
    tapContentDesc("Dashboard", 15_000)
    tapContentDesc("Modules")
    Thread.sleep(1500)
    tapContentDesc("Account")
    Thread.sleep(1500)
    tapContentDesc("Sign out")
    device.wait(Until.findObject(By.res(idLoginTitle)), 10_000)
  }

  @Test
  fun schoolAdmin_login_tabs_logout() {
    openLoginFromHome()
    fillLogin("akhileshsamayamanthula@gmail.com", "Password123")
    tapText("Dashboard", 15_000)
    tapText("Periods")
    tapText("Account")
    tapContentDesc("Sign out")
  }

  @Test
  fun teacher_login_chips_logout() {
    openLoginFromHome()
    fillLogin("teacher@abacus.com", "123456789")
    tapText("Teacher Portal", 15_000)
    tapText("Viswam OTT")
    tapText("Sign out")
  }
}
