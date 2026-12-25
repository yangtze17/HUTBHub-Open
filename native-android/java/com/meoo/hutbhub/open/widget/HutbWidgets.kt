package com.meoo.hutbhub.open.widget

import android.app.ActivityOptions
import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.view.View
import android.widget.RemoteViews
import com.meoo.hutbhub.open.MainActivity
import com.meoo.hutbhub.open.R
import com.meoo.hutbhub.open.nativebridge.HutbNativeModule
import org.json.JSONArray
import org.json.JSONObject
import java.util.Calendar

data class LiveWidgetCourse(
  val name: String,
  val room: String,
  val time: String,
  val startMin: Int,
  val endMin: Int,
  val ongoing: Boolean,
)

data class LiveScheduleState(
  val dateWeekLabel: String,
  val weekdayLabel: String,
  val remaining: List<LiveWidgetCourse>,
  val todayTotal: Int,
  val focusStatus: String,
  val focusTitle: String,
  val focusMeta: String,
  val emptyKaomoji: String,
  val emptyMessage: String,
  val nextTransitionMillis: Long,
)

object HutbWidgetUpdater {
  const val ACTION_WIDGET_TICK = "com.meoo.hutbhub.open.ACTION_WIDGET_TICK"
  private const val ALARM_REQ_CODE = 79801

  private val WEEKDAY_CN = arrayOf("周日", "周一", "周二", "周三", "周四", "周五", "周六")

  private val FINISHED_MOODS = listOf(
    "(〃'▽'〃)" to "今天的课都上完啦，好好放松一下吧",
    "(ﾉ>ω<)ﾉ" to "今日课程全部通关啦",
    "(｡･ω･｡)ﾉ♡" to "今天已经没有课啦，自由时间开启",
    "٩(ˊᗜˋ*)و" to "今日课表清空！明天继续加油",
  )

  fun readSnapshot(context: Context): JSONObject {
    val raw = context.getSharedPreferences(HutbNativeModule.WIDGET_PREFS, Context.MODE_PRIVATE)
      .getString("snapshot_json", "") ?: ""
    return runCatching { if (raw.isNotBlank()) JSONObject(raw) else JSONObject() }
      .getOrDefault(JSONObject())
  }

