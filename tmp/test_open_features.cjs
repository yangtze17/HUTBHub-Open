/**
 * 湖工商Hub Open 功能回归单测：
 *  - 课表自定义编辑 / 调课 / 停课 / 逆序撤销（含重导教务保留自定义课程）
 *  - 莫兰迪 16 色调色板 + 无红横杠进行中区块高亮 + 点按纯净只读详情 + 长按/管理入口 + 二次确认守卫
 *  - 主页固定项 / 快捷跳转 / 菜鸟单号本地清洗 / 桌面课表小组件快照 / 原生液态玻璃与双向切换守卫
 */
const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

const ROOT = path.resolve(__dirname, '..');

function readText(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

const originalResolve = Module._resolveFilename;
Module._resolveFilename = function resolveWithAlias(request, parent, ...rest) {
  const resolved = request.startsWith('@/') ? path.join(ROOT, 'src', request.slice(2)) : request;
  return originalResolve.call(this, resolved, parent, ...rest);
};
require.extensions['.ts'] = (mod, filename) => {
  const output = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
    fileName: filename,
  }).outputText;
  mod._compile(output, filename);
};

// 内存模拟 SQLite
const memSettings = new Map();
let memCourses = [];
let autoId = 100;

const mockDb = {
  withTransactionAsync: async (fn) => {
    await fn();
  },
  getAllAsync: async (sql, params = []) => {
    if (sql.includes('FROM settings')) {
      return [...memSettings.entries()].map(([key, value]) => ({ key, value }));
    }
    if (sql.includes('FROM courses')) {
      const rows = params.length > 0 ? memCourses.filter((r) => r.term === params[0]) : [...memCourses];
      return rows.sort((a, b) => a.day - b.day || a.start_section - b.start_section);
    }
    return [];
  },
  getFirstAsync: async (sql, params = []) => {
    if (sql.includes('FROM settings')) {
      const val = memSettings.get(params[0]);
      return val !== undefined ? { value: val } : null;
    }
    return null;
  },
  runAsync: async (sql, params = []) => {
    const trimmed = sql.trim();
    if (trimmed.startsWith('INSERT INTO settings')) {
      memSettings.set(params[0], params[1]);
      return { changes: 1, lastInsertRowId: 0 };
    }
    if (trimmed.startsWith('INSERT OR REPLACE INTO courses')) {
      const row = {
        id: Number(params[0]),
        term: params[1],
        name: params[2],
        teacher: params[3],
        room: params[4],
        day: Number(params[5]),
        start_section: Number(params[6]),
        end_section: Number(params[7]),
        weeks: String(params[8]),
        kind: params[9],
        color_index: Number(params[10]),
        is_custom: Number(params[11] ?? 0),
        week_colors: params[12] ?? null,
      };
      const idx = memCourses.findIndex((r) => r.id === row.id);
      if (idx >= 0) memCourses[idx] = row;
      else memCourses.push(row);
      return { changes: 1, lastInsertRowId: row.id };
    }
    if (trimmed.startsWith('INSERT INTO courses')) {
      const explicitId = params.length >= 13 && params[12] != null ? Number(params[12]) : null;
      const id = explicitId ?? ++autoId;
      if (id > autoId) autoId = id;
      const row = {
        id,
        term: params[0],
        name: params[1],
        teacher: params[2],
        room: params[3],
        day: Number(params[4]),
        start_section: Number(params[5]),
        end_section: Number(params[6]),
        weeks: String(params[7]),
        kind: params[8],
        color_index: Number(params[9]),
        is_custom: Number(params[10] ?? 0),
        week_colors: params.length >= 12 ? (params[11] ?? null) : null,
      };
      memCourses.push(row);
      return { changes: 1, lastInsertRowId: row.id };
    }
    if (trimmed.startsWith('UPDATE courses')) {
      const hasWeekColors = trimmed.includes('week_colors');
      const targetId = Number(hasWeekColors ? params[12] : params[11]);
      const idx = memCourses.findIndex((r) => r.id === targetId);
      if (idx >= 0) {
        memCourses[idx] = {
          id: targetId,
          term: params[0],
          name: params[1],
          teacher: params[2],
          room: params[3],
          day: Number(params[4]),
          start_section: Number(params[5]),
          end_section: Number(params[6]),
          weeks: String(params[7]),
          kind: params[8],
          color_index: Number(params[9]),
          is_custom: Number(params[10] ?? 0),
          week_colors: hasWeekColors ? (params[11] ?? null) : memCourses[idx].week_colors ?? null,
        };
      }
      return { changes: 1, lastInsertRowId: targetId };
    }
    if (trimmed.startsWith('DELETE FROM courses WHERE id = ?')) {
      const id = Number(params[0]);
      memCourses = memCourses.filter((r) => r.id !== id);
      return { changes: 1, lastInsertRowId: 0 };
    }
    if (trimmed.startsWith('DELETE FROM courses WHERE term = ? AND kind = ? AND is_custom = 0')) {
      memCourses = memCourses.filter((r) => !(r.term === params[0] && r.kind === params[1] && !r.is_custom));
      return { changes: 1, lastInsertRowId: 0 };
    }
    return { changes: 0, lastInsertRowId: 0 };
  },
};

