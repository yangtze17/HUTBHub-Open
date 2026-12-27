plugins {
    `kotlin-dsl`
}

dependencies {
    compileOnly("com.android.tools.build:gradle-api:8.12.0")
    implementation("org.ow2.asm:asm:9.7")
    implementation("org.ow2.asm:asm-commons:9.7")
}

gradlePlugin {
    plugins {
        create("removeFirstLastFix") {
            id = "buildlogic.removefirstlast-fix"
            implementationClass = "buildlogic.RemoveFirstLastFixPlugin"
        }
    }
}
