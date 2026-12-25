package com.meoo.hutbhub.open.glass

import android.os.Build
import android.view.View
import android.view.ViewParent
import androidx.annotation.RequiresApi
import java.lang.ref.WeakReference
import java.util.concurrent.CopyOnWriteArrayList

/**
 * 同级分离背景源注册表（严格无环 DAG）：
 *  - 每个 `HutbBackdropSourceView` 在自身 `dispatchDraw` 中把子内容录制到独立 `RenderNode` 并注册至此；
 *  - `HutbLiquidGlassView` 按 `sourceId`（如 "ambient" / "tabContent" / "main"）查找最近一个**非祖先、非后代**的同级源；
 *  - 结构层面的双向祖孙校验从数学上杜绝 `RenderNode` 环路崩溃（`libhwui` SIGSEGV）与子视图消失问题。
 */
internal object BackdropRegistry {

  private val sourcesById = HashMap<String, CopyOnWriteArrayList<WeakReference<HutbBackdropSourceView>>>()
  private val listeners = CopyOnWriteArrayList<WeakReference<HutbLiquidGlassView>>()

  @Synchronized
  fun registerSource(sourceId: String, view: HutbBackdropSourceView) {
    val list = sourcesById.getOrPut(sourceId) { CopyOnWriteArrayList() }
    prune(list)
    if (list.none { it.get() === view }) {
      list.add(WeakReference(view))
    }
    notifyConsumers(sourceId)
  }

  @Synchronized
  fun unregisterSource(sourceId: String, view: HutbBackdropSourceView) {
    val list = sourcesById[sourceId] ?: return
    list.removeAll { ref ->
      val v = ref.get()
      v == null || v === view
    }
    if (list.isEmpty()) {
      sourcesById.remove(sourceId)
    }
  }

  fun registerConsumer(view: HutbLiquidGlassView) {
    listeners.removeAll { it.get() == null || it.get() === view }
    listeners.add(WeakReference(view))
  }

  fun unregisterConsumer(view: HutbLiquidGlassView) {
    listeners.removeAll { it.get() == null || it.get() === view }
  }

  fun notifySourceReady(sourceId: String) {
    notifyConsumers(sourceId)
  }

  private fun notifyConsumers(sourceId: String) {
    for (ref in listeners) {
      val v = ref.get() ?: continue
      if (v.isAttachedToWindow && (v.requestedBackdropId() == sourceId || sourceId == "ambient")) {
        v.onBackdropSourceAvailable()
      }
    }
  }

  /**
   * 为指定玻璃视图解析安全的同级背景源：
   *  1. 优先匹配 requestedId；若发现该源是当前视图的祖先或后代（会构成 RenderNode 环路），则硬拦截并自动降级到 "ambient"；
   *  2. 仅返回已挂载、尺寸有效且已录制 DisplayList 的背景源。
   */
  @RequiresApi(Build.VERSION_CODES.S)
  @Synchronized
  fun resolveSafeSource(consumer: HutbLiquidGlassView, requestedId: String): HutbBackdropSourceView? {
    val primary = findDisjointSource(consumer, requestedId)
    if (primary != null) return primary
    if (requestedId != "ambient") {
      return findDisjointSource(consumer, "ambient")
    }
    return null
  }

  @RequiresApi(Build.VERSION_CODES.S)
  private fun findDisjointSource(consumer: HutbLiquidGlassView, sourceId: String): HutbBackdropSourceView? {
    val list = sourcesById[sourceId] ?: return null
    prune(list)
    // 从最新挂载（顶层页面）倒序查找，确保多页栈下始终采样当前活跃页
    for (i in list.size - 1 downTo 0) {
      val src = list[i].get() ?: continue
      if (!src.isAttachedToWindow || !src.isShown) continue
      if (src.width <= 0 || src.height <= 0) continue
      if (!src.hasValidCapture()) continue
      // 双向祖孙环路硬拦截：玻璃绝不能采样自己的祖先，也不能采样自己的后代
      if (isAncestorOf(ancestor = src, child = consumer)) continue
      if (isAncestorOf(ancestor = consumer, child = src)) continue
      return src
    }
    return null
  }

  private fun isAncestorOf(ancestor: View, child: View): Boolean {
    var p: ViewParent? = child.parent
    while (p != null) {
      if (p === ancestor) return true
      p = p.parent
    }
    return false
  }

  private fun prune(list: CopyOnWriteArrayList<WeakReference<HutbBackdropSourceView>>) {
    list.removeAll { it.get() == null }
  }
}
