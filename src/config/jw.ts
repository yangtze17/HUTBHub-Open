import { DOMAINS } from './school';

/**
 * 强智教务（QZZK）接口映射 —— 湖南工商大学实测版。
 *
 * 2026-12-13 沙箱实测：
 *  · http://jwgl.hutb.edu.cn/jsxsd/  标题「湖南工商大学教务一体化服务平台」，页脚「技术支持：湖南强智科技发展有限公司」
 *  · 下列 15 个业务端点未登录时全部返回同一张 7636 字节登录页（无 404），
 *    说明路由存在且与会话绑定，JUWPHub 的解析层可整体复用。
 *  · https://jw.hutb.edu.cn 是纪委网站，不是教务，切勿误用。
 *  · 学生登录必须走统一身份认证：jwgl 根目录 JS 跳转 cas.hutb.edu.cn/lyuapServer/login
 *    （教务直登 /jsxsd/xk/LoginToXk 对学号返回「学生登录请通过统一身份认证地址」）。
 */
export const JwOrigin = DOMAINS.jwgl;

export const JwUrls = {
  /** 统一身份认证入口（WebView 首屏，含验证码，由用户亲手登录） */
  CAS_LOGIN: `${DOMAINS.cas}/lyuapServer/login?service=${encodeURIComponent(`${DOMAINS.jwgl}/`)}`,
  /** 教务落地页（已登录会跳走，未登录显示教务登录表单） */
  JW_ENTRY: `${DOMAINS.jwgl}/jsxsd/`,
  /** 学生教务主页（frameset 壳页，只能由教务内部菜单进入，顶层直连会被判「非法访问」） */
  STUDENT_HOME: `${DOMAINS.jwgl}/jsxsd/framework/xsMainV.htmlx`,
  /** 学籍卡（姓名 / 班级 / 院系） */
  STUDENT_CARD: `${DOMAINS.jwgl}/jsxsd/grxx/xsxx`,
  /** 理论课表壳页 */
  SCHEDULE_PAGE: `${DOMAINS.jwgl}/jsxsd/xskb/xskb_list.do?viweType=0`,
  /** 全部课表页（不含 viweType=0 限制，同时包含理论课与实验课，兼容湖南工商大学强智教务） */
  ALL_SCHEDULE_PAGE: `${DOMAINS.jwgl}/jsxsd/xskb/xskb_list.do`,
  /** 实验课表（部分强智站点默认只加载第 1 周或为空，导入时优先支持从全部课表页提取） */
  LAB_SCHEDULE_PAGE: `${DOMAINS.jwgl}/jsxsd/syjx/toXskb.do`,
  /** 成绩查询壳页（同样是 frameset 壳页，顶层直连会被判「非法访问」） */
  SCORE_PAGE: `${DOMAINS.jwgl}/jsxsd/kscj/cjcx_frm`,
  /** 成绩数据接口（不带 .do，带 .do 是 no-open 页） */
  SCORE_API: `${DOMAINS.jwgl}/jsxsd/kscj/cjcx_list`,
  /** 考试安排壳页 */
  EXAM_PAGE: `${DOMAINS.jwgl}/jsxsd/xsks/xsksap_query`,
  /** 考试数据接口 */
  EXAM_API: `${DOMAINS.jwgl}/jsxsd/xsks/xsksap_list`,
  /** 选课记录 */
  SELECTION_PAGE: `${DOMAINS.jwgl}/jsxsd/xsxk/xklc_list`,
  /** 教材确认 */
  TEXTBOOK_PAGE: `${DOMAINS.jwgl}/jsxsd/nxsjc/xsjcqr`,
  /** 教学周历（官方学期日历与周次表，导入课表后可同源同步第 1 周起点与总周数） */
  CALENDAR_PAGE: `${DOMAINS.jwgl}/jsxsd/jxzl/jxzl_query`,
  /** 教学评价 */
  EVAL_PAGE: `${DOMAINS.jwgl}/jsxsd/xspj/xspj_find.do`,
  /** 退出登录 */
  LOGOUT: `${DOMAINS.jwgl}/jsxsd/xk/LoginToXk?method=exit`,
} as const;

/** 学期号白名单（2025-2026-2 形态），脏值一律退回「全部学期」 */
export const TERM_PATTERN = /^\d{4}-\d{4}-\d$/;

export function safeTerm(term: string): string {
  return TERM_PATTERN.test(term) ? term : '';
}

/** 课表页是否已落到教务域（用于判断会话是否可用） */
export function isOnJw(url: string): boolean {
  return url.includes('jwgl.hutb.edu.cn') && !url.includes('lyuapServer');
}

/**
 * 理论课表 DOM 提取脚本。
 *
 * 星期只能按 `<td>` 在 `<tr>` 里的列序推（第 0 列节次标签，1–7 列周一至周日）；
 * `li.qz-hasCourse-N` 是样式类不能当星期来源。列号累加 colspan，
 * 并用 carry 表补 rowspan 占位，否则合并行之后的星期会整体前移。
 */
