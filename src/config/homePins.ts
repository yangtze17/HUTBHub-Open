export type HomePinKey = 'express' | 'toolbox' | 'widgets';

export type HomePinTint = 'crimson' | 'primary' | 'teal' | 'gold';

export interface HomePinMeta {
  key: HomePinKey;
  href: '/express' | '/toolbox' | '/widgets';
  drawerLabel: string;
  homeLabel: string;
  icon: string;
  tint: HomePinTint;
  group: 'tool';
}

export const HOME_PIN_LIST: readonly HomePinMeta[] = [
  {
    key: 'express',
    href: '/express',
    drawerLabel: '取快递',
    homeLabel: '取快递',
    icon: 'package',
    tint: 'crimson',
    group: 'tool',
  },
  {
    key: 'toolbox',
    href: '/toolbox',
    drawerLabel: '百宝箱',
    homeLabel: '百宝箱',
    icon: 'toolbox',
    tint: 'primary',
    group: 'tool',
  },
  {
    key: 'widgets',
    href: '/widgets',
    drawerLabel: '桌面小组件',
    homeLabel: '桌面小组件',
    icon: 'widgets',
    tint: 'teal',
    group: 'tool',
  },
] as const;

export const HOME_PIN_MAP: Record<HomePinKey, HomePinMeta> = HOME_PIN_LIST.reduce(
  (acc, item) => {
    acc[item.key] = item;
    return acc;
  },
  {} as Record<HomePinKey, HomePinMeta>,
);

/** 默认固定在「今日」主页的二级工具入口 */
export const DEFAULT_HOME_PINS: readonly HomePinKey[] = ['express', 'toolbox'] as const;

const VALID_KEYS = new Set<string>(HOME_PIN_LIST.map((item) => item.key));

export function normalizeHomePins(raw: unknown): HomePinKey[] {
  if (raw == null || !Array.isArray(raw)) return [...DEFAULT_HOME_PINS];
  const seen = new Set<HomePinKey>();
  const out: HomePinKey[] = [];
  for (const v of raw) {
    if (typeof v === 'string' && VALID_KEYS.has(v)) {
      const k = v as HomePinKey;
      if (!seen.has(k)) {
        seen.add(k);
        out.push(k);
      }
    }
  }
  return out;
}

export function toggleHomePin(
  current: readonly HomePinKey[],
  key: HomePinKey,
): { next: HomePinKey[]; pinned: boolean } {
  if (current.includes(key)) {
    return { next: current.filter((k) => k !== key), pinned: false };
  }
  return { next: [...current, key], pinned: true };
}

type Listener = (pins: HomePinKey[]) => void;
const listeners = new Set<Listener>();

export function subscribeHomePins(fn: Listener): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function emitHomePins(pins: HomePinKey[]): void {
  for (const fn of listeners) fn(pins);
}
