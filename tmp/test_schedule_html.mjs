/**
 * 离线验证 parseScheduleHtml / parseLabScheduleHtml / toCourse（含 2026-12-18 线上实测 #kbtable 与 #tbKxkc 结构）。
 * 使用 TypeScript 编译器直接转译源码执行，零脆弱正则剥离。
 * 运行：node tmp/test_schedule_html.mjs
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const Module = require('node:module');
const ts = require('typescript');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const origResolve = Module._resolveFilename;
Module._resolveFilename = function resolveWithAlias(request, parent, ...rest) {
  const resolved = request.startsWith('@/') ? path.join(ROOT, 'src', request.slice(2)) : request;
  return origResolve.call(this, resolved, parent, ...rest);
};
require.extensions['.ts'] = (module, filename) => {
  const output = ts.transpileModule(readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    fileName: filename,
  }).outputText;
  module._compile(output, filename);
};

const { parseScheduleHtml, parseLabScheduleHtml, toCourse, splitImportedScheduleCourses } = require('../src/services/parsers.ts');

/* ---------- 样本 1：强智标准课表（含 rowspan 合并 + 一格两门课） ---------- */
const html = `
<html><body>
<select id="xnxq01id" name="xnxq01id">
  <option value="2026-2027-1" selected>2026-2027学年第1学期</option>
  <option value="2025-2026-2">2025-2026学年第2学期</option>
</select>
<table id="kbtable">
  <tr><th>节次</th><th>星期一</th><th>星期二</th><th>星期三</th><th>星期四</th><th>星期五</th><th>星期六</th><th>星期日</th></tr>
  <tr>
    <td rowspan="2">1-2</td>
    <td name="kbDataTd"><ul><li class="courselists-item"><span class="qz-hasCourse-title">高等数学A(1)</span><span class="qz-hasCourse-abbrinfo">@张老师 1-16周(单) 第1-2节 地点:三教201</span></li></ul></td>
    <td name="kbDataTd"></td>
    <td name="kbDataTd"><ul>
      <li class="courselists-item"><span class="qz-hasCourse-title">大学英语</span><span class="qz-hasCourse-abbrinfo">@李老师 1-16周 第1-2节 地点:一教101</span></li>
      <li class="courselists-item"><span class="qz-hasCourse-title">体育</span><span class="qz-hasCourse-abbrinfo">@王老师 1-8周 第1-2节 地点:操场</span></li>
    </ul></td>
    <td name="kbDataTd"></td><td name="kbDataTd"></td><td name="kbDataTd"></td><td name="kbDataTd"></td><td name="kbDataTd"></td>
  </tr>
  <tr>
    <td name="kbDataTd"></td>
    <td name="kbDataTd"><ul><li class="courselists-item"><span class="qz-hasCourse-title">线性代数</span><span class="qz-hasCourse-abbrinfo">@赵老师 1-16周 第1-2节 地点:三教305</span></li></ul></td>
    <td name="kbDataTd"></td><td name="kbDataTd"></td><td name="kbDataTd"></td><td name="kbDataTd"></td><td name="kbDataTd"></td><td name="kbDataTd"></td>
  </tr>
  <tr>
    <td>3-4</td>
    <td name="kbDataTd"></td><td name="kbDataTd"></td><td name="kbDataTd"></td>
    <td name="kbDataTd"><ul><li class="courselists-item"><span class="qz-hasCourse-title">数据结构</span><span class="qz-hasCourse-abbrinfo">@陈老师 1-16周(双) 第3-4节 地点:实验楼B302</span></li></ul></td>
    <td name="kbDataTd"></td><td name="kbDataTd"></td><td name="kbDataTd"></td>
  </tr>
</table>
</body></html>`;

