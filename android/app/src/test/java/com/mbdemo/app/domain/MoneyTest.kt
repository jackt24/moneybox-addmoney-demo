package com.mbdemo.app.domain

import org.junit.Assert.assertEquals
import org.junit.Test

class MoneyTest {
    @Test fun `formats pence as pounds with separators`() = assertEquals("£8,072.80", Money.format(807_280))

    @Test fun `formats zero`() = assertEquals("£0.00", Money.format(0))

    @Test fun `short format drops zero pence`() {
        assertEquals("£200", Money.formatShort(20_000))
        assertEquals("£200.50", Money.formatShort(20_050))
    }
}
