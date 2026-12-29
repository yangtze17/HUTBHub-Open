import React, { useCallback, useEffect, useRef, useState, useMemo } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import WebView, { type WebViewMessageEvent } from 'react-native-webview';
import type { Course, ImportTaskKind, ScheduleExtract, ScoreRecord } from '@/types';
import {
  JwUrls,
  LAB_EXTRACT_JS,
  PAGE_HEALTH_JS,
  SCHEDULE_EXTRACT_JS,
  SESSION_PROBE_JS,
  VIEWPORT_FIX_JS,
  bridgeJs,
  calendarFetchPostJs,
  examFetchJs,
  openMenuScheduleJs,
  profileFetchPostJs,
  scoreFetchJs,
  READ_RESULT_JS,
  isOnJw,
  safeTerm,
} from '@/config/jw';
import { SCHOOL } from '@/config/school';
import {
  normalizeTerm,
  parseExamPage,
  parseScorePage,
  parseStudentCard,
  parseTeachingCalendarHtml,
  splitImportedScheduleCourses,
  toCourse,
} from '@/services/parsers';
import { getCourses, replaceCourses, replaceExams, replaceScores, saveProfile, setSetting } from '@/services/store';
import { resolveTermStart } from '@/services/academic';
import { TASK_LABEL, useImport } from '@/services/importContext';
import { useAcademicSnapshot } from '@/providers/AcademicProvider';
import { font, radius, spacing, type ThemeColors } from '@/theme';
import { useTheme } from '@/providers/ThemeProvider';
import { Icon } from '@/components/Icon';
import { LiquidGlass } from '@/components/LiquidGlass';
import { SpringPressable, TelegramHeader, TelegramSubPage } from '@/components/Motion';
import { hapticSuccess, hapticTap, hapticWarning } from '@/services/haptics';

/**
 * 固定 UA。
 *
 * Android WebView 的默认 UA 带 `; wv` 标记，部分统一身份认证平台（含 lupos 系）
 * 会据此判定为「内嵌浏览器」，直接返回「请用系统浏览器打开」的空壳页——
 * 在端侧表现就是一片白。这里换成手机 Chrome 的 UA，去掉 wv 段。
 * 教务页是 PC 固定宽度表格，排版靠 VIEWPORT_FIX_JS 补 viewport 兜底，不依赖 UA。
 */
const APP_UA =
  'Mozilla/5.0 (Linux; Android 13; Pixel 6) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';

/**
 * 页面健康探针的三次取样时刻（毫秒，从 onLoadEnd 起算）。
 * 统一身份认证是 Vue SPA，onLoadEnd 只代表 app.js 下载完，接口回来的渲染还得等；
 * 旧实现只在 1600ms 探一次，慢网下会把「正在渲染」误判成白屏并弹遮罩。
 */
const HEALTH_DELAYS = [1200, 2800, 5000];

/** onLoadEnd 迟迟不来时的兜底：超过这个时间就把遮罩撤掉并走自动恢复 */
const LOAD_GUARD_MS = 12000;

/** 自动恢复的最大次数：第 1 次原地 reload，第 2 次换教务入口，两次后交回用户 */
const MAX_RECOVER = 2;

/**
 * 课表 DOM 注入解析的回传兜底时间。
 * `bridgeJs('extract', ...)` 依赖页面 JS 活着才能 postMessage 回来；
 * 页面正在跳转、被弹回登录页、或渲染进程刚被回收时注入会被丢掉，回传永远不来。
 * 那一刻 `busy` 会一直是 true，而「开始抓取」按钮在 busy 时是禁用的 ——
 * 用户看到的就是「转圈不停、按钮点不动」，只能杀掉页面。
 */
const EXTRACT_GUARD_MS = 15000;
/** DOM 兜底前若需要先切到课表页，等页面渲染的时长 */
const DOM_NAV_DELAY_MS = 2500;
/**
 * DOM 兜底的重试次数与间隔。
 *
 * 旧实现是「切到课表页 → 等 2.5 秒 → 注入一次」，注入时页面若还没渲染完（弱网、教务慢），
 * `cells` 就是 0 → 直接判失败「个人课表页没有表格」。而用户此时看到的页面其实是对的，
 * 只是解析早了一步 —— 端侧表现就是「明明打开的是课表页，还说没表格，再点一次又好了」。
 * 现在同一轮里最多补 3 次（每次 1.6 秒），全部为空才落到失败提示。
 */
const DOM_MAX_RETRY = 3;
const DOM_RETRY_MS = 1600;

/** 成绩接口单页条数：必须与 config/jw.ts 里 scoreFetchJs 的 pageSize 一致 */
const SCORE_PAGE_SIZE = 200;

/** 成绩最多翻这么多页，防止教务 count 异常时一直往下翻 */
const SCORE_MAX_PAGES = 6;

const IMPORT_PHASE_LABELS = ['会话验证', '打开页面', '解析课表', '写入本机'] as const;

interface ImportOverlayState {
  visible: boolean;
  minimized: boolean;
  status: 'running' | 'success' | 'error';
  phaseIndex: 0 | 1 | 2 | 3;
  percent: number;
  /** 允许轻微自动平滑递增的上限（避免等待教务回传时进度条静止造成卡死错觉） */
  trickleCap: number;
  title: string;
  subtitle: string;
  summary: string;
  extraSynced: string[];
  errorMsg: string;
  taskKind: ImportTaskKind | null;
}

const INITIAL_OVERLAY: ImportOverlayState = {
  visible: false,
  minimized: false,
  status: 'running',
  phaseIndex: 0,
  percent: 0,
  trickleCap: 0,
  title: '正在同步教务数据',
  subtitle: '正在准备导入环境…',
  summary: '',
  extraSynced: [],
  errorMsg: '',
  taskKind: null,
};

/**
 * 教务导入页。
 *
 * 为什么走 WebView 而不是直接 fetch：湖工商学生账号被教务明确拒绝直登
 * （/jsxsd/xk/LoginToXk 对学号返回「学生登录请通过统一身份认证地址」），
 * 必须经 cas.hutb.edu.cn 的 lupos 统一认证，且登录页带验证码。
 * 因此由用户在 WebView 内亲手完成认证，会话 cookie 留在 WebView 里，
 * 再用同源 fetch / DOM 注入把数据取回来——与 JUWPHub 同一策略。
 *
 * v2.0.8：新增实时进度条弹窗（`ImportProgressOverlay`），登录后自动跳转并抓取时
 * 以流畅 120fps 原生驱动进度条、四步状态流与实时日志卡片直观呈现导入进度，
 * 支持随时收起查看底层网页，导入完成后一键直达课表查看结果。
 */

