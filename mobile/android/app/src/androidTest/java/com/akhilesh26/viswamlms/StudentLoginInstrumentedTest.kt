package com.akhilesh26.viswamlms

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.filters.LargeTest
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
@LargeTest
class StudentLoginInstrumentedTest {

  @Before
  fun setUp() {
    ViswamEspresso.launchFresh()
  }

  @Test
  fun student_login_dashboard_logout() {
    ViswamEspresso.openLoginScreen()
    ViswamEspresso.performLogin(
      TestCredentials.STUDENT_EMAIL,
      TestCredentials.STUDENT_PASSWORD,
    )

    ViswamEspresso.assertTextVisible("Your learning universe", 20_000)
    ViswamEspresso.tapText("OTT")
    Thread.sleep(1_500)
    ViswamEspresso.assertTextVisible("Viswam OTT", 10_000)
    ViswamEspresso.tapText("Home")
    Thread.sleep(1_000)
    ViswamEspresso.logoutViaSignOutButton()
  }
}
