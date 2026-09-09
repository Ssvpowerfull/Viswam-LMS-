package com.akhilesh26.viswamlms

import android.content.Context
import android.util.Log
import com.google.android.gms.cast.CastMediaControlIntent
import com.google.android.gms.cast.framework.CastOptions
import com.google.android.gms.cast.framework.OptionsProvider
import com.google.android.gms.cast.framework.SessionProvider
import com.reactnative.googlecast.GoogleCastOptionsProvider

class SafeCastOptionsProvider : OptionsProvider {
  override fun getCastOptions(context: Context): CastOptions {
    return try {
      GoogleCastOptionsProvider().getCastOptions(context)
    } catch (t: Throwable) {
      Log.e("SafeCastOptionsProvider", "Cast options failed", t)
      CastOptions.Builder()
        .setReceiverApplicationId(CastMediaControlIntent.DEFAULT_MEDIA_RECEIVER_APPLICATION_ID)
        .build()
    }
  }

  override fun getAdditionalSessionProviders(context: Context): List<SessionProvider>? = null
}