export const SCHEDULE_EXTRACT_JS = `(function(){
  try {
    /**
     * 强智的课表页是 frameset：顶层文档 xsMainV.htmlx 里只有 <frame>，
     * 真正的课表格子在子框架（xskb_list.do）里。
     * 旧脚本只在顶层 document 上取 tbody tr —— 命中的是壳页里的空表，
     * cells 恒为 0，端侧表现就是「课表明明看得见、却提示未渲染出表格」（第 41 轮根因）。
     * 这里把顶层 + 所有子框架都扫一遍，取格子最多的那个文档来解析。
     */
    var docs = [];
    var frameInfo = [];
    function collect(w, tag, depth) {
      if (!w || depth > 3) return;
      var d = null;
      try { d = w.document; } catch (e) { return; }
      if (!d) return;
      var n = 0;
      try { n = d.querySelectorAll('td[name=kbDataTd]').length; } catch (e) { n = 0; }
      var rws = 0;
      try { rws = d.querySelectorAll('tbody tr').length; } catch (e) { rws = 0; }
      var href = '';
      try { href = String(w.location.href || ''); } catch (e) { href = '(跨域)'; }
      docs.push({ doc: d, win: w, cells: n, tag: tag, url: href });
      frameInfo.push({ tag: tag, cells: n, rows: rws, url: href });
      var kids = 0;
      try { kids = w.frames.length; } catch (e) { kids = 0; }
      for (var f = 0; f < kids; f++) {
        try { collect(w.frames[f], tag + '.' + f, depth + 1); } catch (e) {}
      }
    }
    collect(window, 'top', 0);
    var best = null;
    for (var bi = 0; bi < docs.length; bi++) {
      if (docs[bi].cells > 0 && (!best || docs[bi].cells > best.cells)) { best = docs[bi]; }
    }
    var out = [];
    var term = '';
    var termSel = null;
    if (best && best.doc) {
      try { termSel = best.doc.querySelector('select#xnxq01id'); } catch (e) { termSel = null; }
    }
    if (!termSel) { try { termSel = document.querySelector('select#xnxq01id'); } catch (e) { termSel = null; } }
    if (termSel && termSel.selectedIndex >= 0 && termSel.options) {
      var selectedTerm = termSel.options[termSel.selectedIndex];
      term = String(selectedTerm.value || selectedTerm.textContent || '').trim();
    }
    var terms = [];
    if (termSel && termSel.options) {
      for (var ti = 0; ti < termSel.options.length; ti++) {
        var to = termSel.options[ti];
        terms.push({ value: (to.value || '').trim(), label: (to.textContent || '').trim(), selected: ti === termSel.selectedIndex });
      }
    }
    /**
     * 选课表表格 —— 不再依赖 td[name=kbDataTd]。
     * 第 42 轮真机日志「文档扫描：top=0格/9行」说明：表格在顶层文档里、行数也正常，
     * 只是格子**没有 name 属性**（强智新版课表用 id / class 标记），旧的 name 选择器永远是 0。
     * 所以按「课表线索」给每张 table 打分挑表，再按列序推星期。
     */
    function scoreTable(tbl) {
      var s = 0;
      var strong = false;
      try {
        var tag = String(tbl.id || '') + ' ' + String(tbl.className || '');
        if (/kbtable|kbcontent|kbgrid|kbDataTd|courselists|qz-hasCourse/i.test(tag)) { strong = true; s += 200; }
      } catch (e) {}
      var tds = [];
      var weekdays = 0;
      try { tds = tbl.querySelectorAll('th,td'); } catch (e) { tds = []; }
      var hint = 0;
      var maxCols = 0;
      for (var i = 0; i < tds.length && i < 600; i++) {
        var tx = tds[i].textContent || '';
        if (/^(?:星期|周)[一二三四五六日天1-7]$/.test(String(tx).replace(/\\s+/g, ' ').trim())) weekdays++;
        if (/周|节/.test(tx)) hint++;
        try {
          if (/courselists-item|qz-hasCourse/.test(String(tds[i].innerHTML || ''))) hint += 3;
        } catch (e) {}
      }
      var rws = [];
      try { rws = tbl.querySelectorAll('tbody tr'); } catch (e) { rws = []; }
      if (!rws.length) { try { rws = tbl.querySelectorAll('tr'); } catch (e) { rws = []; } }
      for (var r = 0; r < rws.length && r < 20; r++) {
        var n = (rws[r].children || []).length;
        if (n > maxCols) maxCols = n;
      }
      s += hint * 10 + Math.min(rws.length, 30) + maxCols;
      return { score: s, rows: rws.length, cols: maxCols, hint: hint, weekdays: weekdays, strong: strong };
    }
    var bestTbl = null;
    var bestScore = -1;
    var pickInfo = null;
    for (var di2 = 0; di2 < docs.length; di2++) {
      var tbls = [];
      try { tbls = docs[di2].doc.querySelectorAll('table'); } catch (e) { tbls = []; }
      for (var ti2 = 0; ti2 < tbls.length; ti2++) {
        var sc = scoreTable(tbls[ti2]);
        if (!sc.strong && sc.weekdays < 4) continue;
        if (sc.score > bestScore) {
          bestScore = sc.score;
          bestTbl = tbls[ti2];
          pickInfo = { tag: docs[di2].tag, rows: sc.rows, cols: sc.cols, hint: sc.hint, score: sc.score, url: docs[di2].url };
        }
      }
    }
    var out = [];
    var cellCount = 0;
    if (bestTbl) {
      var rows = [];
      try { rows = bestTbl.querySelectorAll('tbody tr'); } catch (e) { rows = []; }
      if (!rows.length) { try { rows = bestTbl.querySelectorAll('tr'); } catch (e) { rows = []; } }
      var carry = {};
      var rowSecCarry = '';
      var rowSecLeft = 0;
      var rowWeekCarry = 0;
      var rowWeekLeft = 0;
      var DAY_CHAR_MAP = { '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6, '日': 7, '天': 7, '1': 1, '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7 };
      function parseWeekdayHeader(text) {
        var t = String(text || '').replace(/\\s+/g, '').trim();
        var m = /^(?:星期|周)([一二三四五六日天1-7])$/.exec(t);
        return m ? (DAY_CHAR_MAP[m[1]] || 0) : 0;
      }
      function sectionLabel(text) {
        var t = String(text || '')
          .replace(/\\d{1,2}:\\d{2}\\s*[-—~至]?\\s*\\d{1,2}:\\d{2}/g, '')
          .replace(/[\\s()\\[\\]【】]/g, '');
        return /^(?:第)?(?:[0-9]{1,2}(?:[-—~至,，][0-9]{1,2})*|[0-9]{4}|[一二三四五六1-6]大?)节?$/.test(t);
      }
      function detectColumns(allRows) {
        var dayCols = {};
        var dayCount = 0;
        var secCol = -1;
        var weekCol = -1;
        for (var br = 0; br < allRows.length && br < 6; br++) {
          var bc = allRows[br].children || [];
          var rowDays = {};
          var rowDayCount = 0;
          var rSec = -1;
          var rWeek = -1;
          var cPos = 0;
          for (var bi3 = 0; bi3 < bc.length; bi3++) {
            var bt = String(bc[bi3].textContent || '').replace(/\\s+/g, ' ').trim();
            var cs0 = parseInt(bc[bi3].getAttribute('colspan') || '1', 10) || 1;
            var dNum = parseWeekdayHeader(bt);
            if (dNum >= 1 && dNum <= 7) {
              rowDays[cPos] = dNum;
              rowDayCount++;
            } else if (/^周次$/.test(bt)) {
              rWeek = cPos;
            } else if (/^(?:节次|节次\\/星期|星期\\/节次|时间|时段|大节)$/.test(bt) || sectionLabel(bt)) {
              if (rSec < 0) rSec = cPos;
            }
            cPos += cs0;
          }
          if (rowDayCount >= 4) {
            dayCols = rowDays;
            dayCount = rowDayCount;
            secCol = rSec;
            weekCol = rWeek;
            break;
          }
          if (rSec >= 0 && secCol < 0) secCol = rSec;
        }
        var base = 0;
        if (dayCount === 0) {
          base = secCol >= 0 ? secCol + 1 : 0;
          for (var d = 1; d <= 7; d++) dayCols[base + d - 1] = d;
        }
        return { dayCols: dayCols, secCol: secCol >= 0 ? secCol : (dayCount === 0 ? (base === 1 ? 0 : -1) : -1), weekCol: weekCol };
      }
      function readPageSelectedWeek(docObj) {
        try {
          var sels = docObj.querySelectorAll('select');
          for (var si = 0; si < sels.length; si++) {
            var s = sels[si];
            var idn = String(s.id || '') + ' ' + String(s.name || '');
            var optTxt = (s.selectedIndex >= 0 && s.options && s.options[s.selectedIndex])
              ? String(s.options[s.selectedIndex].textContent || '').trim() : '';
            if (/(?:^|\\b)(?:zc|week|zcs)(?:\\b|$)/i.test(idn) || /^第?\\d{1,2}周$/.test(optTxt)) {
              var wm = /(\\d{1,2})/.exec(optTxt);
              if (wm) return parseInt(wm[1], 10) || 0;
            }
          }
        } catch (e) {}
        return 0;
      }
      var pageWeekHint = 0;
      try { pageWeekHint = readPageSelectedWeek(bestTbl.ownerDocument || document); } catch (e) { pageWeekHint = 0; }
      function htmlToLines(node) {
        var ih = '';
        try { ih = String(node.innerHTML || ''); } catch (e) { ih = ''; }
        if (ih && /<(?:br|hr|div|p|li)\\b/i.test(ih)) {
          var s = ih
            .replace(/<hr\\b[^>]*>/gi, '\\n-----\\n')
            .replace(/<br\\s*\\/?>/gi, '\\n')
            .replace(/<\\/(?:div|p|li|tr)>/gi, '\\n')
            .replace(/<[^>]*>/g, ' ')
            .replace(/&nbsp;/gi, ' ')
            .replace(/&amp;/gi, '&')
            .replace(/&lt;/gi, '<')
            .replace(/&gt;/gi, '>')
            .replace(/&quot;/gi, '"')
            .replace(/&#39;/gi, "'");
          return s.split(/\\n+/);
        }
        var rawTxt = String(node.innerText || node.textContent || '').replace(/\\r/g, '');
        return rawTxt.split(/\\n+/);
      }
      function splitBlocks(lines) {
        var blocks = [];
        var cur = [];
        for (var li = 0; li < lines.length; li++) {
          var lv = String(lines[li] || '').replace(/\\s+/g, ' ').trim();
          if (!lv) continue;
          if (/^[-—=_]{4,}$/.test(lv)) {
            if (cur.length) { blocks.push(cur); cur = []; }
            continue;
          }
          cur.push(lv);
        }
        if (cur.length) blocks.push(cur);
        return blocks;
      }
      var colMap = detectColumns(rows);
      for (var r = 0; r < rows.length; r++) {
        for (var key in carry) {
          var left = carry[key] - 1;
          if (left <= 0) { delete carry[key]; } else { carry[key] = left; }
        }
        if (rowSecLeft > 0) { rowSecLeft--; if (rowSecLeft <= 0) rowSecCarry = ''; }
        if (rowWeekLeft > 0) { rowWeekLeft--; if (rowWeekLeft <= 0) rowWeekCarry = 0; }
        var cells = rows[r].children || [];
        if (!cells.length) continue;
        var allTh = true;
        var firstText = '';
        var weekdayCells = 0;
        for (var q = 0; q < cells.length; q++) {
          if (cells[q].tagName !== 'TH') allTh = false;
          var qTxt = (cells[q].textContent || '').replace(/\\s+/g, ' ').trim();
          if (q === 0) firstText = qTxt;
          if (parseWeekdayHeader(qTxt) > 0) weekdayCells++;
        }
        if (allTh) continue;
        if (parseWeekdayHeader(firstText) > 0) continue;
        if (/^(周次|节次|节次\\/星期|星期\\/节次|时间|时段|日期|上午|下午)$/.test(firstText)) continue;
        if (weekdayCells >= 3) continue;
        var col = 0;
        var rowSection = rowSecCarry;
        var rowWeek = rowWeekCarry;
        for (var c = 0; c < cells.length; c++) {
          var td = cells[c];
          while (carry[col] > 0) { col++; }
          var colspan = parseInt(td.getAttribute('colspan') || '1', 10) || 1;
          var rowspan = parseInt(td.getAttribute('rowspan') || '1', 10) || 1;
          if (rowspan > 1) {
            for (var span = 0; span < colspan; span++) carry[col + span] = rowspan;
          }
          if (colMap.weekCol >= 0 && col === colMap.weekCol) {
            var wkTxt = (td.textContent || '').replace(/\\s+/g, '').trim();
            var wm0 = /第?(\\d{1,2})周?/.exec(wkTxt);
            if (wm0) {
              rowWeek = parseInt(wm0[1], 10) || 0;
              if (rowspan > 1) { rowWeekCarry = rowWeek; rowWeekLeft = rowspan; }
            }
          }
          if (colMap.secCol >= 0 && col === colMap.secCol) {
            var secTxt = (td.textContent || '').replace(/\\s+/g, ' ').trim();
            if (sectionLabel(secTxt)) {
              rowSection = secTxt;
              if (rowspan > 1) { rowSecCarry = secTxt; rowSecLeft = rowspan; }
            }
          }
          var dayIdx = colMap.dayCols[col] || 0;
          if (dayIdx >= 1 && dayIdx <= 7) {
            var jn = (td.textContent || '').replace(/\\s+/g, ' ').trim();
            var added = false;
            if (jn) {
              var lis = [];
              try { lis = td.querySelectorAll('li.courselists-item'); } catch (e) { lis = []; }
              if (lis.length) {
                for (var i = 0; i < lis.length; i++) {
                  var nameEl = lis[i].querySelector('.qz-hasCourse-title');
                  var detailEl = lis[i].querySelector('.qz-hasCourse-abbrinfo') || lis[i].querySelector('.qz-hasCourse-detailitem');
                  var nm = nameEl ? (nameEl.textContent || '') : (lis[i].textContent || '');
                  var dt = detailEl ? (detailEl.textContent || '') : (lis[i].textContent || '');
                  nm = String(nm).replace(/\\s+/g, ' ').trim();
                  dt = String(dt).replace(/\\s+/g, ' ').trim();
                  if (nm) {
                    var item1 = { name: nm, detail: dt, day: dayIdx };
                    if (rowSection) item1.rowSection = rowSection;
                    if (rowWeek > 0) item1.week = rowWeek;
                    else if (pageWeekHint > 0 && !/周/.test(dt)) item1.week = pageWeekHint;
                    out.push(item1);
                    added = true;
                  }
                }
              } else {
                var kbNodes = [];
                try {
                  var kbs = td.querySelectorAll('div.kbcontent');
                  for (var ki = 0; ki < kbs.length; ki++) {
                    if ((kbs[ki].textContent || '').replace(/\\s+/g, '').length > 0) kbNodes.push(kbs[ki]);
                  }
                  if (kbNodes.length === 0) {
                    var kbs1 = td.querySelectorAll('div.kbcontent1');
                    for (var ki1 = 0; ki1 < kbs1.length; ki1++) {
                      if ((kbs1[ki1].textContent || '').replace(/\\s+/g, '').length > 0) kbNodes.push(kbs1[ki1]);
                    }
                  }
                } catch (e) { kbNodes = []; }
                function extractStructuredKb(node) {
                  var ih = '';
                  try { ih = String(node.innerHTML || ''); } catch (e) { ih = ''; }
                  if (!ih || !/<font\\b[^>]*title\\s*=/i.test(ih)) return null;
                  var chunks = ih.split(/<hr\\b[^>]*>|-{5,}/gi);
                  var list = [];
                  for (var ci = 0; ci < chunks.length; ci++) {
                    var ch = chunks[ci];
                    if (!ch || !ch.replace(/<[^>]*>|&nbsp;|\\s+/gi, '')) continue;
                    function readF(re) {
                      var fRe = /<font\\b[^>]*title\\s*=\\s*["']([^"']+)["'][^>]*>([\\s\\S]*?)<\\/font>/gi;
                      var fm;
                      while ((fm = fRe.exec(ch))) {
                        if (re.test(fm[1].trim())) {
                          var v = fm[2].replace(/<[^>]*>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/\\s+/g, ' ').trim();
                          if (v) return v;
                        }
                      }
                      return '';
                    }
                    var teacher = readF(/^(?:老师|教师|授课教师)$/);
                    var weeks = readF(/周次/);
                    var room = readF(/^(?:教室|地点|上课地点)$/);
                    var noFonts = ch.replace(/<font\\b[^>]*>[\\s\\S]*?<\\/font>/gi, '');
                    var dLines = noFonts.split(/<br\\s*\\/?>/gi).map(function (s) {
                      return s.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/\\s+/g, ' ').trim();
                    }).filter(function (s) { return s.length > 0 && !/^[-—=_]{4,}$/.test(s); });
                    var secStr = '';
                    var cname = '';
                    for (var dl = 0; dl < dLines.length; dl++) {
                      var sm = /\\[(\\d+(?:\\s*[-—~,，]\\s*\\d+)*)\\s*节?\\]节?/.exec(dLines[dl]);
                      if (sm) {
                        if (!secStr) secStr = '[' + sm[1].replace(/\\s+/g, '') + ']节';
                        var rest = dLines[dl].replace(sm[0], '').trim();
                        if (!cname && rest) cname = rest;
                        continue;
                      }
                      if (!cname) cname = dLines[dl];
                    }
                    if (!cname || (!weeks && !secStr)) continue;
                    var dp = [];
                    if (teacher) dp.push('老师:' + teacher);
                    if (weeks || secStr) dp.push('时间:' + weeks + secStr);
                    if (room) dp.push('地点:' + room);
                    list.push({ name: cname, detail: dp.join(';') });
                  }
                  return list.length ? list : null;
                }
                var sources = kbNodes.length ? kbNodes : [td];
                for (var soi = 0; soi < sources.length; soi++) {
                  var structList = extractStructuredKb(sources[soi]);
                  if (structList) {
                    for (var sli = 0; sli < structList.length; sli++) {
                      var sItem = { name: structList[sli].name, detail: structList[sli].detail, day: dayIdx };
                      if (rowSection) sItem.rowSection = rowSection;
                      if (rowWeek > 0) sItem.week = rowWeek;
                      out.push(sItem);
                      added = true;
                    }
                    continue;
                  }
                  var blocks = splitBlocks(htmlToLines(sources[soi]));
                  for (var bi2 = 0; bi2 < blocks.length; bi2++) {
                    var clean = blocks[bi2];
                    var joined = clean.join(' ');
                    var hasWeekOrSec = /周|节/.test(joined) || (rowWeek > 0 && !!rowSection) || (pageWeekHint > 0 && !!rowSection);
                    if (clean.length && hasWeekOrSec) {
                      var nm2 = clean[0];
                      if (/^\\[?\\d{1,2}([-—~]\\d{1,2})?\\]?节?$/.test(nm2) && clean.length > 1) nm2 = clean[1];
                      if (/^(周次|节次|节次\\/星期|时间|时段|(?:星期|周)[一二三四五六日天1-7])$/.test(nm2)) continue;
                      if (nm2 && parseWeekdayHeader(nm2) === 0) {
                        var item2 = { name: nm2, detail: joined, day: dayIdx };
                        if (rowSection) item2.rowSection = rowSection;
                        if (rowWeek > 0) item2.week = rowWeek;
                        else if (pageWeekHint > 0 && !/周/.test(joined)) item2.week = pageWeekHint;
                        out.push(item2);
                        added = true;
                      }
                    }
                  }
                }
              }
            }
            if (added) cellCount++;
          }
          col += colspan;
        }
      }
    }
    var sample = '';
    try { sample = bestTbl ? String(bestTbl.outerHTML || '').slice(0, 1200) : ''; } catch (e) { sample = ''; }
    var bestUrl = (best && best.url) ? best.url : location.href;
    if (pickInfo && pickInfo.url) bestUrl = pickInfo.url;
    var bestTitle = '';
    try { bestTitle = (best && best.doc ? best.doc.title : document.title) || ''; } catch (e) { bestTitle = ''; }
    window.__qzFrames = frameInfo;
    return JSON.stringify({ ok: true, items: out, term: term, terms: terms, cells: cellCount, title: bestTitle, url: bestUrl, frames: frameInfo, picked: pickInfo, sample: sample });
  } catch (e) {
    return JSON.stringify({ ok: false, items: [], term: '', terms: [], cells: 0, error: String(e) });
  }
})()`;

