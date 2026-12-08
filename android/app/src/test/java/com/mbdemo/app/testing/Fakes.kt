package com.mbdemo.app.testing

import com.mbdemo.app.data.AccountDto
import com.mbdemo.app.data.AccountType
import com.mbdemo.app.data.ApiResult
import com.mbdemo.app.data.CreateDepositRequest
import com.mbdemo.app.data.DepositDto
import com.mbdemo.app.data.DepositStatus
import com.mbdemo.app.data.Destination
import com.mbdemo.app.data.MbDemoRepository
import com.mbdemo.app.data.Overview
import com.mbdemo.app.data.UserDto
import com.mbdemo.app.telemetry.Telemetry
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import org.junit.rules.TestWatcher
import org.junit.runner.Description

class MainDispatcherRule(val dispatcher: TestDispatcher = StandardTestDispatcher()) : TestWatcher() {
    override fun starting(description: Description) = Dispatchers.setMain(dispatcher)
    override fun finished(description: Description) = Dispatchers.resetMain()
}

val LISA = AccountDto("lisa", AccountType.LISA, "Lifetime ISA", 280_000, 0, 280_000, 0, maxDepositPence = 300_000)
val SS_ISA = AccountDto("ss-isa", AccountType.SS_ISA, "Stocks & Shares ISA", 100_000, 427_280, 527_280, 0, maxDepositPence = 1_600_000)

fun overview(eligible: Boolean = true, accounts: List<AccountDto> = listOf(LISA, SS_ISA)) = Overview(
    user = UserDto("user-alex", "alex@mbdemo.test", "Alex", eligible),
    totalValuePence = accounts.sumOf { it.balancePence },
    processingTotalPence = 0,
    upcomingCollectionPence = 0,
    accounts = accounts,
)

/** Scriptable fake of the API. Records every createDeposit call. */
class FakeRepository(var overviewResult: ApiResult<Overview> = ApiResult.Ok(overview())) : MbDemoRepository {
    val created = mutableListOf<Pair<String, CreateDepositRequest>>()
    var createResult: ((CreateDepositRequest) -> ApiResult<DepositDto>)? = null
    /** Statuses returned by successive deposit() calls (last one repeats). */
    val statuses = ArrayDeque<DepositStatus>()
    var cancelled = 0

    override suspend fun overview() = overviewResult

    override suspend fun createDeposit(idempotencyKey: String, request: CreateDepositRequest): ApiResult<DepositDto> {
        created += idempotencyKey to request
        return createResult?.invoke(request) ?: ApiResult.Ok(deposit(request, DepositStatus.AWAITING_AUTH))
    }

    override suspend fun deposit(id: String): ApiResult<DepositDto> {
        val status = if (statuses.size > 1) statuses.removeFirst() else statuses.firstOrNull() ?: DepositStatus.PROCESSING
        return ApiResult.Ok(deposit(created.last().second, status))
    }

    override suspend fun cancelDeposit(id: String): ApiResult<DepositDto> {
        cancelled++
        return ApiResult.Ok(deposit(created.last().second, DepositStatus.ABANDONED))
    }

    companion object {
        fun deposit(r: CreateDepositRequest, status: DepositStatus) = DepositDto(
            id = "dep_1",
            accountId = r.accountId,
            accountType = if (r.accountId == "lisa") AccountType.LISA else AccountType.SS_ISA,
            amountPence = r.amountPence,
            destination = r.destination ?: Destination.CASH,
            method = r.method,
            status = status,
            authUrl = if (status == DepositStatus.AWAITING_AUTH) "http://bank.test/?payment_id=p1" else null,
            createdAt = "2026-12-08T09:00:00Z",
        )
    }
}

class FakeTelemetry : Telemetry {
    val events = mutableListOf<String>()
    val traces = mutableListOf<String>()
    override fun event(name: String, params: Map<String, Any?>) {
        events += name
    }
    override fun startTrace(name: String) {
        traces += "start:$name"
    }
    override fun stopTrace(name: String, attributes: Map<String, String>) {
        traces += "stop:$name"
    }
}
