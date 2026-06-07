package com.akhilesh26.viswamlms

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.filters.LargeTest
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
@LargeTest
class SchoolAdminLoginInstrumentedTest {

  @Before
  fun setUp() {
    ViswamEspresso.launchFresh()
  }

  @Test
  fun schoolAdmin_login_dashboard_logout() {
    ViswamEspresso.openLoginScreen()
    ViswamEspresso.performLogin(
      TestCredentials.SCHOOL_ADMIN_EMAIL,
      TestCredentials.SCHOOL_ADMIN_PASSWORD,
    )

    ViswamEspresso.assertTextVisible("Dashboard", 20_000)
    ViswamEspresso.tapText("Periods")
    Thread.sleep(1_000)
    ViswamEspresso.tapText("Account")
    Thread.sleep(1_000)
    ViswamEspresso.logoutViaSignOutButton()
  }
}
