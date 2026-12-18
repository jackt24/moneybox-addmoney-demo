plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.kotlin.serialization)
}

val emulatorHost = providers.gradleProperty("mbdemo.emulatorHost").getOrElse("127.0.0.1")

/**
 * Who a Datadog RUM session belongs to, so real customers can be told apart from tests and developers.
 * CI's Appium builds pass -Pmbdemo.traffic=test. Otherwise the app decides: release builds (the APK people
 * download) are "user", debug builds (Android Studio, your phone) are "internal".
 */
val trafficOverride = providers.gradleProperty("mbdemo.traffic").getOrElse("")

/**
 * Firebase settings for a real environment, from src/<flavor>/google-services.json (downloaded from
 * the Firebase console, never committed). We read it here instead of applying the google-services
 * plugin so the Dev build needs no Firebase project at all.
 */
fun googleServices(flavor: String, packageName: String): Map<String, String> {
    // Read through Gradle's providers API so the configuration cache notices when the file changes.
    val text = providers.fileContents(layout.projectDirectory.file("src/$flavor/google-services.json")).asText.orNull
        ?: return emptyMap()
    @Suppress("UNCHECKED_CAST")
    val json = groovy.json.JsonSlurper().parseText(text) as Map<String, Any?>
    val projectId = (json["project_info"] as Map<*, *>)["project_id"] as String
    val clients = json["client"] as List<Map<*, *>>
    fun pkg(c: Map<*, *>) = ((c["client_info"] as Map<*, *>)["android_client_info"] as Map<*, *>)["package_name"]
    val client = clients.firstOrNull { pkg(it) == packageName } ?: clients.first().also {
        logger.warn("google-services.json for '$flavor' has no app '$packageName' (found '${pkg(it)}'); using it anyway")
    }
    val appId = (client["client_info"] as Map<*, *>)["mobilesdk_app_id"] as String
    val apiKey = ((client["api_key"] as List<*>).first() as Map<*, *>)["current_key"] as String
    return mapOf("projectId" to projectId, "appId" to appId, "apiKey" to apiKey)
}

/** A -P / gradle.properties value wins (handy in CI), then google-services.json, then the default. */
fun env(name: String, key: String, default: String) =
    providers.gradleProperty("mbdemo.$name.$key").orNull
        ?: googleServices(name, if (name == "prod") "com.mbdemo.app" else "com.mbdemo.app.$name")[key]
        ?: default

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
        buildConfigField("String", "TRAFFIC_OVERRIDE", "\"$trafficOverride\"")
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
            // No Datadog RUM against the local emulators.
            buildConfigField("String", "DATADOG_CLIENT_TOKEN", "\"\"")
            buildConfigField("String", "DATADOG_RUM_APP_ID", "\"\"")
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
                // Datadog RUM (devblog 17): the RUM application's client token and id, from
                // -Pmbdemo.<flavor>.datadogClientToken / datadogRumAppId (CI secrets, or ~/.gradle/gradle.properties).
                // Without them the build has no RUM at all.
                buildConfigField("String", "DATADOG_CLIENT_TOKEN", "\"${env(flavor, "datadogClientToken", "")}\"")
                buildConfigField("String", "DATADOG_RUM_APP_ID", "\"${env(flavor, "datadogRumAppId", "")}\"")
            }
        }
    }

    // Release signing key: kept outside the repo, configured in ~/.gradle/gradle.properties
    // (mbdemo.signing.storeFile/storePassword/keyAlias/keyPassword). Every published APK must be signed
    // with the same key, or phones refuse to install it as an update. Without it (a fresh clone),
    // release builds fall back to the debug key so they can still be built and installed locally.
    val releaseStore = providers.gradleProperty("mbdemo.signing.storeFile").orNull
    signingConfigs {
        if (releaseStore != null) {
            create("release") {
                storeFile = file(releaseStore)
                storePassword = providers.gradleProperty("mbdemo.signing.storePassword").get()
                keyAlias = providers.gradleProperty("mbdemo.signing.keyAlias").get()
                keyPassword = providers.gradleProperty("mbdemo.signing.keyPassword").get()
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.findByName("release") ?: signingConfigs.getByName("debug")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    testOptions {
        unitTests.isReturnDefaultValues = true
        unitTests.all {
            // Pact writes contract files to <repo>/pacts,
            // where the backend's provider test reads them.
            it.systemProperty("pact.rootDir", rootProject.file("../pacts").absolutePath)
        }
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

    implementation(libs.datadog.rum)
    implementation(libs.datadog.okhttp)
    implementation(libs.datadog.compose)

    implementation(libs.kotlinx.coroutines.android)
    implementation(libs.kotlinx.coroutines.play.services)
    implementation(libs.kotlinx.serialization.json)
    implementation(libs.retrofit)
    implementation(libs.retrofit.kotlinx.serialization)
    implementation(libs.okhttp.logging)

    testImplementation(libs.junit)
    testImplementation(libs.kotlinx.coroutines.test)
    testImplementation(libs.turbine)
    testImplementation(libs.pact.consumer.junit)

    androidTestImplementation(platform(libs.compose.bom))
    androidTestImplementation(libs.compose.ui.test.junit4)
    androidTestImplementation(libs.androidx.test.junit)
    androidTestImplementation(libs.androidx.test.espresso)
}