  fun deepLinkPendingIntent(context: Context, deepLink: String, requestCode: Int): PendingIntent {
    val intent = Intent(Intent.ACTION_VIEW, Uri.parse(deepLink), context, MainActivity::class.java).apply {
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
      putExtra(HutbNativeModule.EXTRA_PENDING_ROUTE, deepLink)
    }
    val flags = PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
      val opts = ActivityOptions.makeBasic()
      val allowMode = if (Build.VERSION.SDK_INT >= 36) {
        ActivityOptions.MODE_BACKGROUND_ACTIVITY_START_ALLOW_ALWAYS
      } else {
        ActivityOptions.MODE_BACKGROUND_ACTIVITY_START_ALLOWED
      }
      opts.setPendingIntentCreatorBackgroundActivityStartMode(allowMode)
      PendingIntent.getActivity(context, requestCode, intent, flags, opts.toBundle())
    } else {
      PendingIntent.getActivity(context, requestCode, intent, flags)
    }
  }

  fun computeLiveSchedule(snap: JSONObject, now: Calendar = Calendar.getInstance()): LiveScheduleState {
    val month = now.get(Calendar.MONTH) + 1
    val dayOfMonth = now.get(Calendar.DAY_OF_MONTH)
    val calDow = now.get(Calendar.DAY_OF_WEEK)
    val isoDay = if (calDow == Calendar.SUNDAY) 7 else calDow - 1
    val weekdayLabel = WEEKDAY_CN[calDow - 1]
    val nowMin = now.get(Calendar.HOUR_OF_DAY) * 60 + now.get(Calendar.MINUTE)
    val daySeed = now.get(Calendar.DAY_OF_YEAR)

    val scheduleData = snap.optJSONObject("scheduleData")
    if (scheduleData == null) {
      val emptyK = snap.optString("emptyKaomoji", "(〃'▽'〃)")
      val emptyM = snap.optString("emptyMessage", "今天没有课啦")
      val rawDate = snap.optString("dateLabel", "${month}.${dayOfMonth}")
      val rawWeek = snap.optString("weekLabel", "").replace(" ", "")
      val header = if (rawWeek.isNotBlank()) "${month}.${dayOfMonth} $rawWeek" else rawDate
      return LiveScheduleState(
        dateWeekLabel = header,
        weekdayLabel = weekdayLabel,
        remaining = emptyList(),
        todayTotal = 0,
        focusStatus = snap.optString("focusStatus", "今日无课"),
        focusTitle = snap.optString("focusTitle", emptyM),
        focusMeta = snap.optString("focusMeta", "点击查看本周课表"),
        emptyKaomoji = emptyK,
        emptyMessage = emptyM,
        nextTransitionMillis = nextMidnightMillis(now),
      )
    }

    val termStart = scheduleData.optString("termStart", "")
    val totalWeeks = scheduleData.optInt("totalWeeks", 20).coerceAtLeast(1)
    val showLab = scheduleData.optBoolean("showLabCourses", true)
    val activeWeek = computeWeekOf(now, termStart, totalWeeks)
    val weekText = if (activeWeek > 0) "第${activeWeek}周" else ""
    val dateWeekLabel = if (weekText.isNotEmpty()) "${month}.${dayOfMonth} $weekText" else "${month}.${dayOfMonth}"

    val periodsArr = scheduleData.optJSONArray("periods") ?: JSONArray()
    val periodMap = HashMap<Int, Pair<Pair<Int, Int>, Pair<String, String>>>()
    for (i in 0 until periodsArr.length()) {
      val p = periodsArr.optJSONObject(i) ?: continue
      val idx = p.optInt("index", i + 1)
      val stStr = p.optString("start", "")
      val enStr = p.optString("end", "")
      periodMap[idx] = (parseClockMin(stStr) to parseClockMin(enStr)) to (stStr to enStr)
    }

    val coursesArr = scheduleData.optJSONArray("courses") ?: JSONArray()
    val hasAnyCourse = coursesArr.length() > 0
    val todayAll = ArrayList<LiveWidgetCourse>()

    for (i in 0 until coursesArr.length()) {
      if (termStart.isNotBlank() && activeWeek == 0) break
      val c = coursesArr.optJSONObject(i) ?: continue
      val kind = c.optString("kind", "theory")
      if (!showLab && kind == "lab") continue
      if (c.optInt("day", 0) != isoDay) continue

      val weeksArr = c.optJSONArray("weeks")
      if (termStart.isNotBlank() && activeWeek > 0) {
        if (weeksArr == null || weeksArr.length() == 0) continue
        var inWeek = false
        for (wIdx in 0 until weeksArr.length()) {
          if (weeksArr.optInt(wIdx, -1) == activeWeek) {
            inWeek = true
            break
          }
        }
        if (!inWeek) continue
      }

      val startSec = c.optInt("startSection", 1)
      val endSec = c.optInt("endSection", startSec).coerceAtLeast(startSec)
      val pStart = periodMap[startSec]
      val pEnd = periodMap[endSec]
      val stMin = pStart?.first?.first ?: -1
      val enMin = pEnd?.first?.second ?: -1
      val timeStr = if (pStart != null && pEnd != null && stMin >= 0 && enMin >= 0) {
        "${pStart.second.first}-${pEnd.second.second}"
      } else {
        if (startSec == endSec) "第${startSec}节" else "第${startSec}-${endSec}节"
      }
      val name = c.optString("name", "").trim()
      if (name.isEmpty()) continue
      val room = c.optString("room", "").trim().ifEmpty { "教室待定" }
      val ongoing = stMin >= 0 && enMin > stMin && nowMin in stMin until enMin

      todayAll.add(
        LiveWidgetCourse(
          name = name,
          room = room,
          time = timeStr,
          startMin = stMin,
          endMin = enMin,
          ongoing = ongoing,
        ),
      )
    }

    todayAll.sortWith(compareBy<LiveWidgetCourse>({ if (it.startMin >= 0) it.startMin else 9999 }, { it.name }))

    val remaining = todayAll.filter { it.endMin <= 0 || nowMin < it.endMin }
    val (emptyKaomoji, emptyMessage) = when {
      !hasAnyCourse -> "(｡•̀ᴗ-)✧" to "还没有课表，点此导入"
      todayAll.isEmpty() -> "(〃'▽'〃)" to "今天没有课啦"
      else -> FINISHED_MOODS[daySeed % FINISHED_MOODS.size]
    }

    val first = remaining.firstOrNull()
    val focusStatus = when {
      first != null && first.ongoing -> "上课中"
      first != null -> "下一节课"
      todayAll.isNotEmpty() -> "今日课程已结束"
      else -> "今日无课"
    }
    val focusTitle = first?.name ?: emptyMessage
    val focusMeta = if (first != null) "${first.time} · ${first.room}" else "点击查看本周课表"

    val futureMins = ArrayList<Int>()
    for (c in remaining) {
      if (c.startMin > nowMin) futureMins.add(c.startMin)
      if (c.endMin > nowMin) futureMins.add(c.endMin)
    }
    val nextTransitionMillis = if (futureMins.isNotEmpty()) {
      val nextMin = futureMins.min()
      (now.clone() as Calendar).apply {
        set(Calendar.HOUR_OF_DAY, nextMin / 60)
        set(Calendar.MINUTE, nextMin % 60)
        set(Calendar.SECOND, 5)
        set(Calendar.MILLISECOND, 0)
      }.timeInMillis
    } else {
      nextMidnightMillis(now)
    }

    return LiveScheduleState(
      dateWeekLabel = dateWeekLabel,
      weekdayLabel = weekdayLabel,
      remaining = remaining,
      todayTotal = todayAll.size,
      focusStatus = focusStatus,
      focusTitle = focusTitle,
      focusMeta = focusMeta,
      emptyKaomoji = emptyKaomoji,
      emptyMessage = emptyMessage,
      nextTransitionMillis = nextTransitionMillis,
    )
  }

  private fun parseClockMin(str: String): Int {
    val parts = str.trim().split(":")
    if (parts.size < 2) return -1
    val h = parts[0].toIntOrNull() ?: return -1
    val m = parts[1].toIntOrNull() ?: return -1
    return h * 60 + m
  }

  private fun computeWeekOf(now: Calendar, termStart: String, totalWeeks: Int): Int {
    if (termStart.isBlank()) return 0
    val parts = termStart.trim().split("-")
    if (parts.size != 3) return 0
    val y = parts[0].toIntOrNull() ?: return 0
    val m = parts[1].toIntOrNull() ?: return 0
    val d = parts[2].toIntOrNull() ?: return 0

    val startCal = Calendar.getInstance().apply {
      set(y, m - 1, d, 0, 0, 0)
      set(Calendar.MILLISECOND, 0)
    }
    val startDow = startCal.get(Calendar.DAY_OF_WEEK)
    val startIso = if (startDow == Calendar.SUNDAY) 7 else startDow - 1
    startCal.add(Calendar.DAY_OF_MONTH, -(startIso - 1))

    val todayCal = (now.clone() as Calendar).apply {
      set(Calendar.HOUR_OF_DAY, 0)
      set(Calendar.MINUTE, 0)
      set(Calendar.SECOND, 0)
      set(Calendar.MILLISECOND, 0)
    }
    val diffDays = ((todayCal.timeInMillis - startCal.timeInMillis + 43_200_000L) / 86_400_000L).toInt()
    if (diffDays < 0) return 0
    val week = diffDays / 7 + 1
    return if (week in 1..totalWeeks) week else 0
  }

  private fun nextMidnightMillis(now: Calendar): Long =
    (now.clone() as Calendar).apply {
      add(Calendar.DAY_OF_MONTH, 1)
      set(Calendar.HOUR_OF_DAY, 0)
      set(Calendar.MINUTE, 0)
      set(Calendar.SECOND, 10)
      set(Calendar.MILLISECOND, 0)
    }.timeInMillis

  fun scheduleNextTick(context: Context, triggerAtMillis: Long) {
    val am = context.getSystemService(AlarmManager::class.java) ?: return
    val pi = tickPendingIntent(context)
    val safeTrigger = maxOf(triggerAtMillis, System.currentTimeMillis() + 15_000L)
    runCatching {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        if (am.canScheduleExactAlarms()) {
          am.setExactAndAllowWhileIdle(AlarmManager.RTC, safeTrigger, pi)
        } else {
          am.setAndAllowWhileIdle(AlarmManager.RTC, safeTrigger, pi)
        }
      } else {
        am.setExactAndAllowWhileIdle(AlarmManager.RTC, safeTrigger, pi)
      }
    }
  }

  fun cancelTick(context: Context) {
    val am = context.getSystemService(AlarmManager::class.java) ?: return
    runCatching { am.cancel(tickPendingIntent(context)) }
  }

  private fun tickPendingIntent(context: Context): PendingIntent {
    val intent = Intent(context, ScheduleWidgetProvider::class.java).apply {
      action = ACTION_WIDGET_TICK
    }
    return PendingIntent.getBroadcast(
      context,
      ALARM_REQ_CODE,
      intent,
      PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )
  }

  fun buildScheduleViews(
    context: Context,
    live: LiveScheduleState,
    minWidthDp: Int,
    minHeightDp: Int,
  ): RemoteViews {
    val openSchedule = deepLinkPendingIntent(context, "hutbhub-open://schedule", 101)
    val useListLayout = minWidthDp >= 200 || minHeightDp >= 175

    return if (useListLayout) {
      val maxRows = when {
        minHeightDp >= 240 -> 4
        minHeightDp >= 175 -> 3
        else -> 2
      }
      RemoteViews(context.packageName, R.layout.widget_schedule_list).apply {
        setTextViewText(R.id.w_brand, "湖工商Hub Open")
        setTextViewText(R.id.w_header, live.dateWeekLabel)
        setTextViewText(R.id.w_weekday, live.weekdayLabel)

        val rows = listOf(
          Quad(R.id.w_row1, R.id.w_row1_title, R.id.w_row1_meta, R.id.w_row1_tag),
          Quad(R.id.w_row2, R.id.w_row2_title, R.id.w_row2_meta, R.id.w_row2_tag),
          Quad(R.id.w_row3, R.id.w_row3_title, R.id.w_row3_meta, R.id.w_row3_tag),
          Quad(R.id.w_row4, R.id.w_row4_title, R.id.w_row4_meta, R.id.w_row4_tag),
        )

        if (live.remaining.isEmpty()) {
          setViewVisibility(R.id.w_badge, View.GONE)
          setViewVisibility(R.id.w_empty_box, View.VISIBLE)
          setTextViewText(R.id.w_empty_kaomoji, live.emptyKaomoji)
          setTextViewText(R.id.w_empty, live.emptyMessage)
          rows.forEach { setViewVisibility(it.rowId, View.GONE) }
          setViewVisibility(R.id.w_more, View.GONE)
        } else {
          setViewVisibility(R.id.w_badge, View.VISIBLE)
          setTextViewText(R.id.w_badge, "余 ${live.remaining.size} 节")
          setViewVisibility(R.id.w_empty_box, View.GONE)

          val shownCount = minOf(live.remaining.size, maxRows)
          for (i in rows.indices) {
            val r = rows[i]
            if (i < shownCount) {
              val item = live.remaining[i]
              setViewVisibility(r.rowId, View.VISIBLE)
              setTextViewText(r.titleId, item.name)
              setTextViewText(r.metaId, "${item.time} · ${item.room}")
              setViewVisibility(r.tagId, if (item.ongoing) View.VISIBLE else View.GONE)
            } else {
              setViewVisibility(r.rowId, View.GONE)
            }
          }

          val hidden = live.remaining.size - shownCount
          if (hidden > 0) {
            setViewVisibility(R.id.w_more, View.VISIBLE)
            setTextViewText(R.id.w_more, "还有 $hidden 节未显示")
          } else {
            setViewVisibility(R.id.w_more, View.GONE)
          }
        }
        setOnClickPendingIntent(R.id.w_root, openSchedule)
      }
    } else {
      RemoteViews(context.packageName, R.layout.widget_schedule_compact).apply {
        setTextViewText(R.id.w_header, live.dateWeekLabel)
        setTextViewText(R.id.w_weekday, live.weekdayLabel)
        if (live.remaining.isEmpty()) {
          setViewVisibility(R.id.w_course_box, View.GONE)
          setViewVisibility(R.id.w_empty_box, View.VISIBLE)
          setTextViewText(R.id.w_empty_kaomoji, live.emptyKaomoji)
          setTextViewText(R.id.w_empty, live.emptyMessage)
        } else {
          setViewVisibility(R.id.w_empty_box, View.GONE)
          setViewVisibility(R.id.w_course_box, View.VISIBLE)
          setTextViewText(R.id.w_status, live.focusStatus)
          setTextViewText(R.id.w_title, live.focusTitle)
          setTextViewText(R.id.w_meta, live.focusMeta)
        }
        setOnClickPendingIntent(R.id.w_root, openSchedule)
      }
    }
  }

  private data class Quad(val rowId: Int, val titleId: Int, val metaId: Int, val tagId: Int)

  fun buildPreviewRemoteViews(context: Context): RemoteViews {
    val snap = readSnapshot(context)
    return buildScheduleViews(context, computeLiveSchedule(snap), 250, 140)
  }

  fun updateAll(context: Context) {
    val awm = AppWidgetManager.getInstance(context)
    val ids = awm.getAppWidgetIds(ComponentName(context, ScheduleWidgetProvider::class.java))
    if (ids.isNotEmpty()) {
      runCatching { ScheduleWidgetProvider().onUpdate(context, awm, ids) }
    }
  }
}

