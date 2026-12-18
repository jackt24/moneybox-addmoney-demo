package com.mbdemo.app.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.NavHostController
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import com.datadog.android.compose.NavigationViewTrackingEffect
import com.mbdemo.app.AppContainer
import com.mbdemo.app.deeplink.PaymentReturn
import com.mbdemo.app.ui.addmoney.AddMoneyScreen
import com.mbdemo.app.ui.addmoney.AddMoneyViewModel
import com.mbdemo.app.ui.home.HomeScreen
import com.mbdemo.app.ui.home.HomeViewModel
import com.mbdemo.app.ui.login.LoginScreen
import com.mbdemo.app.ui.login.LoginViewModel

object Routes {
    const val LOGIN = "login"
    const val HOME = "home"
    const val ADD_MONEY = "add-money"
}

private const val HOME_MESSAGE_KEY = "home_message"

@Composable
fun MbDemoNavHost(container: AppContainer, nav: NavHostController = rememberNavController()) {
    val start = if (container.auth.isSignedIn) Routes.HOME else Routes.LOGIN

    // Datadog RUM: each route (login, home, add-money) is a RUM view (devblog 17).
    if (container.rumEnabled) NavigationViewTrackingEffect(navController = nav, trackArguments = false)

    // A return link from the bank that the Add Money screen didn't handle (e.g. the app was closed
    // while the customer was at their bank): go to Home, which refreshes and shows the result.
    val pendingReturn by container.paymentReturns.pending.collectAsStateWithLifecycle()
    val backStack by nav.currentBackStackEntryAsState()
    val route = backStack?.destination?.route
    LaunchedEffect(pendingReturn, route) {
        val event = pendingReturn ?: return@LaunchedEffect
        if (route == null || route == Routes.ADD_MONEY || route == Routes.LOGIN) return@LaunchedEffect
        if (container.paymentReturns.consume(event)) {
            nav.getBackStackEntry(Routes.HOME).savedStateHandle[HOME_MESSAGE_KEY] = when (event.result) {
                PaymentReturn.Result.APPROVED -> "Payment approved. Your money is processing."
                PaymentReturn.Result.REJECTED -> "Your bank declined the payment"
                PaymentReturn.Result.CANCELLED -> "Payment cancelled"
                PaymentReturn.Result.UNKNOWN -> null
            }
        }
    }

    NavHost(navController = nav, startDestination = start) {
        composable(Routes.LOGIN) {
            LoginScreen(
                vm = viewModel { LoginViewModel(container.auth) },
                envName = container.config.envName,
                showTestAccounts = container.config.useFirebaseEmulators,
                onSignedIn = {
                    nav.navigate(Routes.HOME) { popUpTo(Routes.LOGIN) { inclusive = true } }
                },
            )
        }
        composable(Routes.HOME) { entry ->
            val message by entry.savedStateHandle.getStateFlow<String?>(HOME_MESSAGE_KEY, null).collectAsStateWithLifecycle()
            HomeScreen(
                vm = viewModel { HomeViewModel(container.repository) },
                envName = container.config.envName,
                message = message,
                onMessageShown = { entry.savedStateHandle[HOME_MESSAGE_KEY] = null },
                onAddMoney = { nav.navigate(Routes.ADD_MONEY) },
                onSignOut = {
                    container.auth.signOut()
                    nav.navigate(Routes.LOGIN) { popUpTo(Routes.HOME) { inclusive = true } }
                },
            )
        }
        composable(Routes.ADD_MONEY) {
            AddMoneyScreen(
                vm = viewModel {
                    AddMoneyViewModel(
                        repository = container.repository,
                        telemetry = container.telemetry,
                        paymentReturns = container.paymentReturns,
                        returnUrl = container.config.paymentReturnUrl,
                    )
                },
                onClose = { message ->
                    nav.previousBackStackEntry?.savedStateHandle?.set(HOME_MESSAGE_KEY, message)
                    nav.popBackStack()
                },
            )
        }
    }
}
