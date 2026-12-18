package com.mbdemo.app.ui.addmoney

import android.content.ActivityNotFoundException
import android.content.Context
import android.net.Uri
import androidx.browser.customtabs.CustomTabsIntent
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Backspace
import androidx.compose.material.icons.filled.Bolt
import androidx.compose.material.icons.filled.CalendarMonth
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.ErrorOutline
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedCard
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.testTagsAsResourceId
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.mbdemo.app.data.Destination
import com.mbdemo.app.data.Method
import com.mbdemo.app.domain.Money
import com.mbdemo.app.ui.TestTags
import com.mbdemo.app.ui.components.BusyState
import com.mbdemo.app.ui.components.CenteredColumn
import com.mbdemo.app.ui.components.Pill
import com.mbdemo.app.ui.components.SelectorField
import com.mbdemo.app.ui.tagged
import com.mbdemo.app.ui.theme.AmountStyle

@Composable
fun AddMoneyScreen(vm: AddMoneyViewModel, onClose: (message: String?) -> Unit) {
    val state by vm.state.collectAsStateWithLifecycle()
    val context = LocalContext.current

    LaunchedEffect(vm) {
        vm.effects.collect { effect ->
            when (effect) {
                is Effect.OpenBank -> if (!openInCustomTab(context, effect.url)) vm.onBankCouldNotOpen()
                is Effect.Finish -> onClose(effect.message)
            }
        }
    }
    LifecycleResumeEffect(vm) {
        vm.onScreenResumed()
        onPauseOrDispose { vm.onScreenPaused() }
    }

    AddMoneyContent(
        state = state,
        onClose = { onClose(null) },
        onKey = vm::onKey,
        onBackspace = vm::onBackspace,
        onOpenSheet = vm::openSheet,
        onDismissSheet = vm::dismissSheet,
        onSelectAccount = vm::selectAccount,
        onChooseDestination = vm::chooseDestination,
        onContinue = vm::onContinue,
        onChooseMethod = vm::chooseMethod,
        onReload = vm::load,
        onReopenBank = vm::reopenBank,
        onCheckAgain = vm::checkAgain,
        onCancelPayment = vm::cancelPayment,
        onRetry = vm::retry,
        onBackToEntry = vm::backToEntry,
    )
}

/** Opens the bank in a Custom Tab: a real switch away from the app, like Plaid opening a banking app. */
private fun openInCustomTab(context: Context, url: String): Boolean = try {
    CustomTabsIntent.Builder().setShowTitle(true).build().launchUrl(context, Uri.parse(url))
    true
} catch (e: ActivityNotFoundException) {
    false
}