/** 湖工商Hub Open · 课表桌面小组件（随时间自动剔除已上完课程 + 精确节点定时唤醒） */
class ScheduleWidgetProvider : AppWidgetProvider() {
  override fun onReceive(context: Context, intent: Intent) {
    super.onReceive(context, intent)
    val action = intent.action ?: return
    if (
      action == HutbWidgetUpdater.ACTION_WIDGET_TICK ||
      action == Intent.ACTION_DATE_CHANGED ||
      action == Intent.ACTION_TIME_CHANGED ||
      action == Intent.ACTION_TIMEZONE_CHANGED
    ) {
      val awm = AppWidgetManager.getInstance(context)
      val ids = awm.getAppWidgetIds(ComponentName(context, ScheduleWidgetProvider::class.java))
      if (ids.isNotEmpty()) {
        onUpdate(context, awm, ids)
      }
    }
  }

  override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
    val snap = HutbWidgetUpdater.readSnapshot(context)
    val live = HutbWidgetUpdater.computeLiveSchedule(snap)
    for (id in appWidgetIds) {
      val opts = appWidgetManager.getAppWidgetOptions(id)
      val minW = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 250)
      val minH = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 110)
      appWidgetManager.updateAppWidget(id, HutbWidgetUpdater.buildScheduleViews(context, live, minW, minH))
    }
    if (appWidgetIds.isNotEmpty()) {
      HutbWidgetUpdater.scheduleNextTick(context, live.nextTransitionMillis)
    }
  }

  override fun onAppWidgetOptionsChanged(
    context: Context,
    appWidgetManager: AppWidgetManager,
    appWidgetId: Int,
    newOptions: Bundle,
  ) {
    val snap = HutbWidgetUpdater.readSnapshot(context)
    val live = HutbWidgetUpdater.computeLiveSchedule(snap)
    val minW = newOptions.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 250)
    val minH = newOptions.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 110)
    appWidgetManager.updateAppWidget(appWidgetId, HutbWidgetUpdater.buildScheduleViews(context, live, minW, minH))
    HutbWidgetUpdater.scheduleNextTick(context, live.nextTransitionMillis)
  }

  override fun onDisabled(context: Context) {
    super.onDisabled(context)
    HutbWidgetUpdater.cancelTick(context)
  }
}
