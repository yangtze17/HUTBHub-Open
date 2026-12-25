package com.meoo.hutbhub.open.express

import android.Manifest
import android.content.Context
import android.content.SharedPreferences
import android.content.pm.PackageManager
import android.net.Uri
import androidx.core.content.ContextCompat
import org.json.JSONArray
import org.json.JSONObject

/**
 * 本地短信取件码提取器：
 *  - 仅在用户主动点击扫描且授予 READ_SMS 权限时读取近 3 天收件箱短信；
 *  - 严格排除各类登录/校验验证码，仅匹配取件码/提货码/分段柜机格式；
 *  - 全部数据仅存本机私有 SharedPreferences，不上传云端。
 */
internal object ExpressSmsScanner {

  data class SmsPickup(
    val id: String,
    val code: String,
    val carrier: String,
    val station: String,
    val content: String,
    val receivedAt: Long,
  ) {
    fun toJson(): JSONObject = JSONObject().apply {
      put("id", id)
      put("code", code)
      put("carrier", carrier)
      put("station", station)
      put("content", content)
      put("receivedAt", receivedAt)
    }
  }

  private const val PREFS = "hutb_express_sms_pickups"
  private const val KEY_ITEMS = "items"
  private const val KEY_PICKED = "picked_ids"
  private const val DAYS = 7

  private val carriers = linkedMapOf(
    "顺丰" to "顺丰速运",
    "圆通" to "圆通速递",
    "中通" to "中通快递",
    "申通" to "申通快递",
    "韵达" to "韵达快递",
    "百世" to "百世快递",
    "极兔" to "极兔速递",
    "邮政" to "中国邮政",
    "EMS" to "EMS",
    "京东" to "京东物流",
    "菜鸟" to "菜鸟驿站",
    "丰巢" to "丰巢",
    "德邦" to "德邦快递",
    "宅急送" to "宅急送",
  )

  private val guidedRegex = Regex("(?:取件码|提货码|凭码|出货码)[^0-9A-Za-z]{0,6}([0-9A-Za-z][0-9A-Za-z\\-]{1,11})")
  private val dashedNumRegex = Regex("\\b(\\d{1,2}-\\d{1,3}-\\d{2,6})\\b")
  private val letterCodeRegex = Regex("\\b([A-Z]-?\\d{2,3}-?\\d{2,6})\\b")
  private val stationRegex = Regex("((?:[\\u4e00-\\u9fa5]{2,12}(?:驿站|快递点|代收点|便利店|智能柜))|菜鸟驿站|快递驿站|妈妈驿站|丰巢智能柜)")
  private val leadingSigRegex = Regex("^【[^】]{1,20}】")
  private val stationPrefixRegex = Regex("^.*(?:已到达|已到|到达|已存入|存入|送达|放至|位于|至)")
  private val ignoreKeywords = listOf("验证码", "校验码", "验证如下", "动态码")

  fun hasPermission(context: Context): Boolean =
    ContextCompat.checkSelfPermission(context, Manifest.permission.READ_SMS) == PackageManager.PERMISSION_GRANTED

  fun scanAndMerge(context: Context): Int {
    if (!hasPermission(context)) throw SecurityException("缺少短信读取权限")
    val start = System.currentTimeMillis() - DAYS * 24L * 3600_000L
    val found = querySms(context, start)
      .mapNotNull { (body, date) -> extract(body, date) }
      .associateBy { it.id }
    val prefs = context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    val existing = loadItems(prefs)
    val merged = (existing.associateBy { it.id } + found).values.sortedByDescending { it.receivedAt }
    val added = (merged.size - existing.size).coerceAtLeast(0)
    prefs.edit().putString(KEY_ITEMS, serialize(merged)).apply()
    return added
  }

  fun loadAll(context: Context): List<SmsPickup> =
    loadItems(context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE))

  fun pickedIds(context: Context): Set<String> =
    context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
      .getStringSet(KEY_PICKED, emptySet()).orEmpty()

  fun markPicked(context: Context, id: String) {
    val prefs = context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    val current = prefs.getStringSet(KEY_PICKED, emptySet()).orEmpty().toMutableSet()
    current.add(id)
    prefs.edit().putStringSet(KEY_PICKED, current).apply()
  }

  fun delete(context: Context, id: String) {
    val prefs = context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    val rest = loadItems(prefs).filterNot { it.id == id }
    prefs.edit().putString(KEY_ITEMS, serialize(rest)).apply()
  }

  fun toJsonArray(items: List<SmsPickup>): JSONArray = JSONArray().apply {
    items.forEach { put(it.toJson()) }
  }

  fun extract(body: String, date: Long): SmsPickup? {
    if (body.length > 500) return null
    if (ignoreKeywords.any { body.contains(it) }) return null
    val text = body.replace('\n', ' ')
    val guidedMatch = guidedRegex.find(text)?.groupValues?.get(1)
    val code = guidedMatch
      ?: dashedNumRegex.find(text)?.groupValues?.get(1)
      ?: letterCodeRegex.find(text)?.groupValues?.get(1)
      ?: return null
    if (guidedMatch == null && !code.contains('-')) return null

    val carrier = carriers.entries.firstOrNull { text.contains(it.key) }?.value ?: ""
    val bodyNoSig = leadingSigRegex.replaceFirst(text, "")
    val rawStation = stationRegex.find(bodyNoSig)?.groupValues?.get(1)
      ?: stationRegex.find(text)?.groupValues?.get(1)
      ?: ""
    val station = stationPrefixRegex.replaceFirst(rawStation, "")
    val id = "$code|$station|${date / 86_400_000L}"
    return SmsPickup(id, code, carrier, station, text.take(120), date)
  }

  private fun querySms(context: Context, startAt: Long): List<Pair<String, Long>> {
    val list = mutableListOf<Pair<String, Long>>()
    context.contentResolver.query(
      Uri.parse("content://sms/inbox"),
      arrayOf("body", "date"),
      "date > ?",
      arrayOf(startAt.toString()),
      "date DESC",
    )?.use { cur ->
      while (cur.moveToNext()) {
        val body = cur.getString(0) ?: continue
        val date = cur.getLong(1)
        list += body to date
      }
    }
    return list
  }

  private fun loadItems(prefs: SharedPreferences): List<SmsPickup> {
    val raw = prefs.getString(KEY_ITEMS, null) ?: return emptyList()
    return raw.split("\u0001").filter { it.isNotBlank() }.mapNotNull { line ->
      val p = line.split("\u0002")
      if (p.size < 6) return@mapNotNull null
      SmsPickup(p[0], p[1], p[2], p[3], p[4], p[5].toLongOrNull() ?: 0L)
    }
  }

  private fun serialize(items: List<SmsPickup>): String =
    items.joinToString("\u0001") {
      listOf(it.id, it.code, it.carrier, it.station, it.content, it.receivedAt).joinToString("\u0002")
    }
}