/** 实验课表：强智实验课页表格结构不同，按行取文本再解析 */
export const LAB_EXTRACT_JS = `(function(){
  try {
    // 实验课表同样可能落在 frameset 的子框架里（第 41 轮），先把所有文档收集起来
    var docs = [];
    var frameInfo = [];
    function collect(w, tag, depth) {
      if (!w || depth > 3) return;
      var d = null;
      try { d = w.document; } catch (e) { return; }
      if (!d) return;
      var rws = 0;
      try { rws = d.querySelectorAll('table tbody tr').length; } catch (e) { rws = 0; }
      var href = '';
      try { href = String(w.location.href || ''); } catch (e) { href = '(跨域)'; }
      docs.push({ doc: d, tag: tag, rows: rws, url: href });
      frameInfo.push({ tag: tag, cells: rws, rows: rws, url: href });
      var kids = 0;
      try { kids = w.frames.length; } catch (e) { kids = 0; }
      for (var f = 0; f < kids; f++) { try { collect(w.frames[f], tag + '.' + f, depth + 1); } catch (e) {} }
    }
    collect(window, 'top', 0);
    var term = '';
    var termSel = document.querySelector('select#xnxq01id') || document.querySelector('select[name="xnxq01id"]');
    if (!termSel) {
      for (var qi = 0; qi < docs.length; qi++) {
        try {
          var t2 = docs[qi].doc.querySelector('select#xnxq01id') || docs[qi].doc.querySelector('select[name="xnxq01id"]');
          if (t2) { termSel = t2; break; }
        } catch (e) {}
      }
    }
    if (termSel && termSel.selectedIndex >= 0 && termSel.options) {
      var selectedTerm = termSel.options[termSel.selectedIndex];
      term = String(selectedTerm.value || selectedTerm.textContent || '').trim();
    }
    var bestItems = [];
    var bestRows = 0;
    var bestUrl = '';
    for (var di = 0; di < docs.length; di++) {
      var d0 = docs[di].doc;
      var acc = [];
      // 路径 A：参照 JUWPHub SyjxScheduleParser —— qz-weeklyTable 周次×节次×星期网格
      var weeklyBody = null;
      try {
        weeklyBody = d0.querySelector('tbody.qz-weeklyTable-thbody') || d0.querySelector('table.qz-weeklyTable tbody');
      } catch (e) { weeklyBody = null; }
      if (weeklyBody) {
        var wRows = [];
        try { wRows = weeklyBody.querySelectorAll('tr'); } catch (e) { wRows = []; }
        var curWeek = 0;
        var wCarry = {};
        for (var wr = 0; wr < wRows.length; wr++) {
          for (var wk in wCarry) {
            var wl = wCarry[wk] - 1;
            if (wl <= 0) { delete wCarry[wk]; } else { wCarry[wk] = wl; }
          }
          var wCells = wRows[wr].children || [];
          if (!wCells.length) continue;
          var colIdx = 0;
          var rowSec = '';
          for (var wc = 0; wc < wCells.length; wc++) {
            while (wCarry[colIdx] > 0) colIdx++;
            var wtd = wCells[wc];
            var cs = parseInt(wtd.getAttribute('colspan') || '1', 10) || 1;
            var rs = parseInt(wtd.getAttribute('rowspan') || '1', 10) || 1;
            if (rs > 1) {
              for (var wsp = 0; wsp < cs; wsp++) wCarry[colIdx + wsp] = rs;
            }
            var wTxt = (wtd.textContent || '').replace(/\\s+/g, ' ').trim();
            if (colIdx === 0) {
              var wm = /第?(\\d{1,2})周/.exec(wTxt);
              if (wm) curWeek = parseInt(wm[1], 10) || curWeek;
            } else if (colIdx === 1) {
              rowSec = wTxt;
            } else if (colIdx >= 2 && colIdx <= 8 && curWeek > 0 && wTxt) {
              var wDay = colIdx - 1;
              var wLis = [];
              try { wLis = wtd.querySelectorAll('li.courselists-item'); } catch (e) { wLis = []; }
              if (wLis.length) {
                for (var wi = 0; wi < wLis.length; wi++) {
                  var wnEl = wLis[wi].querySelector('.qz-hasCourse-title');
                  var wdEl = wLis[wi].querySelector('.qz-hasCourse-abbrinfo') || wLis[wi].querySelector('.qz-hasCourse-detailitem');
                  var wName = (wnEl ? wnEl.textContent : wLis[wi].textContent) || '';
                  var wDetail = (wdEl ? wdEl.textContent : wLis[wi].textContent) || '';
                  wName = String(wName).replace(/\\s+/g, ' ').trim();
                  wDetail = String(wDetail).replace(/\\s+/g, ' ').trim();
                  if (wName) {
                    acc.push({ name: wName, detail: wDetail, day: wDay, rowSection: rowSec, week: curWeek });
                  }
                }
              } else {
                var wLines = String(wtd.innerText || wtd.textContent || '').replace(/\\r/g, '').split(/\\n+/)
                  .map(function (s) { return s.replace(/\\s+/g, ' ').trim(); }).filter(Boolean);
                if (wLines.length) {
                  acc.push({ name: wLines[0], detail: wLines.join(' '), day: wDay, rowSection: rowSec, week: curWeek });
                }
              }
            }
            colIdx += cs;
          }
        }
      }
      // 路径 B：强智平面实验课列表（星期写在单元格文本里）
      var rows0 = [];
      try { rows0 = d0.querySelectorAll('table tbody tr'); } catch (e) { rows0 = []; }
      if (acc.length === 0) {
        for (var r = 0; r < rows0.length; r++) {
          var tds = rows0[r].children;
          if (!tds || tds.length < 3) continue;
          var text = [];
          var dayIndex = -1;
          for (var c = 0; c < tds.length; c++) {
            var cellText = (tds[c].textContent || '').replace(/\\s+/g, ' ').trim();
            text.push(cellText);
            if (dayIndex < 0 && /(?:星期[一二三四五六日天1-7]|周[一二三四五六日天])/.test(cellText)) dayIndex = c;
          }
          var joined = text.join(' ');
          if (dayIndex < 1) continue;
          var name = text.slice(0, dayIndex).find(function (t) { return t && t.length > 1 && !/^(\\d+)$/.test(t); }) || '';
          if (!name) continue;
          acc.push({ name: name, detail: joined, day: 0 });
        }
      }
      if (acc.length > bestItems.length) {
        bestItems = acc;
        bestRows = rows0.length;
        bestUrl = docs[di].url;
      }
    }
    // 路径 C：当前页面本身就是「全部课表 / 个人课表 / 星期1-7 经典表格」时，直接复用通用网格解析器，
    // 彻底支持用户直接从「全部课表」页面一键提取实验课与理论课。
    if (bestItems.length === 0) {
      try {
        var gridRes = JSON.parse(${SCHEDULE_EXTRACT_JS});
        if (gridRes && gridRes.ok && Array.isArray(gridRes.items) && gridRes.items.length > 0) {
          return JSON.stringify(gridRes);
        }
      } catch (e) {}
    }
    window.__qzFrames = frameInfo;
    return JSON.stringify({ ok: true, items: bestItems, term: term, terms: [], cells: bestItems.length, title: document.title || '', url: bestUrl || location.href, frames: frameInfo });
  } catch (e) {
    return JSON.stringify({ ok: false, items: [], term: '', terms: [], cells: 0, error: String(e) });
  }
})()`;

