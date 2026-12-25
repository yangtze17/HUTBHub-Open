package com.meoo.hutbhub.open.glass

import android.graphics.Color

/**
 * 对齐 Glasmio-0.1.7 (`GlassTokens.kt` / `NativeGlassEdges.kt`) 的克制级液态玻璃光学配方：
 *  - 边缘高光严格对齐苹果 AIR 实测厚度（~0.75dp 超细方向高光），彻底消除廉价的粗亮白框/霓虹发光；
 *  - 仅在左上主光与右下反光对角弧面出现细腻玻璃反光，平直边自然隐去；
 *  - 深色底材采用中性石墨灰 `#1C1C1E`，浅色底材采用纯净云雾白 `#F8F8FA`，与纯黑/纯浅灰画布浑然一体。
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
   * Android 13+ (API 33+) AGSL 液态玻璃着色器：
   * 采用 Glasmio `NativeGlassEdges` 风格超细方向高光（无环绕霓虹亮边）。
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

    // 1. 球面内折射 + 克制边缘色散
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

    // 2. 最大亮度保色 + 柔和鲜艳度
    float Y = dot(rgb, float3(0.2126, 0.7152, 0.0722));
    float gain = clamp(1.0 - Y * (1.0 - maxLuma), 0.0, 1.0);
    rgb = mix(float3(gain * Y), gain * rgb, 1.0 + 0.25 * (1.0 - gain));
    float Y2 = dot(rgb, float3(0.2126, 0.7152, 0.0722));
    rgb = mix(float3(Y2), rgb, saturation);

    // 3. 中性液态底色融合 + 极柔和上部漫反射
    rgb = mix(rgb, tintColor.rgb, tintColor.a);
    float sheen = smoothstep(size.y * 0.36, 0.0, p.y) * topSheen;
    rgb = mix(rgb, float3(1.0), sheen);

    // 4. Glasmio NativeGlassEdges 风格：0.75dp 超细方向高光（角部微亮、平边克制不刺眼）
    float2 lightDir = normalize(float2(-0.62, -0.78));
    float strip = smoothstep(-max(rimWidth * 1.35, 1.0), -0.15, sd);
    float alignTop = clamp((dot(n, lightDir) - 0.24) / 0.76, 0.0, 1.0);
    float alignBot = clamp((dot(-n, lightDir) - 0.28) / 0.72, 0.0, 1.0);
    float keyGlint = pow(alignTop, 1.55);
    float fillGlint = pow(alignBot, 1.95) * 0.45;
    float hairline = (0.04 + 0.96 * keyGlint + fillGlint) * strip * rimStrength;
    rgb += float3(1.0) * hairline;

    // 5. 浅色模式下极细外廓保形
    if (darkOutline > 0.001) {
        float outerLine = smoothstep(-1.0, -0.05, sd) * (1.0 - 0.65 * keyGlint);
        rgb = mix(rgb, float3(0.08, 0.10, 0.14), outerLine * darkOutline);
    }

    rgb = clamp(rgb, 0.0, 1.0);
    return half4(rgb * cov, cov);
}
"""
}
