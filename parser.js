// 简印理单解析器：浏览器与 Node 测试共用。只含合成规则，无真实客户数据。
(function (root) {
  'use strict';

  // 中文数字变体表（借 cn2an/parse-chinese-number 的分工思路自实现）：
  // 简体/繁体/大写/全角：一壹１、二贰貳弍两兩２、三叁參叄弎３、四肆４、五伍５、
  // 六陆陸６、七柒７、八捌８、九玖９、十拾、百佰、千仟、万萬、亿億、
  // 廿/念=20、卅=30、卌=40。乙/幺=1 只进 cnNumber 本体，不进 NUM：
  // 乙是天干/姓名用字、念在念经/纪念里都不是数量，文本层只在明确数量语境归一
  // （见 normalizeText 的乙/幺/念处理），免得贵人念经、王乙明被误判。
  var CN_DIGITS = { '零':0,'〇':0,'一':1,'二':2,'两':2,'兩':2,'三':3,'四':4,'五':5,'六':6,'七':7,'八':8,'九':9,
    '壹':1,'贰':2,'貳':2,'弍':2,'叁':3,'參':3,'叄':3,'弎':3,'肆':4,'伍':5,'陆':6,'陸':6,'柒':7,'捌':8,'玖':9,
    '乙':1,'幺':1 };
  function cnNumber(s) {
    if (!s) return null;
    s = String(s).replace(/[０-９]/g, function (c) {
      return String.fromCharCode(c.charCodeAt(0) - 0xFEE0);
    });
    if (/^\d+$/.test(s)) return parseInt(s, 10);
    // 廿/念=20、卅=30、卌=40，后面最多跟一位数字：廿三/念三=23、卅二=32
    var pre = s.match(/^([廿念卅卌])([一二三四五六七八九壹贰貳叁參叄肆伍陆陸柒捌玖]|\d)?$/);
    if (pre) {
      var base = { '廿': 20, '念': 20, '卅': 30, '卌': 40 }[pre[1]];
      return base + (pre[2] ? (CN_DIGITS[pre[2]] != null
        ? CN_DIGITS[pre[2]] : parseInt(pre[2], 10)) : 0);
    }
    // 通用中文数字：一百零八=108、壹仟零捌=1008、一万二千=12000，
    // 含繁体兩/貳/參/陸/萬、大写壹拾捌、混排拾8/2十3/１拾８（全角已转半角）
    if (!/^[0-9零〇一二两兩三四五六七八九壹贰貳弍叁參叄弎肆伍陆陸柒捌玖乙幺十拾百佰千仟万萬亿億]+$/.test(s)) {
      return null;
    }
    if (/\d\d/.test(s)) return null; // 18拾 这种多位阿拉伯混排不猜
    var total = 0, section = 0, num = 0, seen = false;
    var units = { '十': 10, '拾': 10, '百': 100, '佰': 100, '千': 1000, '仟': 1000 };
    var bigUnits = { '万': 10000, '萬': 10000, '亿': 100000000, '億': 100000000 };
    var lastUnit = Infinity, lastBig = Infinity, prevDigit = null;
    for (var i = 0; i < s.length; i++) {
      var ch = s[i];
      if (units[ch]) {
        if (units[ch] >= lastUnit) return null; // 十百/十十 位序不对不猜
        lastUnit = units[ch];
        section += (num || 1) * units[ch]; num = 0; prevDigit = null; seen = true;
      } else if (bigUnits[ch]) {
        if (bigUnits[ch] >= lastBig) return null;
        lastBig = bigUnits[ch]; lastUnit = Infinity;
        total += (section + num || 1) * bigUnits[ch];
        section = 0; num = 0; prevDigit = null; seen = true;
      } else {
        var d = /\d/.test(ch) ? parseInt(ch, 10) : CN_DIGITS[ch];
        if (d == null) return null;
        if ((ch === '乙' || ch === '幺') && i > 0) return null; // 乙/幺只作首位
        if (prevDigit != null && prevDigit !== 0) return null; // 一二三不是数量
        num = d; prevDigit = d; seen = true;
      }
    }
    return seen ? total + section + num : null;
  }
  // D1 不含乙/幺/念（见上）；叄/弍/弎是纯数字变体，进 D1 安全
  var D1 = '[一二两兩三四五六七八九壹贰貳弍叁參叄弎肆伍陆陸柒捌玖]';
  var DTAIL = '[零〇一二两兩三四五六七八九壹贰貳弍叁參叄弎肆伍陆陸柒捌玖十拾百佰]';
  // NUM：阿拉伯/混排（1拾8、拾8、廿3）、千仟/百佰复合与裸用（壹仟零捌、佰、仟）、
  // 十拾、廿卅卌、单字。念不在内（念经守卫），文本层先把念三份归一成23份。
  var NUM = '(?:\\d+[十拾]\\d?|[十拾]\\d|[廿卅卌]\\d|\\d+|' +
    D1 + '?[千仟]' + DTAIL + '*|' + D1 + '?[百佰]' + DTAIL + '*|' +
    D1 + '?[十拾]' + D1 + '?|[廿卅卌]' + D1 + '?|' + D1 + ')';
  // 全角数字/字母转半角，粘贴时常见
  function normalizeText(s) {
    // 简印打单 normalize_emoji 移植：keycap 1️⃣->1、①->1、⑳->20、➕->+，
    // 全角转半角；装饰 emoji 后面 stripEmoji 处理，✖ 保留当乘号
    var t = String(s || '')
      .replace(/([0-9])\uFE0F?\u20E3/g, '$1')
      // 圈数字全套：①-⑳ ❶-❿ ➀-➉ ⓵-⓾ ⑴-⒇ ⒈-⒛ ⓪
      .replace(/[⓪①-⑳❶-❿➀-➉⓵-⓾⑴-⒇⒈-⒛]/g, function (c) {
        var code = c.codePointAt(0);
        if (code === 0x24EA) return '0';
        if (code >= 0x2460 && code <= 0x2473) return String(code - 0x2460 + 1);
        if (code >= 0x2776 && code <= 0x277F) return String(code - 0x2776 + 1);
        if (code >= 0x2780 && code <= 0x2789) return String(code - 0x2780 + 1);
        if (code >= 0x24F5 && code <= 0x24FE) return String(code - 0x24F5 + 1);
        if (code >= 0x2474 && code <= 0x2487) return String(code - 0x2474 + 1);
        return String(code - 0x2488 + 1);
      })
      // 上标数字 ¹²³、罗马数字 Ⅰ-Ⅹ
      .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]/g, function (c) {
        return '0123456789'['⁰¹²³⁴⁵⁶⁷⁸⁹'.indexOf(c)];
      })
      .replace(/[ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩⅰⅱⅲⅳⅴⅵⅶⅷⅸⅹ]/g, function (c) {
        var up = 'ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ'.indexOf(c);
        return String((up >= 0 ? up : 'ⅰⅱⅲⅳⅴⅵⅶⅷⅸⅹ'.indexOf(c)) + 1);
      })
      // 乘号变体统一成 ×，加号变体统一成 +
      .replace(/[✗✘✳✱✲＊]/g, '×')
      .replace(/➕/g, '+')
      // 装饰 emoji 删掉不夹断项目和数量（🙏化太岁🙏3份）；✅🧧⚠✖ 是标记保留
      .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\uFE0F]/gu, function (c) {
        return '✅🧧⚠✖'.indexOf(c) >= 0 ? c : '';
      });
    var u = t.replace(/[０-９Ａ-Ｚａ-ｚ：；，．／｜－＋]/g, function (c) {
      return String.fromCharCode(c.charCodeAt(0) - 0xFEE0);
    }).replace(/\u3000/g, ' ');
    // 日期空格容错：1974 年 08 月 28 日 / 1990年0 6月21日 / 19 74年
    // 只收日期里的空格，不动数量和姓名之间的空格
    u = u.replace(/(\d)[ \t]+(?=\d{1,3}[ \t]*年)/g, '$1')
      .replace(/(\d)[ \t]+(?=\d[ \t]*[月日号])/g, '$1')
      .replace(/(\d)[ \t]+(?=[年月日号])/g, '$1')
      .replace(/([年月])[ \t]+(?=\d)/g, '$1')
      .replace(/(\d{4})[ \t]*([.\/-])[ \t]*(\d{1,2})[ \t]*\2[ \t]*(\d{1,2})/g, '$1$2$3$2$4');
    // 数学粗体数字 𝟐𝟎𝟐𝟔 -> 2026（法会广告里常见，免得被当项目数量）
    u = u.replace(/[\u{1D7CE}-\u{1D7FF}]/gu, function (c) {
      var cp = c.codePointAt(0);
      for (var b = 0x1D7CE; b <= 0x1D7F6; b += 10) {
        if (cp >= b && cp <= b + 9) return String(cp - b);
      }
      return c;
    });
    // 中文数字变体数量归一（合成规则）：只在明确数量语境动手，
    // 姓名/天干/生日/生肖/斤两重量/拾取动词都不碰（守卫在前）。
    var VU = '(?:桶金|份|桶|根|个(?!人)|個|盏|盞|组|組|支|套|张|張|单|單|袋|盒|包|瓶|' +
      '条|條|道|枚|场|場|尊|串|件|只|隻|块|塊|本|卷|座|碗|盘|盤|碟|杯|次|遍|回|箱|' +
      '挂|掛|片|束|封|页|頁|粒|颗|顆|股|扇|盆|炷|柱|炉|爐|锭|錠|沓|叠|疊|捆|扎)';
    var PROJ_Q = '(?:化太岁|消灾符|消灾|化凶星|补财库|補財庫|至尊|一对一|一對一|接贵人|' +
      '贵人|貴人|踩小人|健康|学业|學業|事业|事業|挂灯笼|掛燈籠|灯笼|燈籠|开运门|開運門|' +
      '开财门|開財門|金砖|法蜡|法蠟|头香|吸财星|好运红绳|捐香油|捐大米|拜象神|守财|现场单)';
    // 重量/词组守卫的右界：句尾/分隔/项目/重量名词；不含裸空格，
    // 免得王千金 女、王二两 女 这类姓名被抹掉
    var W_END = '(?:$|[，,、；;。．\\n]|\\s*(?:' + PROJ_Q + '|蜡烛|金|银|茶|酒|肉))';
    u = u
      // 斤两重量不是数量：半斤八两/两斤半/二两/两两 只在重量语境抹掉，
      // 三斤/五两等既有弱单位计数不动；两份/两桶照常是数量2
      .replace(/半斤八两/g, ' ')
      .replace(new RegExp('(?:两|兩)斤半?(?=' + W_END + ')', 'gm'), ' ')
      .replace(new RegExp('(?:二|两|兩)(?:两|兩)(?=' + W_END + ')', 'gm'), ' ')
      // 拾取/拾起/拾金不昧是动词不是拾=10：化太岁拾取3份 -> 化太岁3份
      .replace(/拾(?:取|起|到|回|得|遗|遺)/g, ' ')
      .replace(new RegExp('拾金(?=不昧|$|[，,、；;。．\\n]|\\s*' + PROJ_Q + ')', 'gm'), ' ')
      // 千金/百金是词不是1000/100+金单位（王千金+生日、千金砖不碰）
      .replace(new RegExp('(?:千|仟|百|佰)金(?=小姐|$|[，,、；;。．\\n]|\\s*' +
        PROJ_Q + ')', 'gm'), ' ')
      // 念=20 只认数量语境：念三份/念份/念三桶/念方贵人/念三化太岁/×念三；
      // 念经/纪念/想念/念珠/念三日（日期）都不动
      .replace(new RegExp('(?<![纪念想怀悼一二三四五六七八九十百千])念' +
        '([一二三四五六七八九壹贰貳叁參叄肆伍陆陸柒捌玖]|\\d)' +
        '(?=\\s*(?:' + VU + '|方\\s*(?:贵人|貴人)|[×xX*✖]|' + PROJ_Q + '))', 'g'),
        function (m, d) {
          return String(20 + (CN_DIGITS[d] != null ? CN_DIGITS[d] : parseInt(d, 10)));
        })
      .replace(new RegExp('(?<![纪念想怀悼一二三四五六七八九十百千])念' +
        '(?=\\s*(?:' + VU + '|方\\s*(?:贵人|貴人)))', 'g'), '20')
      .replace(/(?<=[×xX*✖]\s*)念([一二三四五六七八九]|\d)?(?![\u4e00-\u9fa5])/g,
        function (m, d) {
          return String(20 + (d ? (CN_DIGITS[d] != null ? CN_DIGITS[d] : parseInt(d, 10)) : 0));
        })
      // 贵人念三/贵人念 裸数量（同贵人拾捌=18）；贵人念经不碰
      .replace(/(?<=(?:贵人|貴人)\s*)念([一二三四五六七八九]|\d)?(?![\u4e00-\u9fa5])/g,
        function (m, d) {
          return String(20 + (d ? (CN_DIGITS[d] != null ? CN_DIGITS[d] : parseInt(d, 10)) : 0));
        })
      // 乙/幺=1 只认复合数量：乙拾八份/乙佰份/幺拾份/乙×化太岁/×乙；
      // 乙木/乙丑年/乙方/王乙明/客户乙/乙组/乙个 都不动（乙份本身默认1已对）
      .replace(new RegExp('[乙幺](?=(?:[十拾百佰千仟]' +
        '[零〇一二两兩三四五六七八九壹贰貳叁參叄肆伍陆陸柒捌玖十拾]*\\s*(?:' + VU +
        '|方\\s*(?:贵人|貴人))))', 'g'), '一')
      .replace(new RegExp('[乙幺](?=\\s*[×xX*✖]\\s*' + PROJ_Q + ')', 'g'), '一')
      .replace(/(?<=[×xX*✖]\s*)[乙幺](?![\u4e00-\u9fa5])/g, '一')
      // 含变体字的中文数字复合+单位统一成阿拉伯：壹拾捌份->18份、佰份->100份、
      // 廿三份->23份，好让后面只认简体/阿拉伯的旧模式也吃得到。
      // 标准写法（一份/一个/十八桶/一千零八份）不动：旧模式对它们有专门语义
      // （全家一个、又一份、一套头香、至尊…十八桶），NUM 本体已能认。
      // 单位表故意不含对/双/方/天/日/金/两/斤：一对一、四方贵人、十八神符、
      // 三天内、拾金、斤两重量都不被这步改动。
      .replace(new RegExp('[零〇一二两兩三四五六七八九壹贰貳弍叁參叄弎肆伍陆陸柒捌玖' +
        '十拾百佰千仟廿卅卌]+(?=\\s*' + VU + ')', 'g'), function (m) {
        if (!/[壹贰貳弍叁參叄弎肆伍陆陸柒捌玖拾佰仟廿卅卌兩]/.test(m)) return m;
        var n = cnNumber(m);
        return n != null && n > 0 ? String(n) : m;
      });
    // 中文数字年份：一九六一年/壹玖玖零年 -> 1961/1990年（农历生日），姓名不再被年份抢走
    u = u.replace(/[零〇一二三四五六七八九壹贰貳叁參叄肆伍陆陸柒捌玖]{4}年/g, function (m) {
      return m.slice(0, 4).split('').map(function (c) { return CN_DIGITS[c]; }).join('') + '年';
    });
    // 大写/繁体月日：1990年陆月贰拾壹日/1990年六月念三日 -> 1990年6月21/23日，
    // 生日变体不进数量、不成假人；只动含变体字的，标准一月二日保持既有行为，
    // 月/日越界不猜
    u = u.replace(/(\d{4}年)([零〇一二两兩三四五六七八九壹贰貳叁參叄肆伍陆陸柒捌玖十拾]+)月([零〇一二两兩三四五六七八九壹贰貳叁參叄肆伍陆陸柒捌玖十拾廿念卅]+)日/g,
      function (m, y, mo, da) {
        if (!/[壹贰貳叁參叄肆伍陆陸柒捌玖拾兩念]/.test(mo + da)) return m;
        var mn = cnNumber(mo), dn = cnNumber(da);
        return mn >= 1 && mn <= 12 && dn >= 1 && dn <= 31
          ? y + mn + '月' + dn + '日' : m;
      });
    u = u
      // 姓名全拼/阳历生辰标签归一，标签词不当姓名
      .replace(/^\s*\d+\.\s*[鼠牛虎兔龙蛇马羊猴鸡狗猪]\s*[:：]\s*/gm, '')
      .replace(/^\s*\d+\.\s*(?=[\u4e00-\u9fa5]{2,4}[^\n]*\d{4})/gm, '')
      .replace(/健康法蜡/g, '健康蜡烛')
      .replace(/姓名全拼\s*[:：]/g, '姓名：')
      .replace(/(?:阳历|阴历|农历)?生辰\s*[:：]/g, '生日：')
      // 闰月写法：阴历闰月的后十月二十八 -> 阴历十月二十八
      .replace(/阴历闰月[^\n]*\n(?=阳历)/g, '\n')
      .replace(/闰月的后/g, '').replace(/闰月后/g, '')
      // 拼音夹在姓名和生日之间不是另一个人：张小明 ZHANG XIAO 2015.. / 张小明，ZHANG，1981..
      .replace(/([\u4e00-\u9fa5]{2,4})([，,、\s]+)[A-Z]{2,}(?:[ \t]+[A-Z]{2,})*(?=[，,、\s]*\d{4})/g, '$1$2')
      // 踩小人的小人信息不是下单人：小人名字：X，生日.. 踩小人 / 小人X1968..踩小人
      .replace(/小人名字\s*[:：][^\n]*?(?=踩小人)/g, '')
      .replace(/小人[\u4e00-\u9fa5]{2,4}\s*(?:19|20)\d{2}[^\n]*?(?=踩小人)/g, '')
      // 紧凑生日：19850418 / 2014.0621 -> 年月日，名单里不丢人
      .replace(/(?<!\d)((?:19|20)\d{2})(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])(?!\d)/g, '$1年$2月$3日')
      .replace(/(?<!\d)((?:19|20)\d{2})\.(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])(?!\d)/g, '$1年$2月$3日')
      // 只有年份+生肖：1984年属鼠阴历.. -> 补占位月日让姓名成锚（只为识别，不改正文统计）
      .replace(/(\d{4})年(?=属[鼠牛虎兔龙蛇马羊猴鸡狗猪])/g, '$1年1月1日')
      // 商品：一个吸财星（换的）/一个好运红绳，一个不是人名，换的不是人名
      .replace(/一个(?=吸财星|吸钱星|好运红绳|粉色|蓝色|十愿)/g, '')
      .replace(/[（(]?换的[）)]?/g, '')
      .replace(/十愿手机贴(\d+)/g, '十愿手机贴$1个')
      // （化太岁）+（化凶星）2份：2份是两个项目合计，不是化凶星2份
      .replace(/([+＋][^\n+＋]*?[）)])\s*(?:\d+|[一二两三四五六七八九十]+)\s*份/g, '$1');
    // 自学200刁钻修复（合成）：繁体项目字归一、别名、标签、数量写法
    // 15:05批新格式归一（合成规则）：三师对一是做法不是数量，
    // 八分贵人=八方，化2分/2份太岁，错别字，夫妻桶词序，阿赞名不抢项目
    u = u
      .replace(/八分贵人/g, '八方贵人').replace(/四分贵人/g, '四方贵人')
      .replace(/三师对一/g, '').replace(/三師對一/g, '')
      .replace(/化\s*(\d+|[一二两三四五六七八九十]+)\s*[分份]\s*太岁/g, '化太岁$1份')
      .replace(/灾消符/g, '消灾符').replace(/健康府/g, '健康符')
      .replace(/花凶星/g, '化凶星').replace(/送穷鬼踩小人/g, '踩小人')
      .replace(/遇贵人/g, '接贵人')
      .replace(/接贵人\s*[（(]\s*([一二两三四五六七八九十]+|\d+)\s*方\s*贵人\s*[）)]/g, '接$1方贵人')
      .replace(/接贵人\s*[（(]\s*([一二两三四五六七八九十]+|\d+)\s*方\s*[）)]/g, '接$1方贵人')
      .replace(/^属性\s*[:：]/gm, '生肖：')
      .replace(/出生日期\s*[:：]/g, '生日：')
      .replace(/^出生时间\s*[:：].*$/gm, '')
      .replace(/阴历生日\s*[:：]\s*(\d{4})年(\d{1,2})月初(\d{1,2})/g, '阴历$1年$2月$3日')
      .replace(/初(\d{1,2})(?=[\s，。]|$)/gm, '$1日')
      // 阿赞+英文/单字名去掉，不让它吃掉后面的补财库/开运门/桶数
      .replace(/阿赞[A-Za-z]+/g, '阿赞')
      .replace(/阿赞(?=补财库|开运门|健康|化太岁|消灾|接贵人|踩小人|学业|\d)/g, '')
      .replace(/阿赞[佑高](?=补财库|开运门|\d)/g, '')
      // 补财库（9桶金阿赞）/补财库（108桶…夫妻俩一起补）：括号桶数就是数量，不再另算1份
      .replace(/补财库\s*[（(]\s*(\d+|[一二两三四五六七八九十]+)\s*桶金?\s*一对一\s*[）)]/g, '一对一补财库$1桶')
      .replace(/补财库\s*[（(](\d+|[一二两三四五六七八九十]+)\s*桶[^）)]*夫妻[^）)]*[）)]/g, '夫妻补财库$1桶')
      .replace(/补财库\s*[（(]\s*(\d+|[一二两三四五六七八九十]+)\s*桶金?[^）)]*[）)]/g, '补财库$1桶')
      .replace(/[（(]\s*(\d+|[一二两三四五六七八九十]+)\s*桶金?\s*[）)]\s*补财库/g, '补财库$1桶')
      // 三桶补财库3桶：前后同数只算一次
      .replace(/(?<!补财库)(?<!至尊)(?<!夫妻)([一二两三四五六七八九十]+|\d+)\s*桶\s*补财库\s*(\d+|[一二两三四五六七八九十]+)\s*桶/g,
        function (m, a, b) { return cnNumber(a) === cnNumber(b) ? '补财库' + b + '桶' : m; })
      // 夫妻桶词序归一成既有合单写法
      .replace(/夫妻(?:俩|双方|共同|一起|同)?\s*(\d+|[一二两三四五六七八九十]+)\s*桶(?:金)?\s*(?:阿赞)?\s*一对一\s*补财库/g, '夫妻一对一补财库$1桶')
      .replace(/(?<!\d桶)(?<![一二两三四五六七八九十百零]桶)补财库\s*(\d+|[一二两三四五六七八九十]+)\s*桶\s*一对一/g, '一对一补财库$1桶')
      .replace(/(?<!至尊)(?<!夫妻)(?<![\d一二两三四五六七八九十百零])(\d+)\s*桶(?:金)?\s*(?:阿赞)?\s*一对一\s*补财库/g, '一对一补财库$1桶')
      .replace(/夫妻(?:俩|双方|共同|一起)\s*(?:至尊\s*)?(\d+|[一二两三四五六七八九十]+)\s*桶金?\s*(至尊)?/g,
        function (m, n, z) { return z ? '夫妻至尊补财库' + n + '桶' : m; })
      .replace(/夫妻共同\s*补财库\s*(\d+|[一二两三四五六七八九十]+)\s*桶/g, '夫妻补财库$1桶')
      .replace(/夫妻双方\s*至尊\s*(\d+|[一二两三四五六七八九十]+)\s*桶金?/g, '夫妻至尊补财库$1桶')
      .replace(/(\d+|[一二两三四五六七八九十]+)\s*桶\s*补财库\s*[（(]夫妻[^）)]*[）)]/g, '夫妻补财库$1桶')
      .replace(/补财库\s*[（(](\d+|[一二两三四五六七八九十]+)\s*桶[^）)]*夫妻[^）)]*[）)]/g, '夫妻补财库$1桶')
      // 项目:挂灯笼 / 挂灯笼1：名单 / 挂灯笼2: 名单在后
      .replace(/^项目\s*[:：]\s*(挂灯笼|健康蜡烛)\s*$/gm, '$1')
      .replace(/^挂灯笼\s*\d+\s*[:：]\s*(?=[\u4e00-\u9fa5]{2,4}\s*\d{4})/gm, '挂灯笼\n')
      .replace(/^挂灯笼\s*\d+\s*[:：]\s*$/gm, '挂灯笼')
      // 自取头香符纸没人名不算
      .replace(/^自取.*头香符纸.*$/gm, '')
      // 1.88一套头香：1.88是规格不是数量，整套家庭共用
      .replace(/^1\.88\s*一套头香\s*$/gm, '全家头香1套')
      .replace(/^88厘米头香\s*1?\s*套\s*$/gm, '全家88厘米头香1套')
      .replace(/^88厘米头香\s*\n(?=[\u4e00-\u9fa5]{2,4}[，,、\s]*\d{4})/gm, '全家88厘米头香1个\n')
      .replace(/^一尊\s*🐑?\s*紫色\s*$/gm, '全家羊紫法蜡1根');
    u = u
      .replace(/阳生历日年月|阳历日年月|阳生历年月/g, '生日：')
      .replace(/[（(](?:可燃|燃烧)\d+天[）)]/g, '')
      .replace(/新岁平安/g, '平安')
      .replace(/健康\s*(\d+|[一二两三四五六七八九十]+)\s*桶/g, '健康桶$1桶')
      .replace(/(\d+|[一二两三四五六七八九十]+)\s*桶\s*健康(?![桶蜡法符卷])/g, '健康桶$1桶')
      .replace(/至尊健康(?![桶蜡法符卷])/g, '健康');
    // 同一条消息里夫妻合单写两遍（两夫妻各写一次）只留第一次；
    // 不同消息的同额夫妻桶不误删（按发送时间头分段）
    u = u.split(/(?=^[^\n]+\n\d{4}年\d{1,2}月\d{1,2}日\s+\d{1,2}:\d{2}$)/m).map(function (seg) {
      var seenCouple = {};
      return seg.replace(/夫妻(?:至尊|一对一)?补财库\s*(\d+|[一二两三四五六七八九十]+)\s*桶/g,
        function (m, n) {
          var k = m.replace(/\s+/g, '');
          if (seenCouple[k]) return '';
          seenCouple[k] = 1; return m;
        });
    }).join('');
    var PROJ = '(?:化双太岁|双太岁|化太岁|消灾符|消灾|化凶星|补财库|至尊补财库|一对一补财库|接贵人|贵人|踩小人|健康符|健康蜡烛|健康法蜡|健康桶|健康卷|学业符|学业桶|事业符|挂灯笼|灯笼|88厘米头香|羊紫法蜡|头香|法蜡|开财门|开运门|至尊符管|宝宝符管|消灾桶|金砖|吸财星|好运红绳|捐香油|捐大米|拜象神|健康|学业|守财|现场单)';
    u = u
      .replace(/學/g, '学').replace(/業/g, '业').replace(/蠟/g, '蜡').replace(/燭/g, '烛')
      .replace(/掛/g, '挂').replace(/燈/g, '灯').replace(/籠/g, '笼').replace(/歲/g, '岁')
      .replace(/災/g, '灾').replace(/補/g, '补').replace(/財/g, '财').replace(/庫/g, '库')
      .replace(/貴/g, '贵').replace(/斬/g, '斩').replace(/開/g, '开').replace(/運/g, '运')
      .replace(/門/g, '门').replace(/雙/g, '双').replace(/對/g, '对').replace(/馬/g, '马')
      .replace(/龍/g, '龙').replace(/雞/g, '鸡').replace(/豬/g, '猪').replace(/事業/g, '事业')
      .replace(/消灾解厄/g, '消灾符').replace(/打小人/g, '踩小人')
      .replace(/化凶星符/g, '化凶星').replace(/健康平安符/g, '健康符')
      .replace(/\bName\s*[:：]/gi, '姓名：').replace(/\bDOB\s*[:：]?/gi, '生日：')
      .replace(/\bProject\s*[:：]/gi, '项目：').replace(/\bGender\s*[:：]/gi, '性别：')
      .replace(/生于(?=\d{4})/g, '生日：')
      .replace(/本命年([鼠牛虎兔龙蛇马羊猴鸡狗猪])/g, '属$1')
      .replace(/月廿([一二三四五六七八九])日/g, '月二十$1日').replace(/月廿日/g, '月二十日')
      .replace(/月念([一二三四五六七八九])日/g, '月二十$1日').replace(/月念日/g, '月二十日')
      .replace(/月卅([一二三四五六七八九])日/g, '月三十$1日').replace(/月卅日/g, '月三十日')
      // 不是化太岁，是消灾符：被否定的项目不算
      .replace(new RegExp('不是\\s*' + PROJ + '\\s*[，,、]?\\s*是', 'g'), '')
      // 一打=12、半打=6（紧贴项目）
      .replace(new RegExp('(' + PROJ + ')\\s*一打', 'g'), '$112份')
      .replace(new RegExp('(' + PROJ + ')\\s*半打', 'g'), '$16份')
      // 项目-3 / 项目/3 / 项目:3 / 项目=3：分隔符后裸数字是数量（日期/金额除外）
      .replace(new RegExp('(' + PROJ + ')\\s*[-/:=]\\s*(\\d+)(?![\\d年月日元株组支根桶套盏瓶条道张枚个])', 'g'), '$1$2份')
      // 3份：化太岁
      .replace(new RegExp('(\\d+|[一二两三四五六七八九十]+)\\s*份\\s*[:：]\\s*(' + PROJ + ')', 'g'), '$2$1份')
      // "化太岁"3份 / 化太岁！3份 / 化太岁。3份 / 化太岁（共3份）/ 两大份
      .replace(new RegExp('["“”\']\\s*(' + PROJ + ')\\s*["“”\']', 'g'), '$1')
      .replace(new RegExp('(' + PROJ + ')\\s*[！!。．]\\s*(?=(?:\\d+|[一二两三四五六七八九十]+)\\s*份)', 'g'), '$1')
      .replace(new RegExp('(' + PROJ + ')\\s*[（(]\\s*共\\s*((?:\\d+|[一二两三四五六七八九十]+))\\s*份\\s*[）)]', 'g'), '$1$2份')
      .replace(/([一二两三四五六七八九十]+|\d+)大份/g, '$1份')
      // 挂灯笼3盏：盏是灯笼数量
      .replace(/(挂灯笼|灯笼)\s*(\d+|[一二两三四五六七八九十]+)\s*盏/g, '$1$2份')
      // 日期日数紧贴挂灯笼：1990.6.21 挂灯笼2份 的21不是数量、挂不是单位
      .replace(/(\d)[ \t]+挂灯笼/g, '$1 灯笼')
      // 蜡烛类写份也算根数：健康蜡烛2份=2根
      .replace(/(健康蜡烛|象神学业蜡烛|健康法蜡|法蜡)\s*(\d+|[一二两三四五六七八九十]+)\s*份/g, '$1$2根')
      // 阿拉伯月+中文日：1990年6月二十一日/6月念三日/6月贰拾壹日 -> 6月21/23日，
      // 免得月二十一/月念成假人；日数越界不猜
      .replace(/(\d{1,2}月)([一二三四五六七八九壹贰貳叁參叄肆伍陆陸柒捌玖十拾廿念卅]+)日/g,
        function (m, a, b) {
          var n = cnNumber(b);
          return n != null && n >= 1 && n <= 31 ? a + n + '日' : m;
        })
      // 分组标签写法：✅家庭：王小明… / 🧧项目：化太岁
      .replace(/^✅\s*家庭\s*[:：]\s*/gm, '')
      .replace(/🧧\s*项目\s*[:：]\s*/g, '')
      // 删除这单=取消；单独恢复词=不取消了
      .replace(/^(?:删除这单|删掉这单|删除订单|删除这一单)[。！!]?$/gm, '取消')
      .replace(/^(?:还是要做|还是要|还是做吧|还是做|照做|恢复吧|恢复做|恢复|继续做|继续|照常做)[。！!]?$/gm, '不取消了')
      // 自学300修复：标签别名归一（善信/弟子/客户：是姓名标签，生日日期是生日标签）
      .replace(/^(?:善信|弟子|客户姓名|报单人|下单人|客户)\s*[:：]\s*/gm, '姓名：')
      .replace(/^(?:生日日期|出生年月|出生日)\s*[:：]\s*/gm, '生日：')
      // 亲属称呼前缀不是姓名的一部分：妻子李小红/父亲王小明/儿子张小刚
      .replace(/(^|\n)(?:妻子|丈夫|父亲|母亲|儿子|女儿|爸爸|妈妈|老公|老婆)(?=[\u4e00-\u9fa5]{2,4}[\s，,、]*\d{4})/g, '$1')
      // 王小明的化太岁/王小明要化太岁/王小明想做化太岁：的/要/想做不是姓名
      // （先不要化太岁/王小明不要化太岁是取消，不能拆掉「不要」）
      .replace(new RegExp('([\\u4e00-\\u9fa5]{2,4})(想做|的|要)(?=' + PROJ + ')', 'g'),
        function (m, name, verb) {
          // 不要X/只要Y 的要不是姓名尾巴，不能拆（不要健康符只要事业符）
          return /不$/.test(name) || (verb === '要' && /只$/.test(name))
            ? m : name + ' ';
        })
      // 再加/追加+项目单独一行：是给上一人加项目，不是假人「再加/追加」
      .replace(new RegExp('^(?:再加|追加|加)(' + PROJ + ')', 'gm'), '$1')
      // 星号当分隔符：王小明*1990.6.21*化太岁，星号不是乘号
      .replace(/\*(?=\d{4}[.\-/年])/g, ' ')
      .replace(/(\d{1,2}[.\-/]\d{1,2})\*(?=[\u4e00-\u9fa5])/g, '$1 ')
      // 方括号/花括号/尖括号包项目、方括号包数量
      .replace(new RegExp('[\\[\\{<]\\s*(' + PROJ + ')\\s*[\\]\\}>]', 'g'), '$1')
      .replace(/\[(\d+|[一二两三四五六七八九十]+)(份|根|个|盏|组|支|套|张)\]/g, '（$1$2）')
      // 健康蜡烛全家一份/挂灯笼全家一个：全家在项目后也是家庭共用
      .replace(/(健康蜡烛|挂灯笼|灯笼)全家\s*(一|1|两|2|三|3)?\s*(份|根|个|盏)/g, '全家$1$2$3');
    // 转发批格式（合成规则）：外层发送人只有昵称冒号、内层客户带群号，
    // 中间夹现场备注/地址/项目标题。先归一成普通客户头+项目+人名，
    // 否则备注行会被当客户、拼音姓名整段丢、现场单数量不计。
    var onSiteSeq = 0;
    var allHealthCandle = /现场单\s*[×xX*✖]/.test(u) && /健康蜡烛/.test(u);
    u = u
      .replace(/^[ \t]*(?:[A-Za-z]-[A-Za-z]|[\u034f\u200b-\u200f\ufeff]+)\s*[:：]\s*$/gm, '')
      .replace(/^[ \t]*[:：]\s*$/gm, '')
      .replace(/^([^\n（(]{1,20}[（(]\s*\d+\s*群\s*[）)])\s*(健康蜡烛|健康法蜡|健康符|化太岁|消灾符)\s*[:：]?\s*$/gm, '$1\n$2')
      .replace(/^([^\n（(]{1,20}[（(]\s*\d+\s*群\s*[）)])\s*蜡烛\s*$/gm, '$1')
      .replace(/古法(?:经文|颂文祈福|颂文|祈福)\s*/g, '')
      .replace(/健康\s*(\d+|[一二两三四五六七八九十]+)\s*根\s*蜡烛/g, '健康蜡烛$1根')
      .replace(/(^|\n)([ \t]*)健康\s*(\d+|[一二两三四五六七八九十]+)\s*根(?=[ \t]*(?:\n|$))/g,
        '$1$2健康蜡烛$3根')
      .replace(/^\s*\d+\.\s*[鼠牛虎兔龙蛇马羊猴鸡狗猪]\s*[:：]\s*/gm, '')
      .replace(/^\s*\d+\.\s*(?=[\u4e00-\u9fa5]{2,4}[^\n]*\d{4})/gm, '')
      .replace(/^\s*(?:✅\s*)?(?:现场(?:自己)?已手写|已手写)\s*✅?\s*$/gm, '')
      .replace(/^\s*⚠\s*[:：]?\s*只打印[^\n]*$/gm, '')
      .replace(/^\s*中国[\u4e00-\u9fa5]{2,12}\s*$/gm, '')
      .replace(/^([\u4e00-\u9fa5]{2,4})[ \t]+[A-Z][A-Za-z]*(?:[ \t]+[A-Z][A-Za-z]*)+[ \t]*\n[ \t]*(\d{4}[\/.\-]\d{1,2}[\/.\-]\d{1,2})[ \t]*$/gm,
        '$1 $2')
      .replace(/^(\d{4}[\/.\-]\d{1,2}[\/.\-]\d{1,2})[ \t]*\n[ \t]*([\u4e00-\u9fa5]{2,4})[ \t]*$/gm,
        '$2 $1')
      .replace(/^([^\n]{1,20}?)现场单\s*[×xX*✖]\s*(\d+)\s*$/gm,
        function (m, cust, n) {
          onSiteSeq++;
          return cust + '\n姓名：现场' +
            '甲乙丙丁戊己庚辛壬癸'[onSiteSeq - 1] + '\n' +
            (allHealthCandle ? '健康蜡烛' + n + '根' : '现场单' + n + '单');
        });
    // 拼音姓名段泛化（v3.68 合成训练）：中文名带拼音的各种写法都归一成
    // 「中文名 日期」，拼音只是补充不是另一个人。整段多人重复出现时
    // 每人都要认，不能只认第一个。只在紧贴中文名时剥拼音，纯英文名/
    // 英文客户昵称不动。
    var PINYIN = "[A-Za-z][A-Za-z'’.-]*(?:[ \\t]+[A-Za-z][A-Za-z'’.-]*){0,3}";
    var DATE8 = "\\d{4}[\\/.\\-]\\d{1,2}[\\/.\\-]\\d{1,2}";
    u = u
      // 编号+中文名+拼音，日期在下一行：编号不是数量，先剥掉
      .replace(new RegExp("^\\s*\\d+[.、)]\\s*(?=[\\u4e00-\\u9fa5]{2,4}[^\\n]*[A-Za-z][^\\n]*\\n[^\\n]*\\d{4})", 'gm'), '')
      // 中文名（拼音）/中文名(拼音)
      .replace(new RegExp("^([\\u4e00-\\u9fa5]{2,4})[ \\t]*[（(]" + PINYIN + "[）)]", 'gm'), '$1')
      // 日期在前同行：日期 中文名 拼音
      .replace(new RegExp("^(" + DATE8 + ")[ \\t]+([\\u4e00-\\u9fa5]{2,4})[ \\t]+" + PINYIN + "[ \\t]*$", 'gm'), '$2 $1')
      // 拼音在前同行：拼音 中文名（日期同行或下一行）
      .replace(new RegExp("^" + PINYIN + "[ \\t]+(?!" + PROJ + ")([\\u4e00-\\u9fa5]{2,4})(?=[ \\t,，、]*" + DATE8 + "|[ \\t]*\\n[ \\t]*" + DATE8 + "|[ \\t]*$)", 'gm'), '$1')
      // 中文名 拼音 日期同行 / 中文名 拼音\n日期（连写/连字符/大小写都认）
      .replace(new RegExp("^([\\u4e00-\\u9fa5]{2,4})[ \\t,，、]+" + PINYIN + "[ \\t,，、]+(" + DATE8 + ")", 'gm'), '$1 $2')
      // 中文名 拼音 性别/生肖：拼音剥掉，性别生肖留给后面认
      .replace(new RegExp("^([\\u4e00-\\u9fa5]{2,4})[ \\t]+" + PINYIN + "(?=[ \\t]+[男女](?:[ \\t\\n]|$)|[ \\t]+属[鼠牛虎兔龙蛇马羊猴鸡狗猪])", 'gm'), '$1');
    // 姓名/拼音/日期分行配对（行扫描按顺序配，日期行夹在两人之间时
    // 归前面没日期的人，不抢下一人）：中文名[拼音]\n日期、日期\n中文名
    // [拼音]、中文名\n拼音\n日期、拼音\n中文名\n日期都归一「中文名 日期」
    (function () {
      var nameRe = new RegExp('^([\\u4e00-\\u9fa5]{2,4})(?:[ \\t]+' + PINYIN + ')?[ \\t]*$');
      var pinRe = new RegExp('^' + PINYIN + '[ \\t]*$');
      var dateRe = new RegExp('^(' + DATE8 + ')[ \\t]*$');
      var lines = u.split('\n'), out = [];
      for (var i = 0; i < lines.length; i++) {
        var t = lines[i].trim(), m = t.match(nameRe);
        var n1 = (lines[i + 1] || '').trim(), n2 = (lines[i + 2] || '').trim();
        if (m && dateRe.test(n1)) { out.push(m[1] + ' ' + n1); i += 1; continue; }
        if (m && pinRe.test(n1) && dateRe.test(n2)) {
          out.push(m[1] + ' ' + n2); i += 2; continue;
        }
        if (pinRe.test(t) && nameRe.test(n1) && dateRe.test(n2)) {
          out.push(n1.match(nameRe)[1] + ' ' + n2); i += 2; continue;
        }
        if (dateRe.test(t) && nameRe.test(n1)) {
          out.push(n1.match(nameRe)[1] + ' ' + t); i += 1; continue;
        }
        out.push(lines[i]);
      }
      u = out.join('\n');
    })();
    // 行级处理：出生时间去掉、倍数行并入上一行、生肖字姓名保护、问价闲聊丢弃
    var keptLines = [];
    u.split('\n').forEach(function (line) {
      var t = line.trim();
      // 备注/祝语/文案字段不建项：字段里的项目词只是说明文字
      if (/^(?:备注|祝语|文案)\s*[:：]/.test(t)) return;
      // 问价/介绍闲聊（无生日）不是订单：化太岁多少钱？/活动价99元
      if (!/\d{4}/.test(t) && /(多少钱|怎么收费|收费吗|介绍一下|活动价)/.test(t)) return;
      // ✖️2份 单独一行：并到上一行项目上
      if (/^[✖×xX]\s*(?:\d+|[一二两三四五六七八九十]+)\s*(?:份|方|桶金|桶)?$/.test(t) && keptLines.length) {
        keptLines[keptLines.length - 1] += ' ' + t;
        return;
      }
      // 生日后的出生时间不是发送时间：1990.6.21 15:00 化太岁 / 化太岁 15:00
      if (new RegExp(PROJ).test(line) && /\d{4}/.test(line) &&
          !/^\S+\s+\d{1,2}:\d{2}\s/.test(line)) { // 发送人 02:23 订单 的时间是客户头，不删
        line = line.replace(/\s*(?:上午|下午|晚上|凌晨)?\s*\d{1,2}:\d{2}(?::\d{2})?\s*/g, ' ');
      }
      // 姓名含生肖字（马小明/李小龙/司马小明）：行首姓名加标签，免得生肖字被剥掉
      // 姓名含项目字（王健康/李平安/张贵人/刘学业/陈事业）同理，整名不是项目词
      var nm = line.match(/^([\u4e00-\u9fa5]{2,4})(?=[，,、\s])/);
      if (nm && /\d{4}/.test(line) &&
          (/[鼠牛虎兔龙蛇马羊猴鸡狗猪]/.test(nm[1]) ||
           (nm[1].length === 3 &&
            /(健康|平安|贵人|学业|事业|财运|消灾|爱情)/.test(nm[1]))) &&
          !/^(姓名|性别|生肖|属相|生日|项目|客户|家庭|化太岁|消灾|补财库|健康|学业|贵人|四方|八方|一方|接贵|平安|事业|财运|爱情)/.test(nm[1])) {
        line = '姓名：' + line;
      }
      keptLines.push(line);
    });
    // 家庭为单位：没写每人一个/每人一份，家庭共用1（挂灯笼家庭只1个）；
    // 写了每人一个才每人算；各人自己写项目各算（标记结算时判断）。
    // 把家庭段改写成名单后一行内部标记，结算时合并成一条共用记录。
    (function () {
      var FAM = '(?:全家福|全家人|全家|一家[一二三四五六七八九十\\d]*口|一家|家庭|夫妻)';
      var famRe = new RegExp('^' + FAM + '[，,、:：\\s]*(?:共用|共|总共)?[，,、:：\\s]*' +
        '(?:(一|1|两|2|三|3)\\s*(?:份|根|个)\\s*)?(?:点)?\\s*(' + PROJ + '|全家福挂灯笼|全家灯笼|清水寺健康蜡烛|健康大蜡烛|大蜡烛)' +
        '[^\\n]*$');
      var famRe2 = new RegExp('^' + FAM + '[，,、:：\\s]*(' + PROJ + '|全家福挂灯笼|全家灯笼)' +
        '\\s*(?:(\\d+|[一二两三四五六七八九十]+)\\s*(份|根|个|盏|组|支|套|张))?[^\\n]*$');
      function famParse(t) {
        if (/每人|各人|各一份|各一个|各1/.test(t)) return null; // 写了每人才每人算
        if (/夫妻/.test(t) && /补财库|桶/.test(t)) return null; // 夫妻补财库合单走原逻辑
        var famHead = t.match(new RegExp('^' + FAM + '[，,、:：\\s]*'));
        if (famHead) {
          var famScan = scanProjects(t);
          if (famScan.length) {
            var famList = famScan.map(function (x) {
              return { project: x.project, qty: String(x.qty), unit: x.unit || '份' };
            });
            return { project: famList[0].project, qty: famList[0].qty,
              unit: famList[0].unit, list: famList };
          }
        }
        var m = t.match(famRe2) || t.match(famRe);
        if (!m) return null;
        var scanned = scanProjects(t.replace(new RegExp('^' + FAM + '[，,、:：\\s]*'), ''));
        if (scanned.length) {
          var list = scanned.map(function (x) {
            return { project: x.project, qty: String(x.qty), unit: x.unit || '份' };
          });
          return { project: list[0].project, qty: list[0].qty, unit: list[0].unit, list: list };
        }
        var proj = m[1] && /挂灯笼|灯笼/.test(m[1]) ? '挂灯笼'
          : /蜡烛/.test(m[1] || '') ? '健康蜡烛' : m[1];
        if (!proj) { // famRe 的项目在第2组
          proj = /挂灯笼|灯笼/.test(m[2] || '') ? '挂灯笼'
            : /蜡烛/.test(m[2] || '') ? '健康蜡烛' : m[2];
          return { project: proj, qty: m[1] || '1', unit: /蜡烛/.test(proj) ? '根' : '份' };
        }
        return { project: proj, qty: m[2] || '1',
          unit: proj === '88厘米头香' && m[3] === '个' ? '个' : m[3] === '个' || m[3] === '盏' ? '份' : (m[3] || (/蜡烛|法蜡/.test(proj) ? '根' : '份')) };
        // 组/支/套/张保留原单位（全家头香9组=9组不是1份）
      }
      function personNameOf(line) {
        var t = line.trim();
        var lm = t.match(/^(?:姓名|名字)\s*[:：]?\s*([\u4e00-\u9fa5]{2,4})(?=[，,、\s：:（(]|$)/);
        if (lm) return lm[1];
        if (!/\d{4}/.test(t)) return null;
        var m = t.match(/^([\u4e00-\u9fa5]{2,4})(?=[，,、\s：:（(]|\d{4})/);
        if (!m || /^(姓名|性别|生肖|属相|生日|项目|客户|家庭|全家|化太岁|消灾|补财库|健康|学业|挂灯笼|灯笼)/.test(m[1])) return null;
        return m[1];
      }

      // GPT建议落地：家庭共用/每人分配拆开结算、总数与每人矛盾警告、
      // 改单事件（改成=设定、再加=追加、减少=扣减）、明确重复去重。
      function prevNames() {
        var names = [];
        for (var k = out.length - 1; k >= 0; k--) {
          var ot = out[k].trim();
          if (/^全家共用：/.test(ot) || /^核对提醒\|/.test(ot) ||
              DATETIME_LINE.test(ot)) break;
          var qn = personNameOf(out[k]);
          if (qn && names.indexOf(qn) < 0) names.unshift(qn);
        }
        return names;
      }
      function followingNames(idx) {
        var names = [], seg = [], j = idx + 1;
        while (j < keptLines.length) {
          if (!keptLines[j].trim()) {
            // 空行后是另一单：下一个人自带项目行时名单到此为止
            if (names.length) {
              var j2 = j + 1;
              while (j2 < keptLines.length && !keptLines[j2].trim()) j2++;
              if (j2 < keptLines.length && personNameOf(keptLines[j2])) {
                var own = false;
                for (var j3 = j2 + 1; j3 < keptLines.length; j3++) {
                  if (!keptLines[j3].trim() || personNameOf(keptLines[j3])) break;
                  if (new RegExp(PROJ).test(keptLines[j3])) { own = true; break; }
                }
                if (own) break;
              }
            }
            seg.push(keptLines[j]); j++; continue;
          }
          // 标签块：姓名：X / 性别 / 生肖 / 生日 多人连排，属性行不截断名单
          if (names.length && /^(?:性别|生肖|属相|年龄|生日|出生|阳历|阴历|农历|阳生历)/.test(keptLines[j].trim())) {
            seg.push(keptLines[j]); j++; continue;
          }
          var pn = personNameOf(keptLines[j]);
          if (!pn) break;
          if (names.indexOf(pn) < 0) names.push(pn);
          seg.push(keptLines[j]); j++;
        }
        return { names: names, seg: seg, next: j };
      }
      function normProjName(x) {
        if (/灯笼/.test(x)) return '挂灯笼';
        if (/蜡烛/.test(x) && !/健康蜡烛/.test(x)) return '健康蜡烛';
        return x;
      }
      // 无姓名祈福汇总：X皇恩寺祈福 / 化太岁 消灾符 接贵人 / 日期，
      // 是整批汇总标题不是订单，项目不计也不报没认出。
      function pureProjectCount(t) {
        var ms = t.match(new RegExp(PROJ, 'g')) || [];
        var rest = t.replace(new RegExp(PROJ, 'g'), '')
          .replace(/(?:\d+|[一二两三四五六七八九十]+)\s*(?:份|根|个|盏|方|桶金|桶|张|套|组)/g, '')
          .replace(/[\s，,、；;+＋➕:：|/·🏮🙏✨]/g, '');
        return rest === '' ? ms.length : 0;
      }
      function nextNonEmpty(idx) {
        var j = idx + 1;
        while (j < keptLines.length && !keptLines[j].trim()) j++;
        return j < keptLines.length ? j : -1;
      }
      // 姓名：王小明 李小红 张小刚 一行多人名单
      function nameListOf(line) {
        var m = line.trim().match(/^(?:姓名|名字)\s*[:：]\s*(.+)$/);
        if (!m) return null;
        var tokens = m[1].trim().split(/[\s、，,]+/).filter(Boolean);
        if (tokens.length < 2) return null;
        if (!tokens.every(function (x) {
          return /^[\u4e00-\u9fa5]{2,4}$/.test(x) &&
            !/(性别|生日|出生|属相|生肖|年龄|愿望|祈愿|项目|地址|电话|全家|家人|平安|健康)/.test(x);
        })) return null;
        return tokens;
      }
      function followingList(idx) {
        var j = nextNonEmpty(idx);
        if (j >= 0) {
          var nl = nameListOf(keptLines[j]);
          if (nl) {
            return { names: nl.slice(), next: j + 1,
              seg: nl.map(function (n) { return '姓名：' + n; }) };
          }
        }
        return followingNames(idx);
      }
      function prevListNames() {
        var names = [], pendingOwnLC = false;
        for (var k = out.length - 1; k >= 0; k--) {
          var ot = out[k].trim();
          if (DATETIME_LINE.test(ot) || /^[~～\-—=_*·.。\s]{3,}$/.test(ot)) break;
          // 客户头（带群号/昵称冒号/分组头）是名单边界：上一客户的人
          // 不能被这一客户的健康蜡烛抓成共用名单（80单批少7根因）
          if (/[（(]\s*\d+\s*群\s*[）)]/.test(ot) || /^✅/.test(ot) ||
              (/^[^\s:：]{1,20}[:：]$/.test(ot) &&
               !/^(?:项目|姓名|名字|性别|生肖|属相|生日|出生|祈愿|愿望|备注|祈福项目)[:：]$/.test(ot) &&
               !scanProjects(ot).length)) break;
          var mk = ot.match(/^全家共用：[^|]+\|(.+)$/);
          if (mk) { // 上一个共用项的名单就是这户名单，第二个共用项接着用
            mk[1].split('、').reverse().forEach(function (n) {
              if (names.indexOf(n) < 0) names.unshift(n);
            });
            break;
          }
          if (/^核对提醒\|/.test(ot)) continue;
          var nl = nameListOf(out[k]);
          if (nl) {
            nl.slice().reverse().forEach(function (n) {
              if (names.indexOf(n) < 0) names.unshift(n);
            });
            pendingOwnLC = false;
            continue;
          }
          var qn = personNameOf(out[k]);
          if (qn) {
            // 这人自己已经有灯笼/蜡烛了，不再并进后面这户共用名单
            // （各人单独写全家灯笼各算、复合蜡烛各归本人）
            if (!pendingOwnLC && !/(挂灯笼|灯笼|蜡烛)/.test(ot) &&
                names.indexOf(qn) < 0) names.unshift(qn);
            pendingOwnLC = false;
            continue;
          }
          if (/(挂灯笼|灯笼|蜡烛)/.test(ot)) pendingOwnLC = true;
        }
        return names;
      }
      // 灯笼/蜡烛家庭行：整行只有灯笼或蜡烛（可带全家/点一个/中号/
      // 清水寺/7天7夜/价格/祈愿尾巴），没写每人就是名单共用1，
      // 不管名单在前在后、写没写全家。带别的项目的不走这里。
      function lcParse(t) {
        if (/每人|各人|每位|各一个|各一份|取消|不要/.test(t)) return null;
        if (/化太岁|消灾|补财库|化凶星|健康符|健康桶|健康卷|学业|事业|踩小人|贵人|头香|法蜡|捐香油|捐大米|开财门|开运门/.test(t)) return null;
        var s = t.replace(/[🏮🙏✨🌟💫#]/g, '')
          .replace(/[，,、:：]?\s*(?:祈愿|愿望|祈求|希望|功德回向).*$/, '')
          .replace(/清水寺|皇恩寺|大号|中号|小号|七天七夜|7天7夜|燃烧\d+天的?|\d+天\d+夜|\d+泰铢|（\d+）株|\(\d+\)株|\d+株/g, '')
          .replace(/的\s*$/, '')
          .replace(/健康(?=大蜡烛)/g, '').trim();
        var m = s.match(/^(?:以上)?(?:全家福|全家人|全家|一家[一二三四五六七八九十\d]*口|一家|家庭)?[，,、:：\s]*(?:再加|加|点|挂|共用|共)?\s*(?:(\d+|[一二两三四五六七八九十]+)\s*(?:份|根|个|盏)\s*)?(挂灯笼|灯笼|健康蜡烛|大蜡烛|蜡烛)\s*(?:(\d+|[一二两三四五六七八九十]+)\s*(?:份|根|个|盏))?\s*$/);
        if (!m) return null;
        var proj = /灯笼/.test(m[2]) ? '挂灯笼' : '健康蜡烛';
        return { project: proj, qty: cnNumber(m[1] || m[3] || '1') || 1,
          unit: proj === '健康蜡烛' ? '根' : '份' };
      }
      function sharedParse(seg) {
        if (!/(共用|合用|共同)/.test(seg)) return null;
        var pm = seg.match(new RegExp(PROJ));
        if (!pm) return null;
        // 桶也是共用数量单位（夫妻共用补财库108桶=108不是1）
        var UNIT = '(份|个|盏|根|组|张|套|桶金|桶)';
        var qm = seg.match(new RegExp('(?:共用|合用|共同)\\s*(\\d+|[一二两三四五六七八九十]+)\\s*' + UNIT + '?')) ||
          seg.match(new RegExp('(\\d+|[一二两三四五六七八九十]+)\\s*' + UNIT + '\\s*(?:共用|合用)')) ||
          seg.match(new RegExp(PROJ + '\\s*(\\d+|[一二两三四五六七八九十]+)\\s*' + UNIT));
        var proj = normProjName(pm[0]);
        var qty = qm ? (cnNumber(qm[1]) || 1) : 1;
        var unit = qm && /桶/.test(qm[2] || '') ? '桶'
          : /蜡烛|法蜡/.test(proj) ? '根' : '份';
        // 改为/改成=覆盖原数量，再加=在现数量上追加（不要再加不算追加）
        var setM = seg.match(/(?:改为|改成|改到)\s*(\d+|[一二两三四五六七八九十]+)\s*(?:桶金|桶|份|根|个|盏|组|张|套)?/);
        if (setM) qty = cnNumber(setM[1]) || qty;
        var addM = seg.match(/(?<!不要)再加\s*(\d+|[一二两三四五六七八九十]+)\s*(?:桶金|桶|份|根|个|盏|组|张|套)/);
        if (addM && qm) qty += cnNumber(addM[1]) || 0;
        return { project: proj, qty: qty, unit: unit,
          explicit: !!(qm || setM) };
      }
      function eachNormalize(seg) {
        return seg.replace(/^(?:全家|一家|家庭)\s*(?:\d+|[一二两三四五六七八九十]+)?\s*人?\s*[，,、:：]?\s*/, '')
          .replace(/每人一个/g, '每人1份').replace(/各一个/g, '各1份')
          .replace(/每人\s*(\d+|[一二两三四五六七八九十]+)\s*(?:个|盏)/g, '每人$1份')
          .replace(/各\s*(\d+|[一二两三四五六七八九十]+)\s*(?:个|盏)/g, '各$1份');
      }
      // 改单事件：找前面最近的同项目行改数量（改成=设定、减少=扣减）
      function adjustPrev(proj, mode, n) {
        for (var k = out.length - 1; k >= 0; k--) {
          var ot = out[k];
          if (DATETIME_LINE.test(ot.trim())) break;
          var pm = ot.match(new RegExp(PROJ));
          if (!pm) continue;
          if (proj && normProjName(pm[0]) !== normProjName(proj)) continue;
          var qre = new RegExp('(' + PROJ + ')\\s*(\\d+|[一二两三四五六七八九十]+)\\s*(份|根|个|盏|组|张|套|桶)');
          var qm = ot.match(qre);
          var cur = qm ? (cnNumber(qm[2]) || 1) : 1;
          var next = mode === 'set' ? n : cur - n;
          if (next < 0) {
            out.push('核对提醒|' + normProjName(pm[0]) + '只有' + cur +
              '份，却说减少' + n + '份，请核对');
            next = 0;
          }
          if (qm) out[k] = ot.replace(qre, '$1' + next + '$3');
          else out[k] = ot.replace(new RegExp(PROJ), pm[0] + next + '份');
          return true;
        }
        return false;
      }
      // 从前面最近一行里删掉指定项目（不要X只要Y/取消X单独一行用）
      function stripPrevProject(proj) {
        for (var k = out.length - 1; k >= 0; k--) {
          if (DATETIME_LINE.test(out[k].trim())) break;
          if (/^全家共用：/.test(out[k].trim())) continue;
          if (out[k].indexOf(proj) >= 0) {
            out[k] = out[k].replace(new RegExp('[+＋、，,]?\\s*' + proj +
              '\\s*(?:\\d+|[一二两三四五六七八九十]+)?\\s*(?:份|根|个|盏|组|套|张|桶金|桶)?'), '');
            return true;
          }
        }
        return false;
      }
      // 共用后个人另加/说那份不要了（GPT48）：个人另加是本人一笔，
      // 改写成普通姓名行只算一次，不拆成「王小明个/人另加」两个假人；
      // 共用后说那份不要了，共用先保留并警告请核对，不多出1+1。
      function lastSharedMark() {
        for (var k = out.length - 1; k >= 0; k--) {
          var ot = out[k].trim();
          if (DATETIME_LINE.test(ot)) break;
          var mk = ot.match(/^全家共用：(.+?)(\d+)(桶|份|根|个|盏|组|张|套)\|(.+)$/);
          if (mk) return { project: mk[1], qty: mk[2], unit: mk[3],
            names: mk[4].split('、') };
        }
        return null;
      }
      var BAD_NAME = /^(夫妻|全家|家庭|个人|大家|每人|各人|自己|本人|项目|客户|合单|不要|别|我|她|他)/;
      function personalAddParse(seg) {
        var NUM = '(\\d+|[一二两三四五六七八九十]+)';
        var UNT = '(桶金|桶|份|根|个|盏|组|张|套)';
        var hm = seg.match(new RegExp('^([\\u4e00-\\u9fa5]{2,4}?)(?:个人|单独|自己)?\\s*(?:另外加|另加|再加|外加|加)\\s*[:：]?\\s*(.+)$'));
        if (!hm || BAD_NAME.test(hm[1]) ||
            new RegExp('^(' + PROJ + ')$').test(hm[1])) return null;
        var name = hm[1], tail = hm[2].trim();
        var m1 = tail.match(new RegExp('^(?:(一对一|至尊)\\s*)?' + NUM +
          '\\s*' + UNT + '\\s*(' + PROJ + ')?[。！!]?$'));
        if (m1) {
          var proj = m1[4] || null;
          if (proj && m1[1] && proj.indexOf(m1[1]) !== 0) proj = m1[1] + proj;
          return { name: name, project: proj, qty: cnNumber(m1[2]) || 0,
            unit: /桶/.test(m1[3]) ? '桶' : m1[3] };
        }
        var m2 = tail.match(new RegExp('^(' + PROJ + ')\\s*(?:' + NUM +
          '\\s*' + UNT + '?)?[。！!]?$'));
        if (m2) return { name: name, project: m2[1],
          qty: m2[2] ? (cnNumber(m2[2]) || 0) : 1,
          unit: m2[3] ? (/桶/.test(m2[3]) ? '桶' : m2[3]) : null };
        if (pureProjectCount(tail) >= 1) // 贵人消灾等多项目尾巴原样保留两项
          return { name: name, raw: tail };
        return null;
      }
      function shareCancelParse(seg) {
        var m = seg.match(/^([\u4e00-\u9fa5]{2,4}?)(?:说|讲)?\s*[:：]?\s*(?:我|她|他|自己)?的?(?:那份|那一份|这份|这一份)?\s*(?:不要了|不要|不用了|不用|取消了|取消|不做了)[。！!]?$/);
        if (m && !BAD_NAME.test(m[1]) &&
            !new RegExp('^(' + PROJ + ')$').test(m[1]) &&
            /(说|讲|那份|那一份|这份|这一份)/.test(seg)) return m[1];
        if (/^(?:我|她|他)?的?(?:那份|那一份|这份|这一份)\s*(?:不要了|不要|不用了|取消了)[。！!]?$/.test(seg))
          return '';
        return null;
      }
      function emitPersonalAdd(pa) {
        if (pa.raw) { out.push(pa.name + ' ' + pa.raw); return true; }
        var proj = pa.project;
        if (!proj) { // 省项目：继承前面共用的项目
          var sm = lastSharedMark();
          if (!sm) return false;
          proj = sm.project;
        }
        out.push(pa.name + ' ' + proj + pa.qty + (pa.unit || ''));
        return true;
      }
      function emitShareCancel(seg) {
        var sm = lastSharedMark();
        if (!sm) return false; // 没共用的是真取消，交给原逻辑
        out.push('核对提醒|' + seg.replace(/[:：]/g, '')
          .replace(/[。！!]+$/, '') + '，共用' +
          sm.project + sm.qty + sm.unit + '先保留，请核对');
        return true;
      }
      var out = [], i = 0;
      while (i < keptLines.length) {
        var line = keptLines[i], t = line.trim();

        // 无姓名祈福汇总行不计项目：祈福标题+纯项目清单(+日期)整段丢弃，
        // 不生成合单、不报没认出；项目清单后跟真人名单的照常算（项目头）
        if (/祈福/.test(t) && !/\d{4}/.test(t) && !personNameOf(line)) {
          var pj = nextNonEmpty(i);
          if (pj >= 0 && pureProjectCount(keptLines[pj].trim()) >= 2) {
            var pk = nextNonEmpty(pj);
            i = (pk >= 0 && /^\d{4}年\d{1,2}月\d{1,2}日$/.test(keptLines[pk].trim()))
              ? pk + 1 : pj + 1;
            continue;
          }
          if (/(寺|汇总)/.test(t) && pureProjectCount(t) === 0) { i++; continue; }
        }
        if (pureProjectCount(t) >= 2) {
          var dj = nextNonEmpty(i);
          if (dj >= 0 && /^\d{4}年\d{1,2}月\d{1,2}日$/.test(keptLines[dj].trim())) {
            var dk = nextNonEmpty(dj);
            if (dk < 0 || (!personNameOf(keptLines[dk]) && !nameListOf(keptLines[dk]))) {
              i = dj + 1; continue; // 纯项目清单+日期=汇总，不是订单
            }
          }
        }
        // 灯笼/蜡烛同行名单：挂灯笼：王小明，李小红 没写每人共用1个，
        // 写了每人一个才每人算
        var lcSame = t.match(/^(?:再加一个|再加|加一个|加|全家|一家)?\s*(挂灯笼|灯笼|健康蜡烛|大蜡烛)\s*(每人一个|每人一根|每人一份|各一个|各一根|各一份)?\s*[:：，,、]\s*([\u4e00-\u9fa5]{2,4}(?:\s*[，,、]\s*[\u4e00-\u9fa5]{2,4})+)\s*(?:[，,、]?\s*祈愿.*)?$/);
        if (lcSame) {
          var lcNames = lcSame[3].split(/[，,、]/).map(function (x) { return x.trim(); })
            .filter(function (n) { return !/(祈愿|愿望|全家|家人|平安|健康)/.test(n); });
          var lcProj = /灯笼/.test(lcSame[1]) ? '挂灯笼' : '健康蜡烛';
          if (lcNames.length >= 2) {
            if (lcSame[2]) {
              lcNames.forEach(function (n) { out.push('姓名：' + n + ' ' + lcProj); });
            } else {
              out.push('全家共用：' + lcProj + '1' +
                (lcProj === '健康蜡烛' ? '根' : '份') + '|' + lcNames.join('、'));
            }
            i++; continue;
          }
        }
        // 灯笼/蜡烛名单严格共用1：名单在后（挂灯笼🏮+姓名名单/
        // 全家点一个中号健康蜡烛+名单）或名单在前（名单+挂灯笼祈愿/
        // 全家点一份健康蜡烛），没写每人只算1，不按人数翻倍
        var lc = (!/^[🧧✅]/.test(t)) ? lcParse(t) : null;
        if (lc) {
          var lcFol = followingList(i);
          if (lcFol.names.length >= 2) {
            var ej = nextNonEmpty(lcFol.next - 1);
            var eachLine = ej >= 0 ? keptLines[ej].trim()
              .match(/^(?:每人|各人|每位|各)\s*(\d+|[一二两三四五六七八九十]+)?\s*(?:个|根|份|盏)[。！!]?$/) : null;
            if (eachLine) { // 名单后写每人一个：每人算，不生成假人「一个」
              var eachQty = cnNumber(eachLine[1] || '1') || 1;
              lcFol.names.forEach(function (n) {
                out.push('姓名：' + n + ' ' + lc.project + eachQty + lc.unit);
              });
              i = ej + 1; continue;
            }
            lcFol.seg.forEach(function (l) { out.push(l); });
            out.push('全家共用：' + lc.project + lc.qty + lc.unit +
              '|' + lcFol.names.join('、'));
            i = lcFol.next; continue;
          }
          var lcPrev = (lcFol.names.length === 1) ? [] : prevListNames();
          if (lcPrev.length >= 2) {
            // 祈愿/功德回向后补的家人也归这一户共用，不另算一份推测
            var aj = i + 1, skippedWish = false;
            while (aj < keptLines.length) {
              var at = keptLines[aj].trim();
              if (!at || /^(?:愿望|祈愿|功德回向|回向)\s*[:：]/.test(at)) {
                skippedWish = skippedWish || !!at; aj++; continue;
              }
              break;
            }
            if (skippedWish && aj < keptLines.length) {
              var an = personNameOf(keptLines[aj]);
              if (an && lcPrev.indexOf(an) < 0 &&
                  !new RegExp(PROJ).test(keptLines[aj])) lcPrev.push(an);
            }
            out.push('全家共用：' + lc.project + lc.qty + lc.unit +
              '|' + lcPrev.join('、'));
            i++; continue;
          }
        }

        // 共用后个人另加/说那份不要了（GPT48）：同行带共用段时把
        // 个人/取消段挪到名单后结算，免得并进共用数量或整行被吞。
        var pcSegs = t.split(/[，,、；;]/).map(function (x) { return x.trim(); })
          .filter(Boolean);
        var pcKinds = pcSegs.map(function (seg) {
          if (personalAddParse(seg)) return 'add';
          if (shareCancelParse(seg) != null) return 'cancel';
          return null;
        });
        if (pcKinds.some(Boolean)) {
          var pcRest = pcSegs.filter(function (seg, si) { return !pcKinds[si]; });
          var pcSpecial = pcSegs.filter(function (seg, si) { return pcKinds[si]; });
          if (!pcRest.length) {
            var pcOutLen = out.length, pcHandled = 0, pcFailed = [];
            pcSegs.forEach(function (seg, si) {
              var ok = pcKinds[si] === 'add'
                ? emitPersonalAdd(personalAddParse(seg))
                : emitShareCancel(seg);
              if (ok) pcHandled++;
              else pcFailed.push({ seg: seg, kind: pcKinds[si] });
            });
            if (pcHandled && pcFailed.every(function (f) {
              return f.kind === 'cancel';
            })) {
              pcFailed.forEach(function (f) {
                out.push('核对提醒|' + f.seg.replace(/[:：]/g, '') +
                  '，请核对要取消哪一份');
              });
              i++; continue;
            }
            out.length = pcOutLen; // 没处理成的不吞行，交给原逻辑
          } else if (pcRest.length === 1 && /(共用|合用|共同)/.test(pcRest[0]) &&
              new RegExp(PROJ).test(pcRest[0])) {
            var pcFol = followingNames(i);
            keptLines.splice(i, 1, pcRest[0]);
            pcSpecial.forEach(function (seg, si) {
              keptLines.splice(pcFol.next + si, 0, seg);
            });
            continue;
          }
        }
        // 人数变化：再加一个人只重算个人项（继承每人项目），共用项不变
        var addPerson = t.match(/^再加一个人\s*(.+)$/);
        if (addPerson && personNameOf(addPerson[1])) {
          var eachProj = null;
          for (var ak = out.length - 1; ak >= 0; ak--) {
            if (DATETIME_LINE.test(out[ak].trim())) break;
            if (/(每人|各人|每位)/.test(out[ak])) {
              var apm = out[ak].match(new RegExp(PROJ));
              if (apm) { eachProj = normProjName(apm[0]); break; }
            }
          }
          out.push(addPerson[1] + (eachProj ? ' ' + eachProj : ''));
          i++; continue;
        }
        // 明确说重复：删上一单（没说删的重复照旧算两份，不误杀合法重复）
        if (/^(?:上面|刚才|刚刚|这条|这一条|那条|上一条)?\s*(?:重复了|是重复的?|重复转发|转发重复)/.test(t) ||
            /(?:重复了|和上面一样|跟上面一样)[，,、]?\s*(?:别算|不要算|删掉|删除)/.test(t)) {
          out.push('删 重复了'); i++; continue;
        }
        // 名单后「化太岁各2份」：每人2份，不是只给最后一人
        var eachTail = t.match(new RegExp('^(' + PROJ + ')\\s*各\\s*(\\d+|[一二两三四五六七八九十]+)\\s*(份|个|盏|根|组|套|张)[。！!]?$'));
        if (eachTail && prevNames().length >= 2) {
          out.push('每人' + eachTail[2] + eachTail[3] + normProjName(eachTail[1]));
          i++; continue;
        }
        // 「消灾符不要了」单独一行：从前面订单里删掉这个项目，其余保留
        var dropProj = t.match(new RegExp('^(' + PROJ + ')\\s*(?:不要了|不要|取消了|取消)[。！!]?$'));
        if (dropProj) {
          var dp = normProjName(dropProj[1]);
          for (var dk2 = out.length - 1; dk2 >= 0; dk2--) {
            if (DATETIME_LINE.test(out[dk2].trim())) break;
            if (out[dk2].indexOf(dp) >= 0) {
              out[dk2] = out[dk2].replace(new RegExp('[+＋、，,]?\\s*' + dp +
                '\\s*(?:\\d+|[一二两三四五六七八九十]+)?\\s*(?:份|根|个|盏|组|套|张|桶)?'), '');
              break;
            }
          }
          i++; continue;
        }
        // 「不要健康符只要事业符」单独一行：局部否定，只删健康符留事业符
        var negOnly = t.match(new RegExp('^不要\\s*(' + PROJ +
          ')(?:了)?[，,、\\s]*只要\\s*(.+)$'));
        if (negOnly) {
          stripPrevProject(normProjName(negOnly[1]));
          out.push('只要' + negOnly[2]);
          i++; continue;
        }
        // 「取消化太岁/不要化太岁」单独一行：删前面同项目；
        // 后面再选同项目照常算（取消后重选恢复1份）。前面没找到的
        // 不吞行，交给跨消息取消逻辑
        var cancelLine = t.match(new RegExp('^(?:取消|不要)\\s*(' + PROJ +
          ')[。！!]?$'));
        if (cancelLine && stripPrevProject(normProjName(cancelLine[1]))) {
          i++; continue;
        }
        // 「再加108桶补财库/再加补财库108桶」单独一行：追加到前面
        // 最近的共用标记或同项目人行数量上，不生成假人「再加」
        var addLine = t.match(new RegExp('^(?:再加|追加)\\s*(\\d+|[一二两三四五六七八九十]+)\\s*(桶金|桶|份|根|个|盏|组|张|套)\\s*(' + PROJ + ')?[。！!]?$'));
        var addLine2 = addLine ? null : t.match(new RegExp(
          '^(?:再加|追加)\\s*(' + PROJ + ')\\s*(\\d+|[一二两三四五六七八九十]+)\\s*(桶金|桶|份|根|个|盏|组|张|套)[。！!]?$'));
        if (addLine || addLine2) {
          var addN = cnNumber(addLine ? addLine[1] : addLine2[2]) || 0;
          var addU = /桶/.test(addLine ? addLine[2] : addLine2[3])
            ? '桶' : (addLine ? addLine[2] : addLine2[3]);
          var addP = addLine ? addLine[3] : addLine2[1];
          var bumped = false;
          for (var bk = out.length - 1; bk >= 0 && !bumped; bk--) {
            var bt = out[bk].trim();
            if (DATETIME_LINE.test(bt)) break;
            var mk2 = bt.match(/^全家共用：(.+?)(\d+)(桶|份|根|个|盏|组|张|套)\|(.+)$/);
            if (mk2) {
              if (mk2[3] === addU &&
                  (!addP || normProjName(mk2[1]) === normProjName(addP))) {
                out[bk] = '全家共用：' + mk2[1] +
                  (parseInt(mk2[2], 10) + addN) + mk2[3] + '|' + mk2[4];
                bumped = true;
              }
              continue;
            }
            if (!addP || bt.indexOf(addP) < 0) continue;
            var pq = bt.match(new RegExp(addP +
              '\\s*(\\d+|[一二两三四五六七八九十]+)\\s*(桶金|桶|份|根|个|盏|组|张|套)'));
            if (pq && (/桶/.test(pq[2]) ? '桶' : pq[2]) === addU) {
              out[bk] = bt.replace(pq[0], addP +
                ((cnNumber(pq[1]) || 0) + addN) + pq[2]);
              bumped = true;
            }
          }
          if (bumped) { i++; continue; }
        }
        // 「只做化太岁」单独一行：前面订单只保留这个项目
        var onlyProj = t.match(new RegExp('^只(?:做|要)\\s*(' + PROJ + ')[。！!]?$'));
        if (onlyProj) {
          var op = normProjName(onlyProj[1]);
          for (var ok2 = out.length - 1; ok2 >= 0; ok2--) {
            if (DATETIME_LINE.test(out[ok2].trim())) break;
            var projWords = out[ok2].match(new RegExp(PROJ, 'g')) || [];
            if (projWords.length) {
              projWords.forEach(function (w) {
                if (normProjName(w) !== op) {
                  out[ok2] = out[ok2].replace(new RegExp('[+＋、，,]?\\s*' + w +
                    '\\s*(?:\\d+|[一二两三四五六七八九十]+)?\\s*(?:份|根|个|盏|组|套|张|桶)?'), '');
                }
              });
              break;
            }
          }
          i++; continue;
        }
        // 改单事件：项目改成N份=设定总量（不是再加）；减少N份=扣减
        var setM = t.match(new RegExp('^(' + PROJ + ')\\s*(?:改成|改为|改到)\\s*(\\d+|[一二两三四五六七八九十]+)\\s*(?:份|个|盏|根)?[。！!]?$'));
        var decM = t.match(new RegExp('^(?:(' + PROJ + ')\\s*)?(?:减少|减掉|减|少做|少打)\\s*(\\d+|[一二两三四五六七八九十]+)\\s*(?:份|个|盏|根)[。！!]?$'));
        if (setM && adjustPrev(setM[1], 'set', cnNumber(setM[2]) || 0)) { i++; continue; }
        if (decM && adjustPrev(decM[1] || null, 'dec', cnNumber(decM[2]) || 0)) { i++; continue; }
        // 总数与每人矛盾：化太岁共3份，每人1份（4人）-> 按每人算 + 警告，不把总数当每人数量
        var contraM = t.match(new RegExp('^(' + PROJ + ')\\s*(?:一共|总共|共)\\s*(\\d+|[一二两三四五六七八九十]+)\\s*(?:份|个|盏|根)[，,、；;\\s]*(?:每人|各人|每位)\\s*(\\d+|[一二两三四五六七八九十]+)\\s*(?:份|个|盏|根)[。！!]?$')) ||
          t.match(new RegExp('^(?:每人|各人|每位)\\s*(\\d+|[一二两三四五六七八九十]+)\\s*(?:份|个|盏|根)\\s*(' + PROJ + ')[，,、；;\\s]*(?:一共|总共|共)\\s*(\\d+|[一二两三四五六七八九十]+)\\s*(?:份|个|盏|根)[。！!]?$'));
        if (contraM) {
          var cProj, cTotal, cEach;
          if (/^(?:每人|各人|每位)/.test(t)) {
            cEach = cnNumber(contraM[1]) || 1; cProj = contraM[2];
            cTotal = cnNumber(contraM[3]) || 0;
          } else {
            cProj = contraM[1]; cTotal = cnNumber(contraM[2]) || 0;
            cEach = cnNumber(contraM[3]) || 1;
          }
          var cPrev = prevNames(), cFol = followingNames(i);
          var cPeople = cPrev.length >= 2 ? cPrev.length : cFol.names.length;
          if (!cPeople) {
            out.push('核对提醒|' + normProjName(cProj) + '共' + cTotal +
              '份、每人' + cEach + '份，没写几个人，请核对');
          } else if (cPeople * cEach !== cTotal) {
            out.push('核对提醒|' + normProjName(cProj) + '共' + cTotal +
              '份、每人' + cEach + '份、' + cPeople + '个人对不上，请核对');
          }
          out.push('每人' + cEach + '份' + normProjName(cProj));
          i++; continue;
        }
        // 总量头 + 各人自带项目：化太岁一共2份 + 3人各1份 -> 按各人算，合计对不上警告
        var totalHead = t.match(new RegExp('^(' + PROJ + ')\\s*(?:一共|总共|共)\\s*(\\d+|[一二两三四五六七八九十]+)\\s*(?:份|个|盏|根)[。！!]?$'));
        if (totalHead) {
          var thFol = followingNames(i);
          var thProj = normProjName(totalHead[1]);
          var thOwn = thFol.seg.filter(function (l) {
            return personNameOf(l) && new RegExp(PROJ).test(l);
          });
          if (thFol.names.length >= 2 && thOwn.length === thFol.names.length) {
            var thSum = 0;
            thFol.seg.forEach(function (l) {
              if (!personNameOf(l)) return;
              var qm2 = l.match(new RegExp(PROJ + '\\s*(\\d+|[一二两三四五六七八九十]+)\\s*(?:份|个|盏|根)'));
              thSum += qm2 ? (cnNumber(qm2[1]) || 1) : 1;
            });
            var thTotal = cnNumber(totalHead[2]) || 0;
            if (thSum !== thTotal) {
              out.push('核对提醒|' + thProj + '说一共' + thTotal + '份，下面' +
                thFol.names.length + '个人合计' + thSum + '份对不上，请核对');
            }
            thFol.seg.forEach(function (l) { out.push(l); });
            i = thFol.next; continue;
          }
        }
        // 家庭分配：每人一份X + 共用一个Y 同行/共用单独行，共用只算一份不翻倍
        if (/(共用|合用|共同)/.test(t) && new RegExp(PROJ).test(t) &&
            !personNameOf(line)) {
          var segs = t.split(/[，,、；;+＋]/).map(function (x) { return x.trim(); })
            .filter(Boolean);
          // 共用+每人同段是矛盾写法：按每人展开并警告，不能算成共用1
          var contraSegs = segs.filter(function (seg) {
            return /(共用|合用|共同)/.test(seg) &&
              /(每人|各人|每位)/.test(seg) && new RegExp(PROJ).test(seg);
          });
          if (contraSegs.length && contraSegs.length === segs.length) {
            var kPrev = prevNames(), kFol = followingNames(i);
            var kNames = kPrev.length >= 2 ? kPrev : kFol.names;
            if (kNames.length >= 2) {
              contraSegs.forEach(function (seg) {
                out.push(eachNormalize(seg.replace(/共用|合用|共同/g, '')));
              });
              if (kPrev.length < 2) kFol.seg.forEach(function (l) { out.push(l); });
              // 警告放名单后：紧贴发送人头会被当成转发客户名吞掉
              out.push('核对提醒|共用和每人矛盾，按每人算，请核对');
              i = kPrev.length >= 2 ? i + 1 : kFol.next;
              continue;
            }
          }
          var sharedSegs = [], eachSegs = [], otherSegs = [];
          segs.forEach(function (seg) {
            if (sharedParse(seg)) sharedSegs.push(seg);
            else if (/(每人|各人|每位)/.test(seg) && new RegExp(PROJ).test(seg)) eachSegs.push(seg);
            else otherSegs.push(seg);
          });
          // 同行「再加N桶」段是追加到共用数量上，不是别的项目
          var addExtra = 0, addUnit = null;
          if (sharedSegs.length && otherSegs.length &&
              otherSegs.every(function (seg) {
                var am2 = seg.match(/^再加\s*(\d+|[一二两三四五六七八九十]+)\s*(桶金|桶|份|根|个|盏|组|张|套)$/);
                if (!am2) return false;
                addExtra += cnNumber(am2[1]) || 0;
                addUnit = /桶/.test(am2[2]) ? '桶' : am2[2];
                return true;
              })) otherSegs = [];
          else addExtra = 0;
          if (sharedSegs.length && !otherSegs.length) {
            var aPrev = prevNames(), aFol = followingNames(i);
            var aNames = aPrev.length >= 2 ? aPrev : aFol.names;
            if (aNames.length >= 2) {
              // 疑问句不算共用证据：C口径家庭共用优先，按共用算但警告
              var pendingWarnings = [];
              if (/(?:是否|是不是)\s*(?:共用|合用)/.test(t) ||
                  /(?:共用|合用)[^，,、；;]*吗[？?]?$/.test(t)) {
                pendingWarnings.push('核对提醒|是否共用请核对，先按共用算');
              }
              // 明确共用 + 每人各写同一项目：共用只算一次不翻倍。
              // 数量相同按该数量共用一份；数量不同是冲突待确认，
              // 不静默相加，保守取较小数并警告。名单在前在后都一样。
              var conflictQty = null, conflictUnit = null;
              var sp0 = sharedParse(sharedSegs[0]);
              if (sharedSegs.length === 1) {
                var ownEntries = [];
                if (aPrev.length >= 2) {
                  aNames.forEach(function (nm) {
                    for (var oi = out.length - 1; oi >= 0; oi--) {
                      if (DATETIME_LINE.test(out[oi].trim())) break;
                      if (personNameOf(out[oi]) === nm) {
                        ownEntries.push({ idx: oi, line: out[oi], prev: true });
                        break;
                      }
                    }
                  });
                } else {
                  aFol.seg.forEach(function (l, li) {
                    if (personNameOf(l)) {
                      ownEntries.push({ idx: li, line: l, prev: false });
                    }
                  });
                }
                var ownQtys = [], ownUnit = null, allOwn = true;
                ownEntries.forEach(function (e) {
                  var l = e.line;
                  // 一对一/至尊是不同类别，不算正常补财库的各写一份
                  if (sp0.project === '补财库' && /(一对一|至尊)/.test(l)) {
                    allOwn = false; return;
                  }
                  var oq = l.match(new RegExp(sp0.project +
                    '\\s*(\\d+|[一二两三四五六七八九十]+)\\s*(桶金|桶|份|根|个|盏|组|张|套)')) ||
                    l.match(new RegExp('(\\d+|[一二两三四五六七八九十]+)\\s*(桶金|桶|份|根|个|盏|组|张|套)\\s*' +
                      sp0.project));
                  if (oq) {
                    ownQtys.push(cnNumber(oq[1]) || 0);
                    ownUnit = /桶/.test(oq[2]) ? '桶' : oq[2];
                  } else if (new RegExp(sp0.project + '(?![蜡法符桶卷])').test(l)) {
                    ownQtys.push(1); ownUnit = ownUnit || '份';
                  } else allOwn = false;
                });
                if (allOwn && ownEntries.length === aNames.length &&
                    ownQtys.length === aNames.length) {
                  var allEqual = ownQtys.every(function (q) {
                    return q === ownQtys[0];
                  });
                  if (!sp0.explicit && !allEqual) {
                    conflictQty = Math.min.apply(null, ownQtys);
                    conflictUnit = ownUnit;
                    pendingWarnings.push('核对提醒|' + sp0.project +
                      '共用数量冲突' + ownQtys.join('/') + conflictUnit +
                      '，先按较小数' + conflictQty + conflictUnit +
                      '算，请核对');
                  } else if (!sp0.explicit && allEqual) {
                    conflictQty = ownQtys[0]; conflictUnit = ownUnit;
                  } else if (sp0.explicit && allEqual &&
                      ownQtys[0] === sp0.qty && ownUnit === sp0.unit) {
                    conflictQty = sp0.qty; conflictUnit = sp0.unit;
                  }
                  if (conflictQty != null) {
                    ownEntries.forEach(function (e) {
                      var stripped = e.line
                        .replace(new RegExp('[+＋、，,]?\\s*' + sp0.project +
                          '\\s*(?:\\d+|[一二两三四五六七八九十]+)\\s*(?:桶金|桶|份|根|个|盏|组|张|套)'), '')
                        .replace(new RegExp('[+＋、，,]?\\s*(?:\\d+|[一二两三四五六七八九十]+)\\s*(?:桶金|桶|份|根|个|盏|组|张|套)\\s*' +
                          sp0.project), '')
                        .replace(new RegExp('[+＋、，,]?\\s*' + sp0.project +
                          '(?![蜡法符桶卷])'), '');
                      if (e.prev) out[e.idx] = stripped;
                      else aFol.seg[e.idx] = stripped;
                    });
                  }
                }
              }
              eachSegs.forEach(function (seg) { out.push(eachNormalize(seg)); });
              if (aPrev.length < 2) aFol.seg.forEach(function (l) { out.push(l); });
              sharedSegs.forEach(function (seg, sIdx) {
                var sp = sharedParse(seg);
                var mQty = sp.qty, mUnit = sp.unit;
                if (sIdx === 0 && conflictQty != null) {
                  mQty = conflictQty; mUnit = conflictUnit;
                } else if (sIdx === 0 && addExtra &&
                    (!addUnit || addUnit === sp.unit)) {
                  mQty = sp.qty + addExtra;
                }
                out.push('全家共用：' + sp.project + mQty + mUnit +
                  '|' + aNames.join('、'));
              });
              // 警告放最后：紧贴发送人头/共用标记会被当成客户名吞掉
              pendingWarnings.forEach(function (w) { out.push(w); });
              i = aPrev.length >= 2 ? i + 1 : aFol.next;
              continue;
            }
          }
        }
        // 无姓名祈福汇总段：纯项目清单+祈福汇总行，整段不计
        if (pureProjectCount(t) >= 2) {
          var nxI = nextNonEmpty(i);
          if (nxI >= 0 && /(祈福|祈愿).*(汇总|匯總)|汇总.*祈福/.test(keptLines[nxI])) {
            i = nxI + 1; continue;
          }
        }
        if (/(祈福|祈愿).*(汇总|匯總)/.test(t) && !personNameOf(line)) { i++; continue; }
        // 夫妻合单头+名单：只算一次，名单含标签块人不另补推测
        if (/^(?:全家)?夫妻/.test(t) && !/(每人|各人|每位)/.test(t) && scanProjects(t).length && !personNameOf(line)) {
          var cpFol = followingNames(i);
          var cpOwn = cpFol.seg.some(function (l) {
            return personNameOf(l) && scanProjects(l).length;
          });
          if (cpFol.names.length >= 2 && !cpOwn) {
            cpFol.seg.forEach(function (l) { out.push(l); });
            scanProjects(t).forEach(function (sp) {
              out.push('全家共用：' + sp.project + sp.qty + sp.unit + '|' + cpFol.names.join('、'));
            });
            i = cpFol.next; continue;
          }
        }
        // 项目头写了数量+名单：数量是总共只算一次（踩小人:7份名单=7），
        // 名单含标签块/括号性别等格式都认；各人自带项目的不走这里
        if (!/^🧧/.test(t) && !/(每人|各人|每位|各)/.test(t) && !personNameOf(line) &&
            !hasDate(t) && scanProjects(t).length &&
            /(\d|[一二两三四五六七八九十]+\s*(?:份|桶|根|个|盏|套|组|张|支|方)|双份|双倍)/.test(t) &&
            pureProjectCount(t.replace(/项目\s*[:：]/, '')) >= 0 &&
            !/^(?:姓名|性别|生肖|生日)/.test(t)) {
          var phFol = followingNames(i);
          var phOwn = phFol.seg.some(function (l) {
            return personNameOf(l) && scanProjects(l).length;
          });
          // 纯项目行判定：去掉项目/数量/分隔后没剩什么
          var phBlank = t.split('');
          scanProjects(t).forEach(function (sp) {
            for (var bi = sp.index; bi < sp.end && bi < phBlank.length; bi++) phBlank[bi] = ' ';
          });
          var phRest = phBlank.join('')
            .replace(/^(?:全家|一家|家庭)[，,、:：\s]*/, '')
            .replace(/项目\s*[:：]/g, '')
            .replace(/(?:接|贵人|貴人)/g, '')
            .replace(/(?:\d+|[一二两三四五六七八九十]+)\s*(?:份|桶金|桶|根|个|盏|套|组|张|支|瓶|方)?/g, '')
            .replace(/[\s，,、；;+＋➕:：=\-—/|｜·✖×*🏮]/g, '');
          if (phFol.names.length >= 2 && !phOwn && phRest === '') {
            var phScan = scanProjects(t);
            if (phScan.length === 1 && phScan[0].qty === phFol.names.length && !/(共|总共|合计)/.test(t)) {
              // 5份+5人：每人1份展开，不合并成共用一条
              phFol.seg.forEach(function (l) {
                out.push(personNameOf(l)
                  ? l + ' 项目：' + phScan[0].project + '1' + phScan[0].unit : l);
              });
              i = phFol.next; continue;
            }
            // 混合项目头：裸项目（开运门）每人一份，写了数量的（消灾桶三桶）
            // 是总共只算一次；双太岁/贵人/补财库/灯笼/蜡烛按共用口径
            var phBare = [], phShared = [];
            scanProjects(t).forEach(function (sp) {
              var span = t.slice(sp.index, sp.end);
              var explicit = /(?:双太岁|貴人|贵人|补财库|補財庫|挂灯笼|健康蜡烛|健康法蜡)/.test(span) ||
                /(?:\d|[一二两三四五六七八九十]+\s*(?:份|桶|根|个|盏|套|组|张|支|瓶|方)|双份|双倍|[×xX*✖]\s*(?:\d|[一二两三四五六七八九十])|[:：=\-]\s*\d)/.test(span.replace(/^88厘米/, ''));
              (explicit ? phShared : phBare).push(sp);
            });
            phFol.seg.forEach(function (l) {
              out.push(personNameOf(l) && phBare.length
                ? l + ' 项目：' + phBare.map(function (sp) {
                    return sp.project + sp.qty + sp.unit;
                  }).join('、')
                : l);
            });
            phShared.forEach(function (sp) {
              out.push('全家共用：' + sp.project + sp.qty + sp.unit + '|' + phFol.names.join('、'));
            });
            i = phFol.next; continue;
          }
        }
        // 每人N份+名单：展开到名单每个人（标签块人也算）
        if (!/^[🧧✅]/.test(t) && /(每人|各人|每位)/.test(t) && scanProjects(t).length &&
            !personNameOf(line)) {
          var eaFol = followingNames(i);
          if (eaFol.names.length >= 2) {
            var eaProj = eachNormalize(t);
            eaFol.seg.forEach(function (l) {
              out.push(personNameOf(l) ? l + ' 项目：' + eaProj : l);
            });
            i = eaFol.next; continue;
          }
        }
        // 每人N个/盏：数量归每人（挂灯笼每人2个=每人2份）
        if (/(每人|各人|每位)/.test(t) && new RegExp(PROJ).test(t) &&
            !personNameOf(line)) {
          out.push(eachNormalize(t)); i++; continue;
        }
        // 再加一个挂灯笼，张三，李四：一个灯笼全家共用，不是每人一个
        var addLantern = t.match(/^再加一个挂灯笼[，,、:：\s]*([\u4e00-\u9fa5]{2,4}(?:[，,、][\u4e00-\u9fa5]{2,4})+)/);
        if (addLantern) {
          var lanternNames = addLantern[1].split(/[，,、]/)
            .filter(function (n) { return !/(祈愿|全家|平安|健康|家人)/.test(n); });
          out.push('全家共用：挂灯笼1份|' + lanternNames.join('、'));
          i++; continue;
        }
        // 写了每人一个/每人一份：去掉全家，保留每人口径
        if (new RegExp('^' + FAM).test(t) && /(每人一个|每人一份|每人1份|每人1个|各一个|各一份)/.test(t)) {
          out.push(line.replace(new RegExp('^' + FAM + '[，,、:：\\s]*'), '')
            .replace(/每人一个|每人1个/g, '每人1份').replace(/各一个/g, '各1份'));
          i++; continue;
        }
        var fam = (!/^🧧/.test(t)) ? famParse(t) : null;
        if (!fam) { out.push(line); i++; continue; }
        // 后面连续的人行（可夹空行）
        var j = i + 1, names = [], segLines = [];
        while (j < keptLines.length) {
          if (!keptLines[j].trim()) { segLines.push(keptLines[j]); j++; continue; }
          if (names.length && /^(?:性别|生肖|属相|年龄|生日|出生|阳历|阴历|农历|阳生历)/.test(keptLines[j].trim())) {
            segLines.push(keptLines[j]); j++; continue;
          }
          var pn = personNameOf(keptLines[j]);
          if (!pn) break;
          if (names.indexOf(pn) < 0) names.push(pn);
          segLines.push(keptLines[j]); j++;
        }
        if (names.length >= 2) { // 家庭头 + 名单：名单后结算共用1份
          segLines.forEach(function (l) { out.push(l); });
          (fam.list || [fam]).forEach(function (fp) {
            out.push('全家共用：' + fp.project + fp.qty + fp.unit + '|' + names.join('、'));
          });
          i = j; continue;
        }
        if (names.length === 0) {
          // 家庭行在名单后面：前面本段已有2人以上才共用；只有1人是他自己的
          var prevNames = [];
          for (var k = out.length - 1; k >= 0; k--) {
            if (/^全家共用：/.test(out[k].trim()) || DATETIME_LINE.test(out[k].trim()) ||
                famParse(out[k].trim())) break; // 上一个家庭行是分段界
            var qn = personNameOf(out[k]);
            if (qn && prevNames.indexOf(qn) < 0) prevNames.unshift(qn);
          }
          if (prevNames.length >= 2) {
            (fam.list || [fam]).forEach(function (fp) {
              out.push('全家共用：' + fp.project + fp.qty + fp.unit + '|' + prevNames.join('、'));
            });
            i++; continue;
          }
        }
        out.push(line); i++;
      }
      keptLines = out;
    })();
    u = keptLines.join('\n');
    // 法会广告/价目表整行丢弃：成本价、【1】普通版、88cm：90元 这类不是订单
    u = u.split('\n').filter(function (line) {
      var t = line.trim();
      if (/成本价|大法会|大珐会|跨年夜/.test(t)) return false;
      if (/^【\d+】/.test(t) && /(版|法蜡|头香)/.test(t)) return false;
      if (/[:：]\s*(?:💰|¥|￥)?\s*\d+\s*元\s*$/.test(t) && !/\d{4}年/.test(t)) return false;
      if (/^(?:蓝色|粉色|红色|黑色|白色)\d+(?:蓝色|粉色|红色|黑色|白色)\d+$/.test(t)) return true;
      return true;
    }).join('\n');
    // 蓝色3粉色3（手绳颜色数量）展开成项目
    u = u.replace(/^蓝色(\d+)粉色(\d+)$/gm, '蓝色手绳$1份\n粉色手绳$2份');
    // 三个至尊符管：给前面最近三个人一人一个（前面是拼音补充名单时也认中文名）
    var lines2 = u.split('\n'), out2 = [];
    lines2.forEach(function (line) {
      // 再加1份/补一份/加2份 单独一行：给前面最近的人和项目追加
      var am = line.trim().match(/^(?:再加|补|加)\s*(\d+|[一二两三四五六七八九十]+)\s*份[。！!]?$/);
      if (am) {
        var projRe = new RegExp(PROJ), found = null;
        for (var j = out2.length - 1; j >= 0 && !found; j--) {
          var pm = out2[j].match(projRe);
          var nm2 = out2[j].match(/(?:姓名：)?([\u4e00-\u9fa5]{2,4})(?=[，,、\s])/);
          if (pm && nm2 && !/^(姓名|性别|生肖|属相|生日|项目|客户)$/.test(nm2[1])) {
            found = nm2[1] + ' ' + pm[0] + am[1] + '份';
          }
        }
        out2.push(found || line);
        return;
      }
      var mm = line.trim().match(/^([一二两三四五六七八九十]+|\d+)个(至尊符管|宝宝符管|符管)$/);
      if (!mm) { out2.push(line); return; }
      var need = cnNumber(mm[1]) || 1, names = [];
      for (var i = out2.length - 1; i >= 0 && names.length < need; i--) {
        if (DATETIME_LINE.test((out2[i + 1] || '').trim())) continue; // 发送人头不是订单人
        if (DATETIME_LINE.test(out2[i].trim())) continue;
        var cand = out2[i].match(/^([\u4e00-\u9fa5]{2,4})(?=[，,、\s（(]|$)/);
        if (cand && names.indexOf(cand[1]) < 0 &&
            !/^(姓名|性别|生肖|属相|生日|客户|项目|三个|两个)$/.test(cand[1])) names.unshift(cand[1]);
      }
      if (names.length === need) {
        names.forEach(function (nm) { out2.push(nm + ' ' + mm[2] + '1份'); });
      } else out2.push(line);
    });
    u = out2.join('\n');
    return u;
  }

  function stripEmoji(s) {
    // 客户昵称清理：emoji、群号（070群）/（群070）不进客户名（简印打单 GROUP）
    return s.replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\uFE0F]/gu, '')
      .replace(/[（(]\s*(?:\d+\s*群|群\s*\d+)\s*[）)]/g, '')
      .replace(/\s+/g, ' ').trim();
  }

  var DATETIME_LINE = /^(?:\d{4}\s*年\s*\d{1,2}\s*月\s*\d{1,2}\s*日|\d{4}\s*[-.]\s*\d{1,2}\s*[-.]\s*\d{1,2}|\d{1,2}\s*月\s*\d{1,2}\s*日|昨天|今天|前天|星期[一二三四五六日天])\s*(?:上午|下午|晚上|凌晨)?\s*\d{1,2}:\d{2}(?::\d{2})?$/;
  var DATE_RE_SRC = '(?:(?:农历|阴历|旧历|農曆|陰曆|舊曆)\\s*[:：]?\\s*\\d{4}年\\s*(?:闰|閏)?(?:正|冬|腊|臘|[一二三四五六七八九十]+)月\\s*(?:初(?:[一二三四五六七八九十]|\d{1,2})|廿[一二三四五六七八九]?|卅[一二三四五六七八九]?|[一二三四五六七八九十]+)[日号]?|\\d{4}年\\s*(?:正|冬|腊|臘)月\\s*(?:初(?:[一二三四五六七八九十]|\d{1,2})|廿[一二三四五六七八九]?|卅[一二三四五六七八九]?)[日号]?|\\d{4}\\s*年\\s*\\d\\s*\\d?\\s*月\\s*\\d\\s*\\d?\\s*[日号]?|\\d{2}年\\d{1,2}月\\d{1,2}[日号]|\\d{1,2}\\s*号\\s*\\d{1,2}\\s*月\\s*\\d{4}\\s*年|\\d{4}\\s*[-.]\\s*\\d{1,2}\\s*[-.]\\s*\\d{1,2}|\\d{4}\\s*\\/\\s*\\d{1,2}\\s*\\/\\s*\\d{1,2}|\\d{4}\\.\\d{4}|\\d{4}[-.]\\d{1,2}\\s+\\d{1,2}|\\d{4}\\s+\\d{1,2}\\s+\\d{1,2}|\\d{4}\\s+\\d{1,2}月\\d{1,2}[.日号]?|\\d{4}\\s*(?:阳历|阴历|农历|新历|旧历)?\\s*\\d{1,2}\\.\\d{1,2}(?![\\d.])|(?:阳历|阴历|农历|新历|旧历)\\s*\\d{1,2}\\.\\d{1,2}(?![\\d.])|(?:阳历|阴历|农历|新历|旧历)?\\s*[一二三四五六七八九十]+月\\d{1,2}[日号]|\\d{4}\\s*(?:年)?\\s*(?:阳历|阴历|农历|新历|旧历)\\s*\\d{1,2}月\\d{1,2}[日号]?|(?:阳历|阴历|农历|新历|旧历)\\s*\\d{1,2}月\\d{1,2}[日号])';
  function hasDate(s) { return new RegExp(DATE_RE_SRC).test(s); }

  // 项目词表：[写法, 归一名称, 默认单位]，长词在前避免被短词截断
  var LEXICON = [
    ['普通一对一补财库','普通一对一补财库','份'], ['普通一對一補財庫','普通一对一补财库','份'],
    ['一对一补财库','普通一对一补财库','份'], ['一對一補財庫','普通一对一补财库','份'],
    ['至尊补财库','至尊补财库','份'], ['至尊補財庫','至尊补财库','份'],
    ['清水寺健康符','健康符','份'], ['清水寺健康','健康符','份'],
    ['清水健康','健康符','份'], ['拜象神','拜象神','份'],
    ['清水寺大号法蜡','清水寺大号法蜡','根'], ['清水寺健康卷','健康卷','份'],
    ['至尊符管','至尊符管','份'], ['宝宝符管','宝宝符管','份'], ['至尊纯银','至尊纯银','份'],
    ['符管','符管','份'], ['华凶星','化凶星','份'],
    ['接健康','健康','份'], ['接学业','学业符','份'], ['求学业','学业符','份'],
    ['十愿手机贴','十愿手机贴','个'], ['吸财星','吸财星','个'], ['吸钱星','吸财星','个'],
    ['好运红绳','粉色手绳','条'], ['粉色好命红绳','粉色手绳','条'], ['粉色红绳','粉色手绳','条'],
    ['粉色手绳','粉色手绳','条'], ['蓝色手绳','蓝色手绳','条'], ['好命红绳','红绳','条'],
    ['红绳','红绳','条'], ['手绳','手绳','条'], ['蓝色别针','蓝色别针','个'], ['别针','别针','个'],
    ['清水寺捐香油','清水寺捐香油','瓶'], ['捐香油','捐香油','瓶'], ['香油','香油','瓶'],
    ['皇恩寺捐大米','捐大米','袋'], ['捐大米','捐大米','袋'],
    ['象神学业蜡烛','象神学业蜡烛','根'], ['象神学业法蜡','象神学业蜡烛','根'],
    ['羊紫法蜡','法蜡','根'], ['健康法蜡','健康蜡烛','根'], ['健康蜡烛','健康蜡烛','根'],
    ['消灾长寿符','消灾符','份'], ['长寿符','消灾符','份'],
    ['化煞消灾符','化煞消灾','份'], ['化煞消灾','化煞消灾','份'],
    ['消灾桶','消灾桶','桶'], ['消災桶','消灾桶','桶'],
    ['斩小人','踩小人','份'], ['斬小人','踩小人','份'],
    ['全家福挂灯笼','挂灯笼','份'], ['全家福掛燈籠','挂灯笼','份'],
    ['全家灯笼','挂灯笼','份'], ['全家燈籠','挂灯笼','份'],
    ['守财','守财','份'], ['爱情符','爱情符','份'], ['愛情符','爱情符','份'], ['爱情','爱情','份'], ['愛情','爱情','份'],
    ['象神','象神','份'],
    ['加强学业符','加强学业符','份'], ['加強學業符','加强学业符','份'],
    ['小孩学业符','小孩学业符','份'], ['小孩學業符','小孩学业符','份'],
    ['学业符加强版','加强学业符','份'], ['学业符加强','加强学业符','份'],
    ['學業符加強版','加强学业符','份'], ['學業符加強','加强学业符','份'],
    ['学业符','学业符','份'], ['學業符','学业符','份'],
    ['学业府','学业府','份'], ['學業府','学业府','份'], ['学业福','学业符','份'],
    ['健康桶','健康桶','桶'], ['健康卷','健康卷','份'], ['健康符','健康符','份'], ['健康福','健康符','份'],
    ['消灾府','消灾符','份'], ['消災府','消灾符','份'],
    ['消灾符','消灾符','份'], ['消災符','消灾符','份'], ['消灾福','消灾符','份'],
    ['事业符','事业符','份'], ['事業符','事业符','份'], ['事业福','事业符','份'],
    ['招财符','招财符','份'], ['招財符','招财符','份'],
    ['桃花符','桃花符','份'], ['文昌符','文昌符','份'],
    ['挂灯笼','挂灯笼','份'], ['掛燈籠','挂灯笼','份'],
    ['供灯','供灯','盏'], ['供燈','供灯','盏'],
    ['放生','放生','份'], ['超度','超度','份'],
    ['化双太岁','化太岁','份',2], ['化雙太歲','化太岁','份',2],
    ['双太岁符','化太岁','份',2], ['雙太歲符','化太岁','份',2],
    ['双太岁','化太岁','份',2], ['雙太歲','化太岁','份',2],
    ['化太岁符','化太岁','份'], ['化太歲符','化太岁','份'],
    ['化太岁','化太岁','份'], ['化太歲','化太岁','份'],
    ['太岁符','化太岁','份'], ['太歲符','化太岁','份'],
    ['犯太岁','化太岁','份'], ['犯太歲','化太岁','份'],
    ['拜太岁','化太岁','份'], ['拜太歲','化太岁','份'],
    ['太岁','化太岁','份'], ['太歲','化太岁','份'],
    ['补财库','正常补财库','份'], ['補財庫','正常补财库','份'],
    ['踩小人','踩小人','份'], ['化凶星','化凶星','份'], ['化煞','化煞','份'],
    ['开财门','开财门','份'], ['開財門','开财门','份'],
    ['神符','神符','份'], ['请健康','健康','份'], ['請健康','健康','份'],
    ['健康','健康','份'], ['消灾','消灾符','份'], ['消災','消灾符','份'],
    ['学业桶','学业桶','桶'], ['學業桶','学业桶','桶'],
    ['学业','学业符','份'], ['學業','学业符','份'],
    ['平安','平安','份'], ['财运','财运','份'], ['財運','财运','份'],
    ['事业','事业','份'], ['事業','事业','份'],
    ['姻缘','姻缘','份'], ['姻緣','姻缘','份'], ['求子','求子','份'],
    ['延寿','延寿','份'], ['延壽','延寿','份'],
    ['开运门','开运门','份'], ['開運門','开运门','份'],
    ['文财神头香','财神头香','份'], ['红财神头香','财神头香','份'], ['财神头香','财神头香','份'],
    ['河边文财神','文财神','份'], ['文财神香','文财神','份'], ['文财神','文财神','份'],
    ['初五迎财神','迎财神','份'], ['迎财神','迎财神','份'], ['接财神','接财神','份'],
    ['接财神法蜡','法蜡','份'], ['日日生金法蜡','法蜡','份'], ['生金法蜡','法蜡','份'],
    ['财神法蜡','法蜡','份'], ['财神蜡烛','蜡烛','份'], ['生金蜡烛','蜡烛','份'], ['蜡烛','蜡烛','份'],
    ['大号金身','大金身','份'], ['大金身','大金身','份'], ['金身','金身','份'],
    ['财神金纸','财神金纸','份'], ['普通金纸','普通金纸','份'], ['小财神','小财神','份'],
    ['金纸','金纸','份'], ['元宝','元宝','份'], ['灯笼','挂灯笼','份'], ['燈籠','挂灯笼','份'],
    ['88厘米头香','88厘米头香','个'], ['至尊大头香','头香','份'], ['至尊版头香','头香','份'], ['头香','头香','份'], ['頭香','头香','份'],
    ['财神香','财神香','份'], ['財神香','财神香','份'],
    ['铺财路','铺财路','份'], ['鋪財路','铺财路','份'],
    ['法蜡','法蜡','份'], ['法蠟','法蜡','份'],
    ['金砖','金砖','份'], ['金磚','金砖','份'], ['现场单','现场单','单']
  ];
  var LEX_ALT = LEXICON.map(function (x) { return x[0]; }).join('|');
  function lexInfo(word) {
    for (var i = 0; i < LEXICON.length; i++) if (LEXICON[i][0] === word) return LEXICON[i];
    return [word, word, '份'];
  }

  function baseQty(info){ return (info && info[3]) || 1; } // 化双太岁/双太岁本身=2份
  // 数量是套数，再乘本身份数（同四方贵人2份=8）：化双太岁×2/双份/2份=4，
  // 化双太岁1份/×1=2；裸双太岁（不带化）也是2，不能只算1
  function explicitQty(info, n){ var b=baseQty(info); return n==null ? b : n*b; }
  function setsQty(info, n){ var b=baseQty(info); return n==null ? b : n*b; }

  // 遮掉不算项目的文字（等长替换，位置不变）：金额、祝愿话、媒体行
  function maskNonOrder(s) {
    function blank(m) { return m.replace(/[^\n]/g, ' '); }
    return String(s || '')
      // 媒体行：整行是图片/语音/视频等占位或说明
      .replace(/^[^\n]*\[(?:图片|圖片|语音|語音|视频|視頻|文件|位置|表情|链接|連結|名片|小程序)\][^\n]*$/gm, blank)
      .replace(/^[^\n]*(?:拍了拍|撤回了一条消息|撤回了一條消息)[^\n]*$/gm, blank)
      // 金额：599元、¥599、转账599、红包200 等，数字不算数量
      .replace(/(?:转账|轉賬|红包|紅包|付款|收款|金额|金額|价格|價格|费用|費用|已付|实付|實付|定金|尾款)\s*[:：]?\s*(?:¥|￥)?\s*\d+(?:\.\d+)?/g, blank)
      .replace(/(?:¥|￥|\$|฿)\s*\d+(?:\.\d+)?/g, blank)
      .replace(/\d+(?:\.\d+)?\s*(?:元|块钱|塊錢|人民币|人民幣|港币|港幣|泰铢|泰銖|铢|銖|美元|美金)/g, blank)
      // 尺寸不是数量：88cm/1.88米/148x210mm
      .replace(/\d+(?:\.\d+)?\s*(?:cm|厘米|mm|毫米|米)(?![\u4e00-\u9fa5])/gi, blank)
      .replace(/\d{2,}\s*(?:块|塊)(?![\u4e00-\u9fa5])/g, blank)
      // 单价写法：599/份、599一份、599每份，599是钱不是份数
      .replace(/\d+(?:\.\d+)?\s*(?:\/|每|一)\s*(?:份|个|個|桶|张|張|根|套|盏|盞|瓶)/g, blank)
      .replace(/[零〇一二两兩三四五六七八九壹贰貳叁參肆伍陆陸柒捌玖十拾百佰千仟万萬]+\s*(?:元|块钱|塊錢|块|塊)/g, blank)
      // 手机号、小数金额、负数不算数量（生日点号日期在原文里识别，不受遮罩影响）
      .replace(/1[3-9]\d{9}/g, blank)
      .replace(/\d+\.\d+/g, blank)
      .replace(/(^|[\d\s])-\d+/g, function (m) { return blank(m); })
      // 局部否定：不要踩小人/不用消灾/取消化太岁3份，X不算；不要了/不要再加不匹配
      .replace(new RegExp('[，,、；;+＋➕][ \\t]*(?:不要|不用|别要|不加)[ \\t]*(?:' + LEX_ALT + '|贵人|貴人)(?:[ \\t]*(?:\\d+|[一二两三四五六七八九十]+)[ \\t]*(?:份|桶|根|个|盏|套|组|张|支|瓶))?', 'g'), blank)
      // 祝愿话里的健康/平安/事业/财运不算项目
      .replace(/祝[^\s，。；;\n]{0,12}?(?:健康|平安|顺利|順利|顺遂|如意|发财|發財|吉祥|幸福|快乐|快樂)/g, blank)
      .replace(/愿[^，,。；;\n]{0,20}?(?:遇贵人|遇貴人|财运好|財運好|财运滚滚|財源滾滾)[^，,。；;\n]*/g, blank)
      // 比例写法 N对M（九对一/二对一）不算数量；一对一是补财库类别，保留
      .replace(/(?:[0-9]+|[一二两三四五六七八九十]+)[ \t]*对[ \t]*(?:[0-9]+|[一二两三四五六七八九十]+)/g,
        function (m) { return /^一[ \t]*对[ \t]*一$/.test(m) ? m : blank(m); })
      // 愿望正文弱单位陷阱（简印打单同款）：一份工作/一套房/三羊开泰/一根筋/
      // 张照片/接单/一家人平安/愿一个贵人，都不是项目数量
      .replace(/(?:一|两|三|几)[ \t]*份[ \t]*(?:工作|事业|收入|好运|礼物|感情|爱)/g, blank)
      .replace(/(?:一|两|三|几)[ \t]*(?:套|组)[ \t]*(?:房|衣服|数据|方案|系统|家具|化妆|首饰|餐具|工具|课程|房子|设备|软件|题|动作|练习)/g, blank)
      .replace(/三羊开泰|三陽開泰|一根筋|一根头发|一根草/g, blank)
      // 太岁保佑/太岁星君是愿望话不是项目；单独「太岁」才是化太岁简称
      .replace(/太岁(?:保佑|星君|爷|公)|太歲(?:保佑|星君|爺|公)/g, blank)
      // 拜象神的贡品（香/蜡烛/花环/小老鼠/饮料/说悄悄话）不是单独项目，整项只算拜象神；
      // 同行 + 后面的真项目保留（拜象神+化太岁）
      .replace(/拜象神[^\n+＋➕]*/g, function (m) { return '拜象神' + blank(m.slice(3)); })
      .replace(/象神在上|向象神祈愿|向象神许愿/g, blank)
      .replace(/(?:接|成交|签|开出|下|成)[ \t]*单/g, blank)
      .replace(/张[ \t]*(?:照片|银行卡|证件|身份证)/g, blank)
      // 愿望里的健康/平安不计：全家平安健康、家人健康平安、健康快乐、
      // 身体健康、祝全家健康。复合项目（健康蜡烛/法蜡/符/桶/卷）保留不遮。
      .replace(/(?:一家人|全家|家人|大家)[ \t]*(?:平安|健康|幸福|快乐|顺遂|顺利|安康)+(?!蜡烛|法蜡|符|桶|卷|灯笼)/g, blank)
      .replace(/(?:祈愿|祈願|愿望|願望|祈求|希望|祝愿|祝福)[ \t]*(?:身体|身體|家人|全家|大家|平安|健康|幸福|快乐|快樂|顺利|順利|安康|长寿|長壽)+/g, blank)
      .replace(/(?:身体|平安|家人|全家|大家|祝愿|祝福|祈愿|愿望|希望|诚心)[^\n，。；;+＋]{0,4}?健康(?![蜡法符桶卷])/g, blank)
      .replace(/健康(?:快乐|幸福|平安|长寿|安康|顺利|顺遂|如意|美满)/g, blank)
      .replace(/平安(?:健康|快乐|顺遂|顺利|喜乐|幸福)/g, blank)
      .replace(/学业(?:进步|顺利|有成|成功|提升)|學業(?:進步|順利|有成|成功|提升)/g, blank)
      .replace(/贵人(?:相助|相帮|扶持)/g, blank)
      .replace(/(?:愿|遇|有|来)[ \t]*(?:一|两|几)[ \t]*(?:个|位)[ \t]*(?:贵人|貴人)/g, blank)
      // 标签愿望行整行不是项目：祈愿事业顺遂、贵人相助、平安健康（愿望多行同理）
      // 行里带强项目名+数量的除外（祈愿化太岁3份仍是订单）
      // 皇恩寺是地点前缀不是项目名：皇恩寺消灾符/皇恩寺四方贵人/皇恩寺捐大米
      .replace(/皇恩寺(?=消灾|化太岁|化双太岁|四方|八方|接贵人|贵人|捐|健康|学业|踩小人|补财库|化凶星)/g, blank)
      .replace(/^[^\n]*(?:祈愿|祈願|愿望|願望|心愿|心願|许愿|許願|祈求)\s*[:：]?[^\n]*$/gm,
        function (m) {
          if (/(化太岁|消灾符|补财库|化凶星|健康符|健康卷|学业符|事业符|爱情符|开运门|踩小人|接贵人|至尊|一对一)/.test(m) &&
            /(?:\d+|[一二两三四五六七八九十]+)\s*(?:份|桶|张|套|根)/.test(m)) return m;
          // 全家挂灯笼，祈愿家人健康：祈愿前面的项目保留，只遮祈愿后半句
          var wi = m.search(/(?:祈愿|祈願|愿望|願望|心愿|心願|许愿|許願|祈求)/);
          if (wi > 0 && /(挂灯笼|灯笼|化太岁|消灾|补财库|健康|学业|踩小人|贵人|蜡烛|法蜡|头香)/.test(m.slice(0, wi))) {
            return m.slice(0, wi) + blank(m.slice(wi));
          }
          return blank(m);
        })
      .replace(/事事顺利|事事順利|诸事顺遂|諸事順遂|贵人相助|貴人相助|贵人相帮|财路畅通|財路暢通|事业顺遂|事業順遂|事业顺顺利利|平安健康|健康平安/g, blank)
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
      // 简印打单单位分级移植：有实物含义的单位保留原样汇总（根/套/组/盆/包/
      // 锭/炷/支/对/双/副…），纯计数弱单位归一成份，不混算也不丢
      var keep = { '盞':'盏','場':'场','條':'条','組':'组','爐':'炉','錠':'锭','疊':'叠',
        '對':'对','雙':'双','個':'份','隻':'份','塊':'份','冊':'份','壇':'份','戶':'份',
        '兩':'份','單':'份','張':'份' };
      if (keep[u]) return keep[u];
      if ('瓶盏场条根套组盆包锭炷支对双副柱炉沓叠捆扎盒袋卷筒串碗盘碟杯箱篮筐罐壶挂道枚片束把封页轴牌幅粒颗'.indexOf(u) >= 0) return u;
      return '份';
    }
    // 强单位紧贴项目直接认；弱单位紧贴项目且后面是分隔/结尾才认
    // （化太岁三天内 的“天”后面是愿望正文，不认，防误判，同简印打单弱单位规则）
    var STRONG_U = '份张單单套组組盆金盆炷柱炉爐锭錠沓叠疊捆扎根支盏盞瓶场場条條桶';
    var WEAK_U = '件个個只隻块塊包盒袋打本册冊卷筒坛壇座尊对對双雙副串碗盘盤碟杯门門道位名户戶家人次遍回天日两兩斤箱篮籃筐罐壶壺挂掛枚片束把排封页頁轴軸匹丈尺升斗担擔鼎龛牌幅粒颗顆滴丝絲缕縷股顶頂扇面鼠牛虎兔龙龍蛇马馬羊猴鸡雞狗猪豬';
    function weakUnitOk(unit, after) {
      if (STRONG_U.indexOf(unit) >= 0) return true;
      if (WEAK_U.indexOf(unit) < 0) return false;
      if (!after) return true;
      return /^[\s，,、；;。．.+＋/／|｜:：）)】\]✖×*]/.test(after) ||
        new RegExp('^(' + LEX_ALT + '|贵人|貴人)').test(after);
    }
    // 数量紧贴上一个项目词时属于上一个项目，不能抢给下一个：
    // 四方贵人2份 消灾 / 化煞消灾一份 象神学业蜡烛*6 / 至尊补财库6桶 补财库108桶
    function qtyPrev(index, allowMod) {
      var before = text.slice(Math.max(0, index - 12), index).replace(/[ \t]+$/, '');
      if (allowMod && /(?:夫妻|至尊|一对一|一對一)$/.test(before) &&
          !/(?:补财库|補財庫)$/.test(before)) return false;
      return new RegExp('(' + LEX_ALT + '|贵人|貴人|至尊|夫妻|一对一|一對一|接贵|方)$').test(before);
    }
    // 数量单位与下一项目专属单位一致、与前一项目不一致时归下一项目
    // （化双太岁 6个88厘米头香：6个归头香）
    function qtyBelongsNext(index, unit, targetWord) {
      var tInfo = lexInfo(targetWord);
      if (!tInfo || unit !== tInfo[2]) return false;
      var before = text.slice(Math.max(0, index - 12), index).replace(/[ \t]+$/, '');
      var pm = before.match(new RegExp('(' + LEX_ALT + '|贵人|貴人)$'));
      if (!pm) return false;
      var pInfo = lexInfo(pm[1]);
      return !pInfo || pInfo[2] !== unit;
    }
    function afterQtyIsNextProj(after, unit, curWord) {
      var nm = after.replace(/^[ \t]+/, '').match(new RegExp('^(' + LEX_ALT + '|贵人|貴人)'));
      if (!nm) return false;
      var nInfo = lexInfo(nm[1]), cInfo = lexInfo(curWord);
      return nInfo && unit === nInfo[2] && (!cInfo || cInfo[2] !== unit);
    }
    var re, m;
    var UNIT = '(份|桶金|桶|瓶|盏|盞|场|場|条|條|根|组|支|套|张)';
    var TOTAL_W = '(?:一共|共计|共計|总计|總計|共|总共|總共|合计|合計)';
    var EACH_W = '(?:每人各|各人|各|每人|每位)';
    // 共N份/各N份必须先于裸项目认领，否则“至尊补财库共18桶”会被裸至尊先抢成1份再多出18桶。
    // N神符共/各M份：18神符共3份=18神符总共3份
    re = new RegExp('(' + NUM + ')[ \t]*神符[ \t]*[，,、]?[ \t]*(' + TOTAL_W + '|' + EACH_W + ')[ \t]*(' + NUM + ')[ \t]*份', 'g');
    while ((m = re.exec(text))) {
      var pnT = cnNumber(m[1]);
      add((pnT != null ? pnT : m[1]) + '神符', cnNumber(m[3]), '份', m.index, m[0].length,
        TOTAL_W.indexOf(m[2]) >= 0 || /共|合计|合計/.test(m[2]) ? { total: true } : null);
    }
    // 贵人共/各：贵人共8份=总共8份只算一次；四方贵人共2份=2份四方贵人共8份；
    // 四方贵人各2份=每人2份四方贵人=每人8份（与四方贵人2份=8同一规则）
    re = new RegExp('接?[ \t]*(?:(' + NUM + ')[ \t]*方[ \t]*)?(?:贵人|貴人)[ \t]*[，,、]?[ \t]*(' + TOTAL_W + '|' + EACH_W + ')[ \t]*(' + NUM + ')[ \t]*(份|方)', 'g');
    while ((m = re.exec(text))) {
      var gBase = m[1] ? cnNumber(m[1]) : 1, gN = cnNumber(m[3]);
      if (gBase != null && gN != null) {
        add('贵人', m[4] === '方' ? gN : gBase * gN, '份', m.index, m[0].length,
          /共|合计|合計/.test(m[2]) ? { total: true } : null);
      }
    }
    re = new RegExp(TOTAL_W + '[ \t]*(' + NUM + ')[ \t]*份[ \t]*接?[ \t]*(?:(' + NUM + ')[ \t]*方[ \t]*)?(?:贵人|貴人)', 'g');
    while ((m = re.exec(text))) {
      var gB2 = m[2] ? cnNumber(m[2]) : 1, gN2 = cnNumber(m[1]);
      if (gB2 != null && gN2 != null) add('贵人', gB2 * gN2, '份', m.index, m[0].length, { total: true });
    }
    // 项目共N份（总共只算一次）/ 项目各N份·每人N份（每人这个数量）
    re = new RegExp('(' + LEX_ALT + ')[ \t]*[，,、]?[ \t]*' + TOTAL_W + '[ \t]*(' + NUM + ')[ \t]*' + UNIT, 'g');
    while ((m = re.exec(text))) {
      var infoT0 = lexInfo(m[1]);
      add(infoT0[1], cnNumber(m[2]), unitOf(m[3], infoT0[2]), m.index, m[0].length, { total: true });
    }
    re = new RegExp(TOTAL_W + '[ \t]*(' + NUM + ')[ \t]*' + UNIT + '[ \t]*(' + LEX_ALT + ')', 'g');
    while ((m = re.exec(text))) {
      if (qtyPrev(m.index)) continue;
      var infoT3 = lexInfo(m[3]);
      add(infoT3[1], cnNumber(m[1]), unitOf(m[2], infoT3[2]), m.index, m[0].length, { total: true });
    }
    re = new RegExp(TOTAL_W + '[ \t]*(' + LEX_ALT + ')[ \t]*(' + NUM + ')[ \t]*' + UNIT, 'g');
    while ((m = re.exec(text))) {
      var infoT4 = lexInfo(m[1]);
      add(infoT4[1], cnNumber(m[2]), unitOf(m[3], infoT4[2]), m.index, m[0].length, { total: true });
    }
    re = new RegExp('(' + LEX_ALT + ')[ \t]*[，,、]?[ \t]*' + EACH_W + '[ \t]*(' + NUM + ')[ \t]*' + UNIT, 'g');
    while ((m = re.exec(text))) {
      var infoE0 = lexInfo(m[1]);
      add(infoE0[1], cnNumber(m[2]), unitOf(m[3], infoE0[2]), m.index, m[0].length);
    }
    re = new RegExp(EACH_W + '[ \t]*(' + LEX_ALT + ')[ \t]*(' + NUM + ')[ \t]*' + UNIT, 'g');
    while ((m = re.exec(text))) {
      if (qtyPrev(m.index, true)) continue;
      var infoE1 = lexInfo(m[1]);
      add(infoE1[1], cnNumber(m[2]), unitOf(m[3], infoE1[2]), m.index, m[0].length);
    }
    // 夫妻+至尊/一对一+补财库 词序不定：至尊夫妻补财库18桶、夫妻至尊补财库18桶、
    // 至尊补财库夫妻18桶、补财库一对一夫妻18桶等，都是两人合单只算一次，类别按至尊>一对一>正常
    var BCK = '(?:补财库|補財庫)', YDY = '(?:一对一|一對一)';
    re = new RegExp('(?:至尊[ \t]*夫妻[ \t]*' + BCK + '|夫妻[ \t]*至尊[ \t]*' + BCK + '|至尊[ \t]*' + BCK + '[ \t]*夫妻|' +
      BCK + '[ \t]*夫妻[ \t]*至尊|' + BCK + '[ \t]*至尊[ \t]*夫妻|夫妻[ \t]*' + BCK + '[ \t]*至尊)[ \t]*(' + NUM + ')[ \t]*桶金?', 'g');
    while ((m = re.exec(text))) add('至尊补财库', cnNumber(m[1]), '桶', m.index, m[0].length, { couple: true, summary: true });
    re = new RegExp('(?:' + YDY + '[ \t]*夫妻[ \t]*' + BCK + '|' + BCK + '[ \t]*' + YDY + '[ \t]*夫妻|' + YDY + '[ \t]*' + BCK + '[ \t]*夫妻|' +
      '夫妻[ \t]*' + YDY + '[ \t]*' + BCK + '|' + BCK + '[ \t]*夫妻[ \t]*' + YDY + '|夫妻[ \t]*' + BCK + '[ \t]*' + YDY + ')[ \t]*(' + NUM + ')[ \t]*桶金?', 'g');
    while ((m = re.exec(text))) add('普通一对一补财库', cnNumber(m[1]), '桶', m.index, m[0].length, { couple: true, summary: true });
    // 夫妻至尊18桶一对一补财库：至尊合单只算一次，不再拆出普通一对一1份
    re = new RegExp('夫妻[ \t]*同?[ \t]*至尊[ \t]*(' + NUM + ')[ \t]*桶金?[ \t]*(?:一对一|一對一)[ \t]*(?:补财库|補財庫)', 'g');
    while ((m = re.exec(text))) add('至尊补财库', cnNumber(m[1]), '桶', m.index, m[0].length, { couple: true, summary: true });
    re = new RegExp('至尊[ \t]*(' + NUM + ')[ \t]*桶金?[ \t]*(?:一对一|一對一)[ \t]*(?:补财库|補財庫)', 'g');
    while ((m = re.exec(text))) add('至尊补财库', cnNumber(m[1]), '桶', m.index, m[0].length, { couple: true, summary: true });
    // 补财库至尊（至尊写在后面）：补财库至尊18桶/补财库至尊
    re = new RegExp(BCK + '[ \t]*至尊[ \t]*(?:[×xX*✖][ \t]*)?(?:(' + NUM + ')[ \t]*(桶金|桶|份))?', 'g');
    while ((m = re.exec(text))) add('至尊补财库', m[1] ? cnNumber(m[1]) : 1,
      m[2] && m[2].indexOf('桶') === 0 ? '桶' : '份', m.index, m[0].length);
    // 至尊N桶金（没写补财库，桶金即补财库）：至尊18桶金=至尊补财库18桶
    re = new RegExp('至尊[ \t]*(' + NUM + ')[ \t]*桶金?', 'g');
    while ((m = re.exec(text))) add('至尊补财库', cnNumber(m[1]), '桶', m.index, m[0].length);
    // N桶健康桶：十八桶健康桶=健康桶18桶，不再多算18单桶
    re = new RegExp('(' + NUM + ')[ \t]*桶[ \t]*健康桶', 'g');
    while ((m = re.exec(text))) { if (!qtyPrev(m.index)) add('健康桶', cnNumber(m[1]), '桶', m.index, m[0].length); }
    // N神符（没写份数）：18神符=18神符1份，品名里的数字不丢
    re = new RegExp('(' + NUM + ')[ \t]*神符(?![ \t]*(?:' + NUM + ')[ \t]*份)', 'g');
    while ((m = re.exec(text))) {
      var pnB = cnNumber(m[1]);
      add((pnB != null ? pnB : m[1]) + '神符', 1, '份', m.index, m[0].length);
    }
    // 补财库分三类（价格不同）：明确写“一对一”=普通一对一补财库，
    // 明确写“至尊”=至尊补财库，其余=正常补财库，汇总分开不混。
    // N份至尊/一对一补财库：份数在前
    re = new RegExp('(' + NUM + ')[ \t]*份[ \t]*至尊[ \t]*(?:(?:一对一|一對一)[ \t]*)?(?:补财库|補財庫)', 'g');
    while ((m = re.exec(text))) { if (!qtyPrev(m.index, true)) add('至尊补财库', cnNumber(m[1]), '份', m.index, m[0].length); }
    re = new RegExp('(' + NUM + ')[ \t]*份[ \t]*(?:普通[ \t]*)?(?:一对一|一對一)[ \t]*(?:补财库|補財庫)', 'g');
    while ((m = re.exec(text))) { if (!qtyPrev(m.index, true)) add('普通一对一补财库', cnNumber(m[1]), '份', m.index, m[0].length, { couple: true }); }
    // 至尊补财库（可带桶数，含 N桶至尊补财库、至尊一对一补财库，至尊优先）
    re = new RegExp('(' + NUM + ')[ \t]*桶金?[ \t]*至尊[ \t]*(?:(?:一对一|一對一)[ \t]*)?(?:补财库|補財庫)', 'g');
    while ((m = re.exec(text))) { if (!qtyPrev(m.index, true) || /(?:\d+|[一二两三四五六七八九十]+)[ \t]*桶金?[ \t]*(?:补财库|補財庫)[ \t]*$/.test(text.slice(0,m.index))) add('至尊补财库', cnNumber(m[1]), '桶', m.index, m[0].length); }
    re = new RegExp('至尊[ \t]*(?:(?:一对一|一對一)[ \t]*)?(?:补财库|補財庫)[ \t]*(?:[×xX*✖][ \t]*)?(?:(' + NUM + ')[ \t]*(桶金|桶|份))?', 'g');
    while ((m = re.exec(text))) add('至尊补财库', m[1] ? cnNumber(m[1]) : 1,
      m[2] && m[2].indexOf('桶') === 0 ? '桶' : '份', m.index, m[0].length);
    // 一对一夫妻补财库N桶金：普通一对一，两人合单
    re = new RegExp('(?:一对一|一對一)[ \t]*夫妻[ \t]*(?:补财库|補財庫)[ \t]*(' + NUM + ')[ \t]*桶金?', 'g');
    while ((m = re.exec(text))) add('普通一对一补财库', cnNumber(m[1]), '桶', m.index, m[0].length, { couple: true, summary: true });
    // 夫妻补财库N桶金 / 补财库夫妻N桶金（没写一对一）：正常补财库，两人合单
    re = new RegExp('夫妻[ \t]*同?[ \t]*(?:补财库|補財庫)[ \t]*(' + NUM + ')[ \t]*桶金?|(?:补财库|補財庫)[ \t]*夫妻[ \t]*同?[ \t]*(' + NUM + ')[ \t]*桶金?', 'g');
    while ((m = re.exec(text))) add('正常补财库', cnNumber(m[1] || m[2]), '桶', m.index, m[0].length, { couple: true, summary: true });
    // N桶一对一补财库：108桶一对一补财库=普通一对一108桶，每条单独算
    re = new RegExp('(' + NUM + ')[ \t]*桶金?[ \t]*(?:普通[ \t]*)?(?:一对一|一對一)[ \t]*(?:补财库|補財庫)', 'g');
    while ((m = re.exec(text))) { if (!qtyPrev(m.index, true) || /(?:\d+|[一二两三四五六七八九十]+)[ \t]*桶金?[ \t]*(?:补财库|補財庫)[ \t]*$/.test(text.slice(0,m.index))) add('普通一对一补财库', cnNumber(m[1]), '桶', m.index, m[0].length, { couple: true }); }
    // 一对一补财库N桶/份、补财库一对一N桶/份、普通一对一补财库
    re = new RegExp('(?:普通[ \t]*)?(?:一对一|一對一)[ \t]*(?:补财库|補財庫)[ \t]*(?:[×xX*✖][ \t]*)?(?:(' + NUM + ')[ \t]*(桶金|桶|份))?|(?:补财库|補財庫)[ \t]*(?:一对一|一對一)[ \t]*(?:[×xX*✖][ \t]*)?(?:(' + NUM + ')[ \t]*(桶金|桶|份))?', 'g');
    while ((m = re.exec(text))) {
      var oq = m[1] || m[3], ou = m[2] || m[4];
      add('普通一对一补财库', oq ? cnNumber(oq) : 1,
        ou && ou.indexOf('桶') === 0 ? '桶' : '份', m.index, m[0].length, { couple: true });
    }
    // N桶一对一（没写补财库）：十八桶=18单
    re = new RegExp('(' + NUM + ')[ \t]*桶金?[ \t]*(?:普通[ \t]*)?(?:一对一|一對一)', 'g');
    while ((m = re.exec(text))) { if (!qtyPrev(m.index, true) || /(?:\d+|[一二两三四五六七八九十]+)[ \t]*桶金?[ \t]*(?:补财库|補財庫)[ \t]*$/.test(text.slice(0,m.index))) add('普通一对一补财库', cnNumber(m[1]), '桶', m.index, m[0].length, { couple: true, bareBucket: true }); }
    // 补财库N桶金/N桶、N桶补财库（没写一对一/至尊）：正常补财库
    re = new RegExp('(?:补财库|補財庫)金?[ \t]*(?:[×xX*✖][ \t]*)?(' + NUM + ')[ \t]*桶金?', 'g');
    while ((m = re.exec(text))) add('正常补财库', cnNumber(m[1]), '桶', m.index, m[0].length);
    re = new RegExp('(' + NUM + ')[ \t]*桶金?[ \t]*(?:补财库|補財庫)', 'g');
    while ((m = re.exec(text))) { if (!qtyPrev(m.index, true)) add('正常补财库', cnNumber(m[1]), '桶', m.index, m[0].length); }
    // 一对一N桶（没写补财库）：与十八桶一对一一致，算一对一N单，两人合单
    re = new RegExp('(?:普通[ \t]*)?' + YDY + '[ \t]*(?:夫妻[ \t]*)?[，,]?[ \t]*(' + NUM + ')[ \t]*桶金?', 'g');
    while ((m = re.exec(text))) add('普通一对一补财库', cnNumber(m[1]), '桶', m.index, m[0].length, { couple: true, bareBucket: true });
    re = new RegExp('夫妻[ \t]*' + YDY + '[ \t]*(' + NUM + ')[ \t]*桶金?', 'g');
    while ((m = re.exec(text))) add('普通一对一补财库', cnNumber(m[1]), '桶', m.index, m[0].length, { couple: true, bareBucket: true });
    // 夫妻N桶（没写项目）：两人合单只算一次，不按人数翻倍
    re = new RegExp('夫妻[ \t]*[，,]?[ \t]*(' + NUM + ')[ \t]*桶金?', 'g');
    while ((m = re.exec(text))) add('正常补财库', cnNumber(m[1]), '桶', m.index, m[0].length, { couple: true, summary: true, bareBucket: true });
    // 18神符3份：18 是品名一部分，3份是数量（先认，避免被通用项目数量抢走）
    re = new RegExp('(' + NUM + ')[ \t]*神符[ \t]*(' + NUM + ')[ \t]*份', 'g');
    while ((m = re.exec(text))) {
      var pn = cnNumber(m[1]);
      add((pn != null ? pn : m[1]) + '神符', cnNumber(m[2]), '份', m.index, m[0].length);
    }
    // N根复合蜡烛：6根健康法蜡/5根象神学业蜡烛，数量在前
    re = new RegExp('(' + NUM + ')[ \t]*(根|份)[ \t]*(健康蜡烛|象神学业蜡烛|象神学业法蜡|健康法蜡)', 'g');
    while ((m = re.exec(text))) { if (qtyPrev(m.index)) continue; add(m[3] === '象神学业法蜡' ? '象神学业蜡烛' : m[3],
      cnNumber(m[1]), '根', m.index, m[0].length); }
    // 复合蜡烛不拆碎：清水寺健康7天7夜大蜡烛/健康大蜡烛/象神学业小号蜡烛
    // 都是一个项目，不拆成健康+蜡烛、学业+蜡烛
    re = new RegExp('(?:清水寺|皇恩寺)?[ \\t]*健康[ \\t]*(?:\\d+[ \\t]*天[ \\t]*\\d*[ \\t]*夜?)?[ \\t]*(?:大号|中号|小号|大|中|小)?[ \\t]*蜡烛(?:[ \\t]*[（(][ \\t]*(' + NUM + ')[ \\t]*(?:根|份)[ \\t]*[）)]|[ \\t]*(?:双份|双倍)|[ \\t]*(?:[×xX*✖️✖]|[：:=\\-])?[ \\t]*(' + NUM + ')[ \\t]*(?:根|份)?)?', 'g');
    while ((m = re.exec(text))) add('健康蜡烛', /双份|双倍/.test(m[0]) ? 2 : ((m[1] || m[2]) ? cnNumber(m[1] || m[2]) : 1), '根', m.index, m[0].length);
    re = new RegExp('象神[ \\t]*学业[ \\t]*(?:大号|中号|小号|大|中|小)?[ \\t]*(?:蜡烛|法蜡)(?:[ \\t]*[（(][ \\t]*(' + NUM + ')[ \\t]*(?:根|份)[ \\t]*[）)]|[ \\t]*(?:双份|双倍)|[ \\t]*(?:[×xX*✖️✖]|[：:=\\-])?[ \\t]*(' + NUM + ')[ \\t]*(?:根|份)?)?', 'g');
    while ((m = re.exec(text))) add('象神学业蜡烛', /双份|双倍/.test(m[0]) ? 2 : ((m[1] || m[2]) ? cnNumber(m[1] || m[2]) : 1), '根', m.index, m[0].length);
    re = new RegExp('(?:清水寺|皇恩寺)?[ \\t]*健康[ \\t]*(?:大号|中号|小号|大|中|小)?[ \\t]*法蜡(?:[ \\t]*[（(][ \\t]*(' + NUM + ')[ \\t]*(?:根|份)[ \\t]*[）)]|[ \\t]*(?:双份|双倍)|[ \\t]*(?:[×xX*✖️✖]|[：:=\\-])?[ \\t]*(' + NUM + ')[ \\t]*(?:根|份)?)?', 'g');
    while ((m = re.exec(text))) add('健康蜡烛', /双份|双倍/.test(m[0]) ? 2 : ((m[1] || m[2]) ? cnNumber(m[1] || m[2]) : 1), '根', m.index, m[0].length);
    // 项目（N桶金/份）：补财库（1桶金）只算1桶，不再裸项目1份+1桶双算
    re = new RegExp('(' + LEX_ALT + ')[ \t]*[（(][ \t]*(' + NUM + ')[ \t]*(桶金|桶|份|根|组|支|瓶|个|個|盏|盞|套|张|单|袋|盒|包)?[ \t]*[）)]', 'g');
    while ((m = re.exec(text))) {
      var infoParen = lexInfo(m[1]);
      add(infoParen[1], explicitQty(infoParen, cnNumber(m[2])),
        (m[3] && m[3].indexOf('桶') === 0) ? '桶' : (m[3] || infoParen[2]), m.index, m[0].length);
    }
    // 双份/双倍=2份（简印打单 product_qty_text）：化太岁双份、双份消灾符
    re = new RegExp('(' + LEX_ALT + ')[ \t]*[，,、\\-\\/·]?[ \t]*[（(【\\[]?[ \t]*(?:双份|双倍|雙份|雙倍)[ \t]*[）)】\\]]?', 'g');
    while ((m = re.exec(text))) {
      var infoD = lexInfo(m[1]);
      add(infoD[1], setsQty(infoD, 2), infoD[2], m.index, m[0].length);
    }
    re = new RegExp('(?:双份|双倍|雙份|雙倍)[ \t]*(' + LEX_ALT + ')', 'g');
    while ((m = re.exec(text))) {
      if (qtyPrev(m.index)) continue;
      var infoD2 = lexInfo(m[1]);
      add(infoD2[1], setsQty(infoD2, 2), infoD2[2], m.index, m[0].length);
    }
    // 数量标签裸数字（简印打单）：化太岁 数量：3 / 份数：6 消灾符
    re = new RegExp('(' + LEX_ALT + ')[ \t]*[，,、]?[ \t]*(?:打印份数|打印数量|数量|份数)[ \t]*[:：]?[ \t]*(' + NUM + ')(?![0-9年月日])', 'g');
    while ((m = re.exec(text))) {
      var infoQ = lexInfo(m[1]);
      add(infoQ[1], explicitQty(infoQ, cnNumber(m[2])), infoQ[2], m.index, m[0].length);
    }
    re = new RegExp('(?:打印份数|打印数量|数量|份数)[ \t]*[:：][ \t]*(' + NUM + ')[ \t]*(?:份)?[ \t]*(' + LEX_ALT + ')', 'g');
    while ((m = re.exec(text))) {
      if (qtyPrev(m.index)) continue;
      var infoQ2 = lexInfo(m[2]);
      add(infoQ2[1], explicitQty(infoQ2, cnNumber(m[1])), infoQ2[2], m.index, m[0].length);
    }
    // 共N份：几个人合起来总共N份，只算一次（total 标记，分配时不按人数翻倍）
    re = new RegExp('(' + LEX_ALT + ')[ \t]*[，,、]?[ \t]*(?:一共|共|总共|總共|合计|合計)[ \t]*(' + NUM + ')[ \t]*(份|桶金|桶|瓶|盏|盞|场|場|条|條|根|组|支|套|张)', 'g');
    while ((m = re.exec(text))) {
      var infoT = lexInfo(m[1]);
      add(infoT[1], explicitQty(infoT, cnNumber(m[2])), unitOf(m[3], infoT[2]), m.index, m[0].length, { total: true });
    }
    re = new RegExp('(?:一共|共|总共|總共|合计|合計)[ \t]*(' + NUM + ')[ \t]*(份|桶金|桶|瓶|盏|盞|场|場|条|條|根|组|支|套|张)[ \t]*(' + LEX_ALT + ')', 'g');
    while ((m = re.exec(text))) {
      if (qtyPrev(m.index)) continue;
      var infoT2 = lexInfo(m[3]);
      add(infoT2[1], explicitQty(infoT2, cnNumber(m[1])), unitOf(m[2], infoT2[2]), m.index, m[0].length, { total: true });
    }
    // 项目各N份/每人N份：一组项目下面多个人时每人这个数量
    re = new RegExp('(' + LEX_ALT + ')[ \t]*[，,、]?[ \t]*(?:各|每人|每位)[ \t]*(' + NUM + ')[ \t]*(份|桶金|桶|瓶|盏|盞|场|場|条|條|根|组|支|套|张)', 'g');
    while ((m = re.exec(text))) {
      var info0 = lexInfo(m[1]);
      add(info0[1], explicitQty(info0, cnNumber(m[2])), unitOf(m[3], info0[2]), m.index, m[0].length);
    }
    // N份+项目：5份加强学业符、18份开财门、3盏供灯（要在通用 N桶 之前认，
    // 否则“健康桶2桶”的2桶会被通用规则先抢走）
    re = new RegExp('(' + NUM + ')[ \t]*([' + STRONG_U + WEAK_U + '])[ \t]*(' + LEX_ALT + ')', 'g');
    while ((m = re.exec(text))) {
      // 防串行抢数量：供灯3盏 铺财路 的 3盏 是供灯的，数字紧贴上一个项目词时
      // 不当下一个项目的数量（简印打单数量同行紧贴规则）
      var beforeTxt = text.slice(Math.max(0, m.index - 8), m.index);
      if (qtyPrev(m.index, /补财库|補財庫/.test(m[3])) && !qtyBelongsNext(m.index, m[2], m[3])) continue;
      // 日期陷阱：7月19日健康符 的 19日 是生日不是19份（简印打单勿误判生日）
      if ((m[2] === '日' || m[2] === '天') && /月[ \t]*$/.test(beforeTxt)) continue;
      // 生日陷阱：1990.1.2 马 化太岁 的 2马 是生日+属相，不是2份
      if (/^\d+$/.test(m[1]) && /[鼠牛虎兔龙龍蛇马馬羊猴鸡雞狗猪豬]/.test(m[2]) &&
          /[\d.年月日号岁][ \t]*$/.test(text.slice(Math.max(0, m.index - 14), m.index))) continue;
      if (!weakUnitOk(m[2], m[3])) continue;
      var info1 = lexInfo(m[3]);
      add(info1[1], explicitQty(info1, cnNumber(m[1])), unitOf(m[2], info1[2]), m.index, m[0].length);
    }
    // 项目+N份/桶：加强学业符5份、健康桶2桶、小孩学业符*2份、供灯3盏、超度2场
    re = new RegExp('(' + LEX_ALT + ')[ \t]*[*x×✖]?[ \t]*(' + NUM + ')[ \t]*(桶金|[' + STRONG_U + WEAK_U + '])', 'g');
    while ((m = re.exec(text))) {
      var afterU = text.slice(m.index + m[0].length, m.index + m[0].length + 8);
      if (m[3] !== '桶金' && !weakUnitOk(m[3], afterU)) continue;
      if (afterQtyIsNextProj(afterU, m[3], m[1])) continue;
      if (/^(?:贵人|貴人)$/.test(m[1]) && /(?:\d+|[一二两三四五六七八九十]+)[ \t]*方[ \t]*$/.test(text.slice(0, m.index))) continue;
      var info2 = lexInfo(m[1]);
      add(info2[1], explicitQty(info2, cnNumber(m[2])), unitOf(m[3], info2[2]), m.index, m[0].length);
    }
    // 项目与数量之间的分隔符都认：化太岁·3份/化太岁：3份/【化太岁】3份
    re = new RegExp('(' + LEX_ALT + ')[ \t]*[】》」』）)]?[ \t]*[·•:：\\-—/|｜]?[ \t]*(' + NUM + ')[ \t]*(桶金|[' + STRONG_U + WEAK_U + '])', 'g');
    while ((m = re.exec(text))) {
      var afterS = text.slice(m.index + m[0].length, m.index + m[0].length + 8);
      if (m[3] !== '桶金' && !weakUnitOk(m[3], afterS)) continue;
      if (afterQtyIsNextProj(afterS, m[3], m[1])) continue;
      if (/^(?:贵人|貴人)$/.test(m[1]) && /(?:\d+|[一二两三四五六七八九十]+)[ \t]*方[ \t]*$/.test(text.slice(0, m.index))) continue;
      var infoS = lexInfo(m[1]);
      add(infoS[1], explicitQty(infoS, cnNumber(m[2])), unitOf(m[3], infoS[2]), m.index, m[0].length);
    }
    // 前置乘号：3×化太岁 / ×3化太岁；N+生肖+项目：三羊化太岁（简印打单生肖单位）
    re = new RegExp('(?:(' + NUM + ')[ \t]*[✖×✕*xX][ \t]*|[✖×✕*xX][ \t]*(' + NUM + ')[ \t]*)(' + LEX_ALT + ')', 'g');
    while ((m = re.exec(text))) {
      // 开运门×5 消灾符：×5是开运门的数量，不是5份消灾符
      if (new RegExp('(' + LEX_ALT + ')$').test(text.slice(Math.max(0, m.index - 8), m.index))) continue;
      var infoP = lexInfo(m[3]);
      add(infoP[1], setsQty(infoP, cnNumber(m[1] || m[2])), infoP[2], m.index, m[0].length);
    }
    re = new RegExp('(' + NUM + ')[ \t]*[鼠牛虎兔龙龍蛇马馬羊猴鸡雞狗猪豬][ \t]*(' + LEX_ALT + ')', 'g');
    while ((m = re.exec(text))) {
      var beforeZ = text.slice(Math.max(0, m.index - 2), m.index);
      if (/[属屬]$/.test(beforeZ)) continue;
      // 生日陷阱：1990.1.2 马 化太岁 的 2 是生日日子，不是2份
      var beforeDateZ = text.slice(Math.max(0, m.index - 14), m.index);
      if (/^\d+$/.test(m[1]) && /[\d.年月日号岁][ \t]*$/.test(beforeDateZ)) continue;
      var infoZ = lexInfo(m[2]);
      add(infoZ[1], explicitQty(infoZ, cnNumber(m[1])), infoZ[2], m.index, m[0].length);
    }
    // 项目N×M：化太岁3×2=6份
    re = new RegExp('(' + LEX_ALT + ')[ \t]*(' + NUM + ')[ \t]*[✖×✕*xX][ \t]*(' + NUM + ')[ \t]*(份)?', 'g');
    while ((m = re.exec(text))) {
      var infoM = lexInfo(m[1]);
      var q1 = cnNumber(m[2]), q2 = cnNumber(m[3]);
      if (q1 != null && q2 != null) add(infoM[1], explicitQty(infoM, q1 * q2), infoM[2], m.index, m[0].length);
    }
    // 项目×N（没写单位）：化太岁×2
    re = new RegExp('(' + LEX_ALT + ')[ \t]*[】》」』）)]?[ \t]*(?:✖️|✖|×|✕|\\*|x|X)[ \t]*(' + NUM + ')(?![\\d年月日号岁])', 'g');
    while ((m = re.exec(text))) {
      var info3 = lexInfo(m[1]);
      add(info3[1], setsQty(info3, cnNumber(m[2])), info3[2], m.index, m[0].length);
    }
    // 项目:3/项目=3/项目-3：分隔符后裸数字也是数量（项目-项目无数字不误伤）
    re = new RegExp('(' + LEX_ALT + ')[ \\t]*[:：=\\-][ \\t]*(\\d{1,2})(?![\\d年月日号岁:：元块.])', 'g');
    while ((m = re.exec(text))) {
      var infoSep = lexInfo(m[1]);
      add(infoSep[1], explicitQty(infoSep, parseInt(m[2], 10)), infoSep[2], m.index, m[0].length);
    }
    // 项目后裸数字：化太岁3（不跟年月日，避免误认生日；三位数多半是价格599，只算1份）
    re = new RegExp('(' + LEX_ALT + ')[ \t]*(\\d{1,3})(?![\\d年月日号岁:：元块.])', 'g');
    while ((m = re.exec(text))) {
      var info4 = lexInfo(m[1]);
      var bareN = parseInt(m[2], 10);
      if (bareN > 99) add(info4[1], baseQty(info4), info4[2], m.index, m[1].length);
      else add(info4[1], explicitQty(info4, bareN), info4[2], m.index, m[0].length);
    }
    // N桶金（分项写法，项目名可能继承汇总行，见 parseEntry）
    re = new RegExp('(' + NUM + ')[ \t]*桶金', 'g');
    while ((m = re.exec(text))) add('正常补财库', cnNumber(m[1]), '桶', m.index, m[0].length, { subitem: true, bareBucket: true });
    // N桶：十八桶=18单
    re = new RegExp('(' + NUM + ')[ \t]*桶', 'g');
    while ((m = re.exec(text))) add('正常补财库', cnNumber(m[1]), '桶', m.index, m[0].length, { bareBucket: true });
    // N方接贵人：8方接贵人=贵人8份
    re = new RegExp('(' + NUM + ')[ \t]*方[ \t]*接(?:贵人|貴人)(?:[ \t]*(' + NUM + ')[ \t]*份)?', 'g');
    while ((m = re.exec(text))) {
      var bb = cnNumber(m[1]), mmul = m[2] ? cnNumber(m[2]) : 1;
      if (bb != null && mmul != null) add('贵人', bb * mmul, '份', m.index, m[0].length);
    }
    // 接N方贵人 / N方贵人（可带倍数份）：接一方=1、接4方=4、接8方=8、四方贵人=4
    re = new RegExp('(?:接[ \t]*)?(' + NUM + ')[ \t]*方[ \t]*(?:贵人|貴人)(?:[ \t]*(' + NUM + ')[ \t]*份)?', 'g');
    while ((m = re.exec(text))) {
      var base = cnNumber(m[1]), mul = m[2] ? cnNumber(m[2]) : 1;
      if (base != null && mul != null) add('贵人', base * mul, '份', m.index, m[0].length);
    }
    // 贵人N方：贵人八方=8
    re = new RegExp('(?:贵人|貴人)[ \t]*(' + NUM + ')[ \t]*方(?:[ \t]*(' + NUM + ')[ \t]*份)?', 'g');
    while ((m = re.exec(text))) {
      var b2 = cnNumber(m[1]), mu2 = m[2] ? cnNumber(m[2]) : 1;
      if (b2 != null && mu2 != null) add('贵人', b2 * mu2, '份', m.index, m[0].length);
    }
    // 接贵人×4方 / 接贵人四方 / 贵人×八方：方数就是份数
    re = new RegExp('接?[ \t]*(?:贵人|貴人)[ \t]*(?:[×xX*✖][ \t]*)?(' + NUM + ')[ \t]*方', 'g');
    while ((m = re.exec(text))) add('贵人', cnNumber(m[1]), '份', m.index, m[0].length);
    // 接贵人 / 贵人N份 / 裸贵人
    re = new RegExp('接(?:贵人|貴人)(?:[ \t]*(' + NUM + ')[ \t]*份)?', 'g');
    while ((m = re.exec(text))) add('贵人', m[1] ? cnNumber(m[1]) : 1, '份', m.index, m[0].length);
    re = new RegExp('(?:贵人|貴人)[ \t]*(' + NUM + ')[ \t]*(?:份)?', 'g');
    while ((m = re.exec(text))) add('贵人', cnNumber(m[1]), '份', m.index, m[0].length);
    re = /(?:贵人|貴人)/g;
    while ((m = re.exec(text))) {
      // 张贵人 1990…：贵人是姓名的一部分（行首/姓名标签后紧贴姓氏），不是项目
      if (/(^|\n|姓名：|名字：)[\u4e00-\u9fa5]$/.test(text.slice(0, m.index))) continue;
      add('贵人', 1, '份', m.index, m[0].length);
    }
    // 裸项目词
    LEXICON.forEach(function (item) {
      var r = new RegExp(item[0], 'g'), mm;
      while ((mm = r.exec(text))) {
        // 姓名含项目字（王健康，男/属马，1990年…）：裸词紧贴姓氏且后跟性别/生肖，不是项目
        if (/^(健康|平安|财运|事业|学业|消灾|爱情|姻缘)$/.test(item[0]) &&
            /[\u4e00-\u9fa5]/.test(text[mm.index - 1] || '') &&
            (/^[，,、\s（(]*(?:[男女]|[属屬][鼠牛虎兔龙龍蛇马馬羊猴鸡雞狗猪豬]|属相|屬相)/
              .test(text.slice(mm.index + mm[0].length, mm.index + mm[0].length + 6)) ||
             // 王健康 1990.6.21：行首/姓名标签后紧贴姓氏，项目字在姓名里
             /(^|\n|姓名：|名字：)[\u4e00-\u9fa5]$/.test(text.slice(0, mm.index)))) continue;
        add(item[1], baseQty(item), item[2], mm.index, mm[0].length);
      }
    });
    out.sort(function (a, b) { return a.index - b.index; });
    // 同行再加N份：太岁符1份，再加1份=2份（再加+项目名已另行认领，不走这里）
    var addM2 = text.match(new RegExp('(?:再加|追加|又加)[ \\t]*(' + NUM + ')[ \\t]*(份|根|个|盏|套|组|张|桶)(?![ \\t]*(?:' + LEX_ALT + '))'));
    if (addM2 && out.length) {
      var addN = cnNumber(addM2[1]);
      if (addN) out[out.length - 1].qty += addN;
    }
    // 数量单独一行 + 全文只有一个裸项目：数量归这个项目（3根\n法蜡=法蜡3根）
    var ql = text.match(new RegExp('(?:^|\\n)[ \\t]*(' + NUM + ')[ \\t]*(根|份|张|套|组|单|盆|桶)[ \\t]*(?:\\n|$)'));
    if (ql && out.length === 1 && out[0].qty === 1) {
      var qn = cnNumber(ql[1]);
      if (qn != null && qn > 0) { out[0].qty = qn; out[0].unit = unitOf(ql[2], out[0].unit); }
    }
    return out;
  }

  // 闲聊/备注行：返图、转单、清水备注、语音图片占位、@人、安排等，
  // 不是订单也不当发送人昵称（“都是化太岁”这类统一项目行除外）
  var CHAT_RE = /(限时优惠|优惠活动|学校|公司|漏返图|已返图|未返图|返图|修改信息|改信息|补打|重打|补发|退款|加急|催单|漏单|错单|售后|原图|长视频|短视频|拍视频|拍照片|行呢|丢错了|我确认一下|确认一下|在吗|哈哈|等一下|稍等|马上给|拿乱|没问题|可以的|辛苦了|返圖|转单|轉單|已转|清水(?!健康|寺健康)|没有生日|沒有生日|写地址|寫地址|anpai|安排|麻烦|麻煩|谢谢|謝謝|好嘞|好的|收到|转了|轉了|写好了|寫好了|来不及|來不及|你们返|你們返|现在返|下午.*拿|去拿|已转单|转单了|问问她|問問她|其他的你|这个不是|這個不是|不是清水|健康是|龙莲|龍蓮|光恩寺|皇恩寺|寺庙拍照|寺廟拍照|补一下|補一下|没找到|沒找到|让叔叔|讓叔叔|让阿姨|讓阿姨|叔叔写|叔叔寫|黄进转|黃進轉|前面.*转单|这里开始|這裡開始|做那里的|做那裡的|亲\s|親\s|其他.*等.*转单|昨天群里|群里下单|群裡下单|姐，|给我安排|給我安排|两点钟|兩點鐘|我自己去|正常算钱|正常算錢|自己返|我返图|去的路上|在阿姨这里|在阿姨這裡|晚点来拿|晚點來拿|晚点去拿|晚點去拿)/;
  function isChatLine(t) {
    t = (t || '').trim();
    if (!t) return true;
    if (/^\[(图片|圖片|语音|語音|视频|視頻|动画表情|動畫表情|表情|文件|位置|链接|連結)/.test(t)) return true;
    if (/^@/.test(t)) return true;
    if (/^(都是|全部都是|每人都是|个个都是)\s*(?!清水)/.test(t) && scanProjects(t).length) return false;
    if (hasDate(t)) return false; // 带生日的行是订单，不当闲聊
    // 防误杀（简印打单 _has_order_signal）：带项目+明确数量的行不当闲聊，
    // 取消/改单行不当闲聊（要绑上一单判断）
    if (/(取消|暂缓|先别|退单|改单|改成|换成)/.test(t)) return false;
    // 清水寺/皇恩寺是项目地点前缀，带真项目的行不是闲聊备注
    // （化太岁+健康法蜡清水寺小号/皇恩寺消灾符/清水寺捐香油）
    // 清水健康/清水寺健康是项目（健康符），含它的项目行整行不能当闲聊丢掉，
    // 否则同行消灾/接四方贵人/补财库/化太岁全丢、数量差很多
    if (/(清水健康|清水寺健康)/.test(t) && scanProjects(t).length &&
        !/(已转单|不是清水|健康是清水|全部清水|转单|返图)/.test(t)) return false;
    // + 连接的多项目行是订单（消灾+清水健康+接四方贵人+补财库），不当闲聊
    if (/[+＋➕]/.test(t) && scanProjects(t).length >= 2 &&
        !/(返图|转单|不是清水|健康是清水)/.test(t)) return false;
    if (/(清水寺|皇恩寺)/.test(t) && scanProjects(t).length &&
        !/(已转单|不是清水|全部清水|健康是清水|转单|返图)/.test(t)) return false;
    if (scanProjects(t).length &&
        new RegExp('(?:\\d+|[一二两三四五六七八九十]+)[ \\t]*(?:份|张|单|套|组|根|盆|桶)').test(t) &&
        !/(返图|转单|清水)/.test(t)) return false;
    return CHAT_RE.test(t);
  }
  // 汇总行：整行只有“项目简称+数字”多项（贵人8，消灾3，太岁2，爱情1），
  // 是前面订单的汇总，不要重复计
  function isSummaryLine(t) {
    t = (t || '').trim().replace(/^[，,、\s]+|[，,、\s]+$/g, '');
    if (!t || hasDate(t)) return false;
    if (/^(合计|合計|总计|總計|汇总|匯總|一共|总共|總共|共计|共計)\s*[:：]/.test(t)) return true;
    // 合计化太岁5份 / 化太岁合计5份 / 家庭3套：整行汇总，不重复计
    // （简印打单 _drop_family_summary：汇总与分项相等删汇总行）
    var sumRe = new RegExp('^(?:合计|合計|总计|總計|汇总|匯總|一共|总共|總共|共计|共計|家庭)[ \\t]*[:：]?[ \\t]*(?:' +
      LEX_ALT + '|贵人|貴人)?[ \\t]*(?:\\d+|[一二两三四五六七八九十百]+)[ \\t]*(?:份|张|单|套|组|根|盆|桶金|桶|瓶|盏)?[。．.]?$');
    if (sumRe.test(t)) return true;
    var sumRe2 = new RegExp('^(?:' + LEX_ALT + '|贵人|貴人)[ \\t]*(?:合计|合計|总计|總計|共计|共計)[ \\t]*(?:\\d+|[一二两三四五六七八九十百]+)[ \\t]*(?:份|张|单|套|组|根|盆|桶金|桶|瓶|盏)?[。．.]?$');
    if (sumRe2.test(t)) return true;
    var parts = t.split(/[，,、；;]+/).filter(Boolean);
    if (parts.length < 3) return false;
    return parts.every(function (p) {
      return /^(接?贵人|貴人|消灾符?|消災符?|化?太岁|太歲|爱情符?|愛情符?|健康符?|开运门|開運門|踩小人|补财库|補財庫|事业符?|事業符?|学业符?|學業符?|平安|财运|財運|象神|全家灯笼|全家燈籠)\s*\d+$/.test(p.trim());
    });
  }

  // 姓名单独一行（可带性别/生肖，顺序不限）：张小明 男 属马 / 张小明（男）属马 /
  // 张小明 属马 男 / 张小明 男 属相：马。下一行生日/项目归这一人，不能当昵称丢掉
  var ZODIAC_CHARS = '鼠牛虎兔龙龍蛇马馬羊猴鸡雞狗猪豬';
  function stripAttrWords(s) {
    return s.replace(/(?:性别|性別|生肖|属相|屬相|年龄|年齡)\s*[:：=]?/g, '')
      .replace(/\d+\s*岁/g, '').replace(/[属屬]/g, '')
      .replace(/男孩|女孩|[男女]/g, '')
      .replace(new RegExp('[' + ZODIAC_CHARS + ']', 'g'), '')
      .replace(/(?:✖️|✖|×|✕|\*|x|X)\s*(?:\d+|[一二两三四五六七八九十百]+)\s*(?:份|瓶|桶金|桶|方|个|单|张)?/g, '')
      .replace(/[，,、\s（）()：:。·\-]/g, '');
  }
  function isPersonOnlyLine(t) {
    t = (t || '').trim();
    if (!t || hasDate(t)) return false;
    var m = t.match(/^(?:姓名\s*[:：]?\s*)?([\u4e00-\u9fa5]{2,4})(.*)$/);
    if (m) {
      var rest = m[2].trim();
      if (rest && (/[男女]/.test(rest) ||
          new RegExp('[' + ZODIAC_CHARS + ']').test(rest)) &&
          stripAttrWords(rest) === '') return true;
    }
    // 拼音/英文/长名/带称呼/标签姓名 + 性别/生肖（任意分隔符）
    if (typeof explicitNames === 'function') {
      var names = explicitNames(t);
      if (names.length) {
        var tail = t.slice(names[0].end);
        if (/[男女]/.test(tail) || new RegExp('[' + ZODIAC_CHARS + ']').test(tail)) {
          return stripAttrWords(tail.replace(/先生|女士|老板|老师|师傅|姐姐|哥哥|弟弟|妹妹|阿姨|叔叔/g, '')) === '';
        }
      }
    }
    return false;
  }
  // 性别/生肖/出生时间单独一行：男 属马 / 女，羊 / 时间：00:30，归上一人
  function isAttrOnlyLine(t) {
    t = (t || '').trim();
    // 星期四单独一行是生日属性，归上一人，不是姓名/新单
    if (/^(?:星期|周)[一二三四五六日天](?:出生)?$/.test(t)) return true;
    if (!t || hasDate(t) || scanProjects(t).length) return false;
    if (/^(?:出生)?时间\s*[:：]?\s*\d{1,2}[:：]\d{2}/.test(t)) return true;
    if (/^\d{1,2}[:：]\d{2}(?:出生)?$/.test(t)) return true;
    // 早上7点 属蛇 37岁：出生时间+属相+年龄，归上一人
    if (/^(?:早上|上午|下午|晚上|凌晨)?\s*\d{1,2}\s*(?:点|點)/.test(t) &&
        (/[属屬][鼠牛虎兔龙龍蛇马馬羊猴鸡雞狗猪豬]/.test(t) || /\d+\s*岁/.test(t)) &&
        stripAttrWords(t.replace(/^(?:早上|上午|下午|晚上|凌晨)?\s*\d{1,2}\s*(?:点|點)\s*\d{0,2}\s*(?:分)?/, '')) === '') return true;
    if (!/[男女]/.test(t) &&
        !new RegExp('[' + ZODIAC_CHARS + ']').test(t)) return false;
    return stripAttrWords(t) === '';
  }
  // 显式姓名：标签（姓名：/名字/客户姓名=）、愿望里夹姓名、带称呼、
  // 拼音/英文名、少数民族长名（带·或5字以上整词）。任何位置、任意分隔符都认。
  var NAME_STOP_RE = /(项目|客户|姓名|名字|性别|生肖|属相|年龄|生日|出生|阳历|阴历|农历|阳生历|祈福|祈愿|愿望|身体|平安顺利|财运亨通|地址|电话|订单|统计|汇总|合计|其他|合单|全家|灯笼|挂灯|谢谢|麻烦|请问|多少钱)/;
  // 置信检查：姓名疑似项目词/愿望词时不硬认（认错比没认更伤），
  // 宁可没认出并提示核对。王健康这类姓名含项目字但整名不是项目词的照常认。
  var SUSPICIOUS_NAME_RE = /^(健康|平安|财运|事业|学业|消灾|爱情|姻缘|贵人|化太岁|太岁|太岁保佑|太岁星君|健康符|消灾符|学业符|事业符|爱情符|补财库|财库|金财库|桶金|普通一对一|一对一|普通|至尊|开运门|踩小人|化凶星|象神|灯笼|全家|家人|孩子|老人|合单|其他|汇总|合计|总计|订单|客户|项目|愿望|祈福|祈愿|身体|顺利|亨通|谢谢|麻烦|好的|收到|请问|多少钱|统计|数量|地址|电话|清水|返图|转单|不要|不用|取消|再加|改成)$/;
  function isSuspiciousName(name) {
    if (!name) return true;
    if (SUSPICIOUS_NAME_RE.test(name)) return true;
    if (/(身体健康|平安顺利|财运亨通|事事顺利|心想事成|万事如意|吉祥如意|平安健康|健康平安|事业顺利|一切顺利|诸事顺利|项目|客户姓名|订单|谢谢|麻烦|请问|多少钱|全家福|合单|汇总|合计|愿望|性别|生肖|属相|年龄|生日|出生|阳历|阴历|农历|祈愿)/.test(name)) return true;
    // 农历日期残字（年腊月初/冬月二十）不是姓名
    if (/(腊月|臘月|冬月|正月|初(?:[一二三四五六七八九十]|\d{1,2})|廿[一二三四五六七八九]?$|年[正冬腊臘一二三四五六七八九十]+月)/.test(name)) return true;
    if (/^[愿祝给帮为替]/.test(name)) return true;
    if (/^(?:星期|周)[一二三四五六日天]$/.test(name)) return true;
    if (/^(高考|考试|学业|事业|工作|生意|大学)$/.test(name)) return true;
    return false;
  }
  function cleanExplicitName(raw) {
    var s = String(raw || '').trim()
      .replace(/^[\s:：=【\[(（<《"“']+/, '').replace(/[\s】\])）>》"”']+$/, '');
    if (!s) return '';
    var m;
    if (/^[A-Za-z]/.test(s)) {
      m = s.match(/^[A-Za-z][A-Za-z'’.-]*(?:\s+[A-Za-z][A-Za-z'’.-]*){0,3}/);
      if (!m) return '';
      s = m[0].replace(/\s+(?:Mr|Mrs|Ms|Miss|Dr)\.?$/i, '').trim();
      if (/^(OK|VIP|APP|ID|PDF|AM|PM|anpai)$/i.test(s)) return '';
      return s;
    }
    m = s.match(/^[\u4e00-\u9fa5·]{2,20}/);
    if (!m) return '';
    s = m[0];
    // 值后面粘着的字段/项目/愿望词截掉（姓名含健康等项目字本身保留）
    s = s.split(/(?:性别|生日|出生|属相|屬相|项目|愿望|地址|电话|化太岁|消灾符|健康符|补财库|踩小人|开运门|学业符|事业符|爱情符|化凶星)/)[0];
    s = s.replace(/[属屬][鼠牛虎兔龙龍蛇马馬羊猴鸡雞狗猪豬].*$/, '');
    var title = s.match(/^(.{2,}?)(先生|女士|老板|老师|师傅|姐姐|哥哥|弟弟|妹妹|阿姨|叔叔)$/);
    if (title && title[1].length >= 2) s = title[1];
    if (s.length > 2 && /[男女]$/.test(s)) s = s.slice(0, -1);
    s = s.replace(/·+$/, '').replace(/^·+/, '');
    // 大宝/小宝是称呼前缀不是姓名的一部分：大宝李小红=李小红
    if (/^(大宝|小宝)/.test(s) && s.length >= 4) s = s.slice(2);
    // 弟子/信女/善信是自称前缀不是姓名：弟子张小明=张小明
    if (/^(弟子|信女|善信|信士)/.test(s) && s.length >= 4) s = s.slice(2);
    if (s.length < 2 || s.length > 20 || NAME_STOP_RE.test(s)) return '';
    if (isSuspiciousName(s)) return '';
    if (/^(都是|全部|每人|个个|愿|祝|给|帮|为|替)/.test(s)) return '';
    return s;
  }
  function explicitNames(text) {
    var t = String(text || ''), out = [], m;
    function add(raw, index) {
      var name = cleanExplicitName(raw);
      if (!name) return;
      var at = t.indexOf(name, Math.max(0, index - 2));
      if (at < 0) at = index;
      out.push({ name: name, index: at, end: at + name.length, explicit: true });
    }
    // 标签：姓名：X / 名字 X / 客户姓名=X / 报单人：X
    var labelRe = /(?:客户姓名|报单姓名|下单姓名|姓名|名字|人名|报单人|下单人|主人|本人)\s*[:：=]?\s*([^\n，,；;。|/\\]+)/g;
    while ((m = labelRe.exec(t))) {
      var val = m[1].split(/\s+(?:性别|生日|出生|属相|屬相|项目|愿望|地址|电话)\s*[:：=]/)[0];
      // 挂灯笼多人姓名一行：姓名：李小红  张小明  王小芳  赵小强，每人一个
      var tokens = val.trim().split(/[\s、]+/).filter(Boolean);
      if (tokens.length >= 2 && tokens.every(function (x) {
        return /^[\u4e00-\u9fa5]{2,4}$/.test(x) && !isSuspiciousName(x) &&
          !/(性别|生日|出生|属相|生肖|年龄|愿望|项目|地址|电话|男|女)/.test(x);
      })) {
        tokens.forEach(function (x) { add(x, m.index + m[0].indexOf(x)); });
      } else {
        add(val, m.index + m[0].indexOf(m[1]));
      }
    }
    // 再加一个挂灯笼，张小明，李小红，王小芳：项目后逗号名单每人一个
    var lanternRe = /(?:再加一个|再加|加一个|加)?\s*(?:挂灯笼|掛燈籠|全家灯笼|灯笼|燈籠)\s*[:：，,、]?\s*([\u4e00-\u9fa5]{2,4}(?:\s*[，,、]\s*[\u4e00-\u9fa5]{2,4})+)/g;
    while ((m = lanternRe.exec(t))) {
      m[1].split(/[，,、]/).map(function (x) { return x.trim(); })
        .filter(function (x) {
          return /^[\u4e00-\u9fa5]{2,4}$/.test(x) && !isSuspiciousName(x) &&
            !/(祈愿|愿望|全家|家人|平安|健康)/.test(x);
        })
        .forEach(function (x) { add(x, m.index + m[0].indexOf(x)); });
    }
    // 愿望里夹姓名：愿X身体健康 / 给X做化太岁 / 帮X做健康符 / X愿身体健康
    var wishRe = /(?:愿|祝|给|帮|为|替)\s*([\u4e00-\u9fa5]{2,4}?)(?=身体|平安|健康|财运|顺利|做|化太岁|消灾|健康符|补财库)/g;
    while ((m = wishRe.exec(t))) {
      if (/^(父母|爸爸|妈妈|家人|孩子|老人|全家|自己|大家|万事|恭喜|高考|考试|学业|事业|工作|生意|财运|身体|平安|健康|顺利|大学|心仪)$/.test(m[1])) continue;
      add(m[1], m.index + m[0].indexOf(m[1]));
    }
    var wishRe2 = /(?:^|[\s，,；;。:：|/【\[(（])([\u4e00-\u9fa5]{2,4})愿(?=身体|平安|健康|财运|顺利|好)/g;
    while ((m = wishRe2.exec(t))) add(m[1], m.index + m[0].indexOf(m[1]));
    // 带称呼：张小明先生 / 李小红女士 / 王小刚老板（1字+阿姨/叔叔保留全称走通用逻辑）
    var titleRe = /(?:^|[\s，,；;。:：|/【\[(（])([\u4e00-\u9fa5]{2,4})(?:先生|女士|老板|老师|师傅|姐姐|哥哥|弟弟|妹妹|阿姨|叔叔)(?=$|[\s，,；;。:：|/】\])）]|男|女|属|屬|\d{4}\s*年|化太岁|消灾|健康|补财库)/g;
    while ((m = titleRe.exec(t))) add(m[1], m.index + m[0].indexOf(m[1]));
    // 地址行姓名紧贴手机号：…2号楼 王小明13800000000，姓名是真人名照算
    var phoneNameRe = /([\u4e00-\u9fa5]{2,4})(?=1[3-9]\d{9})/g;
    while ((m = phoneNameRe.exec(t))) add(m[1], m.index);
    // 拼音/英文名：Zhang Xiaoming / John Smith / Mary-Jane Watson / ZHANG XIAOMING
    var latinRe = /(?:^|[\s，,；;。:：=|/【\[(（])((?:[A-Z][a-z]+(?:[-'][A-Z]?[a-z]+)?|[A-Z]'[A-Z][a-z]+|[A-Z]{2,})(?:\s+(?:[A-Z][a-z]+(?:[-'][A-Z]?[a-z]+)?|[A-Z]'[A-Z][a-z]+|[A-Z]{2,})){0,3})(?=$|[\s，,；;。:：|/】\])）])/g;
    while ((m = latinRe.exec(t))) {
      if (/^(OK|VIP|APP|ID|PDF|AM|PM)$/.test(m[1])) continue;
      add(m[1], m.index + m[0].indexOf(m[1]));
    }
    // 小写拼音：两词以上且紧贴性别/生日/项目才认，避免把普通英文词当姓名
    var pinyinRe = /(?:^|[\s，,；;。:：=|/【\[(（])([a-z]{2,10}\s+[a-z]{2,10}(?:\s+[a-z]{2,10})?)(?=[\s，,；;。:：|/】\])）]*(?:男|女|属|屬|\d{4}\s*年|化太岁|消灾|健康符|补财库))/g;
    while ((m = pinyinRe.exec(t))) {
      if (/^(anpai|hello|thanks|thank you|ok ok)$/i.test(m[1])) continue;
      add(m[1], m.index + m[0].indexOf(m[1]));
    }
    // 少数民族长名：带·的整词，或5-12字整词紧贴性别/生肖/生日/项目
    var longRe = /(?:^|[\s，,；;。:：=|/【\[(（])([\u4e00-\u9fa5]{2,8}·[\u4e00-\u9fa5]{2,8}|[\u4e00-\u9fa5]{5,12})(?=$|[\s，,；;。:：|/】\])）]|男|女|属|屬|\d{4}\s*年|化太岁|消灾|健康符|补财库)/g;
    while ((m = longRe.exec(t))) {
      // 长词里带数量/项目/聊天词的不是长名（夫妻十八桶/兩份化太歲/我现在发给你），不硬认
      if (scanProjects(m[1]).length) continue;
      if (/(愿|身体|平安|财运|顺利|健康符|化太岁|太岁|太歲|消灾|补财库|贵人|全家|灯笼|项目|客户|订单|统计|汇总|合计|谢谢|麻烦|夫妻|桶|份|方|接|现在|发给|这是|这个|一个|和|与|與|及|我|你|他|她|性别|生肖|属相|年龄|生日|出生|阳历|阴历|农历|祈愿|历日)/.test(m[1])) continue;
      add(m[1], m.index + m[0].indexOf(m[1]));
    }
    // 去重去重叠：同名只留一个，重叠取更长的
    out.sort(function (a, b) { return a.index - b.index || (b.end - b.index) - (a.end - a.index); });
    var kept = [];
    out.forEach(function (p) {
      if (kept.some(function (q) { return q.name === p.name; })) return;
      if (kept.some(function (q) { return p.index < q.end && p.end > q.index; })) return;
      kept.push(p);
    });
    return kept;
  }
  // 纯姓名一行：中文2-4字 / 拼音英文 / 长名 / 带称呼 / 标签姓名
  function isPureNameLine(t) {
    t = (t || '').trim();
    if (!t || hasDate(t) || isChatLine(t) || isSummaryLine(t)) return false;
    if (/^(?:星期|周)[一二三四五六日天]$/.test(t)) return false;
    if (/^[\u4e00-\u9fa5]{2,4}$/.test(t) && !scanProjects(t).length) return true;
    var names = explicitNames(t);
    if (!names.length) return false;
    var rest = t.replace(/^(?:客户姓名|报单姓名|下单姓名|姓名|名字|人名|报单人|下单人|主人|本人)\s*[:：=]?\s*/, '');
    var p = names[0];
    var tail = rest.slice(rest.indexOf(p.name) + p.name.length);
    return /^[\s，,、:：|/】\])）]*(?:先生|女士|老板|老师|师傅|姐姐|哥哥|弟弟|妹妹|阿姨|叔叔)?[\s，,、:：|/】\])）]*$/.test(tail) &&
      rest.indexOf(p.name) <= 2;
  }

  // 碎片行：日期/出生年月日/时间/纯项目单独一行，没有姓名，归上一人。
  // 都是X、取消/改单、汇总、闲聊、神符/桶等特殊口径不算碎片，走原逻辑
  // 数量单独一行（3根/2套）：是下一单/上一单的数量标记，不是客户昵称
  // （简印打单 split_qty_lead）
  function isQtyLeadLine(t) {
    return new RegExp('^[ \\t]*(?:\\d+|[一二两三四五六七八九十百]+)[ \\t]*(?:根|份|张|套|组|单|盆|桶)[ \\t]*$')
      .test((t || '').trim());
  }
  function isFragmentLine(t) {
    t = (t || '').trim();
    if (!t) return false;
    if (isChatLine(t) || isSummaryLine(t)) return false;
    if (/^(都是|全部都是|全部|每人都是|个个都是|都)\s*/.test(t) && scanProjects(t).length) return false;
    if (/(取消|暂缓|暫緩|先别|先不|暂停|不要了|退单|改单|修改|更正|改成|换成)/.test(t)) return false;
    if (/删.*重复|重复.*删/.test(t)) return false;
    if (isAttrOnlyLine(t)) return true;
    if (isQtyLeadLine(t)) return true;
    var projects = scanProjects(t);
    if (hasDate(t)) {
      return !findPersons(t, projects).length &&
        !findNameNoDate(t, projects).length;
    }
    if (projects.length) {
      if (findNameNoDate(t, projects).length) return false;
      // 补财库9桶金这类裸桶纯项目行也是碎片，归最近人；18神符口径待确认除外
      return projects.every(function (p) { return !/神符$/.test(p.project); });
    }
    return false;
  }
  function bodyLines(body) {
    return (body || '').split('\n').map(function (x) { return x.trim(); }).filter(Boolean);
  }
  // 整条消息都是碎片行（日期行/项目行/时间行），同客户时并到上一条
  function isContinuationBody(body) {
    var lines = bodyLines(body);
    return lines.length > 0 && lines.every(isFragmentLine);
  }
  function isProjectHeadBody(body) {
    var lines = bodyLines(body);
    return lines.length > 0 && !hasDate(body) && scanProjects(body).length > 0 &&
      lines.every(isFragmentLine);
  }
  function bodyHasPerson(body) {
    if (explicitNames(body).length) return true;
    if (findPersons(body, scanProjects(body)).length) return true;
    return bodyLines(body).some(function (line) {
      return isPersonOnlyLine(line) || isPureNameLine(line);
    });
  }

  // 识别发送人昵称行，返回 {customer, rest} 或 null
  function parseSenderLine(line, nextLine, nextNextLine) {
    var t = line.trim();
    if (!t || DATETIME_LINE.test(t)) return null;
    // 波浪线/横线分隔行不是发送人昵称
    if (/^[~～\-—=_*·.。\s]{3,}$/.test(t)) return null;
    // 项目：化太岁-健康桶 是订单项目行，不是客户昵称
    if (/^(?:项目|項目|品类|品類)\s*[:：=]/.test(t)) return null;
    // 这单修改一下/修改一下 是指令不是昵称；早上7点 属蛇 37岁 是上一人属性行
    if (/^(?:这单|這一單|这一单)?\s*(?:修改一下|改一下|修改|更正)/.test(t)) return null;
    // 愿2027年平安健康快乐/祈愿… 是愿望行不是昵称
    if (/^(?:愿|祈愿|祈願|愿望|願望|心愿|心願|功德回向|回向)/.test(t)) return null;
    if (/^(?:早上|上午|下午|晚上|凌晨)?\s*\d{1,2}\s*(?:点|點|:|：)/.test(t) &&
        /[属屬][鼠牛虎兔龙龍蛇马馬羊猴鸡雞狗猪豬]|\d+\s*岁/.test(t)) return null;
    if (isChatLine(t) || isSummaryLine(t) || isQtyLeadLine(t)) return null;
    // 姓名+性别/生肖行、性别/生肖/时间行是订单里的人，不是发送人昵称
    if (isPersonOnlyLine(t) || isAttrOnlyLine(t)) return null;
    // 标签姓名行、姓名：性别/生日/项目（冒号分隔）是订单里的人，不是客户昵称
    if (/^(?:客户姓名|报单姓名|下单姓名|姓名|名字|人名|报单人|下单人)\s*[:：=]/.test(t)) return null;
    // 标签字段行（性别：/生肖：/属相：/年龄：/阳生历日生日：/阴历农历出生日期：/
    // 祈愿…）是订单正文，不是客户昵称
    if (/^(?:性别|性別|生肖|属相|屬相|年龄|年齡|生日|出生|阳历|陽曆|阴历|陰曆|农历|農曆|阳生历|祈愿|祈願|愿望|願望|心愿|心願)/.test(t)) return null;
    var colonName = t.match(/^(.{2,30}?)\s*[:：]\s*(.*)$/);
    // 李小红(女)羊:1943年… 冒号前是姓名+性别/生肖，是订单里的人不是昵称
    if (colonName && /^[\u4e00-\u9fa5]{2,4}$/.test(stripAttrWords(colonName[1])) &&
        /[男女]|[鼠牛虎兔龙龍蛇马馬羊猴鸡雞狗猪豬]/.test(colonName[1]) &&
        (hasDate(colonName[2]) || scanProjects(colonName[2]).length)) return null;
    if (colonName && (explicitNames(colonName[1]).length ||
        /^[\u4e00-\u9fa5]{2,4}$/.test(colonName[1].trim())) &&
        !isSuspiciousName(colonName[1].trim()) &&
        (/^[男女]/.test(colonName[2]) || /^[属屬]/.test(colonName[2]) ||
         hasDate(colonName[2]) || scanProjects(colonName[2]).length)) return null;
    // 纯姓名行后面是日期/项目碎片：这是订单里的人名，不是发送人昵称
    if (isPureNameLine(t)) {
      var nxt = (nextLine || '').trim();
      if (nxt && isFragmentLine(nxt)) return null;
    }
    // 项目标题行（化太岁：/【消灾符】/健康卷名单：）是下面多人的组头，
    // 不是客户昵称；当成客户名会让下面的人全变「其他」
    var headStripped = t.replace(/【|】|名单|名單|项目|項目|[:：\s]/g, '');
    var headProjects = scanProjects(headStripped);
    if (headStripped && headProjects.length &&
        headProjects.reduce(function (s, p) { return s + (p.end - p.index); }, 0) >=
          headStripped.replace(/[0-9一二两三四五六七八九十份张套组桶根+＋➕×xX*]/g, '').length &&
        !hasDate(t)) return null;
    // 分组标记行和星期行不是发送人昵称，交给分组解析处理
    if (/^[✅🧧（(]/.test(t) || /^(星期|周)[一二三四五六日天]$/.test(t)) return null;
    // 取消/改单行不是发送人昵称（退单：/不要了：也不能当客户名，否则取消会丢）
    if (/^(取消|暂缓|暫緩|先别做|先別做|先别打|先別打|先不做|先不要|暂停|暫停|不要了|不做了|不用了|不用做|作废|作廢|退单|退單|改单|改單|修改|更正|改成|改为|改為|换成|換成)/.test(t)) return null;
    // 昵称单独一行带冒号（阿珍小店：）：下一行是订单正文时是发送人
    // （简印打单 is_sender_line：2字纯中文保守不当发送人，防删人名）
    var colonOnly = t.match(/^(.{1,30}?)\s*[:：]\s*$/);
    if (colonOnly && (hasDate((nextLine || '') + '\n' + (nextNextLine || '')) || scanProjects((nextLine || '') + '\n' + (nextNextLine || '')).length) &&
        !/(姓名|性别|愿望|心愿|生日|出生|属相|生肖|地址|电话|项目|取消|售后)/.test(colonOnly[1]) &&
        !isPersonOnlyLine(colonOnly[1].trim()) &&
        (colonOnly[1].trim().length >= 3 || /[A-Za-z0-9\-_|｜（(]/.test(colonOnly[1]))) {
      return { customer: stripEmoji(colonOnly[1]), rest: '' };
    }
    var m = t.match(/^(.{1,30}?)[（(]\s*\d{3,}\s*[）)]\s*[:：]\s*(.*)$/);
    if (m) return { customer: stripEmoji(m[1]), rest: m[2] || '' };
    m = t.match(/^(.{1,30}?)\s+\d{1,2}:\d{2}(?::\d{2})?\s*[:：]?\s*(.*)$/);
    if (m && !/\d{4}年/.test(m[1])) return { customer: stripEmoji(m[1]), rest: m[2] || '' };
    m = t.match(/^([^\s:：，,。＋+]{2,20})\s*[:：]\s*(.+)$/);
    if (m && !/(年|月|日|姓名|性别|生肖|属相|年龄|生日|出生|祈愿|愿望|地址|化太岁|健康|消灾|贵人|桶|我|来了|订单|项目|項目|学校|功德|回向)/.test(m[1]) &&
        !scanProjects(m[1]).length &&
        (hasDate(m[2]) || scanProjects(m[2]).length)) {
      return { customer: stripEmoji(m[1]), rest: m[2] };
    }
    // 昵称单独一行：本行无订单特征，接下来一两行有生日/项目
    var look = (nextLine || '') + '\n' + (nextNextLine || '');
    if ((hasDate(look) || scanProjects(look).length) &&
        !hasDate(t) && !scanProjects(t).length &&
        !/(姓名|属相|地址|电话|我|来了|订单|：|:)/.test(t) && t.length <= 30 &&
        // 姓名+性别/生肖/地址行是订单里的人，不是发送人昵称
        !isPersonOnlyLine(t) &&
        !/^[\u4e00-\u9fa5]{2,4}[，,、\s（(]*[男女]/.test(t) &&
        !/(省|市|区|县|乡|镇|村|路|街|号)/.test(t)) {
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
          !/^[~～\-—=_*·.。\s]{3,}$/.test(t) &&
          !/^(?:项目|項目)\s*[:：=]/.test(t) &&
          !hasDate(t) && !scanProjects(t).length && !isChatLine(t)) {
        // 嵌套转发：上一条只有外层发送人头、还没正文，紧接着又是内层
        // 发送人头，这条是被转发进来的原消息（重复转发去重的强证据）
        var fwd = !!(cur && !cur.body.trim() && cur.customer &&
          cur.customer !== stripEmoji(t));
        lastCustomer = stripEmoji(t);
        cur = { customer: lastCustomer, body: '',
          ts: lines[i + 1].trim(), forwarded: fwd };
        msgs.push(cur);
        i++; // 跳过时间行
        continue;
      }
      if (DATETIME_LINE.test(t)) {
        cur = { customer: lastCustomer, body: '', ts: t,
          forwarded: !!(cur && !cur.body.trim() && cur.customer &&
            cur.customer !== lastCustomer) };
        msgs.push(cur);
        continue;
      }
      // 姓名单独一行、下一行是生日/出生年月日/纯项目行：这是订单里的人名，
      // 不是发送人昵称（昵称单独一行时下一行通常是“人名+生日+项目”整行）
      var nextT = (lines[i + 1] || '').trim();
      var pureName = isPureNameLine(t);
      var nextIsBirthOrProject = /^(出生年月日|出生日期|生日|生辰)/.test(nextT) ||
        new RegExp('^' + DATE_RE_SRC).test(nextT) ||
        (nextT && !hasDate(nextT) && scanProjects(nextT).length > 0 &&
          !findPersons(nextT, scanProjects(nextT)).length);
      // 姓名单独一条消息，下一条（昵称+时间之后）是日期/项目碎片：
      // 这行是订单里的人名，不是新客户昵称
      var lookIdx = i + 1;
      if (lines[lookIdx] && lines[lookIdx + 1] &&
          DATETIME_LINE.test(lines[lookIdx + 1].trim()) &&
          !hasDate(lines[lookIdx].trim()) &&
          !scanProjects(lines[lookIdx].trim()).length &&
          !isPersonOnlyLine(lines[lookIdx].trim())) {
        lookIdx += 2;
      }
      var lookT = (lines[lookIdx] || '').trim();
      var lookIsFragment = lookIdx > i + 1 && lookT && isFragmentLine(lookT);
      if (pureName && (nextIsBirthOrProject || (cur && lookIsFragment)) &&
          (cur || /^(出生年月日|出生日期|生日|生辰)/.test(nextT) ||
          new RegExp('^' + DATE_RE_SRC).test(nextT))) {
        if (!cur) { cur = { customer: lastCustomer, body: lines[i] }; msgs.push(cur); }
        else cur.body += '\n' + lines[i];
        continue;
      }
      var lookLines = [];
      for (var li = i + 1; li < lines.length && lookLines.length < 2; li++) {
        if (lines[li].trim()) lookLines.push(lines[li]);
      }
      var s = parseSenderLine(lines[i], lookLines[0] || '', lookLines[1] || '');
      if (s && s.customer) {
        var fwd2 = !!(cur && !cur.body.trim() && cur.customer &&
          cur.customer !== s.customer);
        lastCustomer = s.customer;
        cur = { customer: s.customer, body: s.rest || '', forwarded: fwd2 };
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

  // 重复批次指纹：只看正文，忽略昵称行和时间行、空白/标点/繁简/emoji差异，
  // 同一批换个标点或繁体重粘也能认出是重复
  var TRAD2SIMP = { '歲':'岁','災':'灾','學':'学','業':'业','補':'补','財':'财','庫':'库','貴':'贵',
    '開':'开','門':'门','掛':'挂','燈':'灯','籠':'笼','盞':'盏','條':'条','場':'场','單':'单','張':'张',
    '蠟':'蜡','磚':'砖','鋪':'铺','頭':'头','運':'运','馬':'马','龍':'龙','雞':'鸡','豬':'猪','屬':'属',
    '暫':'暂','緩':'缓','別':'别','廢':'废','總':'总','計':'计','兩':'两','對':'对','個':'个','這':'这',
    '麼':'么','們':'们','為':'为','換':'换','請':'请','強':'强','運門':'运门' };
  function normalizeBatch(text) {
    // 指纹只看正文：发送人/时间不进键（GPT dedupe：键混入发送人、
    // 时间戳、消息号，每次键都不同，同一单认不出来）。换个发送人、
    // 换个时间重粘同一批，仍是同一批。
    return splitMessages(text).map(function (m) { return m.body; }).join('\n')
      .normalize('NFKC')
      .replace(/^\s*\d{4}[-/年]\d{1,2}[-/月]\d{1,2}日?\s*\d{0,2}:?\d{0,2}\s*$/gm, '')
      .replace(/^\s*[^\s:：，,。;；]{1,12}[:：]\s*$/gm, function (l) {
        return /^(项目|姓名|名字|性别|生肖|属相|生日|出生|祈愿|愿望|备注|祈福项目)/.test(l.trim()) ? l : '';
      })
      .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\uFE0F]/gu, '')
      .replace(/[歲災學業補財庫貴開門掛燈籠盞條場單張蠟磚鋪頭運馬龍雞豬屬暫緩別廢總計兩對個這麼們為換請強]/g,
        function (c) { return TRAD2SIMP[c] || c; })
      .replace(/[\s，。；：、,.!?！？;:'"“”‘’()（）【】\[\]＋+➕]/g, '')
      .trim();
  }
  function fingerprintOf(s) {
    var h1 = 5381, h2 = 52711;
    for (var i = 0; i < s.length; i++) {
      h1 = ((h1 << 5) + h1 + s.charCodeAt(i)) >>> 0;
      h2 = ((h2 << 5) + h2 + s.charCodeAt(s.length - 1 - i)) >>> 0;
    }
    return s.length + ':' + h1.toString(36) + ':' + h2.toString(36);
  }
  // 指纹带版本号：升级后同一批重粘指纹不同，防叠加自动放行用新版重算，
  // 不再被旧版指纹挡住留旧汇总；同版本内重复粘仍挡。旧版无版本指纹
  // 等于 batchFingerprintRaw，app 靠它认出「旧版算过、这次是重算」。
  var PARSER_VERSION = '3.71';
  function batchFingerprintRaw(text) { return fingerprintOf(normalizeBatch(text)); }
  function batchFingerprint(text) {
    return PARSER_VERSION + '|' + batchFingerprintRaw(text);
  }
  // 旧版指纹（只去空白）：升级前存下的批次键靠它继续认重复，app 两个都查都存
  function batchFingerprintLegacy(text) {
    var s = splitMessages(text).map(function (m) { return m.body; }).join('\n')
      .replace(/\s+/g, '').trim();
    return fingerprintOf(s);
  }

  // 重复转发自动去重，合法再加保留（C. 2027-01-02 口径：同单发两遍
  // 只算一遍，普通消息也去重；写了再加才算两份）。
  // 去重：①整条精确重复（普通/转发都算）；②语义完全相同（人+生日+
  // 项目数量集合一样，换顺序/换标签也算同一单）；③子集重复：后来一条
  // 的每人每项目数量都不超过前面某条同客户消息里同人的（多人消息里
  // 出现过、后来单独重发其中一人/一个项目，只算一次；别人新项目、
  // 数量更大、换客户都不误杀）；④段内重复：一条消息里空行/重复昵称头
  // 分开的几段，重复段只算一次，新段保留；⑤嵌套转发子集重复；
  // ⑥后条夹带前面已出现的整行订单，只剔重复行。
  // 豁免：写了再加/又一份/第二份等追加，或取消/改单/恢复指令，照常处理；
  // 同一段内无空行重复、数量不同、换人换项目都不动。
  var DEDUP_EXEMPT_RE =
    /再加|又加|又来一份|第二份|再做|再来一份|追加|另外再|新增|补一份|加一份|取消|改成|改为|修改|更正|不要了|不做了|退单|暂缓|恢复|不取消/;
  var dedupProbing = false;
  function dedupNormLine(line) {
    var raw = String(line || '').normalize('NFKC').trim();
    // 发送人昵称行、时间行不进去重键：换发送人/换时间重发仍是同一单
    if (/^\d{4}[-/年]\d{1,2}[-/月]\d{1,2}日?\s*\d{0,2}:?\d{0,2}$/.test(raw)) return '';
    if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(raw)) return '';
    var nickOnly = raw.match(/^([^\s:：，,。;；]{1,12})[:：]$/);
    if (nickOnly && !/^(项目|項目|姓名|名字|性别|性別|生肖|属相|屬相|生日|出生|祈愿|祈願|愿望|願望|备注|備註|祈福项目)$/.test(nickOnly[1])) return '';
    return raw
      .replace(/\d{4}[-/年]\d{1,2}[-/月]\d{1,2}日?\s+\d{1,2}:\d{2}(:\d{2})?/g, '')
      .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\uFE0F]/gu, '')
      .replace(/[歲災學業補財庫貴開門掛燈籠盞條場單張蠟磚鋪頭運馬龍雞豬屬暫緩別廢總計兩對個這麼們為換請強]/g,
        function (c) { return TRAD2SIMP[c] || c; })
      .replace(/[\s，。；：、,.!?！？;:'"“”‘’()（）【】\[\]＋+➕#]/g, '')
      .trim();
  }
  function dedupeForwardedMessages(msgs, report) {
    if (dedupProbing) return msgs || []; // 探针解析单条时不再嵌套去重
    var kept = [], keptInfo = [];
    var entriesCache = {};
    function noteDedup() { if (report) report.deduped = (report.deduped || 0) + 1; }
    // 语义签名：人+生日+项目数量集合。重复转发换了项目顺序/姓名标签
    // 格式，行文本对不上但语义是同一单，靠签名去净；数量不同/换人/
    // 换项目签名不同，合法重复照算。每人/各一份不走语义去重。
    function semanticSig(body) {
      var projs = scanProjects(body);
      if (!projs.length) return null;
      var persons = findPersons(body, projs).map(function (p) { return p.name; });
      if (!persons.length) {
        persons = explicitNames(body).map(function (p) { return p.name; });
      }
      persons = persons.filter(function (n, idx) {
        return n && persons.indexOf(n) === idx && !isSuspiciousName(n);
      }).sort();
      if (!persons.length) return null;
      return {
        persons: persons,
        projKeys: projs.map(function (p) {
          return p.project + '|' + p.qty + '|' + p.unit;
        }).sort(),
        dates: normDates(body)
      };
    }
    function multisetSubset(sub, sup) {
      var pool = sup.slice();
      return sub.every(function (x) {
        var at = pool.indexOf(x);
        if (at < 0) return false;
        pool.splice(at, 1); return true;
      });
    }
    function sigCovers(prev, cur) {
      return prev && cur &&
        multisetSubset(cur.persons, prev.persons) &&
        multisetSubset(cur.projKeys, prev.projKeys) &&
        multisetSubset(cur.dates, prev.dates);
    }
    function normDates(body) {
      // 只认生日：未来日期、做单/下单日期不是生日，不能挡子集去重
      var out = [], re = new RegExp(DATE_RE_SRC, 'g'), m, now = new Date();
      while ((m = re.exec(body))) {
        var around = body.slice(Math.max(0, m.index - 6), m.index) + '|' +
          body.slice(m.index + m[0].length, m.index + m[0].length + 6);
        if (/(做|下单|订单日期|今天|明天|后天|吉日)/.test(around)) continue;
        // 消息时间戳不是生日：日期紧跟时刻、或整行只有日期时间，不进键
        if (/^\s*\d{1,2}:\d{2}/.test(body.slice(m.index + m[0].length))) continue;
        var lineStart = body.lastIndexOf('\n', m.index) + 1;
        var lineEnd = body.indexOf('\n', m.index);
        var wholeLine = body.slice(lineStart, lineEnd < 0 ? body.length : lineEnd).trim();
        if (/^\d{4}[-/年]\d{1,2}[-/月]\d{1,2}日?\s*\d{0,2}:?\d{0,2}$/.test(wholeLine)) continue;
        var g = m[0].match(/\d+/g) || [];
        if (g.length === 1 && g[0].length === 8) {
          g = [g[0].slice(0, 4), g[0].slice(4, 6), g[0].slice(6, 8)];
        }
        if (g.length >= 3) {
          var dt = new Date(+g[0], +g[1] - 1, +g[2]);
          if (dt > now && !/(预产|宝宝|孩子|小孩|出生)/.test(around)) continue;
        }
        out.push(g.map(function (x) { return String(parseInt(x, 10)); }).join('-'));
      }
      return out.sort();
    }
    // 逐人条目探针：把单条正文单独解析，拿到「谁+什么项目+几份」，
    // 子集比对按人比，不拿全条项目池乱配（别人新项目不误杀）。
    function entriesOf(body, sig) {
      if (Object.prototype.hasOwnProperty.call(entriesCache, body)) {
        return entriesCache[body];
      }
      var out = null;
      var projs = scanProjects(body);
      if (projs.length) {
        sig = sig || semanticSig(body);
        // 剥掉项目词后还剩像人名的字，才值得探针；纯项目段跳过省时间
        var residual = body;
        projs.slice().sort(function (a, b) { return b.index - a.index; })
          .forEach(function (pr) {
            residual = residual.slice(0, pr.index) + residual.slice(pr.end);
          });
        residual = residual.replace(/[\s，。；：、,.!?！？;:'"“”‘’()（）【】\[\]＋+➕#0-9一二两三四五六七八九十份张套组桶根]/g, '');
        if (!sig && residual.length < 2) {
          // 无人名纯项目条：子集认不了（靠行去重），不探针解析省时间
          out = { valid: [], clean: false };
          entriesCache[body] = out;
          return out;
        }
        if (sig && sig.persons.length === 1 &&
            !/(夫妻|家庭|共用|每人|各人|合单)/.test(body)) {
          // 单人消息项目都归他，直接用签名条目，不探针解析（大批提速）
          out = { clean: true, valid: projs.map(function (pr) {
            return { person: sig.persons[0], project: pr.project,
              qty: pr.qty, unit: pr.unit };
          }) };
          entriesCache[body] = out;
          return out;
        }
        dedupProbing = true;
        try {
          var recs = parseOrders(body);
          var valid = recs.filter(function (r) {
            return r.person && r.project && r.project !== '其他' &&
              r.project !== '待确认' && r.qty > 0 && !r.inferred &&
              !/合单|未识别|推测/.test(r.person);
          });
          // 推测项（没项目可推的人）不挡子集去重：后来一条带个没项目
          // 的人重发，真项目都是前面子集，照样只算一次（v3.60）
          out = { valid: valid,
            clean: valid.length > 0 && recs.every(function (r) {
              return valid.indexOf(r) >= 0 || r.inferred;
            }) };
        } catch (e) { out = null; }
        dedupProbing = false;
      }
      entriesCache[body] = out;
      return out;
    }
    function entriesCover(prev, cur) {
      if (!prev || !cur || !cur.clean || !prev.valid.length ||
          !cur.valid.length) return false;
      return cur.valid.every(function (e) {
        return prev.valid.some(function (p) {
          // 单位写法不挡去重：补财库5份和补财库5桶是同一单，
          // 单位对不上就整条不去重、全部多算一遍（v3.61）
          return p.person === e.person && p.project === e.project &&
            p.qty >= e.qty;
        });
      });
    }
    function datesOk(prevDates, curDates) {
      // 同名不同生日是两个人：两边都有生日且对不上，不去重；
      // 一边没写生日靠人+项目认（换格式重发常丢生日）
      if (!curDates.length || !prevDates.length) return true;
      return curDates.every(function (d) { return prevDates.indexOf(d) >= 0; });
    }
    function customerOk(prevCust, curCust, forwarded) {
      // 同客户内去重、不同客户分别算（C. 口径：不同客户帮同一人下单
      // 算两次）；只有明确嵌套转发（forwarded）才跨发送人认同一单，
      // 同客户换时间重发仍只算一次。任一发送人未知时靠正文认。
      if (forwarded) return true;
      if (!prevCust || !curCust) return true;
      return prevCust === curCust;
    }
    function infoOf(msg, body) {
      var lines = body.split('\n').map(dedupNormLine).filter(Boolean);
      var sig = semanticSig(body);
      return { msg: msg, body: body, customer: msg.customer || '',
        lines: lines, joined: lines.join('\n'), sig: sig,
        entries: entriesOf(body, sig), dates: normDates(body) };
    }
    function pushKept(msg, body) {
      kept.push(msg); keptInfo.push(infoOf(msg, body));
    }
    var PER_PERSON_RE = /(每人|各人|每位|各一份|各一个)/;
    function isDupOfPool(body, customer, forwarded, pool) {
      if (DEDUP_EXEMPT_RE.test(body)) return false;
      var lines = body.split('\n').map(dedupNormLine).filter(Boolean);
      var joined = lines.join('\n');
      if (joined.replace(/\n/g, '').length < 10) return false;
      for (var i = 0; i < pool.length; i++) {
        if (pool[i].joined && pool[i].joined === joined &&
            customerOk(pool[i].customer, customer, forwarded)) return true;
      }
      if (PER_PERSON_RE.test(body)) return false;
      var curEntries = entriesOf(body), curDates = normDates(body);
      return pool.some(function (prev) {
        return customerOk(prev.customer, customer, forwarded) &&
          datesOk(prev.dates, curDates) &&
          entriesCover(prev.entries, curEntries);
      });
    }
    // 段内分块：空行分段，或同一昵称头（丫头:）重复出现分段。
    // 只在真发现重复段时才动原文；没重复整条原样保留，上下文不拆。
    var NICK_LABEL_RE = /^(项目|項目|姓名|名字|性别|性別|生肖|属相|屬相|生日|出生|祈愿|祈願|愿望|願望|备注|備註|祈福项目)$/;
    function splitBlocks(body) {
      var rawLines = body.split('\n');
      var nickRe = /^([^\s:：，,。;；]{1,12})[:：]\s*$/;
      var nickCount = {};
      rawLines.forEach(function (l) {
        var m = l.trim().match(nickRe);
        if (m && !NICK_LABEL_RE.test(m[1]) && !scanProjects(m[1]).length) {
          nickCount[m[1]] = (nickCount[m[1]] || 0) + 1;
        }
      });
      var blocks = [], cur = [];
      function flush() {
        if (cur.join('\n').trim()) blocks.push(cur.join('\n'));
        cur = [];
      }
      rawLines.forEach(function (l) {
        var m = l.trim().match(nickRe);
        var isNick = m &&
          !NICK_LABEL_RE.test(m[1]) && !scanProjects(m[1]).length;
        if (!l.trim()) { flush(); return; }
        if (/^\d{4}[-/年]\d{1,2}[-/月]\d{1,2}日?\s*\d{0,2}:?\d{0,2}$/.test(l.trim())) { flush(); return; }
        if (isNick && cur.join('\n').trim() &&
            scanProjects(cur.join('\n')).length) flush();
        cur.push(l);
      });
      flush();
      return blocks;
    }
    function blockSubstantial(b) {
      var e = entriesOf(b);
      return !!(e && e.valid.length);
    }
    // 返回 null=没重复段不动；数组=去掉重复段后剩下的段（可为空）
    function segmentDedup(msg) {
      var blocks = splitBlocks(msg.body || '');
      if (blocks.length < 2) return null;
      if (blocks.filter(blockSubstantial).length < 2) return null;
      var pool = keptInfo.slice(), remain = [], dropped = 0;
      blocks.forEach(function (b) {
        if (blockSubstantial(b) &&
            isDupOfPool(b, msg.customer || '', msg.forwarded, pool)) {
          dropped++; return;
        }
        remain.push(b);
        if (blockSubstantial(b)) pool.push(infoOf(msg, b));
      });
      if (!dropped) return null;
      for (var i = 0; i < dropped; i++) noteDedup();
      return remain;
    }
    (msgs || []).forEach(function (msg) {
      var body = msg.body || '';
      // 先整条比对：整条都是前面子集就整条不算，不能先段内剔一块、
      // 剩下家庭共用段又算一遍（v3.60）
      if (keptInfo.length && !DEDUP_EXEMPT_RE.test(body) &&
          !PER_PERSON_RE.test(body) &&
          body.replace(/\s/g, '').length >= 10 &&
          isDupOfPool(body, msg.customer || '', msg.forwarded, keptInfo)) {
        noteDedup(); return;
      }
      // ④段内重复：重复段剔掉，新段保留拼回一条
      var remain = segmentDedup(msg);
      if (remain !== null) {
        if (!remain.length) return;
        var segCopy = {}; for (var sk in msg) segCopy[sk] = msg[sk];
        segCopy.body = remain.join('\n\n');
        // 段内剔完剩下的整段若还是前面某条的重复/子集，整条不算，
        // 不能段内去过重就跳过整条比对（v3.60）
        if (keptInfo.length && !DEDUP_EXEMPT_RE.test(segCopy.body) &&
            !PER_PERSON_RE.test(segCopy.body) &&
            isDupOfPool(segCopy.body, msg.customer || '', msg.forwarded, keptInfo)) {
          noteDedup(); return;
        }
        pushKept(segCopy, segCopy.body);
        return;
      }
      var rawLines = body.split('\n');
      var lines = rawLines.map(dedupNormLine).filter(Boolean);
      var joined = lines.join('\n');
      var substantial = joined.replace(/\n/g, '').length >= 10 &&
        (hasDate(body) || scanProjects(body).length > 0);
      if (!substantial || DEDUP_EXEMPT_RE.test(body)) {
        pushKept(msg, body);
        return;
      }
      // ①整条精确重复：普通消息/转发都只算一次（同单发两遍）
      for (var i = 0; i < keptInfo.length; i++) {
        var prev = keptInfo[i];
        if (prev.joined && prev.joined === joined &&
            customerOk(prev.customer, msg.customer || '', msg.forwarded)) {
          noteDedup(); return;
        }
      }
      // ②语义完全相同：人+生日+项目数量集合与前面某条一模一样，
      // 换项目顺序/换姓名标签格式重发的普通消息也只算一次。
      if (!PER_PERSON_RE.test(body)) {
        var curSigEq = semanticSig(body);
        if (curSigEq && curSigEq.dates.length && keptInfo.some(function (k) {
          return customerOk(k.customer, msg.customer || '', msg.forwarded) &&
            k.sig && sigCovers(k.sig, curSigEq) && sigCovers(curSigEq, k.sig);
        })) { noteDedup(); return; }
      }
      // ③子集重复（普通消息也算）：这条每人每项目都不超过前面某条
      // 同客户消息里同人的量，是把原单一部分又发了一遍，只算一次。
      // 无生日换格式重发也靠这条认。写了再加已在上面豁免。
      if (!PER_PERSON_RE.test(body) && keptInfo.length &&
          isDupOfPool(body, msg.customer || '', msg.forwarded, keptInfo)) {
        noteDedup(); return;
      }
      if (msg.forwarded && keptInfo.length) {
        // ⑤语义重复转发：人/生日/项目数量都是前面某条的子集，只算一次
        if (!PER_PERSON_RE.test(body)) {
          var curSig = semanticSig(body);
          if (curSig && keptInfo.some(function (k) {
            return sigCovers(k.sig, curSig);
          })) { noteDedup(); return; }
        }
        var prevJoined = keptInfo.map(function (k) { return k.joined; }).join('\n');
        // 子集转发：每行（愿望/客套等琐碎行除外）都在前面出现过，
        // 且至少有一行是像样的订单行（长行或多行），整条是重复转发
        var sig = lines.filter(function (l) { return l.length >= 4; });
        var hasOrderLine = sig.some(function (l) { return l.length >= 10; }) ||
          sig.length >= 2;
        var allSeen = lines.every(function (l, idx) {
          if (l.length < 3) return true;
          if (prevJoined.indexOf(l) >= 0) return true;
          var raw = rawLines.filter(function (r) { return dedupNormLine(r); })[idx] || '';
          return /愿望|祈愿|祈願|平安|谢谢|功德|回向/.test(raw) &&
            !scanProjects(raw).length;
        });
        if (hasOrderLine && sig.length && allSeen) { noteDedup(); return; }
      }
      if (keptInfo.length) {
        // ⑥夹带已出现订单行+新单：只剔重复行（带日期+项目的长行），新单保留
        var prevJoined2 = keptInfo.map(function (k) { return k.joined; }).join('\n');
        var stripped = false;
        var newRaw = rawLines.filter(function (raw) {
          var nl = dedupNormLine(raw);
          if (nl.length >= 10 && hasDate(raw) && scanProjects(raw).length &&
              prevJoined2.indexOf(nl) >= 0) { stripped = true; return false; }
          return true;
        });
        if (stripped && newRaw.join('\n').trim()) {
          noteDedup();
          var copy = {}; for (var k in msg) copy[k] = msg[k];
          copy.body = newRaw.join('\n');
          pushKept(copy, copy.body);
          return;
        }
      }
      pushKept(msg, body);
    });
    return kept;
  }
  var ZODIAC = '鼠牛虎兔龙蛇马羊猴鸡狗猪';
  // 在一段文本里找人：以生日为锚，姓名可在生日前后，顺序不定
  function findPersons(text, projects) {
    var dates = [], re = new RegExp(DATE_RE_SRC, 'g'), m;
    while ((m = re.exec(text))) dates.push({ index: m.index, end: m.index + m[0].length, raw: m[0] });
    if (!dates.length) return [];
    if (dates.length > 1) {
      // 多个日期时，做单日/未来日期不是生日锚，避免同一人被算两遍：
      // “化太岁，2027年1月2日做，王小明…1990年…”只算王小明一次
      var now = new Date();
      var kept = dates.filter(function (d) {
        var around = text.slice(Math.max(0, d.index - 6), d.index) + '|' +
          text.slice(d.end, d.end + 6);
        if (/(做|下单|订单日期|今天|明天|后天|吉日)/.test(around)) return false;
        var ym = d.raw.replace(/\s+/g, '').match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/);
        if (ym) {
          var dt = new Date(+ym[1], +ym[2] - 1, +ym[3]);
          if (dt > now && !/(预产|宝宝|孩子|小孩|出生)/.test(around)) return false; // 未来日期不能是生日
        }
        return true;
      });
      if (kept.length) dates = kept;
    }
    // 遮罩非姓名词（等长替换为空格，保留位置）
    var masked = text.split('');
    function mask(a, b) { for (var i = a; i < b && i < masked.length; i++) masked[i] = ' '; }
    dates.forEach(function (d) { mask(d.index, d.end); });
    (projects || []).forEach(function (p) { mask(p.index, p.end); });
    var noise = [
      /姓名\s*[:：]?/g, /出生年月日\s*[:：]?/g, /出生日期\s*[:：]?/g, /年月日/g, /生日\s*[:：]?/g, /生辰\s*[:：]?/g, /时间\s*[:：]?\s*\d{1,2}[:：]\d{2}/g, /(?:属相|屬相)\s*[:：]?/g, /[属屬][鼠牛虎兔龙龍蛇马馬羊猴鸡雞狗猪豬]/g,
      /(?:性别|性別|生肖|年龄|年齡)\s*[:：]?/g, /阳生历日|阳生历|阴历农历|陽曆|陰曆|農曆/g,
      /阿赞[^\s，,。＋+]{1,6}/g,
      /阳历|阴历|农历|新历|旧历/g, /男孩|女孩|小孩|夫妻|普通一对一|一对一/g,
      /弟子|信女|善信|信士|象神在上|拜象神|贡品|悄悄话|小老鼠|花环/g,
      /星期[一二三四五六日天]|周[一二三四五六日天]/g, /\d+\s*岁/g,
      /(?:✖️|✖|×|✕|\*|x|X)\s*(?:\d+|[一二两三四五六七八九十]+)\s*(?:份|瓶|桶金|桶|方|个|单|张)?/g,
      /[子丑寅卯辰巳午未申酉戌亥]时|吉时|时辰/g,
      new RegExp('[' + ZODIAC + '龍馬雞豬]', 'g'), /[男女]/g,
      /订单|地址|电话|收货|来了|发给你/g,
      // 地址粘连在生日后（1977年5月2日生辽宁省沈阳市…）：整段遮掉不当姓名
      /生(?=[\u4e00-\u9fa5]{2,4}省)/g,
      /[\u4e00-\u9fa5]{2,4}省[\u4e00-\u9fa5\d]{0,40}/g,
      /一定是|实际的|至尊版|皇恩寺|清水寺|平安顺遂|顺遂/g,
      /取消|暂缓|暫緩|先别做|先別做|先别打|先別打|先不做|先不要|暂停|暫停|不要了|不做了|不用了|不用做|作废|作廢|退单|退單|改单|改單|修改|更正|改成|改为|改為|换成|換成|每人|每位|一共|总共|合計|合计|1[3-9]\d{9}/g,
      new RegExp(LEX_ALT, 'g'), /(?:贵人|貴人)|金财库|财库|財庫|桶金/g
    ];
    noise.forEach(function (r) {
      var mm, src = masked.join('');
      while ((mm = r.exec(src))) mask(mm.index, mm.index + mm[0].length);
    });
    // 姓名含项目字（王健康，男/属马，1990年…）：把姓名段恢复，不被项目词遮掉。
    // “属猴”这类生肖词不能当姓名恢复（李小红 属猴 女 / 生日行）
    var nameRes = [
      /(?:^|[，,、\s；;。])([\u4e00-\u9fa5]{2,4})[，,、\s（(]*[男女][，,、\s）)]*(?:[鼠牛虎兔龙龍蛇马馬羊猴鸡雞狗猪豬][，,、\s]*)?(?:\d{4}\s*年|[属屬])/g,
      /(?:^|[，,、\s；;。])([\u4e00-\u9fa5]{2,4})[，,、\s（(]*(?:[属屬][鼠牛虎兔龙龍蛇马馬羊猴鸡雞狗猪豬]|属相[:：]?[鼠牛虎兔龙龍蛇马馬羊猴鸡雞狗猪豬])[，,、\s]*[男女][，,、\s]*\d{4}\s*年/g
    ];
    nameRes.forEach(function (nameRe) {
      var nm;
      while ((nm = nameRe.exec(text))) {
        if (/[属屬男女]/.test(nm[1])) continue;
        var ns = nm.index + nm[0].indexOf(nm[1]);
        for (var ni = 0; ni < nm[1].length; ni++) masked[ns + ni] = nm[1][ni];
      }
    });
    var clean = masked.join('');
    var persons = [];
    var explicit = explicitNames(text);
    var usedNameAt = Object.create(null); // 已配过生日的名字不抢下一个生日（防丢第一人）
    function candRank(start, end, d) {
      var beforeDate = end <= d.index;
      var between = beforeDate ? text.slice(end, d.index)
        : text.slice(d.end, start);
      return {
        used: usedNameAt[start] ? 1 : 0,
        sameLine: between.indexOf('\n') < 0 ? 0 : 1,
        after: beforeDate ? 0 : 1,
        dist: beforeDate ? d.index - end : (start >= d.end ? start - d.end : 0)
      };
    }
    function rankCmp(a, b) {
      return a.rank.used - b.rank.used || a.rank.sameLine - b.rank.sameLine ||
        a.rank.after - b.rank.after || a.rank.dist - b.rank.dist;
    }
    dates.forEach(function (d, di) {
      // 显式姓名（标签/拼音/英文/长名/称呼/愿望夹名）优先，取离生日最近的
      if (explicit.length) {
        var winS = Math.max(di > 0 ? dates[di - 1].end : 0, d.index - 60);
        var winE = Math.min(di + 1 < dates.length ? dates[di + 1].index : text.length, d.end + 40);
        var cands = explicit.filter(function (p) { return p.end > winS && p.index < winE; })
          .map(function (p) {
            return { p: p, rank: candRank(p.index, p.end, d) };
          }).sort(rankCmp);
        if (cands.length) {
          var ep = cands[0].p;
          usedNameAt[ep.index] = 1;
          persons.push({ name: ep.name, index: Math.min(ep.index, d.index),
            end: Math.max(ep.end, d.end) });
          return;
        }
      }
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
        if (/^(弟子|信女|善信|信士)/.test(name) && name.length >= 4) {
          name = name.slice(2); start += 2;
        }
        if (isSuspiciousName(name)) continue; // 疑似项目/愿望词不硬认，提示核对
        runs.push({ name: name, start: start, end: end, rank: candRank(start, end, d) });
      }
      runs.sort(function (a, b) { return rankCmp(a, b) || a.start - b.start; });
      if (runs.length) {
        usedNameAt[runs[0].start] = 1;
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
    if (/^(?:学校名称|学校|學校|就读学校)\s*[:：]/.test(t)) return true;
    return /1[3-9]\d{9}/.test(t) ||
      (/(省|市|区|县|路|街|小区|单元|楼)/.test(t) && /\d/.test(t) && t.length >= 12 && !hasDate(t)) ||
      // 辽宁省沈阳市沈北新区幸福花园：省+市+区连写，没门牌号也是地址行
      (/^[\u4e00-\u9fa5]{2,4}省[\u4e00-\u9fa5]{2,4}市/.test(t) && t.length >= 10 && !hasDate(t) &&
        !scanProjects(t).length);
  }

  // 取消/暂缓/先别做：这类不算；改单：只算改后的
  var CANCEL_RE = /(取消|暂缓|暫緩|先别做|先別做|先别打|先別打|先不做|先不要|暂停|暫停|不要了|不做了|不用了|不用做|不要做|别做了|作废|作廢|退单|退單|退掉)/;
  var CHANGE_RE = /(改单|改單|修改|更正|改成|改为|改為|改到|换成|換成|改做|改一下|改(?!天|日|变|變))/;

  // 像订单的行（有生日样/项目/行尾倍数/姓名+性别生肖）：认不出也不能静默丢，
  // 必须进核对提醒。闲聊问句由调用处先排除，少报错。
  function looksLikeOrderLine(t) {
    t = (t || '').trim();
    if (!t) return false;
    if (hasDate(t) || scanProjects(t).length) return true;
    if (/\d{4}\s*年|[一二三四五六七八九零〇]{4}年|\d{4}\s*[-.\/]\s*\d{1,2}/.test(t)) return true;
    if (/(?:✖️|✖|×|✕|\*|x|X)\s*(?:\d+|[一二两三四五六七八九十]+)\s*(?:份|桶金|桶|方|瓶|根|张|套|组)/.test(t)) return true;
    if (/[\u4e00-\u9fa5]{2,4}[，,、\s]*[男女][，,、\s]*[鼠牛虎兔龙龍蛇马馬羊猴鸡雞狗猪豬]/.test(t)) return true;
    if (/^(?:客户姓名|报单姓名|下单姓名|姓名|名字|人名|报单人|下单人)\s*[:：=]/.test(t)) return true;
    return false;
  }

  // 整行愿望（诚心祈愿,2027年家人平安健康,自己工作顺利…）：不是订单，
  // 不计项目也不报没认出。年份只是愿望年份，不是生日；健康/财运等是
  // 愿望词不是项目。带强项目+数量（祈愿化太岁3份）、项目在愿望前
  // （全家挂灯笼，祈愿…）、带真生日/姓名性别的行不是纯愿望，照常解析。
  function isWishLine(t) {
    t = (t || '').trim().replace(/^[🙏✨🌟💫•·\-—\s]+/, '');
    if (!t || hasDate(t)) return false;
    if (/(化太岁|消灾符|补财库|化凶星|健康符|健康卷|学业符|事业符|爱情符|开运门|踩小人|接贵人|至尊|一对一)/.test(t) &&
        /(?:\d+|[一二两三四五六七八九十]+)\s*(?:份|桶|张|套|根)/.test(t)) return false;
    // 扫出的全是平安/财运/健康这类愿望词项目且没写数量，才可能是愿望；
    // 真项目（化太岁/挂灯笼/健康蜡烛…）或写了数量的照常算订单
    var scanned = scanProjects(t);
    if (scanned.some(function (p) {
      return !/^(平安|财运|健康)$/.test(p.project) || p.qty !== 1;
    })) return false;
    if (/(?:平安|财运|財運|健康)\s*(?:\d+|[一二两三四五六七八九十]+)\s*(?:份|个|張|张|套|根)/.test(t)) return false;
    if (/^(?:诚心|虔诚|虔誠|真心|一心)?\s*(?:祈愿|祈願|愿望|願望|心愿|心願|许愿|許願|祈求|祝愿|祝福|愿|願)/.test(t)) return true;
    // 2027年财源广进 / 2027年一家人平安健康：年份+愿望成语不是订单不报
    if (/^\d{4}\s*年/.test(t) &&
        /(财源广进|財源廣進|平安|健康|顺利|顺遂|幸福|快乐|如意|吉祥|发财|爆棚|成功)/.test(t) &&
        !/(化太岁|消灾|补财库|化凶星|挂灯笼|健康蜡烛|头香|踩小人|接贵人|学业符|事业符)/.test(t)) return true;
    // 无标记愿望续行：2027年家人平安健康,自己工作顺利,财运爆棚
    // 多个愿望词连写、没姓名性别生肖，才当愿望；项目清单不吞防漏单
    var wishHits = (t.match(/平安|健康|顺利|順利|顺遂|财运|財運|幸福|快乐|快樂|安康|长寿|長壽|吉祥|如意|发财|發財|爆棚|成功|减肥|減肥/g) || []).length;
    if (wishHits >= 3 && !/[男女]/.test(t) &&
        !/[鼠牛虎兔龙龍蛇马馬羊猴鸡雞狗猪豬]\s*$/.test(t) &&
        (/^\d{4}\s*年/.test(t) || /[，,、；;]/.test(t))) return true;
    return false;
  }

  // 把一条消息正文拆成条目：项目行+人行合并，人后新项目行开新条目
  function splitEntries(body, report) {
    var rawLines = body.split('\n').map(function (x) { return x.trim(); });
    var entries = [], cur = null, afterWishLabel = false, blankBefore = false;
    function nextNonBlank(from) {
      for (var nb = from; nb < rawLines.length; nb++) {
        if (rawLines[nb]) return rawLines[nb];
      }
      return '';
    }
    function nextNonBlankIdx(from) {
      for (var nb = from; nb < rawLines.length; nb++) {
        if (rawLines[nb]) return nb;
      }
      return rawLines.length;
    }
    // 纯愿望成语一行（事事顺利/心想事成…）不是人名也不是项目；
    // 祈愿：标签后多行愿望同理丢弃，后面的项目行归上一人
    var WISH_IDIOM_RE = /(事事顺利|事事順利|心想事成|万事如意|萬事如意|吉祥如意|平安健康|健康平安|身体健康|身體健康|平安顺利|平安順利|财运亨通|財運亨通|事业顺利|事業順利|事业有成|事業有成|一切顺利|一切順利|诸事顺利|諸事順利|诸事顺遂|平安喜乐|平安喜樂|健康长寿|健康長壽|福星高照|岁岁平安|歲歲平安|年年有余|年年有餘|大吉大利|顺顺利利|順順利利|平平安安|健健康康|生意兴隆|生意興隆|财源广进|財源廣進|福寿安康|福壽安康|阖家幸福|闔家幸福|全家幸福|幸福安康|好运连连|好運連連|鸿运当头|鴻運當頭|恭喜发财|恭喜發財|平安顺遂|贵人相助|貴人相助|财路畅通|財路暢通|事业顺遂|事業順遂)/g;
    function isWishOnlyLine(line, allowBare) {
      if (hasDate(line)) return false;
      var rest = line.replace(WISH_IDIOM_RE, '')
        .replace(/^(?:祈愿|祈願|愿望|願望|心愿|心願|许愿|許願|祈求|祝愿|祝福|祝|愿)\s*[:：]?/, '')
        .replace(/[\s，。；;、,＋+➕:：!！~～]/g, '');
      if (rest === '') return true;
      return !!allowBare && /^(平安|健康|顺利|顺遂|幸福|快乐|安康)+$/.test(rest);
    }
    function dateCount(s) { var r = new RegExp(DATE_RE_SRC, 'g'); return (s.match(r) || []).length; }
    rawLines.forEach(function (line, idx) {
      if (!line) { blankBefore = true; return; }
      var hadBlank = blankBefore; blankBefore = false;
      // 波浪线/横线分隔：上一单结束，下一行另起一单
      if (/^[~～\-—=_*·.。\s]{3,}$/.test(line)) { cur = null; return; }
      // 这单修改一下/修改一下 单独一句是指令不是订单，不并进第一人
      if (/^(?:这单|這一單|这一单)?\s*(?:修改一下|改一下|修改|更正一下)[。！!]?$/.test(line)) return;
      // 学校行丢弃
      if (/^(?:学校名称|学校|學校|就读学校)\s*[:：]/.test(line)) return;
      var lineDate = hasDate(line), lineProj = scanProjects(line).length > 0;
      // 整行愿望不计不报（诚心祈愿,2027年…平安健康…）；后面续行同理
      if (isWishLine(line)) { afterWishLabel = true; return; }
      if (afterWishLabel && !lineDate && !/[男女]/.test(line) &&
          scanProjects(line).every(function (p) {
            return /^(平安|财运|健康)$/.test(p.project) && p.qty === 1;
          }) &&
          /(平安|健康|顺利|順利|财运|財運|幸福|快乐|快樂|安康|吉祥|如意|成功)/.test(line)) return;
      // 愿望/功德回向行不计：愿望：希望公司…/功德回向:…（带真项目数量的除外，
      // 全家挂灯笼，祈愿… 的挂灯笼在 mask 后仍是项目，保留）
      if (/^(?:愿望|願望|祈愿|祈願|心愿|心願|功德回向|回向)\s*[:：]/.test(line) && !lineProj) {
        afterWishLabel = true; return;
      }
      if (isWishOnlyLine(line, afterWishLabel)) return; // 愿望续行丢弃，不抢人名
      if (!/^(?:愿望|願望|祈愿|祈願|心愿|心願)\s*[:：]?\s*$/.test(line)) afterWishLabel = false;
      if (/^愿(?:\d{4}年|身体|平安|健康|财运|顺利|家人|全家)/.test(line) && !lineProj) return;
      if (!lineDate && /^(?:新岁)?平安[，,、\s]*(?:万事顺意|万事如意|顺顺利利|平平安安|健康快乐)?[。！!✨\s]*$/.test(line)) return;
      // 聊天问句（健康是清水吗/这个多少钱吗）：不是订单，整行丢弃不报错
      if (!lineDate && /[吗么][？?。]?$/.test(line)) return;
      // 闲聊/备注/汇总行整行丢弃（返图/转单/清水备注/贵人8消灾3汇总）
      // 但“消灾符，谢谢/麻烦了”这种项目行只带客套话，不能连项目一起丢
      var chatOnlyPolite = lineProj &&
        /(麻烦|麻煩|谢谢|謝謝|好的|收到|好嘞)/.test(line) &&
        !/(返图|返圖|转单|轉單|已转|清水|没有生日|沒有生日|写地址|寫地址|安排|anpai|转了|轉了|写好了|來不及|来不及|你们返|你們返|@)/.test(line);
      if ((isChatLine(line) || isSummaryLine(line)) && !chatOnlyPolite &&
          !/^全家共用：/.test(line) &&
          !/删.*重复|重复.*删/.test(line)) {
        // 带姓名性别生肖/生日样的行被当闲聊丢掉会差钱，报出来核对不静默
        if (report && !isSummaryLine(line) && looksLikeOrderLine(line) &&
            (/[男女]/.test(line) || /\d{4}\s*年/.test(line)) &&
            !/(多少钱|请问|统计|算一下)/.test(line)) {
          report.unrecognized.push(line + '（没认出，请核对）');
        }
        return;
      }
      // 无生日只有地址的单保留：姓名+性别/生肖+地址
      var lineAddrPerson = !lineDate &&
        /^[\u4e00-\u9fa5]{2,4}[，,、\s]*[男女][，,、\s]*[鼠牛虎兔龙龍蛇马馬羊猴鸡雞狗猪豬]?[，,、\s]/.test(line) &&
        /(省|市|区|县|乡|镇|村|路|街|号)/.test(line);
      // 地址/电话行忽略，但同行带项目或生日的是订单，不能整行吞掉
      if (isAddressLine(line) && !lineDate && !lineProj && !lineAddrPerson &&
          !explicitNames(line).length) return;
      // 取消/改单行要跟上一条绑在一起判断，不能当聊天行丢掉
      var lineCancelChange = CANCEL_RE.test(line) || CHANGE_RE.test(line);
      // 有人名没项目（姓名+性别/生肖，没生日没项目）也要收进来，
      // 后面跟的生日/项目行归这一人（姓名含健康等项目字也认）
      var linePersonOnly = !lineDate && isPersonOnlyLine(line);
      // 性别/生肖/出生时间单独一行，归上一人
      var lineAttrOnly = isAttrOnlyLine(line);
      // 捐香油瓶数多人一行：王小芳2瓶 张小明2瓶… 项目在下一行，先收进来
      var lineOilList = /(?:[\u4e00-\u9fa5]{2,4}\s*(?:\d+|[一二两三四五六七八九十]+)\s*瓶\s*){2,}/.test(line);
      var nextNb = nextNonBlank(idx + 1);
      var keep = isQtyLeadLine(line) || lineDate || lineProj || lineOilList || /姓名|名字/.test(line) || lineCancelChange || linePersonOnly || lineAttrOnly || lineAddrPerson ||
        explicitNames(line).length > 0 ||
        /删.*重复|重复.*删/.test(line) ||
        (isPureNameLine(line) && ((cur && scanProjects(cur).length > 0) ||
          (nextNb && (hasDate(nextNb) || scanProjects(nextNb).length > 0 ||
           isAttrOnlyLine(nextNb) || isFragmentLine(nextNb)))));
      if (!keep) {
        // 有订单特征却没被收进条目的行，报出来让用户核对，绝不静默丢单
        if (report && looksLikeOrderLine(line) &&
            !/(多少钱|统计|算一下|拿纸|来了|发给|谢谢|好的|收到|请问)/.test(line)) {
          report.unrecognized.push(line + '（没认出，请核对）');
        }
        return; // 招呼行等忽略
      }
      var startNew = /^全家共用：/.test(line) || /删.*重复|重复.*删/.test(line) ||
        !!(cur && /^全家共用：/.test(cur)); // 共用标记后的人另起一条，不并进标记
      // “都是化太岁”单独成条，后面的人另起条目（跨消息时也能补前面无项目的人）
      if (cur && /^(都是|全部都是|全部|每人都是|个个都是|都)\s*/.test(cur) &&
          scanProjects(cur).length && !hasDate(cur) && lineDate) startNew = true;
      else if (cur && (dateCount(cur) > 0 || explicitNames(cur).length ||
          /(?:^|\n)\s*(?:姓名|名字)\s*[:：=]?\s*\S+/.test(cur))) {
        var couplePending = /(夫妻|一对一)/.test(cur) && /桶/.test(cur) && dateCount(cur) < 2;
        // 一组项目行下面跟多个人：后面的人行没有自己的项目时，共享这一组项目
        var curProjects = scanProjects(cur);
        var firstDate = cur.search(new RegExp(DATE_RE_SRC));
        // 人行尾 ✖️三桶金 扫出的裸桶不是自带新项目，仍共享前面项目头
        var lineTailBucketOnly = lineProj &&
          /(?:✖️|✖|×|✕|\*|x|X)\s*(?:\d+|[一二两三四五六七八九十]+)\s*桶金?/.test(line) &&
          scanProjects(line).every(function (x) { return x.bareBucket; });
        var groupShared = lineDate && (!lineProj || lineTailBucketOnly) &&
          curProjects.length > 0 && curProjects[0].index < firstDate;
        // 姓名单独一行/姓名+性别行：开启新的一单，后续生日/项目行归入这一单
        // 纯项目行（化太岁等2-4字）不是姓名行，不能当新单人名
        var lineNameOnly = isPureNameLine(line) || linePersonOnly ||
          /^(?:客户姓名|报单姓名|下单姓名|姓名|名字|人名|报单人|下单人)\s*[:：=]?\s*\S+/.test(line) ||
          (/^[\u4e00-\u9fa5]{2,4}[，,、\s]*[男女]/.test(line) && /(省|市|区|县|乡|镇|村|路|街|号)/.test(line) && !lineDate);
        // 生日行没带姓名（出生年月日：…/日期+属相+项目）：归入上一单，不单独报错。
        // 带姓名的日期行（李小红 女 1989年6月27 蛇）是新的一人，绝不并进上一单串人
        var lineDateNoName = lineDate &&
          !findPersons(line, scanProjects(line)).length &&
          !findNameNoDate(line, scanProjects(line)).length &&
          !explicitNames(line).length &&
          !/^[\u4e00-\u9fa5]{2,4}[\s，,、（(]/.test(line) &&
          !/^姓名/.test(line);
        // 纯项目行（开运门+化太岁+…）：归入上一单；只有当上一单已有项目、
        // 且后面跟着带姓名的人行时，才当作下一组人的项目组头另起一条
        var lineProjects = scanProjects(line);
        var lineProjectOnly = lineProj && !lineDate &&
          !findNameNoDate(line, lineProjects).length &&
          // 18神符/桶这类数量口径待确认的特殊行不合并，仍单独报核对
          lineProjects.every(function (p) { return !/神符$/.test(p.project); });
        var lineAllSame = /^(都是|全部都是|全部|每人都是|个个都是|都)\s*/.test(line) && lineProj;
        var nextLine = nextNonBlank(idx + 1);
        var nextIsPerson = hasDate(nextLine) &&
          (findPersons(nextLine, scanProjects(nextLine)).length > 0 ||
           findNameNoDate(nextLine, scanProjects(nextLine)).length > 0 ||
           /^[\u4e00-\u9fa5]{2,4}[\s，,、（(]/.test(nextLine));
        // 项目行后面是标签姓名（化太岁+踩小人…\n姓名：张小明）：项目是这一人的，
        // 另起一单，绝不并进上一人（补财库3桶一人/4桶另一人也不误报冲突）
        var nextIsLabelPerson =
          /^(?:客户姓名|报单姓名|下单姓名|姓名|名字|人名|报单人|下单人)\s*[:：=]?\s*\S+/.test(nextLine);
        // 项目行后面的人自己没带项目时，项目行才是他们的组头；
        // 后面的人自带项目（如事业，象神夹在两单之间），项目行归上一人
        var nextNextLine = nextNonBlank(nextNonBlankIdx(idx + 1) + 1);
        // 下一标签人自己块尾带项目时，中间的项目行是上一人的（项目在标签人后面），
        // 不是下一人的组头；往前后找：前一人没项目归前，前一人有项目也归前补项目
        var nextLabelOwnProj = false;
        if (nextIsLabelPerson) {
          for (var li = idx + 2; li < Math.min(rawLines.length, idx + 10); li++) {
            if (/^(?:客户姓名|报单姓名|下单姓名|姓名|名字|人名|报单人|下单人)\s*[:：=]?\s*\S+/.test(rawLines[li]) ||
                /^[~～\-—=_*·.。\s]{3,}$/.test(rawLines[li])) break;
            // 标签块属性行继续往下看；块尾第一行非属性行是项目才是他自己的，
            // 是愿望/闲聊就停（后面再远的项目是别人的，不能串）
            if (/^(?:性别|生肖|属相|年龄|生日|出生|阳历|阴历|农历|阳生历)/.test(rawLines[li]) ||
                isAttrOnlyLine(rawLines[li])) continue;
            if (scanProjects(rawLines[li]).length && !hasDate(rawLines[li]) &&
                !/^(?:再加|加一个|全家|都是|全部|每人)/.test(rawLines[li])) {
              // 项目行后面紧跟标签姓名：那是再下一人的组头，不是这一标签人的块尾项目
              var afterProj = rawLines[li + 1] || '';
              nextLabelOwnProj = !/^(?:客户姓名|报单姓名|下单姓名|姓名|名字|人名|报单人|下单人)\s*[:：=]?\s*\S+/.test(afterProj);
            }
            break;
          }
        }
        var nextIsPersonNoProj =
          (nextIsLabelPerson && !nextLabelOwnProj) ||
          (nextIsPerson && scanProjects(nextLine).length === 0 &&
           scanProjects(nextNextLine).length === 0) ||
          ((isPersonOnlyLine(nextLine) || isPureNameLine(nextLine)) &&
           hasDate(nextNextLine) && scanProjects(nextNextLine).length === 0);
        // 编号多人列表后面跟共享项目/愿望行：前面多个人都没项目时单独成条，
        // 由 parseOrders 分配给前面所有人（只有一个人时仍归入上一单）
        var sharedContext = /修改一下|这单修改/.test(rawLines[0] || '') ||
          /捐大米|捐香油|全家|每人/.test(line);
        var prevNoProj = entries.filter(function (e) {
          return hasDate(e) && scanProjects(e).length === 0 &&
            (sharedContext ||
             /^\s*(?:\d+\s*[、.)）:]|[①-⑳❶-❿➀-➉]|\d\uFE0F?\u20E3)/.test(e));
        }).length;
        var lineSharedAfter = lineProj && !lineDate && !lineCancelChange &&
          prevNoProj >= 2 && !nextIsPerson &&
          !/(?:^|\n)\s*(?:姓名|名字)\s*[:：=]/.test(cur);
        if (/^全家共用：/.test(line)) startNew = true; // 家庭共用标记单独成条结算
        else if (/删.*重复|重复.*删/.test(line)) startNew = true;
        else if (lineAttrOnly) startNew = false; // 性别/生肖/时间行归上一人
        else if (lineCancelChange && !lineDate) startNew = false; // 无生日的取消/改单行是对上一条说的
        else if (lineAllSame) startNew = true; // “都是化太岁”单独成条，分配给前面所有人
        else if (lineSharedAfter) startNew = true;
        else if (lineNameOnly) startNew = true;
        else if (lineDateNoName && !couplePending) startNew = false;
        // 夫妻合单在两人后面（张三\n李四\n夫妻至尊18桶一对一补财库/夫妻同补财库6桶）：
        // 第二人不另起条目，两人+合单行同一条，合单只算一次且姓名合并
        else if (lineDate && /夫妻/.test(nextLine) && /桶/.test(nextLine) &&
            scanProjects(nextLine).some(function (x) { return x.couple; })) startNew = false;
        else if (lineDate && !couplePending && !groupShared) startNew = true;
        else if (lineProjectOnly) startNew = !/^[+＋➕]/.test(line) &&
          curProjects.length > 0 &&
          (nextIsPersonNoProj || (hadBlank && (nextIsPerson || nextIsLabelPerson)));
          // 上一人已有项目时，项目+标签姓名才是下一单组头；
          // 上一人还没项目时项目归上一人（李小红…\n至尊版头香一组\n姓名：王小芳）
          // “+健康符➕补财库三桶金”是上一人续行；项目+标签姓名是下一单组头
        else if (lineProj && !lineDate) startNew = true;
      }
      if (!cur || startNew) { cur = line; entries.push(cur); }
      else { cur += '\n' + line; entries[entries.length - 1] = cur; }
    });
    return entries;
  }

  // 没写生日时找姓名：遮掉项目和杂词，剩下的2-4字中文串当姓名
  function findNameNoDate(text, projects) {
    var explicit = explicitNames(text);
    if (explicit.length) return explicit;
    var masked = text.split('');
    function mask(a, b) { for (var i = a; i < b && i < masked.length; i++) masked[i] = ' '; }
    (projects || []).forEach(function (p) { mask(p.index, p.end); });
    var noise = [
      /(?:客户姓名|报单姓名|下单姓名|姓名|名字|人名|报单人|下单人|项目|愿望|祈愿|性别|生肖|属相|年龄)\s*[:：=]?/g, /阳生历日|阳生历|阴历农历/g, /出生年月日\s*[:：]?/g, /出生日期\s*[:：]?/g, /年月日/g, /生日\s*[:：]?/g, /时间\s*[:：]?\s*\d{1,2}[:：]\d{2}/g, /(?:属相|屬相)\s*[:：]?/g, /[属屬][鼠牛虎兔龙龍蛇马馬羊猴鸡雞狗猪豬]/g,
      /先生|女士|老板|老师|师傅|姐姐|哥哥|弟弟|妹妹/g,
      /愿身体健康|愿平安|身体健康|财运亨通|平安顺利|事事顺利|心想事成|万事如意|吉祥如意|平安健康|健康平安|事业顺利|一切顺利|诸事顺利/g,
      /(?:农历|阴历|旧历|農曆|陰曆|舊曆)?\s*[:：]?\s*\d{4}年\s*(?:闰|閏)?(?:正|冬|腊|臘|[一二三四五六七八九十]+)月\s*(?:初(?:[一二三四五六七八九十]|\d{1,2})|廿[一二三四五六七八九]?|卅[一二三四五六七八九]?|[一二三四五六七八九十]+)[日号]?/g,
      // 项目修饰/地点/愿望词不当姓名：至尊版头香/皇恩寺捐大米/祈愿…平安顺遂/一定是实际的阳历
      /至尊版|至尊|皇恩寺|清水寺|清水|寺庙|大号|中号|小号|厘米|一定是|实际的|平安顺遂|顺遂|祈愿|愿望|功德回向|回向|全家|家人|弟子|信女|善信|拜象神|贡品|悄悄话|小老鼠|花环/g,
      /阿赞[^\s，,。＋+]{1,6}/g, /阳历|阴历|农历|新历|旧历|男孩|女孩|小孩|夫妻|一对一/g,
      /(?:✖️|✖|×|✕|\*|x|X)\s*(?:\d+|[一二两三四五六七八九十百]+)\s*(?:份|瓶|桶金|桶|方|个|单|张)?/g,
      /[子丑寅卯辰巳午未申酉戌亥]时|吉时|时辰/g,
      new RegExp('[' + ZODIAC + '龍馬雞豬]', 'g'), /[男女]/g,
      /取消|暂缓|暫緩|先别做|先別做|先别打|先別打|先不做|先不要|暂停|暫停|不要了|不做了|不用了|不用做|作废|作廢|退单|退單|改单|改單|修改|更正|改成|改为|改為|换成|換成|每人|每位|一共|总共|合計|合计|1[3-9]\d{9}/g,
      /和|与|與|及|都/g,
      // 地址串遮掉，只留姓名（无生日写地址的单）
      /[\u4e00-\u9fa5]{0,30}?(?:省|自治区|市|区|县|乡|镇|村|路|街|小区|单元|楼|号)[\u4e00-\u9fa5\d]{0,30}/g,
      /\d+/g,
      new RegExp(LEX_ALT, 'g'), /(?:贵人|貴人)|桶金/g,
      /(?:\d+|[一二两三四五六七八九十]+)\s*方/g, /双份|雙份|单份|單份/g
    ];
    noise.forEach(function (r) {
      var mm, src = masked.join('');
      while ((mm = r.exec(src))) mask(mm.index, mm.index + mm[0].length);
    });
    var runs = [], rr = /[\u4e00-\u9fa5]{2,4}/g, rm, clean = masked.join('');
    while ((rm = rr.exec(clean))) {
      if (isSuspiciousName(rm[0])) continue; // 疑似项目/愿望词不硬认，提示核对
      if (/(这个|多少|钱|怎么|吗|请问|谢谢|好的|收到|麻烦|帮我|一下|全家|家人|孩子|老人|合单|订单|地址|电话|收货|来了|发给|统计|数量|算一下|拿纸)/.test(rm[0])) continue;
      runs.push({ name: rm[0], index: rm.index, end: rm.index + rm[0].length });
    }
    return runs;
  }

  // 防错校验（简印打单 order_warnings 移植）：敏感字、生僻/繁体字、
  // 农历日期不存在，只提醒核对，不拦截、不删字、不改记录
  var SENSITIVE = ['死亡','病死','绝症','癌症','血光之灾','血光','丧事','出丧','灾难',
    '祸害','破产','离婚','穷困','贫穷','瘫痪','自杀','跳楼','车祸','横死','夭折','流产','坐牢','入狱'];
  var SENSITIVE_OK = ['不死心','死心塌地','亡羊补牢','丧气','祛病','治病','病好','无病',
    '没病','负债清零','债务清零','消灾','化灾','避祸','脱贫','不穷','消灾符'];
  var RARE_TRAD = '龘麤鱻灥靐齉齾爩麣讟钃鸜麷體國萬歲壽禱靈寶發財運門開關閉點燈燭籤蔔龜龍鳳鶴鷹鵬鯉鱸鱗鱷';
  // 警告前缀用人名，不用项目行（化双太岁×2 不是姓名，报出来像把项目当人）
  function warningName(entry) {
    var ex = explicitNames(entry);
    if (ex.length) return ex[0].name;
    var persons = findPersons(entry, scanProjects(entry));
    if (persons.length) return persons[0].name;
    var first = entry.split('\n')[0].trim();
    var projs = scanProjects(first);
    if (projs.length && !hasDate(first)) {
      var rest = first;
      projs.slice().reverse().forEach(function (x) {
        rest = rest.slice(0, x.index) + rest.slice(x.end);
      });
      if (!/[\u4e00-\u9fa5]{2,}/.test(rest.replace(/[0-9一二两三四五六七八九十份张套组桶根+＋➕×xX*\s]/g, ''))) {
        var nd = findNameNoDate(entry, scanProjects(entry));
        if (nd.length) return nd[0].name;
        return first;
      }
    }
    return first;
  }
  function validateEntry(entry, report) {
    if (!report) return;
    var first = warningName(entry);
    // 多个人合在一条目里时，警告归日期所在的那个人，不全记第一个人名下
    var segPersons = explicitNames(entry).concat(findPersons(entry, scanProjects(entry)));
    segPersons.sort(function (a, b) { return a.index - b.index; });
    segPersons = segPersons.filter(function (x, i) {
      return !segPersons.slice(0, i).some(function (y) {
        return y.name === x.name && Math.abs(y.index - x.index) < 8;
      });
    });
    function personFor(pos) {
      var chosen = null;
      segPersons.forEach(function (x) { if (x.index <= pos) chosen = x; });
      return chosen ? chosen.name : (segPersons[0] ? segPersons[0].name : first);
    }
    var zodiacChecks = [];
    var allBirthDates = [];
    var sensText = entry;
    SENSITIVE_OK.forEach(function (ok) { sensText = sensText.split(ok).join(''); });
    SENSITIVE.forEach(function (w) {
      if (sensText.indexOf(w) >= 0) {
        report.unrecognized.push(first + '（正文里有「' + w + '」，看一眼要不要改）');
      }
    });
    var rare = [];
    for (var ri = 0; ri < entry.length; ri++) {
      if (RARE_TRAD.indexOf(entry[ri]) >= 0 && rare.indexOf(entry[ri]) < 0) rare.push(entry[ri]);
    }
    if (rare.length) {
      report.unrecognized.push(first + '（有生僻/繁体字「' + rare.join('') + '」，请核对）');
    }
    // 农历中文日期：月份/日子不存在提醒；农历年份属相直接核对
    var lunarM = entry.match(/(?:农历|阴历|旧历|農曆|陰曆|舊曆)\s*(\d{4})年\s*(?:闰|閏)?(正|冬|腊|臘|[一二三四五六七八九十]+)月\s*(初(?:[一二三四五六七八九十]|\d{1,2})|廿[一二三四五六七八九]?|卅[一二三四五六七八九]?|[一二三四五六七八九十]+)[日号]?/);
    if (lunarM) {
      var lMon = { '正':1,'冬':11,'腊':12,'臘':12 }[lunarM[2]] || cnNumber(lunarM[2]);
      var lDayRaw = lunarM[3];
      var lDay = lDayRaw.indexOf('初') === 0 ? cnNumber(lDayRaw.slice(1))
        : lDayRaw.indexOf('廿') === 0 ? 20 + (cnNumber(lDayRaw.slice(1)) || 0)
        : lDayRaw.indexOf('卅') === 0 ? 30 + (cnNumber(lDayRaw.slice(1)) || 0)
        : cnNumber(lDayRaw);
      if (!lMon || lMon < 1 || lMon > 12 || !lDay || lDay < 1 || lDay > 30) {
        report.unrecognized.push(first + '（农历日期不对，请核对）');
      }
      var lz = entry.match(/(?:属相|屬相|生肖)\s*[:：=]?\s*([鼠牛虎兔龙龍蛇马馬羊猴鸡雞狗猪豬])|[属屬]([鼠牛虎兔龙龍蛇马馬羊猴鸡雞狗猪豬])/);
      if (lz) {
        var tradZ2 = { '龍':'龙','馬':'马','雞':'鸡','豬':'猪' };
        var lzz = tradZ2[lz[1] || lz[2]] || (lz[1] || lz[2]);
        zodiacChecks.push({ person: personFor(lunarM.index), z: lzz,
          y: +lunarM[1], mo: lMon || 6, lunar: true });
      }
    }
    var re = /(\d{4})\s*年\s*(\d)\s*(\d)?\s*月\s*(\d)\s*(\d)?\s*[日号]?|(\d{2})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]|(\d{1,2})\s*号\s*(\d{1,2})\s*月\s*(\d{4})\s*年|(\d{4})\s*[-.\/]\s*(\d{1,2})\s*[-.\/]\s*(\d{1,2})|(\d{4})\.(\d{2})(\d{2})/g;
    var dates = [], m;
    while ((m = re.exec(entry))) {
      var y, mo, d;
      if (m[1]) { y = +m[1]; mo = +(m[2] + (m[3] || '')); d = +(m[4] + (m[5] || '')); }
      else if (m[6]) { y = 1900 + (+m[6]); if (y < 1930) y += 100; mo = +m[7]; d = +m[8]; }
      else if (m[9]) { d = +m[9]; mo = +m[10]; y = +m[11]; }
      else if (m[12]) { y = +m[12]; mo = +m[13]; d = +m[14]; }
      else { y = +m[15]; mo = +m[16]; d = +m[17]; }
      dates.push({ y: y, mo: mo, d: d, index: m.index, end: m.index + m[0].length });
    }
    var tradZ = { '龍': '龙', '馬': '马', '雞': '鸡', '豬': '猪' };
    dates.forEach(function (dt, i) {
      var leap = (dt.y % 4 === 0 && dt.y % 100 !== 0) || dt.y % 400 === 0;
      var dim = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][dt.mo - 1];
      var todayDt = new Date(); todayDt.setHours(23, 59, 59, 999);
      var dateCtx = entry.slice(Math.max(0, dt.index - 12), dt.end + 8);
      var isBirthDate = /(生日|出生|阳生历|阴历|农历|属相|生肖)/.test(dateCtx) ||
        dt.y > todayDt.getFullYear() + 1; // 2990年这种明显写错的年份照样提醒
      if (dt.y < 1900 || dt.mo < 1 || dt.mo > 12 || dt.d < 1 || dt.d > dim ||
          (new Date(dt.y, dt.mo - 1, dt.d) > todayDt && isBirthDate &&
           !/(预产|宝宝|孩子|小孩)/.test(dateCtx))) {
        // 做单日期/祈福日期在未来不是生日错误，不误报
        if (dt.mo >= 1 && dt.mo <= 12 && dt.d >= 1 && dt.d <= dim && dt.y >= 1900 &&
            new Date(dt.y, dt.mo - 1, dt.d) > todayDt && !isBirthDate) return;
        report.unrecognized.push(personFor(dt.index) + '（日期不对，请核对）');
        return;
      }
      if (new Date(dt.y, dt.mo - 1, dt.d) > todayDt && !isBirthDate) return;
      var lbStart = entry.lastIndexOf('\n', dt.index) + 1;
      var lb = entry.slice(lbStart, dt.index);
      dt.lunar = Math.max(lb.lastIndexOf('阴历'), lb.lastIndexOf('农历'), lb.lastIndexOf('旧历'),
        lb.lastIndexOf('陰曆'), lb.lastIndexOf('農曆')) >
        Math.max(lb.lastIndexOf('阳历'), lb.lastIndexOf('陽曆'), lb.lastIndexOf('新历'));
      allBirthDates.push(dt);
      var winStart = i > 0 ? dates[i - 1].end : Math.max(0, dt.index - 30);
      var winEnd = i + 1 < dates.length ? dates[i + 1].index : Math.min(entry.length, dt.end + 20);
      // 属相只在生日所在行内找：共享项目/愿望行、多人列表不跨行串到别人属相；
      // 姓名行在上一行（张小明 男 属马 / 生日行）或生肖行在下一行时，
      // 这两行已合并为同一人，属相一并核对
      var lineStart = entry.lastIndexOf('\n', dt.index) + 1;
      var lineEnd = entry.indexOf('\n', dt.end);
      if (lineEnd < 0) lineEnd = entry.length;
      winStart = Math.max(winStart, lineStart);
      winEnd = Math.min(winEnd, lineEnd);
      // 标签格式属相在日期前几行（姓名：/属相：狗/性别：女/阴历…日期：）：
      // 往前收最多3行属性/标签行核对，不跨带日期的行串到别人
      var scanStart = lineStart;
      for (var pl = 0; pl < 3 && scanStart > 0; pl++) {
        var prevLineStart = entry.lastIndexOf('\n', scanStart - 2) + 1;
        var prevLine = entry.slice(prevLineStart, scanStart - 1);
        if (hasDate(prevLine)) break;
        if (isPersonOnlyLine(prevLine) || isAttrOnlyLine(prevLine) ||
            /^(?:姓名|性别|生肖|属相|屬相|年龄)\s*[:：=]/.test(prevLine.trim())) {
          winStart = Math.max(dates[i - 1] ? dates[i - 1].end : 0, prevLineStart);
          scanStart = prevLineStart;
        } else break;
      }
      if (lineEnd < entry.length) {
        var nextLineEnd = entry.indexOf('\n', lineEnd + 1);
        if (nextLineEnd < 0) nextLineEnd = entry.length;
        var nextLine = entry.slice(lineEnd + 1, nextLineEnd);
        if (isAttrOnlyLine(nextLine)) {
          winEnd = Math.min(dates[i + 1] ? dates[i + 1].index : entry.length, nextLineEnd);
        }
      }
      var win = entry.slice(winStart, winEnd);
      // 取离生日最近的属相，多人同条时不串到别人身上
      var tokens = [], tm;
      var tre = /(?:属相|屬相|生肖)\s*[:：=]?\s*([鼠牛虎兔龙龍蛇马馬羊猴鸡雞狗猪豬])|[属屬]([鼠牛虎兔龙龍蛇马馬羊猴鸡雞狗猪豬])|[，,、\s:：]([鼠牛虎兔龙龍蛇马馬羊猴鸡雞狗猪豬])(?=[，,、\s。]|$)/g;
      while ((tm = tre.exec(win))) {
        var pos = winStart + tm.index;
        var dist = pos + tm[0].length <= dt.index ? dt.index - (pos + tm[0].length)
          : (pos >= dt.end ? pos - dt.end : 0);
        tokens.push({ z: tm[1] || tm[2] || tm[3], dist: dist });
      }
      if (!tokens.length) return;
      tokens.sort(function (a, b) { return a.dist - b.dist; });
      var z = tradZ[tokens[0].z] || tokens[0].z;
      // 阴历口径：日期同行标了阴历/农历（且不是阳历行）才算阴历日期
      var lineBefore = entry.slice(lineStart, dt.index);
      var lunarAt = Math.max(lineBefore.lastIndexOf('阴历'), lineBefore.lastIndexOf('农历'),
        lineBefore.lastIndexOf('旧历'), lineBefore.lastIndexOf('陰曆'), lineBefore.lastIndexOf('農曆'));
      var solarAt = Math.max(lineBefore.lastIndexOf('阳历'), lineBefore.lastIndexOf('陽曆'),
        lineBefore.lastIndexOf('新历'));
      zodiacChecks.push({ person: personFor(dt.index), z: z, y: dt.y, mo: dt.mo,
        lunar: lunarAt >= 0 && lunarAt > solarAt });
    });
    // 阴历+阳历双日期是同一次出生：任一日期的年份属相和写的对上就不报；
    // 年初生日属相可能按上一年算（春节前后），也不误报。都对不上才提醒，
    // 且每人只提醒一次，名字归对人。
    var zByPerson = Object.create(null);
    zodiacChecks.forEach(function (c) {
      (zByPerson[c.person] = zByPerson[c.person] || []).push(c);
    });
    Object.keys(zByPerson).forEach(function (person) {
      var checks = zByPerson[person].slice();
      var stated = checks[0].z;
      // 双日期里阳历行离属相行远、没收到 token：同一人的其它生日日期
      // 一并比对，任一对上就不报
      allBirthDates.forEach(function (dt) {
        if (personFor(dt.index) === person) {
          checks.push({ person: person, z: stated, y: dt.y, mo: dt.mo, lunar: dt.lunar });
        }
      });
      var ok = checks.some(function (c) {
        var expected = ZODIAC[((c.y - 4) % 12 + 12) % 12];
        var prevYear = ZODIAC[((c.y - 5) % 12 + 12) % 12];
        var nextYear = ZODIAC[((c.y - 3) % 12 + 12) % 12];
        // 阴历冬月/腊月已跨到阳历下一年，按阳历年写属相（腊月属下一年）也对
        return stated === expected || (c.mo <= 2 && stated === prevYear) ||
          (c.lunar && c.mo >= 11 && stated === nextYear);
      });
      if (!ok) {
        report.unrecognized.push(person + '（属相和生日对不上，请核对）');
      }
    });
  }

  // 取消/暂缓/先别做的不算；改单只算改后的。返回过滤后的项目列表。
  function applyCancelChange(entry, projects) {
    if (!projects.length) return projects;
    var CANCEL_WORDS = '(取消|暂缓|暫緩|先别做|先別做|先别打|先別打|先不做|先不要|暂停|暫停|不要了|不做了|不用了|不用做|作废|作廢|退单|退單)';
    // 整单取消：这单/订单/全部/都 + 取消类词，或单独一行取消；
    // 但后面跟了改单新项目（这单取消，改消灾符）时不整单作废，交给下面逐项判断
    var wholeCancel = new RegExp('(这单|這一單|这一单|订单|訂單|全部|整单|整單|都)[^，。；;\\n]{0,8}?' + CANCEL_WORDS).test(entry) ||
      new RegExp('(^|\\n)\\s*' + CANCEL_WORDS + '[。！!]?\\s*($|\\n)').test(entry);
    if (wholeCancel) {
      var cm0 = entry.match(CHANGE_RE);
      var hasNewAfterChange = cm0 && projects.some(function (p) { return p.index > cm0.index; });
      if (!hasNewAfterChange) return [];
    }
    var result = projects.map(function (p) {
      var c = {}; for (var k in p) c[k] = p[k]; return c;
    });
    // 改单（可多次）：改单/修改/更正 后面的项目替换前面的全部；A改B 只替换紧挨着的 A。
    // 化太岁改消灾符改健康符 -> 只剩健康符
    var changeRe = new RegExp(CHANGE_RE.source, 'g'), cm;
    while ((cm = changeRe.exec(entry))) {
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
        // 只改数量：化太岁2份改3份 / 化太岁改成3份 / 化太岁2份改成3（无单位）
        var tail = entry.slice(cm.index);
        var qm = tail.match(new RegExp('(' + NUM + ')\\s*(份|桶金|桶|瓶|盏|盞|场|場|条|條|根|组|支|套|张)')) ||
          tail.match(new RegExp('(?:改成|改为|改為|改到|改)\\s*(' + NUM + ')(?![\\d年月日号岁])'));
        if (qm) {
          var target = before[before.length - 1];
          var nq = cnNumber(qm[1]);
          if (nq != null && nq > 0) target.qty = nq;
        }
      }
    }
    // 取消后重选：化太岁，取消化太岁，化太岁 -> 取消删掉前面那份，
    // 后面重选的照算，只剩1份（不是2份）。取消词紧贴项目且前面
    // 有同项目时，前面那份和取消提及本身都不算。
    var removedIdx = {};
    result.forEach(function (p, pi) {
      var segStart0 = Math.max(entry.lastIndexOf('，', p.index),
        entry.lastIndexOf(',', p.index), entry.lastIndexOf('；', p.index),
        entry.lastIndexOf(';', p.index), entry.lastIndexOf('。', p.index),
        entry.lastIndexOf('\n', p.index)) + 1;
      if (!/(取消|不要了|不要|不用了|不用|退掉|暂缓)\s*$/
          .test(entry.slice(segStart0, p.index))) return;
      for (var qi = pi - 1; qi >= 0; qi--) {
        if (removedIdx[qi] || result[qi].project !== p.project) continue;
        // 长词优先：八方贵人不要贵人只删单独贵人，不取消八方贵人
        if (/方/.test(entry.slice(result[qi].index, result[qi].end)) &&
            !/方/.test(entry.slice(p.index, p.end))) continue;
        removedIdx[qi] = 1; removedIdx[pi] = 1; break;
      }
    });
    var cancelReselect = Object.keys(removedIdx).length > 0;
    result = result.filter(function (p, pi) { return !removedIdx[pi]; });
    // 整条只有一个项目且出现取消类词（如句尾“暂缓”）：这个项目不算；
    // 但取消在前、改单在后引入的新项目（取消化太岁，改消灾符）要保留
    if (result.length === 1 && CANCEL_RE.test(entry) && !cancelReselect) {
      var only = result[0];
      var changeBefore = null, cre = new RegExp(CHANGE_RE.source, 'g'), ccm;
      while ((ccm = cre.exec(entry))) if (ccm.index < only.index) changeBefore = ccm;
      var cancelAfterChange = changeBefore &&
        CANCEL_RE.test(entry.slice(changeBefore.index));
      if (!changeBefore || cancelAfterChange) return [];
    }
    // 单个项目取消：取消词在项目所在分段里，且不是冲着同段另一个项目去的
    // （不要化太岁要消灾符：只取消化太岁；化太岁暂缓，消灾符：只取消化太岁）
    var segCancelRe = new RegExp(CANCEL_WORDS + '|不要(?![忘漏错])|不用(?![忘])|别做|先别', 'g');
    result = result.filter(function (p) {
      var segStart = Math.max(entry.lastIndexOf('，', p.index), entry.lastIndexOf(',', p.index),
        entry.lastIndexOf('；', p.index), entry.lastIndexOf(';', p.index),
        entry.lastIndexOf('。', p.index), entry.lastIndexOf('\n', p.index)) + 1;
      var ends = ['，', ',', '；', ';', '。', '\n'].map(function (c) {
        var i = entry.indexOf(c, p.end); return i < 0 ? entry.length : i;
      });
      var segEnd = Math.min.apply(null, ends);
      var seg = entry.slice(segStart, segEnd);
      var relStart = p.index - segStart, relEnd = p.end - segStart;
      var mm;
      segCancelRe.lastIndex = 0;
      while ((mm = segCancelRe.exec(seg))) {
        // 不要X冲着后面紧贴的X去，不取消前面项目：
        // 八方贵人不要贵人只删单独的贵人，八方贵人8份保留
        if ((mm[0] === '不要' || mm[0] === '不用' || mm[0] === '别做' ||
             mm[0] === '先别') && mm.index >= relEnd) {
          var negTarget = projects.some(function (q) {
            var qi2 = q.index - segStart;
            return qi2 >= mm.index + mm[0].length &&
              qi2 <= mm.index + mm[0].length + 1;
          });
          if (negTarget) continue;
        }
        if (mm.index >= relStart) return false; // 取消词在项目处/之后
        // 取消词在项目之前：中间没有别的项目，才是冲这个项目来的
        var between = projects.some(function (q) {
          return q.index - segStart > mm.index && q.end - segStart <= relStart;
        });
        if (!between) return false;
      }
      return true;
    });
    return result;
  }

  // 纯项目条目（消灾符/至尊补财库×3桶/化凶星+消灾符）：没有姓名日期，
  // 必须归同客户最近一个人（前一个，或等后一个），绝不单独生成无名条。
  // 18神符这类数量口径待确认的仍单独报核对，不走这里。
  function pureProjectsOf(entry) {
    var t = (entry || '').trim();
    if (!t || hasDate(t)) return null;
    if (/^(都是|全部都是|全部|每人都是|个个都是|都)\s*/.test(t)) return null;
    if (CANCEL_RE.test(t) || CHANGE_RE.test(t)) return null;
    if (isSummaryLine(t)) return null;
    var projects = applyCancelChange(entry, scanProjects(entry));
    if (!projects.length) return null;
    if (projects.some(function (p) { return /神符$/.test(p.project); })) return null;
    if (findNameNoDate(entry, projects).length) return null;
    return projects;
  }

  function parseEntry(customer, entry, records, report) {
    var scanned = scanProjects(entry);
    var projects = applyCancelChange(entry, scanned);
    // 捐香油瓶数多人一行：王小芳2瓶 张小明2瓶…\n清水寺捐香油
    // 每人瓶数就是他的捐香油数量，不按项目行翻倍
    var oilProject = projects.filter(function (p) {
      return /捐香油|香油/.test(p.project);
    })[0];
    if (oilProject) {
      var oilRe = /([\u4e00-\u9fa5]{2,4})\s*(\d+|[一二两三四五六七八九十]+)\s*瓶/g, om, oilList = [];
      while ((om = oilRe.exec(entry))) {
        if (!isSuspiciousName(om[1]) && !/(清水寺|捐香油|香油)/.test(om[1])) {
          oilList.push({ name: om[1], qty: cnNumber(om[2]) });
        }
      }
      if (oilList.length >= 2) {
        oilList.forEach(function (o) {
          records.push({ customer: customer || '', person: o.name,
            project: oilProject.project, qty: o.qty, unit: '瓶' });
        });
        return;
      }
    }
    // 数量防错（简印打单 find_copies）：0份提醒是不是取消；同条同项目
    // 数量冲突提醒核对（不静默相加装没事，记录照常出，人工改）
    if (report) {
      var qtyByProject = Object.create(null);
      projects.forEach(function (p) {
        if (p.qty === 0) {
          report.unrecognized.push(warningName(entry) + '（' + p.project + '数量是0，请核对是不是取消）');
        }
        if (p.qty > 500) {
          report.unrecognized.push(warningName(entry) + '（' + p.project + p.qty + p.unit + '数量过大，请核对是不是金额）');
        }
        var qk = p.project + '|' + p.unit;
        // 多人多段合在一条目里（健康桶+化太岁×2 一人、化太岁 一人）不是冲突：
        // 条目里有2个以上姓名/生日时不报数量冲突，少报错
        var labelCount = (entry.match(/(?:^|\n)\s*(?:姓名|名字)\s*[:：=]?\s*\S+/g) || []).length;
        var personCount = Math.max(labelCount,
          findPersons(entry, projects).length, explicitNames(entry).length);
        var dateTotal = (entry.match(new RegExp(DATE_RE_SRC, 'g')) || []).length;
        if (personCount < 2 && dateTotal < 2 && qtyByProject[qk] != null && qtyByProject[qk] !== p.qty && !p.total && !p.couple && !(p.project === '贵人' && /方\s*(?:贵人|貴人)|(?:贵人|貴人)\s*(?:\d+|[一二两三四五六七八九十]+)\s*方/.test(entry))) {
          report.unrecognized.push(warningName(entry) + '（' + p.project + '数量冲突' +
            qtyByProject[qk] + p.unit + '/' + p.qty + p.unit + '，请核对）');
        }
        qtyByProject[qk] = p.qty;
      });
    }
    if (scanned.length && !projects.length) return; // 取消/暂缓/先别做：不算，也不报未识别
    validateEntry(entry, report);
    var persons = findPersons(entry, projects);
    if (!persons.length) persons = findNameNoDate(entry, projects);
    // 同一条里同一人两个日期（生日+新历日期等）只算一个人，不翻倍
    var seenPerson = Object.create(null);
    persons = persons.filter(function (p) {
      if (seenPerson[p.name]) return false;
      seenPerson[p.name] = 1; return true;
    });
    // 人行尾（N根）：继承共享项目时数量按N根算
    var rootQty = {};
    persons.forEach(function (person, pi) {
      var segEnd = pi + 1 < persons.length ? persons[pi + 1].index : entry.length;
      var rm = entry.slice(person.index, segEnd).match(/[（(]\s*(\d+|[一二两三四五六七八九十]+)\s*根\s*[）)]/);
      if (rm) {
        var beforeRoot = entry.slice(person.index, person.index + rm.index);
        // 健康蜡烛（4根）、文昌符：4根是蜡烛的数量，不是文昌符也4根
        if (!new RegExp('(' + LEX_ALT + ')$').test(beforeRoot.replace(/[ \t]+$/, ''))) {
          var n = cnNumber(rm[1]); if (n > 0) rootQty[person.name] = n;
        }
      }
    });
    // 行尾倍数（无🧧分组也认）：项目头在前、人行尾 ✖️四方/✖️三桶金/✖️两份，
    // 数量归这一人；✖️三桶金扫出的裸桶是尾数不是另一单正常补财库，去掉不双算。
    // 项目紧贴倍数（化太岁✖️两份）scanProjects 已算数量，不在这里重复覆盖。
    var tailByPerson = Object.create(null);
    persons.forEach(function (person, pi) {
      var segEnd2 = pi + 1 < persons.length ? persons[pi + 1].index : entry.length;
      var seg = entry.slice(person.index, segEnd2);
      var tm = seg.match(new RegExp('(?:✖️|✖|×|✕|\\*|x|X)[ \\t]*(' + NUM +
        ')[ \\t]*(方|桶金|桶|份|瓶|根|张|套|组)(?=[\\s，。；;、）)]|$)'));
      if (!tm) return;
      var beforeTail = seg.slice(0, tm.index).replace(/[\s，,、]+$/, '');
      if (new RegExp('(' + LEX_ALT + '|贵人|貴人)$').test(beforeTail)) return;
      var tn = cnNumber(tm[1]);
      if (tn == null || tn <= 0) return;
      tailByPerson[person.name] = {
        qty: tn, rawUnit: tm[2],
        unit: tm[2] === '方' ? '份' : (tm[2].indexOf('桶') === 0 ? '桶' : tm[2]),
        index: person.index + tm.index
      };
    });
    if (Object.keys(tailByPerson).length &&
        projects.some(function (p) { return /补财库/.test(p.project) && !p.bareBucket; })) {
      projects = projects.filter(function (p) {
        if (!p.bareBucket) return true;
        return !Object.keys(tailByPerson).some(function (nm) {
          var t = tailByPerson[nm];
          return t.unit === '桶' && t.qty === p.qty &&
            p.index >= t.index && p.index - t.index <= 6;
        });
      });
    }
    function push(person, p) {
      var rootOk = rootQty[person] != null && p.qty === 1;
      var q = rootOk ? rootQty[person] : p.qty;
      var u = rootOk ? '根' : p.unit;
      var tail = tailByPerson[person];
      if (tail && p.qty === 1 &&
          (tail.rawUnit !== '方' || p.project === '贵人') &&
          (tail.unit !== '桶' || /补财库/.test(p.project))) {
        q = tail.qty; u = tail.unit;
      }
      records.push({ customer: customer || '', person: person, project: p.project, qty: q, unit: u });
    }
    if (!projects.length) {
      // 没写项目：归「其他」照常统计，不逐条报没认出项目；
      // 只有祝愿话的人（祝身体健康事业顺利）愿望不算项目，
      // 标 wishOnly，最后仍是其他就丢弃不生成项目
      var wishOnly = /(?:祝|祈愿|祈願|愿望|願望|祝福|心愿|心願)/.test(entry);
      persons.forEach(function (person) {
        push(person.name, { project: '其他', qty: 1, unit: '份' });
        if (wishOnly) records[records.length - 1].wishOnly = true;
      });
      return;
    }
    if (!persons.length) {
      if (report) report.unrecognized.push(warningName(entry) + '（没认出姓名）');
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
    // 项目头写明总份数 + 下面多个人（无自带项目）：总份数只算一次，
    // 不按人数翻倍。清水寺健康5份+5人=每人1份共5份；
    // 清水寺大号健康蜡烛一份+6人=共用1根；踩小人:7份+名单=共7份；
    // 头香9组+名单=共9组。组头没写数量（化太岁+多人）才是每人一份。
    if (projects.length === 1 && persons.length > 1 &&
        projects[0].index < persons[0].index) {
      var headLine = entry.split('\n')[0] || '';
      var explicitQty = new RegExp('(?:' + NUM + ')[ \\t]*(?:份|根|组|支|桶金|桶|瓶|盏|套|张)').test(headLine) &&
        !/(各|每人|每位)/.test(headLine); // 各2份/每人1份是每人数量，不是共用总份数
      if (explicitQty || projects[0].qty > 1 &&
          (!hasDate(entry) || (projects[0].project === '头香' && projects[0].unit === '组'))) {
        if (projects[0].qty === persons.length && projects[0].qty > 1) {
          persons.forEach(function (person) {
            push(person.name, { project: projects[0].project, qty: 1, unit: projects[0].unit });
          });
        } else {
          push(persons.map(function (x) { return x.name; }).join('+'), projects[0]);
        }
        return;
      }
    }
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
    // 🧧 在行首才是分组项目段；行中间的 🧧（张小明…🧧化太岁3份）走普通解析
    if (!/^\s*[✅🧧]/m.test(msg.body)) return false;
    var customer = msg.customer || '';
    var current = null; // {project, qty, unit, total, recordStart, persons}
    var totalPersons = [];
    var suppressed = false; // 这一段取消了：下面的人行也不算，直到下一个项目段
    function flushTotal() {
      if (current && current.total && totalPersons.length) {
        var allOwn = current.persons.length &&
          current.persons.every(function (p) { return p.ownSame; });
        if (allOwn) { // 各人自己写了同一项目：各算一份，不合并
          totalPersons.forEach(function (person) {
            records.push({ customer: customer, person: person,
              project: current.project, qty: current.qty, unit: current.unit });
          });
        } else {
          records.push({
            customer: customer, person: totalPersons.join('+'),
            project: current.project, qty: current.qty, unit: current.unit
          });
        }
      }
      totalPersons = [];
    }
    function processPerson(line) {
      if (suppressed) return; // 整段取消，下面的人不算，也不报待确认
      if (CANCEL_RE.test(line)) return; // 这个人取消/暂缓/先别做，不算
      validateEntry(line, report);
      var persons = findPersons(line, scanProjects(line));
      if (!persons.length) persons = findNameNoDate(line, scanProjects(line));
      if (!persons.length) {
        if (report && looksLikeOrderLine(line)) {
          report.unrecognized.push(line + '（没认出姓名，请核对）');
        }
        return;
      }
      // 没项目段：归「其他」，不报没认出项目
      if (current && current.total) {
        // 各人自己写的项目各算：与共用项目不同的照加，相同的记下
        // （全都自己写了同一项目，结算时各算不合并）
        var ownProjs = scanProjects(line).filter(function (p) {
          return p.project !== current.project;
        });
        var ownSame = scanProjects(line).some(function (p) {
          return p.project === current.project;
        });
        persons.forEach(function (person) {
          totalPersons.push(person.name);
          current.persons.push({ name: person.name, qty: current.qty,
            unit: current.unit, ownSame: ownSame });
          ownProjs.forEach(function (p) {
            records.push({ customer: customer, person: person.name,
              project: p.project, qty: p.qty, unit: p.unit });
          });
        });
        return;
      }
      var qty = current ? current.qty : 1;
      var unit = current ? current.unit : '份';
      var mult = line.match(MULT_RE);
      if (mult) {
        var n = cnNumber(mult[1]);
        if (n != null) {
          // 双太岁本身2份，行尾✖️2是2套=4，不能覆盖成2（少算）
          qty = n * ((current && current.baseQty) || 1);
          if (mult[2] === '方') unit = '份'; // 接贵人下 ✖️四方 = 贵人4份
          else if (mult[2] === '瓶') unit = '瓶';
          else if (mult[2] && mult[2].indexOf('桶') === 0) unit = '桶';
          else if (mult[2]) unit = '份';
        }
      }
      persons.forEach(function (person) {
        records.push({
          customer: customer, person: person.name,
          project: current ? current.project : '其他', qty: qty, unit: unit
        });
        if (current) current.persons.push({ name: person.name, qty: qty, unit: unit });
      });
    }
    function setProject(segment) {
      flushTotal();
      suppressed = false;
      segment = segment.trim();
      if (!segment) { current = null; return; }
      var projects = applyCancelChange(segment, scanProjects(segment));
      if (projects.length) {
        // 家庭为单位：🧧全家挂灯笼/全家化太岁 没写每人一个就是共用1份；
        // 写了每人一个/每人一份才每人算
        var famSeg = /^(?:全家福|全家人|全家|一家|家庭|夫妻)/.test(segment);
        var eachSeg = /每人|各人|各一份|各一个/.test(segment);
        current = {
          project: projects[0].project, qty: projects[0].qty,
          baseQty: /(?:化)?(?:双太岁|雙太歲)/.test(segment) ? 2 : 1,
          unit: projects[0].unit,
          total: !!projects[0].total || (famSeg && !eachSeg),
          recordStart: records.length, persons: []
        };
      } else if (CANCEL_RE.test(segment)) {
        current = null; // 这一段取消/暂缓/先别做，下面的人行也不算
        suppressed = true;
        return;
      } else {
        // 词表外新项目：取段首词作项目名，每人一份
        var head = stripEmoji(segment.split(/[\s，,]/)[0] || '');
        current = head && !hasDate(head)
          ? { project: head, qty: 1, unit: '份', total: false, recordStart: records.length, persons: [] } : null;
      }
      // 项目与人同行（如“🧧接贵人 姓名… ✖️四方”），没生日带性别生肖/行尾倍数也认
      if (hasDate(segment) ||
          /[\u4e00-\u9fa5]{2,4}[，,、\s]*[男女][，,、\s]*[鼠牛虎兔龙龍蛇马馬羊猴鸡雞狗猪豬]/.test(segment) ||
          /(?:✖️|✖|×|✕|\*|x|X)\s*(?:\d+|[一二两三四五六七八九十]+)\s*(?:份|桶金|桶|方|瓶)/.test(segment)) {
        processPerson(segment);
      }
    }
    var groupedLines = [];
    msg.body.split('\n').forEach(function (raw) {
      var gl = raw.trim();
      if (/^(?:性别|生肖|属相|年龄|生日|出生|阳历|阴历|农历)/.test(gl) &&
          groupedLines.length && /^(?:姓名|名字)\s*[:：]/.test(groupedLines[groupedLines.length - 1].trim())) {
        groupedLines[groupedLines.length - 1] += ' ' + gl;
      } else groupedLines.push(raw);
    });
    groupedLines.forEach(function (raw) {
      var line = raw.trim();
      if (!line) return;
      if (line.indexOf('✅') >= 0) {
        flushTotal();
        var parts = line.split('🧧');
        var family = stripEmoji(parts[0].replace(/✅/g, ''));
        // ✅后面直接是项目（✅双太岁/✅项目：双太岁）不是家庭名，
        // 当项目段认，否则下面的人全变「其他」少算化太岁
        var famProj = family.replace(/^项目\s*[:：]\s*/, '');
        if (parts.length === 1 && famProj && scanProjects(famProj).length &&
            !findPersons(famProj, scanProjects(famProj)).length) {
          setProject(famProj);
          return;
        }
        if (family) { customer = family; current = null; suppressed = false; }
        if (parts.length > 1) setProject(parts.slice(1).join('🧧'));
        return;
      }
      // 改单行：上一段整段换成新项目，已统计的人按新项目重算
      var changeLine = line.match(/^(?:改单|改單|修改|更正|改成|改为|改為|换成|換成)[:：]?\s*(?:🧧)?\s*(.+)$/);
      if (changeLine && (current || suppressed)) {
        var prevPersons = current ? current.persons.slice() : [];
        var prevStart = current && current.recordStart != null ? current.recordStart : records.length;
        records.length = prevStart;
        totalPersons = [];
        current = null;
        setProject(changeLine[1]);
        if (current && prevPersons.length) {
          var useNewQty = current.qty !== 1 || current.unit !== '份';
          prevPersons.forEach(function (pp) {
            if (current.total) {
              totalPersons.push(pp.name);
              current.persons.push(pp);
            } else {
              var q = useNewQty ? current.qty : pp.qty;
              var u = useNewQty ? current.unit : pp.unit;
              records.push({ customer: customer, person: pp.name, project: current.project, qty: q, unit: u });
              current.persons.push({ name: pp.name, qty: q, unit: u });
            }
          });
        }
        return;
      }
      if (line.indexOf('🧧') >= 0) { setProject(line.slice(line.indexOf('🧧') + 2)); return; }
      if (isWishLine(line)) return; // 分组里愿望行不计不报没认出
      if (isAddressLine(line) && !hasDate(line)) return;
      // 分组里纯项目行（消灾符/补财库9桶金单独一行）：归本段最近的人；
      // 本段还没人就当新项目段，等下面的人（绝不丢、绝不无名）
      var groupedPure = pureProjectsOf(line);
      if (groupedPure) {
        if (current && current.persons.length && !suppressed) {
          var lastGroupedPerson = current.persons[current.persons.length - 1].name;
          groupedPure.forEach(function (gp) {
            records.push({ customer: customer, person: lastGroupedPerson,
              project: gp.project, qty: gp.qty, unit: gp.unit });
          });
        } else if (!suppressed) {
          setProject(line);
        }
        return;
      }
      // 单独一行取消/暂缓/先别做：上一段项目整段不算，下面的人行也不算
      if (/^(取消|暂缓|暫緩|先别做|先別做|先别打|先別打|先不做|先不要|暂停|暫停|不要了|不做了|不用了|不用做|作废|作廢|退单|退單|这单取消|這一單取消)[。！!]?$/.test(line)) {
        if (current && current.recordStart != null) records.length = current.recordStart;
        totalPersons = [];
        current = null;
        suppressed = true;
        return;
      }
      // 没写生日的人行：已有项目段且整行只有姓名/性别/生肖/倍数才认，
      // 标题/聊天行（每个项目多少数量…）忽略
      if (!hasDate(line) && !(current &&
          (isPersonOnlyLine(line) ||
           /^[\u4e00-\u9fa5]{2,4}[，,、\s]*[男女]?[，,、\s]*[鼠牛虎兔龙蛇马羊猴鸡狗猪]?[，,、\s]*((?:✖️|✖|×|✕|\*|x|X)\s*(?:\d+|[一二两三四五六七八九十百]+)\s*(?:份|瓶|桶|方)?)?$/.test(line)))) {
        // 分组里像订单却认不出的人行报核对，不静默丢；闲聊/问句不报
        if (report && current && !suppressed && looksLikeOrderLine(line) &&
            !isChatLine(line) && !isSummaryLine(line) &&
            !/(多少钱|请问|统计|算一下|谢谢|好的|收到)/.test(line)) {
          report.unrecognized.push(line + '（没认出，请核对）');
        }
        return;
      }
      processPerson(line);
    });
    flushTotal();
    return true;
  }

  // 凡有名字一定有项目（C. 定）：无项目记录（project=其他）补项目——
  // 1) 同一个人别处已有真项目：这段是重复出现，删掉不翻倍；
  // 2) 同客户前后找最近的人，照他的项目组补（每项 1 份/原单位，
  //    不照抄邻居的大数量，免得 9 桶串给别人差很多钱）；
  // 3) 同客户一个真项目都没有：用同批最常见项目兜底（按出现条数算，
  //    不按总数量，9 桶不压过 2 个人各 1 份），1 份/该项目常见单位；
  // 补上的记录标 inferred=true，明细/导出显示「（推测）」，不报没写项目。
  // 整批没有真项目时保留「其他」+inferred，app 大批分段合并后可再跑一遍
  // 用整批项目补齐。推测出来的不作为来源，避免连环推测放大。
  function resolveInferredProjects(records) {
    if (!Array.isArray(records)) return records;
    function isReal(r) {
      return !!r && !!r.project && r.project !== '其他' &&
        r.project !== '待确认' && r.qty > 0 && !r.inferred;
    }
    // 保存真项目的记录引用+原始位置，不要只存下标：下面 splice 删除/
    // 展开记录后下标会整体偏移，再用旧下标取 records[j] 会取错人，
    // 删掉一条时甚至越界变 undefined 直接崩。距离仍按原始位置算。
    var realEntries = [];
    records.forEach(function (r, i) {
      if (isReal(r)) realEntries.push({ rec: r, idx: i });
    });
    // 同批最常见项目：条数优先，总数量次之，先出现优先
    var freq = Object.create(null), order = [];
    realEntries.forEach(function (entry) {
      var r = entry.rec, p = normalizeProject(r.project);
      if (!freq[p]) { freq[p] = { count: 0, qty: 0, units: Object.create(null) }; order.push(p); }
      freq[p].count += 1;
      freq[p].qty += r.qty;
      var u = r.unit || '份';
      freq[p].units[u] = (freq[p].units[u] || 0) + 1;
    });
    var common = null;
    order.forEach(function (p) {
      if (!common || freq[p].count > freq[common].count ||
          (freq[p].count === freq[common].count && freq[p].qty > freq[common].qty)) {
        common = p;
      }
    });
    var commonUnit = '份';
    if (common) {
      Object.keys(freq[common].units).forEach(function (u) {
        if (freq[common].units[u] > (freq[common].units[commonUnit] || 0)) commonUnit = u;
      });
    }
    for (var i = records.length - 1; i >= 0; i--) {
      var rec = records[i];
      if (!rec || (rec.project !== '其他' && rec.project !== '待确认') ||
          !rec.person || rec.person === '合单') continue;
      // 同一个人别处有真项目：只有同客户（或客户未知）才算重复出现
      // 删掉；不同客户帮同一人下单分别算（C. 口径），无品名段照样
      // 补项目计数，不能因为同名在别的客户处出现过就整段吞掉（v3.68：
      // 最后一段拼音姓名6人只算1人就是这么丢的）
      var hasReal = realEntries.some(function (entry) {
        var r = entry.rec;
        if (!(r.person === rec.person ||
          String(r.person).split('+').indexOf(rec.person) >= 0)) return false;
        return !r.customer || !rec.customer || r.customer === rec.customer;
      });
      if (hasReal) { records.splice(i, 1); continue; }
      if (rec.wishOnly) continue; // 只有祝愿的人不推测补项目
      // 同客户前后最近的真项目（距离按原始记录顺序，等距优先前面那个）
      var best = null, bestDist = Infinity;
      realEntries.forEach(function (entry) {
        if ((entry.rec.customer || '') !== (rec.customer || '')) return;
        var d = Math.abs(entry.idx - i);
        if (d < bestDist || (d === bestDist && entry.idx < best.idx)) {
          best = entry; bestDist = d;
        }
      });
      var filled = [];
      // 同一条无品名单展开成多项时共用一个 inferredGroup，弹窗选定
      // 品名后按组收成一条，不会一个人被算两遍（v3.68）
      resolveInferredProjects._seq = (resolveInferredProjects._seq || 0) + 1;
      var groupId = 'g' + resolveInferredProjects._seq;
      function inferredRec(project, unit) {
        var c = {}; for (var k2 in rec) c[k2] = rec[k2];
        delete c.id; delete c.wishOnly;
        c.project = project; c.qty = 1; c.unit = unit; c.inferred = true;
        c.inferredGroup = groupId;
        return c;
      }
      if (best) {
        var srcPerson = best.rec.person, seenP = Object.create(null);
        realEntries.forEach(function (entry) {
          var r = entry.rec;
          if ((r.customer || '') !== (rec.customer || '') || r.person !== srcPerson) return;
          var p = normalizeProject(r.project), u = r.unit || '份', k = p + '|' + u;
          if (seenP[k]) return;
          seenP[k] = 1;
          filled.push(inferredRec(p, u));
        });
      } else if (common) {
        filled.push(inferredRec(common, commonUnit));
      }
      if (filled.length) {
        records.splice.apply(records, [i, 1].concat(filled));
      } else {
        rec.inferred = true; rec.inferredGroup = groupId; // 整批没项目可推，保留其他（推测）
      }
    }
    return records;
  }

  // 主入口：文本 -> 记录（同客户+同人+同项目+同单位合并）
  function parseOrders(text, report) {
    var records = [];
    var entryHistory = []; // 每条加了记录的条目范围，供“删 重复了”删上一单
    // 跨消息多行合并：同客户连续消息里，日期/出生年月日/时间/纯项目单独一条
    // 是上一人的续行（姓名一条、生日项目下一条），并到上一条再解析，
    // 不生成无名条；项目组头单独一条、下一条是人时向前合并。
    // 都是X/取消/汇总/闲聊/分组不合并，不同客户不串
    var mergedMsgs = [];
    // 多个姓名连发、再连发日期时，日期按顺序配前面的人（FIFO），
    // 不能把第一条日期并到最后一个姓名上；这种情况不做相邻合并，交给日期队列
    var pendingNameCount = Object.create(null);
    dedupeForwardedMessages(splitMessages(text), report).forEach(function (msg) {
      var cust = msg.customer || '';
      var last = mergedMsgs[mergedMsgs.length - 1];
      var isNameOnlyMsg = bodyHasPerson(msg.body) && !hasDate(msg.body) &&
        !scanProjects(msg.body).length && !isContinuationBody(msg.body);
      if (last && (last.customer || '') === cust &&
          !/[🧧✅]/.test(last.body + msg.body)) {
        if (isContinuationBody(msg.body) && bodyHasPerson(last.body)) {
          if (hasDate(msg.body) && (pendingNameCount[cust] || 0) > 1) {
            pendingNameCount[cust]--; // 这条日期配最早的姓名，走队列
          } else {
            if (hasDate(msg.body) && pendingNameCount[cust] > 0) pendingNameCount[cust]--;
            last.body += '\n' + msg.body;
            return;
          }
        }
        // 项目组头单独一条（化太岁）不只并下一条：不合并，交给组头状态，
        // 后面连续无项目的人都算这个项目（只并第一人会让后面的人变「其他」）
      }
      if (isNameOnlyMsg) pendingNameCount[cust] = (pendingNameCount[cust] || 0) + 1;
      mergedMsgs.push({ customer: msg.customer, body: msg.body });
    });
    // 纯项目条归人：记住每个客户最近一个人；项目在人前面时先排队，
    // 等同客户下一个人出现再归他。中间夹闲聊/汇总/别的客户消息都不中断，
    // 不同客户不串。整批都没有这个客户的人时才保留合单+核对提醒。
    // ⚠核对标记（总数矛盾等）：转成核对提醒，不进订单正文
    mergedMsgs.forEach(function (msg) {
      msg.body = (msg.body || '').split('\n').filter(function (l) {
        var lt = l.trim();
        if (/^核对提醒\|/.test(lt)) {
          if (report) report.unrecognized.push(lt.replace(/^核对提醒\|/, ''));
          return false;
        }
        return true;
      }).join('\n');
    });
    var lastPersonByCustomer = Object.create(null);
    var pendingProjByCustomer = Object.create(null);
    // 项目组头（化太岁：/单独一条化太岁）：后面连续无项目的人都算组头项目，
    // 直到有人自带项目为止；组头先到时第一人自带项目也照样加上组头
    var groupHeadByCustomer = Object.create(null);
    // 纯项目条（消灾符/补财库9桶金）任何位置归最近的人：发送人换了/没发送人/
    // 分组客户名不同时，同客户找不到就归全批最近一个人，不生成无名条
    var lastPersonOverall = null; // {person, customer}
    var heldStack = []; // 跨消息取消/暂缓撤下的记录，不取消/继续做时恢复
    function takeQueue(map, cust) {
      if (map[cust || ''] && map[cust || ''].length) return map[cust || ''];
      var keys = Object.keys(map);
      for (var i = 0; i < keys.length; i++) {
        if (map[keys[i]] && map[keys[i]].length) return map[keys[i]];
      }
      return null;
    }
    function removeRecords(list) {
      list.forEach(function (r) {
        var at = records.indexOf(r);
        if (at < 0) return;
        records.splice(at, 1);
        entryHistory.forEach(function (h) {
          if (h.start > at) h.start--;
          if (h.end > at) h.end--;
        });
      });
    }
    // 日期条配对：姓名先发（还没日期/项目）的人按客户排队，日期条按顺序配最早的；
    // 日期先发时排队等同客户下一个人。中间夹闲聊/别的客户都不中断、不串人。
    var pendingNameByCustomer = Object.create(null);
    var pendingDateByCustomer = Object.create(null);
    function removeOtherRecord(person, customer) {
      for (var i = 0; i < records.length; i++) {
        if (records[i].person === person &&
            (records[i].customer || '') === (customer || '') &&
            (records[i].project === '其他' || records[i].project === '待确认')) {
          records.splice(i, 1);
          return;
        }
      }
    }
    function assignDateProjects(owner, customer, projects) {
      if (projects.length) removeOtherRecord(owner, customer);
      projects.forEach(function (p) {
        records.push({ customer: customer || '', person: owner,
          project: p.project, qty: p.qty, unit: p.unit });
      });
      lastPersonByCustomer[customer || ''] = owner;
    }
    function dequeuePendingName(customer, person) {
      var q = pendingNameByCustomer[customer || ''];
      if (!q) return;
      var at = q.indexOf(person);
      if (at >= 0) q.splice(at, 1);
    }
    function noteAndFlush(start, fallbackCustomer, entryInfo) {
      var slice = records.slice(start);
      var persons = [];
      slice.forEach(function (r) {
        if (r.person && r.person !== '合单' && persons.indexOf(r.person) < 0) {
          persons.push(r.person);
        }
      });
      if (!persons.length) return;
      // 日期条在人前面排队：按顺序配这批出现的人（FIFO，不串人）
      var dateQueue = takeQueue(pendingDateByCustomer, fallbackCustomer || '');
      if (dateQueue && dateQueue.length) {
        persons.forEach(function (person) {
          if (!dateQueue.length) return;
          var dq = dateQueue.shift();
          assignDateProjects(person, fallbackCustomer || '', dq.projects);
        });
        // 队列已空，清理所有空队列键
        Object.keys(pendingDateByCustomer).forEach(function (k) {
          if (!pendingDateByCustomer[k].length) delete pendingDateByCustomer[k];
        });
      }
      // 这批人已经带日期或真项目，不再等日期配对
      if (entryInfo && (entryInfo.hasDate ||
          slice.some(function (r) { return r.project !== '其他' && r.project !== '待确认'; }))) {
        persons.forEach(function (person) {
          dequeuePendingName(fallbackCustomer || '', person);
        });
      }
      var headKey = groupHeadByCustomer[fallbackCustomer || ''] ? (fallbackCustomer || '')
        : Object.keys(groupHeadByCustomer)[0];
      var head = headKey != null ? groupHeadByCustomer[headKey] : null;
      if (head && head.projects.length) {
        var wasApplied = head.appliedFirst;
        var sliceHasReal = slice.some(function (r) {
          return r.project !== '其他' && r.project !== '待确认';
        });
        persons.forEach(function (person, pi) {
          var mine = slice.filter(function (r) { return r.person === person; });
          var onlyOther = mine.length && mine.every(function (r) {
            return r.project === '其他' || r.project === '待确认';
          });
          // 第一人照加组头（自带项目也加）；之后只给无项目的人加
          if (!onlyOther && (wasApplied || pi > 0)) return;
          if (onlyOther) {
            for (var i = records.length - 1; i >= start; i--) {
              if (records[i].person === person &&
                  (records[i].project === '其他' || records[i].project === '待确认')) {
                records.splice(i, 1);
              }
            }
          }
          head.projects.forEach(function (p) {
            var already = records.some(function (r) {
              return r.person === person && r.project === p.project &&
                (r.customer || '') === (mine[0] ? (mine[0].customer || '') : (fallbackCustomer || ''));
            });
            if (!already) {
              records.push({ customer: mine[0] ? mine[0].customer : (fallbackCustomer || ''),
                person: person, project: p.project, qty: p.qty, unit: p.unit });
            }
          });
          head.used = true;
        });
        head.appliedFirst = true;
        // 组头生效后遇到自带项目的人，组头结束，后面无项目的人不再硬套
        if (wasApplied && sliceHasReal) delete groupHeadByCustomer[headKey];
      }
      slice.forEach(function (r) {
        if (r.person && r.person !== '合单') {
          lastPersonByCustomer[r.customer || ''] = r.person;
        }
      });
      lastPersonByCustomer[fallbackCustomer || ''] = persons[persons.length - 1];
      var lastRec = slice.filter(function (r) {
        return r.person === persons[persons.length - 1];
      })[0];
      lastPersonOverall = { person: persons[persons.length - 1],
        customer: lastRec ? (lastRec.customer || '') : (fallbackCustomer || '') };
    }
    mergedMsgs.forEach(function (msg) {
      // 跨消息取消/暂缓/恢复（简印打单售后取消单）：单独一条“取消/先别做/
      // 售后：取消 张小明 化太岁”撤掉前面对应的单；“不取消/继续做”恢复。
      // 带生日的整单取消走条目内逻辑，不在这里拦截
      var msgBodyTrim = (msg.body || '').trim();
      // 同一条里先取消后不取消/继续做：恢复生效，订单照算（指令词去掉）
      var cancelAt = msgBodyTrim.search(/(?:(?<!不)取消|暂缓|暫緩|先别做|先別做|不要了|不做了|不用做了|退单|退單|暂停|暫停)/);
      var resumeAt = msgBodyTrim.search(/(?:不取消|继续做|繼續做|照常做|恢复做)/);
      if (cancelAt >= 0 && resumeAt > cancelAt) {
        msg = Object.assign({}, msg, { body: msgBodyTrim
          .replace(/不取消了?|继续做|繼續做|照常做|恢复做/g, '')
          .replace(/取消|暂缓|暫緩|先别做|先別做|不要了|不做了|不用做了|退单|退單|暂停|暫停/g, '') });
        msgBodyTrim = msg.body.trim();
      }
      if (msgBodyTrim && !hasDate(msgBodyTrim) && !/[🧧✅]/.test(msgBodyTrim)) {
        var isResume = /(不取消|继续做|继续打印|继续返|恢复打印|恢复做|接着做|接着打印|照常做|照常打|正常做)/.test(msgBodyTrim);
        var isCancelMsg = CANCEL_RE.test(msgBodyTrim) && !CHANGE_RE.test(msgBodyTrim);
        if (isResume && msgBodyTrim.length <= 20 && !scanProjects(msgBodyTrim).length) {
          var held = null;
          for (var hi = heldStack.length - 1; hi >= 0; hi--) {
            if (!msg.customer || heldStack[hi].customer === msg.customer ||
                heldStack[hi].customer === '') { held = heldStack.splice(hi, 1)[0]; break; }
          }
          if (!held && heldStack.length) held = heldStack.pop();
          if (held) held.records.forEach(function (r) { records.push(r); });
          return; // 恢复指令本身不是订单，不生成“继续做”这种假人
        }
        if (isCancelMsg) {
          var mentionedPersons = [];
          records.forEach(function (r) {
            if (r.person && r.person !== '合单' &&
                msgBodyTrim.indexOf(r.person) >= 0 &&
                mentionedPersons.indexOf(r.person) < 0) mentionedPersons.push(r.person);
          });
          var mentionedProjects = scanProjects(msgBodyTrim).map(function (x) { return x.project; });
          var pureDirective = msgBodyTrim.replace(/[。！!\s]/g, '').length <= 10;
          var candidates = records.filter(function (r) {
            if (mentionedPersons.length && mentionedPersons.indexOf(r.person) < 0) return false;
            if (mentionedProjects.length && mentionedProjects.indexOf(r.project) < 0) return false;
            return mentionedPersons.length > 0 || mentionedProjects.length > 0;
          });
          if (!candidates.length && pureDirective) {
            // 没指名：撤最近一单（同客户优先，没有就全批最近一单）
            var lastHist = null;
            for (var ei = entryHistory.length - 1; ei >= 0; ei--) {
              var sliceH = records.slice(entryHistory[ei].start, entryHistory[ei].end);
              if (sliceH.length && (!msg.customer ||
                  sliceH.some(function (r) { return r.customer === msg.customer; }))) {
                lastHist = sliceH; break;
              }
            }
            candidates = lastHist || (records.length ? [records[records.length - 1]] : []);
          }
          if (candidates.length) {
            heldStack.push({ customer: msg.customer || '', records: candidates.slice() });
            removeRecords(candidates);
            return;
          }
          if (pureDirective) {
            if (report) {
              report.unrecognized.push(msgBodyTrim.split('\n')[0] +
                '（前面没有订单，请核对要取消哪一单）');
            }
            return;
          }
          // 指名的人/项目前面没有：提醒核对，不静默（简印打单对不上暂停）
          if ((mentionedPersons.length || mentionedProjects.length) && report) {
            report.unrecognized.push(msgBodyTrim.split('\n')[0] +
              '（取消的内容对不上前面的订单，请核对）');
            return;
          }
        }
      }
      var groupedStart = records.length;
      // 单项目汇总行与前面明细对不上提醒（家庭汇总同理）：汇总行本身不重复计
      if (report && records.length) {
        msgBodyTrim.split('\n').forEach(function (line) {
          var lt = line.trim();
          if (!isSummaryLine(lt)) return;
          var sps = scanProjects(lt);
          if (sps.length !== 1) return;
          var prior = records.filter(function (r) {
            return r.project === sps[0].project && r.unit === sps[0].unit &&
              (!msg.customer || r.customer === msg.customer);
          }).reduce(function (sum, r) { return sum + r.qty; }, 0);
          if (prior > 0 && prior !== sps[0].qty) {
            report.unrecognized.push(lt + '（汇总' + sps[0].qty + sps[0].unit +
              '和前面明细' + prior + sps[0].unit + '对不上，请核对）');
          }
        });
      }
      if (parseGroupedMessage(msg, records, report)) {
        noteAndFlush(groupedStart, msg.customer || '');
        return;
      }
      var msgStart = records.length;
      var pendingAll = null; // “都是X”在前面：后面同消息无项目的人也算 X
      splitEntries(msg.body, report).forEach(function (entry) {
        // “删 重复了”：删掉上一单（同一人重复出现的那条）
        if (/删.*重复|重复.*删/.test(entry) && !hasDate(entry)) {
          var last = entryHistory.pop();
          if (last) records.splice(last.start, last.end - last.start);
          return;
        }
        var entryStart = records.length;
        // 家庭共用标记（normalize 改写）：全家共用1份合并一条，不按人数翻倍；
        // 各人自己写了同一项目就各算自己的，不再加共用；没写项目的人的
        // 「其他」撤掉，换成共用这一条。
        var famMark = entry.trim().match(/^全家共用：([^\n|]+)\|([^\n]+)$/);
        if (famMark) {
          var famProj = scanProjects(famMark[1])[0];
          var famNames = famMark[2].split('、').filter(Boolean);
          if (famProj && famNames.length) {
            famNames.forEach(function (person) {
              for (var fi = records.length - 1; fi >= msgStart; fi--) {
                if (records[fi].person === person &&
                    (records[fi].project === '其他' || records[fi].project === '待确认')) {
                  records.splice(fi, 1); break;
                }
              }
            });
            var allOwnSame = famNames.every(function (person) {
              return records.slice(msgStart).some(function (r) {
                return r.person === person && r.project === famProj.project;
              });
            });
            if (!allOwnSame) {
              records.push({ customer: msg.customer || '',
                person: famNames.join('+'), project: famProj.project,
                qty: famProj.qty, unit: famProj.unit });
            }
          }
          entryHistory.push({ start: entryStart, end: records.length });
          return;
        }
        // “都是化太岁…”或编号列表后的共享项目/愿望行：前面所有人统一这个项目
        var allMatch = entry.trim().match(/^(?:都是|全部都是|全部|每人都是|个个都是|都)\s*(.+)$/);
        var sharedAfter = !allMatch && !hasDate(entry) && scanProjects(entry).length > 0 &&
          records.slice(msgStart).some(function (r) { return r.project === '其他'; });
        if ((allMatch || sharedAfter) && !hasDate(entry)) {
          var allProjects = scanProjects(allMatch ? allMatch[1] : entry);
          var prevPersons = [];
          records.slice(msgStart).forEach(function (r) {
            if (r.person && r.person !== '合单' && prevPersons.indexOf(r.person) < 0 &&
                (allMatch || r.project === '其他')) {
              prevPersons.push(r.person);
            }
          });
          // 转发嵌套时“都是…”在单独一条消息里：补前面同客户没项目（其他）的人，
          // 如无生日只有地址的单；已算过项目的人不全批误加
          if (allMatch) {
            records.slice(0, msgStart).forEach(function (r) {
              if (r.customer === (msg.customer || '') && r.project === '其他' &&
                  r.person && r.person !== '合单' && prevPersons.indexOf(r.person) < 0) {
                prevPersons.push(r.person);
              }
            });
          }
          if (allProjects.length && prevPersons.length) {
            // 这些人之前没项目记的“其他/待确认”撤掉，换成共享项目（保留根数）
            var rootKeep = {};
            for (var ri = records.length - 1; ri >= 0; ri--) {
              if ((records[ri].project === '其他' || records[ri].project === '待确认') &&
                  records[ri].customer === (msg.customer || '') &&
                  prevPersons.indexOf(records[ri].person) >= 0) {
                if (records[ri].unit === '根') rootKeep[records[ri].person] = records[ri].qty;
                records.splice(ri, 1);
              }
            }
            if (report) {
              report.unrecognized = report.unrecognized.filter(function (x) {
                return !prevPersons.some(function (person) {
                  return x.indexOf(person) === 0 && x.indexOf('没认出项目') >= 0;
                });
              });
            }
            allProjects.forEach(function (p) {
              prevPersons.forEach(function (person) {
                // 已经算过这个项目的人不重复算
                var already = records.some(function (r) {
                  return r.customer === (msg.customer || '') &&
                    r.person === person && r.project === p.project;
                });
                if (!already) {
                  var useRoot = rootKeep[person] != null && p.qty === 1;
                  records.push({ customer: msg.customer || '', person: person,
                    project: p.project, qty: useRoot ? rootKeep[person] : p.qty,
                    unit: useRoot ? '根' : p.unit });
                }
              });
            });
            if (allMatch) pendingAll = allProjects;
            noteAndFlush(msgStart, msg.customer || '');
            return;
          }
          if (allMatch && allProjects.length) { pendingAll = allProjects; return; }
        }
        // 日期碎片条（日期+属X+项目 / 纯日期 / 日期+时间，姓名在上一条）：
        // 归同客户最早待配的姓名（连续多人按顺序配对），没有待配就归最近一个人；
        // 前面还没有人就排队等下一个人。夹闲聊/别的客户都不中断，绝不生成无名条。
        if (hasDate(entry) && !CANCEL_RE.test(entry) && !CHANGE_RE.test(entry) &&
            !explicitNames(entry).length &&
            !findPersons(entry, scanProjects(entry)).length &&
            !findNameNoDate(entry, scanProjects(entry)).length) {
          var dateCust = msg.customer || '';
          var dateProjects = applyCancelChange(entry, scanProjects(entry));
          validateEntry(entry, report);
          var nameQueue = pendingNameByCustomer[dateCust];
          var dateOwner = nameQueue && nameQueue.length ? nameQueue.shift() :
            (lastPersonByCustomer[dateCust] ||
             (lastPersonOverall && lastPersonOverall.person));
          if (dateOwner) {
            assignDateProjects(dateOwner, dateCust, dateProjects);
          } else {
            var dq2 = pendingDateByCustomer[dateCust] ||
              (pendingDateByCustomer[dateCust] = []);
            dq2.push({ projects: dateProjects, entry: entry.split('\n')[0] });
          }
          entryHistory.push({ start: entryStart, end: records.length });
          return;
        }
        // 全家项目在名单后面：以上一家9口点大蜡烛/全家挂灯笼/全家点健康蜡烛
        // 没写每人一个就是家庭共用1份合并一条，不按人数翻倍
        var familyProjects = scanProjects(entry);
        if (familyProjects.length && !explicitNames(entry).length &&
            /^(?:以上)?(?:一家\d*口|全家|一家)[，,、:：\s]/.test(entry.trim()) ||
            (familyProjects.length && !explicitNames(entry).length &&
             /^全家(?:挂灯笼|健康蜡烛|点|祈愿)/.test(entry.trim()))) {
          var familyPersons = [];
          records.slice(msgStart).forEach(function (r) {
            if (r.person && r.person !== '合单' && r.person.indexOf('+') < 0 &&
                familyPersons.indexOf(r.person) < 0) familyPersons.push(r.person);
          });
          if (familyPersons.length) {
            var famEach = /每人|各人|各一份|各一个/.test(entry);
            familyProjects.forEach(function (fp) {
              var unitF = /蜡烛|法蜡/.test(fp.project) && fp.unit === '份' ? '根' : fp.unit;
              if (!famEach && familyPersons.length > 1) {
                // 家庭共用1份：合并一条，不翻倍（各人已写同一项目则各算，不加）
                var allOwnF = familyPersons.every(function (person) {
                  return records.slice(msgStart).some(function (r) {
                    return r.person === person && r.project === fp.project;
                  });
                });
                if (!allOwnF) {
                  records.push({ customer: msg.customer || '',
                    person: familyPersons.join('+'), project: fp.project,
                    qty: fp.qty, unit: unitF });
                }
                return;
              }
              familyPersons.forEach(function (person) {
                var alreadyF = records.some(function (r) {
                  return r.customer === (msg.customer || '') && r.person === person &&
                    r.project === fp.project;
                });
                if (!alreadyF) {
                  records.push({ customer: msg.customer || '', person: person,
                    project: fp.project, qty: fp.qty, unit: unitF });
                }
              });
            });
            entryHistory.push({ start: entryStart, end: records.length });
            return;
          }
        }
        // 纯项目条（消灾符/学业符/化凶星/补财库9桶金…单独成条）：
        // 归同客户最近一个人；前面还没有人就排队等下一个人，不生成无名条
        var pureProjects = pureProjectsOf(entry);
        if (pureProjects) {
          var custKey = msg.customer || '';
          var ownerPerson = lastPersonByCustomer[custKey] ||
            (lastPersonOverall && lastPersonOverall.person);
          var ownerCustomer = lastPersonByCustomer[custKey] ? custKey
            : (lastPersonOverall ? lastPersonOverall.customer : custKey);
          if (ownerPerson) {
            pureProjects.forEach(function (p) {
              records.push({ customer: ownerCustomer, person: ownerPerson,
                project: p.project, qty: p.qty, unit: p.unit });
            });
            entryHistory.push({ start: entryStart, end: records.length });
          } else {
            // 前面没人：这是项目组头，后面连续无项目的人都算它
            var head2 = groupHeadByCustomer[custKey] ||
              (groupHeadByCustomer[custKey] = { projects: [], appliedFirst: false,
                used: false, entry: entry.split('\n')[0], customer: custKey });
            pureProjects.forEach(function (p) {
              head2.projects.push({ project: p.project, qty: p.qty, unit: p.unit });
            });
          }
          return;
        }
        parseEntry(msg.customer, entry, records, report);
        // “都是X”在前面：这一条没项目的人补 X
        if (pendingAll) {
          for (var pi = records.length - 1; pi >= entryStart; pi--) {
            if (records[pi].project === '其他' || records[pi].project === '待确认') {
              var person2 = records[pi].person, qty2 = records[pi].qty, unit2 = records[pi].unit;
              records.splice(pi, 1);
              pendingAll.forEach(function (p) {
                records.push({ customer: msg.customer || '', person: person2,
                  project: p.project, qty: p.qty === 1 ? qty2 : p.qty,
                  unit: p.qty === 1 ? unit2 : p.unit });
              });
            }
          }
        }
        noteAndFlush(entryStart, msg.customer || '',
          { hasDate: hasDate(entry) });
        // 姓名先发、还没日期/项目的人排队等日期条按顺序配对
        if (!hasDate(entry) && !scanProjects(entry).length) {
          records.slice(entryStart).forEach(function (r) {
            if (r.person && r.person !== '合单' && r.project === '其他') {
              var nq = pendingNameByCustomer[msg.customer || ''] ||
                (pendingNameByCustomer[msg.customer || ''] = []);
              nq.push(r.person);
            }
          });
        }
        if (records.length > entryStart) {
          entryHistory.push({ start: entryStart, end: records.length });
        }
      });
    });
    // 排队的日期条到最后也没等到同客户的人：真没姓名，保留合单并明确提示核对
    Object.keys(pendingDateByCustomer).forEach(function (custKey) {
      pendingDateByCustomer[custKey].forEach(function (dq) {
        // 往前后找：有没项目的人先归他，其次归最近一个人，都没有才合单提醒
        var otherRec = records.filter(function (r) {
          return r.project === '其他' && (r.customer || '') === custKey;
        })[0] || records.filter(function (r) { return r.project === '其他'; })[0];
        var ownerD = otherRec ? otherRec.person :
          (lastPersonOverall && lastPersonOverall.person);
        if (ownerD && dq.projects.length) {
          dq.projects.forEach(function (p) {
            records.push({ customer: otherRec ? otherRec.customer : custKey,
              person: ownerD, project: p.project, qty: p.qty, unit: p.unit });
          });
          return;
        }
        if (report) report.unrecognized.push(dq.entry + '（没认出姓名，请核对）');
        dq.projects.forEach(function (p) {
          records.push({ customer: custKey, person: '合单',
            project: p.project, qty: p.qty, unit: p.unit });
        });
      });
    });
    // 项目组头到最后也没等到人：保留合单并提醒核对，不串给别的客户
    Object.keys(groupHeadByCustomer).forEach(function (custKey) {
      var head3 = groupHeadByCustomer[custKey];
      if (head3.used) return;
      var otherRec3 = records.filter(function (r) {
        return r.project === '其他' && (r.customer || '') === custKey;
      })[0] || records.filter(function (r) { return r.project === '其他'; })[0];
      var ownerH = otherRec3 ? otherRec3.person :
        (lastPersonOverall && lastPersonOverall.person);
      if (ownerH && head3.projects.length) {
        head3.projects.forEach(function (p) {
          records.push({ customer: otherRec3 ? otherRec3.customer : custKey,
            person: ownerH, project: p.project, qty: p.qty, unit: p.unit });
        });
        return;
      }
      if (report) report.unrecognized.push(head3.entry + '（没认出姓名）');
      head3.projects.forEach(function (p) {
        records.push({ customer: custKey, person: '合单',
          project: p.project, qty: p.qty, unit: p.unit });
      });
    });
    // 健康简称上下文归类（谨慎）：同客户只有一种健康产品时，裸「健康」并入它
    // （健康+健康桶=健康桶，健康+健康符=健康符，健康+健康卷=健康卷）；
    // 多种并存或一种都没有时保留「健康」不硬猜，健康桶本身不改名
    // 共用项目只算一次：头香9组名单每人被算9组时合并成一笔共用；
    // 名单后面没项目的人并入共用记录姓名，不报没写项目
    for (var si = records.length - 1; si > 0; si--) {
      var curR = records[si], prevR = records[si - 1];
      if (curR.project === '其他' && prevR.qty > 1 && prevR.unit === '组' &&
          (curR.customer || '') === (prevR.customer || '') &&
          prevR.person.split('+').indexOf(curR.person) < 0) {
        prevR.person += '+' + curR.person;
        records.splice(si, 1);
      } else if (curR.qty > 1 && curR.unit === '组' &&
          prevR.project === curR.project && prevR.unit === curR.unit &&
          prevR.qty === curR.qty &&
          (curR.customer || '') === (prevR.customer || '') &&
          prevR.person !== curR.person) {
        curR.person.split('+').forEach(function (nm) {
          if (prevR.person.split('+').indexOf(nm) < 0) prevR.person += '+' + nm;
        });
        records.splice(si, 1);
      }
    }
    normalizeHealthInPlace(records);
    // 凡有名字一定有项目：无项目的人先在同客户前后找最近的项目，
    // 同客户找不到用同批最常见项目兜底，补上的都标 inferred（推测），
    // 不再报「没写项目」。整批一个真项目都没有时保留「其他（推测）」，
    // 等 app 跨段合并后再用整批项目补（resolveInferredProjects 可重跑）。
    resolveInferredProjects(records);
    // 没人名不要管不统计（C. 定）：到最后还归不到真人的项目（合单/
    // 空名/祈福假名）直接删，不进汇总也不报没认出姓名；能归到真人
    // 的前面已经归了。共用名单里混的合单只剔掉那一段。
    records = records.filter(function (r) {
      var parts = String(r.person || '').split('+').filter(function (nm) {
        return nm && nm !== '合单' && !isSuspiciousName(nm);
      });
      if (!parts.length) return false;
      r.person = parts.join('+');
      return true;
    });
    if (report) {
      report.unrecognized = report.unrecognized.filter(function (x) {
        return x.indexOf('没认出姓名') < 0;
      });
    }
    var merged = [], seen = Object.create(null), wishNames = Object.create(null);
    records.forEach(function (r) {
      if (r.wishOnly && r.project === '其他') {
        wishNames[r.person] = 1; return; // 只有祝愿：不生成项目
      }
      if (!(r.qty > 0)) return; // 0份不算，也不生成待确认
      if (r.qty > 999 && report) {
        report.unrecognized.push(r.person + ' ' + r.project + r.qty + r.unit + '（数量过大，请核对是不是金额）');
      }
      var k = [r.customer, r.person, r.project, r.unit].join('|');
      if (seen[k]) seen[k].qty += r.qty;
      else { seen[k] = r; merged.push(r); }
    });
    // 静默丢单兜底：原文里姓名+性别+生肖+生日样的人，最后没进记录的
    // 报出来核对（取消整条消息/已撤单的人不报，少报错）
    if (report) {
      var recordedNames = Object.create(null);
      merged.forEach(function (r) {
        String(r.person || '').split('+').forEach(function (nm) {
          recordedNames[nm] = 1;
        });
      });
      heldStack.forEach(function (h) {
        h.records.forEach(function (r) {
          String(r.person || '').split('+').forEach(function (nm) {
            recordedNames[nm] = 1;
          });
        });
      });
      Object.keys(wishNames).forEach(function (nm) {
        recordedNames[nm] = 1; // 祝愿-only的人不报没统计到
      });
      mergedMsgs.forEach(function (msg) {
        if (CANCEL_RE.test(msg.body || '')) return;
        (msg.body || '').split('\n').forEach(function (raw) {
          var line = raw.trim();
          if (!line) return;
          if (!/(\d{4}\s*年|[一二三四五六七八九零〇]{4}年|\d{4}\s*[-.\/]\s*\d{1,2})/.test(line)) return;
          var nm = line.match(/(?:^|[\s，,、:：🧧✅])([\u4e00-\u9fa5]{2,4})[，,、\s]*[男女][，,、\s]*[鼠牛虎兔龙龍蛇马馬羊猴鸡雞狗猪豬]/);
          if (!nm || isChatLine(line) || isSummaryLine(line)) return;
          if (!nm || isSuspiciousName(nm[1]) || recordedNames[nm[1]]) return;
          if (report.unrecognized.some(function (x) {
            return x.indexOf(nm[1]) >= 0;
          })) return; // 已有这人的核对提醒，不重复报
          report.unrecognized.push(nm[1] + '（没统计到，请核对）');
          recordedNames[nm[1]] = 1;
        });
      });
    }
    return merged;
  }

  // 项目名归一：桶/桶金是补财库单位不是项目名，旧记录里存的也并回补财库；
  // 消灾是消灾符简称、太岁是化太岁简称，旧记录汇总时也并过去
  function normalizeProject(project) {
    if (project === '桶' || project === '桶金') return '正常补财库';
    if (project === '一对一') return '普通一对一补财库';
    if (project === '消灾' || project === '消災') return '消灾符';
    if (project === '太岁' || project === '太歲') return '化太岁';
    if (project === '清水寺健康符' || project === '清水寺健康' ||
        project === '清水健康') return '健康符';
    if (project === '全家福挂灯笼' || project === '全家灯笼' || project === '灯笼') return '挂灯笼';
    if (project === '健康法蜡') return '健康蜡烛';
    if (project === '学业' || project === '學業') return '学业符';
    if (project === '事业' || project === '事業') return '事业符';
    return project;
  }

  // 无品名延续单检测（v3.68，C. 定）：有人名数量但没写品名、靠上下文
  // 推测归类的记录（inferred）不能默默自动归类，粘贴后必须弹窗问
  // 「没写品名算哪个？」——本批只有一个品名也要问。返回无品名条数/
  // 数量和本批已出现的品名选项（按出现顺序，健康法蜡已归一健康蜡烛）。
  function unnamedProjectInfo(records) {
    var projects = [], seen = Object.create(null);
    var count = 0, qty = 0, groups = Object.create(null);
    (records || []).forEach(function (r) {
      if (!r || !(r.qty > 0)) return;
      if (r.inferred) {
        var g = r.inferredGroup || ((r.customer || '') + '|' + r.person);
        if (!groups[g]) { groups[g] = 1; count += 1; qty += r.qty; }
        return;
      }
      var p = normalizeProject(r.project);
      if (!p || p === '其他' || p === '待确认') return;
      if (!seen[p]) { seen[p] = 1; projects.push(p); }
    });
    return { count: count, qty: qty, projects: projects };
  }

  // 弹窗选定后把本批无品名单统一归到所选品名（只作用这一批，不存
  // 默认）：同一条展开的多项收成一条（数量取该条原数量），去掉推测
  // 标记；手动写的品名同样走归一（健康法蜡=健康蜡烛）。
  function applyUnnamedProject(records, project) {
    var chosen = normalizeProject(String(project || '').trim()
      .replace(/健康法蜡/g, '健康蜡烛'));
    if (!chosen) return records;
    var out = [], doneGroups = Object.create(null);
    (records || []).forEach(function (r) {
      if (!r || !r.inferred) { out.push(r); return; }
      var g = r.inferredGroup || ((r.customer || '') + '|' + r.person);
      if (doneGroups[g]) return; // 同一条展开的其余项丢弃，不翻倍
      doneGroups[g] = 1;
      var c = {}; for (var k in r) c[k] = r[k];
      delete c.inferred; delete c.inferredGroup;
      c.project = chosen;
      if (/蜡烛|法蜡/.test(chosen) && (c.unit || '份') === '份') c.unit = '根';
      out.push(c);
    });
    return out;
  }

  // 健康简称上下文归类（谨慎）：按客户看，同客户只有一种健康产品
  // （健康桶/健康符/健康卷）时裸「健康」并入那一种；多种并存或没有时
  // 保留「健康」不硬猜。健康桶本身是独立产品，不改名成卷/符。
  function normalizeHealthInPlace(records) {
    var kindsByCustomer = Object.create(null);
    (records || []).forEach(function (r) {
      var p = normalizeProject(r.project);
      if (p === '健康桶' || p === '健康符' || p === '健康卷') {
        var cust = r.customer || '';
        if (!kindsByCustomer[cust]) kindsByCustomer[cust] = Object.create(null);
        kindsByCustomer[cust][p] = 1;
      }
    });
    (records || []).forEach(function (r) {
      if (r.project !== '健康') return;
      if ((r.unit || '份') === '桶') { r.project = '健康桶'; return; }
      var kinds = kindsByCustomer[r.customer || ''];
      if (!kinds) return;
      var list = Object.keys(kinds);
      if (list.length !== 1) return;
      r.project = list[0];
      if (list[0] === '健康桶' && (r.unit || '份') === '份') r.unit = '桶';
    });
    return records;
  }
  function normalizedCopy(records) {
    return normalizeHealthInPlace((records || []).map(function (r) {
      var c = {}; for (var k in r) c[k] = r[k];
      c.project = normalizeProject(c.project);
      if (/蜡烛|法蜡/.test(c.project) && (c.unit || '份') === '份') c.unit = '根';
      return c;
    })).filter(function (r) {
      // 旧记录的「其他」不进汇总；推测补的「其他（推测）」是真人真单，要算
      // 平安/财运是愿望碎项不是项目，不进汇总（平安符是真项目保留）
      if (r.project === '平安' || r.project === '财运' || r.project === '財運') return false;
      return r.project !== '其他' || r.inferred;
    });
  }

  // 一个人做了哪些项目：按 项目+客户+单位 合并数量（点人名展开用）。
  // records 传当前筛选后的记录，展开内容与汇总口径一致。
  function personDetail(records, person) {
    var map = Object.create(null);
    normalizedCopy(records).forEach(function (r) {
      if (!r || r.person !== person || !(r.qty > 0)) return;
      var project = normalizeProject(r.project);
      var customer = r.customer || '未识别客户';
      var unit = r.unit || '份';
      var k = [project, customer, unit].join('|');
      if (!map[k]) {
        map[k] = { project: project, customer: customer, qty: 0, unit: unit,
          count: 0, inferred: false };
      }
      map[k].qty += r.qty;
      map[k].count += 1;
      if (r.inferred) map[k].inferred = true;
    });
    // 明细按原文顺序（首次出现），不按数量/人名排序
    return Object.keys(map).map(function (k) { return map[k]; });
  }

  function summarize(records) {
    records = normalizedCopy(records);
    function agg(keyFn, keepOrder) {
      // 无原型对象：项目/客户名叫 __proto__ 也不会污染汇总
      var map = Object.create(null), order = [];
      records.forEach(function (r) {
        var k = keyFn(r);
        if (!map[k]) {
          map[k] = { name: k, qty: 0, count: 0, units: Object.create(null) };
          order.push(k);
        }
        map[k].qty += r.qty; map[k].count += 1;
        var u = r.unit || '份';
        map[k].units[u] = (map[k].units[u] || 0) + r.qty;
      });
      var rows = order.map(function (k) { return map[k]; });
      // 明细/按人按原文顺序（首次出现），不按人名/数量排序；
      // 按项目/按客户汇总仍按数量从大到小方便看大头
      return keepOrder ? rows : rows.sort(function (a, b) { return b.qty - a.qty; });
    }
    return {
      byProject: agg(function (r) { return normalizeProject(r.project); }),
      byCustomer: agg(function (r) { return r.customer || '未识别客户'; }),
      byPerson: agg(function (r) { return r.person; }, true),
      totalQty: records.reduce(function (s, r) { return s + r.qty; }, 0),
      totalCount: records.length
    };
  }

  // 整体汇总（表格图片/CSV 末尾用）：每项目总份数，与汇总页「按项目」同一口径
  // （直接取 summarize().byProject，排序也一致）。补财库正常/普通一对一/至尊
  // 本来就是三个项目名，天然分开；同一项目份和桶都有时 units 分开列，不混加。
  function overallSummary(records) {
    return summarize(records || []).byProject.map(function (r) {
      var units = Object.keys(r.units).map(function (u) {
        return { unit: u, qty: r.units[u] };
      });
      return {
        project: r.name, qty: r.qty, count: r.count, units: units,
        // 图片里直接显示的写法，如「12份 + 12桶」「18桶」
        text: units.map(function (x) { return x.qty + x.unit; }).join(' + ')
      };
    });
  }

  // CSV 导出行：明细在前，末尾空一行接「整体汇总」区。
  // 汇总区沿用明细的 项目/数量/单位 三列对齐；多单位项目一行一个单位，
  // 最后加一行合计（与汇总页合计一致）。records 传当前筛选后的记录。
  function csvExportRows(records) {
    records = normalizedCopy(records);
    var rows = [['日期', '客户', '姓名', '项目', '数量', '单位']].concat(
      records.map(function (r) {
        return [r.date || '', r.customer || '', r.person,
          normalizeProject(r.project) + (r.inferred ? '（推测）' : ''),
          r.qty, r.unit || '份'];
      }));
    rows.push([]);
    rows.push(['整体汇总', '', '', '', '', '']);
    overallSummary(records).forEach(function (r) {
      r.units.forEach(function (x) {
        rows.push(['', '', '', r.project, x.qty, x.unit]);
      });
    });
    rows.push(['合计', '', '', '',
      records.reduce(function (s, r) { return s + r.qty; }, 0), '']);
    return rows;
  }

  // 带未识别报告：records + 需要人工核对的行
  function parseWithReport(text) {
    var report = { unrecognized: [] };
    var records = parseOrders(text, report);
    var seen = {};
    report.unrecognized = report.unrecognized.filter(function (x) {
      if (seen[x]) return false; seen[x] = 1; return true;
    }).slice(0, 50);
    return { records: records, unrecognized: report.unrecognized,
      deduped: report.deduped || 0 };
  }

  // 同一批在输入框里粘了两遍（追加粘贴没清框）：正文归一化后正好是两份一样的，
  // 只留一份，免得一导入数字翻倍。批内合法重复消息不受影响（整批完全重复才触发）。
  function dedupeDoubledText(text) {
    // 只认原文一字不差粘了两遍；归一化后相同但客户/时间不同是两批，不能砍半丢单
    var lines = String(text).split('\n');
    var total = lines.reduce(function (a, l) { return a + l.length + 1; }, 0);
    var acc = 0;
    for (var k = 1; k < lines.length; k++) {
      acc += lines[k - 1].length + 1;
      if (acc < total / 2 - 2) continue;
      if (acc > total / 2 + 2) break;
      var cand = lines.slice(0, k).join('\n').trim();
      var rest = lines.slice(k).join('\n').trim();
      if (cand && cand === rest) return cand;
    }
    return text;
  }

  // 大批分段：只在消息边界切（发送人+时间行 / 标签姓名段 / 波浪线分隔），
  // 绝不从一条订单中间切断丢人；单条超长也整条保留不截断
  function splitChunks(text, maxLen) {
    maxLen = maxLen || 50000;
    var src = String(text || '');
    if (src.length <= maxLen) return src.trim() ? [src] : [];
    var lines = src.replace(/\r\n?/g, '\n').split('\n');
    function isBoundary(i) {
      var t = (lines[i] || '').trim();
      if (!t) return false;
      if (/^[~～\-—=_*·.。\s]{3,}$/.test(t)) return true;
      var next = (lines[i + 1] || '').trim();
      if (next && DATETIME_LINE.test(next) && !hasDate(t) &&
          !scanProjects(t).length && !isChatLine(t) &&
          !/^(?:项目|項目)\s*[:：=]/.test(t)) return true;
      if (DATETIME_LINE.test(t)) return true;
      // 无发送人头的标签段：空行后姓名：另起一段
      if (/^(?:客户姓名|报单姓名|下单姓名|姓名|名字)\s*[:：=]/.test(t) &&
          !(lines[i - 1] || '').trim()) return true;
      return false;
    }
    var chunks = [], cur = [];
    var curLen = 0;
    for (var i = 0; i < lines.length; i++) {
      if (curLen > maxLen && isBoundary(i)) {
        chunks.push(cur.join('\n')); cur = []; curLen = 0;
      }
      cur.push(lines[i]); curLen += lines[i].length + 1;
    }
    if (cur.join('\n').trim()) chunks.push(cur.join('\n'));
    return chunks;
  }

  var api = {
    parseOrders: parseOrders, parseWithReport: parseWithReport,
    summarize: summarize, personDetail: personDetail,
    overallSummary: overallSummary, csvExportRows: csvExportRows,
    cnNumber: cnNumber,
    splitMessages: splitMessages, scanProjects: scanProjects,
    normalizeBatch: normalizeBatch, batchFingerprint: batchFingerprint,
    batchFingerprintRaw: batchFingerprintRaw, version: PARSER_VERSION,
    batchFingerprintLegacy: batchFingerprintLegacy,
    dedupeDoubledText: dedupeDoubledText, splitChunks: splitChunks,
    dedupeForwardedMessages: dedupeForwardedMessages,
    resolveInferredProjects: resolveInferredProjects,
    unnamedProjectInfo: unnamedProjectInfo,
    applyUnnamedProject: applyUnnamedProject,
    normalizeProject: normalizeProject
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.TongjiParser = api;
})(typeof window !== 'undefined' ? window : globalThis);