/**
 * 课表页内同源抓取（第 33 轮，第 34 轮修正）。
 *
 * 为什么不再只靠 DOM 注入：`SCHEDULE_EXTRACT_JS` 要求 WebView 此刻**正好停在课表页**，
 * 而强智课表页是 `xskb_list.do` 的整页表格，用户登录后落在 xsMainV 框架页、
 * 或编排刚换页还没 loadEnd 时注入，`cells` 就是 0 —— 表现就是「能进教务、但抓不到」。
 * 这里改成在**任意教务页**里用同源 fetch 把课表 HTML 取回来（Cookie 由 WebView 自动带上），
 * 解析交给 `parsers.parseScheduleHtml`，与 wakeup 课程表同一思路：先拿 HTML，再离线解析。
 *
 * 第 34 轮修正：强智对「没有菜单上下文」的直连请求会返回「非法访问」页，
 * 所以 fetch 必须带上 Referer（指向教务主页），并且**逐个候选地址试**：
 * 带学期号 → 不带学期号 → 带 `Ves632DSdyV=NEW_XSD_PYGL`（社区抓包口径）。
 * 结果里带上 `url` 与 `status`，端侧日志能直接看出是哪一条命中的。
 */
export function scheduleFetchJs(term: string): string {
  const cleanTerm = safeTerm(term);
  const steps: Array<{ url: string; method: 'GET' | 'POST'; body?: string }> = cleanTerm
    ? [
        // 2026-12-18 线上动态验证 Probe D：极简 30 字节整学期 POST（不传 zc / wztype=1）
        {
          url: '/jsxsd/xskb/xskb_list.do',
          method: 'POST',
          body: `cj0701id=&xnxq01id=${encodeURIComponent(cleanTerm)}`,
        },
        { url: '/jsxsd/xskb/xskb_list.do', method: 'GET' },
      ]
    : [
        // 2026-12-18 线上动态验证 Probe B：基础 GET 直接返回整学期 #kbtable
        { url: '/jsxsd/xskb/xskb_list.do', method: 'GET' },
        { url: '/jsxsd/xskb/xskb_list.do?Ves632DSdyV=NEW_XSD_PYGL', method: 'GET' },
      ];
  return `(function(){
  try {
    window.__qzJson = null;
    var steps = ${JSON.stringify(steps)};
    var i = 0;
    var last = '';
    function next() {
      if (i >= steps.length) { window.__qzJson = 'ERR:所有课表地址都取不到表格（' + last + '）'; return; }
      var st = steps[i++];
      var init = {
        method: st.method,
        credentials: 'same-origin',
        referrer: location.href,
        referrerPolicy: 'no-referrer-when-downgrade'
      };
      if (st.method === 'POST') {
        init.headers = { 'Content-Type': 'application/x-www-form-urlencoded' };
        init.body = st.body || '';
      }
      fetch(st.url, init)
        .then(function (r) { return r.text().then(function (t) { return { s: r.status, t: t }; }); })
        .then(function (res) {
          var notLogin = !!res.t && res.t.indexOf('userAccount') < 0 && res.t.indexOf('userPwd') < 0 && res.t.indexOf('请先登录系统') < 0;
          var hasGrid = notLogin && (res.t.indexOf('kbtable') >= 0 || res.t.indexOf('tbKxkc') >= 0 || res.t.indexOf('kbDataTd') >= 0 || (res.t.indexOf('<table') >= 0 && res.t.length > 4000));
          if (hasGrid) { window.__qzJson = res.t; return; }
          last = st.method + ' ' + st.url + ' → HTTP ' + res.s + ' / ' + (res.t ? res.t.length : 0) + ' 字节';
          next();
        })
        .catch(function (e) { last = st.method + ' ' + st.url + ' → ' + String(e); next(); });
    }
    next();
  } catch (e) {
    window.__qzJson = 'ERR:' + String(e);
  }
})()`;
}

