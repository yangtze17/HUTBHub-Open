package com.meoo.hutbhub.open.glass

import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.ViewGroupManager
import com.facebook.react.uimanager.annotations.ReactProp

/**
 * 注册同级背景采集容器 `HUTBBackdropSource`，供同级 `HUTBLiquidGlass` 安全采样。
 */
class HutbBackdropSourceViewManager : ViewGroupManager<HutbBackdropSourceView>() {

  companion object {
    const val REACT_CLASS = "HUTBBackdropSource"
  }

  override fun getName(): String = REACT_CLASS

  override fun createViewInstance(reactContext: ThemedReactContext): HutbBackdropSourceView {
    return HutbBackdropSourceView(reactContext)
  }

  @ReactProp(name = "sourceId")
  fun setSourceId(view: HutbBackdropSourceView, sourceId: String?) {
    view.setSourceId(sourceId)
  }
}
