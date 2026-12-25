/**
 * SCHEDULE_EXTRACT_JS 边界回归：无节次列、rowspan+colspan、多行表头、导航表、学期 value。
 * 运行：node tmp/test_extract_js_edgecases.mjs
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';

const src = fs.readFileSync(new URL('../src/config/jw.ts', import.meta.url), 'utf8');
const start = src.indexOf('export const SCHEDULE_EXTRACT_JS = `');
const bodyStart = src.indexOf('`', start + 'export const SCHEDULE_EXTRACT_JS ='.length) + 1;
const end = src.indexOf('`;\n', bodyStart);
const code = src.slice(bodyStart, end).replace(/\\\\/g, '\\');

function el(tagName, text, attrs = {}, children = []) {
  return {
    tagName: tagName.toUpperCase(),
    children,
    textContent: text ?? children.map((child) => child.textContent).join(''),
    innerText: text ?? children.map((child) => child.innerText ?? child.textContent).join('\n'),
    className: attrs.className || '',
    id: attrs.id || '',
    getAttribute: (key) => (attrs[key] == null ? null : String(attrs[key])),
    querySelector: () => null,
    querySelectorAll: () => [],
    outerHTML: `<${tagName}>${text ?? ''}</${tagName}>`,
  };
}

function row(children) {
  return { ...el('tr', ''), children };
}

function course(lines, attrs = {}) {
  const td = el('td', null, attrs, lines.map((text) => el('div', text)));
  td.innerText = lines.join('\n');
  td.textContent = lines.join(' ');
  return td;
}

function empty(attrs = {}) {
  return el('td', '', attrs);
}

function table(rows, attrs = {}) {
  const result = el('table', null, attrs, rows);
  result.querySelectorAll = (selector) => {
    if (selector === 'tbody tr' || selector === 'tr') return rows;
    if (selector === 'td' || selector === 'th,td') return rows.flatMap((item) => item.children);
    return [];
  };
  return result;
}

function weekdays(withSection = true) {
  return row([
    ...(withSection ? [el('th', '节次')] : []),
    ...['一', '二', '三', '四', '五', '六', '日'].map((day) => el('th', `星期${day}`)),
  ]);
}

function extract(tables) {
  const selected = { value: '2026-2027-1', textContent: '2026-2027学年第1学期' };
  const termSelect = { selectedIndex: 0, options: [selected] };
  const doc = {
    title: '个人课表',
    location: { href: 'http://jwgl.hutb.edu.cn/jsxsd/xskb/xskb_list.do' },
    querySelector: (selector) => (selector === 'select#xnxq01id' ? termSelect : null),
    querySelectorAll: (selector) => (selector === 'table' ? tables : []),
  };
  const win = { document: doc, frames: [], location: doc.location };
  const serialized = new Function('window', 'document', 'location', `return ${code}`)(win, doc, doc.location);
  return JSON.parse(serialized);
}

const math = () => course(['高等数学', '张三', '1-16周', '一教101', '[01-02]节']);
const english = () => course(['大学英语', '李四', '1-16周', '二教201', '[01-02]节']);

test('无节次列从第 0 列开始映射星期，学期取 option.value', () => {
  const grid = table([
    weekdays(false),
    row([math(), english(), empty(), empty(), empty(), empty(), empty()]),
  ]);
  const result = extract([grid]);
  assert.equal(result.term, '2026-2027-1');
  assert.equal(result.cells, 2, JSON.stringify(result));
  assert.deepEqual(result.items.map((item) => [item.name, item.day]), [
    ['高等数学', 1],
    ['大学英语', 2],
  ]);
});

test('rowspan=2 且 colspan=2 为下一行同时占两列', () => {
  const grid = table([
    weekdays(true),
    row([
      el('td', '1-2', { rowspan: 2 }),
      course(['高等数学', '张三', '1-16周', '一教101', '[01-02]节'], { rowspan: 2, colspan: 2 }),
      empty(), empty(), empty(), empty(), empty(),
    ]),
    row([english(), empty(), empty(), empty(), empty(), empty(), empty()]),
  ]);
  const result = extract([grid]);
  assert.equal(result.items.find((item) => item.name === '大学英语')?.day, 3);
  assert.equal(result.cells, 2);
});

test('多行表头不产生「上午」课程，也不计入 cells', () => {
  const grid = table([
    row([el('td', '节次'), el('td', '上午', { colspan: 7 })]),
    weekdays(true),
    row([el('td', '1-2'), math(), empty(), empty(), empty(), empty(), empty(), empty()]),
  ]);
  const result = extract([grid]);
  assert.equal(result.cells, 1);
  assert.deepEqual(result.items.map((item) => item.name), ['高等数学']);
});

test('带大量周字的大导航表不能挤掉真正课表', () => {
  const navRows = Array.from({ length: 40 }, () =>
    row(Array.from({ length: 8 }, () => el('td', '每周菜单'))),
  );
  const nav = table(navRows);
  const grid = table([
    weekdays(true),
    row([el('td', '1-2'), math(), empty(), empty(), empty(), empty(), empty(), empty()]),
  ]);
  const result = extract([nav, grid]);
  assert.equal(result.cells, 1);
  assert.deepEqual(result.items.map((item) => item.name), ['高等数学']);
});
