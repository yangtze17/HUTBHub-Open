package com.meoo.hutbhub.open.glass

import android.animation.Animator
import android.animation.AnimatorListenerAdapter
import android.animation.AnimatorSet
import android.animation.ObjectAnimator
import android.app.Activity
import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Outline
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.LayerDrawable
import android.os.Build
import android.text.TextUtils
import android.util.TypedValue
import android.view.Gravity
import android.view.HapticFeedbackConstants
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.VelocityTracker
import android.view.View
import android.view.ViewConfiguration
import android.view.ViewGroup
import android.view.ViewOutlineProvider
import android.view.ViewTreeObserver
import android.view.animation.Interpolator
import android.view.animation.PathInterpolator
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.math.sqrt

/**
 * 100% 原生 Android 120fps 立体弹簧质感课程详情弹层：
 *  - **零 React / Fabric / SVG 冷挂载卡顿**：直接挂载于主 Activity `DecorView` 顶层，
 *    点击课程块免 React `setState`、免 Fabric ShadowTree 提交、免 `react-native-svg` 充气；
 *  - **立体原生应用质感（告别薄纸片 / 轻网页感）**：
 *    1. 真实欠阻尼简谐弹簧曲线 `SpringCurveInterpolator`（位移 + 0.915→1.0 微绽放缩放 + ~2.4% 柔弹落位）；
 *    2. 原生 3D `elevation` 圆角柔光投影 + 顶部课程主题色淡晕 + 顶沿微高光棱边 + 渐晕聚焦遮罩；
 *    3. 分层微编排（标题/色条/圆角信息盒/底部主按钮错峰 24–64ms 轻量视差落位），
 *       仅在独立子图层开启 `LAYER_TYPE_HARDWARE`（避免父 FBO 逐帧重绘），严格保持 120fps 锁帧；
 *  - **细腻物理跟手交互**：`VelocityTracker` 1:1 下滑伴随柔和缩放收拢 + 过线轻触震动提示 + 向上橡皮筋弹性 + 弹簧回弹；
 *  - **全面屏返回手势适配**：自动向 `ComponentActivity.onBackPressedDispatcher` 注册拦截器，完美兼容 Android 13–16 侧滑返回。
 */
internal object CourseDetailOverlayController {

  /** 归一化解析欠阻尼简谐弹簧曲线：f(0)=0, f(1)=1，带克制有机的微过冲收尾，完全运行于 RenderThread */
  private class SpringCurveInterpolator(
    dampingRatio: Float,
    omega: Float,
  ) : Interpolator {
    private val zeta = dampingRatio.coerceIn(0.45f, 0.98f)
    private val w = omega.coerceAtLeast(4f)
    private val wd = w * sqrt(1f - zeta * zeta)
    private val coeff = zeta / sqrt(1f - zeta * zeta)
    private val endNorm = raw(1f).coerceAtLeast(0.001f)

    private fun raw(t: Float): Float {
      val decay = exp(-zeta * w * t)
      return 1f - decay * (cos(wd * t) + coeff * sin(wd * t))
    }

    override fun getInterpolation(input: Float): Float {
      if (input <= 0f) return 0f
      if (input >= 1f) return 1f
      return raw(input) / endNorm
    }
  }

  private val EASE_OUT_QUINT = PathInterpolator(0.23f, 1.0f, 0.32f, 1.0f)
  private val EASE_OUT_FAST = PathInterpolator(0.2f, 0.0f, 0.0f, 1.0f)
  private val EASE_OUT_DISMISS = PathInterpolator(0.28f, 0.0f, 0.62f, 1.0f)
  private val SPRING_ENTER = SpringCurveInterpolator(dampingRatio = 0.76f, omega = 12.2f)
  private val SPRING_SNAP = SpringCurveInterpolator(dampingRatio = 0.72f, omega = 13.0f)

  private var activeSession: SheetSession? = null

  fun isShowing(): Boolean = activeSession != null

  fun show(activity: Activity, payloadJson: String): Boolean {
    if (activity.isFinishing || activity.isDestroyed) return false
    val decor = activity.window?.decorView as? ViewGroup ?: return false
    val payload = try {
      JSONObject(payloadJson)
    } catch (_: Exception) {
      return false
    }
    val items = payload.optJSONArray("items") ?: return false
    if (items.length() == 0) return false

    // 清理尚未收尾的旧弹层，确保连点零叠层零泄漏
    activeSession?.forceDestroy()
    activeSession = null

    val session = SheetSession(activity, decor, payload, items)
    activeSession = session
    session.present()
    return true
  }

  fun dismiss() {
    activeSession?.dismissAnimated()
  }

