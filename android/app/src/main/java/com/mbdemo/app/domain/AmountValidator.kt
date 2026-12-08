package com.mbdemo.app.domain

/** Client-side checks so the customer gets instant feedback. The server re-checks everything. */
object AmountValidator {
    const val MIN_DEPOSIT_PENCE = 100L

    sealed interface Result {
        data object Ok : Result
        data object Empty : Result
        data class TooLow(val minPence: Long) : Result
        /** Over the remaining allowance for this account (LISA £4k / ISA £20k per year). */
        data class OverAllowance(val maxPence: Long) : Result
    }

    fun validate(amountPence: Long?, maxDepositPence: Long?): Result = when {
        amountPence == null || amountPence == 0L -> Result.Empty
        amountPence < MIN_DEPOSIT_PENCE -> Result.TooLow(MIN_DEPOSIT_PENCE)
        maxDepositPence != null && amountPence > maxDepositPence -> Result.OverAllowance(maxDepositPence)
        else -> Result.Ok
    }
}
