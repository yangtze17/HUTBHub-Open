import React, { useCallback, useRef, useState } from 'react';
import { useRouter } from 'expo-router';
import type { ImportProgress, ImportTaskKind, ServiceIssue } from '@/types';
import { ALL_TASKS, ImportContext, TASK_LABEL } from '@/services/importContext';
import { classifyImportIssue } from '@/services/issue';

const IDLE: ImportProgress = { active: false, task: null, stage: '', detail: '', done: 0, total: 0 };

export function ImportProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [progress, setProgress] = useState<ImportProgress>(IDLE);
  const [pending, setPending] = useState<ImportTaskKind | null>(null);
  const [step, setStep] = useState(0);
  const [lastIssue, setLastIssue] = useState<ServiceIssue | null>(null);
  const queue = useRef<ImportTaskKind[]>([]);

  const start = useCallback(
    (kind: ImportTaskKind | 'all') => {
      queue.current = kind === 'all' ? [...ALL_TASKS] : [kind];
      const first = queue.current.shift() ?? null;
      setPending(first);
      setStep((s) => s + 1);
      setLastIssue(null);
      setProgress({
        active: true,
        task: first,
        stage: first ? TASK_LABEL[first] : '',
        detail: '打开教务页面，请完成统一身份认证登录',
        done: 0,
        total: kind === 'all' ? ALL_TASKS.length : 1,
      });
      router.push('/import');
    },
    [router],
  );

  const advance = useCallback(() => {
    const next = queue.current.shift() ?? null;
    setStep((s) => s + 1);
    if (!next) {
      setPending(null);
      setProgress((p) => ({ ...p, active: false, task: null, stage: '完成', detail: '全部任务已执行' }));
      return;
    }
    setPending(next);
    setProgress((p) => ({
      ...p,
      active: true,
      task: next,
      stage: TASK_LABEL[next],
      detail: '正在抓取…',
      done: p.done + 1,
    }));
  }, []);

  const finish = useCallback(
    (ok: boolean, message?: string) => {
      setLastIssue(ok ? null : classifyImportIssue(message));
      if (!ok) {
        queue.current = [];
        setPending(null);
        setProgress((p) => ({ ...p, active: false, task: null, detail: message ?? '导入失败' }));
        return;
      }
      advance();
    },
    [advance],
  );

  const cancel = useCallback(() => {
    console.log('[import] 取消本轮编排', { rest: queue.current.slice() });
    queue.current = [];
    setPending(null);
    setStep((s) => s + 1);
    setProgress((p) => ({ ...p, active: false, task: null, stage: '', detail: '' }));
  }, []);

  return (
    <ImportContext.Provider value={{ progress, pending, step, start, advance, finish, cancel, lastIssue }}>
      {children}
    </ImportContext.Provider>
  );
}