/** Stateless UI, so it can be shown in previews and Compose UI tests with any state. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AddMoneyContent(
    state: AddMoneyState,
    onClose: () -> Unit,
    onKey: (Char) -> Unit,
    onBackspace: () -> Unit,
    onOpenSheet: (Sheet) -> Unit,
    onDismissSheet: () -> Unit,
    onSelectAccount: (String) -> Unit,
    onChooseDestination: (Destination) -> Unit,
    onContinue: () -> Unit,
    onChooseMethod: (Method) -> Unit,
    onReload: () -> Unit,
    onReopenBank: () -> Unit,
    onCheckAgain: () -> Unit,
    onCancelPayment: () -> Unit,
    onRetry: () -> Unit,
    onBackToEntry: () -> Unit,
) {
    Scaffold(
        modifier = Modifier.tagged(TestTags.ADD_MONEY_SCREEN),
        topBar = {
            TopAppBar(
                title = { Text("Add money", Modifier.tagged(TestTags.ADD_MONEY_TITLE)) },
                navigationIcon = {
                    IconButton(onClick = onClose, modifier = Modifier.tagged(TestTags.ADD_MONEY_CLOSE)) {
                        Icon(Icons.Default.Close, contentDescription = "Close")
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(containerColor = MaterialTheme.colorScheme.background),
            )
        },
    ) { padding ->
        Box(Modifier.fillMaxSize().padding(padding)) {
            when {
                state.loading -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(Modifier.tagged(TestTags.ADD_MONEY_LOADING))
                }
                state.loadError != null -> CenteredColumn {
                    Text(state.loadError, textAlign = TextAlign.Center, modifier = Modifier.tagged(TestTags.ADD_MONEY_LOAD_ERROR))
                    Spacer(Modifier.height(16.dp))
                    OutlinedButton(onClick = onReload, Modifier.tagged(TestTags.ADD_MONEY_LOAD_RETRY)) { Text("Try again") }
                }
                else -> when (val stage = state.stage) {
                    Stage.Entry -> EntryStage(state, onKey, onBackspace, onOpenSheet, onContinue)
                    is Stage.Submitting -> if (stage.method == Method.IBT) {
                        BusyState("Taking you to your bank", "You'll approve the payment in your banking app", TestTags.REDIRECT_SCREEN)
                    } else {
                        BusyState("Adding to your next collection", null, TestTags.REDIRECT_SCREEN)
                    }
                    is Stage.AwaitingBank -> AwaitingBankStage(stage, onReopenBank, onCheckAgain, onCancelPayment)
                    is Stage.Checking -> BusyState("Confirming your payment", "This only takes a moment", TestTags.REDIRECT_SCREEN)
                    is Stage.Failed -> FailedStage(stage, onRetry, onBackToEntry)
                }
            }
        }
    }

    if (state.stage == Stage.Entry) {
        when (state.sheet) {
            Sheet.ACCOUNT -> AccountSheet(state, onSelectAccount, onDismissSheet)
            Sheet.DESTINATION -> DestinationSheet(state.chosenDestination, onChooseDestination, onDismissSheet)
            Sheet.METHOD -> MethodSheet(state, onChooseMethod, onDismissSheet)
            null -> Unit
        }
    }
}

@Composable
private fun EntryStage(
    state: AddMoneyState,
    onKey: (Char) -> Unit,
    onBackspace: () -> Unit,
    onOpenSheet: (Sheet) -> Unit,
    onContinue: () -> Unit,
) {
    Column(Modifier.fillMaxSize().padding(horizontal = 16.dp)) {
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState())) {
            AmountField(state)
            state.amountError?.let {
                Text(
                    it,
                    color = MaterialTheme.colorScheme.error,
                    style = MaterialTheme.typography.bodyMedium,
                    modifier = Modifier.padding(top = 8.dp).tagged(TestTags.ADD_MONEY_ERROR),
                )
            }
            Spacer(Modifier.height(16.dp))
            val account = state.selectedAccount
            SelectorField(
                label = "Account",
                value = account?.name ?: "Choose account",
                isPlaceholder = account == null,
                tag = TestTags.ADD_MONEY_ACCOUNT_SELECTOR,
                labelTag = TestTags.ADD_MONEY_ACCOUNT_LABEL,
                onClick = { onOpenSheet(Sheet.ACCOUNT) },
            )
            if (state.canChooseDestination) {
                Spacer(Modifier.height(16.dp))
                SelectorField(
                    label = "Depositing to",
                    value = state.chosenDestination?.label() ?: "Choose destination",
                    isPlaceholder = state.chosenDestination == null,
                    tag = TestTags.ADD_MONEY_DESTINATION_SELECTOR,
                    labelTag = TestTags.ADD_MONEY_DESTINATION_LABEL,
                    onClick = { onOpenSheet(Sheet.DESTINATION) },
                )
                if (state.chosenDestination == null) {
                    Text(
                        "If you don't choose, your money goes to Available cash.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(top = 6.dp).tagged(TestTags.ADD_MONEY_DESTINATION_HELP),
                    )
                }
            }
        }
        Keypad(onKey, onBackspace)
        Button(
            onClick = onContinue,
            modifier = Modifier.fillMaxWidth().height(52.dp).tagged(TestTags.ADD_MONEY_CONTINUE),
        ) { Text("Continue") }
        Spacer(Modifier.height(12.dp))
    }
}

@Composable
private fun AmountField(state: AddMoneyState) {
    OutlinedCard(Modifier.fillMaxWidth().padding(top = 8.dp)) {
        Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
            Text("£" + state.amount.display, style = AmountStyle, modifier = Modifier.weight(1f).tagged(TestTags.ADD_MONEY_AMOUNT))
            val instant = state.ibtEligible && state.selectedAccount != null
            Pill(
                if (instant) "⚡ Instant available" else "Collected in 3 days",
                Modifier.tagged(TestTags.ADD_MONEY_HINT),
                container = MaterialTheme.colorScheme.primaryContainer,
                content = MaterialTheme.colorScheme.onPrimaryContainer,
            )
        }
    }
}

private val KEYS = listOf("123", "456", "789", ".0<")

@Composable
private fun Keypad(onKey: (Char) -> Unit, onBackspace: () -> Unit) {
    Column(Modifier.fillMaxWidth().padding(vertical = 8.dp).tagged(TestTags.KEYPAD)) {
        KEYS.forEach { row ->
            Row(Modifier.fillMaxWidth()) {
                row.forEach { key ->
                    val tag = if (key == '<') TestTags.KEYPAD_BACKSPACE else TestTags.keypadKey(key)
                    Box(
                        Modifier
                            .weight(1f)
                            .height(56.dp)
                            .clickable { if (key == '<') onBackspace() else onKey(key) }
                            .tagged(tag),
                        contentAlignment = Alignment.Center,
                    ) {
                        if (key == '<') {
                            Icon(Icons.AutoMirrored.Filled.Backspace, contentDescription = "Delete")
                        } else {
                            Text(key.toString(), style = MaterialTheme.typography.headlineSmall)
                        }
                    }
                }
            }
        }
    }
}

/**
 * Bottom sheets open in their own window, so they need testTagsAsResourceId set again.
 *
 * Everything inside a bottom sheet uses plain testTag, not tagged(): Datadog's Modifier.datadog inside a
 * ModalBottomSheet stopped taps from selecting an account (devblog 17). Choices made in the sheets still
 * reach Datadog RUM as the funnel actions account_selected, destination_selected and method_selected.
 */
