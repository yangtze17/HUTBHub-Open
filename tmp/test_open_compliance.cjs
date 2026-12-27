/**
 * 开源版合规与脱敏强守卫：
 * 扫描全仓库全部文本与资源文件，确保绝对不含：
 *  1. 任何第三方商业水控/洗衣/电商逆向协议、签名盐值、闭源风控 JS 或私有 AppKey；
 *  2. 任何学校官方校徽图片或内部开发逆向日志；
 *  3. 任何外部云后端私钥/JWT 或开发者本机绝对路径痕迹。
 */
const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const SKIP_DIRS = new Set(['node_modules', '.git', '.expo', 'android', 'ios', 'dist', 'build', '.gradle', '.kotlin', '.cxx']);

function walkFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, out);
    else out.push(full);
  }
  return out;
}

const FORBIDDEN_FILE_PATTERNS = [
  /school-badge/i,
  /module_8oxB|module_fbeZ|sf_geetest/i,
  /(^|[\\/])(WORKLOG|AGENTS|HANDOVER|KNOWN_ISSUES|BACKLOG)\.md$/i,
  /(^|[\\/])(ilife|qiekj|ujing)\.(ts|tsx|kt|xml)$/i,
  /Express(Pdd|Taobao|Jd|Sf|Ryll|Activities|Manager|Store|Models|BarcodeHelper)\.kt$/i,
  /QrScannerActivity\.kt$/i,
  /HutbTileServices\.kt$/i,
  /WaterWidgetController\.kt$/i,
  /widget_(water|ilife|qiekj)/i,
  /android-compose/i,
  /supabase/i,
];

const FORBIDDEN_CONTENT_PATTERNS = [
  { name: 'ilife798 商业网关或盐值', re: /ilife798|APP_SIGN_SALT|API_CID|MINI_SIGN_SALT|AbCdEfGhIjKlMnOpQrStUvWxYz12345|K9xP2QnR5T8wY3fA7cE1gJ4mL6oU0sZ/i },
  { name: '胖乖生活商业网关或签名密钥', re: /userapi\.qiekj\.com|QIEKJ_ANDROID_SECRET|nFU9pbG8YQoAe1kFh/i },
  { name: 'U净商业网关', re: /phoenix\.ujing\.online/i },
  { name: '拼多多/淘宝/京东/顺丰/如意逆向协议或密钥', re: /anti_content|module_8oxB|module_fbeZ|MIMP_SECRET|YJY_SECRET_KEY|VMnINXNTHW9ij3Il|wwesldfs29|12574478|mtop\.cainiao|havanaone|yshoufa|mamayz\.com|mec\.yto\.net\.cn/i },
  { name: '遗留第三方云后端地址或 JWT', re: /database\.meoo\.xyz|eyJ0eXAiOiJKV1QiLCJhbGciOiJIUzI1NiJ9/i },
  { name: '校徽资源引用', re: /school-badge\.png/i },
  { name: '开发者本机绝对路径或微信号目录', re: /[CD]:\\Users\\Admin|wxid_/i },
  { name: '内部逆向/反编译日志痕迹', re: /shuiting_rea|WaterWidget-v5\.5\.0|StartStatusAct\.java/i },
  { name: '私有完整版包名残留', re: /com\.meoo\.hutbhub(?!\.open)\b/ },
  { name: '疑似硬编码外部 AI API 密钥', re: /\bsk-[A-Za-z0-9]{24,}\b|\bAIza[0-9A-Za-z_-]{30,}\b/ },
];

test('开源版目录树不存在任何违禁文件、闭源脚本、校徽或内部日志', () => {
  const files = walkFiles(ROOT);
  const violations = [];
  for (const full of files) {
    const rel = path.relative(ROOT, full);
    for (const pat of FORBIDDEN_FILE_PATTERNS) {
      if (pat.test(rel)) {
        violations.push(`违禁文件: ${rel}`);
      }
    }
  }
  assert.deepEqual(violations, []);
  assert.equal(fs.existsSync(path.join(ROOT, 'assets', 'icon.png')), true);
  assert.equal(fs.existsSync(path.join(ROOT, 'assets', 'icon-foreground.png')), true);
  assert.equal(fs.existsSync(path.join(ROOT, 'assets', 'brand-mark.png')), true);
});

test('开源版全部源码与配置不含第三方私有密钥、逆向协议、云凭证或本机路径', () => {
  const files = walkFiles(ROOT);
  const selfRel = path.relative(ROOT, __filename);
  const hits = [];
  for (const full of files) {
    const rel = path.relative(ROOT, full);
    if (rel === selfRel) continue;
    if (/\.(png|jpg|jpeg|webp|ico|jar|keystore|apk|pdf|zip|ttf|otf|mp4|so|tiktoken|bin)$/i.test(rel)) continue;
    const text = fs.readFileSync(full, 'utf8');
    for (const { name, re } of FORBIDDEN_CONTENT_PATTERNS) {
      if (re.test(text)) {
        hits.push(`${rel} 命中 [${name}]`);
      }
    }
  }
  assert.deepEqual(hits, []);
});
