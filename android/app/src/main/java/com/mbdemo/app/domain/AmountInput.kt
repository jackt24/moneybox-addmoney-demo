package com.mbdemo.app.domain

/**
 * What the customer has typed on the keypad, e.g. "100", "12.5" or "0.99".
 * Immutable: every key press returns a new AmountInput.
 */
@JvmInline
value class AmountInput(val text: String = "") {

    val isEmpty: Boolean get() = text.isEmpty()

    /** Shown in the amount field: "0" when nothing has been typed yet. */
    val display: String get() = text.ifEmpty { "0" }

    fun press(key: Char): AmountInput {
        val next = when {
            key == '.' -> when {
                '.' in text -> text
                text.isEmpty() -> "0."
                else -> "$text."
            }
            key.isDigit() -> when {
                text == "0" -> key.toString() // no leading zeros
                '.' in text && text.substringAfter('.').length >= 2 -> text // max 2 decimal places
                text.substringBefore('.').length >= MAX_WHOLE_DIGITS && '.' !in text -> text
                else -> text + key
            }
            else -> text
        }
        return AmountInput(next)
    }

    fun backspace(): AmountInput = AmountInput(text.dropLast(1))

    /** "12.5" -> 1250. Returns null when nothing has been typed. */
    fun toPence(): Long? {
        if (text.isEmpty()) return null
        val pounds = text.substringBefore('.').ifEmpty { "0" }.toLong()
        val decimals = text.substringAfter('.', "").padEnd(2, '0').take(2).toLong()
        return pounds * 100 + decimals
    }

    companion object {
        /** Up to £9,999,999: far above any allowance, so validation (not the keypad) explains the limit. */
        const val MAX_WHOLE_DIGITS = 7
    }
}