const r = parseScheduleHtml(html);
console.log('理论课表 cells =', r.cells, 'items =', r.items.length, 'terms =', r.terms.length);
console.log('节次标签 =', r.sectionLabels);
console.log('学期选项 =', r.terms.map((t) => `${t.value}${t.selected ? '*' : ''}`).join(', '));
for (const it of r.items) console.log(`  周${it.day} | ${it.name} | ${it.detail}`);

const expect = [
  { day: 1, name: '高等数学A' },
  { day: 3, name: '大学英语' },
  { day: 3, name: '体育' },
  { day: 2, name: '线性代数' },
  { day: 4, name: '数据结构' },
];
let ok = r.items.length === expect.length;
expect.forEach((e, i) => {
  const got = r.items[i];
  if (!got || got.day !== e.day || got.name !== e.name) {
    ok = false;
    console.log(`  ✗ 第 ${i + 1} 条期望 周${e.day}/${e.name}，实际 ${got ? `周${got.day}/${got.name}` : '缺失'}`);
  }
});
if (r.cells !== 4) { ok = false; console.log('  ✗ cells 只应统计 4 个有课程内容的格子，实际', r.cells); }
if (r.terms.length !== 2 || !r.terms[0].selected) { ok = false; console.log('  ✗ 学期下拉解析异常'); }

/* ---------- 样本 2：实验课表（无星期列，星期写在文本里） ---------- */
const labHtml = `
<table>
  <tr><th>课程</th><th>时间</th><th>地点</th></tr>
  <tr><td>大学物理实验</td><td>星期一 第3-4节 1-16周</td><td>物理实验中心</td></tr>
  <tr><td>化学实验</td><td>星期三 第5-6节 1-8周</td><td>化学楼</td></tr>
</table>`;
const lab = parseLabScheduleHtml(labHtml);
console.log('\n实验课表 cells =', lab.cells, 'items =', lab.items.length);
for (const it of lab.items) console.log(`  ${it.name} | ${it.detail}`);
if (lab.items.length !== 2) { ok = false; console.log('  ✗ 实验课表条数不对'); }

/* ---------- 样本 3：非课表页（登录页）应返回 cells=0 ---------- */
const login = '<html><head><title>湖南工商大学教务一体化服务平台</title></head><body><input id="userAccount"><input id="userPwd"></body></html>';
const none = parseScheduleHtml(login);
if (none.cells !== 0) { ok = false; console.log('  ✗ 登录页应判为 cells=0'); }

const check = (condition, message) => {
  if (!condition) {
    ok = false;
    console.log(`  ✗ ${message}`);
  }
};

/* 样本 4：无节次列时 base=0，第一格就是周一，不能与理论课表共用 base=1。 */
const noSection = parseScheduleHtml(`
<table>
  <tr><th>星期一</th><th>星期二</th><th>星期三</th><th>星期四</th><th>星期五</th><th>星期六</th><th>星期日</th></tr>
  <tr>
    <td>高等数学 @张老师 1-16周 第1-2节 地点:一教101</td>
    <td>大学英语 @李老师 1-16周 第1-2节 地点:二教201</td>
    <td></td><td></td><td></td><td></td><td></td>
  </tr>
</table>`);
check(noSection.items.length === 2, `无节次列应解析 2 门课，实际 ${noSection.items.length}`);
check(noSection.items[0]?.name === '高等数学' && noSection.items[0]?.day === 1, '无节次列第一格应为周一');
check(noSection.items[1]?.name === '大学英语' && noSection.items[1]?.day === 2, '无节次列第二格应为周二');