const originalLoad = Module._load;
Module._load = function mockedLoad(request, parent, ...rest) {
  if (request === './database' || request.endsWith('/services/database')) {
    return { initDatabase: async () => mockDb };
  }
  return originalLoad.call(this, request, parent, ...rest);
};

const theme = require('../src/theme.ts');
const store = require('../src/services/store.ts');
const edit = require('../src/services/scheduleEdit.ts');
const cainiao = require('../src/config/cainiao.ts');
const shortcuts = require('../src/config/shortcuts.ts');
const homePins = require('../src/config/homePins.ts');
const school = require('../src/config/school.ts');

test('课表自定义编辑、调课、停课、重导保留与逆序撤销闭环正确', async () => {
  memSettings.clear();
  memCourses = [];
  await store.setSetting('currentTerm', '2026-2027-1');
  await store.replaceCourses('2026-2027-1', 'theory', [
    {
      id: 1,
      term: '2026-2027-1',
      name: '高等数学A',
      teacher: '张老师',
      room: '日新楼B201',
      day: 1,
      startSection: 3,
      endSection: 4,
      weeks: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16],
      kind: 'theory',
      colorIndex: 8,
    },
  ]);

  const addRec = await edit.saveCourseEdit({
    name: '自习安排',
    teacher: '',
    room: '图书馆402',
    day: 6,
    startSection: 1,
    endSection: 2,
    weeks: [1, 2, 3, 4],
    kind: 'theory',
    colorIndex: 2,
  });
  assert.equal(addRec.kind, 'add_course');

  await store.replaceCourses('2026-2027-1', 'theory', [
    {
      id: 99,
      term: '2026-2027-1',
      name: '高等数学A',
      teacher: '张老师',
      room: '日新楼B201',
      day: 1,
      startSection: 3,
      endSection: 4,
      weeks: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16],
      kind: 'theory',
      colorIndex: 8,
    },
  ]);
  let list = await store.getCourses('2026-2027-1');
  assert.equal(list.length, 2, '重导教务课表必须保留自定义课程');

  const jwCourse = list.find((c) => c.name === '高等数学A');
  const recOnce = await edit.cancelSingleCourseSession(jwCourse.id, 16);
  const recResched = await edit.rescheduleCourse({
    courseId: jwCourse.id,
    sourceWeek: 15,
    scope: 'once',
    toWeek: 15,
    toDay: 3,
    toStartSection: 5,
    toEndSection: 6,
    toRoom: '实验楼503',
  });
  const recFuture = await edit.cancelFutureCourseSessions(jwCourse.id, 12);

  await edit.undoScheduleChange(recFuture.id);
  await edit.undoScheduleChange(recResched.id);
  await edit.undoScheduleChange(recOnce.id);

  list = await store.getCourses('2026-2027-1');
  assert.deepEqual(
    list.find((c) => c.id === jwCourse.id).weeks,
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16],
  );
});

