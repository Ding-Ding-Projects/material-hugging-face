plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.plugin.compose")
}

// "140" goes with desktop release 0.1.140; "140.2" is the second build of the phone app alone after it. Android only takes a higher one.
val release = (System.getenv("BUILD_NUMBER_OF_RELEASE") ?: "1").split('.').map { it.toInt() }
val more = release.getOrElse(1) { 0 }.also { require(it in 0..99) }

android {
    namespace = "io.github.dingdingprojects.hfphone"
    compileSdk { version = release(37) { minorApiLevel = 2 } }
    defaultConfig {
        applicationId = "io.github.dingdingprojects.hfphone"
        minSdk = 29
        targetSdk = 36
        versionCode = release[0] * 100 + more
        versionName = "0.1.${release[0]}" + if (more > 0) ".$more" else ""
        val releases = System.getenv("RELEASES_ADDRESS") ?: "https://api.github.com/repos/Ding-Ding-Projects/material-hugging-face/releases?per_page=30"
        buildConfigField("String", "RELEASES", "\"$releases\"")
    }
    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
            // Signed afterwards by scripts/sign.sh, so the build itself never sees the key.
        }
    }
    buildFeatures {
        compose = true
        buildConfig = true
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    androidResources { localeFilters += listOf("en") }
    dependenciesInfo { includeInApk = false }
    packaging { resources { excludes += listOf("META-INF/*.version", "META-INF/**/LICENSE*", "kotlin/**", "DebugProbesKt.bin") } }
    testOptions { unitTests.isReturnDefaultValues = true }
}

dependencies {
    implementation(platform("androidx.compose:compose-bom:2026.12.00"))
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.ui:ui")
    implementation("androidx.activity:activity-compose:1.13.1")
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20250517")
}
