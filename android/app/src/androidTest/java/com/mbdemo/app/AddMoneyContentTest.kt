package com.mbdemo.app

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertTextEquals
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.mbdemo.app.data.AccountDto
import com.mbdemo.app.data.AccountType
import com.mbdemo.app.domain.AmountInput
import com.mbdemo.app.ui.TestTags
import com.mbdemo.app.ui.addmoney.AddMoneyContent
import com.mbdemo.app.ui.addmoney.AddMoneyState
import com.mbdemo.app.ui.addmoney.Stage
import com.mbdemo.app.ui.theme.MbDemoTheme
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

/** Compose UI tests for the stateless Add Money screen: fast, no backend needed. */
@RunWith(AndroidJUnit4::class)
class AddMoneyContentTest {
    @get:Rule val compose = createComposeRule()

    private val lisa = AccountDto("lisa", AccountType.LISA, "Lifetime ISA", 280_000, 0, 280_000, 0, 300_000)
    private val ss = AccountDto("ss-isa", AccountType.SS_ISA, "Stocks & Shares ISA", 100_000, 427_280, 527_280, 0, 1_600_000)

    private fun show(state: AddMoneyState, keys: MutableList<Char> = mutableListOf()) = compose.setContent {
        MbDemoTheme {
            AddMoneyContent(
                state = state,
                onClose = {}, onKey = { keys += it }, onBackspace = {}, onOpenSheet = {}, onDismissSheet = {},
                onSelectAccount = {}, onChooseDestination = {}, onContinue = {}, onChooseMethod = {}, onReload = {},
                onReopenBank = {}, onCheckAgain = {}, onCancelPayment = {}, onRetry = {}, onBackToEntry = {},
            )
        }
    }

    private fun state(account: AccountDto?, eligible: Boolean = true) = AddMoneyState(
        loading = false,
        ibtEligible = eligible,
        accounts = listOf(lisa, ss),
        amount = AmountInput("100"),
        selectedAccountId = account?.id,
    )

    @Test fun destinationPickerOnlyShowsForStocksAndShares() {
        show(state(ss))
        compose.onNodeWithTag(TestTags.ADD_MONEY_DESTINATION_SELECTOR).assertIsDisplayed()
        compose.onNodeWithTag(TestTags.ADD_MONEY_DESTINATION_HELP).assertIsDisplayed()
    }

    @Test fun noDestinationPickerForLifetimeIsa() {
        show(state(lisa))
        compose.onNodeWithTag(TestTags.ADD_MONEY_DESTINATION_SELECTOR).assertDoesNotExist()
    }

    @Test fun amountAndInstantHintAreShown() {
        show(state(lisa))
        compose.onNodeWithTag(TestTags.ADD_MONEY_AMOUNT).assertTextEquals("£100")
        compose.onNodeWithTag(TestTags.ADD_MONEY_HINT).assertTextEquals("⚡ Instant available")
    }

    @Test fun ineligibleCustomerSeesCollectionHint() {
        show(state(lisa, eligible = false))
        compose.onNodeWithTag(TestTags.ADD_MONEY_HINT).assertTextEquals("Collected in 3 days")
    }

    @Test fun keypadSendsKeys() {
        val keys = mutableListOf<Char>()
        show(state(lisa), keys)
        compose.onNodeWithTag(TestTags.keypadKey('7')).performClick()
        compose.onNodeWithTag(TestTags.keypadKey('.')).performClick()
        assertEquals(listOf('7', '.'), keys)
    }

    @Test fun failureScreenOffersRetry() {
        show(state(lisa).copy(stage = Stage.Failed("Payment declined", "Your bank declined the payment.", canRetry = true)))
        compose.onNodeWithTag(TestTags.RESULT_TITLE).assertTextEquals("Payment declined")
        compose.onNodeWithTag(TestTags.RESULT_RETRY).assertIsDisplayed()
    }
}
