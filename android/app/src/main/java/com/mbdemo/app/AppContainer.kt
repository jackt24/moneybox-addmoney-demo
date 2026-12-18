package com.mbdemo.app

import android.content.Context
import android.util.Log
import com.google.android.gms.tasks.Tasks
import com.google.firebase.FirebaseApp
import com.google.firebase.FirebaseOptions
import com.google.firebase.analytics.FirebaseAnalytics
import com.google.firebase.auth.FirebaseAuth
import com.mbdemo.app.data.ApiMbDemoRepository
import com.mbdemo.app.data.AuthRepository
import com.mbdemo.app.data.FirebaseAuthRepository
import com.mbdemo.app.data.MbDemoApi
import com.mbdemo.app.data.MbDemoRepository
import com.mbdemo.app.deeplink.PaymentReturnBus
import com.mbdemo.app.telemetry.AppTelemetry
import com.mbdemo.app.telemetry.DatadogRum
import com.mbdemo.app.telemetry.Telemetry
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.logging.HttpLoggingInterceptor
import retrofit2.Retrofit
import retrofit2.converter.kotlinx.serialization.asConverterFactory
import java.util.concurrent.TimeUnit

/**
 * Hand-rolled dependency injection: builds every shared object once, from BuildConfig.
 * (A DI framework such as Hilt would do the same job; for an app this size this is simpler.)
 */
class AppContainer(context: Context) {

    val config = AppConfig.fromBuildConfig()

    private val firebaseApp: FirebaseApp = initFirebase(context)

    private val firebaseAuth: FirebaseAuth = FirebaseAuth.getInstance(firebaseApp).also { auth ->
        if (config.useFirebaseEmulators) auth.useEmulator(config.emulatorHost, AUTH_EMULATOR_PORT)
    }

    val auth: AuthRepository = FirebaseAuthRepository(firebaseAuth)

    /** Datadog RUM, in builds that have its configuration (devblog 17). Started before the HTTP client. */
    val rumEnabled: Boolean = DatadogRum.init(context, config.envName, config.apiBaseUrl, firebaseAuth)

    val json = Json {
        ignoreUnknownKeys = true
        explicitNulls = false
    }

    // Datadog's interceptor goes first, so each API call is timed whole and carries the trace headers.
    private val http = DatadogRum.instrument(OkHttpClient.Builder(), config.apiBaseUrl)
        .connectTimeout(10, TimeUnit.SECONDS)
        .readTimeout(20, TimeUnit.SECONDS)
        .addInterceptor { chain ->
            // Attach the signed-in customer's Firebase ID token (refreshed by the SDK when needed).
            val user = firebaseAuth.currentUser
            val request = if (user != null) {
                val token = runCatching { Tasks.await(user.getIdToken(false), 10, TimeUnit.SECONDS).token }.getOrNull()
                chain.request().newBuilder().header("Authorization", "Bearer $token").build()
            } else {
                chain.request()
            }
            chain.proceed(request)
        }
        .apply {
            if (BuildConfig.DEBUG) {
                addInterceptor(HttpLoggingInterceptor { Log.d("MbDemoHttp", it) }.setLevel(HttpLoggingInterceptor.Level.BASIC))
            }
        }
        .build()

    private val api: MbDemoApi = Retrofit.Builder()
        .baseUrl(config.apiBaseUrl)
        .client(http)
        .addConverterFactory(json.asConverterFactory("application/json".toMediaType()))
        .build()
        .create(MbDemoApi::class.java)

    val repository: MbDemoRepository = ApiMbDemoRepository(api, json)

    val telemetry: Telemetry = AppTelemetry(
        analytics = runCatching { FirebaseAnalytics.getInstance(context) }.getOrNull(),
        firebaseEnabled = !config.useFirebaseEmulators,
        rum = DatadogRum.monitorOrNull(),
    )

    val paymentReturns = PaymentReturnBus()

    private fun initFirebase(context: Context): FirebaseApp {
        FirebaseApp.getApps(context).firstOrNull()?.let { return it }
        // No google-services.json: options come from BuildConfig, so Dev needs no real Firebase project.
        val options = FirebaseOptions.Builder()
            .setProjectId(config.firebaseProjectId)
            .setApiKey(config.firebaseApiKey)
            .setApplicationId(config.firebaseAppId)
            .build()
        return FirebaseApp.initializeApp(context, options)
    }

    private companion object {
        const val AUTH_EMULATOR_PORT = 9099
    }
}

data class AppConfig(
    val envName: String,
    val apiBaseUrl: String,
    val useFirebaseEmulators: Boolean,
    val emulatorHost: String,
    val firebaseProjectId: String,
    val firebaseApiKey: String,
    val firebaseAppId: String,
    val deepLinkScheme: String,
) {
    /** Where the bank sends the customer back to. */
    val paymentReturnUrl: String get() = "$deepLinkScheme://payment-return"

    companion object {
        fun fromBuildConfig() = AppConfig(
            envName = BuildConfig.ENV_NAME,
            apiBaseUrl = BuildConfig.API_BASE_URL,
            useFirebaseEmulators = BuildConfig.USE_FIREBASE_EMULATORS,
            emulatorHost = BuildConfig.EMULATOR_HOST,
            firebaseProjectId = BuildConfig.FIREBASE_PROJECT_ID,
            firebaseApiKey = BuildConfig.FIREBASE_API_KEY,
            firebaseAppId = BuildConfig.FIREBASE_APP_ID,
            deepLinkScheme = BuildConfig.DEEP_LINK_SCHEME,
        )
    }
}
