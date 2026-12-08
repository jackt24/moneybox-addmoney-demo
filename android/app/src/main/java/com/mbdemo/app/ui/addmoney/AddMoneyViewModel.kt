package com.mbdemo.app.ui.addmoney

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.mbdemo.app.data.AccountDto
import com.mbdemo.app.data.ApiResult
import com.mbdemo.app.data.CreateDepositRequest
import com.mbdemo.app.data.DepositDto
import com.mbdemo.app.data.DepositStatus
import com.mbdemo.app.data.Destination
import com.mbdemo.app.data.Method
import com.mbdemo.app.data.MbDemoRepository
import com.mbdemo.app.deeplink.PaymentReturn
import com.mbdemo.app.deeplink.PaymentReturnBus
import com.mbdemo.app.domain.AllocationResolver
import com.mbdemo.app.domain.AmountInput
import com.mbdemo.app.domain.AmountValidator
import com.mbdemo.app.domain.Money
import com.mbdemo.app.telemetry.Events
import com.mbdemo.app.telemetry.Telemetry
import com.mbdemo.app.telemetry.Traces
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.util.UUID

enum class Sheet { ACCOUNT, DESTINATION, METHOD }

/** Where the customer is in the journey. */
sealed interface Stage {
    /** Typing an amount and choosing account / destination. */
    data object Entry : Stage

    /** Creating the deposit ("Taking you to your bank" for IBT). */
    data class Submitting(val method: Method) : Stage

    /**
     * The bank page is open. [askCustomer] = they came back without a result (closed the tab, or the
     * return link failed), so we ask what happened instead of guessing.
     */
    data class AwaitingBank(val deposit: DepositDto, val askCustomer: Boolean = false, val note: String? = null) : Stage

    /** Asking the server what happened to the payment. */
    data class Checking(val deposit: DepositDto) : Stage

    data class Failed(val title: String, val message: String, val canRetry: Boolean) : Stage
}

data class AddMoneyState(
    val loading: Boolean = true,
    val loadError: String? = null,
    val ibtEligible: Boolean = false,
    val accounts: List<AccountDto> = emptyList(),
    val amount: AmountInput = AmountInput(),
    val selectedAccountId: String? = null,
    val chosenDestination: Destination? = null,
    val showErrors: Boolean = false,
    val sheet: Sheet? = null,
    val stage: Stage = Stage.Entry,
) {
    val selectedAccount: AccountDto? get() = accounts.firstOrNull { it.id == selectedAccountId }
    val amountPence: Long? get() = amount.toPence()
    val validation: AmountValidator.Result get() = AmountValidator.validate(amountPence, selectedAccount?.maxDepositPence)
    val canChooseDestination: Boolean get() = selectedAccount?.let { AllocationResolver.canChooseDestination(it.type) } == true

    /** The destination that will be used, after applying the default-to-Cash rule. */
    val effectiveDestination: Destination?
        get() = selectedAccount?.let { AllocationResolver.resolve(it.type, chosenDestination) }

    /** Error to show under the amount, if any. Over-allowance shows straight away; the rest after Continue. */
    val amountError: String?
        get() = when (val v = validation) {
            is AmountValidator.Result.OverAllowance ->
                if (v.maxPence == 0L) "You've used all of this year's allowance for this account"
                else "You can add up to ${Money.format(v.maxPence)} to this account this tax year"
            is AmountValidator.Result.TooLow -> if (showErrors) "The minimum is ${Money.format(v.minPence)}" else null
            AmountValidator.Result.Empty -> if (showErrors) "Enter an amount" else null
            AmountValidator.Result.Ok -> if (showErrors && selectedAccount == null) "Choose an account" else null
        }
}

sealed interface Effect {
    data class OpenBank(val url: String) : Effect

    /** Journey finished: go back to Home and show [message]. */
    data class Finish(val message: String?) : Effect
}