test('菜鸟单号本地清洗、官方快捷方式模型、主页固定项与校历作息表正常', () => {
  const parsed = cainiao.parseCainiaoInput('SF1234567890， sf1234567890；YT9876543210, invalid');
  assert.deepEqual(parsed.numbers, ['SF1234567890', 'YT9876543210']);
  assert.equal(parsed.duplicates, 1);
  assert.equal(parsed.ignored, 1);

  assert.equal(shortcuts.defaultShortcuts().length, 3);
  assert.equal(shortcuts.validateShortcut(shortcuts.defaultShortcuts()[0]), null);

  assert.deepEqual(homePins.normalizeHomePins(null), ['express', 'toolbox']);
  assert.deepEqual(homePins.normalizeHomePins(['express', 'unknown_key', 'widgets']), ['express', 'widgets']);

  const southWinter = school.periodsForCampus('south', 'winter');
  const northSummer = school.periodsForCampus('north', 'summer');
  assert.equal(southWinter.length, 12);
  assert.equal(northSummer[0].start, '08:10');
});

test('莫兰迪配色、纯净只读课程详情、二次确认与原生液态玻璃引擎结构完整', () => {
  assert.equal(theme.LIGHT_COURSE_PALETTE.length, 16);
  assert.equal(theme.DARK_COURSE_PALETTE.length, 16);

  const sched = readText('src/components/Schedule.tsx');
  assert.doesNotMatch(sched, /nowLineWrap|nowDot|nowLine/);
  assert.doesNotMatch(sched, /取消当天这节课|取消以后安排|编辑课程/);
  assert.match(sched, /SHEET_ENTER_EASING/);
  assert.match(sched, /onManageSlot/);

  const modals = readText('src/components/ScheduleModals.tsx');
  assert.match(modals, /ScheduleConfirmModal/);
  assert.match(modals, /CourseActionSheet/);
  assert.match(modals, /ScheduleManageModal/);
  assert.match(modals, /确认取消当天这节课？/);
  assert.match(modals, /确认取消以后全部安排？/);
  assert.match(modals, /确认执行本次调课？/);

  const glass = readText('native-android/java/com/meoo/hutbhub/open/glass/HutbLiquidGlassView.kt');
  assert.match(glass, /package com\.meoo\.hutbhub\.open\.glass/);
  assert.match(glass, /BackdropRegistry\.resolveSafeSource/);

  const reveal = readText('native-android/java/com/meoo/hutbhub/open/glass/ThemeRevealOverlay.kt');
  assert.match(reveal, /fun isAnimating\(\): Boolean/);
  assert.match(reveal, /SOFT_EDGE = 0\.4f/);
  assert.match(reveal, /hutb_open_boot_prefs/);
  assert.match(reveal, /drawMorphingOrbOverlay/);
});