/* 样本 5：rowspan=2 且 colspan=2 时，下一行必须同时给两列留位。 */
const spans = parseScheduleHtml(`
<table>
  <tr><th>节次</th><th>星期一</th><th>星期二</th><th>星期三</th><th>星期四</th><th>星期五</th><th>星期六</th><th>星期日</th></tr>
  <tr>
    <td rowspan="2">1-2</td>
    <td colspan="2" rowspan="2">高等数学 @张老师 1-16周 第1-2节 地点:一教101</td>
    <td></td><td></td><td></td><td></td><td></td>
  </tr>
  <tr>
    <td>大学英语 @李老师 1-16周 第3-4节 地点:二教201</td>
    <td></td><td></td><td></td><td></td><td></td><td></td>
  </tr>
</table>`);
const englishAfterSpan = spans.items.find((item) => item.name === '大学英语');
check(englishAfterSpan?.day === 3, `跨行跨列后的课程应落在周三，实际周${englishAfterSpan?.day ?? '缺失'}`);

/* 样本 6：多行表头中的「上午」不能被当成课程，cells 也不能把它算进去。 */
const multiHeader = parseScheduleHtml(`
<table>
  <tr><td>节次</td><td colspan="7">上午</td></tr>
  <tr><th>节次</th><th>星期一</th><th>星期二</th><th>星期三</th><th>星期四</th><th>星期五</th><th>星期六</th><th>星期日</th></tr>
  <tr><td>1-2</td><td>高等数学 @张老师 1-16周 第1-2节 地点:一教101</td><td></td><td></td><td></td><td></td><td></td><td></td></tr>
</table>`);
check(multiHeader.items.length === 1 && multiHeader.items[0]?.name === '高等数学', '多行表头只应产生一条课程');
check(multiHeader.cells === 1, `多行表头只应统计 1 个课程格，实际 ${multiHeader.cells}`);

/* 样本 7：大行数导航表不能靠分数挤掉带完整星期表头的真正课表。 */
const navRows = Array.from({ length: 40 }, () => '<tr><td>菜单</td><td>菜单</td><td>菜单</td><td>菜单</td><td>菜单</td><td>菜单</td><td>菜单</td><td>菜单</td></tr>').join('');
const withNav = parseScheduleHtml(`
<html><body>
<table>${navRows}</table>
<table>
  <tr><th>节次</th><th>星期一</th><th>星期二</th><th>星期三</th><th>星期四</th><th>星期五</th><th>星期六</th><th>星期日</th></tr>
  <tr><td>1-2</td><td>数据结构 @陈老师 1-16周 第1-2节 地点:实验楼302</td><td></td><td></td><td></td><td></td><td></td><td></td></tr>
</table>
</body></html>`);
check(withNav.items.length === 1 && withNav.items[0]?.name === '数据结构', '应跳过导航表并选择真正课表');

/* 样本 8：实验课表按表头列取课程名，空白课程格不能拿后面的地点顶替。 */
const labColumns = parseLabScheduleHtml(`
<table>
  <tr><th>课程</th><th>时间</th><th>地点</th></tr>
  <tr><td>大学物理实验</td><td>星期一 第3-4节 1-16周</td><td>物理实验中心</td></tr>
  <tr><td></td><td>星期三 第5-6节 1-8周</td><td>化学实验中心</td></tr>
</table>`);
check(labColumns.items.length === 1 && labColumns.items[0]?.name === '大学物理实验', '实验课空课程格不得拿地点冒充课程名');

