plugins {
    id("com.android.library")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
    id("org.jetbrains.kotlin.plugin.serialization")
}

android {
    namespace = "com.newoether.agora.provider.cloud"
    compileSdk = 36
    defaultConfig { minSdk = 26 }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
        freeCompilerArgs += listOf("-Xnon-local-break-continue", "-Xskip-metadata-version-check")
    }
    buildFeatures { compose = true }
}

dependencies {
    api(project(":agora-core-contracts"))
    api("com.squareup.okhttp3:okhttp:4.12.0")
}
