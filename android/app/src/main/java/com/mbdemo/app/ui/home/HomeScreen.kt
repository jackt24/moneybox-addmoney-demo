package com.mbdemo.app.ui.home

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Logout
import androidx.compose.material.icons.filled.Add
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.mbdemo.app.data.AccountDto
import com.mbdemo.app.data.AccountType
import com.mbdemo.app.data.DepositDto
import com.mbdemo.app.data.Destination
import com.mbdemo.app.data.Method
import com.mbdemo.app.data.Overview
import com.mbdemo.app.domain.Money
import com.mbdemo.app.ui.TestTags
import com.mbdemo.app.ui.components.Pill
import com.mbdemo.app.ui.components.StatusChip

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HomeScreen(
    vm: HomeViewModel,
    envName: String,
    message: String?,
    onMessageShown: () -> Unit,
    onAddMoney: () -> Unit,
    onSignOut: () -> Unit,
) {
    val state by vm.state.collectAsStateWithLifecycle()
    val snackbar = remember { SnackbarHostState() }

    LifecycleResumeEffect(Unit) {
        vm.onResume()
        onPauseOrDispose { vm.onPause() }
    }
    LaunchedEffect(state.sessionExpired) { if (state.sessionExpired) onSignOut() }
    LaunchedEffect(message) {
        if (message != null) {
            snackbar.showSnackbar(message)
            onMessageShown()
        }
    }

    Scaffold(
        modifier = Modifier.testTag(TestTags.HOME_SCREEN),
        topBar = {
            TopAppBar(
                title = { Text("MB-Demo", Modifier.testTag(TestTags.HOME_TITLE)) },
                actions = {
                    Pill(
                        envName,
                        Modifier.testTag(TestTags.HOME_ENV_BADGE),
                        container = MaterialTheme.colorScheme.secondaryContainer,
                        content = MaterialTheme.colorScheme.onSecondaryContainer,
                    )
                    IconButton(onClick = onSignOut, modifier = Modifier.testTag(TestTags.HOME_SIGN_OUT)) {
                        Icon(Icons.AutoMirrored.Filled.Logout, contentDescription = "Sign out")
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(containerColor = MaterialTheme.colorScheme.background),
            )
        },
        snackbarHost = { SnackbarHost(snackbar, Modifier.testTag(TestTags.HOME_MESSAGE)) },
    ) { padding ->
        PullToRefreshBox(
            isRefreshing = state.refreshing,
            onRefresh = { vm.refresh(userInitiated = true) },
            modifier = Modifier.fillMaxSize().padding(padding),
        ) {
            val overview = state.overview
            when {
                overview != null -> HomeContent(overview, onAddMoney)
                state.loading -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(Modifier.testTag(TestTags.HOME_LOADING))
                }
                else -> Column(
                    Modifier.fillMaxSize().padding(32.dp),
                    verticalArrangement = Arrangement.Center,
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    Text(
                        state.error ?: "Something went wrong",
                        textAlign = TextAlign.Center,
                        modifier = Modifier.testTag(TestTags.HOME_ERROR),
                    )
                    Spacer(Modifier.height(16.dp))
                    OutlinedButton(onClick = { vm.refresh() }, Modifier.testTag(TestTags.HOME_RETRY)) { Text("Try again") }
                }
            }
        }
    }
}

@Composable
private fun HomeContent(overview: Overview, onAddMoney: () -> Unit) {
    LazyColumn(
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
        modifier = Modifier.fillMaxSize().testTag(TestTags.HOME_LIST),
    ) {
        item {
            Column(Modifier.fillMaxWidth().padding(vertical = 12.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                Text(
                    "Total value",
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.testTag(TestTags.HOME_TOTAL_VALUE_LABEL),
                )
                Text(
                    Money.format(overview.totalValuePence),
                    style = MaterialTheme.typography.displaySmall,
                    modifier = Modifier.testTag(TestTags.HOME_TOTAL_VALUE),
                )
                if (overview.processingTotalPence > 0) {
                    Spacer(Modifier.height(8.dp))
                    Pill(
                        "${Money.format(overview.processingTotalPence)} processing",
                        Modifier.testTag(TestTags.HOME_PROCESSING_PILL),
                        container = MaterialTheme.colorScheme.primaryContainer,
                        content = MaterialTheme.colorScheme.onPrimaryContainer,
                    )
                }
                Spacer(Modifier.height(16.dp))
                Button(onClick = onAddMoney, modifier = Modifier.testTag(TestTags.HOME_ADD_MONEY)) {
                    Icon(Icons.Default.Add, contentDescription = null)
                    Text("Add money", Modifier.padding(start = 8.dp))
                }
            }
        }
        item {
            Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                Row(Modifier.fillMaxWidth().padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        "Upcoming collection",
                        Modifier.weight(1f).testTag(TestTags.HOME_UPCOMING_COLLECTION_LABEL),
                        style = MaterialTheme.typography.titleMedium,
                    )
                    Text(
                        Money.format(overview.upcomingCollectionPence),
                        style = MaterialTheme.typography.titleMedium,
                        modifier = Modifier.testTag(TestTags.HOME_UPCOMING_COLLECTION),
                    )
                }
            }
        }
        item {
            Text(
                "Your accounts",
                style = MaterialTheme.typography.titleMedium,
                modifier = Modifier.padding(top = 8.dp).testTag(TestTags.HOME_ACCOUNTS_HEADER),
            )
        }
        overview.accounts.forEach { account -> item(key = account.id) { AccountCard(account) } }
        if (overview.recentDeposits.isNotEmpty()) {
            item {
                Text(
                    "Recent activity",
                    style = MaterialTheme.typography.titleMedium,
                    modifier = Modifier.padding(top = 8.dp).testTag(TestTags.HOME_ACTIVITY_HEADER),
                )
            }
            item {
                Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                    overview.recentDeposits.forEachIndexed { i, d ->
                        if (i > 0) HorizontalDivider()
                        ActivityRow(d, i, overview.accounts)
                    }
                }
            }
        }
    }
}

