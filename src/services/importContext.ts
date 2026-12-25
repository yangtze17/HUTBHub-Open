import { createContext, useContext } from 'react';
import type { ImportProgress, ImportTaskKind, ServiceIssue } from '@/types';

/**
 * 导入编排契约：页面只调用 start()，WebView 页（src/app/import.tsx）负责
 * 按 pending 注入抓取脚本、解析、落库，再 advance() 推进队列、finish() 收尾。
 */
export interface ImportController {
  progress: ImportProgress;
  /** 当前正在执行的任务；null = 空闲 */
  pending: ImportTaskKind | null;
  /** 每推进一个任务 +1，WebView 据此重跑一轮流程 */
  step: number;
  start: (kind: ImportTaskKind | 'all') => void;
  advance: () => void;
  finish: (ok: boolean, message?: string) => void;
  /**
   * 放弃本轮编排（清空队列 + active=false）。
   * 导入页卸载时调用：用户中途离开后 progress 若停在 active=true，
   * 四个 tab 的导入按钮会一直 disabled 并写着「导入中…」。
   */
  cancel: () => void;
  /** 上一次失败的结构化归因；成功后清空 */
  lastIssue: ServiceIssue | null;
}

export const ImportContext = createContext<ImportController | null>(null);

export function useImport(): ImportController {
  const ctx = useContext(ImportContext);
  if (!ctx) throw new Error('ImportProvider 未挂载');
  return ctx;
}

export const TASK_LABEL: Record<ImportTaskKind, string> = {
  schedule: '理论课表',
  lab: '实验课表',
  scores: '课程成绩',
  exams: '考试安排',
};

/** 一键导入包含的任务（实验课表依赖学校是否开设，单独入口触发） */
export const ALL_TASKS: ImportTaskKind[] = ['schedule', 'scores', 'exams'];
