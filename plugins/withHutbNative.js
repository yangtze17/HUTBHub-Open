const {
  withAndroidManifest,
  withAppBuildGradle,
  withDangerousMod,
  withMainApplication,
  withMainActivity,
  withGradleProperties,
  withProjectBuildGradle,
  withSettingsGradle,
} = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

const SKIP_COPY_DIRS = new Set(['build', '.gradle', '.kotlin', '.cxx', '.git', '.idea']);

function copyRecursive(src, dest) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (entry.isDirectory() && SKIP_COPY_DIRS.has(entry.name)) continue;
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyRecursive(s, d);
    } else {
      fs.copyFileSync(s, d);
    }
  }
}

/**
 * Expo Config Plugin（开源纯净版）：在 `expo prebuild --platform android` 时自动注入：
 *  1. `native-android/` 中的 Kotlin 原生桥接、液态玻璃引擎、120fps 原生课程详情弹层、本地短信取件码提取器与课表桌面小组件；
 *  2. `native-android/agora-embedded/` 原生 Jetpack Compose HUTB AI 模块（基于 GPL-3.0 开源项目 newo-ether/Agora）；
 *  3. AndroidManifest 的官方 App 快捷跳转 `<queries>`、FileProvider 与 ScheduleWidgetProvider；
 *  4. MainApplication 继承 AgoraApplication 并注册 HutbNativePackage；MainActivity 首帧应用保存的浅色/深色主题；
 *  5. Gradle 依赖、Compose/Serialization/KSP 插件、minSdk 26、R8 代码压缩与 Windows 短 CMake 构建路径。
 */