  private class SheetSession(
    private val activity: Activity,
    private val decor: ViewGroup,
    private val payload: JSONObject,
    private val items: JSONArray,
  ) {
    private val density = activity.resources.displayMetrics.density
    private val touchSlop = ViewConfiguration.get(activity).scaledTouchSlop
    private var rootView: FrameLayout? = null
    private var backdropView: View? = null
    private var cardView: NonOverlappingCardLayout? = null
    private var handleView: View? = null
    private var scrollView: MaxHeightScrollView? = null
    private val hardwareLayerViews = ArrayList<View>(8)
    private var currentAnimator: AnimatorSet? = null
    private var backCallback: OnBackPressedCallback? = null
    private var dismissing = false
    private var destroyed = false

    private fun dp(v: Float): Int = (v * density).roundToInt()
    private fun dpf(v: Float): Float = v * density

    fun present() {
      val colors = payload.optJSONObject("colors") ?: JSONObject()
      val cornerRadiusDp = payload.optDouble("cornerRadius", 28.0).toFloat()
      val headerTitle = payload.optString("headerTitle", "课程详情")
      val footerHint = payload.optString("footerHint", "长按课程或点课表页右上角「管理」可编辑、调课与停课")
      val doneLabel = payload.optString("doneLabel", "知道了")

      val colCardBg = parseCssColor(colors.optString("cardBg"), Color.WHITE)
      val colCardBorder = parseCssColor(colors.optString("cardBorder"), Color.argb(20, 15, 23, 42))
      val colBackdrop = parseCssColor(colors.optString("backdrop"), Color.argb(97, 15, 23, 42))
      val colHandle = parseCssColor(colors.optString("handle"), Color.argb(36, 0, 0, 0))
      val colSurfaceAlt = parseCssColor(colors.optString("surfaceAlt"), Color.rgb(241, 245, 249))
      val colLine = parseCssColor(colors.optString("line"), Color.argb(28, 15, 23, 42))
      val colInk = parseCssColor(colors.optString("ink"), Color.rgb(15, 23, 42))
      val colMuted = parseCssColor(colors.optString("muted"), Color.rgb(100, 116, 139))
      val colFaint = parseCssColor(colors.optString("faint"), Color.rgb(148, 163, 184))
      val colPrimary = parseCssColor(colors.optString("primary"), Color.rgb(41, 138, 207))
      val colPrimarySoft = parseCssColor(colors.optString("primarySoft"), Color.argb(32, 41, 138, 207))
      val colOnPrimary = parseCssColor(colors.optString("onPrimary"), Color.WHITE)
      val colTeal = parseCssColor(colors.optString("teal"), Color.rgb(13, 148, 136))
      val colTealSoft = parseCssColor(colors.optString("tealSoft"), Color.argb(32, 13, 148, 136))

      val isDarkCard = isDarkColor(colCardBg)
      val leadBarColor = parseCssColor(items.optJSONObject(0)?.optString("barColor"), colPrimary)
      val cornerRadiusPx = dpf(cornerRadiusDp)

      val rootInsets = ViewCompat.getRootWindowInsets(decor)
      val sysBars = rootInsets?.getInsets(WindowInsetsCompat.Type.systemBars())
      val padTop = max(sysBars?.top ?: 0, dp(20f)) + dp(12f)
      val padBottom = max(sysBars?.bottom ?: 0, dp(20f)) + dp(52f)
      val screenH = max(decor.height, activity.resources.displayMetrics.heightPixels)

      val root = object : FrameLayout(activity) {
        override fun dispatchKeyEvent(event: KeyEvent): Boolean {
          if (event.keyCode == KeyEvent.KEYCODE_BACK && event.action == KeyEvent.ACTION_UP) {
            dismissAnimated()
            return true
          }
          return super.dispatchKeyEvent(event)
        }
      }.apply {
        layoutParams = ViewGroup.LayoutParams(
          ViewGroup.LayoutParams.MATCH_PARENT,
          ViewGroup.LayoutParams.MATCH_PARENT,
        )
        clipChildren = false
        clipToPadding = false
        isClickable = true
        isFocusable = true
        isFocusableInTouchMode = true
      }

      // 柔和渐晕遮罩（上下边缘微深、中央略透，形成自然景深聚焦感）
      val scrimEdge = scaleColorAlpha(colBackdrop, 1.18f)
      val scrimMid = scaleColorAlpha(colBackdrop, 0.88f)
      val scrim = View(activity).apply {
        layoutParams = FrameLayout.LayoutParams(
          FrameLayout.LayoutParams.MATCH_PARENT,
          FrameLayout.LayoutParams.MATCH_PARENT,
        )
        background = GradientDrawable(
          GradientDrawable.Orientation.TOP_BOTTOM,
          intArrayOf(scrimEdge, scrimMid, scrimEdge),
        )
        alpha = 0f
        setOnClickListener { dismissAnimated() }
      }
      root.addView(scrim)

      val ergonomicSlot = FrameLayout(activity).apply {
        layoutParams = FrameLayout.LayoutParams(
          FrameLayout.LayoutParams.MATCH_PARENT,
          FrameLayout.LayoutParams.MATCH_PARENT,
        )
        clipChildren = false
        clipToPadding = false
        setPadding(dp(18f), padTop, dp(18f), padBottom)
      }

      val card = NonOverlappingCardLayout(activity).apply {
        orientation = LinearLayout.VERTICAL
        layoutParams = FrameLayout.LayoutParams(
          FrameLayout.LayoutParams.MATCH_PARENT,
          FrameLayout.LayoutParams.WRAP_CONTENT,
          Gravity.CENTER,
        )
        background = buildDimensionalCardBackground(
          cardBg = colCardBg,
          cardBorder = colCardBorder,
          accentColor = leadBarColor,
          isDark = isDarkCard,
          cornerRadiusPx = cornerRadiusPx,
        )
        outlineProvider = object : ViewOutlineProvider() {
          override fun getOutline(view: View, outline: Outline) {
            outline.setRoundRect(0, 0, view.width, view.height, cornerRadiusPx)
          }
        }
        clipToOutline = true
        elevation = dpf(20f)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
          outlineSpotShadowColor = if (isDarkCard) Color.argb(170, 0, 0, 0) else Color.argb(72, 15, 23, 42)
          outlineAmbientShadowColor = if (isDarkCard) Color.argb(110, 0, 0, 0) else Color.argb(38, 15, 23, 42)
        }
        setPadding(dp(20f), dp(10f), dp(20f), dp(18f))
        isClickable = true
        visibility = View.INVISIBLE
      }

      // 顶部手柄 + 标题 + 关闭按钮
      val handle = View(activity).apply {
        layoutParams = LinearLayout.LayoutParams(dp(38f), dp(4f)).apply {
          gravity = Gravity.CENTER_HORIZONTAL
          topMargin = dp(2f)
          bottomMargin = dp(10f)
        }
        background = GradientDrawable().apply {
          shape = GradientDrawable.RECTANGLE
          cornerRadius = dpf(2f)
          setColor(colHandle)
        }
      }
      handleView = handle
      card.addView(handle)

      val headRow = LinearLayout(activity).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        layoutParams = LinearLayout.LayoutParams(
          LinearLayout.LayoutParams.MATCH_PARENT,
          LinearLayout.LayoutParams.WRAP_CONTENT,
        ).apply {
          bottomMargin = dp(14f)
        }
      }

      val tagText = TextView(activity).apply {
        layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
        text = headerTitle
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
        setTextColor(colMuted)
        typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        includeFontPadding = false
      }
      headRow.addView(tagText)

