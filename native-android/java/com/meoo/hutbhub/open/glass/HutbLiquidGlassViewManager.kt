package com.meoo.hutbhub.open.glass

import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.ViewGroupManager
import com.facebook.react.uimanager.annotations.ReactProp

/**
 * 将 `HutbLiquidGlassView` 注册为 React Native 原生组件 `HUTBLiquidGlass`。
 */
class HutbLiquidGlassViewManager : ViewGroupManager<HutbLiquidGlassView>() {

  companion object {
    const val REACT_CLASS = "HUTBLiquidGlass"
  }

  override fun getName(): String = REACT_CLASS

  override fun createViewInstance(reactContext: ThemedReactContext): HutbLiquidGlassView {
    return HutbLiquidGlassView(reactContext)
  }

  @ReactProp(name = "variant")
  fun setVariant(view: HutbLiquidGlassView, variant: String?) {
    view.setVariant(variant)
  }

  @ReactProp(name = "backdrop")
  fun setBackdrop(view: HutbLiquidGlassView, backdrop: String?) {
    view.setBackdropId(backdrop)
  }

  @ReactProp(name = "engineStyle")
  fun setEngineStyle(view: HutbLiquidGlassView, engineStyle: String?) {
    view.setEngineStyle(engineStyle)
  }

  @ReactProp(name = "interactive", defaultBoolean = false)
  fun setInteractive(view: HutbLiquidGlassView, interactive: Boolean) {
    view.setInteractive(interactive)
  }

  @ReactProp(name = "isDark", defaultBoolean = false)
  fun setIsDark(view: HutbLiquidGlassView, isDark: Boolean) {
    view.setDarkMode(isDark)
  }

  @ReactProp(name = "glassEnabled", defaultBoolean = true)
  fun setGlassEnabled(view: HutbLiquidGlassView, enabled: Boolean) {
    view.setGlassEnabled(enabled)
  }

  @ReactProp(name = "cornerRadius", defaultFloat = -1f)
  fun setCornerRadius(view: HutbLiquidGlassView, dp: Float) {
    view.setCornerRadiusDp(dp)
  }

  @ReactProp(name = "topLeftRadius", defaultFloat = -1f)
  fun setTopLeftRadius(view: HutbLiquidGlassView, dp: Float) {
    view.setTopLeftRadiusDp(dp)
  }

  @ReactProp(name = "topRightRadius", defaultFloat = -1f)
  fun setTopRightRadius(view: HutbLiquidGlassView, dp: Float) {
    view.setTopRightRadiusDp(dp)
  }

  @ReactProp(name = "bottomRightRadius", defaultFloat = -1f)
  fun setBottomRightRadius(view: HutbLiquidGlassView, dp: Float) {
    view.setBottomRightRadiusDp(dp)
  }

  @ReactProp(name = "bottomLeftRadius", defaultFloat = -1f)
  fun setBottomLeftRadius(view: HutbLiquidGlassView, dp: Float) {
    view.setBottomLeftRadiusDp(dp)
  }

  @ReactProp(name = "blurRadius", defaultFloat = -1f)
  fun setBlurRadius(view: HutbLiquidGlassView, dp: Float) {
    view.setBlurRadiusDp(dp)
  }

  @ReactProp(name = "refractionHeight", defaultFloat = -1f)
  fun setRefractionHeight(view: HutbLiquidGlassView, dp: Float) {
    view.setRefractionHeightDp(dp)
  }

  @ReactProp(name = "refractionAmount", defaultFloat = -1f)
  fun setRefractionAmount(view: HutbLiquidGlassView, dp: Float) {
    view.setRefractionAmountDp(dp)
  }

  @ReactProp(name = "chromatic", defaultFloat = -1f)
  fun setChromatic(view: HutbLiquidGlassView, value: Float) {
    view.setChromaticStrength(value)
  }

  @ReactProp(name = "tintColor")
  fun setTintColor(view: HutbLiquidGlassView, hex: String?) {
    view.setTintHex(hex)
  }

  @ReactProp(name = "tintOpacity", defaultFloat = -1f)
  fun setTintOpacity(view: HutbLiquidGlassView, value: Float) {
    view.setTintOpacity(value)
  }

  @ReactProp(name = "translucency", defaultFloat = -1f)
  fun setTranslucency(view: HutbLiquidGlassView, value: Float) {
    view.setTranslucency(value)
  }

  @ReactProp(name = "frost", defaultFloat = -1f)
  fun setFrost(view: HutbLiquidGlassView, value: Float) {
    view.setFrost(value)
  }

  @ReactProp(name = "fallbackCanvasBg")
  fun setFallbackCanvasBg(view: HutbLiquidGlassView, hex: String?) {
    view.setFallbackCanvasBgHex(hex)
  }
}