/* 样本 9：2026-12-18 线上实测湖工商 #kbtable 原生双模板 HTML（kbcontent1 可见短版 + kbcontent 隐藏长版 + 周次下拉 + 备注行 + 同格双课） */
const hutbRealKbtable = `
<html><head><title>学期理论课表</title></head><body>
<form id="Form1" action="/jsxsd/xskb/xskb_list.do" method="post">
  <select id="zc" name="zc">
    <option value="">全部</option>
    <option value="1">第1周</option>
    <option value="2">第2周</option>
    <option value="17">第17周</option>
  </select>
  <select id="xnxq01id" name="xnxq01id">
    <option value="2026-2027-2">2026-2027-2</option>
    <option value="2026-2027-1" selected="selected">2026-2027-1</option>
    <option value="2025-2026-2">2025-2026-2</option>
  </select>
  <table id="kbtable" class="Nsb_r_list Nsb_table">
    <tr><th>&nbsp;</th><th>星期一</th><th>星期二</th><th>星期三</th><th>星期四</th><th>星期五</th><th>星期六</th><th>星期日</th></tr>
    <tr>
      <td>0102节</td>
      <td>
        <input type="hidden" name="jx0415zbdiv_1" value="AAAA-1-1-1">
        <input type="hidden" name="jx0415zbdiv_2" value="AAAA-1-1-2">
        <div id="AAAA-1-1-1" class="kbcontent1">
          马克思主义基本原理<br><font title="周次(节次)">1-16(周)</font><br><font title="教室">日新楼C405*</font><br><font title="班级">示例班2501</font><br>
        </div>
        <div id="AAAA-1-1-2" class="kbcontent" style="display:none">
          马克思主义基本原理<br><font title="老师">教师甲</font><br><font title="周次(节次)">1-16(周)</font><br><font title="教室">日新楼C405*</font><br>[01-02]节<br><font title="班级">示例班2501</font><br>
        </div>
      </td>
      <td>&nbsp;</td>
      <td>&nbsp;</td>
      <td>
        <div id="AAAA-1-4-1" class="kbcontent1">
          电路分析实验A<br><font title="周次(节次)">4-15(周)</font><br><font title="教室">实503（现代电子技术实验室）</font><br>
          ---------------------<br>
          创新实践课<br><font title="周次(节次)">16-18(周)</font><br><font title="教室">实验楼A201</font><br>
        </div>
        <div id="AAAA-1-4-2" class="kbcontent" style="display:none">
          电路分析实验A<br><font title="老师">教师乙</font><br><font title="周次(节次)">4-15(周)</font><br><font title="教室">实503（现代电子技术实验室）</font><br>[01-02]节<br><font title="班级">示例班2501</font><br>
          ---------------------<br>
          创新实践课<br><font title="老师">教师丙</font><br><font title="周次(节次)">16-18(周)</font><br><font title="教室">实验楼A201</font><br>[01-02]节<br><font title="班级">示例班2501</font><br>
        </div>
      </td>
      <td>&nbsp;</td><td>&nbsp;</td><td>&nbsp;</td>
    </tr>
    <tr>
      <td>0304节</td>
      <td>&nbsp;</td>
      <td>
        <!-- 仅含短版 kbcontent1 时，必须用第 0 列 0304节 兜底节次 -->
        <div id="AAAA-2-2-1" class="kbcontent1">
          大学英语（二）<br><font title="周次(节次)">1-16(单周)</font><br><font title="教室">外语楼B203</font><br><font title="班级">示例班2501</font><br>
        </div>
      </td>
      <td>&nbsp;</td><td>&nbsp;</td><td>&nbsp;</td><td>&nbsp;</td><td>&nbsp;</td>
    </tr>
    <tr>
      <td>备注</td>
      <td colspan="7">本学期课表说明：第1周周一为2026-09-07（不应被当成课程）</td>
    </tr>
  </table>
</form>
</body></html>`;

const hutbRes = parseScheduleHtml(hutbRealKbtable);
check(hutbRes.terms.length === 3, `学期下拉应仅保留 xnxq01id 的 3 个学期（不含 zc 1..17），实际 ${hutbRes.terms.length}`);
check(hutbRes.terms[1]?.value === '2026-2027-1' && hutbRes.terms[1]?.selected === true, '应正确识别当前选中学期 2026-2027-1');
check(hutbRes.cells === 3, `应统计 3 个有课格子（跳过备注行），实际 ${hutbRes.cells}`);
check(hutbRes.items.length === 4, `应解析出 4 条课块（绝不把 kbcontent1 与 kbcontent 重复计两遍），实际 ${hutbRes.items.length}`);

