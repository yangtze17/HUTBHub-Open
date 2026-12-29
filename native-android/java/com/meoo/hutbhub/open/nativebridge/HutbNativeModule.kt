package com.meoo.hutbhub.open.nativebridge

import android.Manifest
import android.app.Activity
import android.app.AppOpsManager
import android.app.WallpaperManager
import android.appwidget.AppWidgetManager
import android.content.ActivityNotFoundException
import android.content.ComponentName
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.BitmapShader
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Shader
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.PowerManager
import android.os.Process
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.provider.Settings
import android.text.Layout
import android.text.StaticLayout
import android.text.TextPaint
import android.view.HapticFeedbackConstants
import androidx.appcompat.app.AppCompatDelegate
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.content.pm.ShortcutInfoCompat
import androidx.core.content.pm.ShortcutManagerCompat
import androidx.core.graphics.drawable.IconCompat
import androidx.core.view.WindowInsetsControllerCompat
import com.facebook.react.bridge.ActivityEventListener
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.bridge.UiThreadUtil
import com.facebook.react.modules.core.PermissionAwareActivity
import com.facebook.react.modules.core.PermissionListener
import com.meoo.hutbhub.open.R
import com.meoo.hutbhub.open.express.ExpressSmsScanner
import com.meoo.hutbhub.open.glass.CourseDetailOverlayController
import com.meoo.hutbhub.open.glass.ThemeRevealController
import com.meoo.hutbhub.open.widget.HutbWidgetUpdater
import com.meoo.hutbhub.open.widget.ScheduleWidgetProvider
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.concurrent.Executors
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.math.sqrt

/**
 * 湖工商Hub Open 原生桥接模块（纯本地能力，零第三方私有接口）：
 *  1. 同步启动缓存（SharedPreferences）：首帧 0ms 读取免责声明与主题色；
 *  2. 双向圆形主题切换动画与线性马达触感反馈；
 *  3. 官方 App 快捷跳转 / 桌面 Pin / 纯本地短信取件码提取；
 *  4. 百宝箱原生图片引擎：系统选图、满图旋转平铺水印、流式等宽竖拼长图、MediaStore 保存与分享；
 *  5. 课表桌面小组件快照同步与一键添加到桌面。
 */
