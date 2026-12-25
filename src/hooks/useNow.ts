import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';

/**
 * 常驻 tab 的「现在」。
 *
 * tabs 不会随日期卸载重挂：把 `new Date()` 直接写在 render 或 useMemo 里、
 * 依赖又只有业务数据时，时间就被冻在首帧那一刻 —— 跨天后「今日课程」还是昨天那批、
 * 周次停在上一周、考试倒计时停在昨天算出来的天数。
 *
 * 这里统一成「进页面校准一次 + 可见期间按 intervalMs 推进」：
 * - 失焦即清定时器，后台不空转，不会几个 tab 各挂一条永不停的 interval；
 * - 回前台重新校准，不指望定时器在被系统挂起后还能补回来；
 * - intervalMs 传 0 表示只要校准、不要推进（纯天级数据用它，省一条定时器）。
 */
export function useNow(intervalMs = 60_000): Date {
  const [now, setNow] = useState(() => new Date());

  useFocusEffect(
    useCallback(() => {
      setNow(new Date());
      if (intervalMs <= 0) return;
      const timer = setInterval(() => setNow(new Date()), intervalMs);
      return () => clearInterval(timer);
    }, [intervalMs]),
  );

  return now;
}
