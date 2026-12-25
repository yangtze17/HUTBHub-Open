import type { ServiceIssue } from '@/types';

type Rule = {
  category: ServiceIssue['category'];
  title: string;
  hint: string;
  test: RegExp;
};

function pick(raw: string, rules: Rule[], fallback: Omit<ServiceIssue, 'raw'>): ServiceIssue {
  const text = raw.trim();
  const hit = rules.find((rule) => rule.test.test(text));
  if (hit) return { category: hit.category, title: hit.title, hint: hit.hint, raw: text };
  return { ...fallback, raw: text };
}

/** 教务导入失败归因 */
const IMPORT_RULES: Rule[] = [
  {
    category: 'auth',
    title: '账号或会话需要重新登录',
    hint: '教务会话可能已失效或密码有误，请确认统一身份认证账号密码并在教务网页内重新登录。',
    test: /(登录页|会话|未登录|重新登录|统一身份认证|ticket|401|403|1000|1003|1006|密码错误|账号.*不存在|修改密码)/i,
  },
  {
    category: 'network',
    title: '没连上学校服务器',
    hint: '教务网页接口走学校网络，请确认网络畅通后重试；在校外访问时通常需要校园网或 VPN。',
    test: /(网络|超时|timeout|timed out|连接|ERR_|HTTP\s*[45]\d\d|加载失败|空响应|failed to fetch|密钥|公钥)/i,
  },
  {
    category: 'structure',
    title: '教务页面结构对不上',
    hint: '多半是教务改版导致选择器失配。先确认登录后停在正确的教务页面，再重试一次。',
    test: /(解析|JSON|网格|不是课表页|改版|结构|字段|注入)/i,
  },
  {
    category: 'empty',
    title: '页面抓到了，但没有数据',
    hint: '本学期可能还没排课或没出成绩。去教务主页确认当前学期，再回来导入。',
    test: /(未找到|0 条|没有|空|无数据)/i,
  },
];

export function classifyImportIssue(raw?: string): ServiceIssue | null {
  const text = (raw ?? '').trim();
  if (!text) return null;
  return pick(text, IMPORT_RULES, {
    category: 'unknown',
    title: '导入没有完成',
    hint: '先重试一次；连续失败时把下面的原始提示记下来，便于定位是教务侧还是网络侧的问题。',
  });
}

export const ISSUE_ICON: Record<ServiceIssue['category'], string> = {
  auth: 'key',
  network: 'wifi',
  structure: 'alert',
  empty: 'file',
  config: 'settings',
  unknown: 'alert',
};
