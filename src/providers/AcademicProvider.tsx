import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { AcademicSnapshot, Course, ExamEntry, ScoreRecord, StudentCard } from '@/types';
import { getAllSettings, getCourseTerms, getCourses, getExams, getScores, setSetting } from '@/services/store';
import { initDatabase } from '@/services/database';
import { inferCalendarTermKey, periodsForCampus, type CampusKey, type SeasonMode } from '@/config/school';
import { resolveTermStart } from '@/services/academic';
import { buildWidgetSnapshot } from '@/services/widgetSync';
import { syncNativeWidgetSnapshot } from '@/services/nativeBridge';

function isStaleCalendar(term: string, termStart: string, now = new Date()): boolean {
  const year = now.getFullYear();
  const tm = /^(\d{4})-(\d{4})-([12])$/.exec((term || '').trim());
  if (tm && Number(tm[2]) < year - 1) return true;
  const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec((termStart || '').trim());
  if (dm) {
    const startDate = new Date(Number(dm[1]), Number(dm[2]) - 1, Number(dm[3]));
    if (!Number.isNaN(startDate.getTime()) && (now.getTime() - startDate.getTime()) / 86_400_000 > 400) {
      return true;
    }
  }
  return false;
}

const INITIAL: Omit<AcademicSnapshot, 'refresh'> = {
  loading: true,
  courses: [],
  scores: [],
  exams: [],
  currentTerm: '',
  termStart: '',
  totalWeeks: 20,
  profile: null,
  campus: 'south',
  seasonMode: 'auto',
  hasCustomPeriods: false,
  periods: periodsForCampus('south', 'auto'),
  lastImportAt: 0,
  hasImportedSchedule: false,
  showLabCourses: true,
};

const AcademicContext = createContext<AcademicSnapshot | null>(null);

void initDatabase().catch(() => {});

/**
 * 教务数据共享快照（单次批量 SQL 读取 + 同步更新课表桌面小组件）。
 */
export function AcademicProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState(INITIAL);

  const refresh = useCallback(async () => {
    try {
      const settings = await getAllSettings();
      const campus: CampusKey = settings.campus === 'north' ? 'north' : 'south';
      const seasonMode: SeasonMode =
        settings.seasonMode === 'summer' || settings.seasonMode === 'winter' ? settings.seasonMode : 'auto';
      const rawCustomPeriods = Array.isArray(settings.periods) ? settings.periods : [];
      let hasCustomPeriods = rawCustomPeriods.length >= 8;
      if (rawCustomPeriods.length > 0 && rawCustomPeriods.length < 8) {
        hasCustomPeriods = false;
        void setSetting('periods', []).catch(() => {});
      }
      const resolvedPeriods = hasCustomPeriods ? rawCustomPeriods : periodsForCampus(campus, seasonMode);
      let termForQuery = settings.currentTerm || '';
      let resolvedTermStart = settings.termStart || '';
      let resolvedTotalWeeks = settings.totalWeeks || 20;
      const storedTerms = await getCourseTerms();
      if (!termForQuery) {
        termForQuery = storedTerms[0] ?? '';
      }
      if (isStaleCalendar(termForQuery, resolvedTermStart)) {
        const curCourses = termForQuery ? await getCourses(termForQuery) : [];
        const fresherStored = storedTerms.find((t) => !isStaleCalendar(t, ''));
        if (curCourses.length === 0 || fresherStored) {
          const targetTerm = fresherStored || inferCalendarTermKey();
          const targetStart = resolveTermStart(targetTerm);
          termForQuery = targetTerm;
          resolvedTermStart = targetStart;
          resolvedTotalWeeks = 20;
          void Promise.all([
            setSetting('currentTerm', targetTerm),
            setSetting('termStart', targetStart),
            setSetting('termStartTerm', targetTerm),
            setSetting('totalWeeks', 20),
          ]).catch(() => {});
        }
      }
      const [cs, sc, ex] = await Promise.all([
        getCourses(termForQuery),
        getScores(),
        getExams(termForQuery || undefined),
      ]);
      const next = {
        loading: false,
        courses: cs as Course[],
        scores: sc as ScoreRecord[],
        exams: ex as ExamEntry[],
        currentTerm: termForQuery,
        termStart: resolvedTermStart,
        totalWeeks: resolvedTotalWeeks,
        profile: (settings.profile ?? null) as StudentCard | null,
        campus,
        seasonMode,
        hasCustomPeriods,
        periods: resolvedPeriods,
        lastImportAt: settings.lastImportAt || 0,
        hasImportedSchedule:
          cs.some((course) => !course.isCustom) ||
          (Array.isArray(settings.importedScheduleTerms) && settings.importedScheduleTerms.includes(termForQuery)),
        showLabCourses: settings.showLabCourses !== false,
      };
      setState(next);

      void syncNativeWidgetSnapshot(
        buildWidgetSnapshot({
          courses: next.courses,
          periods: next.periods,
          campus: next.campus,
          termStart: next.termStart,
          totalWeeks: next.totalWeeks,
          showLabCourses: next.showLabCourses,
        }),
      );
    } catch (e) {
      console.warn('[academic] 读取本地数据失败', e);
      setState((prev) => ({ ...prev, loading: false }));
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return <AcademicContext.Provider value={{ ...state, refresh }}>{children}</AcademicContext.Provider>;
}

export function useAcademicSnapshot(): AcademicSnapshot {
  const ctx = useContext(AcademicContext);
  if (!ctx) throw new Error('AcademicProvider 未挂载');
  return ctx;
}
