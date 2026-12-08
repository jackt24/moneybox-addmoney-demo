package com.mbdemo.app.domain

import com.mbdemo.app.domain.AmountValidator.Result
import org.junit.Assert.assertEquals
import org.junit.Test

class AmountValidatorTest {
    @Test fun `nothing typed is empty`() {
        assertEquals(Result.Empty, AmountValidator.validate(null, 100_000))
        assertEquals(Result.Empty, AmountValidator.validate(0, 100_000))
    }

    @Test fun `minimum is one pound at the boundary`() {
        assertEquals(Result.TooLow(100), AmountValidator.validate(99, 100_000))
        assertEquals(Result.Ok, AmountValidator.validate(100, 100_000))
    }

    @Test fun `cannot exceed the remaining allowance at the boundary`() {
        assertEquals(Result.Ok, AmountValidator.validate(300_000, 300_000))
        assertEquals(Result.OverAllowance(300_000), AmountValidator.validate(300_001, 300_000))
    }

    @Test fun `no account chosen means no allowance check yet`() =
        assertEquals(Result.Ok, AmountValidator.validate(99_999_999, null))
}