@Composable
private fun AccountCard(account: AccountDto) {
    Card(
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primary),
        modifier = Modifier.fillMaxWidth().testTag(TestTags.homeAccountCard(account.id)),
    ) {
        Column(Modifier.padding(16.dp)) {
            Text(
                account.name,
                color = MaterialTheme.colorScheme.onPrimary,
                style = MaterialTheme.typography.titleMedium,
                modifier = Modifier.testTag(TestTags.homeAccountName(account.id)),
            )
            Text(
                Money.format(account.balancePence),
                color = MaterialTheme.colorScheme.onPrimary,
                style = MaterialTheme.typography.headlineMedium,
                modifier = Modifier.testTag(TestTags.homeAccountBalance(account.id)),
            )
            val sub = MaterialTheme.colorScheme.onPrimary.copy(alpha = 0.8f)
            Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                Text(
                    "Cash ${Money.format(account.cashBalancePence)}",
                    color = sub,
                    modifier = Modifier.testTag(TestTags.homeAccountCash(account.id)),
                )
                if (account.type == AccountType.SS_ISA) {
                    Text(
                        "Investments ${Money.format(account.investmentBalancePence)}",
                        color = sub,
                        modifier = Modifier.testTag(TestTags.homeAccountInvestment(account.id)),
                    )
                }
            }
            if (account.processingPence > 0) {
                Spacer(Modifier.height(8.dp))
                Pill(
                    "${Money.format(account.processingPence)} processing",
                    Modifier.testTag(TestTags.homeAccountProcessing(account.id)),
                    container = MaterialTheme.colorScheme.secondary,
                    content = MaterialTheme.colorScheme.onSecondary,
                )
            }
        }
    }
}

@Composable
private fun ActivityRow(d: DepositDto, index: Int, accounts: List<AccountDto>) {
    val accountName = accounts.firstOrNull { it.id == d.accountId }?.name ?: d.accountId
    val where = if (d.accountType == AccountType.SS_ISA) {
        if (d.destination == Destination.INVESTMENT) " · Investments" else " · Cash"
    } else {
        ""
    }
    val how = if (d.method == Method.IBT) "Instant bank transfer" else "Weekly collection"
    Row(
        Modifier.fillMaxWidth().padding(16.dp).testTag(TestTags.homeActivity(index)),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text(
                "${Money.format(d.amountPence)} to $accountName$where",
                style = MaterialTheme.typography.bodyLarge,
                modifier = Modifier.testTag(TestTags.homeActivityDescription(index)),
            )
            Text(
                how,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.testTag(TestTags.homeActivityMethod(index)),
            )
        }
        StatusChip(d.status, Modifier.testTag(TestTags.homeActivityStatus(index)))
    }
}
