package com.mbdemo.app

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.testTagsAsResourceId
import com.mbdemo.app.deeplink.PaymentReturn
import com.mbdemo.app.ui.MbDemoNavHost
import com.mbdemo.app.ui.theme.MbDemoTheme

class MainActivity : ComponentActivity() {

    private val container get() = (application as MbDemoApplication).container

    @OptIn(ExperimentalComposeUiApi::class)
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        handleDeepLink(intent)
        setContent {
            MbDemoTheme {
                Surface(
                    color = MaterialTheme.colorScheme.background,
                    modifier = Modifier
                        .fillMaxSize()
                        // Expose Compose testTags as resource-ids so Appium/UiAutomator can find them.
                        .semantics { testTagsAsResourceId = true },
                ) {
                    MbDemoNavHost(container)
                }
            }
        }
    }

    /** singleTask: the bank's return link arrives here while the app is already running. */
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleDeepLink(intent)
    }

    private fun handleDeepLink(intent: Intent?) {
        PaymentReturn.parse(intent?.data, container.config.deepLinkScheme)?.let(container.paymentReturns::publish)
    }
}
