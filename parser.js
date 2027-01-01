// 统计小程序解析器：浏览器与 Node 测试共用。只含合成规则，无真实客户数据。
(function (root) {
  'use strict';

  var CN_DIGITS = { '零':0,'〇':0,'一':1,'二':2,'两':2,'三':3,'四':4,'五':5,'六':6,'七':7,'八':8,'九':9 };

  function cnNumber(s) {
    if (!s) return null;
    if (/^\d+$/.test(s)) return parseInt(s, 10);
    if (s === '十') return 10;
    var m = s.match(/^([一二两三四五六七八九])?十([一二三四五六七八九])?$/);
    if (m) return (m[1] ? CN_DIGITS[m[1]] : 1) * 10 + (m[2] ? CN_DIGITS[m[2]] : 0);
    if (/^[零〇一二两三四五六七八九]$/.test(s)) return CN_DIGITS[s];
    return null;
  }
  var NUM = '(?:\\d+|[一二两三四五六七八九]?十[一二三四五六七八九]?|[一二两三四五六七八九])';

  function stripEmoji(s) {
    return s.replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\uFE0F]/gu, '').trim();
  }

  // 识别发送人昵称行。返回 {customer, rest} 或 null。
  // 支持：昵称（群号）：正文 / 昵称: 正文 / 昵称 02:23 / 昵称单独一行（下一行是订单正文）
  function parseSenderLine(line, nextLine) {
    var t = line.trim();
    if (!t) return null;
    var m = t.match(/^(.{1,30}?)[（(]\s*\d{3,}\s*[）)]\s*[:：]\s*(.*)$/);
    if (m) return { customer: stripEmoji(m[1]), rest: m[2] || '' };
    m = t.match(/^(.{1,30}?)\s+\d{1,2}:\d{2}(?::\d{2})?\s*[:：]?\s*(.*)$/);
    if (m && !/\d{4}年/.test(m[1])) return { customer: stripEmoji(m[1]), rest: m[2] || '' };
    m = t.match(/^([^\s:：，,。＋+]{2,20})\s*[:：]\s*(.+)$/);
    if (m && !/(年|月|日|化太岁|健康|消灾|贵人|桶)/.test(m[1])) {
      return { customer: stripEmoji(m[1]), rest: m[2] };
    }
    // 昵称单独一行：本行没有订单特征，下一行有姓名+生日特征
    if (nextLine && /(\d{4}\s*年|\d{4}[-/]\d{1,2}[-/]\d{1,2})/.test(nextLine) &&
        !/(\d{4}\s*年|化太岁|健康|消灾|贵人|桶|＋|\+)/.test(t) && t.length <= 30) {
      return { customer: stripEmoji(t), rest: '' };
    }
    return null;
  }

  var ZODIAC = '(?:鼠|牛|虎|兔|龙|蛇|马|羊|猴|鸡|狗|猪|老鼠)';
  // 姓名＋生日＋性别＋生肖（分隔符可为 ＋ + 空格 逗号）
  var PERSON_RE = new RegExp(
    '([\\u4e00-\\u9fa5]{2,4})\\s*[＋+ ]\\s*(\\d{4})\\s*年\\s*(\\d{1,2})\\s*月\\s*(\\d{1,2})\\s*日\\s*[＋+ ]\\s*(男|女)\\s*[＋+ ]\\s*(' + ZODIAC + ')', 'g');

  var SIMPLE_PROJECTS = ['化太岁','请健康','健康','消灾','学业府','学业','平安','财运','事业','姻缘','求子','延寿','补财库','开运门','头香','财神香','铺财路','法蜡','金砖'];

  // 扫描一段文本里的项目词，返回 [{project, qty, unit, index}]
  function scanProjects(text) {
    var out = [];
    var claimed = []; // 已占用区间，避免重复匹配（如四方贵人里的贵人）
    function overlaps(a, b) { return claimed.some(function (c) { return a < c[1] && b > c[0]; }); }
    function add(project, qty, unit, index, len) {
      if (overlaps(index, index + len)) return;
      claimed.push([index, index + len]);
      out.push({ project: project, qty: qty, unit: unit, index: index });
    }
    var re, m;

    // N桶一对一 / N桶：十八桶=18单
    re = new RegExp('(' + NUM + ')\\s*桶\\s*(一对一)?', 'g');
    while ((m = re.exec(text))) {
      var n = cnNumber(m[1]);
      if (n != null) add(m[2] ? '一对一' : '桶', n, '单', m.index, m[0].length);
    }
    // 四方贵人 / 八方贵人：数字即份数；可带 N份 倍数（四方贵人2份=8份）
    re = new RegExp('(' + NUM + ')\\s*方\\s*贵人(?:\\s*(' + NUM + ')\\s*份)?', 'g');
    while ((m = re.exec(text))) {
      var base = cnNumber(m[1]), mul = m[2] ? cnNumber(m[2]) : 1;
      if (base != null && mul != null) add('贵人', base * mul, '份', m.index, m[0].length);
    }
    // 贵人八方 / 贵人四方
    re = new RegExp('贵人\\s*(' + NUM + ')\\s*方(?:\\s*(' + NUM + ')\\s*份)?', 'g');
    while ((m = re.exec(text))) {
      var b2 = cnNumber(m[1]), mu2 = m[2] ? cnNumber(m[2]) : 1;
      if (b2 != null && mu2 != null) add('贵人', b2 * mu2, '份', m.index, m[0].length);
    }
    // 贵人N / 贵人N份
    re = new RegExp('贵人\\s*(' + NUM + ')\\s*(?:份)?', 'g');
    while ((m = re.exec(text))) {
      var n3 = cnNumber(m[1]);
      if (n3 != null) add('贵人', n3, '份', m.index, m[0].length);
    }
    // 裸贵人 = 1份
    re = /贵人/g;
    while ((m = re.exec(text))) add('贵人', 1, '份', m.index, m[0].length);
    // 其它已知项目，可带 N份/N个/N单
    SIMPLE_PROJECTS.forEach(function (p) {
      var r = new RegExp(p + '(?:\\s*(' + NUM + ')\\s*(?:份|个|单|张|根|套))?', 'g');
      var mm;
      while ((mm = r.exec(text))) {
        var q = mm[1] ? cnNumber(mm[1]) : 1;
        add(p === '请健康' ? '健康' : p, q == null ? 1 : q, '份', mm.index, mm[0].length);
      }
    });
    return out.sort(function (a, b) { return a.index - b.index; });
  }

  // 把粘贴文本拆成消息：[{customer, body}]
  function splitMessages(text) {
    var lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
    var msgs = [], cur = null;
    for (var i = 0; i < lines.length; i++) {
      var s = parseSenderLine(lines[i], lines[i + 1] || '');
      if (s && s.customer) {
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

  // 主入口：文本 -> 记录 [{customer, person, project, qty, unit}]
  function parseOrders(text) {
    var records = [];
    splitMessages(text).forEach(function (msg) {
      var body = msg.body;
      var persons = [], m;
      PERSON_RE.lastIndex = 0;
      while ((m = PERSON_RE.exec(body))) {
        persons.push({ name: m[1], index: m.index, end: m.index + m[0].length });
      }
      var projects = scanProjects(body);
      projects.forEach(function (p) {
        var owner = null;
        // 项目在某人之后、下一人之前 -> 归那个人；都在人之前 -> 归第一个人
        for (var i = 0; i < persons.length; i++) {
          if (p.index >= persons[i].end) owner = persons[i];
        }
        if (!owner && persons.length) owner = persons[0];
        records.push({
          customer: msg.customer || '',
          person: owner ? owner.name : '合单',
          project: p.project, qty: p.qty, unit: p.unit
        });
      });
      // 有人但没项目：也记一行，方便核对补填
      if (persons.length && !projects.length) {
        persons.forEach(function (person) {
          records.push({ customer: msg.customer || '', person: person.name, project: '待确认', qty: 1, unit: '份' });
        });
      }
    });
    return records;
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

  var api = { parseOrders: parseOrders, summarize: summarize, cnNumber: cnNumber, splitMessages: splitMessages };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.TongjiParser = api;
})(typeof window !== 'undefined' ? window : globalThis);
