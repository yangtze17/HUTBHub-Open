package com.meoo.hutbhub.open.glass

import android.graphics.Color

/**
 * 双引擎液态玻璃光学配方：
 *  1. `classic`（原版简约）：对齐 Glasmio-0.1.7 (`GlassTokens.kt` / `NativeGlassEdges.kt`) 的克制超细微光配方，
 *     边缘高光 ~0.85dp，中性石墨灰 `#1C1C1E` / 云雾白 `#F8F8FA`，保持原版纯色极简观感不变；
 *  2. `backdrop`（仿 iOS 26 液态玻璃，参考 `Kyant0/backdrop` / AndroidLiquidGlass-kmp）：
 *     完整移植 `RoundedRectRefractionWithDispersionShaderString`（圆角 SDF + 球面 `circleMap` 凸透镜折射 +
 *     `depthEffect` 纵深景深梯度 + 7 波段光谱棱镜色散红/橙/黄/绿/青/蓝/紫）+ `vibrancy()` 1.5× 色彩鲜艳度 +
 *     `DefaultHighlightShaderString` 45° 对角镜面高光 + `InnerShadow` 玻璃厚度内影 + `InteractiveHighlight` 指尖光晕。
 */
internal data class GlassRecipe(
  val blurDp: Float,
  val refractionHeightDp: Float,
  val refractionAmountDp: Float,
  val outerAmountDp: Float,
  val chromatic: Float,
  val maxLuma: Float,
  val saturation: Float,
  val tintRgb: Int,
  val tintOpacity: Float,
  val rimStrength: Float,
  val rimWidthDp: Float,
  val topSheen: Float,
  val darkOutline: Float,
  val fallbackFillArgb: Int,
  val fallbackBorderTopArgb: Int,
  val fallbackBorderBotArgb: Int,
  /** Kyant0/backdrop 专属参数：凸透镜纵深系数（0=平面，1=强凸透） */
  val depthEffect: Float = 0f,
  /** Kyant0/backdrop 专属参数：浅色模式亮度提亮（colorControls.brightness） */
  val brightnessLift: Float = 0f,
  /** Kyant0/backdrop 专属参数：内阴影深度强度 */
  val innerShadowStrength: Float = 0f,
  /** Kyant0/backdrop 专属参数：对角高光衰减幂次（falloff） */
  val highlightFalloff: Float = 1.4f,
)

internal object LiquidGlassShaders {

  fun recipeFor(variant: String, isDark: Boolean): GlassRecipe = when (variant) {
    // 底部悬浮胶囊导航栏 + 独立快捷圆球（对齐 Glasmio 图二底栏：克制通透、超细微光）
    "dock" -> if (isDark) {
      GlassRecipe(
        blurDp = 12f,
        refractionHeightDp = 16f,
        refractionAmountDp = 12f,
        outerAmountDp = 4.5f,
        chromatic = 0.28f,
        maxLuma = 0.62f,
        saturation = 1.15f,
        tintRgb = Color.rgb(28, 28, 30),
        tintOpacity = 0.68f,
        rimStrength = 0.24f,
        rimWidthDp = 0.85f,
        topSheen = 0.035f,
        darkOutline = 0f,
        fallbackFillArgb = Color.argb(228, 28, 28, 30),
        fallbackBorderTopArgb = Color.argb(42, 255, 255, 255),
        fallbackBorderBotArgb = Color.argb(14, 255, 255, 255),
      )
    } else {
      GlassRecipe(
        blurDp = 12f,
        refractionHeightDp = 16f,
        refractionAmountDp = 12f,
        outerAmountDp = 4.5f,
        chromatic = 0.24f,
        maxLuma = 0.94f,
        saturation = 1.12f,
        tintRgb = Color.rgb(248, 248, 250),
        tintOpacity = 0.72f,
        rimStrength = 0.48f,
        rimWidthDp = 0.85f,
        topSheen = 0.06f,
        darkOutline = 0.06f,
        fallbackFillArgb = Color.argb(236, 250, 250, 252),
        fallbackBorderTopArgb = Color.argb(190, 255, 255, 255),
        fallbackBorderBotArgb = Color.argb(20, 15, 23, 42),
      )
    }

    // Glasmio Clear 晶透玻璃（仅用于带丝绸底纹的特色主展示卡内部浮层）
    "clear" -> if (isDark) {
      GlassRecipe(
        blurDp = 8f,
        refractionHeightDp = 18f,
        refractionAmountDp = 14f,
        outerAmountDp = 5f,
        chromatic = 0.34f,
        maxLuma = 0.66f,
        saturation = 1.18f,
        tintRgb = Color.rgb(24, 24, 28),
        tintOpacity = 0.56f,
        rimStrength = 0.28f,
        rimWidthDp = 0.85f,
        topSheen = 0.04f,
        darkOutline = 0f,
        fallbackFillArgb = Color.argb(192, 26, 26, 30),
        fallbackBorderTopArgb = Color.argb(46, 255, 255, 255),
        fallbackBorderBotArgb = Color.argb(16, 255, 255, 255),
      )
    } else {
      GlassRecipe(
        blurDp = 8f,
        refractionHeightDp = 18f,
        refractionAmountDp = 14f,
        outerAmountDp = 5f,
        chromatic = 0.30f,
        maxLuma = 0.95f,
        saturation = 1.14f,
        tintRgb = Color.rgb(255, 255, 255),
        tintOpacity = 0.56f,
        rimStrength = 0.52f,
        rimWidthDp = 0.85f,
        topSheen = 0.08f,
        darkOutline = 0.06f,
        fallbackFillArgb = Color.argb(204, 255, 255, 255),
        fallbackBorderTopArgb = Color.argb(200, 255, 255, 255),
        fallbackBorderBotArgb = Color.argb(22, 15, 23, 42),
      )
    }

    // 悬浮圆形按钮 / 返回钮 / 日夜主题球 / 周次胶囊（对齐图二右上角太阳圆钮）
    "button" -> if (isDark) {
      GlassRecipe(
        blurDp = 10f,
        refractionHeightDp = 12f,
        refractionAmountDp = 9f,
        outerAmountDp = 3.5f,
        chromatic = 0.22f,
        maxLuma = 0.64f,
        saturation = 1.12f,
        tintRgb = Color.rgb(30, 30, 34),
        tintOpacity = 0.72f,
        rimStrength = 0.24f,
        rimWidthDp = 0.8f,
        topSheen = 0.04f,
        darkOutline = 0f,
        fallbackFillArgb = Color.argb(232, 30, 30, 34),
        fallbackBorderTopArgb = Color.argb(44, 255, 255, 255),
        fallbackBorderBotArgb = Color.argb(14, 255, 255, 255),
      )
    } else {
      GlassRecipe(
        blurDp = 10f,
        refractionHeightDp = 12f,
        refractionAmountDp = 9f,
        outerAmountDp = 3.5f,
        chromatic = 0.20f,
        maxLuma = 0.94f,
        saturation = 1.10f,
        tintRgb = Color.rgb(255, 255, 255),
        tintOpacity = 0.78f,
        rimStrength = 0.46f,
        rimWidthDp = 0.8f,
        topSheen = 0.06f,
        darkOutline = 0.06f,
        fallbackFillArgb = Color.argb(240, 255, 255, 255),
        fallbackBorderTopArgb = Color.argb(195, 255, 255, 255),
        fallbackBorderBotArgb = Color.argb(20, 15, 23, 42),
      )
    }

    // 悬浮侧边抽屉（克制柔焦 + 极细玻璃边缘）
    "drawer" -> if (isDark) {
      GlassRecipe(
        blurDp = 22f,
        refractionHeightDp = 18f,
        refractionAmountDp = 10f,
        outerAmountDp = 4f,
        chromatic = 0.16f,
        maxLuma = 0.56f,
        saturation = 1.12f,
        tintRgb = Color.rgb(22, 22, 25),
        tintOpacity = 0.82f,
        rimStrength = 0.20f,
        rimWidthDp = 0.8f,
        topSheen = 0.025f,
        darkOutline = 0f,
        fallbackFillArgb = Color.argb(244, 22, 22, 25),
        fallbackBorderTopArgb = Color.argb(38, 255, 255, 255),
        fallbackBorderBotArgb = Color.argb(12, 255, 255, 255),
      )
    } else {
      GlassRecipe(
        blurDp = 22f,
        refractionHeightDp = 18f,
        refractionAmountDp = 10f,
        outerAmountDp = 4f,
        chromatic = 0.14f,
        maxLuma = 0.92f,
        saturation = 1.10f,
        tintRgb = Color.rgb(250, 250, 252),
        tintOpacity = 0.84f,
        rimStrength = 0.42f,
        rimWidthDp = 0.8f,
        topSheen = 0.04f,
        darkOutline = 0.06f,
        fallbackFillArgb = Color.argb(246, 250, 250, 252),
        fallbackBorderTopArgb = Color.argb(185, 255, 255, 255),
        fallbackBorderBotArgb = Color.argb(18, 15, 23, 42),
      )
    }

    // 悬浮弹窗
    "modal" -> if (isDark) {
      GlassRecipe(
        blurDp = 22f,
        refractionHeightDp = 16f,
        refractionAmountDp = 10f,
        outerAmountDp = 4f,
        chromatic = 0.18f,
        maxLuma = 0.58f,
        saturation = 1.12f,
        tintRgb = Color.rgb(28, 28, 32),
        tintOpacity = 0.86f,
        rimStrength = 0.22f,
        rimWidthDp = 0.8f,
        topSheen = 0.03f,
        darkOutline = 0f,
        fallbackFillArgb = Color.argb(246, 28, 28, 32),
        fallbackBorderTopArgb = Color.argb(40, 255, 255, 255),
        fallbackBorderBotArgb = Color.argb(14, 255, 255, 255),
      )
    } else {
      GlassRecipe(
        blurDp = 22f,
        refractionHeightDp = 16f,
        refractionAmountDp = 10f,
        outerAmountDp = 4f,
        chromatic = 0.16f,
        maxLuma = 0.93f,
        saturation = 1.10f,
        tintRgb = Color.rgb(255, 255, 255),
        tintOpacity = 0.88f,
        rimStrength = 0.44f,
        rimWidthDp = 0.8f,
        topSheen = 0.05f,
        darkOutline = 0.06f,
        fallbackFillArgb = Color.argb(248, 255, 255, 255),
        fallbackBorderTopArgb = Color.argb(195, 255, 255, 255),
        fallbackBorderBotArgb = Color.argb(20, 15, 23, 42),
      )
    }

    // "lens" / "card" 极克制玻璃
    else -> if (isDark) {
      GlassRecipe(
        blurDp = 12f,
        refractionHeightDp = 14f,
        refractionAmountDp = 9f,
        outerAmountDp = 3.5f,
        chromatic = 0.20f,
        maxLuma = 0.64f,
        saturation = 1.12f,
        tintRgb = Color.rgb(28, 28, 30),
        tintOpacity = 0.74f,
        rimStrength = 0.20f,
        rimWidthDp = 0.75f,
        topSheen = 0.03f,
        darkOutline = 0f,
        fallbackFillArgb = Color.argb(236, 28, 28, 30),
        fallbackBorderTopArgb = Color.argb(36, 255, 255, 255),
        fallbackBorderBotArgb = Color.argb(12, 255, 255, 255),
      )
    } else {
      GlassRecipe(
        blurDp = 12f,
        refractionHeightDp = 14f,
        refractionAmountDp = 9f,
        outerAmountDp = 3.5f,
        chromatic = 0.18f,
        maxLuma = 0.94f,
        saturation = 1.10f,
        tintRgb = Color.rgb(255, 255, 255),
        tintOpacity = 0.78f,
        rimStrength = 0.40f,
        rimWidthDp = 0.75f,
        topSheen = 0.05f,
        darkOutline = 0.05f,
        fallbackFillArgb = Color.argb(242, 255, 255, 255),
        fallbackBorderTopArgb = Color.argb(185, 255, 255, 255),
        fallbackBorderBotArgb = Color.argb(18, 15, 23, 42),
      )
    }
  }