      val closeBtn = FrameLayout(activity).apply {
        layoutParams = LinearLayout.LayoutParams(dp(34f), dp(34f))
        background = GradientDrawable().apply {
          shape = GradientDrawable.OVAL
          setColor(colSurfaceAlt)
        }
        contentDescription = "关闭课程详情"
        setOnClickListener { v ->
          v.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
          dismissAnimated()
        }
        setOnTouchListener { v, ev ->
          when (ev.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
              v.animate().scaleX(0.88f).scaleY(0.88f).alpha(0.72f).setDuration(70L).start()
            }
            MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
              v.animate().scaleX(1f).scaleY(1f).alpha(1f).setDuration(140L).setInterpolator(SPRING_SNAP).start()
            }
          }
          false
        }
      }
      closeBtn.addView(
        VectorGlyphView(activity, VectorGlyphView.Kind.CLOSE, colMuted, dpf(1.9f)).apply {
          layoutParams = FrameLayout.LayoutParams(dp(18f), dp(18f), Gravity.CENTER)
        },
      )
      headRow.addView(closeBtn)
      card.addView(headRow)

      // 课程详情主体（单门课免挂载 ScrollView；同格多门课限制最大高度 50% 屏高平滑滚动）
      val bodyHolder = LinearLayout(activity).apply {
        orientation = LinearLayout.VERTICAL
        layoutParams = LinearLayout.LayoutParams(
          LinearLayout.LayoutParams.MATCH_PARENT,
          LinearLayout.LayoutParams.WRAP_CONTENT,
        )
      }

      val titleRows = ArrayList<View>(items.length())
      val swatchViews = ArrayList<View>(items.length())
      val infoBoxes = ArrayList<View>(items.length())

      for (i in 0 until items.length()) {
        val item = items.optJSONObject(i) ?: continue
        val name = item.optString("name", "")
        val timeText = item.optString("timeText", "")
        val roomText = item.optString("roomText", "未注明地点")
        val teacherText = item.optString("teacherText", "未注明教师")
        val weeksText = item.optString("weeksText", "未注明")
        val isOngoing = item.optBoolean("isOngoing", false)
        val isLab = item.optBoolean("isLab", false)
        val isCustom = item.optBoolean("isCustom", false)
        val barColor = parseCssColor(item.optString("barColor"), colPrimary)
        val tintBgColor = parseCssColor(item.optString("tintBgColor"), colPrimarySoft)

        if (i > 0) {
          bodyHolder.addView(
            View(activity).apply {
              layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                max(1, dp(0.6f)),
              ).apply {
                topMargin = dp(16f)
                bottomMargin = dp(16f)
              }
              setBackgroundColor(colLine)
            },
          )
        }

        // 课程标题行（左色条 + 课名 + 进行中/实验课/自定义徽章）
        val titleRow = LinearLayout(activity).apply {
          orientation = LinearLayout.HORIZONTAL
          gravity = Gravity.CENTER_VERTICAL
          layoutParams = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT,
          ).apply {
            bottomMargin = dp(10f)
          }
        }

        val swatch = View(activity).apply {
          layoutParams = LinearLayout.LayoutParams(dp(5f), dp(22f)).apply {
            rightMargin = dp(9f)
          }
          background = GradientDrawable().apply {
            shape = GradientDrawable.RECTANGLE
            cornerRadius = dpf(2.5f)
            setColor(barColor)
          }
        }
        swatchViews.add(swatch)
        titleRow.addView(swatch)

        val nameTv = TextView(activity).apply {
          layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
          text = name
          setTextSize(TypedValue.COMPLEX_UNIT_SP, 18.5f)
          setTextColor(colInk)
          typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
          setLineSpacing(dpf(3f), 1.0f)
          includeFontPadding = false
        }
        titleRow.addView(nameTv)

        if (isOngoing) {
          titleRow.addView(buildPillBadge("进行中", barColor, Color.WHITE))
        }
        if (isLab) {
          titleRow.addView(buildPillBadge("实验课", colTealSoft, colTeal))
        }
        if (isCustom) {
          titleRow.addView(buildPillBadge("自定义", colPrimarySoft, colPrimary))
        }
        titleRows.add(titleRow)
        bodyHolder.addView(titleRow)

        // 圆角信息卡片（时间 / 地点 / 教师 / 周次），附带极淡细边框增加空间层次感
        val infoBox = LinearLayout(activity).apply {
          orientation = LinearLayout.VERTICAL
          layoutParams = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT,
          )
          background = GradientDrawable().apply {
            shape = GradientDrawable.RECTANGLE
            cornerRadius = dpf(22f)
            setColor(colSurfaceAlt)
            setStroke(max(1, dp(0.75f)), scaleColorAlpha(colLine, if (isDarkCard) 1.1f else 0.75f))
          }
          setPadding(dp(14f), dp(4f), dp(14f), dp(4f))
        }

        infoBox.addView(buildDetailRow(VectorGlyphView.Kind.CLOCK, barColor, tintBgColor, "时间", timeText, colMuted, colInk, colLine, showBorder = true))
        infoBox.addView(buildDetailRow(VectorGlyphView.Kind.LOCATION, barColor, tintBgColor, "地点", roomText, colMuted, colInk, colLine, showBorder = true))
        infoBox.addView(buildDetailRow(VectorGlyphView.Kind.USER, barColor, tintBgColor, "教师", teacherText, colMuted, colInk, colLine, showBorder = true))
        infoBox.addView(buildDetailRow(VectorGlyphView.Kind.CALENDAR, barColor, tintBgColor, "周次", weeksText, colMuted, colInk, colLine, showBorder = false))

        infoBoxes.add(infoBox)
        bodyHolder.addView(infoBox)
      }

      if (items.length() > 1) {
        val sv = MaxHeightScrollView(activity, (screenH * 0.50f).roundToInt()).apply {
          layoutParams = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT,
          ).apply {
            bottomMargin = dp(10f)
          }
          isVerticalScrollBarEnabled = false
          overScrollMode = View.OVER_SCROLL_NEVER
        }
        sv.addView(bodyHolder)
        scrollView = sv
        card.addView(sv)
      } else {
        (bodyHolder.layoutParams as LinearLayout.LayoutParams).bottomMargin = dp(10f)
        card.addView(bodyHolder)
      }

      // 底部轻提示 + 「知道了」主胶囊按钮打包为独立尾组，用于柔和错峰落位
      val footerGroup = LinearLayout(activity).apply {
        orientation = LinearLayout.VERTICAL
        layoutParams = LinearLayout.LayoutParams(
          LinearLayout.LayoutParams.MATCH_PARENT,
          LinearLayout.LayoutParams.WRAP_CONTENT,
        )
      }

      val hintTv = TextView(activity).apply {
        layoutParams = LinearLayout.LayoutParams(
          LinearLayout.LayoutParams.MATCH_PARENT,
          LinearLayout.LayoutParams.WRAP_CONTENT,
        ).apply {
          topMargin = dp(2f)
          bottomMargin = dp(14f)
        }
        text = footerHint
        gravity = Gravity.CENTER
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 11.5f)
        setTextColor(colFaint)
        includeFontPadding = false
      }
      footerGroup.addView(hintTv)

      // 底部「知道了」主胶囊按钮（带微光泽顶边与弹簧按压回弹）
      val doneBtn = TextView(activity).apply {
        layoutParams = LinearLayout.LayoutParams(
          LinearLayout.LayoutParams.MATCH_PARENT,
          dp(46f),
        )
        text = doneLabel
        gravity = Gravity.CENTER
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
        setTextColor(colOnPrimary)
        typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        includeFontPadding = false
        background = buildPrimaryPillBackground(colPrimary, dpf(23f))
        setOnClickListener { v ->
          v.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
          dismissAnimated()
        }
        setOnTouchListener { v, ev ->
          when (ev.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
              v.animate().scaleX(0.965f).scaleY(0.965f).alpha(0.9f).setDuration(70L).start()
            }
            MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
              v.animate().scaleX(1f).scaleY(1f).alpha(1f).setDuration(180L).setInterpolator(SPRING_SNAP).start()
            }
          }
          false
        }
      }
      footerGroup.addView(doneBtn)
      card.addView(footerGroup)

      // 挂载原生 120fps 物理拖曳关闭手势（伴随微缩收拢、过线轻震提示与弹簧回弹）
      attachDragToDismiss(card)

      ergonomicSlot.addView(card)
      root.addView(ergonomicSlot)

      rootView = root
      backdropView = scrim
      cardView = card

      // 注册系统级返回手势拦截（完美支持 Android 13–16 全面屏侧滑返回）
      (activity as? ComponentActivity)?.let { compAct ->
        val cb = object : OnBackPressedCallback(true) {
          override fun handleOnBackPressed() {
            dismissAnimated()
          }
        }
        compAct.onBackPressedDispatcher.addCallback(cb)
        backCallback = cb
      }

      decor.addView(root)
      root.requestFocus()

      // 高帧率原生立体弹簧开场管线：
      // 等待真实测量布局完成 → 为独立子图层预开 GPU 纹理（零父 FBO 重绘）→ 16ms VSync 上传缓冲 →
      // 整卡以真实欠阻尼弹簧绽放滑入 + 内部模块柔和错峰微视差落位，全程 120fps 锁帧
      card.viewTreeObserver.addOnPreDrawListener(object : ViewTreeObserver.OnPreDrawListener {
        override fun onPreDraw(): Boolean {
          if (card.viewTreeObserver.isAlive) {
            card.viewTreeObserver.removeOnPreDrawListener(this)
          }
          if (destroyed || dismissing) return true

          val cardH = max(card.height, dp(220f))
          val startOffsetY = min(cardH * 0.19f, dpf(54f)).coerceAtLeast(dpf(38f))

          card.pivotX = card.width * 0.5f
          card.pivotY = card.height * 0.68f
          card.translationY = startOffsetY
          card.scaleX = 0.915f
          card.scaleY = 0.915f
          card.alpha = 0f
          card.visibility = View.VISIBLE

          val anims = ArrayList<Animator>(16)

          // 1) 景深渐晕遮罩柔现
          anims.add(
            ObjectAnimator.ofFloat(scrim, View.ALPHA, 0f, 1f).apply {
              duration = 240L
              interpolator = EASE_OUT_FAST
            },
          )

          // 2) 主卡物理弹簧入场（位移 + 绽放缩放 + 迅捷显形）
          anims.add(
            ObjectAnimator.ofFloat(card, View.TRANSLATION_Y, startOffsetY, 0f).apply {
              duration = 430L
              interpolator = SPRING_ENTER
            },
          )
          anims.add(
            ObjectAnimator.ofFloat(card, View.SCALE_X, 0.915f, 1f).apply {
              duration = 430L
              interpolator = SPRING_ENTER
            },
          )
          anims.add(
            ObjectAnimator.ofFloat(card, View.SCALE_Y, 0.915f, 1f).apply {
              duration = 430L
              interpolator = SPRING_ENTER
            },
          )
          anims.add(
            ObjectAnimator.ofFloat(card, View.ALPHA, 0f, 1f).apply {
              duration = 110L
              interpolator = EASE_OUT_FAST
            },
          )

          // 3) 内部元素分层微编排（仅独立子层开 HARDWARE，杜绝父层 FBO 逐帧失效）
          handle.pivotX = handle.width * 0.5f
          handle.scaleX = 0.55f
          anims.add(
            ObjectAnimator.ofFloat(handle, View.SCALE_X, 0.55f, 1f).apply {
              startDelay = 48L
              duration = 300L
              interpolator = SPRING_SNAP
            },
          )

          val firstTitle = titleRows.firstOrNull()
          val firstInfo = infoBoxes.firstOrNull()
          val firstSwatch = swatchViews.firstOrNull()

          if (firstSwatch != null) {
            firstSwatch.pivotY = firstSwatch.height * 0.5f
            firstSwatch.scaleY = 0.25f
            anims.add(
              ObjectAnimator.ofFloat(firstSwatch, View.SCALE_Y, 0.25f, 1f).apply {
                startDelay = 42L
                duration = 320L
                interpolator = SPRING_SNAP
              },
            )
          }

          if (items.length() == 1 && firstTitle != null && firstInfo != null) {
            promoteHardwareLayer(firstTitle)
            firstTitle.translationY = dpf(10f)
            anims.add(
              ObjectAnimator.ofFloat(firstTitle, View.TRANSLATION_Y, dpf(10f), 0f).apply {
                startDelay = 24L
                duration = 290L
                interpolator = EASE_OUT_QUINT
              },
            )

            promoteHardwareLayer(firstInfo)
            firstInfo.translationY = dpf(16f)
            firstInfo.alpha = 0.45f
            anims.add(
              ObjectAnimator.ofFloat(firstInfo, View.TRANSLATION_Y, dpf(16f), 0f).apply {
                startDelay = 42L
                duration = 320L
                interpolator = EASE_OUT_QUINT
              },
            )
            anims.add(
              ObjectAnimator.ofFloat(firstInfo, View.ALPHA, 0.45f, 1f).apply {
                startDelay = 42L
                duration = 210L
                interpolator = EASE_OUT_FAST
              },
            )
          } else {
            val contentTarget: View = scrollView ?: bodyHolder
            promoteHardwareLayer(contentTarget)
            contentTarget.translationY = dpf(14f)
            contentTarget.alpha = 0.5f
            anims.add(
              ObjectAnimator.ofFloat(contentTarget, View.TRANSLATION_Y, dpf(14f), 0f).apply {
                startDelay = 34L
                duration = 310L
                interpolator = EASE_OUT_QUINT
              },
            )
            anims.add(
              ObjectAnimator.ofFloat(contentTarget, View.ALPHA, 0.5f, 1f).apply {
                startDelay = 34L
                duration = 200L
                interpolator = EASE_OUT_FAST
              },
            )
          }

          promoteHardwareLayer(footerGroup)
          footerGroup.translationY = dpf(18f)
          footerGroup.alpha = 0.4f
          footerGroup.pivotX = footerGroup.width * 0.5f
          footerGroup.pivotY = footerGroup.height * 0.5f
          footerGroup.scaleX = 0.965f
          footerGroup.scaleY = 0.965f
          anims.add(
            ObjectAnimator.ofFloat(footerGroup, View.TRANSLATION_Y, dpf(18f), 0f).apply {
              startDelay = 62L
              duration = 340L
              interpolator = EASE_OUT_QUINT
            },
          )
          anims.add(
            ObjectAnimator.ofFloat(footerGroup, View.ALPHA, 0.4f, 1f).apply {
              startDelay = 62L
              duration = 220L
              interpolator = EASE_OUT_FAST
            },
          )
          anims.add(
            ObjectAnimator.ofFloat(footerGroup, View.SCALE_X, 0.965f, 1f).apply {
              startDelay = 62L
              duration = 340L
              interpolator = EASE_OUT_QUINT
            },
          )
          anims.add(
            ObjectAnimator.ofFloat(footerGroup, View.SCALE_Y, 0.965f, 1f).apply {
              startDelay = 62L
              duration = 340L
              interpolator = EASE_OUT_QUINT
            },
          )

          val set = AnimatorSet().apply {
            playTogether(anims)
            startDelay = 16L
            addListener(object : AnimatorListenerAdapter() {
              override fun onAnimationEnd(animation: Animator) {
                if (currentAnimator === animation) {
                  currentAnimator = null
                }
                if (!destroyed && !dismissing) {
                  releaseHardwareLayers()
                  // 复位可能被中断的微编排变换，确保静止态字体像素级锐利
                  handle.scaleX = 1f
                  firstSwatch?.scaleY = 1f
                  firstTitle?.translationY = 0f
                  firstInfo?.apply {
                    translationY = 0f
                    alpha = 1f
                  }
                  scrollView?.apply {
                    translationY = 0f
                    alpha = 1f
                  }
                  footerGroup.apply {
                    translationY = 0f
                    alpha = 1f
                    scaleX = 1f
                    scaleY = 1f
                  }
                }
              }
            })
          }
          currentAnimator = set
          set.start()
          return false
        }
      })
    }

    private fun promoteHardwareLayer(view: View) {
      view.setLayerType(View.LAYER_TYPE_HARDWARE, null)
      if (!hardwareLayerViews.contains(view)) {
        hardwareLayerViews.add(view)
      }
    }

    private fun releaseHardwareLayers() {
      for (v in hardwareLayerViews) {
        v.setLayerType(View.LAYER_TYPE_NONE, null)
      }
      hardwareLayerViews.clear()
    }

    private fun buildDimensionalCardBackground(
      cardBg: Int,
      cardBorder: Int,
      accentColor: Int,
      isDark: Boolean,
      cornerRadiusPx: Float,
    ): LayerDrawable {
      val base = GradientDrawable().apply {
        shape = GradientDrawable.RECTANGLE
        cornerRadius = cornerRadiusPx
        setColor(cardBg)
      }

      // 顶部极柔和的课程主题色氛围淡晕（像原生 iOS / 媒体卡片那样带一点呼吸感，绝不花哨）
      val topWashAlpha = if (isDark) 26 else 18
      val topWashColor = Color.argb(
        topWashAlpha,
        Color.red(accentColor),
        Color.green(accentColor),
        Color.blue(accentColor),
      )
      val ambientWash = GradientDrawable(
        GradientDrawable.Orientation.TOP_BOTTOM,
        intArrayOf(topWashColor, Color.TRANSPARENT),
      ).apply {
        cornerRadii = floatArrayOf(
          cornerRadiusPx, cornerRadiusPx,
          cornerRadiusPx, cornerRadiusPx,
          0f, 0f,
          0f, 0f,
        )
      }

      // 顶沿 1.5dp 柔和高光棱线，赋予卡片物理厚度感
      val specColor = if (isDark) Color.argb(54, 255, 255, 255) else Color.argb(200, 255, 255, 255)
      val topSpecular = GradientDrawable(
        GradientDrawable.Orientation.LEFT_RIGHT,
        intArrayOf(Color.TRANSPARENT, specColor, Color.TRANSPARENT),
      )

      // 最外层超细描边，压在氛围晕之上保持边界利落
      val rimStroke = GradientDrawable().apply {
        shape = GradientDrawable.RECTANGLE
        cornerRadius = cornerRadiusPx
        setColor(Color.TRANSPARENT)
        setStroke(max(1, dp(1f)), cardBorder)
      }

      val specInsetH = (cornerRadiusPx * 0.72f).roundToInt()
      return LayerDrawable(arrayOf(base, ambientWash, topSpecular, rimStroke)).apply {
        setLayerGravity(1, Gravity.TOP)
        setLayerHeight(1, dp(86f))
        setLayerGravity(2, Gravity.TOP)
        setLayerHeight(2, max(1, dp(1.4f)))
        setLayerInset(2, specInsetH, max(1, dp(0.8f)), specInsetH, 0)
      }
    }

    private fun buildPrimaryPillBackground(primaryColor: Int, cornerRadiusPx: Float): LayerDrawable {
      val topLight = blendColors(primaryColor, Color.WHITE, 0.08f)
      val base = GradientDrawable(
        GradientDrawable.Orientation.TOP_BOTTOM,
        intArrayOf(topLight, primaryColor),
      ).apply {
        shape = GradientDrawable.RECTANGLE
        cornerRadius = cornerRadiusPx
      }
      val sheen = GradientDrawable(
        GradientDrawable.Orientation.LEFT_RIGHT,
        intArrayOf(Color.TRANSPARENT, Color.argb(64, 255, 255, 255), Color.TRANSPARENT),
      )
      val insetH = dp(20f)
      return LayerDrawable(arrayOf(base, sheen)).apply {
        setLayerGravity(1, Gravity.TOP)
        setLayerHeight(1, max(1, dp(1.2f)))
        setLayerInset(1, insetH, dp(0.8f), insetH, 0)
      }
    }

    private fun attachDragToDismiss(card: NonOverlappingCardLayout) {
      var tracking = false
      var startRawX = 0f
      var startRawY = 0f
      var crossedDismissThreshold = false
      var velocityTracker: VelocityTracker? = null

      card.interceptListener = { ev ->
        when (ev.actionMasked) {
          MotionEvent.ACTION_DOWN -> {
            tracking = false
            crossedDismissThreshold = false
            startRawX = ev.rawX
            startRawY = ev.rawY
            velocityTracker?.recycle()
            velocityTracker = VelocityTracker.obtain().apply { addMovement(ev) }
            false
          }
          MotionEvent.ACTION_MOVE -> {
            velocityTracker?.addMovement(ev)
            val dx = ev.rawX - startRawX
            val dy = ev.rawY - startRawY
            val canPullDown = scrollView == null || scrollView!!.scrollY <= 0
            if (!tracking && abs(dy) > touchSlop && abs(dy) > abs(dx) * 1.15f && (dy < 0f || canPullDown)) {
              tracking = true
              currentAnimator?.cancel()
              currentAnimator = null
              releaseHardwareLayers()
              card.pivotX = card.width * 0.5f
              card.pivotY = card.height * 0.28f
              card.setLayerType(View.LAYER_TYPE_HARDWARE, null)
              true
            } else {
              tracking
            }
          }
          MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
            if (!tracking) {
              velocityTracker?.recycle()
              velocityTracker = null
            }
            false
          }
          else -> false
        }
      }

      card.touchListener = { ev ->
        if (!tracking) {
          false
        } else {
          when (ev.actionMasked) {
            MotionEvent.ACTION_MOVE -> {
              velocityTracker?.addMovement(ev)
              val rawDy = ev.rawY - startRawY
              if (rawDy >= 0f) {
                card.translationY = rawDy
                val progress = (rawDy / dpf(240f)).coerceIn(0f, 1f)
                val dragScale = 1f - progress * 0.055f
                card.scaleX = dragScale
                card.scaleY = dragScale
                backdropView?.alpha = (1f - progress * 0.82f).coerceIn(0.18f, 1f)
                handleView?.scaleX = 1f - progress * 0.22f
                val over = rawDy > dpf(64f)
                if (over && !crossedDismissThreshold) {
                  crossedDismissThreshold = true
                  card.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
                } else if (!over && crossedDismissThreshold) {
                  crossedDismissThreshold = false
                }
              } else {
                // 向上橡皮筋柔和阻尼与微拉伸
                val upStretch = (-rawDy / dpf(320f)).coerceIn(0f, 1f)
                card.translationY = rawDy * 0.14f
                card.scaleX = 1f - upStretch * 0.008f
                card.scaleY = 1f + upStretch * 0.014f
              }
              true
            }
            MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
              tracking = false
              val rawDy = ev.rawY - startRawY
              var vy = 0f
              velocityTracker?.let { vt ->
                vt.addMovement(ev)
                vt.computeCurrentVelocity(1000)
                vy = vt.yVelocity
                vt.recycle()
              }
              velocityTracker = null

              if (rawDy > dpf(60f) || vy > dpf(520f)) {
                dismissAnimated()
              } else {
                snapBack(card)
              }
              true
            }
            else -> false
          }
        }
      }
    }

    private fun snapBack(card: NonOverlappingCardLayout) {
      val scrim = backdropView ?: return
      currentAnimator?.cancel()
      val anims = ArrayList<Animator>(5)
      anims.add(
        ObjectAnimator.ofFloat(card, View.TRANSLATION_Y, card.translationY, 0f).apply {
          duration = 310L
          interpolator = SPRING_SNAP
        },
      )
      anims.add(
        ObjectAnimator.ofFloat(card, View.SCALE_X, card.scaleX, 1f).apply {
          duration = 310L
          interpolator = SPRING_SNAP
        },
      )
      anims.add(
        ObjectAnimator.ofFloat(card, View.SCALE_Y, card.scaleY, 1f).apply {
          duration = 310L
          interpolator = SPRING_SNAP
        },
      )
      anims.add(
        ObjectAnimator.ofFloat(scrim, View.ALPHA, scrim.alpha, 1f).apply {
          duration = 190L
          interpolator = EASE_OUT_FAST
        },
      )
      handleView?.let { hv ->
        anims.add(
          ObjectAnimator.ofFloat(hv, View.SCALE_X, hv.scaleX, 1f).apply {
            duration = 260L
            interpolator = SPRING_SNAP
          },
        )
      }
      val set = AnimatorSet().apply {
        playTogether(anims)
        addListener(object : AnimatorListenerAdapter() {
          override fun onAnimationEnd(animation: Animator) {
            if (currentAnimator === animation) currentAnimator = null
            if (!destroyed && !dismissing) {
              card.setLayerType(View.LAYER_TYPE_NONE, null)
            }
          }
        })
      }
      currentAnimator = set
      set.start()
    }

    fun dismissAnimated() {
      if (dismissing || destroyed) return
      dismissing = true
      backCallback?.isEnabled = false
      backCallback?.remove()
      backCallback = null

      val card = cardView
      val scrim = backdropView
      if (card == null || scrim == null) {
        forceDestroy()
        return
      }

      currentAnimator?.cancel()
      releaseHardwareLayers()
      card.pivotX = card.width * 0.5f
      card.pivotY = card.height * 0.62f
      card.setLayerType(View.LAYER_TYPE_HARDWARE, null)

      val targetY = max(card.translationY + dpf(38f), dpf(38f))
      val slideOut = ObjectAnimator.ofFloat(card, View.TRANSLATION_Y, card.translationY, targetY).apply {
        duration = 185L
        interpolator = EASE_OUT_DISMISS
      }
      val scaleOutX = ObjectAnimator.ofFloat(card, View.SCALE_X, card.scaleX, 0.93f).apply {
        duration = 185L
        interpolator = EASE_OUT_DISMISS
      }
      val scaleOutY = ObjectAnimator.ofFloat(card, View.SCALE_Y, card.scaleY, 0.93f).apply {
        duration = 185L
        interpolator = EASE_OUT_DISMISS
      }
      val fadeOut = ObjectAnimator.ofFloat(card, View.ALPHA, card.alpha, 0f).apply {
        duration = 150L
        interpolator = EASE_OUT_DISMISS
      }
      val scrimOut = ObjectAnimator.ofFloat(scrim, View.ALPHA, scrim.alpha, 0f).apply {
        duration = 180L
        interpolator = EASE_OUT_DISMISS
      }

      val set = AnimatorSet().apply {
        playTogether(slideOut, scaleOutX, scaleOutY, fadeOut, scrimOut)
        addListener(object : AnimatorListenerAdapter() {
          override fun onAnimationEnd(animation: Animator) {
            forceDestroy()
          }
        })
      }
      currentAnimator = set
      set.start()
    }

    fun forceDestroy() {
      if (destroyed) return
      destroyed = true
      currentAnimator?.cancel()
      currentAnimator = null
      backCallback?.isEnabled = false
      backCallback?.remove()
      backCallback = null
      releaseHardwareLayers()
      cardView?.setLayerType(View.LAYER_TYPE_NONE, null)
      rootView?.let { rv ->
        (rv.parent as? ViewGroup)?.removeView(rv)
      }
      rootView = null
      backdropView = null
      cardView = null
      handleView = null
      scrollView = null
      if (activeSession === this) {
        activeSession = null
      }
    }

    private fun buildPillBadge(text: String, bgColor: Int, fgColor: Int): TextView {
      return TextView(activity).apply {
        layoutParams = LinearLayout.LayoutParams(
          LinearLayout.LayoutParams.WRAP_CONTENT,
          LinearLayout.LayoutParams.WRAP_CONTENT,
        ).apply {
          leftMargin = dp(6f)
        }
        this.text = text
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 10.5f)
        setTextColor(fgColor)
        typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        includeFontPadding = false
        setPadding(dp(8f), dp(3f), dp(8f), dp(3f))
        background = GradientDrawable().apply {
          shape = GradientDrawable.RECTANGLE
          cornerRadius = dpf(999f)
          setColor(bgColor)
        }
      }
    }

    private fun buildDetailRow(
      kind: VectorGlyphView.Kind,
      iconTint: Int,
      badgeBg: Int,
      label: String,
      value: String,
      colMuted: Int,
      colInk: Int,
      colLine: Int,
      showBorder: Boolean,
    ): LinearLayout {
      val wrap = LinearLayout(activity).apply {
        orientation = LinearLayout.VERTICAL
        layoutParams = LinearLayout.LayoutParams(
          LinearLayout.LayoutParams.MATCH_PARENT,
          LinearLayout.LayoutParams.WRAP_CONTENT,
        )
      }

      val row = LinearLayout(activity).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        layoutParams = LinearLayout.LayoutParams(
          LinearLayout.LayoutParams.MATCH_PARENT,
          LinearLayout.LayoutParams.WRAP_CONTENT,
        )
        setPadding(0, dp(9.5f), 0, dp(9.5f))
      }

      val badge = FrameLayout(activity).apply {
        layoutParams = LinearLayout.LayoutParams(dp(28f), dp(28f)).apply {
          rightMargin = dp(10f)
        }
        background = GradientDrawable().apply {
          shape = GradientDrawable.RECTANGLE
          cornerRadius = dpf(9f)
          setColor(badgeBg)
        }
      }
      badge.addView(
        VectorGlyphView(activity, kind, iconTint, dpf(1.75f)).apply {
          layoutParams = FrameLayout.LayoutParams(dp(14f), dp(14f), Gravity.CENTER)
        },
      )
      row.addView(badge)

      val labelTv = TextView(activity).apply {
        layoutParams = LinearLayout.LayoutParams(dp(38f), LinearLayout.LayoutParams.WRAP_CONTENT).apply {
          rightMargin = dp(8f)
        }
        text = label
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
        setTextColor(colMuted)
        typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        includeFontPadding = false
      }
      row.addView(labelTv)

      val valueTv = TextView(activity).apply {
        layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
        text = value
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 14.5f)
        setTextColor(colInk)
        setLineSpacing(dpf(2.5f), 1.0f)
        maxLines = 4
        ellipsize = TextUtils.TruncateAt.END
        includeFontPadding = false
      }
      row.addView(valueTv)

      wrap.addView(row)

      if (showBorder) {
        wrap.addView(
          View(activity).apply {
            layoutParams = LinearLayout.LayoutParams(
              LinearLayout.LayoutParams.MATCH_PARENT,
              max(1, dp(0.6f)),
            )
            setBackgroundColor(colLine)
          },
        )
      }

      return wrap
    }
  }

  /** 对齐原生 BottomSheet `ContainerView`：`hasOverlappingRendering = false` 避免冗余离屏拷贝 */
  private class NonOverlappingCardLayout(context: Context) : LinearLayout(context) {
    var interceptListener: ((MotionEvent) -> Boolean)? = null
    var touchListener: ((MotionEvent) -> Boolean)? = null

    override fun hasOverlappingRendering(): Boolean = false

    override fun onInterceptTouchEvent(ev: MotionEvent): Boolean {
      if (interceptListener?.invoke(ev) == true) return true
      return super.onInterceptTouchEvent(ev)
    }

    override fun onTouchEvent(ev: MotionEvent): Boolean {
      if (touchListener?.invoke(ev) == true) return true
      return super.onTouchEvent(ev)
    }
  }

  private class MaxHeightScrollView(context: Context, private val maxHeightPx: Int) : ScrollView(context) {
    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
      val capped = MeasureSpec.makeMeasureSpec(maxHeightPx, MeasureSpec.AT_MOST)
      super.onMeasure(widthMeasureSpec, capped)
    }
  }

  /**
   * 极轻零依赖原生 Canvas 矢量图标（免 react-native-svg 充气开销，几何 100% 对齐 `Icon.tsx` 24×24 视口）
   */
  private class VectorGlyphView(
    context: Context,
    private val kind: Kind,
    color: Int,
    strokeWidthPx: Float,
  ) : View(context) {
    enum class Kind { CLOCK, LOCATION, USER, CALENDAR, CLOSE }

    private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      style = Paint.Style.STROKE
      this.color = color
      strokeCap = Paint.Cap.ROUND
      strokeJoin = Paint.Join.ROUND
      strokeWidth = strokeWidthPx
    }
    private val path = Path()
    private val rect = RectF()

    override fun onDraw(canvas: Canvas) {
      val w = width.toFloat()
      val h = height.toFloat()
      if (w <= 0f || h <= 0f) return
      val s = min(w, h) / 24f
      paint.strokeWidth = 1.95f * s

      canvas.save()
      canvas.translate((w - 24f * s) * 0.5f, (h - 24f * s) * 0.5f)
      canvas.scale(s, s)

      when (kind) {
        Kind.CLOSE -> {
          canvas.drawLine(6f, 6f, 18f, 18f, paint)
          canvas.drawLine(18f, 6f, 6f, 18f, paint)
        }
        Kind.CLOCK -> {
          canvas.drawCircle(12f, 12f, 8f, paint)
          path.reset()
          path.moveTo(12f, 8f)
          path.lineTo(12f, 12f)
          path.lineTo(15.5f, 14f)
          canvas.drawPath(path, paint)
        }
        Kind.LOCATION -> {
          path.reset()
          path.moveTo(12f, 21f)
          path.cubicTo(12f, 21f, 6f, 15f, 6f, 10.5f)
          path.cubicTo(6f, 6.4f, 8.7f, 4f, 12f, 4f)
          path.cubicTo(15.3f, 4f, 18f, 6.4f, 18f, 10.5f)
          path.cubicTo(18f, 15f, 12f, 21f, 12f, 21f)
          path.close()
          canvas.drawPath(path, paint)
          canvas.drawCircle(12f, 10.5f, 2.5f, paint)
        }
        Kind.USER -> {
          canvas.drawCircle(12f, 8f, 3.5f, paint)
          path.reset()
          path.moveTo(5f, 20f)
          path.cubicTo(5f, 16f, 8f, 14f, 12f, 14f)
          path.cubicTo(16f, 14f, 19f, 16f, 19f, 20f)
          canvas.drawPath(path, paint)
        }
        Kind.CALENDAR -> {
          rect.set(4f, 6f, 20f, 20f)
          canvas.drawRoundRect(rect, 2.5f, 2.5f, paint)
          canvas.drawLine(4f, 11f, 20f, 11f, paint)
          canvas.drawLine(8f, 4f, 8f, 8f, paint)
          canvas.drawLine(16f, 4f, 16f, 8f, paint)
        }
      }
      canvas.restore()
    }
  }

  private val RGBA_REGEX = Regex("""rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)""")

  private fun isDarkColor(color: Int): Boolean {
    val lum = 0.299f * Color.red(color) + 0.587f * Color.green(color) + 0.114f * Color.blue(color)
    return lum < 128f
  }

  private fun scaleColorAlpha(color: Int, factor: Float): Int {
    val a = (Color.alpha(color) * factor).roundToInt().coerceIn(0, 255)
    return Color.argb(a, Color.red(color), Color.green(color), Color.blue(color))
  }

  private fun blendColors(base: Int, overlay: Int, ratio: Float): Int {
    val t = ratio.coerceIn(0f, 1f)
    val r = (Color.red(base) * (1f - t) + Color.red(overlay) * t).roundToInt().coerceIn(0, 255)
    val g = (Color.green(base) * (1f - t) + Color.green(overlay) * t).roundToInt().coerceIn(0, 255)
    val b = (Color.blue(base) * (1f - t) + Color.blue(overlay) * t).roundToInt().coerceIn(0, 255)
    return Color.argb(Color.alpha(base), r, g, b)
  }

  private fun parseCssColor(raw: String?, fallback: Int): Int {
    val s = raw?.trim().orEmpty()
    if (s.isEmpty()) return fallback
    if (s.startsWith("#")) {
      return try {
        Color.parseColor(s)
      } catch (_: Exception) {
        fallback
      }
    }
    val m = RGBA_REGEX.matchEntire(s)
    if (m != null) {
      val r = m.groupValues[1].toFloatOrNull()?.roundToInt()?.coerceIn(0, 255) ?: return fallback
      val g = m.groupValues[2].toFloatOrNull()?.roundToInt()?.coerceIn(0, 255) ?: return fallback
      val b = m.groupValues[3].toFloatOrNull()?.roundToInt()?.coerceIn(0, 255) ?: return fallback
      val aRaw = m.groupValues[4].toFloatOrNull()
      val a = if (aRaw == null) 255 else (aRaw * 255f).roundToInt().coerceIn(0, 255)
      return Color.argb(a, r, g, b)
    }
    return fallback
  }
}