/** 实验课表页内同源抓取（结构不同，解析走 parseLabScheduleHtml） */
export function labScheduleFetchJs(term: string): string {
  const q = term ? `?xnxq01id=${encodeURIComponent(term)}` : '';
  const candidates = [`/jsxsd/syjx/toXskb.do${q}`, '/jsxsd/syjx/toXskb.do'];
  return `(function(){
  try {
    window.__qzJson = null;
    var urls = ${JSON.stringify(candidates)};
    var i = 0;
    var last = '';
    function next() {
      if (i >= urls.length) { window.__qzJson = 'ERR:实验课表地址都取不到表格（' + last + '）'; return; }
      var u = urls[i++];
      fetch(u, { credentials: 'same-origin', referrer: location.href, referrerPolicy: 'no-referrer-when-downgrade' })
        .then(function (r) { return r.text().then(function (t) { return { s: r.status, t: t }; }); })
        .then(function (res) {
          // 实验课表页结构各家不同，这里只排除登录页，具体表格交给 parseLabScheduleHtml
          var notLogin = !!res.t && res.t.indexOf('userAccount') < 0 && res.t.indexOf('userPwd') < 0;
          if (notLogin && res.t.indexOf('<table') >= 0) { window.__qzJson = res.t; return; }
          last = u + ' → HTTP ' + res.s + ' / ' + (res.t ? res.t.length : 0) + ' 字节';
          next();
        })
        .catch(function (e) { last = u + ' → ' + String(e); next(); });
    }
    next();
  } catch (e) {
    window.__qzJson = 'ERR:' + String(e);
  }
})()`;
}