  /**
   * 纯正 Apple iOS 26 原生液态玻璃光学配方（`UIGlassEffect` 高透无色水晶风格）：
   *  - 零廉价霓虹/彩虹色散（仅在悬浮底栏与放大水滴透镜保留极微弱物理色散 0.06–0.08，其余 0.0）；
   *  - 轻柔光学雾化（5–16dp）+ 真实边缘凸透镜折射，让下方滚动内容在透明玻璃边缘自然弯曲放大；
   *  - 高透无色纯白/中性石墨低遮罩底色（0.24–0.44），配合 45° 锐利超细镜面高光与极浅内壁厚度影。
   */
  fun backdropRecipeFor(variant: String, isDark: Boolean): GlassRecipe = when (variant) {
    // iOS 26 悬浮胶囊底栏（高透水晶 + 边缘自然折射滚动内容）
    "dock" -> if (isDark) {
      GlassRecipe(
        blurDp = 10f,
        refractionHeightDp = 18f,
        refractionAmountDp = 22f,
        outerAmountDp = 0f,
        chromatic = 0.06f,
        maxLuma = 0.96f,
        saturation = 1.24f,
        tintRgb = Color.rgb(34, 36, 42),
        tintOpacity = 0.34f,
        rimStrength = 0.44f,
        rimWidthDp = 1.0f,
        topSheen = 0.06f,
        darkOutline = 0f,
        fallbackFillArgb = Color.argb(188, 32, 34, 40),
        fallbackBorderTopArgb = Color.argb(110, 255, 255, 255),
        fallbackBorderBotArgb = Color.argb(32, 255, 255, 255),
        depthEffect = 0.36f,
        brightnessLift = 0.02f,
        innerShadowStrength = 0.16f,
        highlightFalloff = 2.0f,
      )
    } else {
      GlassRecipe(
        blurDp = 10f,
        refractionHeightDp = 18f,
        refractionAmountDp = 22f,
        outerAmountDp = 0f,
        chromatic = 0.05f,
        maxLuma = 0.99f,
        saturation = 1.22f,
        tintRgb = Color.rgb(255, 255, 255),
        tintOpacity = 0.32f,
        rimStrength = 0.72f,
        rimWidthDp = 1.0f,
        topSheen = 0.12f,
        darkOutline = 0.09f,
        fallbackFillArgb = Color.argb(200, 255, 255, 255),
        fallbackBorderTopArgb = Color.argb(245, 255, 255, 255),
        fallbackBorderBotArgb = Color.argb(36, 15, 23, 42),
        depthEffect = 0.36f,
        brightnessLift = 0.08f,
        innerShadowStrength = 0.10f,
        highlightFalloff = 2.0f,
      )
    }

    // iOS 26 底部导航栏选中水滴放大透镜（Liquid Tab Lens）
    "lens" -> if (isDark) {
      GlassRecipe(
        blurDp = 2.5f,
        refractionHeightDp = 12f,
        refractionAmountDp = 20f,
        outerAmountDp = 0f,
        chromatic = 0.08f,
        maxLuma = 0.98f,
        saturation = 1.28f,
        tintRgb = Color.rgb(255, 255, 255),
        tintOpacity = 0.14f,
        rimStrength = 0.54f,
        rimWidthDp = 1.05f,
        topSheen = 0.10f,
        darkOutline = 0f,
        fallbackFillArgb = Color.argb(46, 255, 255, 255),
        fallbackBorderTopArgb = Color.argb(135, 255, 255, 255),
        fallbackBorderBotArgb = Color.argb(38, 255, 255, 255),
        depthEffect = 0.62f,
        brightnessLift = 0.04f,
        innerShadowStrength = 0.12f,
        highlightFalloff = 1.85f,
      )
    } else {
      GlassRecipe(
        blurDp = 2.5f,
        refractionHeightDp = 12f,
        refractionAmountDp = 20f,
        outerAmountDp = 0f,
        chromatic = 0.07f,
        maxLuma = 1.0f,
        saturation = 1.24f,
        tintRgb = Color.rgb(255, 255, 255),
        tintOpacity = 0.54f,
        rimStrength = 0.82f,
        rimWidthDp = 1.05f,
        topSheen = 0.18f,
        darkOutline = 0.08f,
        fallbackFillArgb = Color.argb(215, 255, 255, 255),
        fallbackBorderTopArgb = Color.argb(252, 255, 255, 255),
        fallbackBorderBotArgb = Color.argb(34, 15, 23, 42),
        depthEffect = 0.62f,
        brightnessLift = 0.10f,
        innerShadowStrength = 0.08f,
        highlightFalloff = 1.85f,
      )
    }

    // iOS 26 悬浮圆形按钮 / 返回钮 / 日夜切换球 / 周次胶囊（高透无色晶莹水滴）
    "button" -> if (isDark) {
      GlassRecipe(
        blurDp = 8f,
        refractionHeightDp = 14f,
        refractionAmountDp = 18f,
        outerAmountDp = 0f,
        chromatic = 0.04f,
        maxLuma = 0.96f,
        saturation = 1.22f,
        tintRgb = Color.rgb(38, 40, 46),
        tintOpacity = 0.36f,
        rimStrength = 0.46f,
        rimWidthDp = 0.95f,
        topSheen = 0.07f,
        darkOutline = 0f,
        fallbackFillArgb = Color.argb(196, 36, 38, 44),
        fallbackBorderTopArgb = Color.argb(116, 255, 255, 255),
        fallbackBorderBotArgb = Color.argb(30, 255, 255, 255),
        depthEffect = 0.52f,
        brightnessLift = 0.02f,
        innerShadowStrength = 0.14f,
        highlightFalloff = 2.0f,
      )
    } else {
      GlassRecipe(
        blurDp = 8f,
        refractionHeightDp = 14f,
        refractionAmountDp = 18f,
        outerAmountDp = 0f,
        chromatic = 0.03f,
        maxLuma = 0.99f,
        saturation = 1.18f,
        tintRgb = Color.rgb(255, 255, 255),
        tintOpacity = 0.38f,
        rimStrength = 0.76f,
        rimWidthDp = 0.95f,
        topSheen = 0.14f,
        darkOutline = 0.09f,
        fallbackFillArgb = Color.argb(214, 255, 255, 255),
        fallbackBorderTopArgb = Color.argb(248, 255, 255, 255),
        fallbackBorderBotArgb = Color.argb(38, 15, 23, 42),
        depthEffect = 0.52f,
        brightnessLift = 0.09f,
        innerShadowStrength = 0.09f,
        highlightFalloff = 2.0f,
      )
    }

    // 晶透特色横幅（丝绸卡内部透明玻璃浮层）
    "clear" -> if (isDark) {
      GlassRecipe(
        blurDp = 7f,
        refractionHeightDp = 18f,
        refractionAmountDp = 24f,
        outerAmountDp = 0f,
        chromatic = 0.05f,
        maxLuma = 0.96f,
        saturation = 1.24f,
        tintRgb = Color.rgb(26, 28, 34),
        tintOpacity = 0.30f,
        rimStrength = 0.48f,
        rimWidthDp = 1.0f,
        topSheen = 0.07f,
        darkOutline = 0f,
        fallbackFillArgb = Color.argb(170, 26, 28, 34),
        fallbackBorderTopArgb = Color.argb(118, 255, 255, 255),
        fallbackBorderBotArgb = Color.argb(32, 255, 255, 255),
        depthEffect = 0.58f,
        brightnessLift = 0.02f,
        innerShadowStrength = 0.15f,
        highlightFalloff = 2.1f,
      )
    } else {
      GlassRecipe(
        blurDp = 7f,
        refractionHeightDp = 18f,
        refractionAmountDp = 24f,
        outerAmountDp = 0f,
        chromatic = 0.04f,
        maxLuma = 0.99f,
        saturation = 1.20f,
        tintRgb = Color.rgb(255, 255, 255),
        tintOpacity = 0.36f,
        rimStrength = 0.78f,
        rimWidthDp = 1.0f,
        topSheen = 0.13f,
        darkOutline = 0.08f,
        fallbackFillArgb = Color.argb(196, 255, 255, 255),
        fallbackBorderTopArgb = Color.argb(248, 255, 255, 255),
        fallbackBorderBotArgb = Color.argb(36, 15, 23, 42),
        depthEffect = 0.58f,
        brightnessLift = 0.09f,
        innerShadowStrength = 0.09f,
        highlightFalloff = 2.1f,
      )
    }

    // 悬浮侧边抽屉（纯净 iOS 26 柔焦水晶面板，底层真实内容柔和穿透折射）
    "drawer" -> if (isDark) {
      GlassRecipe(
        blurDp = 18f,
        refractionHeightDp = 20f,
        refractionAmountDp = 24f,
        outerAmountDp = 0f,
        chromatic = 0.0f,
        maxLuma = 0.92f,
        saturation = 1.22f,
        tintRgb = Color.rgb(24, 24, 28),
        tintOpacity = 0.52f,
        rimStrength = 0.38f,
        rimWidthDp = 1.0f,
        topSheen = 0.04f,
        darkOutline = 0f,
        fallbackFillArgb = Color.argb(226, 24, 24, 28),
        fallbackBorderTopArgb = Color.argb(92, 255, 255, 255),
        fallbackBorderBotArgb = Color.argb(24, 255, 255, 255),
        depthEffect = 0.42f,
        brightnessLift = 0f,
        innerShadowStrength = 0.16f,
        highlightFalloff = 2.2f,
      )
    } else {
      GlassRecipe(
        blurDp = 18f,
        refractionHeightDp = 20f,
        refractionAmountDp = 24f,
        outerAmountDp = 0f,
        chromatic = 0.0f,
        maxLuma = 0.98f,
        saturation = 1.18f,
        tintRgb = Color.rgb(252, 252, 254),
        tintOpacity = 0.56f,
        rimStrength = 0.66f,
        rimWidthDp = 1.0f,
        topSheen = 0.08f,
        darkOutline = 0.08f,
        fallbackFillArgb = Color.argb(236, 252, 252, 254),
        fallbackBorderTopArgb = Color.argb(242, 255, 255, 255),
        fallbackBorderBotArgb = Color.argb(32, 15, 23, 42),
        depthEffect = 0.42f,
        brightnessLift = 0.10f,
        innerShadowStrength = 0.09f,
        highlightFalloff = 2.2f,
      )
    }

    // iOS 26 悬浮弹窗与居中详情卡片（纯净柔焦水晶 + 锐利边缘折射）
    "modal" -> if (isDark) {
      GlassRecipe(
        blurDp = 16f,
        refractionHeightDp = 20f,
        refractionAmountDp = 26f,
        outerAmountDp = 0f,
        chromatic = 0.0f,
        maxLuma = 0.94f,
        saturation = 1.24f,
        tintRgb = Color.rgb(28, 28, 32),
        tintOpacity = 0.54f,
        rimStrength = 0.42f,
        rimWidthDp = 1.05f,
        topSheen = 0.05f,
        darkOutline = 0f,
        fallbackFillArgb = Color.argb(232, 28, 28, 32),
        fallbackBorderTopArgb = Color.argb(104, 255, 255, 255),
        fallbackBorderBotArgb = Color.argb(28, 255, 255, 255),
        depthEffect = 0.56f,
        brightnessLift = 0.01f,
        innerShadowStrength = 0.16f,
        highlightFalloff = 2.15f,
      )
    } else {
      GlassRecipe(
        blurDp = 16f,
        refractionHeightDp = 20f,
        refractionAmountDp = 26f,
        outerAmountDp = 0f,
        chromatic = 0.0f,
        maxLuma = 0.99f,
        saturation = 1.20f,
        tintRgb = Color.rgb(255, 255, 255),
        tintOpacity = 0.58f,
        rimStrength = 0.70f,
        rimWidthDp = 1.05f,
        topSheen = 0.10f,
        darkOutline = 0.09f,
        fallbackFillArgb = Color.argb(240, 255, 255, 255),
        fallbackBorderTopArgb = Color.argb(248, 255, 255, 255),
        fallbackBorderBotArgb = Color.argb(34, 15, 23, 42),
        depthEffect = 0.56f,
        brightnessLift = 0.12f,
        innerShadowStrength = 0.09f,
        highlightFalloff = 2.15f,
      )
    }

    // 显式玻璃卡片（纯净无色玻璃）
    else -> if (isDark) {
      GlassRecipe(
        blurDp = 12f,
        refractionHeightDp = 16f,
        refractionAmountDp = 20f,
        outerAmountDp = 0f,
        chromatic = 0.0f,
        maxLuma = 0.94f,
        saturation = 1.20f,
        tintRgb = Color.rgb(30, 30, 34),
        tintOpacity = 0.46f,
        rimStrength = 0.38f,
        rimWidthDp = 0.95f,
        topSheen = 0.05f,
        darkOutline = 0f,
        fallbackFillArgb = Color.argb(214, 30, 30, 34),
        fallbackBorderTopArgb = Color.argb(96, 255, 255, 255),
        fallbackBorderBotArgb = Color.argb(24, 255, 255, 255),
        depthEffect = 0.45f,
        brightnessLift = 0.01f,
        innerShadowStrength = 0.14f,
        highlightFalloff = 2.1f,
      )
    } else {
      GlassRecipe(
        blurDp = 12f,
        refractionHeightDp = 16f,
        refractionAmountDp = 20f,
        outerAmountDp = 0f,
        chromatic = 0.0f,
        maxLuma = 0.99f,
        saturation = 1.18f,
        tintRgb = Color.rgb(255, 255, 255),
        tintOpacity = 0.52f,
        rimStrength = 0.68f,
        rimWidthDp = 0.95f,
        topSheen = 0.10f,
        darkOutline = 0.08f,
        fallbackFillArgb = Color.argb(228, 255, 255, 255),
        fallbackBorderTopArgb = Color.argb(246, 255, 255, 255),
        fallbackBorderBotArgb = Color.argb(30, 15, 23, 42),
        depthEffect = 0.45f,
        brightnessLift = 0.09f,
        innerShadowStrength = 0.08f,
        highlightFalloff = 2.1f,
      )
    }
  }

