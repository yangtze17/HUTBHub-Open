/**
 * 真机截图对应的最小课表回归：课程格可见，但文本没有“时间:/地点:”标签，
 * 周次写成 1-16(周)，节次写成 [01-02]节。
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import Module from 'node:module';
import ts from 'typescript';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { parseHTML } from 'linkedom';

const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL('..', import.meta.url));
const originalResolve = Module._resolveFilename;
Module._resolveFilename = function resolveWithAlias(request, parent, ...rest) {
  const resolved = request.startsWith('@/') ? path.join(root, 'src', request.slice(2)) : request;
  return originalResolve.call(this, resolved, parent, ...rest);
};
require.extensions['.ts'] = (module, filename) => {
  const output = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
    fileName: filename,
  }).outputText;
  module._compile(output, filename);
};

const { toCourse } = require('../src/services/parsers.ts');
const source = fs.readFileSync(new URL('../src/config/jw.ts', import.meta.url), 'utf8');
const marker = 'export const SCHEDULE_EXTRACT_JS = `';
const start = source.indexOf(marker);
const bodyStart = source.indexOf('`', start + marker.length - 1) + 1;
const end = source.indexOf('`;\n', bodyStart);
const code = source.slice(bodyStart, end).replace(/\\\\/g, '\\');

test('真实截图格式：DOM 课程块能落成课程，不再 14 条全部丢弃', () => {
  const html = `<!doctype html><html><body>
    <select id="xnxq01id"><option value="2026-2027-1" selected>2026-2027学年第1学期</option></select>
    <table id="kbtable">
      <tr><th>节次</th><th>星期一</th><th>星期二</th><th>星期三</th><th>星期四</th><th>星期五</th><th>星期六</th><th>星期日</th></tr>
      <tr><td rowspan="2">0102节</td>
        <td name="kbDataTd"><div>材料科学基础</div><div>(V)</div><div>张明（示范）</div><div>1-16(周)</div><div>乐知楼E106*(智慧)</div><div>[01-02]节</div><div>示范2501</div></td>
        <td name="kbDataTd"></td><td name="kbDataTd"></td><td name="kbDataTd"></td><td name="kbDataTd"></td><td name="kbDataTd"></td><td name="kbDataTd"></td>
      </tr>
      <tr><td name="kbDataTd"></td><td name="kbDataTd"><div>半导体物理及固体物理基础</div><div>张明</div><div>1-8周</div><div>乐知楼E201</div><div>[03-04]节</div></td><td name="kbDataTd"></td><td name="kbDataTd"></td><td name="kbDataTd"></td><td name="kbDataTd"></td><td name="kbDataTd"></td></tr>
    </table></body></html>`;
  const { document, window: domWindow } = parseHTML(html);
  const window = {
    document,
    frames: [],
    location: { href: 'http://jwgl.hutb.edu.cn/jsxsd/xskb/xskb_list.do' },
    getComputedStyle: () => ({ verticalAlign: '' }),
  };
  const result = JSON.parse(new Function('window', 'document', 'location', `return ${code}`)(
    window,
    document,
    window.location,
  ));
  assert.equal(result.ok, true);
  assert.equal(result.items.length, 2, JSON.stringify(result));
  assert.equal(result.items[0].day, 1);
  const first = toCourse(result.items[0], '2026-2027-1', 'theory');
  assert.ok(first, `课程被 toCourse 丢弃：${JSON.stringify(result.items[0])}`);
  assert.equal(first.name, '材料科学基础');
  assert.equal(first.teacher, '张明（示范）');
  assert.equal(first.room, '乐知楼E106*(智慧)');
  assert.equal(first.startSection, 1);
  assert.equal(first.endSection, 2);
  assert.equal(first.weeks[0], 1);
  assert.equal(first.weeks.at(-1), 16);
  assert.equal(first.weeks.length, 16);

  const second = toCourse(result.items[1], '2026-2027-1', 'theory');
  assert.ok(second, '第二条无标签课程也不应被丢弃');
  assert.equal(second.day, 2);
  assert.equal(second.startSection, 3);
  assert.equal(second.endSection, 4);
  assert.equal(second.weeks.length, 8);
});

test('课表主路径只注入 DOM，不再先请求课表接口', () => {
  const importer = fs.readFileSync(new URL('../src/app/import.tsx', import.meta.url), 'utf8');
  const start = importer.indexOf("if (pending === 'schedule' || pending === 'lab')");
  const end = importer.indexOf("if (pending === 'scores')", start);
  const branch = importer.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.match(branch, /DOM 主路径注入/);
  assert.doesNotMatch(branch, /scheduleFetchJs|labScheduleFetchJs|runDomFallback/);
});