/** 同源 fetch 成绩接口，结果写 window.__qzJson（evaluateJavascript 不 await Promise，靠轮询回收） */
export function scoreFetchJs(term: string, page: number): string {
  const url = `/jsxsd/kscj/cjcx_list?kksj=${encodeURIComponent(term)}&kcxz=&kcsx=&kcmc=&xsfs=&pageNum=${page}&pageSize=200`;
  return `(function(){
  try {
    window.__qzJson = null;
    fetch(${JSON.stringify(url)}, { credentials: 'same-origin' })
      .then(function (r) { return r.text(); })
      .then(function (t) { window.__qzJson = t; })
      .catch(function (e) { window.__qzJson = 'ERR:' + String(e); });
  } catch (e) {
    window.__qzJson = 'ERR:' + String(e);
  }
})()`;
}

/** 同源 fetch 考试接口 */
export function examFetchJs(term: string, page: number): string {
  const url = `/jsxsd/xsks/xsksap_list?xnxqid=${encodeURIComponent(term)}&xqlb=&pageNum=${page}&pageSize=200`;
  return `(function(){
  try {
    window.__qzJson = null;
    fetch(${JSON.stringify(url)}, { credentials: 'same-origin' })
      .then(function (r) { return r.text(); })
      .then(function (t) { window.__qzJson = t; })
      .catch(function (e) { window.__qzJson = 'ERR:' + String(e); });
  } catch (e) {
    window.__qzJson = 'ERR:' + String(e);
  }
})()`;
}

