import java.util.Properties

plugins {
  alias(libs.plugins.android.application)
  alias(libs.plugins.compose.compiler)
  alias(libs.plugins.kotlin.serialization)
}

val keystoreProps = Properties().apply {
  val propsFile = rootProject.file("keystore.properties")
  if (propsFile.isFile) {
    propsFile.inputStream().use { load(it) }
  }
}

fun resolveSigningValue(envName: String, propName: String): String? =
  System.getenv(envName)?.takeIf { it.isNotBlank() }
    ?: keystoreProps.getProperty(propName)?.trim()?.takeIf { it.isNotBlank() }

val releaseStoreFile = resolveSigningValue("CYBERSHIELD_STORE_FILE", "storeFile")?.let { file(it) }
val releaseStorePassword = resolveSigningValue("CYBERSHIELD_STORE_PASSWORD", "storePassword")
val releaseKeyAlias = resolveSigningValue("CYBERSHIELD_KEY_ALIAS", "keyAlias")
val releaseKeyPassword = resolveSigningValue("CYBERSHIELD_KEY_PASSWORD", "keyPassword")
val hasReleaseSigning = releaseStoreFile != null &&
  releaseStoreFile.isFile &&
  releaseStorePassword != null &&
  releaseKeyAlias != null &&
  releaseKeyPassword != null

android {
  namespace = "com.cybershield.browser"
  compileSdk = 36
  defaultConfig {
    applicationId = "com.cybershield.browser"
    minSdk = 26
    targetSdk = 36
    versionCode = 1
    versionName = "1.0"
    buildConfigField(
      "String",
      "API_BASE_URL",
      "\"https://cybershield-ai-1w3o.onrender.com\"",
    )
    buildConfigField(
      "String",
      "URL_SCAN_ENDPOINT",
      "\"https://cybershield-ai-1w3o.onrender.com/api/v1/analyze/url\"",
    )
  }

  signingConfigs {
    if (hasReleaseSigning) {
      create("release") {
        storeFile = releaseStoreFile
        storePassword = releaseStorePassword
        keyAlias = releaseKeyAlias
        keyPassword = releaseKeyPassword
      }
    }
  }

  buildTypes {
    release {
      isDebuggable = false
      isMinifyEnabled = false
      isShrinkResources = false
      if (hasReleaseSigning) {
        signingConfig = signingConfigs.getByName("release")
      }
      proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
    }
  }
  compileOptions {
    sourceCompatibility = JavaVersion.VERSION_17
    targetCompatibility = JavaVersion.VERSION_17
  }
  buildFeatures {
    compose = true
    aidl = false
    buildConfig = true
    shaders = false
  }

  packaging {
    resources {
      excludes += "/META-INF/{AL2.0,LGPL2.1}"
    }
  }
}

kotlin {
  jvmToolchain(21)
}

// Fail fast if a release packaging task is invoked without signing credentials
// so release builds can never silently emit an unsigned APK/AAB.
gradle.taskGraph.whenReady {
  val releasePackagingTask = Regex("^(assemble|bundle|package).*Release$", RegexOption.IGNORE_CASE)
  val buildsReleaseArtifact = allTasks.any { releasePackagingTask.matches(it.name) }
  if (buildsReleaseArtifact && !hasReleaseSigning) {
    throw GradleException(
      "Release signing configuration is missing. Provide CYBERSHIELD_STORE_FILE, " +
        "CYBERSHIELD_STORE_PASSWORD, CYBERSHIELD_KEY_ALIAS, and CYBERSHIELD_KEY_PASSWORD " +
        "or configure the gitignored android/keystore.properties file.",
    )
  }
}

dependencies {
  val composeBom = platform(libs.androidx.compose.bom)
  implementation(composeBom)
  androidTestImplementation(composeBom)

  // Core Android dependencies
  implementation(libs.androidx.core.ktx)
  implementation(libs.androidx.lifecycle.runtime.ktx)
  implementation(libs.androidx.activity.compose)

  // Arch Components
  implementation(libs.androidx.lifecycle.runtime.compose)
  implementation(libs.androidx.lifecycle.viewmodel.compose)

  // Compose
  implementation(libs.androidx.compose.ui)
  implementation(libs.androidx.compose.ui.tooling.preview)
  implementation(libs.androidx.compose.material3)
  // Tooling
  debugImplementation(libs.androidx.compose.ui.tooling)
  // Instrumented tests
  androidTestImplementation(libs.androidx.compose.ui.test.junit4)
  debugImplementation(libs.androidx.compose.ui.test.manifest)

  // Local tests: jUnit, coroutines, Android runner
  testImplementation(libs.junit)
  testImplementation(libs.kotlinx.coroutines.test)

  // Instrumented tests: jUnit rules and runners
  androidTestImplementation(libs.androidx.test.core)
  androidTestImplementation(libs.androidx.test.ext.junit)
  androidTestImplementation(libs.androidx.test.runner)
  androidTestImplementation(libs.androidx.test.espresso.core)

  // Navigation
  implementation(libs.androidx.navigation3.ui)
  implementation(libs.androidx.navigation3.runtime)
  implementation(libs.androidx.lifecycle.viewmodel.navigation3)
}
