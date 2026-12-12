package com.mbdemo.app.ui.components

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ExpandMore
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedCard
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.text
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.mbdemo.app.data.DepositStatus
import com.mbdemo.app.ui.TestTags
import com.mbdemo.app.ui.theme.Negative
import com.mbdemo.app.ui.theme.Positive

/** A labelled field that opens a picker, like "Choose account". */
@Composable
fun SelectorField(
    label: String,
    value: String,
    isPlaceholder: Boolean,
    tag: String,
    labelTag: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(modifier) {
        Text(
            label,
            style = MaterialTheme.typography.labelLarge,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.testTag(labelTag),
        )
        Spacer(Modifier.height(6.dp))
        OutlinedCard(onClick = onClick, modifier = Modifier.fillMaxWidth().testTag(tag)) {
            Row(Modifier.padding(horizontal = 16.dp, vertical = 14.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(
                    value,
                    modifier = Modifier.weight(1f),
                    style = MaterialTheme.typography.bodyLarge,
                    color = if (isPlaceholder) MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.onSurface,
                )
                Icon(Icons.Default.ExpandMore, contentDescription = null)
            }
        }
    }
}

@Composable
fun Pill(text: String, modifier: Modifier = Modifier, container: Color, content: Color) {
    // The tagged pill itself carries the text. mergeDescendants is not enough: Compose tests read the merged
    // tree, but Android accessibility (Appium/UiAutomator) reads the unmerged one, where the tagged node had no text.
    Surface(
        color = container,
        contentColor = content,
        shape = RoundedCornerShape(50),
        modifier = modifier.clearAndSetSemantics { this.text = AnnotatedString(text) },
    ) {
        Text(text, style = MaterialTheme.typography.labelLarge, modifier = Modifier.padding(horizontal = 12.dp, vertical = 4.dp))
    }
}

@Composable
fun StatusChip(status: DepositStatus, modifier: Modifier = Modifier) {
    val (label, color) = when (status) {
        DepositStatus.CREATED -> "Started" to MaterialTheme.colorScheme.onSurfaceVariant
        DepositStatus.AWAITING_AUTH -> "Waiting for bank" to MaterialTheme.colorScheme.onSurfaceVariant
        DepositStatus.PROCESSING -> "Processing" to MaterialTheme.colorScheme.primary
        DepositStatus.CLEARED -> "Completed" to Positive
        DepositStatus.REJECTED -> "Declined" to Negative
        DepositStatus.ABANDONED -> "Cancelled" to MaterialTheme.colorScheme.onSurfaceVariant
        DepositStatus.SCHEDULED -> "Next collection" to MaterialTheme.colorScheme.onSurfaceVariant
    }
    Pill(label, modifier, container = color.copy(alpha = 0.12f), content = color)
}

/** Full-screen "please wait" state with a message. */
@Composable
fun BusyState(title: String, message: String?, tag: String, modifier: Modifier = Modifier) {
    Box(modifier.fillMaxSize().testTag(tag), contentAlignment = Alignment.Center) {
        Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.padding(32.dp)) {
            CircularProgressIndicator(Modifier.size(48.dp))
            Spacer(Modifier.height(24.dp))
            Text(
                title,
                style = MaterialTheme.typography.titleLarge,
                textAlign = TextAlign.Center,
                modifier = Modifier.testTag(TestTags.busyTitle(tag)),
            )
            if (message != null) {
                Spacer(Modifier.height(8.dp))
                Text(
                    message,
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.testTag(TestTags.busyMessage(tag)),
                )
            }
        }
    }
}

@Composable
fun CenteredColumn(modifier: Modifier = Modifier, content: @Composable () -> Unit) {
    Column(
        modifier.fillMaxSize().padding(32.dp),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally,
    ) { content() }
}

@Composable
fun HSpace(width: Int) = Spacer(Modifier.width(width.dp))
