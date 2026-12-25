/**
 * 课表提取脚本自测：用一份「强智新版课表」结构的假 DOM 跑 SCHEDULE_EXTRACT_JS。
 * 关键点：格子没有 name="kbDataTd"，只有 class="kbcontent1" 的 div，文本靠 innerText 换行分段。
 * 运行：node tmp/test_extract_js.mjs
 */
import fs from 'node:fs';

const src = fs.readFileSync(new URL('../src/config/jw.ts', import.meta.url), 'utf8');
const start = src.indexOf('export const SCHEDULE_EXTRACT_JS = `');
if (start < 0) throw new Error('找不到 SCHEDULE_EXTRACT_JS');
const bodyStart = src.indexOf('`', start + 'export const SCHEDULE_EXTRACT_JS ='.length) + 1;
const end = src.indexOf('`;\n', bodyStart);
let code = src.slice(bodyStart, end);
// 模板字符串里的转义在真实运行时会被还原，这里近似还原一次
code = code.replace(/\\\\/g, '\\');

// ---- 极简 DOM ----
function el(tagName, text, attrs = {}, children = []) {
  const node = {
    tagName: tagName.toUpperCase(),
    children,
    textContent: text ?? children.map((c) => c.textContent).join(''),
    innerText: text ?? children.map((c) => c.innerText ?? c.textContent).join('\n'),
    className: attrs.className || '',
    id: attrs.id || '',
    getAttribute: (k) => (attrs[k] == null ? null : String(attrs[k])),
    querySelector: () => null,
    querySelectorAll: () => [],
    outerHTML: `<${tagName}>${text ?? ''}</${tagName}>`,
  };
  return node;
}

function cellsRow(tds) {
  return { ...el('tr', ''), children: tds };
}

function courseCell(lines, attrs = {}) {
  // 强智：div.kbcontent1 若干段
  const inner = lines.map((t) => el('div', t, { className: 'kbcontent1' }));
  const td = el('td', null, attrs, inner);
  td.innerText = lines.join('\n');
  td.textContent = lines.join('');
  return td;
}

function buildTable() {
  const header = cellsRow([
    el('td', '节次'),
    el('td', '星期一'),
    el('td', '星期二'),
    el('td', '星期三'),
    el('td', '星期四'),
    el('td', '星期五'),
    el('td', '星期六'),
    el('td', '星期日'),
  ]);
  const empty = () => el('td', '');
  const rows = [header];
  const labels = ['0102节', '0304节', '0506节', '0708节', '0910节', '1112节'];
  for (let i = 0; i < 9; i++) {
    const label = labels[i] || `${i * 2 + 1}${i * 2 + 2}节`;
    if (i === 1) {
      // 星期一的 1-2 节被上一行 rowspan 占住 → 这一行只有 6 个格子，从星期二开始
      const tds = [el('td', label), courseCell(['大学英语', '李四', '1-8周(单)', '外语楼B203'])];
      for (let k = 0; k < 5; k++) tds.push(empty());
      rows.push(cellsRow(tds));
      continue;
    }
    const tds = [el('td', label)];
    for (let d = 0; d < 7; d++) tds.push(empty());
    if (i === 0) {
      // 周一 1-2 节：高等数学A，跨 2 行（rowspan=2）
      tds[1] = courseCell(['高等数学A', '张三', '1-16周', '教学楼A101'], { rowspan: 2 });
    }
    if (i === 3) {
      // 周三 7-8 节：强智会把多门课塞进同一个 td
      tds[3] = courseCell(['体育', '王五', '3-16周', '操场']);
    }
    rows.push(cellsRow(tds));
  }
  const table = el('table', null, { id: 'kbtable', className: 'Nsb_r_list' }, rows);
  table.querySelectorAll = (sel) => {
    if (sel === 'tbody tr' || sel === 'tr') return rows;
    if (sel === 'td' || sel === 'th,td') return rows.flatMap((r) => r.children);
    return [];
  };
  return table;
}

const table = buildTable();
const doc = {
  title: '个人课表',
  location: { href: 'http://jwgl.hutb.edu.cn/jsxsd/xskb/xskb_list.do' },
  querySelector: () => null,
  querySelectorAll: (sel) => (sel === 'table' ? [table] : []),
};
const win = {
  document: doc,
  frames: [],
  location: doc.location,
};

globalThis.window = win;
globalThis.document = doc;
globalThis.location = doc.location;

const result = new Function('window', 'document', 'location', `return ${code}`)(win, doc, doc.location);
const data = JSON.parse(result);
console.log('cells =', data.cells, '| picked =', JSON.stringify(data.picked));
console.log('items =', data.items.length);
for (const it of data.items) console.log(' -', it.day, '|', it.name, '|', it.detail.slice(0, 40));
const names = data.items.map((i) => i.name);
const ok =
  data.cells === 3 &&
  names.includes('高等数学A') &&
  names.includes('大学英语') &&
  names.includes('体育') &&
  !names.includes('节次') &&
  data.items.find((i) => i.name === '大学英语').day === 2 &&
  data.items.find((i) => i.name === '体育').day === 3;
console.log(ok ? '✅ 通过' : '❌ 未通过');
process.exit(ok ? 0 : 1);
