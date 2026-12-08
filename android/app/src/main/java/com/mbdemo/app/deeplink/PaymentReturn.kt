package com.mbdemo.app.deeplink

import android.net.Uri
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/** The customer coming back from their bank: <scheme>://payment-return?depositId=...&result=approved */
data class PaymentReturn(val depositId: String, val result: Result) {
    enum class Result { APPROVED, REJECTED, CANCELLED, UNKNOWN }

    companion object {
        const val HOST = "payment-return"

        fun parse(uri: Uri?, expectedScheme: String): PaymentReturn? {
            if (uri == null || uri.scheme != expectedScheme || uri.host != HOST) return null
            val id = uri.getQueryParameter("depositId")?.takeIf { it.isNotBlank() } ?: return null
            val result = when (uri.getQueryParameter("result")) {
                "approved" -> Result.APPROVED
                "rejected" -> Result.REJECTED
                "cancelled" -> Result.CANCELLED
                else -> Result.UNKNOWN
            }
            return PaymentReturn(id, result)
        }
    }
}

/** Holds the latest unhandled PaymentReturn until a screen consumes it. */
class PaymentReturnBus {
    private val _pending = MutableStateFlow<PaymentReturn?>(null)
    val pending: StateFlow<PaymentReturn?> = _pending.asStateFlow()

    fun publish(event: PaymentReturn) {
        _pending.value = event
    }

    /** Returns true if this call consumed the event (so only one screen handles it). */
    fun consume(event: PaymentReturn): Boolean = _pending.compareAndSet(event, null)
}