export const READ_RESULT_JS = "window.__qzJson === null ? '' : String(window.__qzJson)";

/** 通用同源取页：把任意教务路径的响应文本写进 window.__qzJson */
export function fetchTextJs(path: string): string {
  return `(function(){
  try {
    window.__qzJson = null;
    fetch(${JSON.stringify(path)}, { credentials: 'same-origin' })
      .then(function (r) { return r.text(); })
      .then(function (t) { window.__qzJson = t; })
      .catch(function (e) { window.__qzJson = 'ERR:' + String(e); });
  } catch (e) {
    window.__qzJson = 'ERR:' + String(e);
  }
})()`;
}

/**
 * 在已登录的强智教务页面里优先按真实导航菜单跳转（「全部课表 / 个人课表 / 实验课表」），
 * 找不到菜单项时自动回退到 fallbackUrl。
 */
export function openMenuScheduleJs(kind: 'all' | 'theory' | 'lab', fallbackUrl: string): string {
  const patterns =
    kind === 'lab'
      ? ['实验课表', 'syjx/toXskb']
      : kind === 'all'
        ? ['全部课表', '学期总课表', '学生个人课表', '个人课表', '学期理论课表', 'xskb_list']
        : ['学期理论课表', '个人课表', 'xskb_list'];
  return `(function(){
  try {
    var pats = ${JSON.stringify(patterns)};
    var found = '';
    function scan(w, depth) {
      if (!w || depth > 3 || found) return;
      var d = null;
      try { d = w.document; } catch (e) { return; }
      if (!d) return;
      var links = [];
      try { links = d.querySelectorAll('a[href], [onclick]'); } catch (e) { links = []; }
      for (var p = 0; p < pats.length && !found; p++) {
        for (var i = 0; i < links.length; i++) {
          var el = links[i];
          var txt = String(el.textContent || '').replace(/\\s+/g, '');
          var href = String(el.getAttribute('href') || '');
          var oc = String(el.getAttribute('onclick') || '');
          if (txt.indexOf(pats[p]) >= 0 || href.indexOf(pats[p]) >= 0 || oc.indexOf(pats[p]) >= 0) {
            if (href && href !== '#' && href.indexOf('javascript:') !== 0) {
              found = new URL(href, w.location.href).href;
              break;
            }
            var m = /(['"])(\\/jsxsd\\/[^'"]+)\\1/.exec(oc);
            if (m) {
              found = new URL(m[2], w.location.href).href;
              break;
            }
          }
        }
      }
      var kids = 0;
      try { kids = w.frames.length; } catch (e) { kids = 0; }
      for (var f = 0; f < kids && !found; f++) { try { scan(w.frames[f], depth + 1); } catch (e) {} }
    }
    scan(window, 0);
    location.href = found || ${JSON.stringify(fallbackUrl)};
  } catch (e) {
    location.href = ${JSON.stringify(fallbackUrl)};
  }
  return true;
})()`;
}

/** 异步拉取学籍卡并通过 postMessage 直接回传，修复旧版 bridgeJs(fetchTextJs) 同步回传 undefined 的缺陷 */
export function profileFetchPostJs(path = '/jsxsd/grxx/xsxx'): string {
  return `(function(){
  try {
    fetch(${JSON.stringify(path)}, { credentials: 'same-origin' })
      .then(function (r) { return r.text(); })
      .then(function (t) {
        if (window.ReactNativeWebView) {
          window.ReactNativeWebView.postMessage(JSON.stringify({ id: 'profile', payload: t }));
        }
      })
      .catch(function () {});
  } catch (e) {}
  return true;
})()`;
}

