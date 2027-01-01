// 统计小程序解析器：浏览器与 Node 测试共用。只含合成规则，无真实客户数据。
(function (root) {
  'use strict';

  var CN_DIGITS = { '零':0,'〇':0,'一':1,'二':2,'两':2,'三':3,'四':4,'五':5,'六':6,'七':7,'八':8,'九':9 };
  function cnNumber(s) {
    if (!s) return null;
    if (/^\d+$/.test(s)) return parseInt(s, 10);
    // 通用中文数字：一百零八=108、一百一十八=118、二十三=23
    if (/^[零〇一二两三四五六七八九十百千]+$/.test(s)) {
      var total = 0, section = 0, num = 0, seen = false;
      var units = { '十': 10, '百': 100, '千': 1000 };
      for (var i = 0; i < s.length; i++) {
        var ch = s[i];
        if (units[ch]) { section += (num || 1) * units[ch]; num = 0; seen = true; }
        else if (CN_DIGITS[ch] != null) { num = CN_DIGITS[ch]; seen = true; }
        else return null;
      }
      total = section + num;
      return seen ? total : null;
    }
    return null;
  }
  var NUM = '(?:\\d+|[一二两三四五六七八九]百[零〇一二三四五六七八九十]*|[一二两三四五六七八九]?十[一二三四五六七八九]?|[一二两三四五六七八九])';
  // 全角数字/字母转半角，粘贴时常见
  function normalizeText(s) {
    return String(s || '').replace(/[０-９Ａ-Ｚａ-ｚ]/g, function (c) {
      return String.fromCharCode(c.charCodeAt(0) - 0xFEE0);
    });
  }

  function stripEmoji(s) {
    return s.replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\uFE0F]/gu, '').replace(/\s+/g, ' ').trim();
  }

  var DATETIME_LINE = /^\d{4}年\d{1,2}月\d{1,2}日\s+\d{1,2}:\d{2}(?::\d{2})?$/;
  var DATE_RE_SRC = '(?:\\d{4}年\\d{1,2}月\\d{1,2}[日号]?|\\d{2}年\\d{1,2}月\\d{1,2}[日号]|\\d{1,2}号\\s*\\d{1,2}月\\s*\\d{4}年|\\d{4}[-.]\\d{1,2}[-.]\\d{1,2}|\\d{4}\\s*\\/\\s*\\d{1,2}\\s*\\/\\s*\\d{1,2}|\\d{4}\\.\\d{4}|\\d{4}[-.]\\d{1,2}\\s+\\d{1,2}|\\d{4}\\s+\\d{1,2}\\s+\\d{1,2})';
  function hasDate(s) { return new RegExp(DATE_RE_SRC).test(s); }

  // 项目词表：[写法, 归一名称, 默认单位]，长词在前避免被短词截断
  var LEXICON = [
    ['普通一对一补财库','普通一对一补财库','份'], ['一对一补财库','普通一对一补财库','份'],
    ['至尊补财库','至尊补财库','份'], ['清水寺健康符','清水寺健康符','份'],
    ['清水寺捐香油','清水寺捐香油','瓶'], ['全家福挂灯笼','全家福挂灯笼','份'],
    ['加强学业符','加强学业符','份'], ['小孩学业符','小孩学业符','份'],
    ['学业符加强版','加强学业符','份'], ['学业符加强','加强学业符','份'],
    ['学业符','学业符','份'], ['学业府','学业府','份'], ['学业福','学业符','份'],
    ['健康桶','健康桶','桶'], ['健康符','健康符','份'], ['健康福','健康符','份'],
    ['消灾府','消灾符','份'], ['消灾符','消灾符','份'], ['消灾福','消灾符','份'],
    ['事业符','事业符','份'], ['事业福','事业符','份'],
    ['化太岁符','化太岁','份'], ['化太岁','化太岁','份'], ['补财库','正常补财库','份'],
    ['踩小人','踩小人','份'], ['化凶星','化凶星','份'], ['化煞','化煞','份'],
    ['开财门','开财门','份'], ['神符','神符','份'], ['请健康','健康','份'],
    ['健康','健康','份'], ['消灾','消灾','份'], ['学业','学业','份'],
    ['平安','平安','份'], ['财运','财运','份'], ['事业','事业','份'],
    ['姻缘','姻缘','份'], ['求子','求子','份'], ['延寿','延寿','份'],
    ['开运门','开运门','份'], ['头香','头香','份'], ['财神香','财神香','份'],
    ['铺财路','铺财路','份'], ['法蜡','法蜡','份'], ['金砖','金砖','份']
  ];
  var LEX_ALT = LEXICON.map(function (x) { return x[0]; }).join('|');
  function lexInfo(word) {
    for (var i = 0; i < LEXICON.length; i++) if (LEXICON[i][0] === word) return LEXICON[i];
    return [word, word, '份'];
  }

  // 扫描项目：返回 [{project,qty,unit,index,end,couple?,summary?}]
  function scanProjects(text) {
    var out = [], claimed = [];
    function overlaps(a, b) { return claimed.some(function (c) { return a < c[1] && b > c[0]; }); }
    function add(project, qty, unit, index, len, extra) {
      if (qty == null || overlaps(index, index + len)) return;
      claimed.push([index, index + len]);
      var r = { project: project, qty: qty, unit: unit, index: index, end: index + len };
      if (extra) for (var k in extra) r[k] = extra[k];
      out.push(r);
    }
    var re, m;
    // 补财库分三类（价格不同）：明确写“一对一”=普通一对一补财库，
    // 明确写“至尊”=至尊补财库，其余=正常补财库，汇总分开不混。
    // N份至尊/一对一补财库：份数在前
    re = new RegExp('(' + NUM + ')\\s*份\\s*至尊\\s*(?:一对一\\s*)?补财库', 'g');
    while ((m = re.exec(text))) add('至尊补财库', cnNumber(m[1]), '份', m.index, m[0].length);
    re = new RegExp('(' + NUM + ')\\s*份\\s*(?:普通\\s*)?一对一\\s*补财库', 'g');
    while ((m = re.exec(text))) add('普通一对一补财库', cnNumber(m[1]), '份', m.index, m[0].length, { couple: true });
    // 至尊补财库（可带桶数，含 N桶至尊补财库、至尊一对一补财库，至尊优先）
    re = new RegExp('(' + NUM + ')\\s*桶金?\\s*至尊\\s*(?:一对一\\s*)?补财库', 'g');
    while ((m = re.exec(text))) add('至尊补财库', cnNumber(m[1]), '桶', m.index, m[0].length);
    re = new RegExp('至尊\\s*(?:一对一\\s*)?补财库\\s*(?:(' + NUM + ')\\s*(桶金|桶|份))?', 'g');
    while ((m = re.exec(text))) add('至尊补财库', m[1] ? cnNumber(m[1]) : 1,
      m[2] && m[2].indexOf('桶') === 0 ? '桶' : '份', m.index, m[0].length);
    // 一对一夫妻补财库N桶金：普通一对一，两人合单
    re = new RegExp('一对一\\s*夫妻\\s*补财库\\s*(' + NUM + ')\\s*桶金?', 'g');
    while ((m = re.exec(text))) add('普通一对一补财库', cnNumber(m[1]), '桶', m.index, m[0].length, { couple: true, summary: true });
    // 夫妻补财库N桶金 / 补财库夫妻N桶金（没写一对一）：正常补财库，两人合单
    re = new RegExp('夫妻\\s*补财库\\s*(' + NUM + ')\\s*桶金?|补财库\\s*夫妻\\s*(' + NUM + ')\\s*桶金?', 'g');
    while ((m = re.exec(text))) add('正常补财库', cnNumber(m[1] || m[2]), '桶', m.index, m[0].length, { couple: true, summary: true });
    // N桶一对一补财库：108桶一对一补财库=普通一对一108桶，每条单独算
    re = new RegExp('(' + NUM + ')\\s*桶\\s*一对一\\s*补财库', 'g');
    while ((m = re.exec(text))) add('普通一对一补财库', cnNumber(m[1]), '桶', m.index, m[0].length, { couple: true });
    // 一对一补财库N桶/份、补财库一对一N桶/份、普通一对一补财库
    re = new RegExp('(?:普通\\s*)?一对一\\s*补财库\\s*(?:(' + NUM + ')\\s*(桶金|桶|份))?|补财库\\s*一对一\\s*(?:(' + NUM + ')\\s*(桶金|桶|份))?', 'g');
    while ((m = re.exec(text))) {
      var oq = m[1] || m[3], ou = m[2] || m[4];
      add('普通一对一补财库', oq ? cnNumber(oq) : 1,
        ou && ou.indexOf('桶') === 0 ? '桶' : '份', m.index, m[0].length, { couple: true });
    }
    // N桶一对一（没写补财库）：十八桶=18单
    re = new RegExp('(' + NUM + ')\\s*桶\\s*一对一', 'g');
    while ((m = re.exec(text))) add('一对一', cnNumber(m[1]), '单', m.index, m[0].length, { couple: true });
    // 补财库N桶金/N桶、N桶补财库（没写一对一/至尊）：正常补财库
    re = new RegExp('补财库金?\\s*(' + NUM + ')\\s*桶金?', 'g');
    while ((m = re.exec(text))) add('正常补财库', cnNumber(m[1]), '桶', m.index, m[0].length);
    re = new RegExp('(' + NUM + ')\\s*桶金?\\s*补财库', 'g');
    while ((m = re.exec(text))) add('正常补财库', cnNumber(m[1]), '桶', m.index, m[0].length);
    // 18神符3份：18 是品名一部分，3份是数量（先认，避免被通用项目数量抢走）
    re = new RegExp('(' + NUM + ')\\s*神符\\s*(' + NUM + ')\\s*份', 'g');
    while ((m = re.exec(text))) {
      var pn = cnNumber(m[1]);
      add((pn != null ? pn : m[1]) + '神符', cnNumber(m[2]), '份', m.index, m[0].length);
    }
    // 项目各N份/每人N份：一组项目下面多个人时每人这个数量
    re = new RegExp('(' + LEX_ALT + ')\\s*(?:各|每人)\\s*(' + NUM + ')\\s*(份|桶金|桶|瓶)', 'g');
    while ((m = re.exec(text))) {
      var info0 = lexInfo(m[1]);
      add(info0[1], cnNumber(m[2]),
        m[3].indexOf('桶') === 0 ? '桶' : (m[3] === '瓶' ? '瓶' : '份'), m.index, m[0].length);
    }
    // N份+项目：5份加强学业符、18份开财门（要在通用 N桶 之前认，
    // 否则“健康桶2桶”的2桶会被通用规则先抢走）
    re = new RegExp('(' + NUM + ')\\s*份\\s*(' + LEX_ALT + ')', 'g');
    while ((m = re.exec(text))) {
      var info1 = lexInfo(m[2]);
      add(info1[1], cnNumber(m[1]), '份', m.index, m[0].length);
    }
    // 项目+N份/桶：加强学业符5份、健康桶2桶、小孩学业符*2份
    re = new RegExp('(' + LEX_ALT + ')\\s*[*x×✖]?\\s*(' + NUM + ')\\s*(份|瓶|桶金|桶|个|单|张|根|套)', 'g');
    while ((m = re.exec(text))) {
      var info2 = lexInfo(m[1]);
      add(info2[1], cnNumber(m[2]),
        m[3].indexOf('桶') === 0 ? '桶' : (m[3] === '瓶' ? '瓶' : '份'), m.index, m[0].length);
    }
    // 项目×N（没写单位）：化太岁×2
    re = new RegExp('(' + LEX_ALT + ')\\s*(?:✖️|✖|×|✕|\\*)\\s*(' + NUM + ')(?![\\d年月日号岁])', 'g');
    while ((m = re.exec(text))) {
      var info3 = lexInfo(m[1]);
      add(info3[1], cnNumber(m[2]), info3[2], m.index, m[0].length);
    }
    // 项目后裸数字：化太岁3（不跟年月日，避免误认生日）
    re = new RegExp('(' + LEX_ALT + ')\\s*(\\d{1,3})(?![\\d年月日号岁:：])', 'g');
    while ((m = re.exec(text))) {
      var info4 = lexInfo(m[1]);
      add(info4[1], parseInt(m[2], 10), info4[2], m.index, m[0].length);
    }
    // N桶金（分项写法，项目名可能继承汇总行，见 parseEntry）
    re = new RegExp('(' + NUM + ')\\s*桶金', 'g');
    while ((m = re.exec(text))) add('桶金', cnNumber(m[1]), '桶', m.index, m[0].length, { subitem: true });
    // N桶：十八桶=18单
    re = new RegExp('(' + NUM + ')\\s*桶', 'g');
    while ((m = re.exec(text))) add('桶', cnNumber(m[1]), '单', m.index, m[0].length);
    // N方接贵人：8方接贵人=贵人8份
    re = new RegExp('(' + NUM + ')\\s*方\\s*接贵人(?:\\s*(' + NUM + ')\\s*份)?', 'g');
    while ((m = re.exec(text))) {
      var bb = cnNumber(m[1]), mmul = m[2] ? cnNumber(m[2]) : 1;
      if (bb != null && mmul != null) add('贵人', bb * mmul, '份', m.index, m[0].length);
    }
    // 接N方贵人 / N方贵人（可带倍数份）：接一方=1、接4方=4、接8方=8、四方贵人=4
    re = new RegExp('接?\\s*(' + NUM + ')\\s*方\\s*贵人(?:\\s*(' + NUM + ')\\s*份)?', 'g');
    while ((m = re.exec(text))) {
      var base = cnNumber(m[1]), mul = m[2] ? cnNumber(m[2]) : 1;
      if (base != null && mul != null) add('贵人', base * mul, '份', m.index, m[0].length);
    }
    // 贵人N方：贵人八方=8
    re = new RegExp('贵人\\s*(' + NUM + ')\\s*方(?:\\s*(' + NUM + ')\\s*份)?', 'g');
    while ((m = re.exec(text))) {
      var b2 = cnNumber(m[1]), mu2 = m[2] ? cnNumber(m[2]) : 1;
      if (b2 != null && mu2 != null) add('贵人', b2 * mu2, '份', m.index, m[0].length);
    }
    // 接贵人 / 贵人N份 / 裸贵人
    re = new RegExp('接贵人(?:\\s*(' + NUM + ')\\s*份)?', 'g');
    while ((m = re.exec(text))) add('贵人', m[1] ? cnNumber(m[1]) : 1, '份', m.index, m[0].length);
    re = new RegExp('贵人\\s*(' + NUM + ')\\s*(?:份)?', 'g');
    while ((m = re.exec(text))) add('贵人', cnNumber(m[1]), '份', m.index, m[0].length);
    re = /贵人/g;
    while ((m = re.exec(text))) add('贵人', 1, '份', m.index, m[0].length);
    // 裸项目词
    LEXICON.forEach(function (item) {
      var r = new RegExp(item[0], 'g'), mm;
      while ((mm = r.exec(text))) add(item[1], 1, item[2], mm.index, mm[0].length);
    });
    return out.sort(function (a, b) { return a.index - b.index; });
  }

  // 识别发送人昵称行，返回 {customer, rest} 或 null
  function parseSenderLine(line, nextLine, nextNextLine) {
    var t = line.trim();
    if (!t || DATETIME_LINE.test(t)) return null;
    // 分组标记行和星期行不是发送人昵称，交给分组解析处理
    if (/^[✅🧧（(]/.test(t) || /^(星期|周)[一二三四五六日天]$/.test(t)) return null;
    var m = t.match(/^(.{1,30}?)[（(]\s*\d{3,}\s*[）)]\s*[:：]\s*(.*)$/);
    if (m) return { customer: stripEmoji(m[1]), rest: m[2] || '' };
    m = t.match(/^(.{1,30}?)\s+\d{1,2}:\d{2}(?::\d{2})?\s*[:：]?\s*(.*)$/);
    if (m && !/\d{4}年/.test(m[1])) return { customer: stripEmoji(m[1]), rest: m[2] || '' };
    m = t.match(/^([^\s:：，,。＋+]{2,20})\s*[:：]\s*(.+)$/);
    if (m && !/(年|月|日|姓名|属相|地址|化太岁|健康|消灾|贵人|桶|我|来了|订单)/.test(m[1]) &&
        (hasDate(m[2]) || scanProjects(m[2]).length)) {
      return { customer: stripEmoji(m[1]), rest: m[2] };
    }
    // 昵称单独一行：本行无订单特征，接下来一两行有生日/项目
    var look = (nextLine || '') + '\n' + (nextNextLine || '');
    if ((hasDate(look) || scanProjects(look).length) &&
        !hasDate(t) && !scanProjects(t).length &&
        !/(姓名|属相|地址|电话|我|来了|订单|：|:)/.test(t) && t.length <= 30) {
      return { customer: stripEmoji(t), rest: '' };
    }
    return null;
  }

  // 拆消息：支持“昵称一行、日期时间一行、正文”连续多条
  function splitMessages(text) {
    var lines = normalizeText(text).replace(/\r\n?/g, '\n').split('\n');
    var msgs = [], cur = null, lastCustomer = '';
    for (var i = 0; i < lines.length; i++) {
      var t = lines[i].trim();
      // 昵称 + 日期时间行
      if (t && i + 1 < lines.length && DATETIME_LINE.test(lines[i + 1].trim()) &&
          !hasDate(t) && !scanProjects(t).length) {
        lastCustomer = stripEmoji(t);
        cur = { customer: lastCustomer, body: '' };
        msgs.push(cur);
        i++; // 跳过时间行
        continue;
      }
      if (DATETIME_LINE.test(t)) {
        cur = { customer: lastCustomer, body: '' };
        msgs.push(cur);
        continue;
      }
      var s = parseSenderLine(lines[i], lines[i + 1] || '', lines[i + 2] || '');
      if (s && s.customer) {
        lastCustomer = s.customer;
        cur = { customer: s.customer, body: s.rest || '' };
        msgs.push(cur);
      } else if (cur) {
        cur.body += '\n' + lines[i];
      } else {
        cur = { customer: '', body: lines[i] };
        msgs.push(cur);
      }
    }
    return msgs.filter(function (x) { return x.body.trim() || x.customer; });
  }

  // 重复批次指纹：只看正文，忽略昵称行和时间行、空白差异
  function normalizeBatch(text) {
    return splitMessages(text).map(function (m) { return m.body; }).join('\n')
      .replace(/\s+/g, '').trim();
  }
  function batchFingerprint(text) {
    var s = normalizeBatch(text), h1 = 5381, h2 = 52711;
    for (var i = 0; i < s.length; i++) {
      h1 = ((h1 << 5) + h1 + s.charCodeAt(i)) >>> 0;
      h2 = ((h2 << 5) + h2 + s.charCodeAt(s.length - 1 - i)) >>> 0;
    }
    return s.length + ':' + h1.toString(36) + ':' + h2.toString(36);
  }

  var ZODIAC = '鼠牛虎兔龙蛇马羊猴鸡狗猪';
  // 在一段文本里找人：以生日为锚，姓名可在生日前后，顺序不定
  function findPersons(text, projects) {
    var dates = [], re = new RegExp(DATE_RE_SRC, 'g'), m;
    while ((m = re.exec(text))) dates.push({ index: m.index, end: m.index + m[0].length });
    if (!dates.length) return [];
    // 遮罩非姓名词（等长替换为空格，保留位置）
    var masked = text.split('');
    function mask(a, b) { for (var i = a; i < b && i < masked.length; i++) masked[i] = ' '; }
    dates.forEach(function (d) { mask(d.index, d.end); });
    (projects || []).forEach(function (p) { mask(p.index, p.end); });
    var noise = [
      /姓名\s*[:：]?/g, /生辰\s*[:：]?/g, /属相\s*[:：]?/g, /属[鼠牛虎兔龙蛇马羊猴鸡狗猪]/g,
      /阿赞[^\s，,。＋+]{1,6}/g,
      /阳历|阴历|农历/g, /男孩|女孩|小孩|夫妻|一对一/g,
      /星期[一二三四五六日天]|周[一二三四五六日天]/g, /\d+\s*岁/g,
      /(?:✖️|✖|×|✕|\*|x|X)\s*(?:\d+|[一二两三四五六七八九十]+)\s*(?:份|瓶|桶金|桶|方|个|单|张)?/g,
      /[子丑寅卯辰巳午未申酉戌亥]时|吉时|时辰/g,
      new RegExp('[' + ZODIAC + ']', 'g'), /[男女]/g,
      /订单|地址|电话|收货|来了|发给你/g,
      new RegExp(LEX_ALT, 'g'), /贵人|桶金/g
    ];
    noise.forEach(function (r) {
      var mm, src = masked.join('');
      while ((mm = r.exec(src))) mask(mm.index, mm.index + mm[0].length);
    });
    var clean = masked.join('');
    var persons = [];
    dates.forEach(function (d, di) {
      var winStart = Math.max(di > 0 ? dates[di - 1].end : 0, d.index - 45);
      var winEnd = Math.min(di + 1 < dates.length ? dates[di + 1].index : text.length, d.end + 25);
      // 姓名不跨句号找，避免串到下一个人
      var before = text.slice(winStart, d.index);
      var cutB = Math.max(before.lastIndexOf('。'), before.lastIndexOf('；'), before.lastIndexOf(';'));
      if (cutB >= 0) winStart += cutB + 1;
      var after = text.slice(d.end, winEnd);
      var cutA = after.search(/[。；;]/);
      if (cutA >= 0) winEnd = d.end + cutA;
      var runs = [], rr = /[\u4e00-\u9fa5]{2,}/g, rm;
      var slice = clean.slice(winStart, winEnd);
      while ((rm = rr.exec(slice))) {
        var start = winStart + rm.index, end = start + rm[0].length, name = rm[0];
        if (name.length > 4) { // 长串取靠近生日的一端
          if (end <= d.index) { name = name.slice(-3); start = end - 3; }
          else { name = name.slice(0, 3); end = start + 3; }
        }
        var dist = end <= d.index ? d.index - end : (start >= d.end ? start - d.end : 0);
        runs.push({ name: name, start: start, end: end, dist: dist });
      }
      runs.sort(function (a, b) { return a.dist - b.dist || a.start - b.start; });
      if (runs.length) {
        persons.push({
          name: runs[0].name,
          index: Math.min(runs[0].start, d.index),
          end: Math.max(runs[0].end, d.end)
        });
      }
    });
    return persons;
  }

  function isAddressLine(t) {
    return /1[3-9]\d{9}/.test(t) ||
      (/(省|市|区|县|路|街|小区|单元|楼)/.test(t) && /\d/.test(t) && t.length >= 12 && !hasDate(t));
  }

  // 把一条消息正文拆成条目：项目行+人行合并，人后新项目行开新条目
  function splitEntries(body, report) {
    var rawLines = body.split('\n').map(function (x) { return x.trim(); }).filter(Boolean);
    var entries = [], cur = null;
    function dateCount(s) { var r = new RegExp(DATE_RE_SRC, 'g'); return (s.match(r) || []).length; }
    rawLines.forEach(function (line, idx) {
      if (isAddressLine(line)) return;
      var lineDate = hasDate(line), lineProj = scanProjects(line).length > 0;
      var keep = lineDate || lineProj || /姓名/.test(line) ||
        (/^[\u4e00-\u9fa5]{2,4}$/.test(line) && idx + 1 < rawLines.length &&
          (hasDate(rawLines[idx + 1]) || scanProjects(rawLines[idx + 1]).length > 0));
      if (!keep) {
        // 有生日/项目特征却没被收进条目的行，报出来让用户核对
        if (report && (lineDate || lineProj) &&
            !/(多少钱|统计|算一下|拿纸|来了|发给|谢谢|好的|收到|请问)/.test(line)) {
          report.unrecognized.push(line);
        }
        return; // 招呼行等忽略
      }
      var startNew = false;
      if (cur && dateCount(cur) > 0) {
        var couplePending = /(夫妻|一对一)/.test(cur) && /桶/.test(cur) && dateCount(cur) < 2;
        // 一组项目行下面跟多个人：后面的人行没有自己的项目时，共享这一组项目
        var curProjects = scanProjects(cur);
        var firstDate = cur.search(new RegExp(DATE_RE_SRC));
        var groupShared = lineDate && !lineProj && curProjects.length > 0 &&
          curProjects[0].index < firstDate;
        if (lineDate && !couplePending && !groupShared) startNew = true;
        else if (lineProj && !lineDate) startNew = true;
      }
      if (!cur || startNew) { cur = line; entries.push(cur); }
      else { cur += '\n' + line; entries[entries.length - 1] = cur; }
    });
    return entries;
  }

  // 没写生日时找姓名：遮掉项目和杂词，剩下的2-4字中文串当姓名
  function findNameNoDate(text, projects) {
    var masked = text.split('');
    function mask(a, b) { for (var i = a; i < b && i < masked.length; i++) masked[i] = ' '; }
    (projects || []).forEach(function (p) { mask(p.index, p.end); });
    var noise = [
      /姓名\s*[:：]?/g, /属相\s*[:：]?/g, /属[鼠牛虎兔龙蛇马羊猴鸡狗猪]/g,
      /阿赞[^\s，,。＋+]{1,6}/g, /阳历|阴历|农历|男孩|女孩|小孩|夫妻|一对一/g,
      /(?:✖️|✖|×|✕|\*|x|X)\s*(?:\d+|[一二两三四五六七八九十百]+)\s*(?:份|瓶|桶金|桶|方|个|单|张)?/g,
      /[子丑寅卯辰巳午未申酉戌亥]时|吉时|时辰/g,
      new RegExp('[' + ZODIAC + ']', 'g'), /[男女]/g,
      new RegExp(LEX_ALT, 'g'), /贵人|桶金/g
    ];
    noise.forEach(function (r) {
      var mm, src = masked.join('');
      while ((mm = r.exec(src))) mask(mm.index, mm.index + mm[0].length);
    });
    var runs = [], rr = /[\u4e00-\u9fa5]{2,4}/g, rm, clean = masked.join('');
    while ((rm = rr.exec(clean))) {
      if (/(这个|多少|钱|怎么|吗|请问|谢谢|好的|收到|麻烦|帮我|一下|全家|家人|孩子|老人|合单|订单|地址|电话|收货|来了|发给|统计|数量|算一下|拿纸)/.test(rm[0])) continue;
      runs.push({ name: rm[0], index: rm.index, end: rm.index + rm[0].length });
    }
    return runs;
  }

  function parseEntry(customer, entry, records, report) {
    var projects = scanProjects(entry);
    var persons = findPersons(entry, projects);
    if (!persons.length && projects.length) persons = findNameNoDate(entry, projects);
    function push(person, p) {
      records.push({ customer: customer || '', person: person, project: p.project, qty: p.qty, unit: p.unit });
    }
    if (!projects.length) {
      if (report && persons.length) report.unrecognized.push(entry.split('\n')[0] + '（没认出项目）');
      persons.forEach(function (person) {
        records.push({ customer: customer || '', person: person.name, project: '待确认', qty: 1, unit: '份' });
      });
      return;
    }
    if (!persons.length) {
      if (report) report.unrecognized.push(entry.split('\n')[0] + '（没认出姓名）');
      projects.forEach(function (p) { push('合单', p); });
      return;
    }
    // 汇总+分项：补财库夫妻18桶金，下面 9桶金+9桶金两人，不要重复算；
    // 分项继承汇总行的类别（正常/普通一对一/至尊）
    if (projects.length >= 3 && projects[0].summary) {
      var rest = projects.slice(1);
      var sum = rest.reduce(function (s, p) { return s + p.qty; }, 0);
      if (sum === projects[0].qty && rest.every(function (p) {
        return p.subitem || /补财库/.test(p.project);
      })) {
        rest.forEach(function (p) {
          var owner = persons.filter(function (x) { return x.index >= p.end; })[0] || persons[persons.length - 1];
          push(owner.name, { project: projects[0].project, qty: p.qty, unit: '桶' });
        });
        return;
      }
    }
    // 一组项目在最前面、下面多个人：每个人都算这一组项目
    if (persons.length > 1 && projects.every(function (p) { return p.index < persons[0].index && !p.couple; })) {
      projects.forEach(function (p) {
        persons.forEach(function (person) { push(person.name, p); });
      });
      return;
    }
    var leading = projects[0].index < persons[0].index;
    projects.forEach(function (p) {
      if (p.couple && persons.length >= 2) {
        push(persons.map(function (x) { return x.name; }).join('+'), p);
        return;
      }
      var owner = null;
      if (p.index < persons[0].index) owner = persons[0];
      else if (p.index >= persons[persons.length - 1].end) owner = persons[persons.length - 1];
      else {
        for (var i = 0; i + 1 < persons.length; i++) {
          if (p.index >= persons[i].end && p.index < persons[i + 1].index) {
            owner = leading ? persons[i + 1] : persons[i];
            break;
          }
        }
        if (!owner) { // 项目落在某人信息中间，归那个人
          owner = persons.filter(function (x) { return p.index >= x.index && p.index < x.end; })[0] || persons[0];
        }
      }
      push(owner.name, p);
    });
  }

  // 分组订单：✅子客户/家庭名，下面“🧧项目名”一行，接着多个人名行，
  // 每个人算该项目一份；行尾 ✖️两份/✖️四方/✖️1份/✖️3瓶 覆盖数量。
  var MULT_RE = new RegExp('(?:✖️|✖|×|✕|\\*|x|X)\\s*(' + NUM + ')\\s*(份|瓶|桶金|桶|方|个|单|张)?');
  function parseGroupedMessage(msg, records, report) {
    if (msg.body.indexOf('🧧') < 0) return false;
    var customer = msg.customer || '';
    var current = null; // {project, qty, unit}
    function processPerson(line) {
      var persons = findPersons(line, scanProjects(line));
      if (!persons.length) persons = findNameNoDate(line, scanProjects(line));
      if (!persons.length) {
        if (report && hasDate(line)) report.unrecognized.push(line + '（没认出姓名）');
        return;
      }
      var qty = current ? current.qty : 1;
      var unit = current ? current.unit : '份';
      var mult = line.match(MULT_RE);
      if (mult) {
        var n = cnNumber(mult[1]);
        if (n != null) {
          qty = n;
          if (mult[2] === '方') unit = '份'; // 接贵人下 ✖️四方 = 贵人4份
          else if (mult[2] === '瓶') unit = '瓶';
          else if (mult[2] && mult[2].indexOf('桶') === 0) unit = '桶';
          else if (mult[2]) unit = '份';
        }
      }
      persons.forEach(function (person) {
        records.push({
          customer: customer, person: person.name,
          project: current ? current.project : '待确认', qty: qty, unit: unit
        });
      });
    }
    function setProject(segment) {
      segment = segment.trim();
      if (!segment) { current = null; return; }
      var projects = scanProjects(segment);
      if (projects.length) {
        current = { project: projects[0].project, qty: projects[0].qty, unit: projects[0].unit };
      } else {
        // 词表外新项目：取段首词作项目名，每人一份
        var head = stripEmoji(segment.split(/[\s，,]/)[0] || '');
        current = head && !hasDate(head) ? { project: head, qty: 1, unit: '份' } : null;
      }
      // 项目与人同行（如“🧧接贵人 姓名… ✖️四方”）
      if (hasDate(segment)) processPerson(segment);
    }
    msg.body.split('\n').forEach(function (raw) {
      var line = raw.trim();
      if (!line) return;
      if (line.indexOf('✅') >= 0) {
        var parts = line.split('🧧');
        var family = stripEmoji(parts[0].replace(/✅/g, ''));
        if (family) { customer = family; current = null; }
        if (parts.length > 1) setProject(parts.slice(1).join('🧧'));
        return;
      }
      if (line.indexOf('🧧') >= 0) { setProject(line.slice(line.indexOf('🧧') + 2)); return; }
      if (isAddressLine(line)) return;
      // 没写生日的人行：已有项目段且整行只有姓名/性别/生肖/倍数才认，
      // 标题/聊天行（每个项目多少数量…）忽略
      if (!hasDate(line) && !(current &&
          /^[\u4e00-\u9fa5]{2,4}[，,、\s]*[男女]?[，,、\s]*[鼠牛虎兔龙蛇马羊猴鸡狗猪]?[，,、\s]*((?:✖️|✖|×|✕|\*|x|X)\s*(?:\d+|[一二两三四五六七八九十百]+)\s*(?:份|瓶|桶|方)?)?$/.test(line))) return;
      processPerson(line);
    });
    return true;
  }

  // 主入口：文本 -> 记录（同客户+同人+同项目+同单位合并）
  function parseOrders(text, report) {
    var records = [];
    splitMessages(text).forEach(function (msg) {
      if (parseGroupedMessage(msg, records, report)) return;
      splitEntries(msg.body, report).forEach(function (entry) {
        parseEntry(msg.customer, entry, records, report);
      });
    });
    var merged = [], seen = {};
    records.forEach(function (r) {
      var k = [r.customer, r.person, r.project, r.unit].join('|');
      if (seen[k]) seen[k].qty += r.qty;
      else { seen[k] = r; merged.push(r); }
    });
    return merged;
  }

  function summarize(records) {
    function agg(keyFn) {
      var map = {};
      records.forEach(function (r) {
        var k = keyFn(r);
        if (!map[k]) map[k] = { name: k, qty: 0, count: 0 };
        map[k].qty += r.qty; map[k].count += 1;
      });
      return Object.keys(map).map(function (k) { return map[k]; })
        .sort(function (a, b) { return b.qty - a.qty; });
    }
    return {
      byProject: agg(function (r) { return r.project; }),
      byCustomer: agg(function (r) { return r.customer || '未识别客户'; }),
      byPerson: agg(function (r) { return r.person; }),
      totalQty: records.reduce(function (s, r) { return s + r.qty; }, 0),
      totalCount: records.length
    };
  }

  // 带未识别报告：records + 需要人工核对的行
  function parseWithReport(text) {
    var report = { unrecognized: [] };
    var records = parseOrders(text, report);
    var seen = {};
    report.unrecognized = report.unrecognized.filter(function (x) {
      if (seen[x]) return false; seen[x] = 1; return true;
    }).slice(0, 50);
    return { records: records, unrecognized: report.unrecognized };
  }

  var api = {
    parseOrders: parseOrders, parseWithReport: parseWithReport,
    summarize: summarize, cnNumber: cnNumber,
    splitMessages: splitMessages, scanProjects: scanProjects,
    normalizeBatch: normalizeBatch, batchFingerprint: batchFingerprint
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.TongjiParser = api;
})(typeof window !== 'undefined' ? window : globalThis);
