package com.mbdemo.app.telemetry

import android.os.Bundle
import android.util.Log
import com.datadog.android.rum.RumActionType
import com.datadog.android.rum.RumErrorSource
import com.datadog.android.rum.RumMonitor
import com.google.firebase.analytics.FirebaseAnalytics
import com.google.firebase.perf.FirebasePerformance
import com.google.firebase.perf.metrics.Trace

/**
 * Analytics funnel events + performance traces.
 *
 * The Add Money funnel (the brief: "monitor success via analytics funnels"):
 *   add_money_start -> account_selected -> destination_selected -> method_selected
 *   -> ibt_redirect -> ibt_return -> deposit_processing
 */
interface Telemetry {
    fun event(name: String, params: Map<String, Any?> = emptyMap())
    fun startTrace(name: String)
    fun stopTrace(name: String, attributes: Map<String, String> = emptyMap())
}

object Events {
    const val ADD_MONEY_START = "add_money_start"
    const val ACCOUNT_SELECTED = "account_selected"
    const val DESTINATION_SELECTED = "destination_selected"
    const val METHOD_SELECTED = "method_selected"
    const val IBT_REDIRECT = "ibt_redirect"
    const val IBT_RETURN = "ibt_return"
    const val DEPOSIT_PROCESSING = "deposit_processing"
    const val DEPOSIT_FAILED = "deposit_failed"
    const val COLLECTION_SCHEDULED = "collection_scheduled"
}

object Traces {
    /** API call that creates the deposit and gets the bank URL. */
    const val IBT_CREATE_DEPOSIT = "ibt_create_deposit"
    /** From choosing "Deposit instantly" to the customer seeing the Processing state. */
    const val TIME_TO_PROCESSING = "time_to_processing"
}

/**
 * Every event is written to Logcat under the tag "MbDemoTelemetry", in every build.
 * Tests (and you) can watch the funnel with: adb logcat -s MbDemoTelemetry
 * When [firebaseEnabled], events also go to Firebase Analytics and traces to Performance Monitoring.
 * With [rum] (Datadog RUM, devblog 17), every event and trace is also a RUM custom action in the current
 * screen, so the funnel can be followed per session; a failed deposit is also a RUM error.
 */
class AppTelemetry(
    private val analytics: FirebaseAnalytics?,
    private val firebaseEnabled: Boolean,
    private val rum: RumMonitor? = null,
) : Telemetry {
    private val traces = mutableMapOf<String, Trace>()
    private val traceStarts = mutableMapOf<String, Long>()

    override fun event(name: String, params: Map<String, Any?>) {
        Log.i(TAG, "event $name ${params.filterValues { it != null }}")
        rum?.let { monitor ->
            val attributes = params.filterValues { it != null }.mapKeys { "mbdemo.${it.key}" }
            monitor.addAction(RumActionType.CUSTOM, name, attributes)
            if (name == Events.DEPOSIT_FAILED) {
                monitor.addError("Deposit failed: ${params["reason"]}", RumErrorSource.SOURCE, null, attributes)
            }
        }
        if (!firebaseEnabled || analytics == null) return
        val bundle = Bundle().apply {
            params.forEach { (k, v) ->
                when (v) {
                    is Long -> putLong(k, v)
                    is Int -> putLong(k, v.toLong())
                    is Boolean -> putString(k, v.toString())
                    null -> Unit
                    else -> putString(k, v.toString())
                }
            }
        }
        analytics.logEvent(name, bundle)
    }

    @Synchronized
    override fun startTrace(name: String) {
        traceStarts[name] = System.currentTimeMillis()
        if (firebaseEnabled) {
            traces[name] = FirebasePerformance.getInstance().newTrace(name).also { it.start() }
        }
    }

    @Synchronized
    override fun stopTrace(name: String, attributes: Map<String, String>) {
        val started = traceStarts.remove(name) ?: return
        val durationMs = System.currentTimeMillis() - started
        Log.i(TAG, "trace $name ${durationMs}ms $attributes")
        rum?.addAction(
            RumActionType.CUSTOM,
            name,
            attributes.mapKeys { "mbdemo.${it.key}" } + ("mbdemo.duration_ms" to durationMs),
        )
        traces.remove(name)?.apply {
            attributes.forEach { (k, v) -> putAttribute(k, v) }
            stop()
        }
    }

    companion object {
        const val TAG = "MbDemoTelemetry"
    }
}
