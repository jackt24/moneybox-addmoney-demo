package com.mbdemo.app.ui.addmoney

import app.cash.turbine.test
import com.mbdemo.app.data.ApiResult
import com.mbdemo.app.data.DepositStatus
import com.mbdemo.app.data.Destination
import com.mbdemo.app.data.Method
import com.mbdemo.app.deeplink.PaymentReturn
import com.mbdemo.app.deeplink.PaymentReturnBus
import com.mbdemo.app.telemetry.Events
import com.mbdemo.app.testing.FakeRepository
import com.mbdemo.app.testing.FakeTelemetry
import com.mbdemo.app.testing.MainDispatcherRule
import com.mbdemo.app.testing.overview
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.filterIsInstance
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class AddMoneyViewModelTest {
    @get:Rule val main = MainDispatcherRule()

    private val repo = FakeRepository()
    private val telemetry = FakeTelemetry()
    private val bus = PaymentReturnBus()
    private var keyCounter = 0

    private fun vm() = AddMoneyViewModel(
        repository = repo,
        telemetry = telemetry,
        paymentReturns = bus,
        returnUrl = "mbdemo-dev://payment-return",
        newIdempotencyKey = { "key-${++keyCounter}" },
    )

    private fun AddMoneyViewModel.type(amount: String) = amount.forEach(::onKey)

    // ---- BDD scenarios from the test plan, at the view model level ----

    @Test fun `scenario 1 - LISA via IBT sends a Cash deposit to the bank`() = runTest {
        val vm = vm()
        advanceUntilIdle()
        vm.type("200")
        vm.selectAccount("lisa")
        vm.onContinue()
        assertEquals(Sheet.METHOD, vm.state.value.sheet)

        vm.effects.test {
            vm.chooseMethod(Method.IBT)
            assertEquals(Effect.OpenBank("http://bank.test/?payment_id=p1"), awaitItem())
        }
        val (_, request) = repo.created.single()
        assertEquals(20_000L, request.amountPence)
        assertNull("LISA never sends a destination", request.destination)
        assertEquals("mbdemo-dev://payment-return", request.returnUrl)
        assertTrue(vm.state.value.stage is Stage.AwaitingBank)
    }

    @Test fun `scenario 2 and 3 - the chosen Stocks and Shares destination is sent`() = runTest {
        for (destination in Destination.entries) {
            val vm = vm()
            advanceUntilIdle()
            vm.type("200")
            vm.selectAccount("ss-isa")
            vm.chooseDestination(destination)
            vm.onContinue()
            vm.chooseMethod(Method.IBT)
            advanceUntilIdle()
            assertEquals(destination, repo.created.last().second.destination)
        }
    }

    @Test fun `scenario 4 - no destination chosen is sent as null and shown as Cash`() = runTest {
        val vm = vm()
        advanceUntilIdle()
        vm.type("200")
        vm.selectAccount("ss-isa")
        assertEquals(Destination.CASH, vm.state.value.effectiveDestination)
        vm.onContinue()
        vm.chooseMethod(Method.IBT)
        advanceUntilIdle()
        assertNull(repo.created.single().second.destination)
    }

    // ---- Validation ----

    @Test fun `continue with nothing typed shows an error and no method sheet`() = runTest {
        val vm = vm()
        advanceUntilIdle()
        vm.selectAccount("lisa")
        vm.onContinue()
        assertEquals("Enter an amount", vm.state.value.amountError)
        assertNull(vm.state.value.sheet)
    }

    @Test fun `over the LISA allowance is flagged straight away`() = runTest {
        val vm = vm()
        advanceUntilIdle()
        vm.selectAccount("lisa")
        vm.type("3000.01")
        assertEquals("You can add up to £3,000.00 to this account this tax year", vm.state.value.amountError)
    }

    @Test fun `switching from S&S to LISA clears the destination`() = runTest {
        val vm = vm()
        advanceUntilIdle()
        vm.selectAccount("ss-isa")
        vm.chooseDestination(Destination.INVESTMENT)
        vm.selectAccount("lisa")
        assertNull(vm.state.value.chosenDestination)
    }

    @Test fun `ineligible customer cannot choose IBT`() = runTest {
        repo.overviewResult = ApiResult.Ok(overview(eligible = false))
        val vm = vm()
        advanceUntilIdle()
        vm.type("10")
        vm.selectAccount("lisa")
        vm.onContinue()
        vm.chooseMethod(Method.IBT)
        advanceUntilIdle()
        assertTrue(repo.created.isEmpty())
    }

    // ---- Coming back from the bank ----

    private suspend fun kotlinx.coroutines.test.TestScope.atBank(): AddMoneyViewModel {
        val vm = vm()
        advanceUntilIdle()
        vm.type("200")
        vm.selectAccount("lisa")
        vm.onContinue()
        vm.chooseMethod(Method.IBT)
        advanceUntilIdle()
        return vm
    }

    @Test fun `approved deep link confirms with the server and finishes`() = runTest {
        val vm = atBank()
        repo.statuses += DepositStatus.PROCESSING
        vm.effects.filterIsInstance<Effect.Finish>().test {
            bus.publish(PaymentReturn("dep_1", PaymentReturn.Result.APPROVED))
            advanceUntilIdle()
            val finish = awaitItem()
            assertEquals("£200.00 is on its way. It'll show as processing until it clears.", finish.message)
        }
        assertNull("event consumed", bus.pending.value)
        assertTrue(Events.DEPOSIT_PROCESSING in telemetry.events)
    }

    @Test fun `approved but webhook still pending - keeps checking before giving up`() = runTest {
        val vm = atBank()
        repo.statuses.addAll(listOf(DepositStatus.AWAITING_AUTH, DepositStatus.AWAITING_AUTH, DepositStatus.PROCESSING))
        vm.effects.filterIsInstance<Effect.Finish>().test {
            bus.publish(PaymentReturn("dep_1", PaymentReturn.Result.APPROVED))
            advanceUntilIdle()
            assertTrue(awaitItem() is Effect.Finish)
        }
    }

    @Test fun `rejected at the bank shows a retryable failure`() = runTest {
        val vm = atBank()
        repo.statuses += DepositStatus.REJECTED
        bus.publish(PaymentReturn("dep_1", PaymentReturn.Result.REJECTED))
        advanceUntilIdle()
        val stage = vm.state.value.stage as Stage.Failed
        assertEquals("Payment declined", stage.title)
        assertTrue(stage.canRetry)
    }

    @Test fun `deep link for another deposit is ignored`() = runTest {
        val vm = atBank()
        bus.publish(PaymentReturn("dep_other", PaymentReturn.Result.APPROVED))
        advanceUntilIdle()
        assertTrue(vm.state.value.stage is Stage.AwaitingBank)
        assertEquals("left for whoever owns it", "dep_other", bus.pending.value?.depositId)
    }

    @Test fun `came back without a deep link - asks the customer (risk 4)`() = runTest {
        val vm = atBank()
        repo.statuses += DepositStatus.AWAITING_AUTH
        vm.onScreenPaused()
        vm.onScreenResumed()
        advanceTimeBy(1_000)
        assertFalse((vm.state.value.stage as Stage.AwaitingBank).askCustomer)
        advanceUntilIdle()
        assertTrue((vm.state.value.stage as Stage.AwaitingBank).askCustomer)
    }

    @Test fun `came back without a deep link but the payment went through - finishes anyway`() = runTest {
        val vm = atBank()
        repo.statuses += DepositStatus.PROCESSING
        vm.effects.filterIsInstance<Effect.Finish>().test {
            vm.onScreenPaused()
            vm.onScreenResumed()
            advanceUntilIdle()
            assertTrue(awaitItem() is Effect.Finish)
        }
    }

    @Test fun `customer cancels while waiting`() = runTest {
        val vm = atBank()
        repo.statuses += DepositStatus.AWAITING_AUTH
        vm.onScreenPaused()
        vm.onScreenResumed()
        advanceUntilIdle()
        vm.cancelPayment()
        advanceUntilIdle()
        assertEquals(1, repo.cancelled)
        assertEquals("Payment cancelled", (vm.state.value.stage as Stage.Failed).title)
    }

    // ---- Idempotency on retry ----

    @Test fun `network error retry reuses the same Idempotency-Key`() = runTest {
        var fail = true
        repo.createResult = { r ->
            if (fail) ApiResult.Err(ApiResult.NETWORK, "offline")
            else ApiResult.Ok(FakeRepository.deposit(r, DepositStatus.AWAITING_AUTH))
        }
        val vm = atBank()
        assertEquals("No connection", (vm.state.value.stage as Stage.Failed).title)
        fail = false
        vm.retry()
        advanceUntilIdle()
        assertEquals(listOf("key-1", "key-1"), repo.created.map { it.first })
    }

    @Test fun `provider error retry uses a new Idempotency-Key`() = runTest {
        repo.createResult = { ApiResult.Err("PROVIDER_UNAVAILABLE", "down", 502) }
        val vm = atBank()
        vm.retry()
        assertEquals(Sheet.METHOD, vm.state.value.sheet)
        repo.createResult = null
        vm.chooseMethod(Method.IBT)
        advanceUntilIdle()
        assertEquals(listOf("key-1", "key-2"), repo.created.map { it.first })
    }

    @Test fun `try again after a declined payment starts a new deposit with a new key`() = runTest {
        // Found in exploratory testing: the retry reused the old key, so the server replayed the old
        // REJECTED deposit and the customer could never pay.
        val vm = atBank()
        repo.statuses += DepositStatus.REJECTED
        bus.publish(PaymentReturn("dep_1", PaymentReturn.Result.REJECTED))
        advanceUntilIdle()
        vm.retry()
        assertEquals(Sheet.METHOD, vm.state.value.sheet)
        repo.statuses.clear()
        vm.chooseMethod(Method.IBT)
        advanceUntilIdle()
        assertEquals(listOf("key-1", "key-2"), repo.created.map { it.first })
        assertTrue(vm.state.value.stage is Stage.AwaitingBank)
    }

    // ---- Weekly Collection (existing flow, regression target) ----

    @Test fun `add to next collection finishes without going to the bank`() = runTest {
        repo.createResult = { r -> ApiResult.Ok(FakeRepository.deposit(r, DepositStatus.SCHEDULED)) }
        val vm = vm()
        advanceUntilIdle()
        vm.type("25")
        vm.selectAccount("lisa")
        vm.onContinue()
        vm.effects.test {
            vm.chooseMethod(Method.COLLECTION)
            advanceUntilIdle()
            assertEquals(Effect.Finish("£25.00 will be added to your next collection"), awaitItem())
        }
        assertNull(repo.created.single().second.returnUrl)
    }

    // ---- Analytics funnel ----

    @Test fun `funnel events fire in order`() = runTest {
        val vm = atBank()
        repo.statuses += DepositStatus.PROCESSING
        bus.publish(PaymentReturn("dep_1", PaymentReturn.Result.APPROVED))
        advanceUntilIdle()
        assertEquals(
            listOf(
                Events.ADD_MONEY_START,
                Events.ACCOUNT_SELECTED,
                Events.METHOD_SELECTED,
                Events.IBT_REDIRECT,
                Events.IBT_RETURN,
                Events.DEPOSIT_PROCESSING,
            ),
            telemetry.events,
        )
    }
}
