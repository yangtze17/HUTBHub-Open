package com.meoo.hutbhub.open.glass

import android.content.Context
import android.graphics.Canvas
import android.graphics.RenderNode
import android.os.Build
import androidx.annotation.RequiresApi
import com.facebook.react.views.view.ReactViewGroup

/**
 * 同级液态玻璃背景源容器（对齐 Glasmio `layerBackdrop` 语义）：
 *  - 继承 `ReactViewGroup`，零改动保留 Yoga/Fabric 布局、滚动与触控分发；
 *  - 在 API 31+ 硬件加速帧中，将自身子树的 `super.dispatchDraw(rc)` 单次录制进独立 `RenderNode`，
 *    紧接着直接 `canvas.drawRenderNode(node)` 输出到屏幕——**零额外绘制开销、零递归、不修改任何子视图缓存**。
 */
class HutbBackdropSourceView(context: Context) : ReactViewGroup(context) {

  private var sourceId: String = "ambient"
  private var captureNode: RenderNode? = null
  private var firstFrameNotified: Boolean = false

  @Volatile
  internal var captureGeneration: Long = 0L
    private set

  @Volatile
  private var isRecording: Boolean = false

  init {
    setWillNotDraw(false)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      captureNode = RenderNode("HutbBackdropSource")
    }
  }

  fun setSourceId(id: String?) {
    val next = id?.trim()?.ifEmpty { "ambient" } ?: "ambient"
    if (next == sourceId) return
    if (isAttachedToWindow) {
      BackdropRegistry.unregisterSource(sourceId, this)
    }
    sourceId = next
    if (isAttachedToWindow) {
      BackdropRegistry.registerSource(sourceId, this)
    }
  }

  @RequiresApi(Build.VERSION_CODES.S)
  internal fun hasValidCapture(): Boolean {
    if (isRecording) return false
    val node = captureNode ?: return false
    return node.hasDisplayList() && width > 0 && height > 0
  }

  @RequiresApi(Build.VERSION_CODES.S)
  internal fun getCaptureNode(): RenderNode? {
    if (isRecording) return null
    val node = captureNode ?: return null
    return if (node.hasDisplayList()) node else null
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    firstFrameNotified = false
    BackdropRegistry.registerSource(sourceId, this)
  }

  override fun onDetachedFromWindow() {
    BackdropRegistry.unregisterSource(sourceId, this)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      captureNode?.discardDisplayList()
    }
    firstFrameNotified = false
    super.onDetachedFromWindow()
  }

  override fun dispatchDraw(canvas: Canvas) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && canvas.isHardwareAccelerated && width > 0 && height > 0) {
      val node = captureNode
      if (node != null) {
        val recorded = runCatching {
          isRecording = true
          node.setPosition(0, 0, width, height)
          val rc = node.beginRecording(width, height)
          try {
            super.dispatchDraw(rc)
          } finally {
            node.endRecording()
            isRecording = false
          }
          canvas.drawRenderNode(node)
          true
        }.getOrElse {
          isRecording = false
          false
        }

        if (recorded) {
          captureGeneration += 1L
          if (!firstFrameNotified) {
            firstFrameNotified = true
            post { BackdropRegistry.notifySourceReady(sourceId) }
          }
          return
        }
      }
    }
    super.dispatchDraw(canvas)
  }
}