const hutbCourses = hutbRes.items.map((raw) => toCourse(raw, '2026-2027-1', 'theory')).filter(Boolean);
check(hutbCourses.length === 4, `4 条原始课块应全部落成 Course，实际 ${hutbCourses.length}`);
const c0 = hutbCourses[0];
check(c0?.name === '马克思主义基本原理', `课程名不得混入教师/教室/班级，实际 ${c0?.name}`);
check(c0?.teacher === '教师甲', `应从长版 <font title="老师"> 提取教师甲，实际 ${c0?.teacher}`);
check(c0?.room === '日新楼C405*', `教室应精确提取且不含班级名，实际 ${c0?.room}`);
check(c0?.startSection === 1 && c0?.endSection === 2 && c0?.weeks.length === 16, `第 1 门节次/周次异常: ${JSON.stringify(c0)}`);
const c1 = hutbCourses[1];
check(c1?.name === '电路分析实验A' && c1?.day === 4 && c1?.room === '实503（现代电子技术实验室）' && c1?.teacher === '教师乙', `含括号实验室名称提取异常: ${JSON.stringify(c1)}`);
const c3 = hutbCourses[3];
check(c3?.name === '大学英语（二）' && c3?.day === 2 && c3?.startSection === 3 && c3?.endSection === 4, `短版 kbcontent1 应借 0304节 兜底出 3-4 节: ${JSON.stringify(c3)}`);
check(c3?.weeks.join(',') === '1,3,5,7,9,11,13,15', `单周周次解析异常: ${c3?.weeks.join(',')}`);

const split = splitImportedScheduleCourses({ courses: hutbCourses, taskKind: 'theory', dedicatedLabPage: false });
check(split.theory.length === 2 && split.lab.length === 2, `理论/实验自动拆分应为 2+2，实际 ${split.theory.length}+${split.lab.length}`);

/* 样本 10：教务列表视图 #tbKxkc（8 列，上课时间与上课地点含多段 <br> 配对） */
const listViewHtml = `
<html><head><title>学期理论课表</title></head><body>
<select id="xnxq01id"><option value="2026-2027-1" selected>2026-2027-1</option></select>
<table id="tbKxkc" class="Nsb_r_list Nsb_table">
  <tr><th>学年学期</th><th>课程号</th><th>课程名称</th><th>班级名称</th><th>学分</th><th>上课时间</th><th>上课地点</th><th>授课教师</th></tr>
  <tr>
    <td>2026-2027-1</td><td>CS101</td><td>数据结构</td><td>示例班2501</td><td>3.5</td>
    <td>4-15(周) 星期一 01-02节<br>4-15(周) 星期三 05-06节</td>
    <td>三教201<br>实验楼B302</td>
    <td>教师丁</td>
  </tr>
</table>
</body></html>`;
const listRes = parseScheduleHtml(listViewHtml);
check(listRes.items.length === 2, `列表视图 2 段 <br> 应配对出 2 条课块，实际 ${listRes.items.length}`);
const listCourses = listRes.items.map((raw) => toCourse(raw, '2026-2027-1', 'theory')).filter(Boolean);
check(listCourses.length === 2, `列表视图应落成 2 条 Course，实际 ${listCourses.length}`);
check(
  listCourses[0]?.day === 1 && listCourses[0]?.startSection === 1 && listCourses[0]?.endSection === 2 && listCourses[0]?.room === '三教201' && listCourses[0]?.weeks[0] === 4,
  `列表视图第 1 段不应把 01-02节 混入周次，实际 ${JSON.stringify(listCourses[0])}`,
);
check(
  listCourses[1]?.day === 3 && listCourses[1]?.startSection === 5 && listCourses[1]?.endSection === 6 && listCourses[1]?.room === '实验楼B302',
  `列表视图第 2 段配对异常: ${JSON.stringify(listCourses[1])}`,
);

console.log(ok ? '\n✅ 全部断言通过' : '\n❌ 存在失败断言');
process.exit(ok ? 0 : 1);