class AddMoneyViewModel(
    private val repository: MbDemoRepository,
    private val telemetry: Telemetry,
    private val paymentReturns: PaymentReturnBus,
    private val returnUrl: String,
    private val newIdempotencyKey: () -> String = { UUID.randomUUID().toString() },
    /** How long to wait after coming back from the bank before assuming the return link isn't coming. */
    private val returnGraceMs: Long = 1_500,
    private val confirmAttempts: Int = 5,
    private val confirmIntervalMs: Long = 2_000,
) : ViewModel() {

    private val _state = MutableStateFlow(AddMoneyState())
    val state: StateFlow<AddMoneyState> = _state.asStateFlow()

    private val _effects = Channel<Effect>(Channel.BUFFERED)
    val effects = _effects.receiveAsFlow()

    /** One key per attempt: a retried request after a network error must not create a second deposit. */
    private var idempotencyKey: String? = null
    private var lastMethod: Method = Method.IBT
    private var leftForBank = false

    init {
        telemetry.event(Events.ADD_MONEY_START)
        load()
        viewModelScope.launch {
            paymentReturns.pending.filterNotNull().collect(::onPaymentReturn)
        }
    }

    fun load() {
        _state.update { it.copy(loading = true, loadError = null) }
        viewModelScope.launch {
            when (val r = repository.overview()) {
                is ApiResult.Ok -> _state.update {
                    it.copy(
                        loading = false,
                        accounts = r.value.accounts,
                        ibtEligible = r.value.user.ibtEligible,
                        selectedAccountId = it.selectedAccountId ?: r.value.accounts.singleOrNull()?.id,
                    )
                }
                is ApiResult.Err -> _state.update { it.copy(loading = false, loadError = r.message) }
            }
        }
    }

    // ---- Entry ----------------------------------------------------------------------------

    fun onKey(key: Char) = _state.update { it.copy(amount = it.amount.press(key), showErrors = false) }

    fun onBackspace() = _state.update { it.copy(amount = it.amount.backspace(), showErrors = false) }

    fun openSheet(sheet: Sheet) = _state.update { it.copy(sheet = sheet) }

    fun dismissSheet() = _state.update { it.copy(sheet = null) }

    fun selectAccount(id: String) {
        val account = _state.value.accounts.firstOrNull { it.id == id } ?: return
        telemetry.event(Events.ACCOUNT_SELECTED, mapOf("account_type" to account.type.name))
        _state.update {
            it.copy(
                selectedAccountId = id,
                // A destination only means something for investment products.
                chosenDestination = if (AllocationResolver.canChooseDestination(account.type)) it.chosenDestination else null,
                sheet = null,
                showErrors = false,
            )
        }
    }

    fun chooseDestination(destination: Destination) {
        telemetry.event(Events.DESTINATION_SELECTED, mapOf("destination" to destination.name))
        _state.update { it.copy(chosenDestination = destination, sheet = null) }
    }

    fun onContinue() {
        val s = _state.value
        when {
            s.selectedAccount == null && s.validation != AmountValidator.Result.Empty ->
                _state.update { it.copy(showErrors = true, sheet = Sheet.ACCOUNT) }
            s.validation != AmountValidator.Result.Ok || s.selectedAccount == null ->
                _state.update { it.copy(showErrors = true) }
            else -> _state.update { it.copy(sheet = Sheet.METHOD) }
        }
    }

    // ---- Submit ---------------------------------------------------------------------------

    fun chooseMethod(method: Method) {
        if (method == Method.IBT && !_state.value.ibtEligible) return
        telemetry.event(Events.METHOD_SELECTED, mapOf("method" to method.name))
        if (method == Method.IBT) telemetry.startTrace(Traces.TIME_TO_PROCESSING)
        lastMethod = method
        idempotencyKey = newIdempotencyKey()
        _state.update { it.copy(sheet = null) }
        submit()
    }

    private fun submit() {
        val s = _state.value
        val account = s.selectedAccount ?: return
        val amount = s.amountPence ?: return
        val method = lastMethod
        val key = idempotencyKey ?: newIdempotencyKey().also { idempotencyKey = it }
        _state.update { it.copy(stage = Stage.Submitting(method)) }

        viewModelScope.launch {
            if (method == Method.IBT) telemetry.startTrace(Traces.IBT_CREATE_DEPOSIT)
            val result = repository.createDeposit(
                key,
                CreateDepositRequest(
                    accountId = account.id,
                    amountPence = amount,
                    method = method,
                    // Not chosen -> not sent: the server applies the default (Cash). BDD scenario 4.
                    destination = if (s.canChooseDestination) s.chosenDestination else null,
                    returnUrl = if (method == Method.IBT) returnUrl else null,
                ),
            )
            if (method == Method.IBT) telemetry.stopTrace(Traces.IBT_CREATE_DEPOSIT, mapOf("ok" to (result is ApiResult.Ok).toString()))

            when (result) {
                is ApiResult.Ok -> onDepositCreated(result.value)
                is ApiResult.Err -> fail(result, method)
            }
        }
    }

    private fun onDepositCreated(deposit: DepositDto) {
        if (deposit.method == Method.COLLECTION) {
            telemetry.event(Events.COLLECTION_SCHEDULED, mapOf("amount_pence" to deposit.amountPence))
            finish("${Money.format(deposit.amountPence)} will be added to your next collection")
            return
        }
        val url = deposit.authUrl
        if (url == null || deposit.status != DepositStatus.AWAITING_AUTH) {
            // e.g. a replayed key for a deposit that already finished: let the status check explain it.
            confirmStatus(deposit)
            return
        }
        telemetry.event(Events.IBT_REDIRECT, mapOf("account_type" to deposit.accountType.name))
        _state.update { it.copy(stage = Stage.AwaitingBank(deposit)) }
        _effects.trySend(Effect.OpenBank(url))
    }

    // ---- Coming back from the bank --------------------------------------------------------

    /** The return deep link arrived. */
    private fun onPaymentReturn(event: PaymentReturn) {
        val deposit = (_state.value.stage as? Stage.AwaitingBank)?.deposit ?: return
        if (deposit.id != event.depositId || !paymentReturns.consume(event)) return
        telemetry.event(Events.IBT_RETURN, mapOf("result" to event.result.name.lowercase(), "via" to "deep_link"))
        confirmStatus(deposit, expectApproval = event.result == PaymentReturn.Result.APPROVED)
    }

    fun onScreenPaused() {
        leftForBank = _state.value.stage is Stage.AwaitingBank
    }

    /**
     * The app is visible again. If we went to the bank and no return link arrives shortly, the customer
     * probably closed the bank page, or the link failed (test plan risk #4), so check with the server.
     */
    fun onScreenResumed() {
        if (!leftForBank) return
        leftForBank = false
        viewModelScope.launch {
            delay(returnGraceMs)
            val stage = _state.value.stage as? Stage.AwaitingBank ?: return@launch
            if (stage.askCustomer) return@launch
            telemetry.event(Events.IBT_RETURN, mapOf("result" to "unknown", "via" to "app_resume"))
            confirmStatus(stage.deposit, askIfUnfinished = true)
        }
    }

    fun reopenBank() {
        val stage = _state.value.stage as? Stage.AwaitingBank ?: return
        stage.deposit.authUrl?.let { url ->
            _state.update { it.copy(stage = stage.copy(askCustomer = false, note = null)) }
            _effects.trySend(Effect.OpenBank(url))
        }
    }

    fun checkAgain() {
        val stage = _state.value.stage as? Stage.AwaitingBank ?: return
        confirmStatus(stage.deposit, askIfUnfinished = true)
    }

    fun cancelPayment() {
        val stage = _state.value.stage as? Stage.AwaitingBank ?: return
        _state.update { it.copy(stage = Stage.Checking(stage.deposit)) }
        viewModelScope.launch {
            when (val r = repository.cancelDeposit(stage.deposit.id)) {
                is ApiResult.Ok -> onStatus(r.value, askIfUnfinished = true)
                // e.g. the bank approved it a moment ago, so it can't be cancelled: show the real status.
                is ApiResult.Err -> confirmStatus(stage.deposit, askIfUnfinished = true)
            }
        }
    }

    fun onBankCouldNotOpen() {
        val stage = _state.value.stage as? Stage.AwaitingBank ?: return
        _state.update {
            it.copy(stage = stage.copy(askCustomer = true, note = "We couldn't open your bank. Please try again."))
        }
    }

    /**
     * Ask the server for the real status. When the customer says they approved, the webhook can lag
     * behind the return link, so retry a few times before asking them what happened.
     */
    private fun confirmStatus(deposit: DepositDto, expectApproval: Boolean = false, askIfUnfinished: Boolean = true) {
        _state.update { it.copy(stage = Stage.Checking(deposit)) }
        viewModelScope.launch {
            val attempts = if (expectApproval) confirmAttempts else 1
            repeat(attempts) { attempt ->
                when (val r = repository.deposit(deposit.id)) {
                    is ApiResult.Ok -> {
                        val stillWaiting = r.value.status == DepositStatus.AWAITING_AUTH
                        if (!stillWaiting || attempt == attempts - 1) {
                            onStatus(r.value, askIfUnfinished)
                            return@launch
                        }
                    }
                    is ApiResult.Err -> if (attempt == attempts - 1) {
                        _state.update {
                            it.copy(stage = Stage.AwaitingBank(deposit, askCustomer = true, note = r.message))
                        }
                        return@launch
                    }
                }
                delay(confirmIntervalMs)
            }
        }
    }

    private fun onStatus(deposit: DepositDto, askIfUnfinished: Boolean) {
        when (deposit.status) {
            DepositStatus.PROCESSING, DepositStatus.CLEARED -> {
                telemetry.event(Events.DEPOSIT_PROCESSING, mapOf("amount_pence" to deposit.amountPence))
                telemetry.stopTrace(Traces.TIME_TO_PROCESSING, mapOf("account_type" to deposit.accountType.name))
                finish("${Money.format(deposit.amountPence)} is on its way. It'll show as processing until it clears.")
            }
            DepositStatus.REJECTED -> failed(
                "Payment declined",
                "Your bank declined the payment. No money has left your account.",
                reason = "rejected",
            )
            DepositStatus.ABANDONED -> failed(
                "Payment cancelled",
                "The payment wasn't completed. No money has left your account.",
                reason = "abandoned",
            )
            DepositStatus.AWAITING_AUTH, DepositStatus.CREATED -> _state.update {
                it.copy(stage = Stage.AwaitingBank(deposit, askCustomer = askIfUnfinished))
            }
            DepositStatus.SCHEDULED -> finish(null)
        }
    }

    // ---- Failure / finish -----------------------------------------------------------------

    private fun fail(error: ApiResult.Err, method: Method) {
        val (title, retry) = when (error.code) {
            "USER_NOT_ELIGIBLE" -> "Instant transfer unavailable" to false
            "LISA_LIMIT_EXCEEDED", "ISA_LIMIT_EXCEEDED", "AMOUNT_TOO_LOW" -> "Check the amount" to false
            "PROVIDER_UNAVAILABLE" -> "Your bank can't be reached" to true
            ApiResult.NETWORK -> "No connection" to true
            else -> "Something went wrong" to true
        }
        // Only a network error keeps the key: the request may have reached the server, so a retry must
        // find that same deposit rather than create a second one.
        failed(title, error.message, reason = error.code.lowercase(), canRetry = retry, method = method, keepKey = error.isNetwork)
    }

    private fun failed(
        title: String,
        message: String,
        reason: String,
        canRetry: Boolean = true,
        method: Method = lastMethod,
        keepKey: Boolean = false,
    ) {
        // A finished attempt (declined, cancelled, refused) must never be replayed by "Try again".
        if (!keepKey) idempotencyKey = null
        telemetry.event(Events.DEPOSIT_FAILED, mapOf("reason" to reason, "method" to method.name))
        if (method == Method.IBT) telemetry.stopTrace(Traces.TIME_TO_PROCESSING, mapOf("result" to reason))
        _state.update { it.copy(stage = Stage.Failed(title, message, canRetry)) }
    }

    /** "Try again" from the failure screen: same amount and account, straight back to the method choice. */
    fun retry() {
        val failed = _state.value.stage as? Stage.Failed ?: return
        if (!failed.canRetry) return
        if (idempotencyKey != null) {
            // Network error: resend the same request with the same key.
            if (lastMethod == Method.IBT) telemetry.startTrace(Traces.TIME_TO_PROCESSING)
            submit()
        } else {
            _state.update { it.copy(stage = Stage.Entry, sheet = Sheet.METHOD) }
        }
    }

    /** Back to editing the amount after a failure. */
    fun backToEntry() = _state.update { it.copy(stage = Stage.Entry, sheet = null) }

    private fun finish(message: String?) {
        _effects.trySend(Effect.Finish(message))
    }
}
