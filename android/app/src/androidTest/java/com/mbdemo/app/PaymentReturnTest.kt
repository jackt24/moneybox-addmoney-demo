package com.mbdemo.app

import android.net.Uri
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.mbdemo.app.deeplink.PaymentReturn
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.runner.RunWith

/** Deep link parsing (needs android.net.Uri, so it runs on a device). Test plan risk #4. */
@RunWith(AndroidJUnit4::class)
class PaymentReturnTest {
    private fun parse(s: String) = PaymentReturn.parse(Uri.parse(s), "mbdemo-dev")

    @Test fun parsesApproved() = assertEquals(
        PaymentReturn("dep_1", PaymentReturn.Result.APPROVED),
        parse("mbdemo-dev://payment-return?depositId=dep_1&result=approved"),
    )

    @Test fun unknownResultIsKept() =
        assertEquals(PaymentReturn.Result.UNKNOWN, parse("mbdemo-dev://payment-return?depositId=dep_1&result=weird")?.result)

    @Test fun wrongSchemeIsIgnored() = assertNull(parse("mbdemo-e1://payment-return?depositId=dep_1&result=approved"))

    @Test fun wrongHostIsIgnored() = assertNull(parse("mbdemo-dev://somewhere?depositId=dep_1"))

    @Test fun missingDepositIdIsIgnored() = assertNull(parse("mbdemo-dev://payment-return?result=approved"))
}
