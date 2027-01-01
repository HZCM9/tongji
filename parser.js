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
    ['普通一对一补财库','普通一对一补财库','份'], ['普通一對一補財庫','普通一对一补财库','份'],
    ['一对一补财库','普通一对一补财库','份'], ['一對一補財庫','普通一对一补财库','份'],
    ['至尊补财库','至尊补财库','份'], ['至尊補財庫','至尊补财库','份'],
    ['清水寺健康符','清水寺健康符','份'],
    ['清水寺捐香油','清水寺捐香油','瓶'],
    ['全家福挂灯笼','全家福挂灯笼','份'], ['全家福掛燈籠','全家福挂灯笼','份'],
    ['加强学业符','加强学业符','份'], ['加強學業符','加强学业符','份'],
    ['小孩学业符','小孩学业符','份'], ['小孩學業符','小孩学业符','份'],
    ['学业符加强版','加强学业符','份'], ['学业符加强','加强学业符','份'],
    ['學業符加強版','加强学业符','份'], ['學業符加強','加强学业符','份'],
    ['学业符','学业符','份'], ['學業符','学业符','份'],
    ['学业府','学业府','份'], ['學業府','学业府','份'], ['学业福','学业符','份'],
    ['健康桶','健康桶','桶'], ['健康符','健康符','份'], ['健康福','健康符','份'],
    ['消灾府','消灾符','份'], ['消災府','消灾符','份'],
    ['消灾符','消灾符','份'], ['消災符','消灾符','份'], ['消灾福','消灾符','份'],
    ['事业符','事业符','份'], ['事業符','事业符','份'], ['事业福','事业符','份'],
    ['招财符','招财符','份'], ['招財符','招财符','份'],
    ['桃花符','桃花符','份'], ['文昌符','文昌符','份'],
    ['挂灯笼','挂灯笼','份'], ['掛燈籠','挂灯笼','份'],
    ['供灯','供灯','盏'], ['供燈','供灯','盏'],
    ['放生','放生','份'], ['超度','超度','份'],
    ['化太岁符','化太岁','份'], ['化太歲符','化太岁','份'],
    ['化太岁','化太岁','份'], ['化太歲','化太岁','份'],
    ['补财库','正常补财库','份'], ['補財庫','正常补财库','份'],
    ['踩小人','踩小人','份'], ['化凶星','化凶星','份'], ['化煞','化煞','份'],
    ['开财门','开财门','份'], ['開財門','开财门','份'],
    ['神符','神符','份'], ['请健康','健康','份'], ['請健康','健康','份'],
    ['健康','健康','份'], ['消灾','消灾','份'], ['消災','消灾','份'],
    ['学业','学业','份'], ['學業','学业','份'],
    ['平安','平安','份'], ['财运','财运','份'], ['財運','财运','份'],
    ['事业','事业','份'], ['事業','事业','份'],
    ['姻缘','姻缘','份'], ['姻緣','姻缘','份'], ['求子','求子','份'],
    ['延寿','延寿','份'], ['延壽','延寿','份'],
    ['开运门','开运门','份'], ['開運門','开运门','份'],
    ['头香','头香','份'], ['頭香','头香','份'],
    ['财神香','财神香','份'], ['財神香','财神香','份'],
    ['铺财路','铺财路','份'], ['鋪財路','铺财路','份'],
    ['法蜡','法蜡','份'], ['法蠟','法蜡','份'],
    ['金砖','金砖','份'], ['金磚','金砖','份']
  ];
  var LEX_ALT = LEXICON.map(function (x) { return x[0]; }).join('|');
  function lexInfo(word) {
    for (var i = 0; i < LEXICON.length; i++) if (LEXICON[i][0] === word) return LEXICON[i];
    return [word, word, '份'];
  }

  // 遮掉不算项目的文字（等长替换，位置不变）：金额、祝愿话、媒体行
  function maskNonOrder(s) {
    function blank(m) { return m.replace(/[^\n]/g, ' '); }
    return String(s || '')
      // 媒体行：整行是图片/语音/视频等占位或说明
      .replace(/^[^\n]*\[(?:图片|圖片|语音|語音|视频|視頻|文件|位置|表情|链接|連結|名片|小程序)\][^\n]*$/gm, blank)
      .replace(/^[^\n]*(?:拍了拍|撤回了一条消息|撤回了一條消息)[^\n]*$/gm, blank)
      // 金额：599元、¥599、转账599、红包200 等，数字不算数量
      .replace(/(?:转账|轉賬|红包|紅包|付款|收款|金额|金額|价格|價格|费用|費用|已付|实付|實付|定金|尾款)\s*[:：]?\s*(?:¥|￥)?\s*\d+(?:\.\d+)?/g, blank)
      .replace(/(?:¥|￥)\s*\d+(?:\.\d+)?/g, blank)
      .replace(/\d+(?:\.\d+)?\s*(?:元|块钱|塊錢|块|塊|人民币|人民幣)/g, blank)
      // 祝愿话里的健康/平安/事业/财运不算项目
      .replace(/祝[^\s，。；;\n]{0,12}?(?:健康|平安|顺利|順利|顺遂|如意|发财|發財|吉祥|幸福|快乐|快樂)/g, blank)
      .replace(/身体健康|身體健康|万事如意|萬事如意|恭喜发财|恭喜發財|平安喜乐|平安喜樂|健康长寿|健康長壽|事业顺利|事業順利|事业有成|事業有成|财运亨通|財運亨通|心想事成|吉祥如意|福星高照|岁岁平安|歲歲平安|年年有余|年年有餘|大吉大利|顺顺利利|順順利利|平平安安|健健康康|平安健康|健康平安|生意兴隆|生意興隆|财源广进|財源廣進|福寿安康|福壽安康|阖家幸福|闔家幸福|全家幸福|幸福安康|诸事顺利|諸事順利|一切顺利|一切順利|好运连连|好運連連|鸿运当头|鴻運當頭/g, blank);
  }

  // 扫描项目：返回 [{project,qty,unit,index,end,couple?,summary?,total?}]
  function scanProjects(input) {
    var text = maskNonOrder(input);
    var out = [], claimed = [];
    function overlaps(a, b) { return claimed.some(function (c) { return a < c[1] && b > c[0]; }); }
    function add(project, qty, unit, index, len, extra) {
      if (qty == null || overlaps(index, index + len)) return;
      claimed.push([index, index + len]);
      var r = { project: project, qty: qty, unit: unit, index: index, end: index + len };
      if (extra) for (var k in extra) r[k] = extra[k];
      out.push(r);
    }
    function unitOf(u, dflt) {
      if (!u) return dflt || '份';
      if (u.indexOf('桶') === 0) return '桶';
      if (u === '瓶' || u === '盏' || u === '盞' || u === '场' || u === '場' || u === '条' || u === '條') {
        return { '盞': '盏', '場': '场', '條': '条' }[u] || u;
      }
      return '份';
    }
    var re, m;
    // 补财库分三类（价格不同）：明确写“一对一”=普通一对一补财库，
    // 明确写“至尊”=至尊补财库，其余=正常补财库，汇总分开不混。
    // N份至尊/一对一补财库：份数在前
    re = new RegExp('(' + NUM + ')\\s*份\\s*至尊\\s*(?:(?:一对一|一對一)\\s*)?(?:补财库|補財庫)', 'g');
    while ((m = re.exec(text))) add('至尊补财库', cnNumber(m[1]), '份', m.index, m[0].length);
    re = new RegExp('(' + NUM + ')\\s*份\\s*(?:普通\\s*)?(?:一对一|一對一)\\s*(?:补财库|補財庫)', 'g');
    while ((m = re.exec(text))) add('普通一对一补财库', cnNumber(m[1]), '份', m.index, m[0].length, { couple: true });
    // 至尊补财库（可带桶数，含 N桶至尊补财库、至尊一对一补财库，至尊优先）
    re = new RegExp('(' + NUM + ')\\s*桶金?\\s*至尊\\s*(?:(?:一对一|一對一)\\s*)?(?:补财库|補財庫)', 'g');
    while ((m = re.exec(text))) add('至尊补财库', cnNumber(m[1]), '桶', m.index, m[0].length);
    re = new RegExp('至尊\\s*(?:(?:一对一|一對一)\\s*)?(?:补财库|補財庫)\\s*(?:(' + NUM + ')\\s*(桶金|桶|份))?', 'g');
    while ((m = re.exec(text))) add('至尊补财库', m[1] ? cnNumber(m[1]) : 1,
      m[2] && m[2].indexOf('桶') === 0 ? '桶' : '份', m.index, m[0].length);
    // 一对一夫妻补财库N桶金：普通一对一，两人合单
    re = new RegExp('(?:一对一|一對一)\\s*夫妻\\s*(?:补财库|補財庫)\\s*(' + NUM + ')\\s*桶金?', 'g');
    while ((m = re.exec(text))) add('普通一对一补财库', cnNumber(m[1]), '桶', m.index, m[0].length, { couple: true, summary: true });
    // 夫妻补财库N桶金 / 补财库夫妻N桶金（没写一对一）：正常补财库，两人合单
    re = new RegExp('夫妻\\s*(?:补财库|補財庫)\\s*(' + NUM + ')\\s*桶金?|(?:补财库|補財庫)\\s*夫妻\\s*(' + NUM + ')\\s*桶金?', 'g');
    while ((m = re.exec(text))) add('正常补财库', cnNumber(m[1] || m[2]), '桶', m.index, m[0].length, { couple: true, summary: true });
    // N桶一对一补财库：108桶一对一补财库=普通一对一108桶，每条单独算
    re = new RegExp('(' + NUM + ')\\s*桶\\s*(?:一对一|一對一)\\s*(?:补财库|補財庫)', 'g');
    while ((m = re.exec(text))) add('普通一对一补财库', cnNumber(m[1]), '桶', m.index, m[0].length, { couple: true });
    // 一对一补财库N桶/份、补财库一对一N桶/份、普通一对一补财库
    re = new RegExp('(?:普通\\s*)?(?:一对一|一對一)\\s*(?:补财库|補財庫)\\s*(?:(' + NUM + ')\\s*(桶金|桶|份))?|(?:补财库|補財庫)\\s*(?:一对一|一對一)\\s*(?:(' + NUM + ')\\s*(桶金|桶|份))?', 'g');
    while ((m = re.exec(text))) {
      var oq = m[1] || m[3], ou = m[2] || m[4];
      add('普通一对一补财库', oq ? cnNumber(oq) : 1,
        ou && ou.indexOf('桶') === 0 ? '桶' : '份', m.index, m[0].length, { couple: true });
    }
    // N桶一对一（没写补财库）：十八桶=18单
    re = new RegExp('(' + NUM + ')\\s*桶\\s*(?:一对一|一對一)', 'g');
    while ((m = re.exec(text))) add('一对一', cnNumber(m[1]), '单', m.index, m[0].length, { couple: true });
    // 补财库N桶金/N桶、N桶补财库（没写一对一/至尊）：正常补财库
    re = new RegExp('(?:补财库|補財庫)金?\\s*(' + NUM + ')\\s*桶金?', 'g');
    while ((m = re.exec(text))) add('正常补财库', cnNumber(m[1]), '桶', m.index, m[0].length);
    re = new RegExp('(' + NUM + ')\\s*桶金?\\s*(?:补财库|補財庫)', 'g');
    while ((m = re.exec(text))) add('正常补财库', cnNumber(m[1]), '桶', m.index, m[0].length);
    // 18神符3份：18 是品名一部分，3份是数量（先认，避免被通用项目数量抢走）
    re = new RegExp('(' + NUM + ')\\s*神符\\s*(' + NUM + ')\\s*份', 'g');
    while ((m = re.exec(text))) {
      var pn = cnNumber(m[1]);
      add((pn != null ? pn : m[1]) + '神符', cnNumber(m[2]), '份', m.index, m[0].length);
    }
    // 共N份：几个人合起来总共N份，只算一次（total 标记，分配时不按人数翻倍）
    re = new RegExp('(' + LEX_ALT + ')\\s*[，,、]?\\s*(?:一共|共|总共|總共|合计|合計)\\s*(' + NUM + ')\\s*(份|桶金|桶|瓶|盏|盞|场|場|条|條)', 'g');
    while ((m = re.exec(text))) {
      var infoT = lexInfo(m[1]);
      add(infoT[1], cnNumber(m[2]), unitOf(m[3], infoT[2]), m.index, m[0].length, { total: true });
    }
    re = new RegExp('(?:一共|共|总共|總共|合计|合計)\\s*(' + NUM + ')\\s*(份|桶金|桶|瓶|盏|盞|场|場|条|條)\\s*(' + LEX_ALT + ')', 'g');
    while ((m = re.exec(text))) {
      var infoT2 = lexInfo(m[3]);
      add(infoT2[1], cnNumber(m[1]), unitOf(m[2], infoT2[2]), m.index, m[0].length, { total: true });
    }
    // 项目各N份/每人N份：一组项目下面多个人时每人这个数量
    re = new RegExp('(' + LEX_ALT + ')\\s*[，,、]?\\s*(?:各|每人|每位)\\s*(' + NUM + ')\\s*(份|桶金|桶|瓶|盏|盞|场|場|条|條)', 'g');
    while ((m = re.exec(text))) {
      var info0 = lexInfo(m[1]);
      add(info0[1], cnNumber(m[2]), unitOf(m[3], info0[2]), m.index, m[0].length);
    }
    // N份+项目：5份加强学业符、18份开财门、3盏供灯（要在通用 N桶 之前认，
    // 否则“健康桶2桶”的2桶会被通用规则先抢走）
    re = new RegExp('(' + NUM + ')\\s*(份|瓶|盏|盞|场|場|条|條)\\s*(' + LEX_ALT + ')', 'g');
    while ((m = re.exec(text))) {
      var info1 = lexInfo(m[3]);
      add(info1[1], cnNumber(m[1]), unitOf(m[2], info1[2]), m.index, m[0].length);
    }
    // 项目+N份/桶：加强学业符5份、健康桶2桶、小孩学业符*2份、供灯3盏、超度2场
    re = new RegExp('(' + LEX_ALT + ')\\s*[*x×✖]?\\s*(' + NUM + ')\\s*(份|瓶|桶金|桶|个|單|单|张|張|根|套|盏|盞|场|場|条|條)', 'g');
    while ((m = re.exec(text))) {
      var info2 = lexInfo(m[1]);
      add(info2[1], cnNumber(m[2]), unitOf(m[3], info2[2]), m.index, m[0].length);
    }
    // 项目×N（没写单位）：化太岁×2
    re = new RegExp('(' + LEX_ALT + ')\\s*(?:✖️|✖|×|✕|\\*)\\s*(' + NUM + ')(?![\\d年月日号岁])', 'g');
    while ((m = re.exec(text))) {
      var info3 = lexInfo(m[1]);
      add(info3[1], cnNumber(m[2]), info3[2], m.index, m[0].length);
    }
    // 项目后裸数字：化太岁3（不跟年月日，避免误认生日）
    re = new RegExp('(' + LEX_ALT + ')\\s*(\\d{1,3})(?![\\d年月日号岁:：元块])', 'g');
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
    re = new RegExp('(' + NUM + ')\\s*方\\s*接(?:贵人|貴人)(?:\\s*(' + NUM + ')\\s*份)?', 'g');
    while ((m = re.exec(text))) {
      var bb = cnNumber(m[1]), mmul = m[2] ? cnNumber(m[2]) : 1;
      if (bb != null && mmul != null) add('贵人', bb * mmul, '份', m.index, m[0].length);
    }
    // 接N方贵人 / N方贵人（可带倍数份）：接一方=1、接4方=4、接8方=8、四方贵人=4
    re = new RegExp('接?\\s*(' + NUM + ')\\s*方\\s*(?:贵人|貴人)(?:\\s*(' + NUM + ')\\s*份)?', 'g');
    while ((m = re.exec(text))) {
      var base = cnNumber(m[1]), mul = m[2] ? cnNumber(m[2]) : 1;
      if (base != null && mul != null) add('贵人', base * mul, '份', m.index, m[0].length);
    }
    // 贵人N方：贵人八方=8
    re = new RegExp('(?:贵人|貴人)\\s*(' + NUM + ')\\s*方(?:\\s*(' + NUM + ')\\s*份)?', 'g');
    while ((m = re.exec(text))) {
      var b2 = cnNumber(m[1]), mu2 = m[2] ? cnNumber(m[2]) : 1;
      if (b2 != null && mu2 != null) add('贵人', b2 * mu2, '份', m.index, m[0].length);
    }
    // 接贵人 / 贵人N份 / 裸贵人
    re = new RegExp('接(?:贵人|貴人)(?:\\s*(' + NUM + ')\\s*份)?', 'g');
    while ((m = re.exec(text))) add('贵人', m[1] ? cnNumber(m[1]) : 1, '份', m.index, m[0].length);
    re = new RegExp('(?:贵人|貴人)\\s*(' + NUM + ')\\s*(?:份)?', 'g');
    while ((m = re.exec(text))) add('贵人', cnNumber(m[1]), '份', m.index, m[0].length);
    re = /(?:贵人|貴人)/g;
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
    // 取消/改单行不是发送人昵称
    if (/^(取消|暂缓|暫緩|先别做|先別做|先不做|暂停|暫停|改单|改單|修改|更正)/.test(t)) return null;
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
      /姓名\s*[:：]?/g, /生辰\s*[:：]?/g, /(?:属相|屬相)\s*[:：]?/g, /[属屬][鼠牛虎兔龙龍蛇马馬羊猴鸡雞狗猪豬]/g,
      /阿赞[^\s，,。＋+]{1,6}/g,
      /阳历|阴历|农历/g, /男孩|女孩|小孩|夫妻|一对一/g,
      /星期[一二三四五六日天]|周[一二三四五六日天]/g, /\d+\s*岁/g,
      /(?:✖️|✖|×|✕|\*|x|X)\s*(?:\d+|[一二两三四五六七八九十]+)\s*(?:份|瓶|桶金|桶|方|个|单|张)?/g,
      /[子丑寅卯辰巳午未申酉戌亥]时|吉时|时辰/g,
      new RegExp('[' + ZODIAC + '龍馬雞豬]', 'g'), /[男女]/g,
      /订单|地址|电话|收货|来了|发给你/g,
      /取消|暂缓|暫緩|先别做|先別做|先不做|暂停|暫停|不要了|不做了|作废|作廢|退单|退單|改单|改單|修改|更正|改成|改为|换成|每人|每位|一共|总共|合計|合计/g,
      new RegExp(LEX_ALT, 'g'), /(?:贵人|貴人)|桶金/g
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

  // 取消/暂缓/先别做：这类不算；改单：只算改后的
  var CANCEL_RE = /(取消|暂缓|暫緩|先别做|先別做|先不做|暂停|暫停|不要了|不做了|作废|作廢|退单|退單)/;
  var CHANGE_RE = /(改单|改單|修改|更正|改成|改为|改為|换成|換成|改做|改一下|改(?!天|日|变|變))/;

  // 把一条消息正文拆成条目：项目行+人行合并，人后新项目行开新条目
  function splitEntries(body, report) {
    var rawLines = body.split('\n').map(function (x) { return x.trim(); }).filter(Boolean);
    var entries = [], cur = null;
    function dateCount(s) { var r = new RegExp(DATE_RE_SRC, 'g'); return (s.match(r) || []).length; }
    rawLines.forEach(function (line, idx) {
      if (isAddressLine(line)) return;
      var lineDate = hasDate(line), lineProj = scanProjects(line).length > 0;
      // 取消/改单行要跟上一条绑在一起判断，不能当聊天行丢掉
      var lineCancelChange = CANCEL_RE.test(line) || CHANGE_RE.test(line);
      // 有人名没项目（姓名+性别/生肖，没生日没项目）也要收进来报未识别
      var linePersonOnly = !lineDate && !lineProj &&
        (/姓名\s*[:：]?\s*[\u4e00-\u9fa5]{2,4}/.test(line) ||
         /^[\u4e00-\u9fa5]{2,4}[，,、\s]+[男女](?:[，,、\s]+[鼠牛虎兔龙龍蛇马馬羊猴鸡雞狗猪豬])?[。]?$/.test(line) ||
         /^[\u4e00-\u9fa5]{2,4}[，,、\s]+[属屬][鼠牛虎兔龙龍蛇马馬羊猴鸡雞狗猪豬][。]?$/.test(line));
      var keep = lineDate || lineProj || /姓名/.test(line) || lineCancelChange || linePersonOnly ||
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
        if (lineCancelChange && !lineDate) startNew = false; // 无生日的取消/改单行是对上一条说的
        else if (lineDate && !couplePending && !groupShared) startNew = true;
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
      /姓名\s*[:：]?/g, /(?:属相|屬相)\s*[:：]?/g, /[属屬][鼠牛虎兔龙龍蛇马馬羊猴鸡雞狗猪豬]/g,
      /阿赞[^\s，,。＋+]{1,6}/g, /阳历|阴历|农历|男孩|女孩|小孩|夫妻|一对一/g,
      /(?:✖️|✖|×|✕|\*|x|X)\s*(?:\d+|[一二两三四五六七八九十百]+)\s*(?:份|瓶|桶金|桶|方|个|单|张)?/g,
      /[子丑寅卯辰巳午未申酉戌亥]时|吉时|时辰/g,
      new RegExp('[' + ZODIAC + '龍馬雞豬]', 'g'), /[男女]/g,
      /取消|暂缓|暫緩|先别做|先別做|先不做|暂停|暫停|不要了|不做了|作废|作廢|退单|退單|改单|改單|修改|更正|改成|改为|换成|每人|每位|一共|总共|合計|合计/g,
      /和|与|與|及|都/g,
      new RegExp(LEX_ALT, 'g'), /(?:贵人|貴人)|桶金/g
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

  // 日期不对 / 属相和生日对不上：进未识别提醒（记录照常算，人工核对）
  function validateEntry(entry, report) {
    if (!report) return;
    var first = entry.split('\n')[0];
    var re = /(\d{4})年(\d{1,2})月(\d{1,2})[日号]?|(\d{2})年(\d{1,2})月(\d{1,2})[日号]|(\d{1,2})号\s*(\d{1,2})月\s*(\d{4})年|(\d{4})[-.\/](\d{1,2})[-.\/](\d{1,2})|(\d{4})\.(\d{2})(\d{2})/g;
    var dates = [], m;
    while ((m = re.exec(entry))) {
      var y, mo, d;
      if (m[1]) { y = +m[1]; mo = +m[2]; d = +m[3]; }
      else if (m[4]) { y = 1900 + (+m[4]); if (y < 1930) y += 100; mo = +m[5]; d = +m[6]; }
      else if (m[7]) { d = +m[7]; mo = +m[8]; y = +m[9]; }
      else if (m[10]) { y = +m[10]; mo = +m[11]; d = +m[12]; }
      else { y = +m[13]; mo = +m[14]; d = +m[15]; }
      dates.push({ y: y, mo: mo, d: d, index: m.index, end: m.index + m[0].length });
    }
    var tradZ = { '龍': '龙', '馬': '马', '雞': '鸡', '豬': '猪' };
    dates.forEach(function (dt, i) {
      var leap = (dt.y % 4 === 0 && dt.y % 100 !== 0) || dt.y % 400 === 0;
      var dim = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][dt.mo - 1];
      if (dt.y < 1900 || dt.y > new Date().getFullYear() || dt.mo < 1 || dt.mo > 12 ||
          dt.d < 1 || dt.d > dim) {
        report.unrecognized.push(first + '（日期不对，请核对）');
        return;
      }
      var winStart = i > 0 ? dates[i - 1].end : Math.max(0, dt.index - 30);
      var winEnd = i + 1 < dates.length ? dates[i + 1].index : Math.min(entry.length, dt.end + 20);
      var win = entry.slice(winStart, winEnd);
      // 取离生日最近的属相，多人同条时不串到别人身上
      var tokens = [], tm;
      var tre = /[属屬]([鼠牛虎兔龙龍蛇马馬羊猴鸡雞狗猪豬])|[，,、\s]([鼠牛虎兔龙龍蛇马馬羊猴鸡雞狗猪豬])(?=[，,、\s。]|$)/g;
      while ((tm = tre.exec(win))) {
        var pos = winStart + tm.index;
        var dist = pos + tm[0].length <= dt.index ? dt.index - (pos + tm[0].length)
          : (pos >= dt.end ? pos - dt.end : 0);
        tokens.push({ z: tm[1] || tm[2], dist: dist });
      }
      if (!tokens.length) return;
      tokens.sort(function (a, b) { return a.dist - b.dist; });
      var z = tradZ[tokens[0].z] || tokens[0].z;
      var expected = ZODIAC[((dt.y - 4) % 12 + 12) % 12];
      var prevYear = ZODIAC[((dt.y - 5) % 12 + 12) % 12];
      // 年初生日属相可能按上一年算（春节前后），不误报
      if (z !== expected && !(dt.mo <= 2 && z === prevYear)) {
        report.unrecognized.push(first + '（属相和生日对不上，请核对）');
      }
    });
  }

  // 取消/暂缓/先别做的不算；改单只算改后的。返回过滤后的项目列表。
  function applyCancelChange(entry, projects) {
    if (!projects.length) return projects;
    // 整单取消：这单/订单/全部/都 + 取消类词，或单独一行取消
    if (/(这单|這一單|这一单|订单|訂單|全部|整单|整單|都)[^，。；;\n]{0,8}?(取消|暂缓|暫緩|先别做|先別做|先不做|不要了|作废|作廢)/.test(entry) ||
        /(^|\n)\s*(取消|暂缓|暫緩|先别做|先別做|先不做|暂停|暫停|不要了|不做了)[。！!]?\s*($|\n)/.test(entry)) {
      return [];
    }
    var result = projects.slice();
    // 改单：改单/修改/更正 后面的项目替换前面的全部；A改B 只替换紧挨着的 A
    var cm = entry.match(CHANGE_RE);
    if (cm) {
      var after = result.filter(function (p) { return p.index > cm.index; });
      var before = result.filter(function (p) { return p.index < cm.index; });
      if (after.length && before.length) {
        if (/改单|改單|修改|更正/.test(cm[1])) {
          result = after;
        } else {
          var replaced = before[before.length - 1];
          result = result.filter(function (p) { return p !== replaced; });
        }
      } else if (!after.length && before.length) {
        // 只改数量：化太岁2份改3份 / 化太岁改成3份
        var qm = entry.slice(cm.index).match(new RegExp('(' + NUM + ')\\s*(份|桶金|桶|瓶|盏|盞|场|場|条|條)'));
        if (qm) {
          var target = before[before.length - 1];
          var nq = cnNumber(qm[1]);
          if (nq != null) target.qty = nq;
        }
      }
    }
    // 整条只有一个项目且出现取消类词（如句尾“暂缓”）：这个项目不算
    if (result.length === 1 && CANCEL_RE.test(entry)) return [];
    // 单个项目取消：项目所在分段里有取消类词
    result = result.filter(function (p) {
      var segStart = Math.max(entry.lastIndexOf('，', p.index), entry.lastIndexOf(',', p.index),
        entry.lastIndexOf('；', p.index), entry.lastIndexOf(';', p.index),
        entry.lastIndexOf('。', p.index), entry.lastIndexOf('\n', p.index)) + 1;
      var ends = ['，', ',', '；', ';', '。', '\n'].map(function (c) {
        var i = entry.indexOf(c, p.end); return i < 0 ? entry.length : i;
      });
      var segEnd = Math.min.apply(null, ends);
      var seg = entry.slice(segStart, segEnd);
      return !CANCEL_RE.test(seg) && !/不要[^，。；;\n]{0,10}了/.test(seg);
    });
    return result;
  }

  function parseEntry(customer, entry, records, report) {
    var scanned = scanProjects(entry);
    var projects = applyCancelChange(entry, scanned);
    if (scanned.length && !projects.length) return; // 取消/暂缓/先别做：不算，也不报未识别
    validateEntry(entry, report);
    var persons = findPersons(entry, projects);
    if (!persons.length) persons = findNameNoDate(entry, projects);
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
    // 共N份：几个人合起来只算一次，不按人数翻倍
    var totalProjects = projects.filter(function (p) { return p.total; });
    var normalProjects = projects.filter(function (p) { return !p.total; });
    totalProjects.forEach(function (p) {
      push(persons.map(function (x) { return x.name; }).join('+'), p);
    });
    if (!normalProjects.length) return;
    projects = normalProjects;
    // 一组项目在最前面或同一句最后面、跟多个人：每个人都算这一组项目
    if (persons.length > 1 && projects.every(function (p) { return !p.couple; }) &&
        (projects.every(function (p) { return p.index < persons[0].index; }) ||
         projects.every(function (p) { return p.index >= persons[persons.length - 1].end; }))) {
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
    var current = null; // {project, qty, unit, total, recordStart}
    var totalPersons = [];
    function flushTotal() {
      if (current && current.total && totalPersons.length) {
        records.push({
          customer: customer, person: totalPersons.join('+'),
          project: current.project, qty: current.qty, unit: current.unit
        });
      }
      totalPersons = [];
    }
    function processPerson(line) {
      if (CANCEL_RE.test(line)) return; // 这个人取消/暂缓/先别做，不算
      validateEntry(line, report);
      var persons = findPersons(line, scanProjects(line));
      if (!persons.length) persons = findNameNoDate(line, scanProjects(line));
      if (!persons.length) {
        if (report && hasDate(line)) report.unrecognized.push(line + '（没认出姓名）');
        return;
      }
      if (!current && report) report.unrecognized.push(line + '（没认出项目）');
      if (current && current.total) {
        persons.forEach(function (person) { totalPersons.push(person.name); });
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
      flushTotal();
      segment = segment.trim();
      if (!segment) { current = null; return; }
      var projects = applyCancelChange(segment, scanProjects(segment));
      if (projects.length) {
        current = {
          project: projects[0].project, qty: projects[0].qty,
          unit: projects[0].unit, total: !!projects[0].total,
          recordStart: records.length
        };
      } else if (CANCEL_RE.test(segment)) {
        current = null; // 这一段取消/暂缓/先别做
        return;
      } else {
        // 词表外新项目：取段首词作项目名，每人一份
        var head = stripEmoji(segment.split(/[\s，,]/)[0] || '');
        current = head && !hasDate(head)
          ? { project: head, qty: 1, unit: '份', total: false, recordStart: records.length } : null;
      }
      // 项目与人同行（如“🧧接贵人 姓名… ✖️四方”）
      if (hasDate(segment)) processPerson(segment);
    }
    msg.body.split('\n').forEach(function (raw) {
      var line = raw.trim();
      if (!line) return;
      if (line.indexOf('✅') >= 0) {
        flushTotal();
        var parts = line.split('🧧');
        var family = stripEmoji(parts[0].replace(/✅/g, ''));
        if (family) { customer = family; current = null; }
        if (parts.length > 1) setProject(parts.slice(1).join('🧧'));
        return;
      }
      if (line.indexOf('🧧') >= 0) { setProject(line.slice(line.indexOf('🧧') + 2)); return; }
      if (isAddressLine(line)) return;
      // 单独一行取消/暂缓/先别做：上一段项目整段不算
      if (/^(取消|暂缓|暫緩|先别做|先別做|先不做|暂停|暫停|不要了|不做了|这单取消|這一單取消)[。！!]?$/.test(line)) {
        if (current && current.recordStart != null) records.length = current.recordStart;
        totalPersons = [];
        current = null;
        return;
      }
      // 没写生日的人行：已有项目段且整行只有姓名/性别/生肖/倍数才认，
      // 标题/聊天行（每个项目多少数量…）忽略
      if (!hasDate(line) && !(current &&
          /^[\u4e00-\u9fa5]{2,4}[，,、\s]*[男女]?[，,、\s]*[鼠牛虎兔龙蛇马羊猴鸡狗猪]?[，,、\s]*((?:✖️|✖|×|✕|\*|x|X)\s*(?:\d+|[一二两三四五六七八九十百]+)\s*(?:份|瓶|桶|方)?)?$/.test(line))) return;
      processPerson(line);
    });
    flushTotal();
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