class HutbNativeModule(private val reactCtx: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactCtx),
  ActivityEventListener {

  companion object {
    const val BOOT_PREFS = "hutb_open_boot_prefs"
    const val WIDGET_PREFS = "hutb_open_widget_data"
    const val EXTRA_PENDING_ROUTE = "hutb_pending_route"
    private const val KEY_PENDING_ROUTE = "pending_route"
    private const val KEY_PENDING_ROUTE_TS = "pending_route_ts"
    private const val PENDING_ROUTE_TTL_MS = 25_000L
    private const val REQ_PICK_IMAGES = 47201
    private const val REQ_READ_SMS = 47202
    private const val MAX_STITCH_PIXELS = 24_000_000L
    private const val RGB565_THRESHOLD_PIXELS = 8_000_000L
    private const val PREVIEW_MAX_EDGE = 1200

    fun applyNightMode(mode: String) {
      val target = when (mode) {
        "light" -> AppCompatDelegate.MODE_NIGHT_NO
        "dark" -> AppCompatDelegate.MODE_NIGHT_YES
        else -> AppCompatDelegate.MODE_NIGHT_FOLLOW_SYSTEM
      }
      AppCompatDelegate.setDefaultNightMode(target)
    }

    fun recordPendingRoute(context: Context, rawRouteOrUri: String?) {
      val normalized = normalizeRoute(rawRouteOrUri) ?: return
      context.getSharedPreferences(BOOT_PREFS, Context.MODE_PRIVATE)
        .edit()
        .putString(KEY_PENDING_ROUTE, normalized)
        .putLong(KEY_PENDING_ROUTE_TS, System.currentTimeMillis())
        .apply()
    }

    fun captureIntentRoute(context: Context, intent: Intent?) {
      if (intent == null) return
      val extra = intent.getStringExtra(EXTRA_PENDING_ROUTE)
      if (!extra.isNullOrBlank()) {
        recordPendingRoute(context, extra)
        intent.removeExtra(EXTRA_PENDING_ROUTE)
        return
      }
      val uriStr = intent.dataString
      if (!uriStr.isNullOrBlank() && uriStr.startsWith("hutbhub-open://", ignoreCase = true)) {
        recordPendingRoute(context, uriStr)
      }
    }

    private fun normalizeRoute(raw: String?): String? {
      val s = raw?.trim() ?: return null
      if (s.isEmpty()) return null
      val stripped = if (s.startsWith("hutbhub-open://", ignoreCase = true)) {
        "/" + s.substring("hutbhub-open://".length).trimStart('/')
      } else if (s.startsWith("/")) {
        s
      } else {
        "/$s"
      }
      return if (stripped == "/") null else stripped
    }
  }

  private val ioExecutor = Executors.newSingleThreadExecutor()
  private var pendingPickPromise: Promise? = null

  init {
    reactCtx.addActivityEventListener(this)
  }

  override fun getName(): String = "HUTBNative"

  override fun getConstants(): MutableMap<String, Any> {
    val prefs = reactCtx.getSharedPreferences(BOOT_PREFS, Context.MODE_PRIVATE)
    val (wallHex, wallKind) = readWallpaperAccentInfo()
    return hashMapOf(
      "disclaimerAccepted" to (prefs.getString("disclaimerAccepted", "") ?: ""),
      "themeMode" to (prefs.getString("themeMode", "system") ?: "system"),
      "uiStyle" to (prefs.getString("uiStyle", "classic") ?: "classic"),
      "themeAccent" to (prefs.getString("themeAccent", "blue") ?: "blue"),
      "themeAccentSource" to (prefs.getString("themeAccentSource", "preset") ?: "preset"),
      "themeAccentCustomHex" to (prefs.getString("themeAccentCustomHex", "#298ACF") ?: "#298ACF"),
      "themeAccentRandomId" to (prefs.getString("themeAccentRandomId", "blue") ?: "blue"),
      "themeAccentRandomAt" to (prefs.getString("themeAccentRandomAt", "0") ?: "0"),
      "wallpaperAccentHex" to wallHex,
      "wallpaperAccentKind" to wallKind,
      "supportsWallpaperColor" to (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1),
      "glassEnabled" to (prefs.getString("glassEnabled", "1") ?: "1"),
      "glassTranslucency" to (prefs.getString("glassTranslucency", "50") ?: "50"),
      "glassFrost" to (prefs.getString("glassFrost", "50") ?: "50"),
      "supportsLiquidGlass" to (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU),
    )
  }

  /**
   * 免权限读取系统桌面壁纸主题主色：
   *  - Android 12+ (API 31+)：优先读取系统 Material You / Monet 动态主色 `android.R.color.system_accent1_500`；
   *  - Android 8.1–11 (API 27–30) 或兜底：通过 `WallpaperManager.getWallpaperColors(FLAG_SYSTEM)` 提取壁纸主色。
   */
  private fun readWallpaperAccentInfo(): Pair<String, String> {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      val monet = runCatching {
        ContextCompat.getColor(reactCtx, android.R.color.system_accent1_500)
      }.getOrNull()
      if (monet != null && (monet and 0xFFFFFF) != 0) {
        return String.format(Locale.US, "#%06X", monet and 0xFFFFFF) to "monet"
      }
    }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
      val wallColor = runCatching {
        val wm = WallpaperManager.getInstance(reactCtx)
        wm?.getWallpaperColors(WallpaperManager.FLAG_SYSTEM)?.primaryColor?.toArgb()
      }.getOrNull()
      if (wallColor != null && (wallColor and 0xFFFFFF) != 0) {
        return String.format(Locale.US, "#%06X", wallColor and 0xFFFFFF) to "wallpaper"
      }
    }
    return "" to "none"
  }

  @ReactMethod
  fun getWallpaperAccentColor(promise: Promise) {
    val (hex, kind) = readWallpaperAccentInfo()
    val map = Arguments.createMap().apply {
      putBoolean("supported", Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1)
      putString("hex", hex)
      putString("kind", kind)
    }
    promise.resolve(map)
  }

  @ReactMethod
  fun setBootPref(key: String, value: String) {
    reactCtx.getSharedPreferences(BOOT_PREFS, Context.MODE_PRIVATE)
      .edit()
      .putString(key, value)
      .apply()
  }

  /**
   * 极速轻量系统栏深浅外观同步（0.05ms，不在运行时调用 AppCompatDelegate.setDefaultNightMode）：
   * 避免明暗切换结束后触发 Android Activity Configuration Change 导致的 200–400ms 卡顿。
   */
  @ReactMethod
  fun setNightMode(mode: String) {
    UiThreadUtil.runOnUiThread {
      runCatching {
        val act = reactCtx.currentActivity ?: return@runOnUiThread
        val win = act.window ?: return@runOnUiThread
        val isNight = when (mode) {
          "dark" -> true
          "light" -> false
          else -> (act.resources.configuration.uiMode and android.content.res.Configuration.UI_MODE_NIGHT_MASK) ==
            android.content.res.Configuration.UI_MODE_NIGHT_YES
        }
        val controller = WindowInsetsControllerCompat(win, win.decorView)
        controller.isAppearanceLightStatusBars = !isNight
        controller.isAppearanceLightNavigationBars = !isNight
      }
    }
  }

  @ReactMethod
  fun startThemeReveal(xDp: Double, yDp: Double, toDark: Boolean, durationMs: Double, anchorTag: Double, promise: Promise) {
    UiThreadUtil.runOnUiThread {
      val act = reactCtx.currentActivity
      if (act == null || act.isFinishing || act.isDestroyed) {
        promise.resolve(false)
        return@runOnUiThread
      }
      var settled = false
      ThemeRevealController.prepareReveal(
        activity = act,
        tapXDp = xDp.toFloat(),
        tapYDp = yDp.toFloat(),
        toDark = toDark,
        durationMs = durationMs.toLong().coerceIn(320L, 650L),
        anchorTag = anchorTag.toInt(),
      ) { ok ->
        if (!settled) {
          settled = true
          promise.resolve(ok)
        }
      }
    }
  }

  @ReactMethod
  fun playThemeReveal() {
    UiThreadUtil.runOnUiThread {
      ThemeRevealController.playReveal()
    }
  }

  /**
   * 100% 原生 Android 120fps 课程详情弹层：
   * 直接挂载在主 Activity DecorView，免除 React/Fabric/SVG 冷挂载掉帧。
   */
  @ReactMethod
  fun showCourseDetail(payloadJson: String, promise: Promise) {
    UiThreadUtil.runOnUiThread {
      val act = reactCtx.currentActivity
      if (act == null || act.isFinishing || act.isDestroyed) {
        promise.resolve(false)
        return@runOnUiThread
      }
      val ok = try {
        CourseDetailOverlayController.show(act, payloadJson)
      } catch (_: Exception) {
        false
      }
      promise.resolve(ok)
    }
  }

  @ReactMethod
  fun dismissCourseDetail() {
    UiThreadUtil.runOnUiThread {
      CourseDetailOverlayController.dismiss()
    }
  }

  @ReactMethod
  fun triggerHaptic(kind: String) {
    UiThreadUtil.runOnUiThread {
      try {
        val constant = when (kind) {
          "longPress", "heavy" -> HapticFeedbackConstants.LONG_PRESS
          "success", "confirm" ->
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
              HapticFeedbackConstants.CONFIRM
            } else {
              HapticFeedbackConstants.CONTEXT_CLICK
            }
          "warning", "reject" ->
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
              HapticFeedbackConstants.REJECT
            } else {
              HapticFeedbackConstants.LONG_PRESS
            }
          "tick" -> HapticFeedbackConstants.CLOCK_TICK
          else -> HapticFeedbackConstants.CONTEXT_CLICK
        }
        val decor = reactCtx.currentActivity?.window?.decorView
        val performed = decor?.performHapticFeedback(constant) == true
        if (!performed) {
          val vibrator: Vibrator? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            reactCtx.getSystemService(VibratorManager::class.java)?.defaultVibrator
          } else {
            @Suppress("DEPRECATION")
            reactCtx.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
          }
          if (vibrator?.hasVibrator() == true) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
              val effectId = when (kind) {
                "longPress", "heavy" -> VibrationEffect.EFFECT_HEAVY_CLICK
                "success", "confirm" -> VibrationEffect.EFFECT_DOUBLE_CLICK
                "tick" -> VibrationEffect.EFFECT_TICK
                else -> VibrationEffect.EFFECT_CLICK
              }
              vibrator.vibrate(VibrationEffect.createPredefined(effectId))
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
              val ms = if (kind == "longPress" || kind == "heavy") 22L else 10L
              vibrator.vibrate(VibrationEffect.createOneShot(ms, VibrationEffect.DEFAULT_AMPLITUDE))
            }
          }
        }
      } catch (_: Exception) {
        // 静默忽略
      }
    }
  }

  /* ── 1. 官方 App 快捷跳转 / 桌面 Pin ── */

  @ReactMethod
  fun launchShortcut(uri: String, pkg: String, activity: String, promise: Promise) {
    val cleanUri = uri.trim()
    val cleanPkg = pkg.trim()
    val cleanAct = activity.trim()
    try {
      when {
        cleanAct.isNotEmpty() && cleanPkg.isNotEmpty() -> {
          val intent = Intent().setClassName(cleanPkg, cleanAct).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
          reactCtx.startActivity(intent)
          promise.resolve(null)
        }
        cleanUri.isNotEmpty() -> {
          if (cleanPkg.isNotEmpty()) {
            try {
              val scoped = Intent(Intent.ACTION_VIEW, Uri.parse(cleanUri))
                .setPackage(cleanPkg)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
              reactCtx.startActivity(scoped)
              promise.resolve(null)
              return
            } catch (_: ActivityNotFoundException) {
              // 宿主包名未命中时去包名兜底重试
            }
          }
          val fallback = Intent(Intent.ACTION_VIEW, Uri.parse(cleanUri))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
          reactCtx.startActivity(fallback)
          promise.resolve(null)
        }
        cleanPkg.isNotEmpty() -> {
          val launch = reactCtx.packageManager.getLaunchIntentForPackage(cleanPkg)
            ?.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
          if (launch == null) {
            promise.resolve("未安装该应用或无启动入口")
          } else {
            reactCtx.startActivity(launch)
            promise.resolve(null)
          }
        }
        else -> promise.resolve("快捷方式未配置跳转目标")
      }
    } catch (_: ActivityNotFoundException) {
      promise.resolve("未安装对应应用，或目标页面不可用")
    } catch (_: SecurityException) {
      promise.resolve("系统拒绝了该快捷方式的启动请求")
    } catch (e: Exception) {
      promise.resolve(e.message ?: "无法拉起目标应用")
    }
  }

  @ReactMethod
  fun pinShortcut(id: String, name: String, uri: String, pkg: String, activity: String, promise: Promise) {
    UiThreadUtil.runOnUiThread {
      try {
        val hostCtx: Context = reactCtx.currentActivity ?: reactCtx
        if (!ShortcutManagerCompat.isRequestPinShortcutSupported(hostCtx)) {
          promise.resolve(false)
          return@runOnUiThread
        }
        val cleanUri = uri.trim()
        val cleanPkg = pkg.trim()
        val cleanAct = activity.trim()
        val intent = when {
          cleanAct.isNotEmpty() && cleanPkg.isNotEmpty() ->
            Intent().setClassName(cleanPkg, cleanAct).setAction(Intent.ACTION_VIEW)
          cleanUri.isNotEmpty() ->
            Intent(Intent.ACTION_VIEW, Uri.parse(cleanUri)).apply {
              if (cleanPkg.isNotEmpty()) setPackage(cleanPkg)
            }
          cleanPkg.isNotEmpty() ->
            hostCtx.packageManager.getLaunchIntentForPackage(cleanPkg)
              ?: Intent(Intent.ACTION_MAIN).setPackage(cleanPkg)
          else -> {
            promise.resolve(false)
            return@runOnUiThread
          }
        }
        val info = ShortcutInfoCompat.Builder(hostCtx, "hutb_open_sc_$id")
          .setShortLabel(name.ifBlank { "快捷方式" })
          .setLongLabel(name.ifBlank { "快捷方式" })
          .setIcon(IconCompat.createWithResource(hostCtx, R.mipmap.ic_launcher))
          .setIntent(intent)
          .build()
        val ok = ShortcutManagerCompat.requestPinShortcut(hostCtx, info, null)
        promise.resolve(ok)
      } catch (_: Exception) {
        promise.resolve(false)
      }
    }
  }

  @ReactMethod
  fun isPackageInstalled(pkg: String, promise: Promise) {
    val clean = pkg.trim()
    if (clean.isEmpty()) {
      promise.resolve(false)
      return
    }
    val ok = runCatching {
      reactCtx.packageManager.getPackageInfo(clean, 0)
      true
    }.getOrDefault(false)
    promise.resolve(ok)
  }

  /* ── 1.5 纯本地短信取件码提取（仅在用户主动授权并点击扫描时本机解析，不联网） ── */

  @ReactMethod
  fun requestReadSmsPermission(promise: Promise) {
    if (ContextCompat.checkSelfPermission(reactCtx, Manifest.permission.READ_SMS) == PackageManager.PERMISSION_GRANTED) {
      promise.resolve(true)
      return
    }
    UiThreadUtil.runOnUiThread {
      val act = reactCtx.currentActivity as? PermissionAwareActivity
      if (act == null) {
        promise.resolve(false)
        return@runOnUiThread
      }
      var settled = false
      try {
        act.requestPermissions(
          arrayOf(Manifest.permission.READ_SMS),
          REQ_READ_SMS,
          PermissionListener { requestCode, _, grantResults ->
            if (requestCode != REQ_READ_SMS) return@PermissionListener false
            if (!settled) {
              settled = true
              val ok = grantResults.isNotEmpty() && grantResults[0] == PackageManager.PERMISSION_GRANTED
              promise.resolve(ok)
            }
            true
          },
        )
      } catch (_: Exception) {
        if (!settled) {
          settled = true
          promise.resolve(false)
        }
      }
    }
  }

  @ReactMethod
  fun loadSmsPickups(promise: Promise) {
    ioExecutor.execute {
      try {
        val items = ExpressSmsScanner.loadAll(reactCtx)
        val picked = ExpressSmsScanner.pickedIds(reactCtx)
        val res = JSONObject().apply {
          put("hasPermission", ExpressSmsScanner.hasPermission(reactCtx))
          put("items", ExpressSmsScanner.toJsonArray(items))
          put("pickedIds", JSONArray(picked.toList()))
        }
        promise.resolve(res.toString())
      } catch (e: Exception) {
        promise.reject("SMS_LOAD_ERR", e.message ?: "读取本地取件码失败")
      }
    }
  }

  @ReactMethod
  fun scanSmsPickups(promise: Promise) {
    ioExecutor.execute {
      try {
        val added = ExpressSmsScanner.scanAndMerge(reactCtx)
        val items = ExpressSmsScanner.loadAll(reactCtx)
        val picked = ExpressSmsScanner.pickedIds(reactCtx)
        val res = JSONObject().apply {
          put("added", added)
          put("hasPermission", true)
          put("items", ExpressSmsScanner.toJsonArray(items))
          put("pickedIds", JSONArray(picked.toList()))
        }
        promise.resolve(res.toString())
      } catch (e: SecurityException) {
        promise.reject("SMS_DENIED", "请先授予读取短信权限后再扫描")
      } catch (e: Exception) {
        promise.reject("SMS_SCAN_ERR", e.message ?: "扫描本地短信失败")
      }
    }
  }

  @ReactMethod
  fun markSmsPickupDone(id: String, promise: Promise) {
    ioExecutor.execute {
      try {
        ExpressSmsScanner.markPicked(reactCtx, id)
        promise.resolve(true)
      } catch (e: Exception) {
        promise.reject("SMS_MARK_ERR", e.message ?: "更新取件状态失败")
      }
    }
  }

  @ReactMethod
  fun deleteSmsPickup(id: String, promise: Promise) {
    ioExecutor.execute {
      try {
        ExpressSmsScanner.delete(reactCtx, id)
        promise.resolve(true)
      } catch (e: Exception) {
        promise.reject("SMS_DEL_ERR", e.message ?: "删除记录失败")
      }
    }
  }

  /* ── 2. 百宝箱原生图片引擎（选图 / 平铺水印 / 流式竖拼 / 保存 / 分享） ── */

  @ReactMethod
  fun pickImages(allowMultiple: Boolean, promise: Promise) {
    val activity = reactCtx.currentActivity
    if (activity == null) {
      promise.reject("NO_ACTIVITY", "当前界面不可用，请重试")
      return
    }
    pendingPickPromise?.reject("CANCELLED", "已发起新的选图请求")
    pendingPickPromise = promise
    try {
      val intent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        Intent(MediaStore.ACTION_PICK_IMAGES).apply {
          type = "image/*"
          if (allowMultiple) {
            putExtra(MediaStore.EXTRA_PICK_IMAGES_MAX, 12)
          }
        }
      } else {
        Intent(Intent.ACTION_GET_CONTENT).apply {
          type = "image/*"
          addCategory(Intent.CATEGORY_OPENABLE)
          putExtra(Intent.EXTRA_ALLOW_MULTIPLE, allowMultiple)
        }
      }
      activity.startActivityForResult(intent, REQ_PICK_IMAGES)
    } catch (e: Exception) {
      pendingPickPromise = null
      promise.reject("PICK_FAILED", e.message ?: "无法打开系统相册")
    }
  }

  override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
    if (requestCode != REQ_PICK_IMAGES) return
    val promise = pendingPickPromise ?: return
    pendingPickPromise = null
    if (resultCode != Activity.RESULT_OK || data == null) {
      promise.resolve(Arguments.createArray())
      return
    }
    ioExecutor.execute {
      try {
        val uris = ArrayList<Uri>()
        val clip = data.clipData
        if (clip != null && clip.itemCount > 0) {
          for (i in 0 until clip.itemCount) {
            clip.getItemAt(i)?.uri?.let { uris.add(it) }
          }
        } else {
          data.data?.let { uris.add(it) }
        }
        val arr = Arguments.createArray()
        for (u in uris) {
          val (w, h) = readImageBounds(u)
          if (w <= 0 || h <= 0) continue
          val map = Arguments.createMap()
          map.putString("uri", u.toString())
          map.putInt("width", w)
          map.putInt("height", h)
          map.putString("name", queryDisplayName(u))
          arr.pushMap(map)
        }
        promise.resolve(arr)
      } catch (e: Exception) {
        promise.reject("PICK_READ_ERR", e.message ?: "读取图片信息失败")
      }
    }
  }

  override fun onNewIntent(intent: Intent) {
    captureIntentRoute(reactCtx, intent)
  }

  @ReactMethod
  fun consumePendingRoute(promise: Promise) {
    try {
      val prefs = reactCtx.getSharedPreferences(BOOT_PREFS, Context.MODE_PRIVATE)
      val route = prefs.getString(KEY_PENDING_ROUTE, "") ?: ""
      val ts = prefs.getLong(KEY_PENDING_ROUTE_TS, 0L)
      if (route.isNotBlank()) {
        prefs.edit().remove(KEY_PENDING_ROUTE).remove(KEY_PENDING_ROUTE_TS).apply()
      }
      val valid = route.isNotBlank() && (System.currentTimeMillis() - ts) in 0..PENDING_ROUTE_TTL_MS
      promise.resolve(if (valid) route else null)
    } catch (_: Exception) {
      promise.resolve(null)
    }
  }

  @ReactMethod
  fun renderWatermark(params: ReadableMap, promise: Promise) {
    ioExecutor.execute {
      try {
        val uriStr = params.getString("uri") ?: throw IllegalArgumentException("缺少图片路径")
        val text = (params.getString("text") ?: "").trim()
        if (text.isEmpty()) throw IllegalArgumentException("水印文字不能为空")
        val colorStr = params.getString("color") ?: "#FFFFFF"
        val alphaPercent = params.getDouble("alphaPercent").toFloat()
        val rotationDeg = params.getDouble("rotationDeg").toFloat()
        val scale = params.getDouble("scale").toFloat()
        val density = params.getString("density") ?: "normal"
        val preview = params.getBoolean("preview")

        val src = decodeBitmap(Uri.parse(uriStr), if (preview) PREVIEW_MAX_EDGE else 0)
          ?: throw IllegalStateException("无法解码选中的图片")
        try {
          val outBmp = applyWatermark(
            src = src,
            text = text,
            color = runCatching { Color.parseColor(colorStr) }.getOrDefault(Color.WHITE),
            alphaPercent = alphaPercent,
            rotationDeg = rotationDeg,
            scale = scale,
            blankLines = when (density) {
              "big" -> 2
              "none" -> 0
              else -> 1
            },
          )
          val outFile = writeToolboxJpeg(outBmp, if (preview) "preview_wm.jpg" else "export_wm_${System.currentTimeMillis()}.jpg", if (preview) 85 else 94)
          val map = Arguments.createMap().apply {
            putString("uri", Uri.fromFile(outFile).toString())
            putInt("width", outBmp.width)
            putInt("height", outBmp.height)
          }
          outBmp.recycle()
          promise.resolve(map)
        } finally {
          src.recycle()
        }
      } catch (e: Exception) {
        promise.reject("WM_ERR", e.message ?: "水印渲染失败")
      }
    }
  }

  @ReactMethod
  fun renderStitch(params: ReadableMap, promise: Promise) {
    ioExecutor.execute {
      try {
        val urisArr = params.getArray("uris") ?: throw IllegalArgumentException("缺少图片列表")
        val spacingPx = max(0, params.getInt("spacingPx"))
        val preview = params.getBoolean("preview")
        val uris = ArrayList<Uri>()
        for (i in 0 until urisArr.size()) {
          urisArr.getString(i)?.let { uris.add(Uri.parse(it)) }
        }
        if (uris.isEmpty()) throw IllegalArgumentException("请至少选择一张图片")

        val sizes = uris.map { readImageBounds(it) }.filter { it.first > 0 && it.second > 0 }
        if (sizes.isEmpty()) throw IllegalStateException("无法读取图片尺寸")

        val maxPixels = if (preview) 3_000_000L else MAX_STITCH_PIXELS
        val maxW = sizes.maxOf { it.first }.coerceAtLeast(1)
        val rawTotalH = sizes.sumOf { (w, h) -> max(1, (h.toDouble() * maxW / w).roundToInt()).toLong() }
        val targetW = if (maxW.toLong() * rawTotalH <= maxPixels) {
          maxW
        } else {
          max(1, (maxW * sqrt(maxPixels.toDouble() / (maxW.toDouble() * rawTotalH))).toInt())
        }

        val scaledHeights = sizes.map { (w, h) -> max(1, (h.toDouble() * targetW / w).roundToInt()) }
        val totalH = scaledHeights.sum() + spacingPx * (scaledHeights.size - 1)
        val cfg = if (targetW.toLong() * totalH > RGB565_THRESHOLD_PIXELS) {
          Bitmap.Config.RGB_565
        } else {
          Bitmap.Config.ARGB_8888
        }

        val result = Bitmap.createBitmap(targetW, totalH, cfg)
        val canvas = Canvas(result)
        canvas.drawColor(Color.WHITE)
        val paint = Paint(Paint.FILTER_BITMAP_FLAG)
        var y = 0f
        for (i in uris.indices) {
          val h = scaledHeights[i].toFloat()
          val bmp = decodeBitmap(uris[i], if (preview) PREVIEW_MAX_EDGE else targetW * 2)
          if (bmp != null) {
            canvas.drawBitmap(bmp, null, RectF(0f, y, targetW.toFloat(), y + h), paint)
            bmp.recycle()
          }
          y += h + spacingPx
        }
        val outFile = writeToolboxJpeg(result, if (preview) "preview_stitch.jpg" else "export_stitch_${System.currentTimeMillis()}.jpg", if (preview) 85 else 92)
        val map = Arguments.createMap().apply {
          putString("uri", Uri.fromFile(outFile).toString())
          putInt("width", result.width)
          putInt("height", result.height)
        }
        result.recycle()
        promise.resolve(map)
      } catch (e: Exception) {
        promise.reject("STITCH_ERR", e.message ?: "图片拼接失败")
      }
    }
  }

  @ReactMethod
  fun saveImageToGallery(fileUri: String, toolLabel: String, promise: Promise) {
    ioExecutor.execute {
      try {
        val cleanPath = fileUri.substringBefore('?')
        val srcUri = Uri.parse(cleanPath)
        val srcFile = File(srcUri.path ?: throw IllegalArgumentException("无效文件路径"))
        if (!srcFile.exists()) throw IllegalStateException("临时图片已失效，请重新生成")

        val ts = SimpleDateFormat("yyyyMMdd_HHmmss", Locale.CHINA).format(Date())
        val displayName = "湖工商HubOpen-百宝箱-$toolLabel-$ts.jpg"

        val values = ContentValues().apply {
          put(MediaStore.Images.Media.DISPLAY_NAME, displayName)
          put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg")
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            put(MediaStore.Images.Media.RELATIVE_PATH, "${Environment.DIRECTORY_PICTURES}/湖工商HubOpen")
            put(MediaStore.Images.Media.IS_PENDING, 1)
          }
        }
        val resolver = reactCtx.contentResolver
        val destUri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values)
          ?: throw IllegalStateException("系统相册拒绝写入")

        resolver.openOutputStream(destUri)?.use { out ->
          srcFile.inputStream().use { inp -> inp.copyTo(out) }
        } ?: throw IllegalStateException("无法打开相册输出流")

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
          val done = ContentValues().apply { put(MediaStore.Images.Media.IS_PENDING, 0) }
          resolver.update(destUri, done, null, null)
        }
        promise.resolve(displayName)
      } catch (e: Exception) {
        promise.reject("SAVE_ERR", e.message ?: "保存相册失败")
      }
    }
  }

  @ReactMethod
  fun shareImage(fileUri: String, title: String, promise: Promise) {
    try {
      val cleanPath = fileUri.substringBefore('?')
      val srcFile = File(Uri.parse(cleanPath).path ?: throw IllegalArgumentException("无效文件路径"))
      if (!srcFile.exists()) throw IllegalStateException("临时图片不存在")
      val authority = "${reactCtx.packageName}.hutb.fileprovider"
      val contentUri = FileProvider.getUriForFile(reactCtx, authority, srcFile)
      val sendIntent = Intent(Intent.ACTION_SEND).apply {
        type = "image/jpeg"
        putExtra(Intent.EXTRA_STREAM, contentUri)
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
      }
      val chooser = Intent.createChooser(sendIntent, title.ifBlank { "分享图片" })
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      reactCtx.startActivity(chooser)
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("SHARE_ERR", e.message ?: "分享失败")
    }
  }

  /* ── 3. 课表桌面小组件 ── */

  @ReactMethod
  fun syncWidgetSnapshot(json: String, promise: Promise) {
    ioExecutor.execute {
      try {
        reactCtx.getSharedPreferences(WIDGET_PREFS, Context.MODE_PRIVATE)
          .edit()
          .putString("snapshot_json", json)
          .apply()
        HutbWidgetUpdater.updateAll(reactCtx)
        promise.resolve(true)
      } catch (_: Exception) {
        promise.resolve(false)
      }
    }
  }

  @ReactMethod
  fun getWidgetCapabilities(promise: Promise) {
    try {
      val awm = AppWidgetManager.getInstance(reactCtx)
      val canPin = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && awm.isRequestPinAppWidgetSupported
      val pm = reactCtx.getSystemService(PowerManager::class.java)
      val ignoringBattery = pm?.isIgnoringBatteryOptimizations(reactCtx.packageName) ?: true

      val counts = Arguments.createMap().apply {
        putInt("schedule", awm.getAppWidgetIds(ComponentName(reactCtx, ScheduleWidgetProvider::class.java)).size)
      }
      val map = Arguments.createMap().apply {
        putBoolean("supported", true)
        putBoolean("canPinWidget", canPin)
        putBoolean("ignoringBatteryOpt", ignoringBattery)
        putMap("counts", counts)
      }
      promise.resolve(map)
    } catch (e: Exception) {
      promise.reject("CAPS_ERR", e.message ?: "读取小组件能力失败")
    }
  }

  @ReactMethod
  fun requestPinWidget(kind: String, promise: Promise) {
    UiThreadUtil.runOnUiThread {
      try {
        val hostCtx: Context = reactCtx.currentActivity ?: reactCtx
        if (kind != "schedule") {
          promise.resolve(pinResult(false, "error", "未知的小组件类型"))
          return@runOnUiThread
        }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
          promise.resolve(pinResult(false, "unsupported", "当前 Android 版本低于 8.0，请长按桌面手动添加"))
          return@runOnUiThread
        }
        val awm = AppWidgetManager.getInstance(hostCtx)
        if (!awm.isRequestPinAppWidgetSupported) {
          promise.resolve(pinResult(false, "unsupported", "当前桌面不支持应用内一键添加，请长按桌面空白处添加"))
          return@runOnUiThread
        }
        if (isMiuiShortcutPermissionDenied(hostCtx)) {
          promise.resolve(
            pinResult(
              false,
              "permission_denied",
              "系统禁止了「桌面快捷方式」权限，开启后即可一键添加到桌面",
            ),
          )
          return@runOnUiThread
        }
        val extras = runCatching {
          Bundle().apply {
            putParcelable(
              AppWidgetManager.EXTRA_APPWIDGET_PREVIEW,
              HutbWidgetUpdater.buildPreviewRemoteViews(hostCtx),
            )
          }
        }.getOrNull()
        val ok = awm.requestPinAppWidget(ComponentName(hostCtx, ScheduleWidgetProvider::class.java), extras, null)
        if (ok) {
          promise.resolve(pinResult(true, "requested", "已拉起系统添加框"))
        } else {
          promise.resolve(pinResult(false, "unsupported", "当前桌面拒绝了一键添加，请长按桌面空白处手动添加"))
        }
      } catch (e: Exception) {
        promise.resolve(pinResult(false, "error", e.message ?: "拉起小组件添加失败"))
      }
    }
  }

  @ReactMethod
  fun openShortcutPermissionSettings(promise: Promise) {
    UiThreadUtil.runOnUiThread {
      val pkg = reactCtx.packageName
      val candidates = listOf(
        Intent("miui.intent.action.APP_PERM_EDITOR").apply {
          setClassName("com.miui.securitycenter", "com.miui.permcenter.permissions.PermissionsEditorActivity")
          putExtra("extra_pkgname", pkg)
          addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        },
        Intent("miui.intent.action.APP_PERM_EDITOR").apply {
          putExtra("extra_pkgname", pkg)
          addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        },
        Intent().apply {
          setClassName("com.coloros.safecenter", "com.coloros.safecenter.permission.PermissionAppAllPermissionActivity")
          putExtra("packageName", pkg)
          addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        },
        Intent().apply {
          setClassName("com.vivo.permissionmanager", "com.vivo.permissionmanager.activity.SoftPermissionDetailActivity")
          putExtra("packagename", pkg)
          addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        },
        Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
          data = Uri.parse("package:$pkg")
          addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        },
      )
      for (intent in candidates) {
        if (tryStartActivity(intent)) {
          promise.resolve(true)
          return@runOnUiThread
        }
      }
      promise.resolve(false)
    }
  }

  private fun pinResult(ok: Boolean, reason: String, message: String) = Arguments.createMap().apply {
    putBoolean("ok", ok)
    putString("reason", reason)
    putString("message", message)
  }

  private fun isMiuiShortcutPermissionDenied(context: Context): Boolean {
    val brand = "${Build.MANUFACTURER} ${Build.BRAND}".lowercase(Locale.ROOT)
    if (!brand.contains("xiaomi") && !brand.contains("redmi") && !brand.contains("poco")) {
      return false
    }
    return runCatching {
      val ops = context.getSystemService(Context.APP_OPS_SERVICE) as? AppOpsManager ?: return@runCatching false
      val method = AppOpsManager::class.java.getMethod(
        "checkOpNoThrow",
        Int::class.javaPrimitiveType,
        Int::class.javaPrimitiveType,
        String::class.java,
      )
      val mode = method.invoke(ops, 10017, Process.myUid(), context.packageName) as? Int
      mode == AppOpsManager.MODE_IGNORED
    }.getOrDefault(false)
  }

  @ReactMethod
  fun openBatteryOptSettings(promise: Promise) {
    val direct = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS)
      .setData(Uri.parse("package:${reactCtx.packageName}"))
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    if (tryStartActivity(direct)) {
      promise.resolve(true)
      return
    }
    val list = Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    promise.resolve(tryStartActivity(list))
  }

  @ReactMethod
  fun openAutoStartSettings(promise: Promise) {
    val candidates = listOf(
      "com.miui.securitycenter" to "com.miui.permcenter.autostart.AutoStartManagementActivity",
      "com.huawei.systemmanager" to "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity",
      "com.coloros.safecenter" to "com.coloros.safecenter.startupapp.StartupAppListActivity",
      "com.vivo.permissionmanager" to "com.vivo.permissionmanager.activity.BgStartUpManagerActivity",
    )
    for ((pkg, cls) in candidates) {
      val intent = Intent().setClassName(pkg, cls).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      if (tryStartActivity(intent)) {
        promise.resolve(true)
        return
      }
    }
    val details = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS)
      .setData(Uri.parse("package:${reactCtx.packageName}"))
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    promise.resolve(tryStartActivity(details))
  }

  /* ── 内部工具函数 ── */

  private fun tryStartActivity(intent: Intent): Boolean =
    runCatching {
      if (intent.resolveActivity(reactCtx.packageManager) == null) return false
      reactCtx.startActivity(intent)
      true
    }.getOrDefault(false)

  private fun readImageBounds(uri: Uri): Pair<Int, Int> {
    val opts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    reactCtx.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, opts) }
    return opts.outWidth to opts.outHeight
  }

  private fun queryDisplayName(uri: Uri): String {
    return runCatching {
      reactCtx.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
        if (c.moveToFirst()) c.getString(0) else ""
      } ?: ""
    }.getOrDefault("")
  }

  private fun decodeBitmap(uri: Uri, maxEdge: Int): Bitmap? {
    val (w, h) = readImageBounds(uri)
    if (w <= 0 || h <= 0) return null
    var sample = 1
    if (maxEdge > 0) {
      val longest = max(w, h)
      while (longest / (sample * 2) >= maxEdge) {
        sample *= 2
      }
    }
    val opts = BitmapFactory.Options().apply {
      inSampleSize = sample
      inPreferredConfig = Bitmap.Config.ARGB_8888
    }
    return reactCtx.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, opts) }
  }

  private fun applyWatermark(
    src: Bitmap,
    text: String,
    color: Int,
    alphaPercent: Float,
    rotationDeg: Float,
    scale: Float,
    blankLines: Int,
  ): Bitmap {
    val textSize = max(src.width * 0.045f * scale, 14f)
    val paint = TextPaint().apply {
      this.color = color
      this.textSize = textSize
      isAntiAlias = true
      textAlign = Paint.Align.LEFT
    }
    val pattern = text + "\n".repeat(blankLines.coerceIn(0, 3))
    val wrapWidth = pattern.split('\n')
      .maxOf { paint.measureText(it) }
      .let { ceil(it.toDouble()).toInt() }
      .coerceAtLeast(1)
    val layout = StaticLayout.Builder
      .obtain(pattern, 0, pattern.length, paint, wrapWidth)
      .setAlignment(Layout.Alignment.ALIGN_NORMAL)
      .setLineSpacing(0f, 1f)
      .build()
    val widest = (0 until layout.lineCount).maxOfOrNull { layout.getLineWidth(it).toDouble() } ?: 1.0
    val tileW = ceil(widest).toInt().coerceAtLeast(1)
    val tileH = ceil(layout.height.toFloat()).toInt().coerceAtLeast(1)
    val tile = Bitmap.createBitmap(tileW, tileH, Bitmap.Config.ARGB_8888)
    layout.draw(Canvas(tile))

    val rotated = rotateWithBounds(tile, rotationDeg)
    if (rotated !== tile) tile.recycle()

    val safeCfg = if (src.config == Bitmap.Config.RGB_565) Bitmap.Config.RGB_565 else Bitmap.Config.ARGB_8888
    val result = Bitmap.createBitmap(src.width, src.height, safeCfg)
    val canvas = Canvas(result)
    canvas.drawBitmap(src, 0f, 0f, null)
    val tilePaint = Paint().apply {
      alpha = (alphaPercent.coerceIn(0f, 100f) * 255f / 100f).roundToInt()
      shader = BitmapShader(rotated, Shader.TileMode.REPEAT, Shader.TileMode.REPEAT)
    }
    canvas.drawRect(0f, 0f, result.width.toFloat(), result.height.toFloat(), tilePaint)
    rotated.recycle()
    return result
  }

  private fun rotateWithBounds(tile: Bitmap, rotationDeg: Float): Bitmap {
    if (rotationDeg % 360f == 0f) return tile
    val rad = Math.toRadians(rotationDeg.toDouble())
    val cosA = abs(cos(rad)).toFloat()
    val sinA = abs(sin(rad)).toFloat()
    val w = tile.width.toFloat()
    val h = tile.height.toFloat()
    val ew = ceil(w * cosA + h * sinA).toInt().coerceAtLeast(1)
    val eh = ceil(h * cosA + w * sinA).toInt().coerceAtLeast(1)
    val out = Bitmap.createBitmap(ew, eh, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(out)
    canvas.rotate(rotationDeg, ew / 2f, eh / 2f)
    canvas.drawBitmap(tile, (ew - w) / 2f, (eh - h) / 2f, null)
    return out
  }

  /** 一键直达完整原生嵌入式开源 Agora AI 对话界面（https://github.com/newo-ether/Agora，GPL-3.0） */
  @ReactMethod
  fun openAgoraActivity(promise: Promise) {
    UiThreadUtil.runOnUiThread {
      try {
        val cls = Class.forName("com.newoether.agora.MainActivity")
        val act = reactCtx.currentActivity
        val intent = if (act != null) {
          Intent(act, cls)
        } else {
          Intent(reactCtx, cls).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        if (act != null) {
          act.startActivity(intent)
        } else {
          reactCtx.startActivity(intent)
        }
        promise.resolve(true)
      } catch (t: Throwable) {
        promise.reject("E_AGORA_LAUNCH", t.message ?: "无法打开 HUTB AI", t)
      }
    }
  }

  private fun writeToolboxJpeg(bmp: Bitmap, filename: String, quality: Int): File {
    val dir = File(reactCtx.cacheDir, "toolbox_share").apply { mkdirs() }
    dir.listFiles()?.filter { it.name.startsWith("export_") }
      ?.sortedByDescending { it.lastModified() }
      ?.drop(6)
      ?.forEach { runCatching { it.delete() } }
    val outFile = File(dir, filename)
    FileOutputStream(outFile).use { fos ->
      bmp.compress(Bitmap.CompressFormat.JPEG, quality, fos)
    }
    return outFile
  }
}
