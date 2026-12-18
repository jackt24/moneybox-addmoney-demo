package com.mbdemo.app.telemetry

import android.content.Context
import android.util.Log
import com.datadog.android.Datadog
import com.datadog.android.DatadogSite
import com.datadog.android.compose.enableComposeActionTracking
import com.datadog.android.core.configuration.Configuration
import com.datadog.android.okhttp.DatadogEventListener
import com.datadog.android.okhttp.DatadogInterceptor
import com.datadog.android.privacy.TrackingConsent
import com.datadog.android.rum.GlobalRumMonitor
import com.datadog.android.rum.Rum
import com.datadog.android.rum.RumConfiguration
import com.datadog.android.rum.RumMonitor
import com.datadog.android.trace.Trace
import com.datadog.android.trace.TraceConfiguration
import com.datadog.android.trace.TracingHeaderType
import com.google.firebase.auth.FirebaseAuth
import com.mbdemo.app.BuildConfig
import okhttp3.OkHttpClient
import java.net.URI

/**
 * Datadog Real User Monitoring (devblog 17): sessions, screens, taps, crashes, ANRs, long tasks and API
 * calls from real devices, sent to our Datadog org on UK1.
 *
 * - **Screens**: one RUM view per Compose Navigation route (login, home, add-money), via
 *   NavigationViewTrackingEffect in MbDemoNavHost. Activity tracking is off, or every screen would be
 *   "MainActivity".
 * - **Taps**: Compose elements tagged with [com.mbdemo.app.ui.tagged] are named after their TestTags id, e.g.
 *   `home_add_money`, the same id the Appium tests use.
 * - **API calls**: every request through the app's OkHttp client is a RUM resource. Requests to our own API
 *   also carry trace headers, so in Datadog a slow tap opens the backend trace (dd-trace, devblog 16) behind it.
 * - **Who**: the Firebase uid (pseudonymous; never the email), and `mbdemo.traffic` = user / internal / test.
 * - **Funnel**: the Add Money funnel events in [AppTelemetry] are RUM custom actions too.
 *
 * Only builds with a client token and RUM application id (E1/E2/E3, see build.gradle.kts) start it.
 */
object DatadogRum {
    private const val SERVICE = "mbdemo-app"

    var enabled = false
        private set

    /** Starts the SDK. Returns false, and does nothing, when this build has no RUM configuration. */
    fun init(context: Context, envName: String, apiBaseUrl: String, firebaseAuth: FirebaseAuth): Boolean {
        if (BuildConfig.DATADOG_CLIENT_TOKEN.isBlank() || BuildConfig.DATADOG_RUM_APP_ID.isBlank()) return false
        // Debug builds: the SDK's own messages in Logcat (tag "Datadog"), e.g. whether batches upload.
        if (BuildConfig.DEBUG) Datadog.setVerbosity(Log.INFO)

        val configuration = Configuration.Builder(
            clientToken = BuildConfig.DATADOG_CLIENT_TOKEN,
            env = envName.lowercase(), // e1, e2, e3: the same env tag as the API's traces
            variant = BuildConfig.FLAVOR + BuildConfig.BUILD_TYPE.replaceFirstChar { it.uppercase() },
            service = SERVICE,
        )
            .useSite(DatadogSite.UK1)
            .setFirstPartyHostsWithHeaderType(firstPartyHosts(apiBaseUrl))
            .build()
        // A demo with shared test customers and no personal data: consent is granted up front.
        // A real app would start PENDING and ask the customer first (see devblog 17).
        Datadog.initialize(context, configuration, TrackingConsent.GRANTED) ?: return false

        Rum.enable(
            RumConfiguration.Builder(BuildConfig.DATADOG_RUM_APP_ID)
                .useViewTrackingStrategy(null) // screens come from Compose Navigation instead
                .enableComposeActionTracking()
                .trackLongTasks()
                .trackNonFatalAnrs(true)
                .trackFrustrations(true)
                .build(),
        )
        // Needed for the trace headers that link an API call to its backend trace.
        Trace.enable(TraceConfiguration.Builder().build())

        GlobalRumMonitor.get().addAttribute("mbdemo.traffic", trafficLabel(BuildConfig.TRAFFIC_OVERRIDE, BuildConfig.DEBUG))

        // The signed-in customer's Firebase uid on every event; cleared on sign-out.
        firebaseAuth.addAuthStateListener { auth ->
            val uid = auth.currentUser?.uid
            if (uid != null) Datadog.setUserInfo(id = uid) else Datadog.clearUserInfo()
        }

        enabled = true
        return true
    }

    /** RUM's monitor when RUM is on, for [AppTelemetry]'s funnel actions. */
    fun monitorOrNull(): RumMonitor? = if (enabled) GlobalRumMonitor.get() else null

    /** Adds RUM resource tracking (and trace headers for our API) to the app's HTTP client. Must come first. */
    fun instrument(builder: OkHttpClient.Builder, apiBaseUrl: String): OkHttpClient.Builder {
        if (!enabled) return builder
        return builder
            .addInterceptor(DatadogInterceptor.Builder(firstPartyHosts(apiBaseUrl)).build())
            .eventListenerFactory(DatadogEventListener.Factory())
    }

    /** Our API's host: requests to it get Datadog and W3C trace headers, which the API's dd-trace reads. */
    private fun firstPartyHosts(apiBaseUrl: String): Map<String, Set<TracingHeaderType>> {
        val host = runCatching { URI(apiBaseUrl).host }.getOrNull() ?: return emptyMap()
        return mapOf(host to setOf(TracingHeaderType.DATADOG, TracingHeaderType.TRACECONTEXT))
    }
}

/**
 * `mbdemo.traffic` on every RUM event: "test" for CI's Appium builds (-Pmbdemo.traffic=test), otherwise
 * "internal" for debug builds and "user" for the release APK. In Datadog, `@mbdemo.traffic:user` is real people.
 */
fun trafficLabel(override: String, debugBuild: Boolean): String = when {
    override.isNotBlank() -> override
    debugBuild -> "internal"
    else -> "user"
}
