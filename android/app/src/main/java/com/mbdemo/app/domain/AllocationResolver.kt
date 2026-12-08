package com.mbdemo.app.domain

import com.mbdemo.app.data.AccountType
import com.mbdemo.app.data.Destination

/**
 * Which balance a deposit goes into (test plan risk #3).
 * Mirrors backend/functions/src/domain/allocation.ts. The server has the final say.
 */
object AllocationResolver {

    /** Only investment products let the customer choose between Cash and Investment. */
    fun canChooseDestination(type: AccountType): Boolean = type == AccountType.SS_ISA

    /** The destination that will actually be used: if nothing is chosen, Cash. */
    fun resolve(type: AccountType, chosen: Destination?): Destination =
        if (canChooseDestination(type)) chosen ?: Destination.CASH else Destination.CASH
}
