package com.mbdemo.app.telemetry

import org.junit.Assert.assertEquals
import org.junit.Test

/** Which RUM sessions count as real customers (@mbdemo.traffic:user in Datadog). */
class TrafficLabelTest {
    @Test
    fun `CI's Appium builds are labelled test whatever the build type`() {
        assertEquals("test", trafficLabel(override = "test", debugBuild = true))
        assertEquals("test", trafficLabel(override = "test", debugBuild = false))
    }

    @Test
    fun `debug builds are internal`() {
        assertEquals("internal", trafficLabel(override = "", debugBuild = true))
    }

    @Test
    fun `the release APK is real users`() {
        assertEquals("user", trafficLabel(override = "", debugBuild = false))
    }
}
