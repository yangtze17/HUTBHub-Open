/** 课程写入的学期守卫。运行：node tmp/test_course_store.cjs */
const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

const root = path.resolve(__dirname, '..');
const originalResolve = Module._resolveFilename;
Module._resolveFilename = function resolveWithAlias(request, parent, ...rest) {
  const resolved = request.startsWith('@/') ? path.join(root, 'src', request.slice(2)) : request;
  return originalResolve.call(this, resolved, parent, ...rest);
};
require.extensions['.ts'] = (module, filename) => {
  const output = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    fileName: filename,
  }).outputText;
  module._compile(output, filename);
};

let initCalls = 0;
let transactions = 0;
const deletes = [];
const fakeDb = {
  withTransactionAsync: async (work) => {
    transactions += 1;
    await work();
  },
  runAsync: async (sql, params) => {
    if (sql.startsWith('DELETE FROM courses')) deletes.push(params);
    return { changes: 0, lastInsertRowId: 0 };
  },
};
const originalLoad = Module._load;
Module._load = function loadWithMockedDatabase(request, parent, ...rest) {
  if (request === './database' && parent?.filename?.replace(/\\/g, '/').endsWith('/src/services/store.ts')) {
    return {
      initDatabase: async () => {
        initCalls += 1;
        return fakeDb;
      },
    };
  }
  return originalLoad.call(this, request, parent, ...rest);
};

const { replaceCourses } = require('../src/services/store.ts');

test('空学期在打开数据库前拒绝，且不执行事务', async () => {
  await assert.rejects(replaceCourses('', 'theory', []), /课程学期为空/);
  await assert.rejects(replaceCourses('   ', 'lab', []), /课程学期为空/);
  assert.equal(initCalls, 0);
  assert.equal(transactions, 0);
  assert.equal(deletes.length, 0);
});

test('有效学期仍按原事务先删后写，守卫不改变正常路径', async () => {
  await replaceCourses('2026-2027-1', 'theory', []);
  assert.equal(initCalls, 1);
  assert.equal(transactions, 1);
  assert.deepEqual(deletes, [['2026-2027-1', 'theory']]);
});
