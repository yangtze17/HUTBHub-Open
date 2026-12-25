package com.meoo.hutbhub.open.glass

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.RenderEffect
import android.graphics.RenderNode
import android.graphics.RuntimeShader
import android.graphics.Shader
import android.os.Build
import android.util.Log
import android.view.ViewTreeObserver
import androidx.annotation.RequiresApi
import com.facebook.react.views.view.ReactViewGroup
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min

/**
 * 原生同级分离式液态玻璃容器（继承 ReactViewGroup，严格无环 DAG）：
 *  - 只从 `BackdropRegistry` 采样**同窗口、非祖先、非后代**的 `HutbBackdropSourceView.captureNode`；
 *  - 绝不调用 `source.draw()`、无 `isCapturing` 标志、无条件执行 `super.dispatchDraw(canvas)`，
 *    从根本上彻底杜绝 `RenderNode` 环路崩溃（libhwui SIGSEGV）与子图标/文字消失；
 *  - API 33+：实时 GPU 模糊 + AGSL 超椭圆折射/色散/双角度高光描边；
 *  - API 31–32：实时 GPU 模糊 + 高光描边；
 *  - API 24–30 / 跨窗口 Modal / 关闭开关时：多层丝滑磨砂玻璃回退。
 */
class HutbLiquidGlassView(context: Context) : ReactViewGroup(context) {

  private var variant: String = "card"
  private var backdropId: String = "ambient"
  private var isDark: Boolean = false
  private var glassEnabled: Boolean = true

  private var cornerRadiusDp: Float = -1f
  private var topLeftDp: Float = -1f
  private var topRightDp: Float = -1f
  private var bottomRightDp: Float = -1f
  private var bottomLeftDp: Float = -1f

  private var blurOverrideDp: Float = -1f
  private var refractionHeightOverrideDp: Float = -1f
  private var refractionAmountOverrideDp: Float = -1f
  private var chromaticOverride: Float = -1f
  private var tintColorOverride: Int? = null
  private var tintOpacityOverride: Float = -1f
  private var fallbackCanvasBg: Int? = null

  private var currentPadPx: Int = 0
  private var effectDirty: Boolean = true
  private var shaderFailed: Boolean = false
  private var preDrawAttached: Boolean = false

  // 上一帧缓存状态（避免静止帧重复录制 RenderNode）
  private var lastSourceRef: HutbBackdropSourceView? = null
  private var lastSourceGen: Long = -1L
  private var lastOffsetX: Float = Float.NaN
  private var lastOffsetY: Float = Float.NaN
  private var lastScaleX: Float = Float.NaN
  private var lastScaleY: Float = Float.NaN
  private var lastW: Int = -1
  private var lastH: Int = -1

  private val glassLoc = IntArray(2)
  private val srcLoc = IntArray(2)
  private val tmpMatrix = Matrix()
  private val matrixVals = FloatArray(9)

  // API 31+ GPU 节点与 API 33+ AGSL 着色器
  private var glassNode: RenderNode? = null
  private var agslShader: RuntimeShader? = null