test('嵌入式 HUTB AI（基于 GPL-3.0 Agora）、三套风格、8 色色盘、玻璃滑块与原生 120fps 详情弹层完整', () => {
  // 1. Embedded HUTB AI wiring & GPL-3.0 attribution
  assert.equal(fs.existsSync(path.join(ROOT, 'native-android/agora-embedded/app/build.gradle.kts')), true);
  const cloneKt = readText(
    'native-android/agora-embedded/app/src/main/java/com/newoether/agora/data/MessageAttachmentCloneSession.kt',
  );
  assert.match(cloneKt, /com\.meoo\.hutbhub\.open\.agora\.fileprovider/);
  assert.doesNotMatch(cloneKt, /com\.meoo\.hutbhub\.agora\.fileprovider/);

  const tabsLayout = readText('src/app/(tabs)/_layout.tsx');
  assert.match(tabsLayout, /<Tabs\.Screen name="ai"/);
  assert.match(tabsLayout, /lazy:\s*false/);
  assert.match(tabsLayout, /freezeOnBlur:\s*true/);

  const tabBar = readText('src/components/BouncyTabBar.tsx');
  assert.match(tabBar, /name: 'ai'/);
  assert.match(tabBar, /openNativeAgora\(\)/);
  assert.match(tabBar, /variant="lens"/);
  assert.match(tabBar, /FLOATING_TAB_CLEARANCE = 114/);

  const drawer = readText('src/providers/DrawerProvider.tsx');
  assert.match(drawer, /label="AI 对话"/);
  assert.match(drawer, /openNativeAgora\(\)/);
  assert.match(drawer, /label="设置"/);
  assert.match(drawer, /pushPage\('\/settings'\)/);
  assert.match(drawer, /重新导入课表/);

  for (const rel of ['src/app/(tabs)/ai.tsx', 'src/app/(tabs)/profile.tsx', 'src/app/settings.tsx', 'README.md']) {
    assert.match(readText(rel), /https:\/\/github\.com\/newo-ether\/Agora/);
  }

  const plugin = readText('plugins/withHutbNative.js');
  assert.match(plugin, /includeBuild\("agora-embedded\/build-logic"\)/);
  assert.match(plugin, /implementation\(project\(':agora-app'\)\)/);
  assert.match(plugin, /class MainApplication : AgoraApplication\(\), ReactApplication/);
  assert.match(plugin, /minSdkVersion 26/);
  assert.match(plugin, /-keep class com\.newoether\.agora\.MainActivity/);

  // 2. 3 UI styles + 4-mode accent themes (8 presets / 24h / custom / wallpaper) + 轻盈灵动 / 晴空蓝
  assert.equal(theme.TELEGRAM_ACCENT_PRESETS.length, 8);
  assert.equal(theme.shadow.card.elevation, 0);
  const emeraldLight = theme.paletteForTheme('light', 'telegram', 'emerald');
  assert.equal(emeraldLight.primary, '#239853');

  const tp = readText('src/providers/ThemeProvider.tsx');
  assert.match(tp, /label: '轻盈灵动'/);
  assert.match(tp, /REVEAL_DURATION_MS = 450/);
  assert.doesNotMatch(tp, /Appearance\.setColorScheme\(/);

  const themeSrc = readText('src/theme.ts');
  assert.match(themeSrc, /label: '晴空蓝'/);
  assert.doesNotMatch(themeSrc, /电报蓝/);

  const settingsPage = readText('src/app/settings.tsx');
  assert.match(settingsPage, /<UiStyleControl/);
  assert.match(settingsPage, /<ThemeAccentControl/);
  assert.match(settingsPage, /<GlassTuningControl/);
  assert.match(settingsPage, /已切换为轻盈灵动风格/);
  assert.doesNotMatch(settingsPage, /\bTelegram\b/);

  const profile = readText('src/app/(tabs)/profile.tsx');
  assert.match(profile, /router\.push\('\/settings'\)/);
  assert.doesNotMatch(profile, /\bTelegram\b/);

  // 3. Native 120fps Spring CourseDetailOverlay + Wallpaper Accent + AI Clockwork Art + Postmark + Per-week Course Colors
  const overlay = readText('native-android/java/com/meoo/hutbhub/open/glass/CourseDetailOverlay.kt');
  assert.match(overlay, /package com\.meoo\.hutbhub\.open\.glass/);
  assert.match(overlay, /internal object CourseDetailOverlayController/);
  assert.match(overlay, /SpringCurveInterpolator/);
  assert.match(overlay, /buildDimensionalCardBackground/);
  assert.match(overlay, /View\.LAYER_TYPE_HARDWARE/);
  assert.match(overlay, /addOnPreDrawListener/);
  assert.match(overlay, /OnBackPressedCallback/);

  const nativeMod = readText('native-android/java/com/meoo/hutbhub/open/nativebridge/HutbNativeModule.kt');
  assert.match(nativeMod, /WindowInsetsControllerCompat/);
  assert.match(nativeMod, /fun showCourseDetail\(/);
  assert.match(nativeMod, /fun openAgoraActivity\(/);
  assert.match(nativeMod, /fun getWallpaperAccentColor\(/);
  assert.match(nativeMod, /"wallpaperAccentHex" to/);
  assert.match(nativeMod, /"glassTranslucency" to/);
  assert.match(nativeMod, /"themeAccent" to/);

  const byokArt = readText('native-android/agora-embedded/app/src/main/java/com/newoether/agora/ui/onboarding/ByokIllustration.kt');
  assert.match(byokArt, /ClockworkArt/);
  const postmark = readText('src/components/CampusPostmark.tsx');
  assert.match(postmark, /brand-mark\.png/);
  assert.match(postmark, /课间邮局/);

  const courseColors = require('../src/services/courseColors.ts');
  const encoded = theme.encodeCourseColor('#A7C7E7');
  assert.equal(theme.customCourseHex(encoded), '#A7C7E7');
  assert.equal(
    courseColors.courseColorForWeek({ colorIndex: 2, weekColors: { 5: encoded } }, 5),
    encoded,
  );
  assert.equal(
    courseColors.courseColorForWeek({ colorIndex: 2, weekColors: { 5: encoded } }, 6),
    2,
  );

  const imp = readText('src/app/import.tsx');
  assert.match(imp, /ImportProgressOverlay|ImportMinimizedPill/);
});
