package com.mbdemo.app.domain

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class AmountInputTest {
    private fun type(keys: String) = keys.fold(AmountInput()) { acc, c -> acc.press(c) }

    @Test fun `typing digits builds pounds`() = assertEquals(20_000L, type("200").toPence())

    @Test fun `decimals are pence`() {
        assertEquals(1_250L, type("12.5").toPence())
        assertEquals(1_205L, type("12.05").toPence())
        assertEquals(99L, type("0.99").toPence())
    }

    @Test fun `no more than two decimal places`() = assertEquals("1.23", type("1.234").text)

    @Test fun `only one decimal point`() = assertEquals("1.2", type("1..2").text)

    @Test fun `leading dot becomes 0 dot`() = assertEquals("0.5", type(".5").text)

    @Test fun `no leading zeros`() = assertEquals("5", type("005").text)

    @Test fun `whole part is capped at seven digits`() = assertEquals("1234567", type("123456789").text)

    @Test fun `backspace removes the last character`() = assertEquals("12", type("123").backspace().text)

    @Test fun `empty input has no amount and shows 0`() {
        assertNull(AmountInput().toPence())
        assertEquals("0", AmountInput().display)
    }

    @Test fun `trailing dot is whole pounds`() = assertEquals(1_000L, type("10.").toPence())
}