module.exports = function withHutbNative(config) {
  // 1. Copy native Kotlin, XML resources, embedded Agora AI modules & append R8 keep rules
  config = withDangerousMod(config, [
    'android',
    (cfg) => {
      const projectRoot = cfg.modRequest.projectRoot;
      const androidRoot = cfg.modRequest.platformProjectRoot;
      const androidApp = path.join(androidRoot, 'app');
      const androidMain = path.join(androidApp, 'src', 'main');
      copyRecursive(path.join(projectRoot, 'native-android', 'java'), path.join(androidMain, 'java'));
      copyRecursive(path.join(projectRoot, 'native-android', 'res'), path.join(androidMain, 'res'));
      copyRecursive(path.join(projectRoot, 'native-android', 'agora-embedded'), path.join(androidRoot, 'agora-embedded'));

      const proguardPath = path.join(androidApp, 'proguard-rules.pro');
      const marker = '# HUTBHub Open LiquidGlass & Agora AI Keep Rules';
      const keepBlock = [
        '',
        marker,
        '-keep class com.meoo.hutbhub.open.glass.** { *; }',
        '-keep class com.meoo.hutbhub.open.widget.** { *; }',
        '-keep class com.newoether.agora.MainActivity { *; }',
        '-keep class com.newoether.agora.AgoraApplication { *; }',
        '',
      ].join('\n');
      const prev = fs.existsSync(proguardPath) ? fs.readFileSync(proguardPath, 'utf8') : '';
      if (!prev.includes(marker)) {
        fs.writeFileSync(proguardPath, prev + keepBlock, 'utf8');
      }
      return cfg;
    },
  ]);

  // 2. Extend AgoraApplication & register HutbNativePackage in MainApplication.kt
  config = withMainApplication(config, (cfg) => {
    let src = cfg.modResults.contents;
    if (!src.includes('import com.newoether.agora.AgoraApplication')) {
      src = src.replace(
        'import android.app.Application',
        'import com.newoether.agora.AgoraApplication',
      );
      if (!src.includes('import com.newoether.agora.AgoraApplication')) {
        src = src.replace(
          'import android.content.res.Configuration',
          'import android.content.res.Configuration\nimport com.newoether.agora.AgoraApplication',
        );
      }
    }
    src = src.replace(
      'class MainApplication : Application(), ReactApplication {',
      'class MainApplication : AgoraApplication(), ReactApplication {',
    );
    if (!src.includes('HutbNativePackage')) {
      src = src.replace(
        'import expo.modules.ExpoReactHostFactory',
        'import expo.modules.ExpoReactHostFactory\nimport com.meoo.hutbhub.open.nativebridge.HutbNativePackage',
      );
      src = src.replace(
        'PackageList(this).packages.apply {',
        'PackageList(this).packages.apply {\n          add(HutbNativePackage())',
      );
    }
    cfg.modResults.contents = src;
    return cfg;
  });

  // 3. Apply saved themeMode before super.onCreate in MainActivity.kt (zero splash flash)
  //    and capture incoming widget routes reliably on cold & warm starts.
  config = withMainActivity(config, (cfg) => {
    let src = cfg.modResults.contents;
    if (!src.includes('HutbNativeModule.applyNightMode')) {
      src = src.replace(
        'import android.os.Bundle',
        'import android.content.Context\nimport android.content.Intent\nimport android.os.Bundle\nimport com.meoo.hutbhub.open.nativebridge.HutbNativeModule',
      );
      src = src.replace(
        'super.onCreate(null)',
        'val bootTheme = getSharedPreferences(HutbNativeModule.BOOT_PREFS, Context.MODE_PRIVATE).getString("themeMode", "system") ?: "system"\n    HutbNativeModule.applyNightMode(bootTheme)\n    HutbNativeModule.captureIntentRoute(this, intent)\n    super.onCreate(null)',
      );
    } else if (!src.includes('HutbNativeModule.captureIntentRoute')) {
      if (!src.includes('import android.content.Intent')) {
        src = src.replace('import android.os.Bundle', 'import android.content.Intent\nimport android.os.Bundle');
      }
      src = src.replace(
        'super.onCreate(null)',
        'HutbNativeModule.captureIntentRoute(this, intent)\n    super.onCreate(null)',
      );
    }
    if (!src.includes('override fun onNewIntent(')) {
      src = src.replace(
        '  override fun getMainComponentName(): String = "main"',
        '  override fun onNewIntent(intent: Intent) {\n    super.onNewIntent(intent)\n    setIntent(intent)\n    HutbNativeModule.captureIntentRoute(this, intent)\n  }\n\n  override fun getMainComponentName(): String = "main"',
      );
    }
    cfg.modResults.contents = src;
    return cfg;
  });

  // 4. Patch AndroidManifest.xml (permissions, official app jump queries, FileProvider, ScheduleWidget)
  config = withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;
    manifest['uses-permission'] = manifest['uses-permission'] || [];
    for (const permName of [
      'android.permission.VIBRATE',
      'android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS',
      'com.android.launcher.permission.INSTALL_SHORTCUT',
      'android.permission.READ_SMS',
    ]) {
      if (!manifest['uses-permission'].some((p) => p.$?.['android:name'] === permName)) {
        manifest['uses-permission'].push({ $: { 'android:name': permName } });
      }
    }

    manifest.queries = manifest.queries || [{}];
    const q = manifest.queries[0];
    q.package = q.package || [];
    q.intent = q.intent || [];
    for (const pkg of [
      'com.xunmeng.pinduoduo',
      'com.taobao.taobao',
      'com.cainiao.wireless',
      'com.jingdong.app.mall',
      'com.sf.activity',
    ]) {
      if (!q.package.some((p) => p.$?.['android:name'] === pkg)) {
        q.package.push({ $: { 'android:name': pkg } });
      }
    }
    for (const scheme of ['pinduoduo', 'cainiao']) {
      if (!q.intent.some((i) => i.data?.[0]?.$?.['android:scheme'] === scheme)) {
        q.intent.push({
          action: [{ $: { 'android:name': 'android.intent.action.VIEW' } }],
          data: [{ $: { 'android:scheme': scheme } }],
        });
      }
    }

    const app = manifest.application[0];
    app.$ = app.$ || {};
    app.$['android:usesCleartextTraffic'] = 'true';
    app.provider = app.provider || [];
    const fpAuth = '${applicationId}.hutb.fileprovider';
    if (!app.provider.some((p) => p.$?.['android:authorities'] === fpAuth)) {
      app.provider.push({
        $: {
          'android:name': 'androidx.core.content.FileProvider',
          'android:authorities': fpAuth,
          'android:exported': 'false',
          'android:grantUriPermissions': 'true',
        },
        'meta-data': [
          {
            $: {
              'android:name': 'android.support.FILE_PROVIDER_PATHS',
              'android:resource': '@xml/hutb_file_paths',
            },
          },
        ],
      });
    }

    app.receiver = app.receiver || [];
    const name = '.widget.ScheduleWidgetProvider';
    if (!app.receiver.some((r) => r.$?.['android:name'] === name)) {
      app.receiver.push({
        $: {
          'android:name': name,
          'android:label': '@string/hutb_widget_schedule_label',
          'android:exported': 'true',
        },
        'intent-filter': [
          {
            action: [
              { $: { 'android:name': 'android.appwidget.action.APPWIDGET_UPDATE' } },
              { $: { 'android:name': 'com.meoo.hutbhub.open.ACTION_WIDGET_TICK' } },
              { $: { 'android:name': 'android.intent.action.DATE_CHANGED' } },
              { $: { 'android:name': 'android.intent.action.TIME_SET' } },
              { $: { 'android:name': 'android.intent.action.TIMEZONE_CHANGED' } },
            ],
          },
        ],
        'meta-data': [
          { $: { 'android:name': 'android.appwidget.provider', 'android:resource': '@xml/widget_schedule_info' } },
        ],
      });
    }

    return cfg;
  });

  // 5. Enable R8 minification & resource shrinking in release builds
  config = withGradleProperties(config, (cfg) => {
    const upsert = (key, value) => {
      const idx = cfg.modResults.findIndex((i) => i.type === 'property' && i.key === key);
      if (idx >= 0) cfg.modResults[idx].value = value;
      else cfg.modResults.push({ type: 'property', key, value });
    };
    upsert('org.gradle.jvmargs', '-Xmx4096m -XX:MaxMetaspaceSize=1024m');
    upsert('kotlin.daemon.jvmargs', '-Xmx4096m -XX:MaxMetaspaceSize=1024m');
    upsert('android.enableMinifyInReleaseBuilds', 'true');
    upsert('android.enableShrinkResourcesInReleaseBuilds', 'true');
    upsert('expo.gif.enabled', 'false');
    return cfg;
  });

  // 6. Wire Compose, Serialization, KSP classpaths & Kotlin stdlib alignment in root build.gradle
  config = withProjectBuildGradle(config, (cfg) => {
    let src = cfg.modResults.contents;
    const classpaths = [
      "classpath('org.jetbrains.kotlin:compose-compiler-gradle-plugin:2.1.20')",
      "classpath('org.jetbrains.kotlin:kotlin-serialization:2.1.20')",
      "classpath('com.google.devtools.ksp:symbol-processing-gradle-plugin:2.1.20-2.0.1')",
    ];
    for (const cp of classpaths) {
      if (!src.includes(cp)) {
        src = src.replace(
          "classpath('org.jetbrains.kotlin:kotlin-gradle-plugin')",
          `classpath('org.jetbrains.kotlin:kotlin-gradle-plugin')\n    ${cp}`,
        );
      }
    }
    if (!src.includes('https://www.jitpack.io')) {
      src = src.replace(
        /allprojects\s*\{\s*repositories\s*\{/,
        (m) => `${m}\n    maven { url 'https://www.jitpack.io' }`,
      );
    }
    if (!src.includes("force 'org.jetbrains.kotlin:kotlin-stdlib:2.1.20'")) {
      src = src.replace(
        /allprojects\s*\{/,
        `allprojects {\n  configurations.all {\n    resolutionStrategy {\n      force 'org.jetbrains.kotlin:kotlin-stdlib:2.1.20'\n      force 'org.jetbrains.kotlin:kotlin-stdlib-jdk7:2.1.20'\n      force 'org.jetbrains.kotlin:kotlin-stdlib-jdk8:2.1.20'\n      force 'org.jetbrains.kotlin:kotlin-stdlib-common:2.1.20'\n    }\n  }`,
      );
    }
    cfg.modResults.contents = src;
    return cfg;
  });

  // 7. Wire embedded Agora AI library, scoped ASM fix plugin, minSdk 26 & packaging pickFirsts in app/build.gradle
  config = withAppBuildGradle(config, (cfg) => {
    let src = cfg.modResults.contents;
    if (!src.includes('id("buildlogic.removefirstlast-fix")')) {
      src = src.replace(
        'id("com.facebook.react")',
        'id("com.facebook.react")\n    id("buildlogic.removefirstlast-fix")',
      );
    }
    if (!src.includes('-Xskip-metadata-version-check')) {
      src = src.replace(
        'compileSdk rootProject.ext.compileSdkVersion',
        "compileSdk rootProject.ext.compileSdkVersion\n\n    kotlinOptions {\n        freeCompilerArgs += ['-Xskip-metadata-version-check']\n    }",
      );
    }
    src = src.replace(/minSdkVersion\s+rootProject\.ext\.minSdkVersion/, 'minSdkVersion 26');
    if (!src.includes('META-INF/io.netty.versions.properties')) {
      src = src.replace(
        /packagingOptions\s*\{/,
        `packagingOptions {\n        resources {\n            pickFirsts += [\n                'META-INF/LICENSE.md',\n                'META-INF/LICENSE-notice.md',\n                'META-INF/INDEX.LIST',\n                'META-INF/io.netty.versions.properties'\n            ]\n        }`,
      );
    }
    if (!src.includes("implementation(project(':agora-app'))")) {
      src = src.replace(
        'implementation("com.facebook.react:react-android")',
        'implementation(project(\':agora-app\'))\n    implementation("com.facebook.react:react-android")',
      );
    }
    if (!src.includes('androidx.appcompat:appcompat:')) {
      src = src.replace(
        'implementation("com.facebook.react:react-android")',
        'implementation("com.facebook.react:react-android")\n    implementation("androidx.appcompat:appcompat:1.7.0")',
      );
    }
    cfg.modResults.contents = src;
    return cfg;
  });

  // 8. Wire Agora subprojects, build-logic, ASCII rootProject.name & Windows short CMake staging in settings.gradle
  config = withSettingsGradle(config, (cfg) => {
    let src = cfg.modResults.contents;
    if (!src.includes('includeBuild("agora-embedded/build-logic")')) {
      src = src.replace(
        'includeBuild(expoPluginsPath)',
        'includeBuild(expoPluginsPath)\n  includeBuild("agora-embedded/build-logic")',
      );
    }
    src = src.replace(/rootProject\.name\s*=\s*['"][^'"]+['"]/, "rootProject.name = 'HUTBHubOpen'");
    if (!src.includes("include ':agora-core-model'")) {
      const agoraIncludes = [
        "include ':app'",
        "include ':agora-core-model', ':agora-core-contracts', ':agora-core-presentation', ':agora-data-database', ':agora-provider-cloud', ':agora-app'",
        "project(':agora-core-model').projectDir = new File(rootDir, 'agora-embedded/core/model')",
        "project(':agora-core-contracts').projectDir = new File(rootDir, 'agora-embedded/core/contracts')",
        "project(':agora-core-presentation').projectDir = new File(rootDir, 'agora-embedded/core/presentation')",
        "project(':agora-data-database').projectDir = new File(rootDir, 'agora-embedded/data/database')",
        "project(':agora-provider-cloud').projectDir = new File(rootDir, 'agora-embedded/provider/cloud')",
        "project(':agora-app').projectDir = new File(rootDir, 'agora-embedded/app')",
      ].join('\n');
      src = src.replace("include ':app'", agoraIncludes);
    }
    const marker = '// HUTBHubOpen short CMake staging';
    if (!src.includes(marker)) {
      src += `\n${marker}\nif (System.getProperty('os.name').toLowerCase().contains('win')) {\n  def cxxStageBase = new File(System.getProperty('java.io.tmpdir'), 'hutb_open_cxx')\n  def cxxStageIndex = 0\n  gradle.beforeProject { proj ->\n    proj.pluginManager.withPlugin('com.android.library') {\n      def idx = cxxStageIndex++\n      proj.android.externalNativeBuild.cmake.buildStagingDirectory = new File(cxxStageBase, "l\${idx}")\n    }\n    proj.pluginManager.withPlugin('com.android.application') {\n      proj.android.externalNativeBuild.cmake.buildStagingDirectory = new File(cxxStageBase, 'app')\n    }\n  }\n}\n`;
    }
    cfg.modResults.contents = src;
    return cfg;
  });

  return config;
};
