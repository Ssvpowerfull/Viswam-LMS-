package com.akhilesh26.viswamlms

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.filters.LargeTest
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
@LargeTest
class SuperAdminLoginInstrumentedTest {

  @Before
  fun setUp() {
    ViswamEspresso.launchFresh()
  }

  @Test
  fun superAdmin_login_dashboard_logout() {
    ViswamEspresso.openLoginScreen()
    ViswamEspresso.performLogin(
      TestCredentials.SUPER_ADMIN_EMAIL,
      TestCredentials.SUPER_ADMIN_PASSWORD,
    )

    ViswamEspresso.assertContentDescriptionVisible("Dashboard", 20_000)
    ViswamEspresso.assertTextVisible("Platform overview and shortcuts", 20_000)

    ViswamEspresso.tapContentDescription("Account")
    Thread.sleep(1_500)
    ViswamEspresso.logoutViaSignOutButton()
  }
}
