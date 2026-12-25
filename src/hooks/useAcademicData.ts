import { useCallback } from 'react';
import { useFocusEffect } from 'expo-router';
import type { AcademicSnapshot } from '@/types';
import { useAcademicSnapshot } from '@/providers/AcademicProvider';

/**
 * 教务数据统一读取入口（保持原调用签名，页面无需改动）。
 *
 * 数据本体由 `AcademicProvider` 持有，这里只负责「页面重新获得焦点时刷新一次」——
 * 用户在 WebView 里导入落库后返回列表，数据会立即反映；同一份快照被多个 tab 共享，
 * 不再各自跑一遍全量 SQLite 读取。
 */
export function useAcademicData(): AcademicSnapshot {
  const snapshot = useAcademicSnapshot();
  const { refresh } = snapshot;

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  return snapshot;
}