export default function ImportScreen() {
  const { colors, isDark, isLiquidGlass } = useTheme();
  const styles = useMemo(() => makeStyles(colors, isDark), [colors, isDark]);
  const router = useRouter();
  const { pending, step, finish, progress, cancel } = useImport();
  const { refresh: refreshAcademic } = useAcademicSnapshot();
  const webview = useRef<WebView | null>(null);
  const [url, setUrl] = useState<string>(JwUrls.CAS_LOGIN);
  /** 与 url 同步的实际地址：白屏时页面 JS 可能根本没跑起来，注入不生效，只能改 source */
  const urlRef = useRef<string>(JwUrls.CAS_LOGIN);
  const [loggedIn, setLoggedIn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<string[]>([]);
  const [blank, setBlank] = useState(false);
  const [loadError, setLoadError] = useState('');
  /** 自己管加载遮罩：不用 startInLoadingState，避免 Android 重定向后遮罩卡住不消失 */
  const [pageLoading, setPageLoading] = useState(true);
  const [overlay, setOverlay] = useState<ImportOverlayState>(INITIAL_OVERLAY);

  const poller = useRef<ReturnType<typeof setInterval> | null>(null);
  const healthTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loadGuard = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** 已用掉的自动恢复次数；某轮探针真的渲染出内容就清零 */
  const recoverRef = useRef(0);
  /** DOM 兜底前「切到课表页 → 延时再解析」的定时器，卸载时要清掉 */
  const domRetryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** 当前进行到第几轮健康探针（1..HEALTH_DELAYS.length） */
  const healthRound = useRef(0);
  /** 当前主框架地址：自动抓取前要确认页面确实停在目标任务页，避免在认证页/主页上瞎注入 */
  const urlNow = useRef('');
  /** 是否正等待一次显式导航完成：防止 gotoTarget() 同步改完 urlNow 后立刻在旧页面上注入抓取 */
  const navigatingRef = useRef(false);
  /** 已自动执行过抓取的 step：一键导入每推进一个任务都要接着抓，不能停在那里等用户手动点 */
  const lastRunStep = useRef(-1);
  /** 课表注入解析的回传兜底定时器（回传不来时兜底解除 busy） */
  const extractGuard = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** 课表注入会话号：超时后作废这一轮，迟到的回传不能覆盖用户重试的结果 */
  const extractGen = useRef(0);
  /** 本轮 DOM 兜底已经尝试了几次（0 表示还没试），用于「注入太早」的补偿重试 */
  const domTry = useRef(0);
  const stepRef = useRef(step);
  stepRef.current = step;
  const progressRef = useRef(progress);
  progressRef.current = progress;
  const lastTaskKindRef = useRef<ImportTaskKind | null>(pending);
  if (pending) lastTaskKindRef.current = pending;
  const currentPendingRef = useRef<ImportTaskKind | null>(pending);
  currentPendingRef.current = pending;
  /** 本轮正在执行的任务类型（支持失败后在弹窗内直接重试，不受 finish(false) 清空 pending 影响） */
  const activeTaskRef = useRef<ImportTaskKind | null>(pending);
  if (pending) activeTaskRef.current = pending;

  const append = useCallback((line: string) => {
    setLog((prev) => [`${new Date().toLocaleTimeString('zh-CN', { hour12: false })}  ${line}`, ...prev].slice(0, 8));
  }, []);

  /** 按当前多任务队列（单任务或一键全部）折算 0..99% 总进度 */
  const calcOverallPercent = useCallback((taskFrac: number): number => {
    const total = Math.max(1, progressRef.current.total || 1);
    const done = Math.max(0, Math.min(progressRef.current.done || 0, total - 1));
    const raw = ((done + Math.max(0, Math.min(1, taskFrac))) / total) * 100;
    return Math.max(4, Math.min(99, Math.round(raw)));
  }, []);

  const updateOverlayRunning = useCallback(
    (opts: {
      phaseIndex: 0 | 1 | 2 | 3;
      taskFrac: number;
      capFrac?: number;
      title?: string;
      subtitle: string;
      forceExpand?: boolean;
      taskKind?: ImportTaskKind | null;
    }) => {
      const nextPct = calcOverallPercent(opts.taskFrac);
      const nextCap = calcOverallPercent(opts.capFrac ?? Math.min(0.95, opts.taskFrac + 0.14));
      const kind = opts.taskKind ?? pending ?? lastTaskKindRef.current;
      const taskName = kind ? TASK_LABEL[kind] : '教务数据';
      const total = Math.max(1, progressRef.current.total || 1);
      const done = Math.min(total, (progressRef.current.done || 0) + 1);
      const defaultTitle = total > 1 ? `正在导入${taskName}（${done}/${total}）` : `正在导入${taskName}`;

      setOverlay((prev) => ({
        ...prev,
        visible: true,
        minimized: opts.forceExpand ? false : prev.visible ? prev.minimized : false,
        status: 'running',
        phaseIndex: opts.phaseIndex,
        percent: prev.status === 'running' ? Math.max(prev.percent, nextPct) : nextPct,
        trickleCap: Math.max(nextPct, nextCap),
        title: opts.title ?? defaultTitle,
        subtitle: opts.subtitle,
        errorMsg: '',
        taskKind: kind,
      }));
    },
    [calcOverallPercent, pending],
  );

  const completeTaskAndOverlay = useCallback(
    (ok: boolean, message: string, termNote?: string) => {
      const kind = pending ?? lastTaskKindRef.current;
      const total = Math.max(1, progressRef.current.total || 1);
      const done = progressRef.current.done || 0;
      const isLastInQueue = done + 1 >= total;

      if (!ok) {
        hapticWarning();
        setOverlay((prev) => ({
          ...prev,
          visible: true,
          minimized: false,
          status: 'error',
          title: kind ? `${TASK_LABEL[kind]}导入未完成` : '教务导入未完成',
          subtitle: message || '抓取失败，请检查页面后重试',
          errorMsg: message || '导入失败',
          taskKind: kind,
        }));
        finish(false, message);
        return;
      }

      // 一键导入可能在后续成绩或考试任务中取消。已落库的课表应立即反映在今日与侧栏。
      if (isLastInQueue || kind === 'schedule' || kind === 'lab') void refreshAcademic();
      if (isLastInQueue) {
        hapticSuccess();
        setOverlay((prev) => ({
          ...prev,
          visible: true,
          minimized: false,
          status: 'success',
          phaseIndex: 3,
          percent: 100,
          trickleCap: 100,
          title: kind ? `${TASK_LABEL[kind]}导入完成` : '教务数据导入完成',
          subtitle: termNote ? `已安全写入本机（${termNote}）` : '已安全写入本机数据库',
          summary: message,
          errorMsg: '',
          taskKind: kind,
        }));
      } else {
        // 多任务队列中的中间环节完成：保持弹窗平滑连贯进入下一项任务
        updateOverlayRunning({
          phaseIndex: 3,
          taskFrac: 0.96,
          capFrac: 0.99,
          subtitle: `${message} 已入库，正在衔接下一项任务…`,
          taskKind: kind,
        });
      }
      finish(true, message);
    },
    [finish, pending, refreshAcademic, updateOverlayRunning],
  );

  /** 等待网络/DOM 回传期间温和递增进度，消除「停在某个数字不动像卡死」的焦虑 */
  useEffect(() => {
    if (!overlay.visible || overlay.status !== 'running') return undefined;
    const timer = setInterval(() => {
      setOverlay((prev) => {
        if (!prev.visible || prev.status !== 'running') return prev;
        if (prev.percent >= prev.trickleCap || prev.percent >= 96) return prev;
        return { ...prev, percent: prev.percent + 1 };
      });
    }, 380);
    return () => clearInterval(timer);
  }, [overlay.visible, overlay.status]);

  function stopPoller() {
    if (poller.current) {
      clearInterval(poller.current);
      poller.current = null;
    }
  }

  function stopHealth() {
    if (healthTimer.current) {
      clearTimeout(healthTimer.current);
      healthTimer.current = null;
    }
  }

  function stopLoadGuard() {
    if (loadGuard.current) {
      clearTimeout(loadGuard.current);
      loadGuard.current = null;
    }
  }

  function stopExtractGuard() {
    if (extractGuard.current) {
      clearTimeout(extractGuard.current);
      extractGuard.current = null;
    }
  }

  /**
   * 离开导入页 = 放弃本轮编排。
   *
   * 用户中途返回（返回键 / 切到别的 tab）时页面卸载，但起来的那一轮抓取不会再回传：
   * `busy` 与 `progress.active` 都停在 true，四个 tab 的导入按钮永久 disabled 并写着
   * 「导入中…」，端侧表现就是「课表页点不动导入」。所以卸载时清掉所有定时器并 cancel()。
   */
  useEffect(() => {
    return () => {
      console.log('[import] 离开导入页，结束本轮编排', { pending: pendingRef.current });
      stopPoller();
      stopHealth();
      stopLoadGuard();
      stopExtractGuard();
      if (domRetryTimer.current) clearTimeout(domRetryTimer.current);
      pendingRef.current = null;
      cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cancel]);

  /**
   * 换地址 = 换 WebView 的 source。
   *
   * 白屏自救必须走这条：整页白掉时页面 JS 根本没跑起来，
   * `injectJavaScript` 注入的 location 跳转会被直接丢掉，重试自然永远无效。
   * 而只改 source 不会卸载实例，'software' 渲染层和 CAS 的 Cookie 都还在。
   */
  const loadUrl = useCallback((next: string) => {
    setBlank(false);
    setLoadError('');
    if (urlRef.current === next) {
      // source 相同不会触发新加载，此时 reload 才能真的重新请求
      webview.current?.reload();
      return;
    }
    urlRef.current = next;
    // 主框架地址要同步给 urlNow，同时标记导航进行中，等 onLoadEnd / navigation 完成再自动注入
    urlNow.current = next;
    navigatingRef.current = true;
    console.log('[import] 切换 WebView 地址', next);
    setUrl(next);
  }, []);

  /**
   * 白屏自动恢复。
   */
  const recover = useCallback(
    (reason: string) => {
      const wv = webview.current;
      if (!wv) return;
      const times = recoverRef.current;
      if (times >= MAX_RECOVER) {
        setBlank(true);
        append(`已自动恢复 ${times} 次仍是白屏，可手动重新加载`);
        return;
      }
      recoverRef.current = times + 1;
      setBlank(false);
      if (times === 0) {
        append(`${reason}，自动重新加载（1/${MAX_RECOVER}）`);
        wv.reload();
        return;
      }
      append(`${reason}，改从教务入口重试（2/${MAX_RECOVER}）`);
      loadUrl(JwUrls.JW_ENTRY);
    },
    [append, loadUrl],
  );

  /** onLoadEnd 不回调时（302 链断掉、被认证网关挂住）不能让遮罩一直盖着 */
  const armLoadGuard = useCallback(() => {
    stopLoadGuard();
    loadGuard.current = setTimeout(() => {
      setPageLoading(false);
      recover('页面长时间没有响应');
    }, LOAD_GUARD_MS);
  }, [recover]);

  useEffect(
    () => () => {
      stopPoller();
      stopHealth();
      stopLoadGuard();
      stopExtractGuard();
      if (domRetryTimer.current) clearTimeout(domRetryTimer.current);
    },
    [],
  );

  const targetFor = useCallback((task: string | null): string => {
    if (task === 'schedule') return JwUrls.ALL_SCHEDULE_PAGE;
    // 湖南工商大学教务的单独实验课表页（toXskb.do）默认不加载课程，优先从「全部课表」页导入实验与理论课
    if (task === 'lab') return JwUrls.ALL_SCHEDULE_PAGE;
    return JwUrls.JW_ENTRY;
  }, []);

  const navigateTo = useCallback(
    (next: string, note?: string) => {
      console.log('[import] 工具条换页', { from: urlNow.current, to: next });
      loadUrl(next);
      if (note) append(note);
    },
    [append, loadUrl],
  );

  /** 用户完成登录后，自动跳到当前任务对应的教务页面，并弹出实时进度条弹窗 */
  const gotoTarget = useCallback(() => {
    const next = targetFor(pending);
    const shortName = pending === 'schedule' || pending === 'lab' ? '全部课表页' : `${pending ? TASK_LABEL[pending] : '教务'}页面`;
    if (pending) {
      updateOverlayRunning({
        phaseIndex: 1,
        taskFrac: 0.18,
        capFrac: 0.36,
        subtitle: `已通过统一身份认证，正在打开${shortName}…`,
        forceExpand: true,
        taskKind: pending,
      });
    }
    navigateTo(next, `打开${next.split('/jsxsd')[1] ?? next}`);
  }, [pending, targetFor, navigateTo, updateOverlayRunning]);

  const pollGen = useRef(0);
  const pendingRef = useRef<{ gen: number; onText: (t: string) => void; onError: (m: string) => void } | null>(null);

  /** 轮询 window.__qzJson 回收同源 fetch 结果 */
  const pollResult = useCallback(
    (onText: (text: string) => void, onError: (msg: string) => void) => {
      stopPoller();
      const gen = pollGen.current + 1;
      pollGen.current = gen;
      let ticks = 0;
      poller.current = setInterval(() => {
        ticks += 1;
        if (ticks > 40) {
          stopPoller();
          pendingRef.current = null;
          onError('抓取超时，教务页面可能未加载完成，请重试');
          return;
        }
        webview.current?.injectJavaScript(bridgeJs(`poll:${gen}`, READ_RESULT_JS));
      }, 400);
      pendingRef.current = { gen, onText, onError };
    },
    [],
  );

  const runTask = useCallback(async (overrideTask?: ImportTaskKind) => {
    const wv = webview.current;
    const pending = overrideTask ?? currentPendingRef.current ?? activeTaskRef.current;
    if (!wv || !pending) return;
    activeTaskRef.current = pending;
    lastTaskKindRef.current = pending;
    lastRunStep.current = stepRef.current;
    domTry.current = 0;
    setBusy(true);
    if (pending === 'schedule' || pending === 'lab') {
      const kind: Course['kind'] = pending === 'lab' ? 'lab' : 'theory';
      const label = kind === 'lab' ? '实验课表' : '理论课表';
      const expr = pending === 'lab' ? LAB_EXTRACT_JS : SCHEDULE_EXTRACT_JS;
      const gen = extractGen.current + 1;
      extractGen.current = gen;
      append(`直接解析当前${label}页面（含同源子框架）`);
      updateOverlayRunning({
        phaseIndex: 2,
        taskFrac: 0.46,
        capFrac: 0.72,
        subtitle: `正在扫描当前${label}页面与同源子框架…`,
        taskKind: pending,
      });
      console.log('[import] DOM 主路径注入', { kind, urlNow: urlNow.current });
      wv.injectJavaScript(bridgeJs(`extract:${gen}`, expr));
      stopExtractGuard();
      extractGuard.current = setTimeout(() => {
        extractGuard.current = null;
        extractGen.current += 1;
        setBusy(false);
        const msg = `${label}没有回传，请确认页面已停在该课表页后重试`;
        append(msg);
        completeTaskAndOverlay(false, msg);
      }, EXTRACT_GUARD_MS);
      return;
    }
    if (pending === 'scores') {
      updateOverlayRunning({
        phaseIndex: 2,
        taskFrac: 0.36,
        capFrac: 0.56,
        subtitle: '正在拉取第 1 页成绩记录…',
        taskKind: 'scores',
      });
      const fetchPage = (page: number): Promise<{ text: string; err: string }> =>
        new Promise((resolve) => {
          let settled = false;
          const done = (result: { text: string; err: string }) => {
            if (settled) return;
            settled = true;
            stopPoller();
            pendingRef.current = null;
            resolve(result);
          };
          pollResult(
            (text) => done({ text, err: '' }),
            (msg) => done({ text: '', err: msg }),
          );
          wv.injectJavaScript(scoreFetchJs('', page));
        });

      void (async () => {
        try {
          const first = await fetchPage(1);
          if (!first.text && first.err) throw new Error(first.err);
          const page = parseScorePage(first.text);
          const all: ScoreRecord[] = [...page.rows];
          const total = Number.isFinite(page.count) && page.count > 0 ? page.count : 0;
          const pages = total > all.length
            ? Math.min(Math.ceil(total / SCORE_PAGE_SIZE), SCORE_MAX_PAGES)
            : page.rows.length >= SCORE_PAGE_SIZE
              ? SCORE_MAX_PAGES
              : 1;
          let missed = 0;
          for (let p = 2; p <= pages; p += 1) {
            const frac = 0.42 + ((p - 1) / Math.max(1, pages)) * 0.42;
            updateOverlayRunning({
              phaseIndex: 2,
              taskFrac: frac,
              capFrac: Math.min(0.88, frac + 0.08),
              subtitle: `正在拉取第 ${p} / ${pages} 页成绩（已获取 ${all.length} 条）…`,
              taskKind: 'scores',
            });
            const next = await fetchPage(p);
            if (!next.text) {
              missed += 1;
              continue;
            }
            try {
              all.push(...parseScorePage(next.text).rows);
            } catch {
              missed += 1;
            }
          }
          if (missed > 0) {
            const msg = `成绩有 ${missed} 页没取到（网络超时或会话中断），本次未写入以免覆盖已导入的成绩，请重试`;
            append(msg);
            completeTaskAndOverlay(false, msg);
            return;
          }
          updateOverlayRunning({
            phaseIndex: 3,
            taskFrac: 0.88,
            capFrac: 0.96,
            subtitle: `共解析 ${all.length} 条成绩，正在写入本机数据库…`,
            taskKind: 'scores',
          });
          await replaceScores(all);
          await setSetting('lastImportAt', Date.now());
          append(`成绩导入 ${all.length} 条`);
          completeTaskAndOverlay(true, `成绩 ${all.length} 条`);
        } catch (e) {
          const msg = (e as Error).message;
          append(`成绩解析失败：${msg}`);
          completeTaskAndOverlay(false, msg);
        } finally {
          stopPoller();
          setBusy(false);
        }
      })();
      return;
    }
    if (pending === 'exams') {
      updateOverlayRunning({
        phaseIndex: 2,
        taskFrac: 0.44,
        capFrac: 0.78,
        subtitle: '正在拉取本学期考试安排…',
        taskKind: 'exams',
      });
      let term = '';
      try {
        term = await readStoredTerm();
      } catch (e) {
        setBusy(false);
        completeTaskAndOverlay(false, `读取学期失败：${(e as Error).message}`);
        return;
      }
      wv.injectJavaScript(examFetchJs(term, 1));
      pollResult(
        async (text) => {
          stopPoller();
          try {
            const page = parseExamPage(text, term);
            updateOverlayRunning({
              phaseIndex: 3,
              taskFrac: 0.86,
              capFrac: 0.96,
              subtitle: `已解析 ${page.rows.length} 场考试，正在写入本机…`,
              taskKind: 'exams',
            });
            await replaceExams(term || 'current', page.rows);
            await setSetting('lastImportAt', Date.now());
            append(`考试导入 ${page.rows.length} 条`);
            completeTaskAndOverlay(true, `考试 ${page.rows.length} 条`, term || undefined);
          } catch (e) {
            append(`考试解析失败：${(e as Error).message}`);
            completeTaskAndOverlay(false, (e as Error).message);
          } finally {
            setBusy(false);
          }
        },
        (msg) => {
          setBusy(false);
          append(msg);
          completeTaskAndOverlay(false, msg);
        },
      );
      return;
    }
    setBusy(false);
    completeTaskAndOverlay(false, '未知任务');
  }, [pending, pollResult, completeTaskAndOverlay, append, updateOverlayRunning]);

  const maybeAutoRun = useCallback(() => {
    if (!pending || !loggedIn) return;
    if (navigatingRef.current) return;
    if (lastRunStep.current === stepRef.current) return;
    const want = targetFor(pending);
    if (!isOnJw(urlNow.current)) {
      console.log('[import] 等页面就位', { pending, step: stepRef.current, urlNow: urlNow.current, want });
      return;
    }
    console.log('[import] 自动开始抓取', { pending, step: stepRef.current, urlNow: urlNow.current });
    void runTask();
  }, [pending, loggedIn, targetFor, runTask]);

  const onMessage = useCallback(
    async (e: WebViewMessageEvent) => {
      let msg: { id?: string; payload?: unknown; error?: string; term?: string };
      try {
        msg = JSON.parse(e.nativeEvent.data);
      } catch {
        return;
      }
      if (typeof msg.id === 'string' && msg.id.startsWith('poll')) {
        const gen = Number(msg.id.split(':')[1]);
        if (!Number.isFinite(gen) || gen !== pollGen.current) {
          console.log('[import] 丢弃迟到的轮询回传', { got: msg.id, want: `poll:${pollGen.current}` });
          return;
        }
        const text = typeof msg.payload === 'string' ? msg.payload : '';
        if (!text) return;
        const handler = pendingRef.current;
        stopPoller();
        if (text.startsWith('ERR:')) handler?.onError(text.slice(4));
        else handler?.onText(text);
        return;
      }
      if (msg.id === 'health') {
        try {
          const h = JSON.parse(String(msg.payload)) as {
            textLength?: number;
            rootChildren?: number;
            hasField?: boolean;
          };
          const textLength = h.textLength ?? 0;
          const rootChildren = h.rootChildren ?? -1;
          const rendered = !!h.hasField || textLength > 12 || rootChildren > 0;
          if (rendered) {
            setBlank(false);
            setPageLoading(false);
            recoverRef.current = 0;
          } else if (!loggedIn && healthRound.current >= HEALTH_DELAYS.length) {
            append('页面渲染为空');
            recover('页面渲染为空');
          }
        } catch {
          // 探针返回异常不影响主流程
        }
        return;
      }
      if (msg.id === 'probe') {
        if (msg.payload === 'OK') setLoggedIn(true);
        else if (msg.payload === 'LOGOUT') setLoggedIn(false);
        return;
      }
      if (msg.id === 'profile') {
        const html = typeof msg.payload === 'string' ? msg.payload : '';
        if (html && !html.startsWith('ERR:')) {
          const card = parseStudentCard(html);
          if (card) {
            await saveProfile(card);
            void refreshAcademic();
            const label = `学籍信息（${card.name}）`;
            append(`学籍：${card.name} ${card.className}`);
            setOverlay((prev) =>
              prev.visible
                ? {
                    ...prev,
                    extraSynced: prev.extraSynced.includes(label)
                      ? prev.extraSynced
                      : [...prev.extraSynced, label],
                  }
                : prev,
            );
          }
        }
        return;
      }
      if (msg.id === 'calendar') {
        const html = typeof msg.payload === 'string' ? msg.payload : '';
        const expectedTerm = typeof msg.term === 'string' ? msg.term : '';
        if (html && !html.startsWith('ERR:')) {
          const cal = parseTeachingCalendarHtml(html, expectedTerm);
          if (cal && cal.termStart) {
            const ownerTerm = cal.term || expectedTerm;
            await setSetting('termStart', cal.termStart);
            if (ownerTerm) await setSetting('termStartTerm', ownerTerm);
            if (cal.totalWeeks >= 1) await setSetting('totalWeeks', cal.totalWeeks);
            void refreshAcademic();
            const label = `官方教学周历（${cal.termStart} · 共 ${cal.totalWeeks} 周）`;
            append(`已同步官方教学周历：第 1 周周一 ${cal.termStart}（共 ${cal.totalWeeks} 周）`);
            setOverlay((prev) =>
              prev.visible
                ? {
                    ...prev,
                    extraSynced: prev.extraSynced.includes(label)
                      ? prev.extraSynced
                      : [...prev.extraSynced, label],
                  }
                : prev,
            );
          }
        }
        return;
      }
      if (typeof msg.id === 'string' && msg.id.startsWith('extract')) {
        const gen = Number(msg.id.split(':')[1]);
        if (!Number.isFinite(gen) || gen !== extractGen.current) {
          console.log('[import] 丢弃迟到的课表回传', { got: msg.id, want: `extract:${extractGen.current}` });
          return;
        }
        stopExtractGuard();
        setBusy(false);
        if (msg.error) {
          append(`注入失败：${msg.error}`);
          completeTaskAndOverlay(false, msg.error);
          return;
        }
        let data: ScheduleExtract;
        try {
          data = JSON.parse(String(msg.payload)) as ScheduleExtract;
        } catch {
          completeTaskAndOverlay(false, '注入结果不是合法 JSON');
          return;
        }
        if (!data.ok) {
          completeTaskAndOverlay(false, data.error || '页面结构可能已变');
          return;
        }
        const extractTask = pending ?? activeTaskRef.current;
        if (data.cells === 0) {
          console.log('[import] DOM 注入未找到课表网格', {
            kind: extractTask === 'lab' ? 'lab' : 'theory',
            url: data.url,
            term: data.term,
            items: data.items.length,
            attempt: domTry.current,
            title: data.title,
            frames: data.frames,
          });
          const frameText = (data.frames ?? [])
            .map((f) => `${f.tag}=${f.cells}格/${f.rows}行`)
            .join('，');
          append(`文档扫描：${frameText || '无子框架'}（${data.url ?? '未知地址'}）`);
          if (data.picked) {
            append(`选中表格：${data.picked.tag} ${data.picked.rows}行×${data.picked.cols}列 线索${data.picked.hint}`);
          }
          if (data.sample) {
            console.log('[import] 课表表格样本', data.sample.slice(0, 600));
            append(`表格样本：${data.sample.replace(/\s+/g, ' ').slice(0, 160)}`);
          }
          if (domTry.current < DOM_MAX_RETRY) {
            domTry.current += 1;
            const attempt = domTry.current;
            const expr = extractTask === 'lab' ? LAB_EXTRACT_JS : SCHEDULE_EXTRACT_JS;
            const onEmptyToXskb = /toXskb|syjx/i.test(urlNow.current);
            const onAnySchedule = /xskb_list|kbcx|kb/i.test(urlNow.current) && !onEmptyToXskb;
            const needNav = attempt === 1 && (!onAnySchedule || onEmptyToXskb);
            const retryFrac = 0.50 + attempt * 0.08;
            if (needNav) {
              const reason = onEmptyToXskb
                ? '单独实验课表页无数据，正自动切到「全部课表」页提取…'
                : '正在切到「全部课表」页后重新解析…';
              append(reason);
              updateOverlayRunning({
                phaseIndex: 2,
                taskFrac: retryFrac,
                capFrac: retryFrac + 0.1,
                subtitle: reason,
                taskKind: extractTask,
              });
              navigateTo(JwUrls.ALL_SCHEDULE_PAGE, '切到全部课表页后再解析');
            } else {
              const waitMsg = `教务课表正在渲染中，自动第 ${attempt}/${DOM_MAX_RETRY} 次重试…`;
              append(waitMsg);
              updateOverlayRunning({
                phaseIndex: 2,
                taskFrac: retryFrac,
                capFrac: retryFrac + 0.08,
                subtitle: waitMsg,
                taskKind: extractTask,
              });
            }
            console.log('[import] 课表网格仍为空，稍后重试', {
              attempt,
              max: DOM_MAX_RETRY,
              needNav,
              url: data.url,
              frames: data.frames,
            });
            const gen = extractGen.current + 1;
            extractGen.current = gen;
            stopExtractGuard();
            extractGuard.current = setTimeout(
              () => {
                extractGuard.current = null;
                extractGen.current += 1;
                setBusy(false);
                const msg = '课表页没有回传，请确认页面已停在该课表页后重试';
                append(msg);
                completeTaskAndOverlay(false, msg);
              },
              (needNav ? DOM_NAV_DELAY_MS : DOM_RETRY_MS) + EXTRACT_GUARD_MS,
            );
            if (domRetryTimer.current) clearTimeout(domRetryTimer.current);
            domRetryTimer.current = setTimeout(() => {
              webview.current?.injectJavaScript(bridgeJs(`extract:${gen}`, expr));
            }, needNav ? DOM_NAV_DELAY_MS : DOM_RETRY_MS);
            return;
          }
          append('未找到课表网格，请确认已打开全部课表页');
          completeTaskAndOverlay(
            false,
            extractTask === 'lab'
              ? '当前页没有抓到课表，请点下方「全部课表」或从教务菜单打开全部课表页后再点「开始抓取」'
              : '个人课表页没有表格，请打开全部课表页后再点「开始抓取」',
          );
          return;
        }
        domTry.current = 0;
        console.log('[import] DOM 注入解析结果', {
          cells: data.cells,
          items: data.items.length,
          term: data.term,
          url: data.url,
        });
        const kind: Course['kind'] = extractTask === 'lab' ? 'lab' : 'theory';
        let term = '';
        let summaryLabel = '';
        try {
          updateOverlayRunning({
            phaseIndex: 3,
            taskFrac: 0.80,
            capFrac: 0.94,
            subtitle: `已提取 ${data.items.length} 条课程记录，正在清洗并写入本机…`,
            taskKind: pending,
          });
          const selected = data.terms.find((item) => item.selected);
          const storedTerm = await readStoredTerm();
          term =
            safeTerm(data.term || '') ||
            safeTerm(selected?.value ?? '') ||
            normalizeTerm(data.term || '') ||
            normalizeTerm(selected?.label ?? '') ||
            safeTerm(storedTerm);
          if (!term) {
            const msg = '没能识别课程所属学期，已停止导入，请先在课表页选择学期';
            append(msg);
            completeTaskAndOverlay(false, msg);
            return;
          }
          const parsedList = data.items
            .map((raw) => toCourse(raw, term, kind))
            .filter((c): c is Course => c !== null);
          const failedCount = data.items.length - parsedList.length;
          if (parsedList.length === 0) {
            append(`扫到 ${data.items.length} 条，但周次/节次解析失败`);
            completeTaskAndOverlay(false, '课程解析失败，可能教务改版');
            return;
          }

          const dedicatedLabPage = /toXskb|syjx|实验课表/i.test(`${data.url ?? ''} ${data.title ?? ''}`);
          const existingAll = await getCourses(term);
          const existingTheory = existingAll.filter((c) => c.kind !== 'lab');
          const split = splitImportedScheduleCourses({
            courses: parsedList,
            taskKind: kind,
            dedicatedLabPage,
            existingTheory,
          });

          const savedParts: string[] = [];
          if (dedicatedLabPage) {
            await replaceCourses(term, 'lab', split.lab);
            savedParts.push(`实验课 ${split.lab.length} 门`);
          } else {
            if (split.theory.length > 0 && (kind === 'theory' || existingTheory.length === 0)) {
              await replaceCourses(term, 'theory', split.theory);
              savedParts.push(`理论课 ${split.theory.length} 门`);
            }
            if (split.lab.length > 0) {
              await replaceCourses(term, 'lab', split.lab);
              savedParts.push(`实验课 ${split.lab.length} 门`);
            } else if (kind === 'lab' && split.theory.length > 0 && savedParts.length === 0) {
              await replaceCourses(term, 'theory', split.theory);
              savedParts.push(`全部课表 ${split.theory.length} 门（未见额外标注实验课）`);
            }
          }

          if (term) {
            await setSetting('currentTerm', term);
            await syncCalendarForTerm(term, append);
          }
          await setSetting('lastImportAt', Date.now());
          const skippedNote = failedCount > 0 ? `（另有 ${failedCount} 条缺周次/节次已跳过）` : '';
          summaryLabel = savedParts.join(' + ') || `${parsedList.length} 门课`;
          append(`已导入：${summaryLabel}（${term}）${skippedNote}`);
        } catch (e) {
          const msg = `课表保存失败：${(e as Error).message}`;
          append(msg);
          completeTaskAndOverlay(false, msg);
          return;
        }
        // 顺带异步补学籍卡与官方教学周历（jxzl_query，直接 postMessage 回传），失败静默
        webview.current?.injectJavaScript(profileFetchPostJs());
        webview.current?.injectJavaScript(calendarFetchPostJs(term));
        completeTaskAndOverlay(true, summaryLabel, term);
        return;
      }
      if (msg.id === 'card') {
        const html = typeof msg.payload === 'string' ? msg.payload : '';
        if (html && !html.startsWith('ERR:')) {
          const card = parseStudentCard(html);
          if (card) await saveProfile(card);
        }
      }
    },
    [append, completeTaskAndOverlay, pending, loggedIn, recover, refreshAcademic, updateOverlayRunning, navigateTo],
  );

  // 任务推进时自动切到对应教务页，并就位后自动抓取（一键导入靠它连续跑完）
  useEffect(() => {
    if (pending && loggedIn) {
      gotoTarget();
      maybeAutoRun();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, pending, loggedIn]);

  const checkHealth = useCallback(() => {
    stopHealth();
    healthRound.current = 0;
    const probeAt = (round: number) => {
      if (round >= HEALTH_DELAYS.length) return;
      const delay = HEALTH_DELAYS[round] - (round === 0 ? 0 : HEALTH_DELAYS[round - 1]);
      healthTimer.current = setTimeout(() => {
        healthRound.current = round + 1;
        webview.current?.injectJavaScript(bridgeJs('health', PAGE_HEALTH_JS));
        if (round >= 1) webview.current?.injectJavaScript(bridgeJs('probe', SESSION_PROBE_JS));
        maybeAutoRun();
        probeAt(round + 1);
      }, delay);
    };
    probeAt(0);
  }, [maybeAutoRun]);

  const reload = useCallback(() => {
    setBlank(false);
    setLoadError('');
    recoverRef.current = 0;
    setPageLoading(true);
    armLoadGuard();
    webview.current?.reload();
  }, [armLoadGuard]);

  const handleRetryFromOverlay = useCallback(() => {
    hapticTap();
    const retryKind = pending ?? lastTaskKindRef.current ?? 'schedule';
    updateOverlayRunning({
      phaseIndex: 2,
      taskFrac: 0.40,
      capFrac: 0.72,
      subtitle: '正在重新发起教务页面抓取…',
      forceExpand: true,
      taskKind: retryKind,
    });
    void runTask(retryKind);
  }, [pending, runTask, updateOverlayRunning]);

  const handleOverlayDoneAction = useCallback(() => {
    hapticTap();
    const kind = overlay.taskKind;
    setOverlay((prev) => ({ ...prev, visible: false }));
    if (kind === 'schedule' || kind === 'lab') {
      router.replace('/schedule');
    } else {
      router.back();
    }
  }, [overlay.taskKind, router]);

  if (Platform.OS === 'web') {
    return (
      <TelegramSubPage>
        <SafeAreaView style={styles.safe}>
          <TelegramHeader title="教务数据导入" onBack={() => router.back()} />
          <View style={styles.webNotice}>
            <Icon name="alert" size={26} color={colors.warn} />
            <Text style={styles.webNoticeTitle}>教务网页导入需在 App 内使用</Text>
            <Text style={styles.webNoticeDesc}>
              统一身份认证依赖系统 WebView 保存会话 Cookie，网页预览环境不具备该能力。
              请在 Android 手机上安装本 App 后完成教务导入。
            </Text>
          </View>
        </SafeAreaView>
      </TelegramSubPage>
    );
  }

  return (
    <TelegramSubPage>
      <View style={styles.root}>
        <SafeAreaView edges={['top']}>
          <TelegramHeader title="教务数据导入" onBack={() => router.back()} />
        </SafeAreaView>

        <View style={styles.bar}>
          <View style={styles.barLeft}>
            <View style={[styles.dot, loggedIn ? styles.dotOn : styles.dotOff]} />
            <Text style={styles.barText}>
              {loggedIn ? '教务会话可用' : '请先在下方完成统一身份认证'}
            </Text>
          </View>
          {overlay.visible && overlay.minimized ? (
            <Pressable
              onPress={() => {
                hapticTap();
                setOverlay((prev) => ({ ...prev, minimized: false }));
              }}
              style={styles.miniExpandBtn}
            >
              <Text style={styles.miniExpandText}>
                {overlay.status === 'running'
                  ? `导入中 ${overlay.percent}% · 展开`
                  : overlay.status === 'success'
                    ? '已导入 · 查看'
                    : '导入异常 · 查看'}
              </Text>
            </Pressable>
          ) : (
            busy && <ActivityIndicator size="small" color={colors.primary} />
          )}
        </View>

        {!!loadError && (
          <View style={styles.errorBar}>
            <Icon name="alert" size={16} color={colors.danger} />
            <Text style={styles.errorText} numberOfLines={2}>
              {loadError}
            </Text>
          </View>
        )}

        <View style={styles.webWrap}>
          <WebView
            ref={webview}
            source={{ uri: url }}
            userAgent={APP_UA}
            onMessage={onMessage}
            onLoadStart={() => {
              setPageLoading(true);
              armLoadGuard();
            }}
            onLoadEnd={() => {
              stopLoadGuard();
              navigatingRef.current = false;
              setPageLoading(false);
              webview.current?.injectJavaScript(VIEWPORT_FIX_JS);
              webview.current?.injectJavaScript(bridgeJs('probe', SESSION_PROBE_JS));
              if (loggedIn && pending && isOnJw(urlNow.current)) {
                updateOverlayRunning({
                  phaseIndex: 1,
                  taskFrac: 0.34,
                  capFrac: 0.48,
                  subtitle: '目标页面加载完成，准备自动提取数据…',
                  taskKind: pending,
                });
              }
              checkHealth();
              maybeAutoRun();
            }}
            onError={(e) => {
              stopLoadGuard();
              setPageLoading(false);
              const desc = e.nativeEvent?.description || '页面加载失败';
              setLoadError(desc);
              append(`加载失败：${desc}`);
              recover(`加载失败：${desc}`);
            }}
            onHttpError={(e) => {
              const code = e.nativeEvent?.statusCode ?? 0;
              if (code >= 400) {
                setLoadError(`服务器返回 HTTP ${code}`);
                append(`HTTP ${code}`);
              }
            }}
            onNavigationStateChange={(nav) => {
              if (nav.loading) return;
              navigatingRef.current = false;
              urlNow.current = nav.url;
              maybeAutoRun();
            }}
            onShouldStartLoadWithRequest={(req) => {
              if (!/^(https?:|about:)/i.test(req.url)) {
                Linking.openURL(req.url).catch(() => append('无法打开外部链接'));
                return false;
              }
              return true;
            }}
            onRenderProcessGone={(e) => {
              console.warn('[import] 渲染进程被回收', e.nativeEvent);
              setBlank(true);
              append('渲染进程被系统回收，请点重新加载');
            }}
            onContentProcessDidTerminate={() => {
              console.warn('[import] WebContent 进程终止');
              setBlank(true);
            }}
            androidLayerType="software"
            mixedContentMode="always"
            scalesPageToFit
            textZoom={100}
            setBuiltInZoomControls
            setDisplayZoomControls={false}
            javaScriptEnabled
            domStorageEnabled
            sharedCookiesEnabled
            thirdPartyCookiesEnabled
            cacheEnabled
            mediaPlaybackRequiresUserAction={false}
            setSupportMultipleWindows={false}
            style={styles.web}
          />

          {pageLoading && !blank && !overlay.visible && (
            <View style={styles.loading} pointerEvents="none">
              <ActivityIndicator size="large" color={colors.primary} />
              <Text style={styles.loadingText}>正在打开统一身份认证…</Text>
            </View>
          )}

          {blank && (
            <View style={styles.overlay}>
              <View style={styles.overlayCard}>
                <Icon name="alert" size={22} color={colors.warn} />
                <Text style={styles.overlayTitle}>认证页面没有渲染出来</Text>
                <Text style={styles.overlayDesc}>
                  已自动重试 {MAX_RECOVER} 次仍未渲染，通常是网络中断或认证网关繁忙。
                  点「重新加载」会保留已登录的会话 Cookie 再拉一次；也可以从教务入口重新进认证。
                </Text>
                <View style={styles.overlayActions}>
                  <Pressable onPress={reload} style={[styles.btn, styles.btnPrimary]}>
                    <Text style={[styles.btnText, styles.btnTextPrimary]}>重新加载</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      recoverRef.current = 0;
                      loadUrl(JwUrls.JW_ENTRY);
                      append('从教务入口重新进认证');
                    }}
                    style={[styles.btn, styles.overlayBtn]}
                  >
                    <Text style={styles.btnText}>走教务入口</Text>
                  </Pressable>
                </View>
              </View>
            </View>
          )}

          {/* 收起态顶部悬浮实时进度胶囊（不挡网页，点击即可恢复完整弹窗） */}
          {overlay.visible && overlay.minimized && (
            <ImportMinimizedPill
              overlay={overlay}
              colors={colors}
              isDark={isDark}
              isLiquidGlass={isLiquidGlass}
              onExpand={() => {
                hapticTap();
                setOverlay((prev) => ({ ...prev, minimized: false }));
              }}
            />
          )}
        </View>

        <SafeAreaView edges={['bottom']}>
          <View style={styles.toolbar}>
            <ToolButton label="教务主页" onPress={() => navigateTo(JwUrls.JW_ENTRY)} />
            <ToolButton
              label="全部课表"
              onPress={() => {
                append('打开全部课表页');
                if (isOnJw(urlNow.current)) {
                  webview.current?.injectJavaScript(openMenuScheduleJs('all', JwUrls.ALL_SCHEDULE_PAGE));
                } else {
                  navigateTo(JwUrls.ALL_SCHEDULE_PAGE);
                }
              }}
            />
            <ToolButton
              label="实验课表"
              onPress={() => {
                append('打开实验课表页');
                if (isOnJw(urlNow.current)) {
                  webview.current?.injectJavaScript(openMenuScheduleJs('lab', JwUrls.LAB_SCHEDULE_PAGE));
                } else {
                  navigateTo(JwUrls.LAB_SCHEDULE_PAGE);
                }
              }}
            />
            <ToolButton label="考试安排" onPress={() => navigateTo(JwUrls.EXAM_PAGE)} />
          </View>
          <View style={styles.actions}>
            <SpringPressable onPress={gotoTarget} scaleTo={0.96} style={styles.btn}>
              <Text style={styles.btnText}>
                {pending === 'lab' || pending === 'schedule' ? '已登录 · 跳到全部课表' : `已登录 · 跳到${pending ?? '教务'}页`}
              </Text>
            </SpringPressable>
            <SpringPressable
              onPress={() => {
                const manualKind = pending ?? lastTaskKindRef.current;
                if (!manualKind || busy) return;
                updateOverlayRunning({
                  phaseIndex: 2,
                  taskFrac: 0.42,
                  capFrac: 0.72,
                  subtitle: '正在手动发起当前页面抓取…',
                  forceExpand: true,
                  taskKind: manualKind,
                });
                void runTask(manualKind);
              }}
              disabled={(!pending && !lastTaskKindRef.current) || busy}
              scaleTo={0.96}
              style={[styles.btn, styles.btnPrimary, ((!pending && !lastTaskKindRef.current) || busy) && styles.btnDisabled]}
            >
              <Text style={[styles.btnText, styles.btnTextPrimary]}>开始抓取</Text>
            </SpringPressable>
          </View>
          {log.length > 0 && (
            <View style={styles.log}>
              {log.slice(0, 3).map((line, i) => (
                <Text key={i} style={styles.logText} numberOfLines={1}>
                  {line}
                </Text>
              ))}
            </View>
          )}
          {!!progress.detail && <Text style={styles.hint}>{progress.detail}</Text>}
          <Text style={styles.disclaimer}>
            {SCHOOL.name}教务 · 非官方应用 · 数据仅存本机
          </Text>
        </SafeAreaView>

        {/* 流畅实时导入进度弹窗：纯原生驱动进度条 + 流光扫光 + 四步里程碑 + 实时日志 */}
        <ImportProgressOverlay
          overlay={overlay}
          logs={log}
          colors={colors}
          isDark={isDark}
          isLiquidGlass={isLiquidGlass}
          onMinimize={() => {
            hapticTap();
            setOverlay((prev) => ({ ...prev, minimized: true }));
          }}
          onDismiss={() => {
            hapticTap();
            setOverlay((prev) => ({ ...prev, visible: false }));
          }}
          onDoneAction={handleOverlayDoneAction}
          onRetry={handleRetryFromOverlay}
        />
      </View>
    </TelegramSubPage>
  );
}

/** 收起态悬浮迷你进度条胶囊 */
function ImportMinimizedPill({
  overlay,
  colors,
  isDark,
  isLiquidGlass,
  onExpand,
}: {
  overlay: ImportOverlayState;
  colors: ThemeColors;
  isDark: boolean;
  isLiquidGlass: boolean;
  onExpand: () => void;
}) {
  const accent =
    overlay.status === 'success'
      ? colors.success
      : overlay.status === 'error'
        ? colors.danger
        : colors.primary;

  const pillInner = (
    <View style={overlayStyles.miniRow}>
      {overlay.status === 'running' ? (
        <ActivityIndicator size="small" color={accent} />
      ) : (
        <View style={[overlayStyles.miniIconBadge, { backgroundColor: accent }]}>
          <Icon name={overlay.status === 'success' ? 'check' : 'alert'} size={13} color="#FFFFFF" strokeWidth={2.4} />
        </View>
      )}
      <View style={overlayStyles.miniBody}>
        <Text style={[overlayStyles.miniTitle, { color: colors.ink }]} numberOfLines={1}>
          {overlay.title} · {overlay.percent}%
        </Text>
        <Text style={[overlayStyles.miniSub, { color: colors.muted }]} numberOfLines={1}>
          {overlay.subtitle}
        </Text>
      </View>
      <View style={[overlayStyles.miniChip, { backgroundColor: colors.primarySoft }]}>
        <Text style={[overlayStyles.miniChipText, { color: colors.primary }]}>展开</Text>
      </View>
    </View>
  );

  return (
    <Pressable onPress={onExpand} style={overlayStyles.miniWrap} accessibilityLabel="展开导入进度弹窗">
      {isLiquidGlass ? (
        <LiquidGlass variant="modal" backdrop="ambient" cornerRadius={20} style={overlayStyles.miniGlass}>
          {pillInner}
        </LiquidGlass>
      ) : (
        <View
          style={[
            overlayStyles.miniSolid,
            {
              backgroundColor: isDark ? 'rgba(28, 28, 32, 0.96)' : 'rgba(255, 255, 255, 0.97)',
              borderColor: colors.lineStrong,
            },
          ]}
        >
          {pillInner}
        </View>
      )}
    </Pressable>
  );
}

/**
 * 教务课表抓取流畅实时进度条弹窗（纯原生驱动 120fps）：
 *  - 进度条填充与流光扫光均使用 `useNativeDriver: true` 的 `translateX`，绝不触发 JS 线程每帧重排；
 *  - 居中偏上人体工学摆放，进度百分比、四步状态流、当前说明与实时日志一目了然；
 *  - 支持随时点击「看网页」收起成顶部迷你条，成功/失败后一键查看课表或立即重试。
 */
function ImportProgressOverlay({
  overlay,
  logs,
  colors,
  isDark,
  isLiquidGlass,
  onMinimize,
  onDismiss,
  onDoneAction,
  onRetry,
}: {
  overlay: ImportOverlayState;
  logs: string[];
  colors: ThemeColors;
  isDark: boolean;
  isLiquidGlass: boolean;
  onMinimize: () => void;
  onDismiss: () => void;
  onDoneAction: () => void;
  onRetry: () => void;
}) {
  const showModal = overlay.visible && !overlay.minimized;
  const [rendered, setRendered] = useState(showModal);
  const [trackW, setTrackW] = useState(0);

  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const cardScale = useRef(new Animated.Value(0.93)).current;
  const cardTranslateY = useRef(new Animated.Value(18)).current;
  const barProgress = useRef(new Animated.Value(0)).current;
  const shimmerAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (showModal) {
      setRendered(true);
      Animated.parallel([
        Animated.timing(backdropOpacity, {
          toValue: 1,
          duration: 180,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.spring(cardScale, {
          toValue: 1,
          stiffness: 360,
          damping: 26,
          mass: 0.78,
          useNativeDriver: true,
        }),
        Animated.spring(cardTranslateY, {
          toValue: 0,
          stiffness: 340,
          damping: 26,
          mass: 0.8,
          useNativeDriver: true,
        }),
      ]).start();
    } else if (rendered) {
      Animated.parallel([
        Animated.timing(backdropOpacity, {
          toValue: 0,
          duration: 145,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(cardScale, {
          toValue: 0.94,
          duration: 145,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(cardTranslateY, {
          toValue: 14,
          duration: 145,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start(({ finished }) => {
        if (finished) setRendered(false);
      });
    }
  }, [showModal, rendered, backdropOpacity, cardScale, cardTranslateY]);

  useEffect(() => {
    const target = Math.max(0, Math.min(1, overlay.percent / 100));
    Animated.timing(barProgress, {
      toValue: target,
      duration: overlay.status === 'success' ? 280 : 360,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [barProgress, overlay.percent, overlay.status]);

  useEffect(() => {
    if (!showModal || overlay.status !== 'running') {
      shimmerAnim.stopAnimation();
      return undefined;
    }
    shimmerAnim.setValue(0);
    const loop = Animated.loop(
      Animated.timing(shimmerAnim, {
        toValue: 1,
        duration: 1350,
        easing: Easing.inOut(Easing.quad),
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [shimmerAnim, showModal, overlay.status]);

  const onTrackLayout = useCallback((e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0 && Math.abs(w - trackW) > 1) setTrackW(w);
  }, [trackW]);

  if (!rendered) return null;

  const accent =
    overlay.status === 'success'
      ? colors.success
      : overlay.status === 'error'
        ? colors.danger
        : colors.primary;
  const accentSoft =
    overlay.status === 'success'
      ? colors.successSoft
      : overlay.status === 'error'
        ? colors.dangerSoft
        : colors.primarySoft;

  const fillTranslateX = barProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [-Math.max(trackW, 1), 0],
    extrapolate: 'clamp',
  });
  const shimmerTranslateX = shimmerAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [-90, Math.max(trackW, 240) + 90],
  });

  const doneLabel =
    overlay.taskKind === 'schedule' || overlay.taskKind === 'lab' ? '立即查看课表' : '返回查看数据';

  const cardBody = (
    <View style={overlayStyles.cardInner}>
      {/* 顶部标题行 + 百分比大号数字 + 收起按钮 */}
      <View style={overlayStyles.headRow}>
        <View style={[overlayStyles.statusIcon, { backgroundColor: accentSoft }]}>
          {overlay.status === 'running' ? (
            <ActivityIndicator size="small" color={accent} />
          ) : (
            <Icon
              name={overlay.status === 'success' ? 'check' : 'alert'}
              size={20}
              color={accent}
              strokeWidth={2.3}
            />
          )}
        </View>
        <View style={overlayStyles.headTextWrap}>
          <Text style={[overlayStyles.title, { color: colors.ink }]} numberOfLines={1}>
            {overlay.title}
          </Text>
          <Text style={[overlayStyles.subtitle, { color: colors.muted }]} numberOfLines={2}>
            {overlay.subtitle}
          </Text>
        </View>
        {overlay.status === 'running' && (
          <Pressable
            onPress={onMinimize}
            hitSlop={8}
            style={[overlayStyles.hideBtn, { backgroundColor: colors.surfaceAlt }]}
          >
            <Text style={[overlayStyles.hideBtnText, { color: colors.inkSoft }]}>看网页</Text>
          </Pressable>
        )}
      </View>

      {/* 流畅原生驱动实时进度条 + 百分比 */}
      <View style={overlayStyles.meterBlock}>
        <View style={overlayStyles.meterHead}>
          <Text style={[overlayStyles.meterStageText, { color: accent }]}>
            {overlay.status === 'success'
              ? '全部写入完成'
              : overlay.status === 'error'
                ? '抓取中断'
                : IMPORT_PHASE_LABELS[overlay.phaseIndex]}
          </Text>
          <Text style={[overlayStyles.percentText, { color: colors.ink }]}>
            {overlay.percent}%
          </Text>
        </View>

        <View
          onLayout={onTrackLayout}
          style={[
            overlayStyles.track,
            {
              backgroundColor: isDark ? 'rgba(255, 255, 255, 0.11)' : 'rgba(15, 23, 42, 0.08)',
            },
          ]}
        >
          {trackW > 0 && (
            <Animated.View
              style={[
                overlayStyles.fill,
                {
                  width: trackW,
                  backgroundColor: accent,
                  transform: [{ translateX: fillTranslateX }],
                },
              ]}
            >
              {overlay.status === 'running' && (
                <Animated.View
                  pointerEvents="none"
                  style={[
                    overlayStyles.shimmer,
                    { transform: [{ translateX: shimmerTranslateX }] },
                  ]}
                />
              )}
            </Animated.View>
          )}
        </View>

        {/* 四步里程碑指示条 */}
        <View style={overlayStyles.stepsRow}>
          {IMPORT_PHASE_LABELS.map((label, idx) => {
            const done = overlay.status === 'success' || idx < overlay.phaseIndex;
            const current = overlay.status === 'running' && idx === overlay.phaseIndex;
            return (
              <View key={label} style={overlayStyles.stepItem}>
                <View
                  style={[
                    overlayStyles.stepDot,
                    done
                      ? { backgroundColor: accent }
                      : current
                        ? { backgroundColor: accentSoft, borderWidth: 2, borderColor: accent }
                        : { backgroundColor: colors.lineStrong },
                  ]}
                >
                  {done && <Icon name="check" size={9} color="#FFFFFF" strokeWidth={2.8} />}
                </View>
                <Text
                  numberOfLines={1}
                  style={[
                    overlayStyles.stepLabel,
                    {
                      color: done || current ? colors.ink : colors.faint,
                      fontWeight: done || current ? '700' : '500',
                    },
                  ]}
                >
                  {label}
                </Text>
              </View>
            );
          })}
        </View>
      </View>

      {/* 成功摘要胶囊 */}
      {overlay.status === 'success' && !!overlay.summary && (
        <View style={[overlayStyles.summaryBox, { backgroundColor: colors.successSoft }]}>
          <Icon name="check" size={16} color={colors.success} strokeWidth={2.3} />
          <View style={overlayStyles.summaryTextWrap}>
            <Text style={[overlayStyles.summaryTitle, { color: colors.ink }]}>
              已导入：{overlay.summary}
            </Text>
            {overlay.extraSynced.length > 0 && (
              <Text style={[overlayStyles.summaryExtra, { color: colors.muted }]}>
                已同步：{overlay.extraSynced.join(' · ')}
              </Text>
            )}
          </View>
        </View>
      )}

      {/* 实时日志卡片（不再藏在页面最底部那一行） */}
      {logs.length > 0 && (
        <View
          style={[
            overlayStyles.logCard,
            {
              backgroundColor: isDark ? 'rgba(255, 255, 255, 0.05)' : 'rgba(15, 23, 42, 0.04)',
              borderColor: colors.line,
            },
          ]}
        >
          <Text style={[overlayStyles.logHeader, { color: colors.faint }]}>实时抓取日志</Text>
          {logs.slice(0, 3).map((line, i) => (
            <Text
              key={`${i}-${line.slice(0, 12)}`}
              style={[
                overlayStyles.logLine,
                { color: i === 0 ? colors.inkSoft : colors.muted },
              ]}
              numberOfLines={2}
            >
              {line}
            </Text>
          ))}
        </View>
      )}

      {/* 底部动作按钮 */}
      {overlay.status === 'success' && (
        <View style={overlayStyles.btnRow}>
          <SpringPressable
            onPress={onDismiss}
            scaleTo={0.95}
            style={[overlayStyles.secondaryBtn, { backgroundColor: colors.surfaceAlt }]}
          >
            <Text style={[overlayStyles.secondaryBtnText, { color: colors.inkSoft }]}>留在当前页</Text>
          </SpringPressable>
          <SpringPressable
            onPress={onDoneAction}
            scaleTo={0.95}
            style={[overlayStyles.primaryBtn, { backgroundColor: colors.primary }]}
          >
            <Text style={overlayStyles.primaryBtnText}>{doneLabel}</Text>
          </SpringPressable>
        </View>
      )}

      {overlay.status === 'error' && (
        <View style={overlayStyles.btnRow}>
          <SpringPressable
            onPress={onMinimize}
            scaleTo={0.95}
            style={[overlayStyles.secondaryBtn, { backgroundColor: colors.surfaceAlt }]}
          >
            <Text style={[overlayStyles.secondaryBtnText, { color: colors.inkSoft }]}>查看网页</Text>
          </SpringPressable>
          <SpringPressable
            onPress={onRetry}
            scaleTo={0.95}
            style={[overlayStyles.primaryBtn, { backgroundColor: colors.primary }]}
          >
            <Text style={overlayStyles.primaryBtnText}>重试抓取</Text>
          </SpringPressable>
        </View>
      )}
    </View>
  );

  return (
    <View style={overlayStyles.root} pointerEvents="auto">
      <Animated.View
        style={[
          overlayStyles.backdrop,
          {
            backgroundColor: isDark ? 'rgba(0, 0, 0, 0.56)' : 'rgba(15, 23, 42, 0.36)',
            opacity: backdropOpacity,
          },
        ]}
      />
      <Animated.View
        style={[
          overlayStyles.cardWrap,
          {
            opacity: backdropOpacity,
            transform: [{ translateY: cardTranslateY }, { scale: cardScale }],
          },
        ]}
      >
        {isLiquidGlass ? (
          <LiquidGlass variant="modal" backdrop="ambient" cornerRadius={28} style={overlayStyles.cardGlass}>
            {cardBody}
          </LiquidGlass>
        ) : (
          <View
            style={[
              overlayStyles.cardSolid,
              {
                backgroundColor: isDark ? 'rgba(28, 28, 32, 0.985)' : 'rgba(255, 255, 255, 0.99)',
                borderColor: isDark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(0, 0, 0, 0.08)',
              },
            ]}
          >
            {cardBody}
          </View>
        )}
      </Animated.View>
    </View>
  );
}

function ToolButton({ label, onPress }: { label: string; onPress: () => void }) {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => makeStyles(colors, isDark), [colors, isDark]);
  return (
    <SpringPressable onPress={onPress} scaleTo={0.94} style={styles.tool}>
      <Text style={styles.toolText}>{label}</Text>
    </SpringPressable>
  );
}

async function readStoredTerm(): Promise<string> {
  try {
    return await (async () => {
      const { getSetting } = await import('@/services/store');
      return await getSetting('currentTerm');
    })();
  } catch {
    return '';
  }
}

async function syncCalendarForTerm(term: string, note: (line: string) => void): Promise<void> {
  try {
    const { getSetting, setSetting } = await import('@/services/store');
    const [start, owner] = await Promise.all([getSetting('termStart'), getSetting('termStartTerm')]);
    if (!start) {
      await setSetting('termStart', resolveTermStart(term));
      await setSetting('termStartTerm', term);
      return;
    }
    if (!owner) {
      await setSetting('termStartTerm', term);
      return;
    }
    if (owner === term) return;
    const next = resolveTermStart(term);
    await setSetting('termStart', next);
    await setSetting('termStartTerm', term);
    note(`学期已切换到 ${term}，校历起点同步为 ${next}（可在「我的」微调）`);
  } catch (e) {
    console.warn('[import] 校历同步失败', e);
  }
}

const overlayStyles = StyleSheet.create({
  root: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 60,
    elevation: 24,
    justifyContent: 'center',
    paddingHorizontal: 20,
    paddingBottom: 42,
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  cardWrap: {
    width: '100%',
    borderRadius: 28,
    shadowColor: '#000000',
    shadowOpacity: 0.24,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 10 },
    elevation: 16,
  },
  cardGlass: {
    borderRadius: 28,
    overflow: 'hidden',
  },
  cardSolid: {
    borderRadius: 28,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  cardInner: {
    padding: 20,
    gap: 16,
  },
  headRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  statusIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  subtitle: {
    fontSize: 12.5,
    marginTop: 2,
    lineHeight: 17.5,
  },
  hideBtn: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: radius.pill,
  },
  hideBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  meterBlock: {
    gap: 10,
  },
  meterHead: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  meterStageText: {
    fontSize: 13,
    fontWeight: '700',
  },
  percentText: {
    fontSize: 22,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.4,
  },
  track: {
    width: '100%',
    height: 10,
    borderRadius: 999,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: 999,
    overflow: 'hidden',
  },
  shimmer: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 68,
    backgroundColor: 'rgba(255, 255, 255, 0.38)',
    borderRadius: 999,
  },
  stepsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  stepItem: {
    flex: 1,
    alignItems: 'center',
    gap: 5,
  },
  stepDot: {
    width: 16,
    height: 16,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepLabel: {
    fontSize: 11,
  },
  summaryBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderRadius: 16,
  },
  summaryTextWrap: {
    flex: 1,
    gap: 3,
  },
  summaryTitle: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  summaryExtra: {
    fontSize: 11.5,
    lineHeight: 16,
  },
  logCard: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingVertical: 9,
    gap: 3,
  },
  logHeader: {
    fontSize: 10.5,
    fontWeight: '700',
    marginBottom: 1,
  },
  logLine: {
    fontSize: 11,
    lineHeight: 15.5,
  },
  btnRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 2,
  },
  secondaryBtn: {
    flex: 1,
    minHeight: 46,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  secondaryBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  primaryBtn: {
    flex: 1.25,
    minHeight: 46,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '700',
  },
  miniWrap: {
    position: 'absolute',
    top: 10,
    left: 12,
    right: 12,
    zIndex: 30,
    elevation: 10,
    borderRadius: 20,
    shadowColor: '#000000',
    shadowOpacity: 0.16,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 4 },
  },
  miniGlass: {
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  miniSolid: {
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  miniRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  miniIconBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniBody: {
    flex: 1,
    minWidth: 0,
  },
  miniTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  miniSub: {
    fontSize: 11,
    marginTop: 1,
  },
  miniChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
  },
  miniChipText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
});

const makeStyles = (colors: ThemeColors, isDark: boolean) => StyleSheet.create({
  root: { flex: 1, backgroundColor: 'transparent' },
  safe: { flex: 1, backgroundColor: 'transparent' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    height: 48,
  },
  backBtn: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { fontSize: font.heading, fontWeight: '700', color: colors.ink },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    backgroundColor: colors.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  barLeft: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flex: 1 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  dotOn: { backgroundColor: colors.success },
  dotOff: { backgroundColor: colors.warn },
  barText: { fontSize: font.caption, color: colors.inkSoft, flexShrink: 1 },
  miniExpandBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
  },
  miniExpandText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: colors.primary,
  },
  errorBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    backgroundColor: colors.dangerSoft,
  },
  errorText: { flex: 1, fontSize: font.caption, color: colors.danger },
  webWrap: { flex: 1, position: 'relative' },
  web: { flex: 1, backgroundColor: isDark ? '#12141C' : '#FFFFFF' },
  loading: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    backgroundColor: isDark ? 'rgba(18, 20, 28, 0.94)' : 'rgba(255, 255, 255, 0.94)',
  },
  loadingText: { fontSize: font.label, color: colors.muted },
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'flex-end',
    padding: spacing.lg,
  },
  overlayCard: {
    width: '100%',
    gap: spacing.sm,
    padding: spacing.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.lineStrong,
    shadowColor: colors.ink,
    shadowOpacity: 0.12,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  overlayTitle: { fontSize: font.body, fontWeight: '700', color: colors.ink },
  overlayDesc: { fontSize: font.caption, color: colors.muted, lineHeight: 18 },
  overlayActions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs },
  overlayBtn: { backgroundColor: colors.bg },
  toolbar: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    flexWrap: 'wrap',
  },
  tool: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: spacing.md + 2,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1.2,
    borderColor: colors.lineStrong,
  },
  toolText: { fontSize: font.label, color: colors.ink, fontWeight: '700' },
  actions: { flexDirection: 'row', gap: spacing.sm, padding: spacing.md },
  btn: {
    flex: 1,
    minHeight: 54,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  btnPrimary: { backgroundColor: colors.primary, borderColor: colors.primary },
  btnDisabled: { opacity: 0.45 },
  btnPressed: { opacity: 0.72 },
  btnText: { fontSize: font.body, fontWeight: '700', color: colors.ink },
  btnTextPrimary: { color: '#FFFFFF' },
  log: { paddingHorizontal: spacing.lg, gap: 2 },
  logText: { fontSize: 10, color: colors.muted },
  hint: { paddingHorizontal: spacing.lg, fontSize: font.caption, color: colors.inkSoft, marginTop: spacing.xs },
  disclaimer: {
    textAlign: 'center',
    fontSize: 10,
    color: colors.faint,
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
  },
  webNotice: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl, gap: spacing.md },
  webNoticeTitle: { fontSize: font.heading, fontWeight: '700', color: colors.ink },
  webNoticeDesc: { fontSize: font.label, color: colors.muted, lineHeight: 20, textAlign: 'center' },
});