  /**
   * Telegram Android 官方液态玻璃配方（直接参考 `Telegram-Android-master` 的 `day.attheme`、
   * `darkblue.attheme`、`BlurredBackgroundProviderImpl.java` 与 `LiquidGlassEffect.java`）：
   *  - 浅色采用 Telegram 纯净雪白微透底色（`#FFFFFF`）+ 极细双月牙微光；
   *  - 深色采用 Telegram 经典深蓝灰（`#202E3E` / `#233141` `glass_targetMainTabs`）+ 斯涅尔光学折射；
   *  - 零彩虹色散，清爽通透且边界利落。
   */
  fun telegramRecipeFor(variant: String, isDark: Boolean): GlassRecipe = when (variant) {
    "dock" -> if (isDark) {
      GlassRecipe(
        blurDp = 14f,
        refractionHeightDp = 14f,
        refractionAmountDp = 14f,
        outerAmountDp = 0f,
        chromatic = 0f,
        maxLuma = 0.96f,
        saturation = 1.16f,
        tintRgb = Color.rgb(32, 46, 62), // darkblue.attheme glass_targetMainTabs #202E3E
        tintOpacity = 0.56f,
        rimStrength = 0.34f,
        rimWidthDp = 0.75f,
        topSheen = 0.04f,
        darkOutline = 0f,
        fallbackFillArgb = Color.argb(222, 32, 46, 62),
        fallbackBorderTopArgb = Color.argb(58, 121, 196, 252),
        fallbackBorderBotArgb = Color.argb(24, 255, 255, 255),
        depthEffect = 1.38f, // Telegram refract_index
        brightnessLift = 0.42f, // Telegram refract_intensity
        innerShadowStrength = 0.12f,
      )
    } else {
      GlassRecipe(
        blurDp = 14f,
        refractionHeightDp = 14f,
        refractionAmountDp = 14f,
        outerAmountDp = 0f,
        chromatic = 0f,
        maxLuma = 0.99f,
        saturation = 1.14f,
        tintRgb = Color.rgb(255, 255, 255),
        tintOpacity = 0.62f,
        rimStrength = 0.56f,
        rimWidthDp = 0.75f,
        topSheen = 0.08f,
        darkOutline = 0.08f,
        fallbackFillArgb = Color.argb(232, 255, 255, 255),
        fallbackBorderTopArgb = Color.argb(230, 255, 255, 255),
        fallbackBorderBotArgb = Color.argb(36, 41, 138, 207),
        depthEffect = 1.36f,
        brightnessLift = 0.40f,
        innerShadowStrength = 0.07f,
      )
    }

    "lens" -> if (isDark) {
      GlassRecipe(
        blurDp = 4f,
        refractionHeightDp = 10f,
        refractionAmountDp = 12f,
        outerAmountDp = 0f,
        chromatic = 0f,
        maxLuma = 0.98f,
        saturation = 1.22f,
        tintRgb = Color.rgb(100, 181, 239), // #64B5EF Telegram night accent
        tintOpacity = 0.18f,
        rimStrength = 0.36f,
        rimWidthDp = 0.8f,
        topSheen = 0.06f,
        darkOutline = 0f,
        fallbackFillArgb = Color.argb(46, 100, 181, 239),
        fallbackBorderTopArgb = Color.argb(72, 121, 196, 252),
        fallbackBorderBotArgb = Color.argb(22, 121, 196, 252),
        depthEffect = 1.44f,
        brightnessLift = 0.48f,
        innerShadowStrength = 0.08f,
      )
    } else {
      GlassRecipe(
        blurDp = 4f,
        refractionHeightDp = 10f,
        refractionAmountDp = 12f,
        outerAmountDp = 0f,
        chromatic = 0f,
        maxLuma = 0.99f,
        saturation = 1.18f,
        tintRgb = Color.rgb(34, 154, 240), // #229AF0 Telegram day accent
        tintOpacity = 0.14f,
        rimStrength = 0.48f,
        rimWidthDp = 0.8f,
        topSheen = 0.09f,
        darkOutline = 0.05f,
        fallbackFillArgb = Color.argb(36, 34, 154, 240),
        fallbackBorderTopArgb = Color.argb(120, 255, 255, 255),
        fallbackBorderBotArgb = Color.argb(28, 34, 154, 240),
        depthEffect = 1.42f,
        brightnessLift = 0.46f,
        innerShadowStrength = 0.06f,
      )
    }

    "button" -> if (isDark) {
      GlassRecipe(
        blurDp = 12f,
        refractionHeightDp = 12f,
        refractionAmountDp = 12f,
        outerAmountDp = 0f,
        chromatic = 0f,
        maxLuma = 0.96f,
        saturation = 1.15f,
        tintRgb = Color.rgb(35, 49, 65), // darkblue.attheme glass_targetMainTopPanel #233141
        tintOpacity = 0.58f,
        rimStrength = 0.36f,
        rimWidthDp = 0.75f,
        topSheen = 0.05f,
        darkOutline = 0f,
        fallbackFillArgb = Color.argb(226, 35, 49, 65),
        fallbackBorderTopArgb = Color.argb(64, 121, 196, 252),
        fallbackBorderBotArgb = Color.argb(20, 255, 255, 255),
        depthEffect = 1.38f,
        brightnessLift = 0.40f,
        innerShadowStrength = 0.10f,
      )
    } else {
      GlassRecipe(
        blurDp = 12f,
        refractionHeightDp = 12f,
        refractionAmountDp = 12f,
        outerAmountDp = 0f,
        chromatic = 0f,
        maxLuma = 0.99f,
        saturation = 1.12f,
        tintRgb = Color.rgb(255, 255, 255),
        tintOpacity = 0.66f,
        rimStrength = 0.58f,
        rimWidthDp = 0.75f,
        topSheen = 0.09f,
        darkOutline = 0.08f,
        fallbackFillArgb = Color.argb(236, 255, 255, 255),
        fallbackBorderTopArgb = Color.argb(238, 255, 255, 255),
        fallbackBorderBotArgb = Color.argb(34, 41, 138, 207),
        depthEffect = 1.36f,
        brightnessLift = 0.38f,
        innerShadowStrength = 0.06f,
      )
    }

    "drawer" -> if (isDark) {
      GlassRecipe(
        blurDp = 18f,
        refractionHeightDp = 16f,
        refractionAmountDp = 14f,
        outerAmountDp = 0f,
        chromatic = 0f,
        maxLuma = 0.94f,
        saturation = 1.15f,
        tintRgb = Color.rgb(29, 39, 51), // darkblue.attheme windowBackgroundWhite #1D2733
        tintOpacity = 0.62f,
        rimStrength = 0.30f,
        rimWidthDp = 0.8f,
        topSheen = 0.035f,
        darkOutline = 0f,
        fallbackFillArgb = Color.argb(232, 29, 39, 51),
        fallbackBorderTopArgb = Color.argb(54, 121, 196, 252),
        fallbackBorderBotArgb = Color.argb(18, 255, 255, 255),
        depthEffect = 1.35f,
        brightnessLift = 0.36f,
        innerShadowStrength = 0.12f,
      )
    } else {
      GlassRecipe(
        blurDp = 18f,
        refractionHeightDp = 16f,
        refractionAmountDp = 14f,
        outerAmountDp = 0f,
        chromatic = 0f,
        maxLuma = 0.99f,
        saturation = 1.12f,
        tintRgb = Color.rgb(252, 254, 255),
        tintOpacity = 0.68f,
        rimStrength = 0.50f,
        rimWidthDp = 0.8f,
        topSheen = 0.06f,
        darkOutline = 0.07f,
        fallbackFillArgb = Color.argb(238, 252, 254, 255),
        fallbackBorderTopArgb = Color.argb(230, 255, 255, 255),
        fallbackBorderBotArgb = Color.argb(30, 41, 138, 207),
        depthEffect = 1.34f,
        brightnessLift = 0.34f,
        innerShadowStrength = 0.07f,
      )
    }

    "modal" -> if (isDark) {
      GlassRecipe(
        blurDp = 18f,
        refractionHeightDp = 16f,
        refractionAmountDp = 14f,
        outerAmountDp = 0f,
        chromatic = 0f,
        maxLuma = 0.94f,
        saturation = 1.15f,
        tintRgb = Color.rgb(33, 45, 59), // darkblue.attheme dialogBackground #212D3B
        tintOpacity = 0.66f,
        rimStrength = 0.32f,
        rimWidthDp = 0.8f,
        topSheen = 0.04f,
        darkOutline = 0f,
        fallbackFillArgb = Color.argb(236, 33, 45, 59),
        fallbackBorderTopArgb = Color.argb(58, 121, 196, 252),
        fallbackBorderBotArgb = Color.argb(22, 255, 255, 255),
        depthEffect = 1.35f,
        brightnessLift = 0.36f,
        innerShadowStrength = 0.12f,
      )
    } else {
      GlassRecipe(
        blurDp = 18f,
        refractionHeightDp = 16f,
        refractionAmountDp = 14f,
        outerAmountDp = 0f,
        chromatic = 0f,
        maxLuma = 0.99f,
        saturation = 1.12f,
        tintRgb = Color.rgb(255, 255, 255),
        tintOpacity = 0.72f,
        rimStrength = 0.52f,
        rimWidthDp = 0.8f,
        topSheen = 0.07f,
        darkOutline = 0.08f,
        fallbackFillArgb = Color.argb(242, 255, 255, 255),
        fallbackBorderTopArgb = Color.argb(236, 255, 255, 255),
        fallbackBorderBotArgb = Color.argb(32, 41, 138, 207),
        depthEffect = 1.34f,
        brightnessLift = 0.34f,
        innerShadowStrength = 0.07f,
      )
    }

    else -> if (isDark) {
      GlassRecipe(
        blurDp = 14f,
        refractionHeightDp = 14f,
        refractionAmountDp = 12f,
        outerAmountDp = 0f,
        chromatic = 0f,
        maxLuma = 0.95f,
        saturation = 1.14f,
        tintRgb = Color.rgb(29, 39, 51),
        tintOpacity = 0.56f,
        rimStrength = 0.30f,
        rimWidthDp = 0.75f,
        topSheen = 0.04f,
        darkOutline = 0f,
        fallbackFillArgb = Color.argb(220, 29, 39, 51),
        fallbackBorderTopArgb = Color.argb(54, 121, 196, 252),
        fallbackBorderBotArgb = Color.argb(18, 255, 255, 255),
        depthEffect = 1.36f,
        brightnessLift = 0.38f,
        innerShadowStrength = 0.10f,
      )
    } else {
      GlassRecipe(
        blurDp = 14f,
        refractionHeightDp = 14f,
        refractionAmountDp = 12f,
        outerAmountDp = 0f,
        chromatic = 0f,
        maxLuma = 0.99f,
        saturation = 1.12f,
        tintRgb = Color.rgb(255, 255, 255),
        tintOpacity = 0.60f,
        rimStrength = 0.50f,
        rimWidthDp = 0.75f,
        topSheen = 0.07f,
        darkOutline = 0.07f,
        fallbackFillArgb = Color.argb(232, 255, 255, 255),
        fallbackBorderTopArgb = Color.argb(232, 255, 255, 255),
        fallbackBorderBotArgb = Color.argb(30, 41, 138, 207),
        depthEffect = 1.35f,
        brightnessLift = 0.36f,
        innerShadowStrength = 0.06f,
      )
    }
  }

