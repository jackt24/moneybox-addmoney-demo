package com.mbdemo.app.ui

import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.datadog.android.compose.datadog

/**
 * Tags an element with its [TestTags] id twice over:
 * - as a test tag, which Appium sees as the resource-id (see TestTags), and
 * - as its Datadog name, so a tap on it shows up in Datadog RUM as e.g. "Tap on home_add_money".
 *
 * Use it instead of testTag, so the Appium locators and the Datadog action names stay the same ids.
 * Datadog only names taps on elements tagged this way (see devblog 17); it adds nothing visible.
 */
fun Modifier.tagged(tag: String): Modifier = testTag(tag).datadog(tag)
