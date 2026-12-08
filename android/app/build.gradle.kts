plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.kotlin.serialization)
}

val emulatorHost = providers.gradleProperty("mbdemo.emulatorHost").getOrElse("127.0.0.1")

/** Per-environment settings for a real Firebase project, read from gradle.properties / -P flags. */
fun env(name: String, key: String, default: String) =
    providers.gradleProperty("mbdemo.$name.$key").getOrElse(default)

android {
    namespace = "com.mbdemo.app"
    compileSdk = 37

    defaultConfig {
        applicationId = "com.mbdemo.app"
        minSdk = 26
        targetSdk = 37
        versionCode = 1
        versionName = "0.1.0"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }

    buildFeatures {
        compose = true
        buildConfig = true
        resValues = true
    }

    // One flavor per environment in the test plan: Dev (local emulators), E1 (main build),
    // E2 (release candidate) and E3 (production). Each installs side by side with its own
    // app id, name and deep link scheme, so a tester can have all four on one device.
    flavorDimensions += "env"
    productFlavors {
        create("dev") {
            dimension = "env"
            applicationIdSuffix = ".dev"
            versionNameSuffix = "-dev"
            resValue("string", "app_name", "MB-Demo Dev")
            manifestPlaceholders["deepLinkScheme"] = "mbdemo-dev"
            buildConfigField("String", "DEEP_LINK_SCHEME", "\"mbdemo-dev\"")
            manifestPlaceholders["telemetryEnabled"] = false
            buildConfigField("String", "ENV_NAME", "\"Dev\"")
            buildConfigField("boolean", "USE_FIREBASE_EMULATORS", "true")
            buildConfigField("String", "EMULATOR_HOST", "\"$emulatorHost\"")
            buildConfigField("String", "API_BASE_URL", "\"http://$emulatorHost:5001/demo-mbdemo/europe-west2/api/\"")
            // "demo-" projects only exist in the emulators: no real Firebase project is needed.
            buildConfigField("String", "FIREBASE_PROJECT_ID", "\"demo-mbdemo\"")
            buildConfigField("String", "FIREBASE_API_KEY", "\"AIzaSyD-emulator-only-key-000000000000\"")
            buildConfigField("String", "FIREBASE_APP_ID", "\"1:123456789012:android:0123456789abcdef012345\"")
        }
        listOf("e1" to "E1", "e2" to "E2", "prod" to "E3").forEach { (flavor, label) ->
            create(flavor) {
                dimension = "env"
                if (flavor != "prod") {
                    applicationIdSuffix = ".$flavor"
                    versionNameSuffix = "-$flavor"
                }
                resValue("string", "app_name", if (flavor == "prod") "MB-Demo" else "MB-Demo $label")
                val scheme = if (flavor == "prod") "mbdemo" else "mbdemo-$flavor"
                manifestPlaceholders["deepLinkScheme"] = scheme
                buildConfigField("String", "DEEP_LINK_SCHEME", "\"$scheme\"")
                manifestPlaceholders["telemetryEnabled"] = true
                val project = env(flavor, "projectId", "mbdemo-$flavor")
                buildConfigField("String", "ENV_NAME", "\"$label\"")
                buildConfigField("boolean", "USE_FIREBASE_EMULATORS", "false")
                buildConfigField("String", "EMULATOR_HOST", "\"\"")
                buildConfigField(
                    "String", "API_BASE_URL",
                    "\"${env(flavor, "apiBaseUrl", "https://europe-west2-$project.cloudfunctions.net/api/")}\"",
                )
                buildConfigField("String", "FIREBASE_PROJECT_ID", "\"$project\"")
                buildConfigField("String", "FIREBASE_API_KEY", "\"${env(flavor, "apiKey", "")}\"")
                buildConfigField("String", "FIREBASE_APP_ID", "\"${env(flavor, "appId", "")}\"")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            // Demo only: release builds are signed with the debug key so they can be installed.
            signingConfig = signingConfigs.getByName("debug")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    testOptions {
        unitTests.isReturnDefaultValues = true
    }
}

dependencies {
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.activity.compose)
    implementation(libs.androidx.lifecycle.viewmodel.compose)
    implementation(libs.androidx.lifecycle.runtime.compose)
    implementation(libs.androidx.navigation.compose)
    implementation(libs.androidx.browser)

    implementation(platform(libs.compose.bom))
    implementation(libs.compose.ui)
    implementation(libs.compose.ui.tooling.preview)
    implementation(libs.compose.material3)
    implementation(libs.compose.material.icons)
    debugImplementation(libs.compose.ui.tooling)
    debugImplementation(libs.compose.ui.test.manifest)

    implementation(platform(libs.firebase.bom))
    implementation(libs.firebase.auth)
    implementation(libs.firebase.analytics)
    implementation(libs.firebase.perf)

    implementation(libs.kotlinx.coroutines.android)
    implementation(libs.kotlinx.coroutines.play.services)
    implementation(libs.kotlinx.serialization.json)
    implementation(libs.retrofit)
    implementation(libs.retrofit.kotlinx.serialization)
    implementation(libs.okhttp.logging)

    testImplementation(libs.junit)
    testImplementation(libs.kotlinx.coroutines.test)
    testImplementation(libs.turbine)

    androidTestImplementation(platform(libs.compose.bom))
    androidTestImplementation(libs.compose.ui.test.junit4)
    androidTestImplementation(libs.androidx.test.junit)
    androidTestImplementation(libs.androidx.test.espresso)
}
