import React, { useCallback, useEffect, useRef, useState, useMemo } from 'react';
import {
  ActivityIndicator,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import WebView, { type WebViewMessageEvent } from 'react-native-webview';
import type { Course, ScheduleExtract, ScoreRecord } from '@/types';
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
import { useImport } from '@/services/importContext';
import { useAcademicSnapshot } from '@/providers/AcademicProvider';
import { font, radius, spacing, type ThemeColors } from '@/theme';
import { useTheme } from '@/providers/ThemeProvider';
import { Icon } from '@/components/Icon';
import { SpringPressable, TelegramHeader, TelegramSubPage } from '@/components/Motion';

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

/**
 * 教务导入页。
 *
 * 为什么走 WebView 而不是直接 fetch：湖工商学生账号被教务明确拒绝直登
 * （/jsxsd/xk/LoginToXk 对学号返回「学生登录请通过统一身份认证地址」），
 * 必须经 cas.hutb.edu.cn 的 lupos 统一认证，且登录页带验证码。
 * 因此由用户在 WebView 内亲手完成认证，会话 cookie 留在 WebView 里，
 * 再用同源 fetch / DOM 注入把数据取回来——与 JUWPHub 同一策略。
 *
 * 白屏排障要点（2026-12-13 第 4 轮）：
 *  · 统一身份认证是 Vue 单页应用（`<div id=root>` + app.js 渲染），
 *    旧实现把 onShouldStartLoadWithRequest 里的 req.url 回写进 source，
 *    每次站内跳转都会让 WebView 重新加载一次 → 页面「闪一下变纯白」。
 *    现在导航一律交给 WebView 自己处理，只有工具条按钮才显式换 URL。
 *  · 旧实现把非 hutb.edu.cn 的主框架请求全部 block，认证平台若跳到
 *    其它域名（统一门户、CAS 票据校验页）就会直接白屏。现在只拦非 http(s) 协议。
 *  · 新增页面健康探针：正文与 #root 都是空的就弹出「重新加载」浮层。
 *
 * 白屏排障要点（2026-12-13 第 8 轮，对齐上游 JwImportScreen.configureForJw）：
 *  · 关键根因是 GPU 合成层：小米/红米等机型硬件加速下，页面 DOM 与 JS 都正常
 *    （注入能跑、能抓到数据），但整面渲染成纯白。上游用
 *    `setLayerType(View.LAYER_TYPE_SOFTWARE, null)` 强制软件渲染解决，
 *    这里对应 WebView 的 `androidLayerType="software"`，不能省。
 *  · 导航一律注入 location 改变、保留同一个 WebView 实例；bump key 会销毁实例，
 *    连 CAS 内存态和渲染表面一起丢掉，这也是「点一下按钮就白」的直接原因。
 */

export default function ImportScreen() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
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

  const append = useCallback((line: string) => {
    setLog((prev) => [`${new Date().toLocaleTimeString('zh-CN', { hour12: false })}  ${line}`, ...prev].slice(0, 8));
  }, []);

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
   *
   * 起点是上游 JwImportScreen.kt:446-455 的做法：启动时先 loadUrl(SSO_WARMUP)
   * 再 loadUrl(startUrl)，用一次预热请求把统一认证侧的会话/网关叫醒；
   * 上游同样带了一段「主框架在教务域内反复被打回登录页就 fallback 重载」的兜底。
   * 这里做成补救式两跳：第 1 次原地 reload（保留 Cookie 与内存会话），
   * 第 2 次改从教务入口进（由教务自己 302 到 CAS，绕开直接访问 CAS 时
   * 可能拿不到 service 票据的路径），两次都不行才把浮层交回用户。
   * 计数在探针探到内容时清零，避免正常使用中被误计。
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
    // 成绩/考试/主页的壳页都是 frameset，顶层直连会被强智判「非法访问」。
    // 抓取本身走页内同源 fetch（只要还在教务域就行），所以这里统一停在教务入口，
    // 由教务自己把 frameset 拼出来 —— 用户看到的也是正常的教务界面。
    return JwUrls.JW_ENTRY;
  }, []);

  /**
   * 显式换页：只有按钮/编排需要换地址时才走这里。
   *
   * 不在当前页面里重建 WebView（旧实现 bump key），也不再依赖注入 location：
   *  · 重建实例会丢掉 CAS 登录后留在内存里的 SPA 状态与渲染表面，表现就是一片纯白；
   *  · 注入 location 只在「页面 JS 还活着」时有效，白屏那一刻会被直接丢弃，
   *    于是用户点了「个人课表」什么都不发生 —— 与自动恢复同一条路（切 source）才可靠；
   *  · 目标地址与当前地址相同（连点两次「个人课表」）时 loadUrl 内部改成 reload。
   */
  const navigateTo = useCallback(
    (next: string, note?: string) => {
      console.log('[import] 工具条换页', { from: urlNow.current, to: next });
      loadUrl(next);
      if (note) append(note);
    },
    [append, loadUrl],
  );

  /** 用户完成登录后，自动跳到当前任务对应的教务页面 */
  const gotoTarget = useCallback(() => {
    const next = targetFor(pending);
    navigateTo(next, `打开${next.split('/jsxsd')[1] ?? next}`);
  }, [pending, targetFor, navigateTo]);

  /**
   * 轮询会话号。
   *
   * `stopPoller()` 只能停掉 interval，**已经注入出去的那次求值仍会晚一步回传**。
   * 成绩分页每页都重建 poller，若不校验代号，上一页的迟到回传会被当成这一页的结果：
   * 导入条数与教务对不上、甚至整页重复。每轮注入带上自己的代号，对不上就丢弃。
   */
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

  const runTask = useCallback(async () => {
    const wv = webview.current;
    if (!wv) return;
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
      console.log('[import] DOM 主路径注入', { kind, urlNow: urlNow.current });
      wv.injectJavaScript(bridgeJs(`extract:${gen}`, expr));
      stopExtractGuard();
      extractGuard.current = setTimeout(() => {
        extractGuard.current = null;
        extractGen.current += 1;
        setBusy(false);
        const msg = `${label}没有回传，请确认页面已停在该课表页后重试`;
        append(msg);
        finish(false, msg);
      }, EXTRACT_GUARD_MS);
      return;
    }
    if (pending === 'scores') {
      /**
       * 拉一页成绩并等回传。
       *
       * 必须每页都走 pollResult —— 它负责启动轮询 interval，
       * 而 `evaluateJavascript` 不返回 Promise，结果只能靠 window.__qzJson 轮询回收。
       * 旧实现只在第 1 页调了 pollResult，第 2 页起改成「注入 + 手动 setTimeout」，
       * 轮询器早就被 stopPoller() 停了 → 后续每页都读不到结果，空等 9 秒后被静默跳过，
       * 成绩总分页只导入了第一页 200 条，界面上却没有任何提示。
       */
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
          // count 是总条数（layui 口径）。取不到 count 或 count 只等于单页时，
          // 再按「正好满一页」判断可能还有下一页，不能只靠 count > rows.length。
          const total = Number.isFinite(page.count) && page.count > 0 ? page.count : 0;
          const pages = total > all.length
            ? Math.min(Math.ceil(total / SCORE_PAGE_SIZE), SCORE_MAX_PAGES)
            : page.rows.length >= SCORE_PAGE_SIZE
              ? SCORE_MAX_PAGES
              : 1;
          let missed = 0;
          for (let p = 2; p <= pages; p += 1) {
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
            // 不能把只抓到一半的成绩写进去：replaceScores 是全表覆盖，
            // 写一半等于把用户已有的完整成绩削掉。宁可不写，让用户重试。
            const msg = `成绩有 ${missed} 页没取到（网络超时或会话中断），本次未写入以免覆盖已导入的成绩，请重试`;
            append(msg);
            finish(false, msg);
            return;
          }
          await replaceScores(all);
          await setSetting('lastImportAt', Date.now());
          append(`成绩导入 ${all.length} 条`);
          finish(true, `成绩 ${all.length} 条`);
        } catch (e) {
          const msg = (e as Error).message;
          append(`成绩解析失败：${msg}`);
          finish(false, msg);
        } finally {
          stopPoller();
          setBusy(false);
        }
      })();
      return;
    }
    if (pending === 'exams') {
      // 必须带真实学期号去查，落库也用同一个 key：
      // 旧实现传空串再写死成 'current'，与「我的」页按学期号查询的路径完全对不上，
      // 表现就是「考试安排导入了但列表永远为空」。
      let term = '';
      try {
        term = await readStoredTerm();
      } catch (e) {
        // 读设置抛错（库被锁/初始化失败）时不能把 busy 留在 true：
        // runTask 是 async、调用方是 `void runTask()`，从这里抛出去就是未处理的 rejection，
        // 既没有提示，「开始抓取」也永久禁用，用户只能退出重进。
        setBusy(false);
        finish(false, `读取学期失败：${(e as Error).message}`);
        return;
      }
      wv.injectJavaScript(examFetchJs(term, 1));
      pollResult(
        async (text) => {
          stopPoller();
          try {
            const page = parseExamPage(text, term);
            await replaceExams(term || 'current', page.rows);
            await setSetting('lastImportAt', Date.now());
            append(`考试导入 ${page.rows.length} 条`);
            finish(true, `考试 ${page.rows.length} 条`);
          } catch (e) {
            append(`考试解析失败：${(e as Error).message}`);
            finish(false, (e as Error).message);
          } finally {
            setBusy(false);
          }
        },
        (msg) => {
          setBusy(false);
          append(msg);
          finish(false, msg);
        },
      );
      return;
    }
    setBusy(false);
    finish(false, '未知任务');
  }, [pending, pollResult, finish, append, navigateTo]);

  /**
   * 自动抓取 —— 一键导入能连续跑完的关键。
   *
   * 编排推进（`advance()`）只改 `pending` 与 `step`，旧实现只响应 step 做导航，
   * 抓取永远要用户手动点「开始抓取」：于是「导入全部」第一个任务（理论课表）抓完、
   * 跳到成绩壳页后就永久停住，进度条一直停在「正在抓取…」，用户以为卡死。
   * 两道保护：同一个 step 只跑一次；必须确认页面真的停在该任务的目标页
   * （会话失效被弹回认证页时不能瞎注入）。
   */
  const maybeAutoRun = useCallback(() => {
    if (!pending || !loggedIn) return;
    if (navigatingRef.current) return;
    if (lastRunStep.current === stepRef.current) return;
    const want = targetFor(pending);
    // 课表与上游一致只读 WebView DOM（含同源子框架），不再先请求可能返回入口页的课表接口。
    // 已位于任意教务页时先就地扫描；没有网格时由 cells=0 分支导航到目标课表页再试。
    if (!isOnJw(urlNow.current)) {
      // 排查用（真机日志）：页面没到位时一键导入会停在这一步，必须能看出是在等哪个页面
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
        // 只认当前这一轮 poller 的回传：上一页/上一次抓取的注入常常晚 400ms 才回来，
        // 无条件接受会把上一页的 JSON 当作这一页结果（成绩分页条数对不上、整页重复）。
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
            // 会话状态统一交给探针判定（本分支不再直接置 loggedIn）：
            // 只看「渲染出内容」会把「会话已失效、页面显示教务登录表单」也算成已登录。
          } else if (!loggedIn && healthRound.current >= HEALTH_DELAYS.length) {
            // 最后一轮取样仍为空才算白屏；此时自动恢复，不要求用户先看懂遮罩
            append('页面渲染为空');
            recover('页面渲染为空');
          }
        } catch {
          // 探针返回异常不影响主流程
        }
        return;
      }
      if (msg.id === 'probe') {
        // OK=已落在教务域且有会话；LOGOUT=仍是认证页/被退回登录页；UNKNOWN=其它页面不动状态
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
            append(`学籍：${card.name} ${card.className}`);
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
            append(`已同步官方教学周历：第 1 周周一 ${cal.termStart}（共 ${cal.totalWeeks} 周）`);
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
          finish(false, msg.error);
          return;
        }
        let data: ScheduleExtract;
        try {
          data = JSON.parse(String(msg.payload)) as ScheduleExtract;
        } catch {
          finish(false, '注入结果不是合法 JSON');
          return;
        }
        if (!data.ok) {
          finish(false, data.error || '页面结构可能已变');
          return;
        }
        if (data.cells === 0) {
          // 兜底解析也拿不到表格：把页面地址与学期一并打出来，便于判断是框架页还是教务改版
          console.log('[import] DOM 注入未找到课表网格', {
            kind: pending === 'lab' ? 'lab' : 'theory',
            url: data.url,
            term: data.term,
            items: data.items.length,
            attempt: domTry.current,
            title: data.title,
            // 每个文档（顶层 + 子框架）的扫描结果：强智是 frameset，表格在子框架里
            frames: data.frames,
          });
          // 把框架诊断也写进界面日志，真机拿不到 console 时靠这行定位
        const frameText = (data.frames ?? [])
          .map((f) => `${f.tag}=${f.cells}格/${f.rows}行`)
          .join('，');
        append(`文档扫描：${frameText || '无子框架'}（${data.url ?? '未知地址'}）`);
        // 挑中的是哪张表、解析出了什么，直接写进界面日志（真机拿不到 console）
        if (data.picked) {
          append(`选中表格：${data.picked.tag} ${data.picked.rows}行×${data.picked.cols}列 线索${data.picked.hint}`);
        }
        if (data.sample) {
          console.log('[import] 课表表格样本', data.sample.slice(0, 600));
          append(`表格样本：${data.sample.replace(/\s+/g, ' ').slice(0, 160)}`);
        }
          /**
           * 注入可能比页面渲染早一步（切到课表页后 2.5 秒就注入了，弱网下表格还没出来）。
           * 这种情况不是「教务改版」，重试一次通常就好了 —— 先补偿重试，全部为空才判失败。
           */
          if (domTry.current < DOM_MAX_RETRY) {
            domTry.current += 1;
            const attempt = domTry.current;
            const expr = pending === 'lab' ? LAB_EXTRACT_JS : SCHEDULE_EXTRACT_JS;
            // 若在空的单独实验课表页（toXskb.do）或非课表页，第 1 次补试切到「全部课表」页，
            // 绝不再把用户强行拉回无法加载数据的 toXskb.do。
            const onEmptyToXskb = /toXskb|syjx/i.test(urlNow.current);
            const onAnySchedule = /xskb_list|kbcx|kb/i.test(urlNow.current) && !onEmptyToXskb;
            const needNav = attempt === 1 && (!onAnySchedule || onEmptyToXskb);
            if (needNav) {
              append(
                onEmptyToXskb
                  ? '单独实验课表页无数据，自动切到「全部课表」页提取…'
                  : '当前不在课表页，切到「全部课表」页后再解析',
              );
              navigateTo(JwUrls.ALL_SCHEDULE_PAGE, '切到全部课表页后再解析');
            } else {
              append(`课表页还没渲染出表格，第 ${attempt} 次重试…`);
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
            extractGuard.current = setTimeout(() => {
              extractGuard.current = null;
              extractGen.current += 1;
              setBusy(false);
              const msg = '课表页没有回传，请确认页面已停在该课表页后重试';
              append(msg);
              finish(false, msg);
            },
              // 切页要多等一会儿；只是等渲染则按短间隔补试
              (needNav ? DOM_NAV_DELAY_MS : DOM_RETRY_MS) + EXTRACT_GUARD_MS,
            );
            if (domRetryTimer.current) clearTimeout(domRetryTimer.current);
            domRetryTimer.current = setTimeout(() => {
              webview.current?.injectJavaScript(bridgeJs(`extract:${gen}`, expr));
            }, needNav ? DOM_NAV_DELAY_MS : DOM_RETRY_MS);
            return;
          }
          append('未找到课表网格，请确认已打开全部课表页');
          finish(
            false,
            pending === 'lab'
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
        const kind: Course['kind'] = pending === 'lab' ? 'lab' : 'theory';
        let term = '';
        let summaryLabel = '';
        try {
          const selected = data.terms.find((item) => item.selected);
          const storedTerm = await readStoredTerm();
          term = safeTerm(data.term || '')
            || safeTerm(selected?.value ?? '')
            || normalizeTerm(data.term || '')
            || normalizeTerm(selected?.label ?? '')
            || safeTerm(storedTerm);
          if (!term) {
            const msg = '没能识别课程所属学期，已停止导入，请先在课表页选择学期';
            append(msg);
            finish(false, msg);
            return;
          }
          const parsedList = data.items
            .map((raw) => toCourse(raw, term, kind))
            .filter((c): c is Course => c !== null);
          const failedCount = data.items.length - parsedList.length;
          if (parsedList.length === 0) {
            append(`扫到 ${data.items.length} 条，但周次/节次解析失败`);
            finish(false, '课程解析失败，可能教务改版');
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
            // 来自「全部课表 / 个人课表」：自动分离并同步入库理论课与实验课，避免单独实验课表页为空无法导入
            if (split.theory.length > 0 && (kind === 'theory' || existingTheory.length === 0)) {
              await replaceCourses(term, 'theory', split.theory);
              savedParts.push(`理论课 ${split.theory.length} 门`);
            }
            if (split.lab.length > 0) {
              await replaceCourses(term, 'lab', split.lab);
              savedParts.push(`实验课 ${split.lab.length} 门`);
            } else if (kind === 'lab' && split.theory.length > 0 && savedParts.length === 0) {
              // 全部课表页中均已与已有理论课一致，也更新一遍理论课并明确提示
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
          // 这一整段过去裸在外面：SQLite 抛错（库被锁、磁盘满、迁移未完成）会让
          // onMessage 这个 async 回调变成未处理的 rejection —— 进度条停在「正在抓取」，
          // 用户既看不到失败原因，也没有任何按钮可点。
          const msg = `课表保存失败：${(e as Error).message}`;
          append(msg);
          finish(false, msg);
          return;
        }
        // 顺带异步补学籍卡与官方教学周历（jxzl_query，直接 postMessage 回传），失败静默
        webview.current?.injectJavaScript(profileFetchPostJs());
        webview.current?.injectJavaScript(calendarFetchPostJs(term));
        finish(true, summaryLabel);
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
    [append, finish, pending, loggedIn, recover, refreshAcademic],
  );

  // 任务推进时自动切到对应教务页，并就位后自动抓取（一键导入靠它连续跑完）
  useEffect(() => {
    if (pending && loggedIn) {
      gotoTarget();
      maybeAutoRun();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, pending, loggedIn]);

  /**
   * 多轮健康探针：1200 / 2800 / 5000ms 各探一次（相对 onLoadEnd）。
   * 中间任一轮探到内容立刻撤销遮罩（SPA 渲染完成通常落在第 2 轮），
   * 只有最后一轮仍是空的才认定白屏——单次探测在慢网下必然误报。
   */
  const checkHealth = useCallback(() => {
    stopHealth();
    healthRound.current = 0;
    const probeAt = (round: number) => {
      if (round >= HEALTH_DELAYS.length) return;
      const delay = HEALTH_DELAYS[round] - (round === 0 ? 0 : HEALTH_DELAYS[round - 1]);
      healthTimer.current = setTimeout(() => {
        healthRound.current = round + 1;
        webview.current?.injectJavaScript(bridgeJs('health', PAGE_HEALTH_JS));
        // 会话探针跟每轮一起重探：SPA 在首轮往往还没渲染，onLoadEnd 那一次只能拿到 UNKNOWN，
        // 用户登录成功后顶栏会一直停在「请先完成统一身份认证」。
        if (round >= 1) webview.current?.injectJavaScript(bridgeJs('probe', SESSION_PROBE_JS));
        // 每轮顺带补一次自动抓取：onLoadEnd 与主框架回调的先后顺序在各机型不一致，
        // 只靠那两处触发，慢网下会漏掉「页面已就位但没人开抓」。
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
    // reload() 复用同一实例，已登录的 Cookie 与内存会话都不会丢
    webview.current?.reload();
  }, [armLoadGuard]);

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
        {busy && <ActivityIndicator size="small" color={colors.primary} />}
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
            checkHealth();
            maybeAutoRun();
          }}
          onError={(e) => {
            stopLoadGuard();
            setPageLoading(false);
            const desc = e.nativeEvent?.description || '页面加载失败';
            setLoadError(desc);
            append(`加载失败：${desc}`);
            // 主框架加载失败（DNS/连接被重置/证书）不会自己好，直接走自动恢复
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
            // 主框架提交后的实际地址：自动抓取靠它确认「已经停在任务对应的教务页」。
            // 不能挂在 onShouldStartLoadWithRequest 上——强智首页是 frameset，
            // Android 那条回调对子框架也会触发（isTopFrame 恒为 true），
            // 记下来的会是 leftMenu/xsMain 这类子页地址，目标页永远判不相等。
            if (nav.loading) return;
            navigatingRef.current = false;
            urlNow.current = nav.url;
            maybeAutoRun();
          }}
          onShouldStartLoadWithRequest={(req) => {
            // 只拦「非网页」协议（tel: / mailto: / intent: / 各类 App scheme）。
            // 旧实现把所有非 hutb 域名一并 block，统一认证一跳外部域就白屏。
            if (!/^(https?:|about:)/i.test(req.url)) {
              Linking.openURL(req.url).catch(() => append('无法打开外部链接'));
              return false;
            }
            // 这里不能再凭域名置 loggedIn：会话失效时教务对任意 .do 端点返回的登录页
            // 地址依旧在 jwgl 域内，一旦提前置成「已登录」，编排会立刻往任务页跳、
            // 又被认证页弹回，用户看到的就是「按钮点了乱跳」。
            // 会话状态一律只看 SESSION_PROBE_JS 的结论。
            return true;
          }}
          onRenderProcessGone={(e) => {
            // Android 渲染进程被系统回收：WebView 会变成白板，只能重建实例
            console.warn('[import] 渲染进程被回收', e.nativeEvent);
            setBlank(true);
            append('渲染进程被系统回收，请点重新加载');
          }}
          onContentProcessDidTerminate={() => {
            // iOS 同理：WebContent 进程终止后页面空白
            console.warn('[import] WebContent 进程终止');
            setBlank(true);
          }}
          // 关键：MIUI 等机型硬件加速下会出现「DOM 正常但整页纯白」，
          // 上游 JwImportScreen 用 LAYER_TYPE_SOFTWARE 解决，这里对应 software。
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

        {pageLoading && !blank && (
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
      </View>

      <SafeAreaView edges={['bottom']}>
        <View style={styles.toolbar}>
          {/*
           * 工具条只放「能顶层直连」的地址。
           * 教务主页（xsMainV.htmlx）与成绩查询（cjcx_frm）都是强智的 frameset 壳页，
           * 顶层直接 GET 会被判「非法访问」—— 它们只能由教务内部菜单拼出来，
           * 所以这两个按钮改成回教务入口，让教务自己渲染框架。
           */}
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
            onPress={runTask}
            disabled={!pending || busy}
            scaleTo={0.96}
            style={[styles.btn, styles.btnPrimary, (!pending || busy) && styles.btnDisabled]}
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
      </View>
    </TelegramSubPage>
  );
}

function ToolButton({ label, onPress }: { label: string; onPress: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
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

/**
 * 校历起点跟随学期。
 *
 * 旧实现只在「从没配过 termStart」时写一次，于是下学期导入新课表后，
 * 周次仍按上学期起点算 —— 首页会显示成第 20 周、或直接判定「学期外」把当天课表清空。
 * 三种情况分开处理，避免覆盖用户手工校准过的日期：
 *  · 没配过 → 按锚点/月份推算写入，并记下归属学期；
 *  · 配过但没有归属学期（老数据，可能用户手填）→ 只补归属，不动日期；
 *  · 归属是别的学期 → 重算日期并提示，用户在「我的」里还能再微调。
 */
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

const makeStyles = (colors: ThemeColors) => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  safe: { flex: 1, backgroundColor: colors.bg },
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
  errorBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    backgroundColor: colors.dangerSoft,
  },
  errorText: { flex: 1, fontSize: font.caption, color: colors.danger },
  webWrap: { flex: 1 },
  web: { flex: 1, backgroundColor: colors.surface },
  loading: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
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