  // 降级与 API 31-32 轮廓绘制工具
  private val clipPath = Path()
  private val boundsRect = RectF()
  private val strokeRect = RectF()
  private val radii8 = FloatArray(8)
  private val fillPaint = Paint(Paint.ANTI_ALIAS_FLAG)
  private val sheenPaint = Paint(Paint.ANTI_ALIAS_FLAG)
  private val borderPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    style = Paint.Style.STROKE
  }

  private val preDrawListener = ViewTreeObserver.OnPreDrawListener {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && glassEnabled && isShown && width > 0 && height > 0) {
      syncGlassNodeIfNeeded(width, height, fromPreDraw = true)
    }
    true
  }

  init {
    setWillNotDraw(false)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      glassNode = RenderNode("HutbGlassSurface")
    }
  }

  internal fun requestedBackdropId(): String = backdropId

  internal fun onBackdropSourceAvailable() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && glassEnabled && isAttachedToWindow) {
      lastSourceGen = -1L
      invalidate()
    }
  }

  /* ── React Props Setters ── */

  fun setVariant(v: String?) {
    val next = v?.trim()?.lowercase()?.ifEmpty { "card" } ?: "card"
    if (variant != next) {
      variant = next
      markGlassDirty()
    }
  }

  fun setBackdropId(id: String?) {
    val next = id?.trim()?.ifEmpty { "ambient" } ?: "ambient"
    if (backdropId != next) {
      backdropId = next
      lastSourceRef = null
      lastSourceGen = -1L
      markGlassDirty()
    }
  }

  fun setDarkMode(dark: Boolean) {
    if (isDark != dark) {
      isDark = dark
      markGlassDirty()
    }
  }

  fun setGlassEnabled(enabled: Boolean) {
    if (glassEnabled != enabled) {
      glassEnabled = enabled
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        if (enabled && isAttachedToWindow) {
          attachPreDrawIfNeeded()
        } else if (!enabled) {
          detachPreDraw()
          glassNode?.discardDisplayList()
          lastSourceRef = null
          lastSourceGen = -1L
        }
      }
      markGlassDirty()
    }
  }

  fun setCornerRadiusDp(dp: Float) {
    if (cornerRadiusDp != dp) {
      cornerRadiusDp = dp
      markGlassDirty()
    }
  }

  fun setTopLeftRadiusDp(dp: Float) {
    if (topLeftDp != dp) {
      topLeftDp = dp
      markGlassDirty()
    }
  }

  fun setTopRightRadiusDp(dp: Float) {
    if (topRightDp != dp) {
      topRightDp = dp
      markGlassDirty()
    }
  }

  fun setBottomRightRadiusDp(dp: Float) {
    if (bottomRightDp != dp) {
      bottomRightDp = dp
      markGlassDirty()
    }
  }

  fun setBottomLeftRadiusDp(dp: Float) {
    if (bottomLeftDp != dp) {
      bottomLeftDp = dp
      markGlassDirty()
    }
  }

  fun setBlurRadiusDp(dp: Float) {
    if (blurOverrideDp != dp) {
      blurOverrideDp = dp
      markGlassDirty()
    }
  }

  fun setRefractionHeightDp(dp: Float) {
    if (refractionHeightOverrideDp != dp) {
      refractionHeightOverrideDp = dp
      markGlassDirty()
    }
  }

  fun setRefractionAmountDp(dp: Float) {
    if (refractionAmountOverrideDp != dp) {
      refractionAmountOverrideDp = dp
      markGlassDirty()
    }
  }

  fun setChromaticStrength(value: Float) {
    if (chromaticOverride != value) {
      chromaticOverride = value
      markGlassDirty()
    }
  }

  fun setTintHex(hex: String?) {
    val parsed = parseColorOrNull(hex)
    if (tintColorOverride != parsed) {
      tintColorOverride = parsed
      markGlassDirty()
    }
  }

  fun setTintOpacity(value: Float) {
    if (tintOpacityOverride != value) {
      tintOpacityOverride = value
      markGlassDirty()
    }
  }

  fun setFallbackCanvasBgHex(hex: String?) {
    val parsed = parseColorOrNull(hex)
    if (fallbackCanvasBg != parsed) {
      fallbackCanvasBg = parsed
      markGlassDirty()
    }
  }

  private fun parseColorOrNull(hex: String?): Int? {
    val s = hex?.trim() ?: return null
    if (s.isEmpty()) return null
    return runCatching { Color.parseColor(s) }.getOrNull()
  }

  private fun markGlassDirty() {
    effectDirty = true
    lastSourceGen = -1L
    invalidate()
  }

  /* ── 生命周期 ── */

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    BackdropRegistry.registerConsumer(this)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && glassEnabled) {
      attachPreDrawIfNeeded()
      post { invalidate() }
    }
  }

  override fun onDetachedFromWindow() {
    detachPreDraw()
    BackdropRegistry.unregisterConsumer(this)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      glassNode?.discardDisplayList()
    }
    lastSourceRef = null
    lastSourceGen = -1L
    super.onDetachedFromWindow()
  }

  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
    super.onSizeChanged(w, h, oldw, oldh)
    effectDirty = true
    lastSourceGen = -1L
  }

  private fun attachPreDrawIfNeeded() {
    if (preDrawAttached) return
    val vto = viewTreeObserver
    if (vto.isAlive) {
      vto.addOnPreDrawListener(preDrawListener)
      preDrawAttached = true
    }
  }

  private fun detachPreDraw() {
    if (!preDrawAttached) return
    val vto = viewTreeObserver
    if (vto.isAlive) {
      vto.removeOnPreDrawListener(preDrawListener)
    }
    preDrawAttached = false
  }

  /* ── 同级 RenderNode 安全同步（绝不触发 source.draw，绝不跨窗口） ── */

  @RequiresApi(Build.VERSION_CODES.S)
  private fun syncGlassNodeIfNeeded(w: Int, h: Int, fromPreDraw: Boolean): Boolean {
    val node = glassNode ?: return false
    if (!isAttachedToWindow || !isShown || alpha <= 0.01f || w <= 0 || h <= 0) return false

    // 跳过屏幕外已完全滑出可视区域的抽屉/离屏卡片（零 GPU 空转）
    getLocationOnScreen(glassLoc)
    val dm = resources.displayMetrics
    val gx = glassLoc[0]
    val gy = glassLoc[1]
    if (gx + w <= 0 || gx >= dm.widthPixels || gy + h <= 0 || gy >= dm.heightPixels) {
      return false
    }

    val src = BackdropRegistry.resolveSafeSource(this, backdropId) ?: return false
    // 严格限制同一 Window，绝不跨 ViewRootImpl / HardwareRenderer 共享 RenderNode
    val myToken = windowToken
    val srcToken = src.windowToken
    if (myToken == null || srcToken == null || myToken !== srcToken) {
      return false
    }
    val srcNode = src.getCaptureNode() ?: return false

    src.getLocationOnScreen(srcLoc)
    val offsetX = (gx - srcLoc[0]).toFloat()
    val offsetY = (gy - srcLoc[1]).toFloat()

    var scaleX = 1f
    var scaleY = 1f
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      tmpMatrix.reset()
      transformMatrixToGlobal(tmpMatrix)
      tmpMatrix.getValues(matrixVals)
      val sx = hypot(matrixVals[Matrix.MSCALE_X].toDouble(), matrixVals[Matrix.MSKEW_Y].toDouble()).toFloat()
      val sy = hypot(matrixVals[Matrix.MSKEW_X].toDouble(), matrixVals[Matrix.MSCALE_Y].toDouble()).toFloat()
      if (sx in 0.25f..4f) scaleX = sx
      if (sy in 0.25f..4f) scaleY = sy
    }

    val srcGen = src.captureGeneration
    val unchanged = node.hasDisplayList() &&
      !effectDirty &&
      lastSourceRef === src &&
      lastSourceGen == srcGen &&
      lastW == w &&
      lastH == h &&
      abs(offsetX - lastOffsetX) < 0.25f &&
      abs(offsetY - lastOffsetY) < 0.25f &&
      abs(scaleX - lastScaleX) < 0.005f &&
      abs(scaleY - lastScaleY) < 0.005f

    if (unchanged) return true

    val density = dm.density
    val recipe = LiquidGlassShaders.recipeFor(variant, isDark)
    val blurPx = ((if (blurOverrideDp >= 0f) blurOverrideDp else recipe.blurDp) * density).coerceIn(0f, 80f)
    val refrHeightPx = ((if (refractionHeightOverrideDp >= 0f) refractionHeightOverrideDp else recipe.refractionHeightDp) * density)
      .coerceIn(0f, min(w, h) * 0.5f)
    val padPx = ceil(max(blurPx, refrHeightPx) + 6f * density).toInt().coerceIn(8, 88)
    val padChanged = padPx != currentPadPx
    val wasEmpty = !node.hasDisplayList()
    currentPadPx = padPx

    val capW = w + padPx * 2
    val capH = h + padPx * 2
    val canvasBg = fallbackCanvasBg ?: if (isDark) Color.rgb(9, 12, 20) else Color.rgb(242, 244, 248)

    val ok = runCatching {
      node.setPosition(0, 0, capW, capH)
      val rc = node.beginRecording(capW, capH)
      try {
        rc.drawColor(canvasBg)
        rc.translate(padPx.toFloat(), padPx.toFloat())
        if (scaleX != 1f || scaleY != 1f) {
          rc.scale(1f / scaleX, 1f / scaleY)
        }
        rc.translate(-offsetX, -offsetY)
        rc.drawRenderNode(srcNode)
      } finally {
        node.endRecording()
      }
      if (effectDirty || wasEmpty || padChanged || lastW != w || lastH != h) {
        applyRenderEffect(node, w, h, padPx, blurPx, refrHeightPx, density, recipe)
        effectDirty = false
      }
      true
    }.getOrElse { t ->
      Log.w("HutbLiquidGlass", "Glass node update failed, degrading cleanly", t)
      false
    }

    if (!ok) return false

    lastSourceRef = src
    lastSourceGen = srcGen
    lastOffsetX = offsetX
    lastOffsetY = offsetY
    lastScaleX = scaleX
    lastScaleY = scaleY
    lastW = w
    lastH = h

    if (fromPreDraw && (wasEmpty || padChanged)) {
      invalidate()
    }
    return true
  }

  @RequiresApi(Build.VERSION_CODES.S)
  private fun applyRenderEffect(
    node: RenderNode,
    w: Int,
    h: Int,
    padPx: Int,
    blurPx: Float,
    refrHeightPx: Float,
    density: Float,
    recipe: GlassRecipe,
  ) {
    val blurEffect = if (blurPx >= 1f) {
      RenderEffect.createBlurEffect(blurPx, blurPx, Shader.TileMode.CLAMP)
    } else {
      null
    }

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && !shaderFailed) {
      val shader = obtainOrCreateShader()
      if (shader != null) {
        val radii = resolveCornerRadiiPx(w, h, density)
        val refrAmountPx = (if (refractionAmountOverrideDp >= 0f) refractionAmountOverrideDp else recipe.refractionAmountDp) * density
        val outerAmountPx = recipe.outerAmountDp * density
        val chromatic = if (chromaticOverride >= 0f) chromaticOverride.coerceIn(0f, 1f) else recipe.chromatic
        val tintRgb = tintColorOverride ?: recipe.tintRgb
        val tintOpacity = if (tintOpacityOverride >= 0f) tintOpacityOverride.coerceIn(0f, 1f) else recipe.tintOpacity
        val rimWidthPx = recipe.rimWidthDp * density

        shader.setFloatUniform("size", w.toFloat(), h.toFloat())
        shader.setFloatUniform("cornerRadii", radii[0], radii[1], radii[2], radii[3])
        shader.setFloatUniform("capturePadding", padPx.toFloat())
        shader.setFloatUniform("refractionHeight", refrHeightPx)
        shader.setFloatUniform("refractionAmount", refrAmountPx)
        shader.setFloatUniform("outerAmount", outerAmountPx)
        shader.setFloatUniform("chromatic", chromatic)
        shader.setFloatUniform("maxLuma", recipe.maxLuma)
        shader.setFloatUniform("saturation", recipe.saturation)
        shader.setFloatUniform(
          "tintColor",
          Color.red(tintRgb) / 255f,
          Color.green(tintRgb) / 255f,
          Color.blue(tintRgb) / 255f,
          tintOpacity,
        )
        shader.setFloatUniform("rimStrength", recipe.rimStrength)
        shader.setFloatUniform("rimWidth", rimWidthPx)
        shader.setFloatUniform("topSheen", recipe.topSheen)
        shader.setFloatUniform("darkOutline", recipe.darkOutline)
        shader.setFloatUniform("isDark", if (isDark) 1f else 0f)

        val shaderEffect = RenderEffect.createRuntimeShaderEffect(shader, "content")
        val finalEffect = if (blurEffect != null) {
          RenderEffect.createChainEffect(shaderEffect, blurEffect)
        } else {
          shaderEffect
        }
        node.setRenderEffect(finalEffect)
        return
      }
    }

    node.setRenderEffect(blurEffect)
  }

  @RequiresApi(Build.VERSION_CODES.TIRAMISU)
  private fun obtainOrCreateShader(): RuntimeShader? {
    agslShader?.let { return it }
    return try {
      RuntimeShader(LiquidGlassShaders.LIQUID_GLASS_AGSL).also { agslShader = it }
    } catch (t: Throwable) {
      shaderFailed = true
      Log.w("HutbLiquidGlass", "AGSL shader compilation failed, degrading to frosted glass", t)
      null
    }
  }

  /* ── 绘制管线：先画液态玻璃表面，再无条件绘制全部子视图 ── */

  override fun dispatchDraw(canvas: Canvas) {
    val w = width
    val h = height
    if (w > 0 && h > 0) {
      val drewHardware = drawHardwareGlassIfReady(canvas, w, h)
      if (!drewHardware) {
        drawFallbackFrostedGlass(canvas, w, h)
      }
    }
    super.dispatchDraw(canvas)
  }

  private fun drawHardwareGlassIfReady(canvas: Canvas, w: Int, h: Int): Boolean {
    if (!glassEnabled || Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return false
    if (!canvas.isHardwareAccelerated) return false
    val node = glassNode ?: return false

    if (!syncGlassNodeIfNeeded(w, h, fromPreDraw = false)) return false
    if (!node.hasDisplayList()) return false

    val density = resources.displayMetrics.density
    val useFullAgsl = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && !shaderFailed

    return runCatching {
      if (useFullAgsl) {
        val save = canvas.save()
        canvas.translate(-currentPadPx.toFloat(), -currentPadPx.toFloat())
        canvas.drawRenderNode(node)
        canvas.restoreToCount(save)
        return@runCatching true
      }

      // API 31–32：原生 GPU Blur + 圆角裁剪 + 半透明色调 + 高光描边
      val recipe = LiquidGlassShaders.recipeFor(variant, isDark)
      updateClipPath(w, h, density)
      val save = canvas.save()
      canvas.clipPath(clipPath)
      canvas.translate(-currentPadPx.toFloat(), -currentPadPx.toFloat())
      canvas.drawRenderNode(node)
      canvas.restoreToCount(save)

      val tintRgb = tintColorOverride ?: recipe.tintRgb
      val tintAlpha = ((if (tintOpacityOverride >= 0f) tintOpacityOverride else recipe.tintOpacity) * 255f)
        .toInt().coerceIn(0, 255)
      fillPaint.color = Color.argb(tintAlpha, Color.red(tintRgb), Color.green(tintRgb), Color.blue(tintRgb))
      canvas.drawPath(clipPath, fillPaint)
      drawSpecularBorder(canvas, w, h, density, recipe)
      true
    }.getOrDefault(false)
  }

  private fun drawFallbackFrostedGlass(canvas: Canvas, w: Int, h: Int) {
    val density = resources.displayMetrics.density
    val recipe = LiquidGlassShaders.recipeFor(variant, isDark)
    updateClipPath(w, h, density)

    fillPaint.color = if (tintColorOverride != null) {
      val a = ((if (tintOpacityOverride >= 0f) tintOpacityOverride else 0.86f) * 255f).toInt().coerceIn(0, 255)
      Color.argb(a, Color.red(tintColorOverride!!), Color.green(tintColorOverride!!), Color.blue(tintColorOverride!!))
    } else {
      recipe.fallbackFillArgb
    }
    canvas.drawPath(clipPath, fillPaint)

    sheenPaint.shader = LinearGradient(
      0f, 0f, 0f, h * 0.45f,
      Color.argb(if (isDark) 24 else 82, 255, 255, 255),
      Color.TRANSPARENT,
      Shader.TileMode.CLAMP,
    )
    canvas.drawPath(clipPath, sheenPaint)
    drawSpecularBorder(canvas, w, h, density, recipe)
  }

  private fun drawSpecularBorder(canvas: Canvas, w: Int, h: Int, density: Float, recipe: GlassRecipe) {
    val strokeW = max(1f, 1.0f * density)
    val half = strokeW * 0.5f
    strokeRect.set(half, half, w - half, h - half)
    val radii = resolveCornerRadiiPx(w, h, density)
    radii8[0] = max(0f, radii[0] - half); radii8[1] = radii8[0]
    radii8[2] = max(0f, radii[1] - half); radii8[3] = radii8[2]
    radii8[4] = max(0f, radii[2] - half); radii8[5] = radii8[4]
    radii8[6] = max(0f, radii[3] - half); radii8[7] = radii8[6]
    clipPath.reset()
    clipPath.addRoundRect(strokeRect, radii8, Path.Direction.CW)

    borderPaint.strokeWidth = strokeW
    borderPaint.shader = LinearGradient(
      0f, 0f, w * 0.65f, h.toFloat(),
      recipe.fallbackBorderTopArgb,
      recipe.fallbackBorderBotArgb,
      Shader.TileMode.CLAMP,
    )
    canvas.drawPath(clipPath, borderPaint)
  }

  private fun updateClipPath(w: Int, h: Int, density: Float) {
    boundsRect.set(0f, 0f, w.toFloat(), h.toFloat())
    val radii = resolveCornerRadiiPx(w, h, density)
    radii8[0] = radii[0]; radii8[1] = radii[0]
    radii8[2] = radii[1]; radii8[3] = radii[1]
    radii8[4] = radii[2]; radii8[5] = radii[2]
    radii8[6] = radii[3]; radii8[7] = radii[3]
    clipPath.reset()
    clipPath.addRoundRect(boundsRect, radii8, Path.Direction.CW)
  }

  private fun resolveCornerRadiiPx(w: Int, h: Int, density: Float): FloatArray {
    val limit = min(w, h) * 0.5f
    val base = if (cornerRadiusDp < 0f) limit else (cornerRadiusDp * density).coerceIn(0f, limit)
    fun pick(overrideDp: Float): Float =
      if (overrideDp < 0f) base else (overrideDp * density).coerceIn(0f, limit)
    return floatArrayOf(
      pick(topLeftDp),
      pick(topRightDp),
      pick(bottomRightDp),
      pick(bottomLeftDp),
    )
  }
}