  /**
   * Android 13+ (API 33+) 原版 Glasmio 风格 AGSL 着色器（`engineStyle = "classic"` 专用，保持原版视觉不变）。
   */
  const val LIQUID_GLASS_AGSL: String = """
uniform shader content;
uniform float2 size;
uniform float4 cornerRadii;
uniform float capturePadding;
uniform float refractionHeight;
uniform float refractionAmount;
uniform float outerAmount;
uniform float chromatic;
uniform float maxLuma;
uniform float saturation;
uniform float4 tintColor;
uniform float rimStrength;
uniform float rimWidth;
uniform float topSheen;
uniform float darkOutline;
uniform float isDark;

float2 safeNormal(float2 v) {
    return v / max(length(v), 0.00001);
}

float radiusForPoint(float2 p, float2 halfExtent) {
    bool left = p.x < halfExtent.x;
    bool top = p.y < halfExtent.y;
    if (top) return left ? cornerRadii.x : cornerRadii.y;
    return left ? cornerRadii.w : cornerRadii.z;
}

float3 squircleField(float2 p) {
    float2 halfExtent = size * 0.5;
    float2 local = p - halfExtent;
    float radius = radiusForPoint(p, halfExtent);
    if (radius <= 0.5) {
        float2 edge = abs(local) - halfExtent;
        float2 signs = float2(local.x < 0.0 ? -1.0 : 1.0, local.y < 0.0 ? -1.0 : 1.0);
        float2 n = signs * (edge.x > edge.y ? float2(1.0, 0.0) : float2(0.0, 1.0));
        float dist = length(max(edge, 0.0)) + min(max(edge.x, edge.y), 0.0);
        return float3(dist, n);
    }
    float expandedRadius = radius * 1.528665;
    float2 curvature = clamp(2.891557 - 1.445779 * (halfExtent * 2.0) / max(expandedRadius, 0.001), 0.0, 1.0);
    float baseRadius = mix(expandedRadius, radius, max(curvature.x, curvature.y));
    float2 edge = abs(local) - halfExtent;
    float2 circle = edge + baseRadius;
    float interior = min(max(circle.x, circle.y), 0.0);
    float2 z = max((edge + expandedRadius) / max(expandedRadius, 0.001), 0.0);
    float largest = max(z.x, z.y);
    float t = largest > 0.0 ? clamp(min(z.x, z.y) / largest, 0.0, 1.0) : 0.0;
    float d = length(z);
    float poly = ((((-0.926054 * t + 3.15601) * t - 3.64122) * t + 1.26803) * t + 0.268531) * t * t;
    float raw = d + 1.0 - 1.0 / max(1.0 - poly * clamp(d, 0.0, 1.0), 0.001);
    float alt = 0.345834 + 0.654166 * length(max(1.528665 * z - 0.528665, 0.0));
    float w = clamp((z.y > z.x ? 1.0 : -1.0) * (t - 1.0) + 0.5, 0.0, 1.0);
    float corrected = mix(mix(raw, alt, curvature.x), mix(raw, alt, curvature.y), w);
    float dist = interior + expandedRadius * (corrected - 1.0);

    float2 posN = safeNormal(max(circle, 0.0));
    if (posN.x + posN.y <= 0.0) {
        posN = circle.x > circle.y ? float2(1.0, 0.0) : float2(0.0, 1.0);
    }
    float2 n = posN * float2(local.x < 0.0 ? -1.0 : 1.0, local.y < 0.0 ? -1.0 : 1.0);
    return float3(dist, safeNormal(n));
}

float glassDisplacement(float sd, float invHeight, float signedAmount) {
    float u = clamp(-sd * invHeight, 0.0, 1.0);
    return signedAmount * (1.0 - clamp(sqrt(max(u * (2.0 - u), 0.0)), 0.0, 1.0));
}

float3 sampleRgb(float2 coord, float2 maxCoord) {
    float2 clamped = clamp(coord, float2(1.0), maxCoord);
    half4 c = content.eval(clamped);
    return float3(c.rgb) / max(float(c.a), 0.001);
}

half4 main(float2 coordinate) {
    float2 p = coordinate - capturePadding;
    float3 field = squircleField(p);
    float sd = field.x;
    if (sd > 1.25) {
        return half4(0.0);
    }

    float cov = clamp(0.5 - sd, 0.0, 1.0);
    float2 n = field.yz;
    float2 halfExtent = max(size * 0.5, float2(1.0));
    float2 maxCoord = size + capturePadding * 2.0 - 1.0;

    float3 rgb;
    if (refractionHeight > 0.5 && -sd < refractionHeight) {
        float innerDisp = glassDisplacement(sd, 1.0 / refractionHeight, -refractionAmount);
        float2 disp = n * innerDisp;
        float2 refracted = coordinate + disp;
        if (chromatic > 0.01) {
            float2 rel = p - halfExtent;
            float crossTerm = clamp((rel.x * rel.y) / max(halfExtent.x * halfExtent.y, 1.0), -1.0, 1.0);
            float2 shift = disp * (0.18 + 0.36 * abs(crossTerm)) * chromatic;
            float3 cR = sampleRgb(refracted + shift, maxCoord);
            float3 cG = sampleRgb(refracted, maxCoord);
            float3 cB = sampleRgb(refracted - shift, maxCoord);
            rgb = float3(cR.r, cG.g, cB.b);
        } else {
            rgb = sampleRgb(refracted, maxCoord);
        }
        float outerWidth = max(refractionHeight * 0.30, 2.0);
        if (outerAmount > 0.1 && -sd < outerWidth) {
            float outerDisp = glassDisplacement(sd, 1.0 / outerWidth, outerAmount);
            float3 outerRgb = sampleRgb(coordinate + n * outerDisp, maxCoord);
            float ow = clamp((sd + outerWidth) / outerWidth, 0.0, 1.0) * 0.34;
            rgb = mix(rgb, outerRgb, ow);
        }
    } else {
        rgb = sampleRgb(coordinate, maxCoord);
    }

    float Y = dot(rgb, float3(0.2126, 0.7152, 0.0722));
    float gain = clamp(1.0 - Y * (1.0 - maxLuma), 0.0, 1.0);
    rgb = mix(float3(gain * Y), gain * rgb, 1.0 + 0.25 * (1.0 - gain));
    float Y2 = dot(rgb, float3(0.2126, 0.7152, 0.0722));
    rgb = mix(float3(Y2), rgb, saturation);

    rgb = mix(rgb, tintColor.rgb, tintColor.a);
    float sheen = smoothstep(size.y * 0.36, 0.0, p.y) * topSheen;
    rgb = mix(rgb, float3(1.0), sheen);

    float2 lightDir = normalize(float2(-0.62, -0.78));
    float strip = smoothstep(-max(rimWidth * 1.35, 1.0), -0.15, sd);
    float alignTop = clamp((dot(n, lightDir) - 0.24) / 0.76, 0.0, 1.0);
    float alignBot = clamp((dot(-n, lightDir) - 0.28) / 0.72, 0.0, 1.0);
    float keyGlint = pow(alignTop, 1.55);
    float fillGlint = pow(alignBot, 1.95) * 0.45;
    float hairline = (0.04 + 0.96 * keyGlint + fillGlint) * strip * rimStrength;
    rgb += float3(1.0) * hairline;

    if (darkOutline > 0.001) {
        float outerLine = smoothstep(-1.0, -0.05, sd) * (1.0 - 0.65 * keyGlint);
        rgb = mix(rgb, float3(0.08, 0.10, 0.14), outerLine * darkOutline);
    }

    rgb = clamp(rgb, 0.0, 1.0);
    return half4(rgb * cov, cov);
}
"""

