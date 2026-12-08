package com.mbdemo.app.data

import kotlinx.serialization.Serializable

// Wire models for the Cloud Functions API (backend/functions/src/api/app.ts).

@Serializable
enum class AccountType { LISA, SS_ISA }

@Serializable
enum class Destination { CASH, INVESTMENT }

@Serializable
enum class Method { IBT, COLLECTION }

@Serializable
enum class DepositStatus { CREATED, AWAITING_AUTH, PROCESSING, CLEARED, REJECTED, ABANDONED, SCHEDULED }

@Serializable
data class UserDto(
    val uid: String,
    val email: String,
    val firstName: String,
    val ibtEligible: Boolean,
)

@Serializable
data class AccountDto(
    val id: String,
    val type: AccountType,
    val name: String,
    val cashBalancePence: Long,
    val investmentBalancePence: Long,
    val balancePence: Long,
    val processingPence: Long = 0,
    /** Largest deposit allowed right now (remaining LISA / ISA allowance). */
    val maxDepositPence: Long,
)

@Serializable
data class DepositDto(
    val id: String,
    val accountId: String,
    val accountType: AccountType,
    val amountPence: Long,
    val destination: Destination,
    val method: Method,
    val status: DepositStatus,
    val authUrl: String? = null,
    val createdAt: String,
)

@Serializable
data class Overview(
    val user: UserDto,
    val totalValuePence: Long,
    val processingTotalPence: Long,
    val upcomingCollectionPence: Long,
    val accounts: List<AccountDto>,
    val recentDeposits: List<DepositDto> = emptyList(),
)

@Serializable
data class CreateDepositRequest(
    val accountId: String,
    val amountPence: Long,
    val method: Method,
    /** Left out when the customer didn't choose: the server defaults to CASH. */
    val destination: Destination? = null,
    val returnUrl: String? = null,
)

@Serializable
data class DepositEnvelope(val deposit: DepositDto)

@Serializable
data class ErrorEnvelope(val error: ErrorBody)

@Serializable
data class ErrorBody(val code: String, val message: String)
