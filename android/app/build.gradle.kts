plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.plugin.compose")
}

// The number of the desktop release this belongs to. Android only takes an update with a higher one.
val number = (System.getenv("BUILD_NUMBER_OF_RELEASE") ?: "1").toInt()

android {
    namespace = "io.github.dingdingprojects.hfphone"
    compileSdk = 37
    defaultConfig {
        applicationId = "io.github.dingdingprojects.hfphone"
        minSdk = 29
        targetSdk = 36
        versionCode = number
        versionName = "0.1.$number"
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
