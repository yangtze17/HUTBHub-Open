package com.meoo.hutbhub.open.nativebridge

import com.facebook.react.BaseReactPackage
import com.facebook.react.bridge.ModuleSpec
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.module.model.ReactModuleInfo
import com.facebook.react.module.model.ReactModuleInfoProvider
import com.meoo.hutbhub.open.glass.HutbBackdropSourceViewManager
import com.meoo.hutbhub.open.glass.HutbLiquidGlassViewManager

class HutbNativePackage : BaseReactPackage() {
  override fun getModule(name: String, reactContext: ReactApplicationContext): NativeModule? {
    return if (name == "HUTBNative") HutbNativeModule(reactContext) else null
  }

  override fun getViewManagers(reactContext: ReactApplicationContext): List<ModuleSpec> = listOf(
    ModuleSpec.viewManagerSpec { HutbBackdropSourceViewManager() },
    ModuleSpec.viewManagerSpec { HutbLiquidGlassViewManager() },
  )

  override fun getReactModuleInfoProvider(): ReactModuleInfoProvider = ReactModuleInfoProvider {
    mapOf(
      "HUTBNative" to ReactModuleInfo(
        "HUTBNative",
        HutbNativeModule::class.java.name,
        false, // canOverrideExistingModule
        false, // needsEagerInit
        false, // isCxxModule
        false, // isTurboModule (uses RN 0.85 TurboModuleInterop)
      ),
    )
  }
}