  /**
   * Android 13+ (API 33+) 仿 iOS 26 液态玻璃着色器（忠实移植 `Kyant0/backdrop`）：
   *  1. RoundedRect SDF + `circleMap` 凸透镜曲面位移 + `depthEffect` 径向纵深折射；
   *  2. 7 波段光谱棱镜色散（红 / 橙 / 黄 / 绿 / 青 / 蓝 / 紫加权积分，对齐 `RoundedRectRefractionWithDispersionShaderString`）；
   *  3. `vibrancy()` 1.5x 鲜艳度 + `colorControls` 亮度增益 + 通透表面着色；
   *  4. `DefaultHighlightShaderString` 45° 双轴对角镜面高光 + `InnerShadow` 玻璃内壁厚度影；
   *  5. `InteractiveHighlight` 指尖实时径向玻璃高光漫反射。
   */
  const val BACKDROP_LIQUID_GLASS_AGSL: String = """
uniform shader content;
uniform float2 size;
uniform float4 cornerRadii;
uniform float capturePadding;
uniform float refractionHeight;
uniform float refractionAmount;
uniform float depthEffect;
uniform float chromaticAberration;
uniform float saturation;
uniform float brightnessLift;
uniform float4 tintColor;
uniform float rimStrength;
uniform float rimWidth;
uniform float highlightFalloff;
uniform float innerShadowStrength;
uniform float topSheen;
uniform float darkOutline;
uniform float isDark;
uniform float2 touchPos;
uniform float pressProgress;

float2 safeNormal(float2 v) {
    return v / max(length(v), 0.0001);
}

float radiusAt(float2 centeredCoord, float4 radii) {
    if (centeredCoord.x >= 0.0) {
        if (centeredCoord.y <= 0.0) return radii.y;
        else return radii.z;
    } else {
        if (centeredCoord.y <= 0.0) return radii.x;
        else return radii.w;
    }
}

float sdRoundedRect(float2 coord, float2 halfSize, float radius) {
    float2 cornerCoord = abs(coord) - (halfSize - float2(radius));
    float outside = length(max(cornerCoord, 0.0)) - radius;
    float inside = min(max(cornerCoord.x, cornerCoord.y), 0.0);
    return outside + inside;
}

float2 gradSdRoundedRect(float2 coord, float2 halfSize, float radius) {
    float2 cornerCoord = abs(coord) - (halfSize - float2(radius));
    float2 sgn = float2(coord.x < 0.0 ? -1.0 : 1.0, coord.y < 0.0 ? -1.0 : 1.0);
    if (cornerCoord.x >= 0.0 || cornerCoord.y >= 0.0) {
        return sgn * safeNormal(max(cornerCoord, 0.0));
    } else {
        float gradX = step(cornerCoord.y, cornerCoord.x);
        return sgn * float2(gradX, 1.0 - gradX);
    }
}

float circleMap(float x) {
    float cx = clamp(x, 0.0, 1.0);
    return 1.0 - sqrt(max(1.0 - cx * cx, 0.0));
}

float3 sampleClamped(float2 coord, float2 maxCoord) {
    float2 clamped = clamp(coord, float2(1.0), maxCoord);
    half4 c = content.eval(clamped);
    return float3(c.rgb) / max(float(c.a), 0.001);
}

half4 main(float2 coordinate) {
    float2 p = coordinate - capturePadding;
    float2 halfSize = max(size * 0.5, float2(1.0));
    float2 centeredCoord = p - halfSize;
    float radius = radiusAt(centeredCoord, cornerRadii);

    float sd = sdRoundedRect(centeredCoord, halfSize, radius);
    if (sd > 1.25) {
        return half4(0.0);
    }

    float cov = clamp(0.5 - sd, 0.0, 1.0);
    float2 maxCoord = size + capturePadding * 2.0 - 1.0;
    float gradRadius = min(radius * 1.5, min(halfSize.x, halfSize.y));
    float2 baseGrad = gradSdRoundedRect(centeredCoord, halfSize, gradRadius);

    // 1. Kyant0/backdrop 凸透镜折射 + 7 波段光谱棱镜色散
    float3 rgb;
    if (refractionHeight > 0.5 && -sd < refractionHeight) {
        float clampedSd = min(sd, 0.0);
        float d = circleMap(1.0 - (-clampedSd) / refractionHeight) * (-refractionAmount);
        float2 grad = safeNormal(baseGrad + depthEffect * safeNormal(centeredCoord));
        float2 refractedCoord = coordinate + d * grad;

        if (chromaticAberration > 0.01) {
            float dispersionIntensity = chromaticAberration * clamp((centeredCoord.x * centeredCoord.y) / max(halfSize.x * halfSize.y, 1.0), -1.0, 1.0);
            float2 dispersedCoord = d * grad * dispersionIntensity;

            float3 acc = float3(0.0);
            float3 cRed = sampleClamped(refractedCoord + dispersedCoord, maxCoord);
            acc.r += cRed.r / 3.5;

            float3 cOrange = sampleClamped(refractedCoord + dispersedCoord * (2.0 / 3.0), maxCoord);
            acc.r += cOrange.r / 3.5;
            acc.g += cOrange.g / 7.0;

            float3 cYellow = sampleClamped(refractedCoord + dispersedCoord * (1.0 / 3.0), maxCoord);
            acc.r += cYellow.r / 3.5;
            acc.g += cYellow.g / 3.5;

            float3 cGreen = sampleClamped(refractedCoord, maxCoord);
            acc.g += cGreen.g / 3.5;

            float3 cCyan = sampleClamped(refractedCoord - dispersedCoord * (1.0 / 3.0), maxCoord);
            acc.g += cCyan.g / 3.5;
            acc.b += cCyan.b / 3.0;

            float3 cBlue = sampleClamped(refractedCoord - dispersedCoord * (2.0 / 3.0), maxCoord);
            acc.b += cBlue.b / 3.0;

            float3 cPurple = sampleClamped(refractedCoord - dispersedCoord, maxCoord);
            acc.r += cPurple.r / 7.0;
            acc.b += cPurple.b / 3.0;

            rgb = acc;
        } else {
            rgb = sampleClamped(refractedCoord, maxCoord);
        }
    } else {
        rgb = sampleClamped(coordinate, maxCoord);
    }

    // 2. Kyant0/backdrop vibrancy() (1.5x 鲜艳度) + colorControls 亮度提升
    float luma = dot(rgb, float3(0.213, 0.715, 0.072));
    rgb = mix(float3(luma), rgb, saturation) + float3(brightnessLift);
    rgb = clamp(rgb, 0.0, 1.0);

    // 3. 通透液态表面着色 + 上沿柔和玻璃天光漫反射
    rgb = mix(rgb, tintColor.rgb, tintColor.a);
    float sheen = smoothstep(size.y * 0.42, 0.0, p.y) * topSheen;
    rgb = mix(rgb, float3(1.0), sheen);

    // 4. InnerShadow：玻璃内壁纵深柔和阴影（赋予厚实水滴体积感）
    if (innerShadowStrength > 0.001) {
        float innerDepth = smoothstep(-max(refractionHeight * 0.55, 6.0), -0.5, sd);
        float bottomSide = clamp(dot(baseGrad, float2(0.45, 0.89)), 0.0, 1.0);
        float innerShade = innerDepth * (0.28 + 0.72 * bottomSide) * innerShadowStrength;
        rgb = mix(rgb, isDark > 0.5 ? float3(0.0) : float3(0.10, 0.14, 0.24), innerShade);
    }

    // 5. Kyant0/backdrop DefaultHighlightShaderString：45° 对角双轴镜面折射高光（BlendMode.Plus 风格）
    float2 lightNormal = float2(0.70710678, 0.70710678);
    float dDot = dot(baseGrad, lightNormal);
    float specAlign = pow(abs(dDot), highlightFalloff);
    float rimBand = smoothstep(-max(rimWidth * 2.1, 1.8), -0.15, sd);
    float rimGlow = (0.14 + 0.86 * specAlign) * rimBand * rimStrength;
    rgb += float3(1.0) * rimGlow;

    // 6. 浅色模式下超细冷灰外廓保形
    if (darkOutline > 0.001) {
        float outerLine = smoothstep(-1.1, -0.05, sd) * (1.0 - 0.55 * specAlign);
        rgb = mix(rgb, float3(0.08, 0.12, 0.20), outerLine * darkOutline);
    }

    // 7. Kyant0/backdrop InteractiveHighlight：按压/拖曳时指尖径向玻璃高光（BlendMode.Plus 风格）
    if (pressProgress > 0.001) {
        float minDim = min(size.x, size.y);
        float glowRadius = max(minDim * 1.45, 48.0);
        float dist = distance(p, touchPos);
        float radial = smoothstep(glowRadius, glowRadius * 0.35, dist);
        rgb += float3(1.0) * ((0.06 + 0.18 * radial) * pressProgress);
    }

    rgb = clamp(rgb, 0.0, 1.0);
    return half4(rgb * cov, cov);
}
"""