/**
 * 异步同源拉取强智教务官方「教学周历」（`/jsxsd/jxzl/jxzl_query`）并通过 postMessage 回传 HTML。
 * 若传入学期号（如 `2026-2027-1`），优先 POST `xnxq01id=<term>` 精准获取对应学期的周历表，
 * 失败或无表格时自动回退 GET 默认学期周历页。
 */
export function calendarFetchPostJs(term = ''): string {
  return `(function(){
  try {
    var path = '/jsxsd/jxzl/jxzl_query';
    var termVal = ${JSON.stringify(term)};
    function post(html) {
      if (window.ReactNativeWebView && html) {
        window.ReactNativeWebView.postMessage(JSON.stringify({ id: 'calendar', payload: html, term: termVal }));
      }
    }
    var req = termVal
      ? fetch(path, {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: 'xnxq01id=' + encodeURIComponent(termVal)
        }).then(function (r) { return r.text(); }).catch(function () { return ''; })
      : Promise.resolve('');
    req.then(function (html) {
      if (html && html.indexOf('<table') >= 0 && html.indexOf('userAccount') < 0) {
        post(html);
        return;
      }
      return fetch(path, { credentials: 'same-origin' })
        .then(function (r) { return r.text(); })
        .then(function (t) { post(t); });
    }).catch(function () {});
  } catch (e) {}
  return true;
})()`;
}

/** 把一段求值表达式包成 postMessage 回传，evaluateJavascript 不返回值的唯一可靠通道 */
export function bridgeJs(messageId: string, expression: string): string {
  return `(function(){
  try {
    var payload = (${expression});
    window.ReactNativeWebView.postMessage(JSON.stringify({ id: ${JSON.stringify(messageId)}, payload: payload }));
  } catch (e) {
    window.ReactNativeWebView.postMessage(JSON.stringify({ id: ${JSON.stringify(messageId)}, error: String(e) }));
  }
  return true;
})()`;
}

/** 从壳页学期下拉读当前选中学期 value（如 2026-2027-1） */
export const READ_TERM_JS = `(function(){var s=document.querySelector('select#xnxqid')||document.querySelector('select#xnxq01id');return (s&&s.selectedIndex>=0&&s.options)?(s.options[s.selectedIndex].value||s.options[s.selectedIndex].textContent||''):'';})()`;

/**
 * 页面健康探针：统一身份认证是 Vue 单页应用（`<div id=root>` 由 app.js 渲染），
 * 一旦 WebView 中途被重载/打断就会「闪一下变纯白」。这里回传正文长度与 #root 子节点数，
 * 由页面判断是否要提示用户重新加载，而不是让用户对着白屏猜。
 */
export const PAGE_HEALTH_JS = `(function(){
  var body = document.body;
  var text = body ? (body.innerText || '').replace(/\\s+/g, '') : '';
  var root = document.getElementById('root');
  var hasField = !!(document.querySelector('input[type=password]') || document.querySelector('input[name=username]') || document.querySelector('#username'));
  return JSON.stringify({
    textLength: text.length,
    rootChildren: root ? root.children.length : -1,
    hasField: hasField,
    title: document.title || '',
    url: location.href
  });
})()`;

/**
 * 会话探针：当前页面是否已经是「可用的教务会话」。
 *
 * 旧实现只看「有没有被退回教务登录页」，漏了首屏就是统一身份认证页的情形：
 * CAS 登录页上这三句提示一句都没有 → 探针返回 OK → 顶部直接显示「教务会话可用」，
 * 编排还会自动往课表页跳，用户被弹回认证页，看起来像「登录按钮点不动」。
 * 因此判定顺序改成：认证页/带密码框 → 未登录；教务域 → 已登录；其它 → 未知。
 */
export const SESSION_PROBE_JS = `(function(){
  try {
    var href = location.href || '';
    var t = document.body ? document.body.innerText || '' : '';
    var html = document.documentElement ? document.documentElement.innerHTML : '';
    var onCas = href.indexOf('lyuapServer') >= 0 || href.indexOf('/cas/') >= 0;
    var hasPwd = !!(document.querySelector('input[type=password]') || document.querySelector('#userPassword'));
    var backText = t.indexOf('请先登录系统') >= 0 || t.indexOf('账号在其它地方登录') >= 0 || html.indexOf('userPassword') >= 0;
    // 强智自己的登录页：会话失效时教务对任意 .do 端点返回的仍是这张页（HTTP 200），
    // 地址栏依旧在 jwgl 域内。只看域名会把「被踢回登录页」误判成「会话可用」，
    // 于是编排自动往课表页跳、又被弹回认证页，用户看到的就是按钮点了乱跳。
    var qzLogin = !!(document.querySelector('input#userAccount') || document.querySelector('input[name="userAccount"]')
      || document.querySelector('input#userPwd') || document.querySelector('input[name="userPwd"]'));
    if (onCas || hasPwd || backText || qzLogin) return 'LOGOUT';
    if (href.indexOf('jwgl.hutb.edu.cn') >= 0) return 'OK';
    return 'UNKNOWN';
  } catch (e) {
    return 'UNKNOWN';
  }
})()`;

/**
 * 桌面型教务页的排版兜底。
 *
 * jwgl 的课表/成绩页是给 PC 写的固定宽度表格，且没有 `<meta name=viewport>`：
 * Android WebView 默认会按 980px 虚拟宽度缩小渲染，中文表格糊成一片、右侧还被裁掉。
 * 上游 JwImportScreen 用 `useWideViewPort + loadWithOverviewMode` 让 WebView
 * 先按桌面宽度排版再整体缩放到屏幕宽度；react-native-webview 没有暴露这两个开关，
 * 这里用等价做法：没有 viewport 时补一个 width=1024 的 meta，触发同样的「桌面排版 + 整体缩放」。
 */
export const VIEWPORT_FIX_JS = `(function(){
  try {
    if (document.querySelector('meta[name="viewport"]')) return 'HAS';
    var m = document.createElement('meta');
    m.setAttribute('name', 'viewport');
    m.setAttribute('content', 'width=1024, initial-scale=1, minimum-scale=0.25, maximum-scale=3, user-scalable=yes');
    (document.head || document.documentElement).appendChild(m);
    return 'FIXED';
  } catch (e) {
    return 'ERR:' + String(e);
  }
})()`;