@OptIn(ExperimentalComposeUiApi::class)
private fun Modifier.sheetForAutomation(tag: String) = semantics { testTagsAsResourceId = true }.testTag(tag)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun AccountSheet(state: AddMoneyState, onSelect: (String) -> Unit, onDismiss: () -> Unit) {
    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)) {
        Column(Modifier.sheetForAutomation(TestTags.ACCOUNT_SHEET).navigationBarsPadding()) {
            SheetTitle("Choose account", TestTags.ACCOUNT_SHEET_TITLE)
            state.accounts.forEach { account ->
                ListItem(
                    headlineContent = { Text(account.name) },
                    supportingContent = { Text(Money.format(account.balancePence)) },
                    trailingContent = { RadioButton(selected = account.id == state.selectedAccountId, onClick = null) },
                    modifier = Modifier
                        .selectable(selected = account.id == state.selectedAccountId, role = Role.RadioButton) { onSelect(account.id) }
                        .testTag(TestTags.accountOption(account.id)),
                )
            }
            Spacer(Modifier.height(16.dp))
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun DestinationSheet(chosen: Destination?, onChoose: (Destination) -> Unit, onDismiss: () -> Unit) {
    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)) {
        Column(Modifier.sheetForAutomation(TestTags.DESTINATION_SHEET).navigationBarsPadding()) {
            SheetTitle("Where would you like your money to go?", TestTags.DESTINATION_SHEET_TITLE)
            listOf(
                Triple(Destination.INVESTMENT, "Add money straight into your current funds allocation.", TestTags.DESTINATION_INVESTMENT),
                Triple(Destination.CASH, "Add cash to earn interest, and invest when you're ready.", TestTags.DESTINATION_CASH),
            ).forEach { (destination, description, tag) ->
                ListItem(
                    headlineContent = { Text(destination.label()) },
                    supportingContent = { Text(description) },
                    trailingContent = { RadioButton(selected = destination == chosen, onClick = null) },
                    modifier = Modifier
                        .selectable(selected = destination == chosen, role = Role.RadioButton) { onChoose(destination) }
                        .testTag(tag),
                )
            }
            Spacer(Modifier.height(16.dp))
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun MethodSheet(state: AddMoneyState, onChoose: (Method) -> Unit, onDismiss: () -> Unit) {
    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)) {
        Column(Modifier.sheetForAutomation(TestTags.METHOD_SHEET).padding(horizontal = 16.dp).navigationBarsPadding()) {
            Text(
                "Choose a deposit method",
                style = MaterialTheme.typography.titleMedium,
                modifier = Modifier.padding(vertical = 8.dp).testTag(TestTags.METHOD_SHEET_TITLE),
            )
            state.amountPence?.let {
                Text(
                    "${Money.format(it)} to ${state.selectedAccount?.name}" +
                        (if (state.canChooseDestination) " · ${state.effectiveDestination?.label()}" else ""),
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.testTag(TestTags.METHOD_SUMMARY),
                )
            }
            Spacer(Modifier.height(12.dp))
            MethodOption(
                icon = Icons.Default.Bolt,
                title = "Deposit instantly",
                subtitle = if (state.ibtEligible) "Added via instant bank transfer" else "Not available on your account yet",
                enabled = state.ibtEligible,
                tag = TestTags.METHOD_IBT,
                onClick = { onChoose(Method.IBT) },
            )
            Spacer(Modifier.height(8.dp))
            MethodOption(
                icon = Icons.Default.CalendarMonth,
                title = "Add to my next collection",
                subtitle = "Collected via Direct Debit",
                enabled = true,
                tag = TestTags.METHOD_COLLECTION,
                onClick = { onChoose(Method.COLLECTION) },
            )
            Spacer(Modifier.height(24.dp))
        }
    }
}

@Composable
private fun MethodOption(icon: ImageVector, title: String, subtitle: String, enabled: Boolean, tag: String, onClick: () -> Unit) {
    Card(
        onClick = onClick,
        enabled = enabled,
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant),
        modifier = Modifier.fillMaxWidth().testTag(tag),
    ) {
        Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(icon, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
            Column(Modifier.padding(start = 16.dp).weight(1f)) {
                Text(title, style = MaterialTheme.typography.titleMedium)
                Text(subtitle, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }
}

@Composable
private fun SheetTitle(text: String, tag: String) {
    Text(
        text,
        style = MaterialTheme.typography.titleMedium,
        modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp).testTag(tag),
    )
    HorizontalDivider()
}

@Composable
private fun AwaitingBankStage(stage: Stage.AwaitingBank, onReopenBank: () -> Unit, onCheckAgain: () -> Unit, onCancel: () -> Unit) {
    if (!stage.askCustomer) {
        BusyState("Waiting for your bank", "Approve the payment in your bank, then you'll come straight back here", TestTags.AWAITING_BANK)
        return
    }
    CenteredColumn(Modifier.tagged(TestTags.AWAITING_BANK)) {
        Text(
            "Did you finish at your bank?",
            style = MaterialTheme.typography.titleLarge,
            textAlign = TextAlign.Center,
            modifier = Modifier.tagged(TestTags.AWAITING_TITLE),
        )
        Spacer(Modifier.height(8.dp))
        Text(
            stage.note ?: "We haven't heard back about your ${Money.format(stage.deposit.amountPence)} payment yet.",
            textAlign = TextAlign.Center,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.tagged(TestTags.AWAITING_NOTE),
        )
        Spacer(Modifier.height(24.dp))
        Button(onClick = onReopenBank, Modifier.fillMaxWidth().tagged(TestTags.AWAITING_OPEN_BANK)) { Text("Open my bank again") }
        Spacer(Modifier.height(8.dp))
        OutlinedButton(onClick = onCheckAgain, Modifier.fillMaxWidth().tagged(TestTags.AWAITING_CHECK_AGAIN)) {
            Text("I've approved it, check again")
        }
        Spacer(Modifier.height(8.dp))
        TextButton(onClick = onCancel, Modifier.fillMaxWidth().tagged(TestTags.AWAITING_CANCEL)) { Text("Cancel payment") }
    }
}

@Composable
private fun FailedStage(stage: Stage.Failed, onRetry: () -> Unit, onBack: () -> Unit) {
    CenteredColumn(Modifier.tagged(TestTags.RESULT_PANEL)) {
        Icon(
            Icons.Default.ErrorOutline,
            contentDescription = null,
            tint = MaterialTheme.colorScheme.error,
            modifier = Modifier.size(48.dp).tagged(TestTags.RESULT_ICON),
        )
        Spacer(Modifier.height(16.dp))
        Text(stage.title, style = MaterialTheme.typography.titleLarge, modifier = Modifier.tagged(TestTags.RESULT_TITLE))
        Spacer(Modifier.height(8.dp))
        Text(
            stage.message,
            textAlign = TextAlign.Center,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.tagged(TestTags.RESULT_MESSAGE),
        )
        Spacer(Modifier.height(24.dp))
        if (stage.canRetry) {
            Button(onClick = onRetry, Modifier.fillMaxWidth().tagged(TestTags.RESULT_RETRY)) { Text("Try again") }
            Spacer(Modifier.height(8.dp))
        }
        OutlinedButton(onClick = onBack, Modifier.fillMaxWidth().tagged(TestTags.RESULT_CLOSE)) { Text("Change details") }
    }
}

fun Destination.label(): String = when (this) {
    Destination.INVESTMENT -> "Investment allocation"
    Destination.CASH -> "Available cash"
}
