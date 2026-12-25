/** parseWeeks 回归测试。运行：node tmp/test_parseweeks.mjs */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

const source = readFileSync(new URL('../src/services/parsers.ts', import.meta.url), 'utf8');
const start = source.indexOf('export function parseWeeks(');
if (start < 0) throw new Error('找不到 parseWeeks');
let brace = source.indexOf('{', start);
let depth = 0;
let end = -1;
for (let i = brace; i < source.length; i += 1) {
  if (source[i] === '{') depth += 1;
  if (source[i] === '}') {
    depth -= 1;
    if (depth === 0) {
      end = i + 1;
      break;
    }
  }
}
if (end < 0) throw new Error('parseWeeks 括号不闭合');
const functionSource = `${source.slice(start, end)}\nexport { parseWeeks };`;
const compiled = ts.transpileModule(functionSource, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const module = { exports: {} };
new Function('exports', 'module', 'require', compiled)(module.exports, module, require);
const { parseWeeks } = module.exports;

const cases = [
  ['1-16周(单)', [1, 3, 5, 7, 9, 11, 13, 15]],
  ['1-8(单),10-16(双)', [1, 3, 5, 7, 10, 12, 14, 16]],
  ['2,4,6周', [2, 4, 6]],
  ['单周', [1, 3, 5, 7, 9, 11, 13, 15, 17, 19]],
  ['双周', [2, 4, 6, 8, 10, 12, 14, 16, 18, 20]],
  ['1-4周(单双周)', [1, 2, 3, 4]],
  ['第3-5周', [3, 4, 5]],
  ['1—3周', [1, 2, 3]],
  ['1~3周', [1, 2, 3]],
  ['31-32周', []],
  ['无周次信息', []],
];

for (const [input, expected] of cases) {
  test(`parseWeeks(${JSON.stringify(input)})`, () => {
    assert.deepEqual(parseWeeks(input), expected);
  });
}
