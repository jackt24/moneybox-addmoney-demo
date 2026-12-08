package com.mbdemo.app.domain

import java.text.NumberFormat
import java.util.Locale

/** All money is handled as whole pence (Long), never as floating point. */
object Money {
    private val gbp: NumberFormat
        get() = NumberFormat.getCurrencyInstance(Locale.UK).apply { minimumFractionDigits = 2 }

    /** 807280 -> "£8,072.80" */
    fun format(pence: Long): String = gbp.format(pence / 100.0)

    /** 20000 -> "£200", 20050 -> "£200.50" (amounts typed by the customer) */
    fun formatShort(pence: Long): String =
        if (pence % 100 == 0L) {
            NumberFormat.getCurrencyInstance(Locale.UK).apply { maximumFractionDigits = 0 }.format(pence / 100)
        } else {
            format(pence)
        }
}
