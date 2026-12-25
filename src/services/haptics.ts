import { triggerNativeHaptic, type HapticKind } from './nativeBridge';

/**
 * 全局触感反馈统一收口（对齐原项目 JUWPHub `ui/common/Haptics.kt` 四档语义与防连震纪律）：
 *  - `hapticTap`：普通轻点确认（课程块、开关切换、主题按钮）；
 *  - `hapticTick`：极轻刻度感（底部导航切页、胶囊分段滑动、切周次、抽屉开合）；
 *  - `hapticLongPress`：沉稳重按反馈（长按侧边栏功能固定到主页、长按主页磁贴、长按课表加课）；
 *  - `hapticSuccess`：操作达成确认（固定到主页生效、调课/停课保存、撤销还原成功）。
 *
 * 内置 28ms 同手势去重闸门，严格遵循「同一次交互只震一次、失败报错不震」。
 */
let lastHapticAt = 0;

function fire(kind: HapticKind): void {
  const now = Date.now();
  // longPress / success 优先级高于同帧轻点，允许覆盖刚触发的 tick/tap
  if (kind !== 'longPress' && kind !== 'success' && now - lastHapticAt < 28) {
    return;
  }
  lastHapticAt = now;
  triggerNativeHaptic(kind);
}

export function hapticTap(): void {
  fire('tap');
}

export function hapticTick(): void {
  fire('tick');
}

export function hapticLongPress(): void {
  fire('longPress');
}

export function hapticSuccess(): void {
  fire('success');
}

export function hapticWarning(): void {
  fire('warning');
}
