package com.mbdemo.app.domain

import com.mbdemo.app.data.AccountType
import com.mbdemo.app.data.Destination
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Test plan risk #3: the deposit must land in the right balance. */
class AllocationResolverTest {
    @Test fun `only a Stocks and Shares ISA offers a choice`() {
        assertTrue(AllocationResolver.canChooseDestination(AccountType.SS_ISA))
        assertFalse(AllocationResolver.canChooseDestination(AccountType.LISA))
    }

    @Test fun `Stocks and Shares ISA defaults to Cash`() =
        assertEquals(Destination.CASH, AllocationResolver.resolve(AccountType.SS_ISA, null))

    @Test fun `Stocks and Shares ISA honours the choice`() {
        assertEquals(Destination.INVESTMENT, AllocationResolver.resolve(AccountType.SS_ISA, Destination.INVESTMENT))
        assertEquals(Destination.CASH, AllocationResolver.resolve(AccountType.SS_ISA, Destination.CASH))
    }

    @Test fun `Lifetime ISA is always Cash`() =
        assertEquals(Destination.CASH, AllocationResolver.resolve(AccountType.LISA, Destination.INVESTMENT))
}