  /**
   * Android 13+ (API 33+) Telegram Android 官方风格液态玻璃着色器：
   * 直接参考 `Telegram-Android-master/TMessagesProj/src/main/res/raw/liquid_glass_shader.agsl`
   * 与 `GlassRim.java`（斯涅尔定律 `refract` 边缘厚壁光学折射 + 双月牙上下极细镜面光边 + 预乘 srcOver 融合）。
   */
  const val TELEGRAM_LIQUID_GLASS_AGSL: String = """
uniform shader content;
uniform float2 size;
uniform float4 cornerRadii;
uniform float capturePadding;
uniform float thickness;
uniform float refractIndex;
uniform float refractIntensity;
uniform float saturation;
uniform float4 tintColor;
uniform float rimStrength;
uniform float rimWidth;
uniform float topSheen;
uniform float darkOutline;
uniform float isDark;
uniform float2 touchPos;
uniform float pressProgress;

float radiusAt(float2 p, float4 r) {
    if (p.x >= 0.0) {
        return p.y <= 0.0 ? r.y : r.z;
    } else {
        return p.y <= 0.0 ? r.x : r.w;
    }
}

float sdfRect(float2 p, float2 halfSize, float4 r) {
    float rad = radiusAt(p, r);
    float2 q = abs(p) - halfSize + rad;
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - rad;
}

float3 sampleClamped(float2 coord, float2 maxCoord) {
    float2 clamped = clamp(coord, float2(1.0), maxCoord);
    half4 c = content.eval(clamped);
    return float3(c.rgb) / max(float(c.a), 0.001);
}

half4 main(float2 coordinate) {
    float2 local = coordinate - capturePadding;
    float2 halfSize = max(size * 0.5, float2(1.0));
    float2 p = local - halfSize;

    float sdRaw = sdfRect(p, halfSize, cornerRadii);
    if (sdRaw > 1.25) {
        return half4(0.0);
    }
    float cov = clamp(0.5 - sdRaw, 0.0, 1.0);
    float2 maxCoord = size + capturePadding * 2.0 - 1.0;

    // 忠实移植 Telegram `liquid_glass_shader.agsl` 斯涅尔光学折射核心公式
    float sd = min(sdRaw, 0.0);
    float sdX = sdfRect(p + float2(1.0, 0.0), halfSize, cornerRadii);
    float sdY = sdfRect(p + float2(0.0, 1.0), halfSize, cornerRadii);
    float safeThick = max(thickness, 1.0);
    float nCos = max(safeThick + sd, 0.0) / safeThick;
    float nSin = sqrt(max(1.0 - nCos * nCos, 0.0001));
    float2 grad2 = float2(sdX - sdRaw, sdY - sdRaw);
    float3 normal = normalize(float3(grad2 * nCos, nSin));

    float3 refractVec = refract(float3(0.0, 0.0, -1.0), normal, 1.0 / max(refractIndex, 1.05));
    float h = sd < -safeThick ? safeThick : sqrt(max(sd * (-2.0 * safeThick - sd), 0.0));
    float refractLen = (h + 6.0 * safeThick) / max(-refractVec.z, 0.08);
    float2 uv = coordinate + refractVec.xy * refractLen * refractIntensity;
    uv = clamp(uv, float2(capturePadding + 0.5), float2(capturePadding) + size - 0.5);

    float3 rgb = sampleClamped(uv, maxCoord);
    float luma = dot(rgb, float3(0.213, 0.715, 0.072));
    rgb = mix(float3(luma), rgb, saturation);

    // Telegram `BlurredBackgroundProviderImpl` 清爽微透着色叠加
    rgb = mix(rgb, tintColor.rgb, tintColor.a);
    float sheen = smoothstep(size.y * 0.34, 0.0, local.y) * topSheen;
    rgb = mix(rgb, float3(1.0), sheen);

    // Telegram `GlassRim` 上下极细双月牙高光（顶部强、底部柔，自带蓝调清爽感）
    float2 n2 = grad2 / max(length(grad2), 0.0001);
    float rimStrip = smoothstep(-max(rimWidth * 1.8, 1.2), -0.1, sdRaw);
    float topCrescent = pow(clamp(dot(n2, normalize(float2(-0.32, -0.95))), 0.0, 1.0), 1.45);
    float botCrescent = pow(clamp(dot(n2, normalize(float2(0.32, 0.95))), 0.0, 1.0), 1.75) * 0.45;
    float3 rimTint = isDark > 0.5 ? float3(0.68, 0.85, 1.0) : float3(1.0, 1.0, 1.0);
    rgb += rimTint * ((0.08 + 0.92 * topCrescent + botCrescent) * rimStrip * rimStrength);

    if (darkOutline > 0.001) {
        float outerLine = smoothstep(-1.0, -0.05, sdRaw) * (1.0 - 0.55 * topCrescent);
        rgb = mix(rgb, float3(0.16, 0.45, 0.72), outerLine * darkOutline);
    }

    if (pressProgress > 0.001) {
        float glowRadius = max(min(size.x, size.y) * 1.35, 44.0);
        float radial = smoothstep(glowRadius, glowRadius * 0.30, distance(local, touchPos));
        float3 pressTint = isDark > 0.5 ? float3(0.45, 0.75, 1.0) : float3(1.0, 1.0, 1.0);
        rgb += pressTint * ((0.05 + 0.14 * radial) * pressProgress);
    }

    rgb = clamp(rgb, 0.0, 1.0);
    return half4(rgb * cov, cov);
}
"""
}
