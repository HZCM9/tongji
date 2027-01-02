(function () {
  'use strict';
  var KEY = 'tongji-records-v1';
  var BATCH_KEY = 'tongji-batch-keys-v1';
  var IMPORT_KEY = 'tongji-imports-v1'; // 导入历史（撤销用，刷新页面也能撤）
  var DETAIL_CAP = 200; // 明细先显示200条，大批量不卡
  var droppedOnLoad = 0;
  var records = load();
  var batchKeys = loadBatchKeys();
  var lastBlob = null;
  var importHistory = loadImportHistory(); // [{ids,fingerprint,legacy,addedKey}]，撤销逐批往回撤
  var AI_KEY = 'tongji-ai-override-v1';
  var aiOverride = loadAiOverride(); // AI修正汇总的差值覆盖（可还原程序数）
  // AI 复核开关（v3.70）：默认关闭，用户自己打开才发原文给 AI 复核，
  // 选择记本机。关着只用程序数，原文不发出去。
  var AI_SWITCH_KEY = 'tongji-ai-verify-on-v1';
  var aiVerifyOn = false;
  try { aiVerifyOn = localStorage.getItem(AI_SWITCH_KEY) === '1'; } catch (e) {}
  function loadAiOverride() {
    try {
      var v = JSON.parse(localStorage.getItem(AI_KEY) || 'null');
      return (v && Array.isArray(v.ids) && v.deltaProject && v.deltaCustomer) ? v : null;
    } catch (e) { return null; }
  }
  function saveAiOverride() {
    try {
      if (aiOverride) localStorage.setItem(AI_KEY, JSON.stringify(aiOverride));
      else localStorage.removeItem(AI_KEY);
    } catch (e) {}
  }
  // 把 AI 修正差值叠到汇总上：只有这批记录全在当前筛选里才叠，
  // 明细/按人仍是程序记录，汇总按项目/按客户/合计用修正版。
  function applyAiDelta(s, rows) {
    if (!aiOverride || !s) return s;
    var idSet = {};
    rows.forEach(function (r) { idSet[r.id] = 1; });
    if (!aiOverride.ids.every(function (id) { return idSet[id]; })) return s;
    function adj(list, delta) {
      var map = {}, order = [];
      list.forEach(function (r) {
        var c = {}; for (var k in r) c[k] = r[k];
        map[r.name] = c; order.push(r.name);
      });
      Object.keys(delta).forEach(function (name) {
        if (!map[name]) { map[name] = { name: name, qty: 0, count: 0, units: {} }; order.push(name); }
        map[name].qty += delta[name];
      });
      return order.map(function (n) { return map[n]; })
        .filter(function (r) { return r.qty > 0; })
        .sort(function (a, b) { return b.qty - a.qty; });
    }
    s.byProject = adj(s.byProject, aiOverride.deltaProject);
    s.byCustomer = adj(s.byCustomer, aiOverride.deltaCustomer);
    s.totalQty += aiOverride.deltaTotal || 0;
    return s;
  }
  function showAiBox() {
    var box = document.getElementById('aiBox');
    if (!box) return;
    if (!aiOverride) { box.classList.add('hidden'); return; }
    box.classList.remove('hidden');
    document.getElementById('aiBoxText').textContent =
      'AI已修正，下面汇总用的是 AI 数。改了：' +
      (aiOverride.diffs || []).map(function (d) {
        return (d.kind === 'customer' ? '客户' : '项目') + '「' + d.name + '」程序' +
          d.program + '→AI' + d.ai;
      }).join('；') + '。';
  }
  var filter = { mode: 'all', date: '', search: '' };
  var detailLimit = DETAIL_CAP;
  var expandedDetail = Object.create(null); // 明细点人名展开：record id -> 1
  var expandedPerson = Object.create(null); // 汇总按人点人名展开：person -> 1

  function loadBatchKeys() {
    try {
      var v = JSON.parse(localStorage.getItem(BATCH_KEY) || '[]');
      return Array.isArray(v) ? v.filter(function (x) { return typeof x === 'string'; }) : [];
    } catch (e) { return []; }
  }
  function loadImportHistory() {
    try {
      var v = JSON.parse(localStorage.getItem(IMPORT_KEY) || '[]');
      if (!Array.isArray(v)) return [];
      return v.filter(function (x) {
        return x && Array.isArray(x.ids) && x.ids.length &&
          x.ids.every(function (id) { return typeof id === 'string'; });
      }).slice(-20);
    } catch (e) { return []; }
  }
  function saveImportHistory() {
    try { localStorage.setItem(IMPORT_KEY, JSON.stringify(importHistory.slice(-20))); } catch (e) {}
  }
  function refreshUndoBtn() {
    var btn = document.getElementById('btnUndo');
    if (!btn) return;
    var last = importHistory[importHistory.length - 1];
    btn.classList.toggle('hidden', !last);
    if (last) btn.textContent = '撤销上次导入（' + last.ids.length + '条' +
      (importHistory.length > 1 ? '，还能再撤' + (importHistory.length - 1) + '批' : '') + '）';
  }
  function saveBatchKeys() {
    try { localStorage.setItem(BATCH_KEY, JSON.stringify(batchKeys.slice(-500))); } catch (e) {}
  }
  function load() {
    var raw = null;
    try { raw = localStorage.getItem(KEY); } catch (e) {}
    if (!raw) return [];
    var v;
    try { v = JSON.parse(raw); } catch (e) {
      // 数据损坏：先把原文留一份再清空，不能静默覆盖丢数据
      try { localStorage.setItem(KEY + '-corrupt', raw); } catch (e2) {}
      setTimeout(function () {
        alert('本机记录数据损坏，已保留一份损坏副本。\n如果之前备份导出过，请用“备份导入”恢复。');
      }, 300);
      return [];
    }
    if (!Array.isArray(v)) return [];
    var out = [], seenIds = {};
    v.forEach(function (r) {
      var clean = TongjiUtil.sanitizeRecord(r, newId);
      if (!clean || seenIds[clean.id]) { droppedOnLoad++; return; }
      seenIds[clean.id] = 1;
      out.push(clean);
    });
    return out;
  }
  function newId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }
  if (droppedOnLoad) {
    setTimeout(function () { setSaveState('有 ' + droppedOnLoad + ' 条损坏记录已忽略'); }, 300);
  }

  // 记录先存本机（关页面/退出不消失）；配了后台接口再同步到服务器，见 BACKEND.md。
  var lastStorageAlert = 0;
  function save() {
    var text = JSON.stringify(records);
    try {
      localStorage.setItem(KEY, text);
      // 存储快满提醒：浏览器本机存储一般约5MB
      if (text.length > 4 * 1024 * 1024) {
        setSaveState('存储快满了，请备份导出后清空');
      } else {
        setSaveState('记录已保存');
      }
    } catch (e) {
      setSaveState('存储满了！请马上备份导出');
      // 弹窗节流：连点改数量时不要每下都弹
      if (Date.now() - lastStorageAlert > 60000) {
        lastStorageAlert = Date.now();
        alert('手机存储满了，记录可能没存上。\n请点“备份导出”保存一份，再清空旧记录。');
      }
      return false;
    }
    if (window.TONGJI_API_BASE) {
      fetch(window.TONGJI_API_BASE + '/api/records', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        credentials: 'omit', referrerPolicy: 'no-referrer',
        body: JSON.stringify({ records: records })
      }).then(function (resp) {
        setSaveState(resp.ok ? '记录已保存到后台' : '已存本机，后台同步失败');
      }).catch(function () { setSaveState('已存本机，后台同步失败'); });
    }
    return true;
  }
  function setSaveState(t) { document.getElementById('saveState').textContent = t; }
  // 本地日期（不能用UTC，凌晨会差一天）
  function localDate(d) {
    d = d || new Date();
    var m = String(d.getMonth() + 1), day = String(d.getDate());
    return d.getFullYear() + '-' + (m.length < 2 ? '0' + m : m) + '-' + (day.length < 2 ? '0' + day : day);
  }
  function today() { return localDate(); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  function filtered() {
    var y = new Date(); y.setDate(y.getDate() - 1);
    var yStr = localDate(y), tStr = today();
    return records.filter(function (r) {
      if (filter.mode === 'today' && r.date !== tStr) return false;
      if (filter.mode === 'yesterday' && r.date !== yStr) return false;
      if (filter.mode === 'date' && r.date !== filter.date) return false;
      if (filter.search) {
        var hay = (r.customer || '') + ' ' + r.person + ' ' + r.project;
        if (hay.indexOf(filter.search) < 0) return false;
      }
      return true;
    });
  }
  function filterLabel() {
    var parts = [];
    if (filter.mode === 'today') parts.push('只看今天');
    else if (filter.mode === 'yesterday') parts.push('只看昨天');
    else if (filter.mode === 'date') parts.push('只看 ' + filter.date);
    if (filter.search) parts.push('搜索“' + filter.search + '”');
    return parts.length ? '当前筛选：' + parts.join('，') + '（汇总/表格/导出都按筛选算）' : '';
  }

  function render() {
    var rows = filtered();
    var s = applyAiDelta(TongjiParser.summarize(rows), rows);
    var all = applyAiDelta(TongjiParser.summarize(records), records);
    var todayRows = records.filter(function (r) { return r.date === today(); });
    var ts = applyAiDelta(TongjiParser.summarize(todayRows), todayRows);
    document.getElementById('todayTotal').textContent = ts.totalQty + '（' + ts.totalCount + '条）';
    document.getElementById('allTotal').textContent = all.totalQty + '（' + all.totalCount + '条）';
    document.getElementById('filterNote').textContent = filterLabel();
    document.getElementById('sumFilterNote').textContent = filterLabel();
    document.getElementById('detailNote').textContent =
      '共 ' + rows.length + ' 条' + (rows.length > detailLimit
        ? '，先显示前 ' + detailLimit + ' 条' : '');
    var shown = rows.slice(0, detailLimit);
    document.getElementById('detailList').innerHTML = shown.length
      ? shown.map(function (r) {
          var open = !!expandedDetail[r.id];
          return '<div class="detail-row"><span>' + esc(r.date || '') + ' ' +
            esc(r.customer || '未识别客户') + ' · ' +
            personLink('detail', r.person, open, r.id) +
            ' · ' + esc(r.project) + (r.inferred ? '（推测）' : '') +
            '</span><span class="qty-ctl">' +
            '<button data-act="dec" data-id="' + esc(r.id) + '">－</button>' +
            '<b>' + esc(r.qty) + esc(r.unit) + '</b>' +
            '<button data-act="inc" data-id="' + esc(r.id) + '">＋</button>' +
            '<button data-act="del" data-id="' + esc(r.id) + '" class="del">删</button>' +
            '</span></div>' +
            (open ? personDetailHtml(rows, r.person) : '');
        }).join('')
      : '<div class="empty">没有符合的记录。</div>';
    var btnAll = document.getElementById('btnShowAll');
    btnAll.classList.toggle('hidden', !(rows.length > detailLimit));
    btnAll.textContent = '显示更多明细（还有 ' + (rows.length - detailLimit) + ' 条）';
    fill('sumProject', s.byProject); fill('sumCustomer', s.byCustomer);
    fill('sumPerson', s.byPerson, rows);
  }
  // 点人名展开/收起：名字做成绿色按钮，带小箭头，一眼能看出能点
  function personLink(where, person, open, id) {
    return '<button type="button" class="person-link" data-person-toggle="' + where + '"' +
      (id ? ' data-id="' + esc(id) + '"' : '') +
      ' data-person="' + esc(person) + '" aria-expanded="' + (open ? 'true' : 'false') + '"' +
      ' title="点名字看他做了哪些项目">' + esc(person) +
      ' <span class="person-caret">' + (open ? '▾' : '▸') + '</span></button>';
  }
  // 展开区：这个人做了哪些项目（项目 + 客户 + 数量），按当前筛选算
  function personDetailHtml(rows, person) {
    var items = TongjiParser.personDetail(rows, person);
    if (!items.length) {
      return '<div class="person-detail"><div class="person-detail-row empty">没有项目记录。</div></div>';
    }
    return '<div class="person-detail">' + items.map(function (it) {
      return '<div class="person-detail-row"><span>' + esc(it.project) +
        (it.inferred ? '（推测）' : '') +
        ' · 客户：' + esc(it.customer) + '</span><b>' +
        esc(it.qty) + esc(it.unit) + '</b></div>';
    }).join('') + '</div>';
  }
  function unitBreakdown(r) {
    if (!r.units) return '';
    var keys = Object.keys(r.units);
    if (keys.length < 2) return '';
    return '（' + keys.map(function (u) { return u + r.units[u]; }).join(' + ') + '）';
  }
  // personRows 不为空时（汇总按人）人名可点，展开他做了哪些项目
  function fill(id, rows, personRows) {
    var shown = rows.slice(0, DETAIL_CAP);
    var html = shown.length
      ? shown.map(function (r) {
          if (!personRows) {
            return '<div><span>' + esc(r.name) + esc(unitBreakdown(r)) + '</span><b>' + esc(r.qty) + '</b></div>';
          }
          var open = !!expandedPerson[r.name];
          return '<div><span>' + personLink('summary', r.name, open) +
            esc(unitBreakdown(r)) + '</span><b>' + esc(r.qty) + '</b></div>' +
            (open ? personDetailHtml(personRows, r.name) : '');
        }).join('')
      : '<div class="empty">暂无</div>';
    if (rows.length > DETAIL_CAP) {
      html += '<div class="empty">…还有 ' + (rows.length - DETAIL_CAP) + ' 项，搜索或导出看全部</div>';
    }
    document.getElementById(id).innerHTML = html;
  }

  // 撤销条：清空全部/删单条后 30 秒内可恢复
  var undoToast = document.createElement('div');
  undoToast.id = 'undoToast';
  undoToast.innerHTML = '<span></span><button type="button">撤销恢复</button>';
  undoToast.style.display = 'none';
  document.body.appendChild(undoToast);
  var undoAction = null, undoTimer = null;
  function showUndo(label, fn) {
    undoAction = fn;
    undoToast.querySelector('span').textContent = label;
    undoToast.style.display = 'flex';
    clearTimeout(undoTimer);
    undoTimer = setTimeout(function () {
      undoToast.style.display = 'none'; undoAction = null;
    }, 30000);
  }
  undoToast.querySelector('button').onclick = function () {
    if (undoAction) undoAction();
    undoAction = null;
    undoToast.style.display = 'none';
    clearTimeout(undoTimer);
  };

  // 明细点人名展开/收起他做了哪些项目；汇总按人同理
  document.getElementById('detailList').addEventListener('click', function (e) {
    var t = e.target.closest('button[data-person-toggle]');
    if (t) {
      if (expandedDetail[t.dataset.id]) delete expandedDetail[t.dataset.id];
      else expandedDetail[t.dataset.id] = 1;
      render();
      return;
    }
    var b = e.target.closest('button[data-act]');
    if (!b) return;
    var r = records.filter(function (x) { return x.id === b.dataset.id; })[0];
    if (!r) return;
    if (b.dataset.act === 'inc') { if (r.qty >= TongjiUtil.MAX_QTY) return; r.qty += 1; }
    else if (b.dataset.act === 'dec') { if (r.qty > 1) r.qty -= 1; else return; }
    else if (b.dataset.act === 'del') {
      if (!confirm('删掉这一条？\n' + (r.customer || '') + ' ' + r.person + ' ' + r.project + ' ' + r.qty + r.unit)) return;
      var idx = records.indexOf(r);
      records = records.filter(function (x) { return x.id !== r.id; });
      showUndo('已删一条', function () {
        records.splice(Math.min(idx, records.length), 0, r);
        save(); render();
      });
    }
    save(); render();
  });
  document.getElementById('btnShowAll').onclick = function () { detailLimit += 500; render(); };
  document.getElementById('sumPerson').addEventListener('click', function (e) {
    var t = e.target.closest('button[data-person-toggle]');
    if (!t) return;
    if (expandedPerson[t.dataset.person]) delete expandedPerson[t.dataset.person];
    else expandedPerson[t.dataset.person] = 1;
    render();
  });

  // 搜索 + 日期筛选
  var searchTimer = null;
  document.getElementById('search').addEventListener('input', function (e) {
    var v = e.target.value.trim();
    clearTimeout(searchTimer);
    searchTimer = setTimeout(function () {
      filter.search = v; detailLimit = DETAIL_CAP; render();
    }, 150);
  });
  document.querySelectorAll('.filter-btn').forEach(function (b) {
    b.onclick = function () {
      document.querySelectorAll('.filter-btn').forEach(function (x) { x.classList.remove('active'); });
      b.classList.add('active');
      filter.mode = b.dataset.filter; detailLimit = DETAIL_CAP; render();
    };
  });
  document.getElementById('btnFilterDate').onclick = function () {
    var v = document.getElementById('filterDate').value;
    if (!v) { alert('先选一个日期。'); return; }
    document.querySelectorAll('.filter-btn').forEach(function (x) { x.classList.remove('active'); });
    filter.mode = 'date'; filter.date = v; detailLimit = DETAIL_CAP; render();
  };

  function clearPaste() {
    var paste = document.getElementById('paste');
    paste.value = '';
    paste.dispatchEvent(new Event('input'));
  }
  var parsing = false;
  // 防叠加：已有旧记录时，新批先弹窗选替换/追加，默认推荐替换（清旧只算这批），
  // 不再默默叠到旧记录上算错钱。取消则文字留在框里，旧记录不动。
  var pendingBatch = null; // {found, fingerprint, legacy, failedChunks, unrecognized}
  var lastReplaced = null; // 替换前的旧批快照（只存内存，撤销导入/撤销条可恢复）
  function batchInfo(rows) {
    var customers = [], dates = [];
    rows.forEach(function (r) {
      var c = r.customer || '未识别客户';
      if (customers.indexOf(c) < 0) customers.push(c);
      if (r.date && dates.indexOf(r.date) < 0) dates.push(r.date);
    });
    dates.sort();
    return { customers: customers, dates: dates };
  }
  function infoText(rows, withDate) {
    var info = batchInfo(rows);
    var shown = info.customers.slice(0, 3).join('、');
    if (info.customers.length > 3) shown += ' 等' + info.customers.length + '个客户';
    var t = rows.length + '条（客户：' + shown;
    if (withDate && info.dates.length) {
      t += '；日期：' + info.dates[0] +
        (info.dates.length > 1 ? ' ~ ' + info.dates[info.dates.length - 1] : '');
    }
    return t + '）';
  }
  function hideBatchModal() {
    var m = document.getElementById('batchModal');
    if (m) m.classList.add('hidden');
  }
  // 无品名自动询问（v3.68，C. 定）：粘贴后只要有没写品名的人就弹窗
  // 问「没写品名算哪个？」，本批只有一个品名也要问；选项=本批已有
  // 品名 + 手动写，选择只作用这一批，不存默认、不写死某个群。
  var unnamedChoice = null; // {onChoose, onCancel}
  function hideUnnamedModal() {
    var m = document.getElementById('unnamedModal');
    if (m) m.classList.add('hidden');
    unnamedChoice = null;
  }
  function showUnnamedModal(info, onChoose, onCancel) {
    unnamedChoice = { onChoose: onChoose, onCancel: onCancel };
    document.getElementById('unnamedModalText').textContent =
      '这批有 ' + info.count + ' 条没写品名（共 ' + info.qty +
      '），算哪个品？选完才出汇总，只算这一批。';
    var box = document.getElementById('unnamedOptions');
    box.innerHTML = '';
    info.projects.forEach(function (name) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn primary big block';
      b.textContent = name;
      b.onclick = function () {
        var cb = unnamedChoice && unnamedChoice.onChoose;
        hideUnnamedModal();
        if (cb) cb(name);
      };
      box.appendChild(b);
    });
    document.getElementById('unnamedManual').value = '';
    document.getElementById('unnamedModal').classList.remove('hidden');
    document.getElementById('parseMsg').textContent =
      '有没写品名的，先在弹窗里选算哪个品，选完才出汇总。';
    var first = box.querySelector('button');
    if (first && first.focus) first.focus();
  }
  var btnUnnamedManual = document.getElementById('btnUnnamedManual');
  if (btnUnnamedManual) btnUnnamedManual.onclick = function () {
    var v = document.getElementById('unnamedManual').value.trim();
    if (!v) { alert('先写品名，或者点上面的品名。'); return; }
    var cb = unnamedChoice && unnamedChoice.onChoose;
    hideUnnamedModal();
    if (cb) cb(v);
  };
  var btnUnnamedCancel = document.getElementById('btnUnnamedCancel');
  if (btnUnnamedCancel) btnUnnamedCancel.onclick = function () {
    var cb = unnamedChoice && unnamedChoice.onCancel;
    hideUnnamedModal();
    if (cb) cb();
  };
  function showBatchModal() {
    var oldInfo = batchInfo(records);
    var newInfo = batchInfo(pendingBatch.found);
    var sameCustomer = newInfo.customers.some(function (c) {
      return oldInfo.customers.indexOf(c) >= 0;
    });
    document.getElementById('batchModalText').textContent =
      '旧记录：' + infoText(records, true) + '\n' +
      '这批新识别：' + infoText(pendingBatch.found, false) + '\n' +
      '不选清楚会叠在一起，数量就算错了。\n' +
      '默认选「替换」：清掉旧的，只算这批。' +
      '\n这批新汇总：' + TongjiParser.summarize(pendingBatch.found).byProject
        .slice(0, 8).map(function (r) { return r.name + r.qty; }).join('、') +
      (pendingBatch.upgraded
        ? '\n这批旧版算过，已用新版自动重算；选「替换」只算新结果。' : '') +
      (pendingBatch.unrecognized && pendingBatch.unrecognized.length
        ? '\n这批有 ' + pendingBatch.unrecognized.length + ' 条没认全，选完看下面黄色框核对。' : '') +
      (sameCustomer && !pendingBatch.upgraded ? '\n和旧记录有同客户，如果这批是同一批的后半段，选「追加」。' : '');
    document.getElementById('batchModal').classList.remove('hidden');
    // 没选之前汇总还是旧的，明说，免得抄走旧汇总以为新版没生效（v3.61）
    document.getElementById('parseMsg').textContent =
      '弹窗里选「替换」只算这批，选「追加」旧+新一起算。没选之前，下面汇总还是旧的。';
    var btn = document.getElementById('btnBatchReplace');
    if (btn && btn.focus) btn.focus();
  }
  // 没认全提示（写错/属相/日期/数量核对）：识别完立刻显示，不等弹窗选择，
  // 有提示时停在提示处，不自动滚走（v3.65 恢复：之前粘贴后滚到表格按钮，
  // 提示在上面被滚过去了，看起来像提示没了）
  function showUnrecognized(list) {
    var box = document.getElementById('unrecBox');
    if (!box) return false;
    if (list && list.length) {
      document.getElementById('unrecList').innerHTML =
        list.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('');
      box.classList.remove('hidden');
      return true;
    }
    box.classList.add('hidden');
    return false;
  }
  function commitBatch(mode) {
    var batch = pendingBatch;
    pendingBatch = null;
    hideBatchModal();
    if (!batch) return;
    var msg = document.getElementById('parseMsg');
    var found = batch.found;
    var hadOld = records.length;
    var snapshot = null;
    var removedOld = 0, keptOld = hadOld;
    if (mode === 'replace' && hadOld) {
      snapshot = { records: records, batchKeys: batchKeys, importHistory: importHistory };
      records = []; batchKeys = []; importHistory = [];
      removedOld = hadOld; keptOld = 0;
      expandedDetail = Object.create(null); expandedPerson = Object.create(null);
    } else if (mode === 'autoReplace' && hadOld) {
      // 自动替换（v3.61）：只换掉旧版那批的记录，其他批保留；
      // 认不出旧批是哪几条（历史丢了）才全换。快照留着可撤销恢复。
      snapshot = { records: records, batchKeys: batchKeys, importHistory: importHistory };
      if (batch.replaceIds) {
        var rm = batch.replaceIds;
        removedOld = records.filter(function (r) { return rm.indexOf(r.id) >= 0; }).length;
        records = records.filter(function (r) { return rm.indexOf(r.id) < 0; });
        keptOld = records.length;
        importHistory = importHistory.filter(function (e) {
          return !e.ids.every(function (id) { return rm.indexOf(id) >= 0; });
        });
        if (batch.rawFingerprint) {
          batchKeys = batchKeys.filter(function (k) {
            return k !== batch.rawFingerprint &&
              k.slice(-batch.rawFingerprint.length - 1) !== '|' + batch.rawFingerprint;
          });
        }
      } else {
        records = []; batchKeys = []; importHistory = [];
        removedOld = hadOld; keptOld = 0;
        expandedDetail = Object.create(null); expandedPerson = Object.create(null);
      }
    }
    var ids = [];
    found.forEach(function (r) {
      r.date = today(); r.id = newId(); ids.push(r.id); records.push(r);
    });
    if (!save()) {
      if (snapshot) {
        records = snapshot.records; batchKeys = snapshot.batchKeys;
        importHistory = snapshot.importHistory;
      } else {
        records = records.filter(function (r) { return ids.indexOf(r.id) < 0; });
      }
      msg.textContent = '存储满了，这批没有导入，文字还在框里，旧记录也没动。请备份导出后清空旧记录再粘贴。';
      refreshUndoBtn(); render();
      return;
    }
    batchKeys.push(batch.fingerprint);
    batchKeys = batchKeys.slice(-500);
    saveBatchKeys();
    // 存原文+无品名选择+解析器版本：升级后打开页面自动用新版重算这批，
    // 不用用户重粘、汇总也不会停在旧版结果（v3.69）。原文只留最后一批，
    // 防本机存储被原文撑满；超长批不存原文，靠重粘自动替换。
    importHistory.forEach(function (e) { delete e.text; });
    importHistory.push({ ids: ids, fingerprint: batch.fingerprint, legacy: batch.legacy, addedKey: true,
      parserVersion: TongjiParser.version,
      unnamedProject: batch.unnamedProject || '',
      text: (batch.text && batch.text.length <= 120000) ? batch.text : '' });
    importHistory = importHistory.slice(-20);
    saveImportHistory();
    refreshUndoBtn();
    clearPaste();
    render();
    if ((mode === 'replace' || mode === 'autoReplace') && hadOld) {
      lastReplaced = { fingerprint: batch.fingerprint, snapshot: snapshot };
      msg.textContent = (mode === 'autoReplace'
        ? '已用 v' + TongjiParser.version + ' 自动重算并替换旧结果：旧 ' + removedOld +
          ' 条换成新 ' + found.length + ' 条' +
          (keptOld ? '，其他记录保留 ' + keptOld + ' 条' : '，只统计这批') + '。'
        : (batch.upgraded
          ? '已用 v' + TongjiParser.version + ' 自动重算并替换旧结果，只统计这批 '
          : '已替换旧记录，只统计这批 ') + found.length + ' 条。') +
        (batch.failedChunks ? '（有 ' + batch.failedChunks + ' 段没认出来，已跳过）' : '');
      showUndo('已换掉旧记录 ' + removedOld + ' 条', function () {
        if (!lastReplaced) return;
        records = lastReplaced.snapshot.records;
        batchKeys = lastReplaced.snapshot.batchKeys;
        importHistory = lastReplaced.snapshot.importHistory;
        lastReplaced = null;
        refreshUndoBtn();
        saveImportHistory(); saveBatchKeys(); save(); render();
        document.getElementById('parseMsg').textContent = '已恢复旧记录，这批没有统计。';
      });
    } else if (mode === 'append' && hadOld) {
      lastReplaced = null;
      msg.textContent = '已追加到旧记录：旧 ' + hadOld + ' 条 + 这批 ' + found.length +
        ' 条，一起算。' +
        (batch.failedChunks ? '（有 ' + batch.failedChunks + ' 段没认出来，已跳过）' : '');
    } else {
      msg.textContent = '识别了 ' + found.length + ' 条，已保存。' +
        (batch.failedChunks ? '（有 ' + batch.failedChunks + ' 段没认出来，已跳过）' : '');
    }
    if (batch.upgraded && mode !== 'replace' && mode !== 'autoReplace') {
      msg.textContent += '（这批旧版算过，已用新版重算。）';
    }
    if (showUnrecognized(batch.unrecognized)) {
      msg.textContent += ' 有 ' + batch.unrecognized.length +
        ' 条没认全，请核对下面黄色框（写错/属相/日期都在里面）。';
      var ub = document.getElementById('unrecBox');
      if (ub && ub.scrollIntoView) {
        setTimeout(function () {
          ub.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 50);
      }
    }
    aiVerify(batch, ids);
  }
  // AI 双重验证（v3.69 开关 v3.70）：用户打开开关才复核。密钥只在
  // 授权服务器环境变量，理单端/安装包里没有密钥，只调服务器
  // /ai-verify。发之前先脱敏：姓名换编号、客户换编号，删生日/地址/
  // 电话/群号，保留客户分组、项目、数量、性别属相。AI 修正不直接
  // 采用，弹窗人工确认；失败/超时/未配密钥不拦统计，用程序数明示。
  // 分级策略：普通订单本地算完直接显示，AI 后台复核不阻塞；
  // 高风险订单后台请求 AI，结果回来弹窗提示复核确认（带风险原因）。
  // AI 客户端等待 90 秒（实测慢上游 61 秒超时+快上游 10 秒才回，
  // 15 秒放弃必然没弹窗）；90 秒只是慢提示不放弃，晚到结果仍弹窗，
  // 120 秒硬上限才降级程序数。API 停用/排队满立即降级不重试。
  var AI_TIMEOUT_MS = 90000;
  var AI_HARD_TIMEOUT_MS = 120000;
  var AI_HIGH_RISK_PERSONS = 30; // 大批阈值（人数），本机可调
  function aiTimeoutMs() {
    try {
      var v = parseInt(localStorage.getItem('tongji-ai-timeout-ms'), 10);
      if (v > 0) return Math.min(AI_TIMEOUT_MS, v);
    } catch (e) {}
    return AI_TIMEOUT_MS;
  }
  function aiHardTimeoutMs() {
    try {
      var v = parseInt(localStorage.getItem('tongji-ai-hard-timeout-ms'), 10);
      if (v > 0) return Math.min(AI_HARD_TIMEOUT_MS, v);
    } catch (e) {}
    return AI_HARD_TIMEOUT_MS;
  }
  function aiRiskPersons() {
    try {
      var v = parseInt(localStorage.getItem('tongji-ai-risk-persons'), 10);
      if (v > 0) return v;
    } catch (e) {}
    return AI_HIGH_RISK_PERSONS;
  }
  // 高风险判定：黄色没认全、无品名弹窗选过、易错口径（双太岁/
  // 补财库三类/家庭共用/按数字算）、批次总数标记与程序数不一致、
  // 人数多的大批。返回原因数组，空数组=普通订单。
  function aiRiskReasons(batch, prog) {
    var reasons = [];
    var text = String(batch.text || '');
    if ((batch.unrecognized && batch.unrecognized.length) || batch.failedChunks)
      reasons.push('有没认全提示');
    if (batch.unnamedProject) reasons.push('无品名弹窗选过品名');
    if (/双太岁|雙太歲|补财库|補財庫|一对一|家庭|每人|共用|四方贵人|贵人八方|十八桶|18\s*桶/.test(text))
      reasons.push('含易错口径（双太岁/补财库/家庭共用等）');
    // 批次总数标记：总计/合计/总共/一共 N、单独一行 N单、单个小计 N
    var markers = [], m;
    var totalRe = /(?:总计|總計|合计|合計|总共|總共|一共|共计|共計)\s*[:：]?\s*(\d+)\s*(?:单|份|根|张|套)?/g;
    while ((m = totalRe.exec(text))) markers.push(parseInt(m[1], 10));
    var bareRe = /^\s*(\d+)\s*单\s*$/gm;
    while ((m = bareRe.exec(text))) markers.push(parseInt(m[1], 10));
    var sub = text.match(/小计\s*[:：]?\s*\d+/g) || [];
    if (sub.length === 1)
      markers.push(parseInt(sub[0].replace(/\D/g, ''), 10));
    if (markers.some(function (n) { return n !== prog.totalQty; }))
      reasons.push('批次总数标记与程序数不一致');
    var persons = {};
    (batch.found || []).forEach(function (r) {
      persons[(r.customer || '') + '|' + (r.person || '')] = 1;
    });
    if (Object.keys(persons).length >= aiRiskPersons())
      reasons.push('大批（' + Object.keys(persons).length + '人）');
    return reasons;
  }
  var AI_DECISION_KEY = 'tongji-ai-decision-v1';
  function loadAiDecision(fp) {
    try {
      var v = JSON.parse(localStorage.getItem(AI_DECISION_KEY) || 'null');
      return (v && v.fingerprint === fp) ? v.choice : '';
    } catch (e) { return ''; }
  }
  function saveAiDecision(fp, choice) {
    try {
      localStorage.setItem(AI_DECISION_KEY,
        JSON.stringify({ fingerprint: fp, choice: choice }));
    } catch (e) {}
  }
  // 脱敏：已知客户/姓名换编号（同名同号，AI 能数人头和分组），
  // 日期/电话/群号/地址/拼音名/年龄一律删或换占位。返回脱敏文本+
  // 客户编号映射（AI 回客户N，本地换回真名显示）。
  function desensitizeForAi(text, found) {
    var custMap = {}, personMap = {}, custBack = {};
    (found || []).forEach(function (r) {
      if (r.customer && !custMap[r.customer]) {
        custMap[r.customer] = '客户' + (Object.keys(custMap).length + 1);
        custBack[custMap[r.customer]] = r.customer;
      }
      if (r.person && !personMap[r.person])
        personMap[r.person] = '人' + (Object.keys(personMap).length + 1);
    });
    var out = String(text || '');
    function replaceAll(str, from, to) { return str.split(from).join(to); }
    Object.keys(personMap).sort(function (a, b) { return b.length - a.length; })
      .forEach(function (n) { out = replaceAll(out, n, personMap[n]); });
    Object.keys(custMap).sort(function (a, b) { return b.length - a.length; })
      .forEach(function (n) { out = replaceAll(out, n, custMap[n]); });
    out = out
      .replace(/1[3-9]\d{9}/g, '[电话]')
      .replace(/\d{15,18}[\dXx]?/g, '[证件]')
      .replace(/[（(]\s*\d+\s*群\s*[）)]/g, '')
      .replace(/\d+\s*群/g, '')
      .replace(/(?:19|20)\d{2}\s*[-/.年]\s*\d{1,2}\s*[-/.月]\s*\d{1,2}\s*日?/g, '[日期]')
      .replace(/(?:19|20)\d{2}\s*年/g, '[年份]')
      .replace(/\d{1,2}\s*月\s*\d{1,2}\s*[日号]/g, '[日期]')
      .replace(/农历\s*[^\s，。；：:]{0,12}/g, '农历[日期]')
      .replace(/\d+\s*岁/g, '')
      .replace(/(?:上午|下午|早上|晚上|凌晨)?\s*\d{1,2}\s*[:：]\s*\d{2}\s*分?/g, '')
      .replace(/(?:上午|下午|早上|晚上|凌晨)\s*\d{1,2}\s*点\s*\d{0,2}\s*分?/g, '')
      .replace(/[子丑寅卯辰巳午未申酉戌亥]时/g, '')
      .replace(/\b[A-Z][a-z]+(?:\s+[A-Z][a-z]+)+\b/g, '[拼音名]')
      .replace(/\b[A-Z]{2,}(?:\s+[A-Z]{2,})+\b/g, '[拼音名]')
      .replace(/中国[^\n，。；]{0,20}/g, '[地址]')
      .replace(/[^\n，。；]{0,12}(?:省|市|区|县|镇|乡|村|路|街|巷|号楼|单元|室)(?=[\n，。；]|$)/g, '[地址]');
    // 没被程序认出的人名兜底：整行只有2-4个汉字（可带性别属相）换编号，
    // 品名/规则词行保留。同一行内容同号，AI 仍能数人头。
    var keepWords = /健康|蜡烛|法蜡|太岁|补财库|贵人|消灾|化凶|踩小人|学业|事业|头香|灯笼|现场|取消|再加|每人|家庭|夫妻|祈福|古法|经文|颂文|只打印|手写|姓名|性别|阳历|属相|属[鼠牛虎兔龙蛇马羊猴鸡狗猪]/;
    var unknownMap = {};
    out = out.split('\n').map(function (line) {
      var t = line.trim().replace(/^[0-9]+[.、]\s*/, '');
      var m = t.match(/^([\u4e00-\u9fa5]{2,4})(?:\s*[，,、]?\s*[男女])?(?:\s*[，,、]?\s*[鼠牛虎兔龙蛇马羊猴鸡狗猪])?$/);
      if (!m || keepWords.test(t)) return line;
      if (!unknownMap[m[1]])
        unknownMap[m[1]] = '人' + (Object.keys(personMap).length +
          Object.keys(unknownMap).length + 1);
      return line.replace(m[1], unknownMap[m[1]]);
    }).join('\n');
    return { text: out, custMap: custMap, custBack: custBack };
  }
  var pendingAi = null; // {batchIds, fingerprint, prog, corrected, diffs, custBack}
  function applyAiCorrection() {
    if (!pendingAi) return;
    var prog = pendingAi.prog, corrected = pendingAi.corrected;
    function deltaMap(progList, aiList) {
      var m = {}, d = {};
      progList.forEach(function (x) { m[x.name] = x.qty; });
      aiList.forEach(function (x) {
        var diff = x.qty - (m[x.name] || 0);
        if (diff) d[x.name] = diff;
        delete m[x.name];
      });
      Object.keys(m).forEach(function (n) { if (m[n]) d[n] = -m[n]; });
      return d;
    }
    aiOverride = {
      ids: pendingAi.batchIds,
      deltaProject: deltaMap(prog.byProject, corrected.byProject || []),
      deltaCustomer: deltaMap(prog.byCustomer, corrected.byCustomer || []),
      deltaTotal: (corrected.totalQty || 0) - prog.totalQty,
      diffs: pendingAi.diffs,
      program: {
        byProject: prog.byProject.map(function (x) { return { name: x.name, qty: x.qty }; }),
        byCustomer: prog.byCustomer.map(function (x) { return { name: x.name, qty: x.qty }; }),
        totalQty: prog.totalQty
      },
      corrected: corrected
    };
    saveAiOverride(); showAiBox(); render();
    document.getElementById('parseMsg').textContent =
      '已用 AI 修正，汇总已按 AI 数更新（原程序数可还原）。';
    pendingAi = null;
  }
  function showAiConfirm() {
    var modal = document.getElementById('aiConfirmModal');
    var txt = document.getElementById('aiConfirmText');
    if (!modal || !pendingAi) { applyAiCorrection(); return; }
    txt.textContent = '程序' + pendingAi.prog.totalQty +
      '，AI' + pendingAi.corrected.totalQty + '。用哪个？';
    modal.classList.remove('hidden');
  }
  function hideAiConfirm() {
    var modal = document.getElementById('aiConfirmModal');
    if (modal) modal.classList.add('hidden');
  }
  var btnAiUse = document.getElementById('btnAiUse');
  if (btnAiUse) btnAiUse.onclick = function () {
    if (pendingAi) saveAiDecision(pendingAi.fingerprint, 'ai');
    hideAiConfirm(); applyAiCorrection();
  };
  var btnAiKeep = document.getElementById('btnAiKeep');
  if (btnAiKeep) btnAiKeep.onclick = function () {
    if (pendingAi) saveAiDecision(pendingAi.fingerprint, 'program');
    pendingAi = null; hideAiConfirm();
    document.getElementById('parseMsg').textContent =
      '已保留程序数，AI 修正没有采用。';
  };
  function aiVerify(batch, batchIds) {
    if (!aiVerifyOn) return; // 开关关：只用程序数，不发原文
    var msg = document.getElementById('parseMsg');
    if (!batch.text || !window.TongjiLock || !TongjiLock.api) {
      msg.textContent += ' AI复核未完成，已用程序数。';
      return;
    }
    var prog = TongjiParser.summarize(batch.found);
    var cred = TongjiLock.credentials ? TongjiLock.credentials() : {};
    var safe = desensitizeForAi(batch.text, batch.found);
    // 分级：普通订单汇总已直接显示，AI 后台复核不阻塞；
    // 高风险订单明示原因，AI 结果回来弹窗复核确认。
    var riskReasons = aiRiskReasons(batch, prog);
    var highRisk = riskReasons.length > 0;
    var statusText = highRisk
      ? ' 高风险订单（' + riskReasons.join('、') + '），AI复核中…'
      : ' AI复核中（不影响看汇总）…';
    msg.textContent += statusText;
    var settled = false;
    // 软超时（90 秒）：只明示还在等，不放弃、不静默，晚到仍弹窗
    var slowText = ' AI复核中（比平时慢，回来仍会弹窗确认）…';
    var timer = setTimeout(function () {
      if (settled) return;
      statusText = slowText;
      msg.textContent = msg.textContent.replace(
        / AI复核中（不影响看汇总）…|，AI复核中…/, function (m) {
          return m.charAt(0) === '，' ? '，' + slowText.trim() : slowText;
        });
      if (msg.textContent.indexOf('AI复核中') < 0)
        msg.textContent += slowText;
    }, aiTimeoutMs());
    // 硬超时（120 秒）：服务器最坏排队+4上游各20秒也该回了，才降级
    var hardTimer = setTimeout(function () {
      if (settled) return;
      settled = true;
      msg.textContent = msg.textContent.replace(statusText, '') +
        ' AI复核超时未完成，已用程序数。';
    }, aiHardTimeoutMs());
    TongjiLock.api('/ai-verify', {
      code: cred.code, token: cred.token, license: cred.license,
      deviceId: TongjiLock.deviceId(), ua: 'jinzhi-tongji', platform: 'web',
      text: safe.text, unnamedProject: batch.unnamedProject || '',
      riskLevel: highRisk ? 'high' : 'normal', riskReasons: riskReasons,
      program: {
        byProject: prog.byProject.map(function (r) { return { name: r.name, qty: r.qty }; }),
        byCustomer: prog.byCustomer.map(function (r) {
          return { name: safe.custMap[r.name] || '客户', qty: r.qty };
        }),
        totalQty: prog.totalQty
      }
    }).then(function (r) {
      if (settled) return;
      settled = true; clearTimeout(timer); clearTimeout(hardTimer);
      if (!r || !r.ok || !r.corrected) {
        // API 停用/排队满立即降级，不重试
        msg.textContent = msg.textContent.replace(statusText, '') +
          (r && r.error === 'ai_disabled'
            ? ' AI复核已停用，已用程序数。'
            : r && r.error === 'ai_busy'
              ? ' AI复核排队中，已用程序数（不用重试，下批自动复核）。'
              : r && r.channel === 'user'
                ? ' 专属通道暂时不可用（' + aiErrorKindText(r.errorKind) +
                  '），AI复核未完成，已用程序数。'
                : ' AI复核未完成，已用程序数。');
        return;
      }
      // AI 回的客户编号换回真名再比对/显示
      var corrected = {
        byProject: r.corrected.byProject || [],
        byCustomer: (r.corrected.byCustomer || []).map(function (x) {
          return { name: safe.custBack[x.name] || x.name, qty: x.qty };
        }),
        totalQty: r.corrected.totalQty || 0
      };
      var diffs = (r.diffs || []).map(function (d) {
        return { kind: d.kind, program: d.program, ai: d.ai,
          name: d.kind === 'customer' ? (safe.custBack[d.name] || d.name) : d.name };
      });
      if (r.agree || !diffs.length) {
        aiOverride = null; saveAiOverride(); showAiBox(); render();
        msg.textContent = msg.textContent.replace(statusText, '') + ' AI复核一致。';
        return;
      }
      pendingAi = { batchIds: batchIds, fingerprint: batch.fingerprint,
        prog: prog, corrected: corrected, diffs: diffs, riskReasons: riskReasons };
      var decided = loadAiDecision(batch.fingerprint);
      msg.textContent = msg.textContent.replace(statusText, '');
      if (decided === 'ai') { applyAiCorrection(); return; }
      if (decided === 'program') {
        pendingAi = null;
        msg.textContent += ' AI 修正和上次一样，已按你上次选择保留程序数。';
        return;
      }
      msg.textContent += ' AI 修正待确认。';
      showAiConfirm();
    }).catch(function () {
      if (settled) return;
      settled = true; clearTimeout(timer); clearTimeout(hardTimer);
      msg.textContent = msg.textContent.replace(statusText, '') +
        ' AI复核未完成，已用程序数。';
    });
  }
  // 首次启动协议确认（版本更新重弹；拒绝不强制关，留在提示）
  if (window.AgreementModal) AgreementModal.ensureFirstLaunch();
  var aiSwitch = document.getElementById('aiSwitch');
  if (aiSwitch) {
    aiSwitch.checked = aiVerifyOn;
    aiSwitch.onchange = function () {
      var wantOn = !!aiSwitch.checked;
      var applySwitch = function () {
      aiVerifyOn = wantOn;
      try { localStorage.setItem(AI_SWITCH_KEY, aiVerifyOn ? '1' : '0'); } catch (e) {}
      if (!aiVerifyOn && aiOverride) {
        aiOverride = null; saveAiOverride(); showAiBox(); render();
      }
      document.getElementById('parseMsg').textContent = aiVerifyOn
        ? 'AI 复核已开启：普通订单直接出汇总、AI 后台复核不阻塞，高风险订单复核后弹窗确认；订单脱敏后发 AI（姓名换编号、删生日地址电话）。'
        : 'AI 复核已关闭：只用程序数，订单原文不发出去。';
      };
      if (wantOn && window.AgreementModal) {
        aiSwitch.checked = false; // 同意前不开启
        AgreementModal.confirmAiEnable().then(function (ok) {
          aiSwitch.checked = !!ok;
          if (ok) applySwitch();
          else document.getElementById('parseMsg').textContent =
            'AI 复核未开启：只用程序数，订单原文不发出去。';
        });
      } else applySwitch();
    };
  }
  function aiErrorKindText(kind) {
    return { auth: 'Key 失效', balance: '余额不足', rate_limited: '被限流',
      timeout: '超时', bad_model: '模型名不对', bad_base: '接口地址不对',
      busy: '专属通道忙', decrypt_failed: '服务器加密未配好',
      network: '连不上接口', server_error: '接口服务器出错',
      bad_format: '接口返回格式不对' }[kind] || '接口出错';
  }
  // 用户专属 API 通道：Key 只发服务器加密保存，本机只存绑定状态
  // （绑没绑/模型/回落开关），绝不存明文 Key。
  var USER_API_STATE_KEY = 'tongji-user-api-state-v1';
  function userApiCreds() {
    var cred = (window.TongjiLock && TongjiLock.credentials)
      ? TongjiLock.credentials() : {};
    return { code: cred.code, token: cred.token, license: cred.license,
      deviceId: window.TongjiLock ? TongjiLock.deviceId() : '',
      ua: 'jinzhi-tongji', platform: 'web' };
  }
  function userApiMsg(t) {
    var el = document.getElementById('userApiMsg');
    if (el) el.textContent = t || '';
  }
  function renderUserApiStatus(st) {
    var el = document.getElementById('userApiStatus');
    if (!el) return;
    try {
      if (st && st.bound) localStorage.setItem(USER_API_STATE_KEY,
        JSON.stringify({ bound: true, model: st.model || '',
          fallbackPublic: !!st.fallbackPublic }));
      else localStorage.removeItem(USER_API_STATE_KEY);
    } catch (e) {}
    if (st && st.encryptionConfigured === false) {
      el.textContent = '服务器还没配好加密，暂时不能绑定专属 Key，先用公共通道。';
      return;
    }
    el.textContent = st && st.bound
      ? '已绑定专属通道（模型 ' + (st.model || '') + '），复核先走你自己的额度' +
        (st.fallbackPublic ? '，失败改用公共通道。' : '，失败不串公共额度。') +
        (st.disabled ? '（已被后台停用，暂时走公共通道）' : '')
      : '还没绑定，用的是公共通道。';
    var fb = document.getElementById('userApiFallback');
    if (fb && st && st.bound) fb.checked = !!st.fallbackPublic;
    var md = document.getElementById('userApiModel');
    if (md && st && st.bound && !md.value) md.value = st.model || '';
    var bs = document.getElementById('userApiBase');
    if (bs && st && st.bound && !bs.value) bs.value = st.base || '';
  }
  function userApiCall(path, extra) {
    if (!window.TongjiLock || !TongjiLock.api)
      return Promise.reject(new Error('no_lock'));
    var body = userApiCreds();
    if (extra) for (var k in extra) body[k] = extra[k];
    return TongjiLock.api(path, body);
  }
  function userApiErrorText(r) {
    if (!r) return '连不上服务器，等一分钟再试。';
    return { not_promax: '专属通道是 Pro Max 功能，先确认已激活 Pro Max。',
      encryption_not_configured: '服务器还没配好加密，暂时不能绑定。',
      bad_api_key: 'Key 格式不对，检查有没有多空格或漏字符。',
      bad_base: '接口地址不对，要 https 开头的完整地址。',
      bad_model: '模型名没填或不对。',
      not_bound: '还没绑定，先填 Key 点绑定。',
      user_api_disabled: '专属通道已被后台停用，联系卖家。',
      too_many: '操作太频繁，等一分钟再试。'
    }[r.error] || '没成功，等一分钟再试。';
  }
  var btnUserApiBind = document.getElementById('btnUserApiBind');
  if (btnUserApiBind) btnUserApiBind.onclick = function () {
    var keyEl = document.getElementById('userApiKey');
    var key = (keyEl.value || '').trim();
    if (!key) { userApiMsg('先粘贴你的 API Key。'); return; }
    btnUserApiBind.disabled = true; userApiMsg('正在绑定…');
    userApiCall('/user-api/bind', { apiKey: key,
      base: (document.getElementById('userApiBase').value || '').trim(),
      model: (document.getElementById('userApiModel').value || '').trim(),
      fallbackPublic: !!document.getElementById('userApiFallback').checked
    }).then(function (r) {
      btnUserApiBind.disabled = false;
      if (r && r.ok) {
        keyEl.value = ''; // 本机不留明文 Key
        renderUserApiStatus(r.userApi);
        userApiMsg('绑定好了，Key 已加密存在服务器，本机没保存。点「测试 Key」验一下。');
      } else userApiMsg(userApiErrorText(r));
    }).catch(function () {
      btnUserApiBind.disabled = false;
      userApiMsg('连不上服务器，等一分钟再试。');
    });
  };
  var btnUserApiTest = document.getElementById('btnUserApiTest');
  if (btnUserApiTest) btnUserApiTest.onclick = function () {
    var key = (document.getElementById('userApiKey').value || '').trim();
    btnUserApiTest.disabled = true; userApiMsg('正在测试…');
    var extra = key ? { apiKey: key,
      base: (document.getElementById('userApiBase').value || '').trim(),
      model: (document.getElementById('userApiModel').value || '').trim() } : null;
    userApiCall('/user-api/test', extra).then(function (r) {
      btnUserApiTest.disabled = false;
      userApiMsg(r && r.ok
        ? 'Key 能用，接口通了（' + Math.round((r.ms || 0) / 100) / 10 + ' 秒）。'
        : 'Key 测试没过：' + (r && r.errorKind
            ? aiErrorKindText(r.errorKind) : userApiErrorText(r)) + '。');
    }).catch(function () {
      btnUserApiTest.disabled = false;
      userApiMsg('连不上服务器，等一分钟再试。');
    });
  };
  var btnUserApiDelete = document.getElementById('btnUserApiDelete');
  if (btnUserApiDelete) btnUserApiDelete.onclick = function () {
    btnUserApiDelete.disabled = true; userApiMsg('正在删除…');
    userApiCall('/user-api/delete').then(function (r) {
      btnUserApiDelete.disabled = false;
      if (r && r.ok) {
        document.getElementById('userApiKey').value = '';
        renderUserApiStatus(r.userApi);
        userApiMsg('已删除绑定，服务器上的加密 Key 也删了，改用公共通道。');
      } else userApiMsg(userApiErrorText(r));
    }).catch(function () {
      btnUserApiDelete.disabled = false;
      userApiMsg('连不上服务器，等一分钟再试。');
    });
  };
  var userApiBox = document.getElementById('userApiBox');
  if (userApiBox) {
    // 点开专属通道才查状态：AI 开关关着时不发任何 AI 相关请求
    var userApiStatusLoaded = false;
    userApiBox.addEventListener('toggle', function () {
      if (!userApiBox.open || userApiStatusLoaded) return;
      userApiStatusLoaded = true;
      userApiCall('/user-api/status').then(function (r) {
        if (r && r.ok) renderUserApiStatus(r.userApi);
      }).catch(function () {});
    });
  }
  var btnAiRestore = document.getElementById('btnAiRestore');
  if (btnAiRestore) btnAiRestore.onclick = function () {
    aiOverride = null; saveAiOverride(); showAiBox(); render();
    document.getElementById('parseMsg').textContent = '已还原程序数，AI修正已撤销。';
  };
  var btnBatchReplace = document.getElementById('btnBatchReplace');
  if (btnBatchReplace) btnBatchReplace.onclick = function () { commitBatch('replace'); };
  var btnBatchAppend = document.getElementById('btnBatchAppend');
  if (btnBatchAppend) btnBatchAppend.onclick = function () { commitBatch('append'); };
  var btnBatchCancel = document.getElementById('btnBatchCancel');
  if (btnBatchCancel) btnBatchCancel.onclick = function () {
    pendingBatch = null;
    hideBatchModal();
    document.getElementById('parseMsg').textContent =
      '已取消，这批还没统计，文字还在框里，旧记录没动。想好了再点“识别统计”。';
  };
  document.getElementById('btnParse').onclick = function () {
    if (parsing || pendingBatch || unnamedChoice) return;
    var text = document.getElementById('paste').value.trim();
    var msg = document.getElementById('parseMsg');
    if (!text) { msg.textContent = '先把微信订单文字粘贴进来。'; return; }
    // 同一批在框里一字不差粘了两遍只算一份；客户不同/内容不同绝不砍半
    text = TongjiParser.dedupeDoubledText(text);
    // 重复批次先查（指纹带客户名+版本号）：同版本重复时保留输入框文字，
    // 不清掉让用户以为丢了；旧版本算过的同一批重粘不挡，自动用新版
    // 重算（选「替换」只算新结果），免得升级后汇总还是旧的。
    var fingerprint = TongjiParser.batchFingerprint(text);
    var rawFingerprint = TongjiParser.batchFingerprintRaw
      ? TongjiParser.batchFingerprintRaw(text) : '';
    var legacyFingerprint = TongjiParser.batchFingerprintLegacy(text);
    function isOldKey(k) {
      return !!rawFingerprint && k !== fingerprint &&
        (k === rawFingerprint || k === legacyFingerprint ||
          k.slice(-rawFingerprint.length - 1) === '|' + rawFingerprint);
    }
    if (batchKeys.indexOf(fingerprint) >= 0) {
      // 指纹在、但那批记录已经不在了（手动删光/历史丢了）：不能挡，
      // 挡了汇总就是假的。记录还在才算真算过（v3.61）。
      var stillCounted = importHistory.some(function (e) {
        return e.fingerprint === fingerprint && e.ids.some(function (id) {
          return records.some(function (r) { return r.id === id; });
        });
      });
      if (stillCounted) {
        msg.textContent = '这批已经用 v' + TongjiParser.version +
          ' 算过了，下面汇总就是新结果，没有重复统计。要重新导入，先撤销上次导入或清空全部。';
        return;
      }
    }
    var upgradedRepaste = batchKeys.some(isOldKey) ||
      importHistory.some(function (e) { return isOldKey(e.fingerprint); });
    // 大批分段识别：只在消息边界切段，逐段识别合并，一段出错不丢整批；
    // 异步逐段跑并报进度，手机不卡死、不会以为没反应重复粘贴
    var chunks = TongjiParser.splitChunks(text, 50000);
    var result = { records: [], unrecognized: [] };
    var failedChunks = 0;
    parsing = true;
    var btn = document.getElementById('btnParse');
    btn.disabled = true;
    function finish() {
      parsing = false;
      btn.disabled = false;
      var found = result.records;
      if (!found.length) {
        msg.textContent = '没识别到订单，文字还在框里，检查一下粘贴的内容。';
        return;
      }
      // 没写品名的不默默自动归类：先弹窗问，选完才继续出汇总（v3.68）
      var unnamed = TongjiParser.unnamedProjectInfo
        ? TongjiParser.unnamedProjectInfo(found) : { count: 0 };
      if (unnamed.count > 0) {
        showUnnamedModal(unnamed, function (chosen) {
          result.records = TongjiParser.applyUnnamedProject(result.records, chosen);
          result.unnamedProject = chosen;
          proceedBatch();
        }, function () {
          msg.textContent = '已取消，这批还没统计，文字还在框里，旧记录没动。想好了再点“识别统计”。';
        });
        return;
      }
      proceedBatch();
    }
    function proceedBatch() {
      var found = result.records;
      pendingBatch = {
        found: found, fingerprint: fingerprint, upgraded: upgradedRepaste,
        rawFingerprint: rawFingerprint, legacy: legacyFingerprint,
        failedChunks: failedChunks, unrecognized: result.unrecognized,
        text: text, unnamedProject: result.unnamedProject || ''
      };
      // 弹窗选替换/追加之前先把没认全提示亮出来，选完 commitBatch 会再亮一次
      showUnrecognized(result.unrecognized);
      // 这批和旧记录重叠多少（客户+人+项目+数量，单位写法不算）：
      // 复制范围差一点指纹就对不上，靠重叠认出是同一批重粘（v3.61）。
      function overlapInfo() {
        var pool = {};
        records.forEach(function (r) {
          var k = (r.customer || '') + '|' + r.person + '|' + r.project + '|' + r.qty;
          (pool[k] = pool[k] || []).push(r);
        });
        var ids = [], todayHit = 0, foundKeys = {};
        found.forEach(function (r) {
          var k = (r.customer || '') + '|' + r.person + '|' + r.project + '|' + r.qty;
          foundKeys[k] = 1;
          if (pool[k] && pool[k].length) {
            var old = pool[k].shift();
            ids.push(old.id);
            if (old.date === today()) todayHit++;
          }
        });
        // 旧记录里多算的重复条也要一起换掉，只换对上的那几条总数不变
        var allDupIds = records.filter(function (r) {
          return foundKeys[(r.customer || '') + '|' + r.person + '|' + r.project + '|' + r.qty];
        }).map(function (r) { return r.id; });
        return { ids: ids, allDupIds: allDupIds, hit: ids.length, todayHit: todayHit };
      }
      // 旧版算过的同一批重粘：自动用新版重算替换，不用点弹窗。
      // v3.60 要求历史只有1批且条数严丝合缝，真机多粘一批/手动改一条
      // 就不触发、汇总还是旧的（v3.61 放宽）：只换旧批那几条，
      // 其他批保留；认不出旧批时靠重叠定位，再认不出才全换（可撤销）。
      if (records.length && upgradedRepaste) {
        var matchedIds = [];
        importHistory.forEach(function (e) {
          if (isOldKey(e.fingerprint)) matchedIds = matchedIds.concat(e.ids);
        });
        if (matchedIds.length) {
          pendingBatch.replaceIds = matchedIds;
        } else {
          var ov1 = overlapInfo();
          pendingBatch.replaceIds = ov1.hit ? ov1.allDupIds : null;
        }
        commitBatch('autoReplace');
        return;
      }
      // 指纹没对上、但和今天的旧记录重叠九成：同一批复制范围差了点，
      // 自动换掉重叠的旧条，不叠加、不弹窗（v3.61）。
      if (records.length && found.length >= 3) {
        var ov = overlapInfo();
        if (ov.hit >= found.length * 0.85 &&
            ov.hit >= Math.min(records.length, found.length) * 0.5) {
          pendingBatch.upgraded = true;
          pendingBatch.replaceIds = ov.allDupIds;
          commitBatch('autoReplace');
          return;
        }
      }
      if (records.length) showBatchModal();
      else commitBatch('append');
    }
    var ci = 0;
    (function step() {
      if (ci >= chunks.length) {
        // 有名字必有项目：分段里没项目可推的人，用整批项目再补一遍
        if (TongjiParser.resolveInferredProjects) {
          result.records = TongjiParser.resolveInferredProjects(result.records);
        }
        finish(); return;
      }
      if (chunks.length > 1) {
        msg.textContent = '正在识别 ' + (ci + 1) + '/' + chunks.length + ' 段…';
      }
      try {
        var r = TongjiParser.parseWithReport(chunks[ci]);
        result.records = result.records.concat(r.records);
        result.unrecognized = result.unrecognized.concat(r.unrecognized || []);
      } catch (e) {
        failedChunks++;
      }
      ci++;
      setTimeout(step, 0);
    })();
  };
  document.getElementById('btnUndo').onclick = function () {
    var last = importHistory[importHistory.length - 1];
    if (!last) return;
    if (!confirm('撤销上次导入的 ' + last.ids.length + ' 条？' +
        (importHistory.length > 1 ? '\n撤完还能继续撤前面的批次。' : ''))) return;
    importHistory.pop();
    saveImportHistory();
    // 这批是替换进来的：撤销时把被清掉的旧记录一起恢复，不留空
    if (lastReplaced && lastReplaced.fingerprint === last.fingerprint) {
      records = lastReplaced.snapshot.records;
      batchKeys = lastReplaced.snapshot.batchKeys;
      importHistory = lastReplaced.snapshot.importHistory;
      lastReplaced = null;
      saveImportHistory(); saveBatchKeys();
      refreshUndoBtn();
      document.getElementById('unrecBox').classList.add('hidden');
      document.getElementById('parseMsg').textContent = '已撤销这批，旧记录恢复了。';
      save(); render();
      return;
    }
    records = records.filter(function (r) { return last.ids.indexOf(r.id) < 0; });
    // 这批的指纹一并删掉，撤干净后同一批可以重新导入
    if (last.addedKey) {
      batchKeys = batchKeys.filter(function (k) {
        return k !== last.fingerprint && k !== last.legacy;
      });
      saveBatchKeys();
    }
    refreshUndoBtn();
    document.getElementById('unrecBox').classList.add('hidden');
    document.getElementById('parseMsg').textContent = '已撤销上次导入' +
      (importHistory.length ? '，还能再撤' + importHistory.length + '批。' : '。');
    save(); render();
  };
  document.getElementById('btnClearInput').onclick = function () {
    document.getElementById('paste').value = '';
    document.getElementById('parseMsg').textContent = '';
    document.getElementById('unrecBox').classList.add('hidden');
  };
  document.getElementById('btnClearAll').onclick = function () {
    // 记录已空但指纹还在时也要清干净，不然同一批再粘会被误判重复只剩旧数
    if (!records.length && !batchKeys.length && !importHistory.length) {
      document.getElementById('parseMsg').textContent = '已经是空的了，直接粘贴就行。';
      return;
    }
    if (!confirm('确定清空全部统计记录吗？\n清空后 30 秒内可以撤销恢复，之后不能恢复。建议先备份导出。')) return;
    var snapshot = records, snapshotKeys = batchKeys, snapshotImports = importHistory;
    records = []; batchKeys = []; importHistory = []; lastReplaced = null; pendingBatch = null; hideBatchModal();
    aiOverride = null; saveAiOverride(); showAiBox();
    expandedDetail = Object.create(null); expandedPerson = Object.create(null);
    refreshUndoBtn();
    saveImportHistory(); saveBatchKeys(); save(); render();
    showUndo('已清空全部记录', function () {
      records = snapshot; batchKeys = snapshotKeys; importHistory = snapshotImports;
      refreshUndoBtn();
      saveImportHistory(); saveBatchKeys(); save(); render();
    });
  };

  // 手动补一条：弹窗手动写（统计页/没认全提示都能打开）
  function openManualModal() {
    document.getElementById('manualModal').classList.remove('hidden');
    var personInput = document.getElementById('mPerson');
    if (personInput) personInput.focus();
  }
  function closeManualModal() {
    document.getElementById('manualModal').classList.add('hidden');
  }
  document.getElementById('btnManualOpen').onclick = openManualModal;
  document.getElementById('btnManualOpen2').onclick = openManualModal;
  document.getElementById('btnManualCancel').onclick = closeManualModal;
  document.getElementById('manualModal').addEventListener('click', function (e) {
    if (e.target === this) closeManualModal();
  });
  document.getElementById('btnManual').onclick = function () {
    var person = document.getElementById('mPerson').value.trim();
    var project = document.getElementById('mProject').value.trim().replace(/健康法蜡/g, '健康蜡烛');
    var qty = parseInt(document.getElementById('mQty').value, 10);
    if (!person || !project || !(qty > 0) || qty > TongjiUtil.MAX_QTY) {
      alert('姓名、项目、数量都要填，数量要在 1 到 ' + TongjiUtil.MAX_QTY + ' 之间。');
      return;
    }
    var manual = TongjiUtil.sanitizeRecord({
      id: newId(), date: today(),
      customer: document.getElementById('mCustomer').value.trim(),
      person: person, project: project, qty: qty, unit: '份'
    }, newId);
    if (!manual) { alert('姓名、项目、数量都要填。'); return; }
    records.push(manual);
    document.getElementById('mPerson').value = '';
    document.getElementById('mProject').value = '';
    document.getElementById('mQty').value = '1';
    save(); render(); closeManualModal();
    alert('已添加。');
  };

  function summaryText() {
    var s = applyAiDelta(TongjiParser.summarize(filtered()), filtered());
    function lines(title, rows) {
      return title + '\n' + rows.map(function (r) {
        return r.name + unitBreakdown(r) + '：' + r.qty;
      }).join('\n');
    }
    return '统计汇总 ' + today() + (filterLabel() ? '\n' + filterLabel() : '') +
      '\n合计：' + s.totalQty + '\n\n' +
      lines('【按项目】', s.byProject) + '\n\n' + lines('【按客户】', s.byCustomer) +
      '\n\n' + lines('【按人】', s.byPerson);
  }
  document.getElementById('btnCopy').onclick = function () {
    var t = summaryText();
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(t)
        .then(function () { alert('汇总已复制，可以粘贴到微信。'); })
        .catch(function () { prompt('复制下面的汇总：', t); });
    } else prompt('复制下面的汇总：', t);
  };
  // 一键反馈识别错误：生成脱敏文本（版本+汇总+用户填的差在哪），
  // 客户换编号、不含姓名生日地址电话，不自动上传，用户复制发客服。
  function feedbackText() {
    var ver = (document.getElementById('appVer') || {}).textContent || '';
    var s = applyAiDelta(TongjiParser.summarize(records), records);
    var diff = (document.getElementById('feedbackDiff') || {}).value || '';
    var lines = ['【简印理单识别反馈】', '版本：' + ver.trim(),
      '日期：' + today(), '合计：' + s.totalQty, '按项目：' +
      s.byProject.map(function (r) { return r.name + ' ' + r.qty; }).join('、'),
      '按客户：' + s.byCustomer.map(function (r, i) {
        return '客户' + (i + 1) + ' ' + r.qty;
      }).join('、'), '记录条数：' + records.length,
      '差在哪：' + (diff.trim() || '（请填写）')];
    return lines.join('\n');
  }
  var btnFeedback = document.getElementById('btnFeedback');
  if (btnFeedback) btnFeedback.onclick = function () {
    document.getElementById('feedbackText').value = feedbackText();
    document.getElementById('feedbackModal').classList.remove('hidden');
  };
  var feedbackDiff = document.getElementById('feedbackDiff');
  if (feedbackDiff) feedbackDiff.addEventListener('input', function () {
    document.getElementById('feedbackText').value = feedbackText();
  });
  var btnFeedbackCopy = document.getElementById('btnFeedbackCopy');
  if (btnFeedbackCopy) btnFeedbackCopy.onclick = function () {
    var t = feedbackText();
    document.getElementById('feedbackText').value = t;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(t)
        .then(function () { alert('反馈已复制，粘贴发给客服就行。'); })
        .catch(function () { prompt('复制下面的反馈：', t); });
    } else prompt('复制下面的反馈：', t);
  };
  var btnFeedbackCancel = document.getElementById('btnFeedbackCancel');
  if (btnFeedbackCancel) btnFeedbackCancel.onclick = function () {
    document.getElementById('feedbackModal').classList.add('hidden');
  };
  document.getElementById('btnCsv').onclick = function () {
    // 明细 + 末尾整体汇总区（每项目总份数，与汇总页一致），按当前筛选
    var rows = TongjiParser.csvExportRows(filtered());
    var csv = '\ufeff' + rows.map(function (r) {
      return r.map(TongjiUtil.csvCell).join(',');
    }).join('\r\n');
    download(new Blob([csv], { type: 'text/csv' }), '统计-' + today() + '.csv');
  };

  // 备份导出/导入（换手机、清缓存前先备份）
  document.getElementById('btnBackup').onclick = function () {
    var data = JSON.stringify({ app: 'tongji', version: 1, exportedAt: today(), records: records }, null, 1);
    download(new Blob([data], { type: 'application/json' }), '统计备份-' + today() + '.json');
  };
  document.getElementById('btnRestore').onclick = function () {
    document.getElementById('restoreFile').click();
  };
  document.getElementById('restoreFile').addEventListener('change', function (e) {
    var file = e.target.files[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      alert('这个文件太大了，不像统计备份文件。');
      e.target.value = '';
      return;
    }
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var data = JSON.parse(reader.result);
        if (data && !Array.isArray(data) && data.app && data.app !== 'tongji') throw new Error('bad');
        var incoming = Array.isArray(data) ? data : data.records;
        if (!Array.isArray(incoming) || incoming.length > 20000) throw new Error('bad');
        // 先逐条校验清洗（类型/长度/数量/id），坏数据整条丢弃，不直接进记录
        var have = {};
        records.forEach(function (r) { have[r.id] = 1; });
        var cleanList = [], skipped = 0;
        incoming.forEach(function (r) {
          var clean = TongjiUtil.sanitizeRecord(r, newId);
          if (!clean || have[clean.id]) { skipped++; return; }
          have[clean.id] = 1;
          cleanList.push(clean);
        });
        if (!cleanList.length) {
          alert('没有可导入的新记录（重复或格式不对的已跳过 ' + skipped + ' 条）。');
          e.target.value = '';
          return;
        }
        if (!confirm('将导入 ' + cleanList.length + ' 条记录' +
            (skipped ? '，跳过重复/坏数据 ' + skipped + ' 条' : '') + '。确定导入吗？')) {
          e.target.value = '';
          return;
        }
        var before = records.length;
        cleanList.forEach(function (r) { records.push(r); });
        if (!save()) {
          records.length = before;
          alert('存储满了，导入没有保存。请备份导出后清空旧记录再导入。');
          render();
          e.target.value = '';
          return;
        }
        render();
        alert('导入完成，新增 ' + cleanList.length + ' 条（重复的自动跳过）。');
      } catch (err) {
        alert('这个文件不对，请选之前导出的统计备份文件。');
      }
      e.target.value = '';
    };
    reader.onerror = function () {
      alert('文件读取失败，请重新选一次。');
      e.target.value = '';
    };
    reader.readAsText(file);
  });

  function download(blob, name) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  }

  // 一键生成表格图片（按当前筛选）
  var TABLE_ROW_CAP = 60; // 每段最多60行：画布太高 iPhone 上会生成空白图
  function makeTableImage() {
    var s = applyAiDelta(TongjiParser.summarize(filtered()), filtered());
    // 末尾整体汇总区：每项目总份数（补财库三类分开，份/桶分开写），与汇总页一致
    var overall = TongjiParser.overallSummary(filtered()).map(function (r) {
      return { name: r.project, qty: r.text };
    });
    var rawSections = [['按客户', s.byCustomer], ['按人', s.byPerson],
      ['整体汇总（按项目）', overall]];
    var truncated = rawSections.some(function (x) { return x[1].length > TABLE_ROW_CAP; });
    var sections = rawSections.map(function (x) {
      var rows = x[1].slice(0, TABLE_ROW_CAP);
      if (x[1].length > TABLE_ROW_CAP) {
        rows = rows.concat([{ name: '…还有 ' + (x[1].length - TABLE_ROW_CAP) + ' 项，完整看导出文件', qty: '' }]);
      }
      return [x[0], rows];
    });
    var rows = sections.reduce(function (n, x) { return n + x[1].length + 1; }, 0);
    var W = 750, H = 190 + rows * 52 + 70 + (truncated ? 40 : 0);
    var c = document.createElement('canvas'); c.width = W; c.height = H;
    var x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
    x.fillStyle = '#1d1d1f'; x.font = 'bold 40px sans-serif';
    x.fillText('统计汇总', 40, 64);
    x.font = '26px sans-serif'; x.fillStyle = '#888';
    x.fillText(today() + '　合计 ' + s.totalQty, 40, 108);
    var y = 150;
    sections.forEach(function (sec) {
      x.fillStyle = '#07c160'; x.fillRect(40, y, W - 80, 46);
      x.fillStyle = '#fff'; x.font = 'bold 27px sans-serif';
      x.fillText(sec[0], 56, y + 33); y += 46;
      x.font = '27px sans-serif';
      sec[1].forEach(function (r, i) {
        if (i % 2) { x.fillStyle = '#f7f7f7'; x.fillRect(40, y, W - 80, 52); }
        x.fillStyle = '#1d1d1f';
        var q = String(r.qty);
        var qw = q ? x.measureText(q).width : 0;
        var label = r.name + unitBreakdown(r);
        label = TongjiUtil.fitText(label, W - 112 - qw - 16, function (t) {
          return x.measureText(t).width;
        });
        x.fillText(label, 56, y + 36);
        if (q) x.fillText(q, W - 56 - qw, y + 36);
        y += 52;
      });
    });
    if (truncated) {
      x.font = '24px sans-serif'; x.fillStyle = '#888';
      x.fillText('图片只显示每段前 ' + TABLE_ROW_CAP + ' 项，完整数据请导出表格文件', 40, y + 36);
    }
    return c;
  }
  var lastImgUrl = null;
  function showTable() {
    if (!filtered().length) { alert('还没有记录，先粘贴订单识别。'); return; }
    var c = makeTableImage();
    lastBlob = null; // 先清掉上一张，免得分享到旧图
    var btnShare = document.getElementById('btnShareImg');
    var btnSave = document.getElementById('btnSaveImg');
    btnShare.disabled = true; btnSave.disabled = true;
    btnShare.textContent = '生成中…';
    document.getElementById('imgModal').classList.remove('hidden');
    function ready(blob) {
      lastBlob = blob;
      btnShare.disabled = false; btnSave.disabled = false;
      btnShare.textContent = '分享转发';
      if (lastImgUrl) URL.revokeObjectURL(lastImgUrl);
      lastImgUrl = URL.createObjectURL(blob);
      document.getElementById('tableImg').src = lastImgUrl;
    }
    if (c.toBlob) {
      c.toBlob(function (b) {
        if (b) ready(b);
        else { btnShare.textContent = '生成失败，请重试'; }
      }, 'image/png');
    } else {
      document.getElementById('tableImg').src = c.toDataURL('image/png');
      btnShare.disabled = false; btnSave.disabled = false;
      btnShare.textContent = '分享转发';
    }
  }
  document.getElementById('btnTable').onclick = showTable;
  document.getElementById('btnTable2').onclick = showTable;
  document.getElementById('btnCloseImg').onclick = function () {
    document.getElementById('imgModal').classList.add('hidden');
  };
  document.getElementById('btnSaveImg').onclick = function () {
    if (lastBlob) download(lastBlob, '统计表格-' + today() + '.png');
    else alert('图片还在生成，稍等一下再保存。');
  };
  document.getElementById('btnShareImg').onclick = function () {
    if (!lastBlob) { alert('图片还在生成，稍等一下再分享。'); return; }
    var file = new File([lastBlob], '统计表格.png', { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      navigator.share({ files: [file], title: '统计表格' }).catch(function () {});
    } else download(lastBlob, '统计表格-' + today() + '.png');
  };


  /* ===== 喵喵机打印：安卓蓝牙直连；iPhone 保存图片用喵喵机 App 打 ===== */
  function meowMsg(t) { var el = document.getElementById('meowMsg'); if (el) el.textContent = t; }
  function detailLines() {
    var list = filtered();
    var lines = ['统计明细 ' + today(), '共 ' + list.length + ' 条'];
    list.forEach(function (r) {
      lines.push(r.person + ' ' + r.project + (r.inferred ? '（推测）' : '') +
        ' ×' + r.qty + (r.unit || '份') +
        (r.customer ? '（' + r.customer + '）' : ''));
    });
    return lines.join('\n');
  }
  function textCanvas(text) {
    // 喵喵机图片格式：57mm 纸宽 = 384 点，纯黑白高对比
    var W = 384, font = 24, lh = 34, pad = 16;
    var meas = document.createElement('canvas').getContext('2d');
    meas.font = 'bold ' + font + 'px sans-serif';
    var lines = [];
    text.split('\n').forEach(function (raw) {
      var line = '';
      for (var i = 0; i < raw.length; i++) {
        if (meas.measureText(line + raw[i]).width > W - pad * 2 && line) {
          lines.push(line); line = raw[i];
        } else line += raw[i];
      }
      lines.push(line);
    });
    var c = document.createElement('canvas');
    c.width = W; c.height = pad * 2 + lines.length * lh;
    var x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
    x.fillStyle = '#000'; x.font = 'bold ' + font + 'px sans-serif';
    lines.forEach(function (l, i) { x.fillText(l, pad, pad + font + i * lh); });
    return c;
  }
  function meowSaveImage() {
    if (!filtered().length) { alert('还没有记录，先粘贴订单识别。'); return; }
    var full = textCanvas(summaryText() + '\n\n' + detailLines());
    // 一张长图不分段：384 点宽纯黑白，存一张到相册，喵喵机 App 选这一张连着打印
    var img = window.TongjiMeow ? TongjiMeow.longImageCanvas(full) : full;
    img.toBlob(function (blob) {
      if (!blob) { meowMsg('图片生成失败，再点一次保存。'); return; }
      var file = new File([blob], '简印理单-喵喵机.png', { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        navigator.share({ files: [file], title: '简印理单' }).catch(function () {});
        meowMsg('已生成一张长图（57mm/384点黑白）。在分享里选“存储图像”存到相册，再打开喵喵机 App 选这一张连着打印。');
      } else {
        download(blob, '简印理单-喵喵机.png');
        meowMsg('已保存一张长图（57mm/384点黑白），打开喵喵机 App 选这一张连着打印。');
      }
    }, 'image/png');
  }
  function meowPrint(kind) {
    if (!filtered().length) { alert('还没有记录，先粘贴订单识别。'); return; }
    if (!window.TongjiMeow || !TongjiMeow.isSupported()) {
      meowMsg('iPhone Safari 不能蓝牙直连。已生成图片，保存到相册后用喵喵机 App 打印。');
      meowSaveImage(); return;
    }
    var canvas = textCanvas(kind === 'detail' ? detailLines() : summaryText());
    meowMsg('正在连接喵喵机…第一次要在弹窗里选你的喵喵机。');
    TongjiMeow.printCanvas(canvas, function (done, total) {
      meowMsg('正在连着打印一张长图… ' + done + '/' + total);
    }).then(function (r) {
      meowMsg('已发送到 ' + r.name + '（' + r.width + ' 点宽）。没出纸就检查喵喵机开机、纸和蓝牙，再点打印汇总。');
    }).catch(function (e) {
      if (e && e.name === 'NotFoundError') meowMsg('没选喵喵机。点“连接喵喵机”，在弹窗里选它。');
      else meowMsg('蓝牙打印没成功。确认喵喵机开机、没被喵喵机 App 占着，再试；或保存图片用 App 打印。');
    });
  }
  var btnMeowConnect = document.getElementById('btnMeowConnect');
  if (btnMeowConnect) btnMeowConnect.onclick = function () {
    if (!window.TongjiMeow || !TongjiMeow.isSupported()) {
      meowMsg('iPhone Safari 不能蓝牙直连。点下面“保存图片到相册”，再用喵喵机 App 打印。');
      return;
    }
    meowMsg('正在找喵喵机…');
    TongjiMeow.connect().then(function (name) {
      meowMsg('已连接 ' + name + '。以后打开会自动重连，直接点打印汇总/明细。');
    }).catch(function () {
      meowMsg('没连上。确认喵喵机开机、蓝牙打开、没被喵喵机 App 占着，再点一次。');
    });
  };
  var btnMeowSummary = document.getElementById('btnMeowSummary');
  if (btnMeowSummary) btnMeowSummary.onclick = function () { meowPrint('summary'); };
  var btnMeowDetail = document.getElementById('btnMeowDetail');
  if (btnMeowDetail) btnMeowDetail.onclick = function () { meowPrint('detail'); };
  var btnMeowSave = document.getElementById('btnMeowSave');
  if (btnMeowSave) btnMeowSave.onclick = meowSaveImage;
  if (window.TongjiMeow) {
    if (!TongjiMeow.isSupported()) {
      meowMsg('iPhone 不能蓝牙直连喵喵机。点“保存图片到相册”，再打开喵喵机 App 选图打印。');
      if (btnMeowConnect) btnMeowConnect.textContent = 'iPhone 用图片打印（点下面保存）';
    } else {
      TongjiMeow.autoReconnect().then(function (name) {
        if (name) meowMsg('已自动连接 ' + name + '，直接点打印汇总/明细。');
      });
    }
  }

  document.querySelectorAll('.tabbar button').forEach(function (b) {
    b.onclick = function () {
      document.querySelectorAll('.tabbar button').forEach(function (x) { x.classList.remove('active'); });
      document.querySelectorAll('.tab').forEach(function (x) { x.classList.remove('active'); });
      b.classList.add('active');
      document.getElementById(b.dataset.tab).classList.add('active');
    };
  });

  // 升级自动重算（v3.69）：存了原文的旧批，解析器版本变了就用新版
  // 重算替换那批记录（无品名按上次弹窗选择），汇总直接是新结果，
  // 不用重粘。没存原文的旧记录明说还是旧版算的，免得误认成新结果。
  (function upgradeReparse() {
    var changed = 0, staleNotice = false;
    importHistory.forEach(function (e) {
      var ver = e.parserVersion ||
        (typeof e.fingerprint === 'string' && e.fingerprint.indexOf('|') > 0
          ? e.fingerprint.split('|')[0] : '');
      if (!ver || ver === TongjiParser.version) return;
      var oldRecs = records.filter(function (r) { return e.ids.indexOf(r.id) >= 0; });
      if (!oldRecs.length) return;
      if (!e.text) { staleNotice = true; return; }
      try {
        var r = TongjiParser.parseWithReport(e.text);
        var found = r.records;
        if (TongjiParser.resolveInferredProjects) {
          found = TongjiParser.resolveInferredProjects(found);
        }
        var info = TongjiParser.unnamedProjectInfo
          ? TongjiParser.unnamedProjectInfo(found) : { count: 0 };
        if (info.count > 0) {
          if (!e.unnamedProject) { staleNotice = true; return; }
          found = TongjiParser.applyUnnamedProject(found, e.unnamedProject);
        }
        if (!found.length) { staleNotice = true; return; }
        var date = oldRecs[0].date || today();
        records = records.filter(function (x) { return e.ids.indexOf(x.id) < 0; });
        var ids = [];
        found.forEach(function (x) {
          x.date = date; x.id = newId(); ids.push(x.id); records.push(x);
        });
        var newFp = TongjiParser.batchFingerprint(e.text);
        batchKeys = batchKeys.filter(function (k) { return k !== e.fingerprint; });
        if (batchKeys.indexOf(newFp) < 0) batchKeys.push(newFp);
        e.ids = ids; e.fingerprint = newFp;
        e.parserVersion = TongjiParser.version;
        changed++;
      } catch (err) { staleNotice = true; }
    });
    if (changed) {
      save(); saveBatchKeys(); saveImportHistory();
      document.getElementById('parseMsg').textContent =
        '已升级 v' + TongjiParser.version + '，旧批已自动用新版重算，下面汇总就是新结果。';
    } else if (staleNotice && records.length) {
      document.getElementById('parseMsg').textContent =
        '已升级 v' + TongjiParser.version + '，下面是旧版算的记录。重新粘贴这批，会自动用新版重算替换。';
    }
  })();

  refreshUndoBtn();
  showAiBox();
  render();
})();

/* ===== 傻瓜化:示例/粘贴自动识别滚动/清空确认撤销/断网提示 ===== */
(function () {
  var paste = document.getElementById('paste');
  var countBar = document.createElement('div');
  countBar.style.cssText = 'font-size:13px;color:#888;margin:4px 2px';
  if (paste && paste.parentNode) paste.parentNode.insertBefore(countBar, paste.nextSibling);
  function refreshCount() {
    if (!paste) return;
    var v = paste.value;
    var msgs = (v.match(/\d{4}年\d{1,2}月\d{1,2}日\s+\d{1,2}:\d{2}/g) || []).length;
    countBar.textContent = v ? ('已粘贴 ' + v.length + ' 字' + (msgs ? '，约 ' + msgs + ' 条消息' : '') + '。可继续追加粘贴，不会覆盖。') : '';
  }
  if (paste) { paste.addEventListener('input', refreshCount); refreshCount(); }
  var undoBar = document.createElement('div'); undoBar.id = 'foolUndo';
  undoBar.innerHTML = '<span>已清空输入</span><button type="button">撤销恢复</button>';
  document.body.appendChild(undoBar);
  var off = document.createElement('div'); off.id = 'foolOffline';
  off.textContent = document.body.classList.contains('locked') ? '现在没网。激活要联网，连上网再激活。' : '现在没网。粘贴统计、生成表格都能继续用，记录存在手机里。';
  document.body.appendChild(off);
  function net() { off.textContent = document.body.classList.contains('locked') ? '现在没网。激活要联网，连上网再激活。' : '现在没网。粘贴统计、生成表格都能继续用，记录存在手机里。'; off.style.display = navigator.onLine ? 'none' : 'block'; }
  window.addEventListener('offline', net); window.addEventListener('online', net); net();
  var ex = document.getElementById('btnExample');
  if (ex) ex.addEventListener('click', function () {
    // 示例只填入输入框，不直接导入，免得示例数据混进真实统计
    paste.value = '阿强\n21:21\n张小明 男 属龙 2000年1月1日 化太岁1份 接贵人四方\n\n小美\n21:30\n李小红 女 属兔 1999年5月2日 健康符2份';
    document.getElementById('parseMsg').textContent =
      '这是示例。点“识别统计”会真的加进记录，试完可以点“撤销上次导入”删掉。';
    paste.focus();
  });
  var pasteTimer = null, pasteWasEmpty = false;
  if (paste) paste.addEventListener('paste', function () {
    if (!paste.value.trim()) pasteWasEmpty = true;
    // 等粘贴内容稳定再自动识别：大批粘贴/连续追加粘贴时不抢跑，
    // 免得只认到前面一截、后面被当重复批次挡掉
    clearTimeout(pasteTimer);
    var lastLen = -1, stable = 0;
    (function waitStable() {
      pasteTimer = setTimeout(function () {
        var len = paste.value.length;
        if (!paste.value.trim()) { pasteWasEmpty = false; return; }
        if (len !== lastLen) { lastLen = len; stable = 0; waitStable(); return; }
        stable++;
        if (stable < 2) { waitStable(); return; }
        // 框里有旧文字也自动识别：粘了新批却没点识别、汇总还是旧的，
        // 是最容易误以为没更新的坑（v3.60）。弹窗开着时先选完再粘。
        var modal = document.getElementById('batchModal');
        if (modal && !modal.classList.contains('hidden')) {
          document.getElementById('parseMsg').textContent =
            '先在弹窗里选「替换」或「追加」，再粘下一批。';
          return;
        }
        pasteWasEmpty = false;
        document.getElementById('btnParse').click();
        setTimeout(function () {
          // 有没认全提示先停在提示处看核对，没有才滚到生成表格（v3.65）
          var ub = document.getElementById('unrecBox');
          if (ub && !ub.classList.contains('hidden')) {
            ub.scrollIntoView({ behavior: 'smooth', block: 'center' });
            return;
          }
          var tb = document.getElementById('btnTable');
          if (tb) tb.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 500);
      }, 400);
    })();
  });
  var saved = '', timer = null;
  var clearBtn = document.getElementById('btnClearInput');
  if (clearBtn) clearBtn.addEventListener('click', function (ev) {
    if (!paste.value.trim()) return;
    if (!confirm('确定清空输入框吗？\n已经统计好的记录不会删，只清输入框。')) {
      ev.stopImmediatePropagation(); ev.preventDefault(); return;
    }
    saved = paste.value;
    setTimeout(function () {
      undoBar.style.display = 'flex';
      clearTimeout(timer);
      timer = setTimeout(function () { undoBar.style.display = 'none'; }, 10000);
    }, 50);
  }, true);
  undoBar.querySelector('button').addEventListener('click', function () {
    paste.value = saved; undoBar.style.display = 'none';
  });
})();

/* 版本缓存刷新：查 version.json（不走缓存），有新版自动带版本号重载，防旧缓存没认姓名 */
(function(){
  var APP_VERSION = "3.71";
  window.__TONGJI_VERSION__ = APP_VERSION;
  var el = document.getElementById('appVer'); if (el) el.textContent = 'v' + APP_VERSION;
  try {
    fetch('version.json?t=' + Date.now(), {cache:'no-store'}).then(function(r){return r.json();}).then(function(d){
      if (d && d.version && d.version !== APP_VERSION && location.search.indexOf('v=' + d.version) < 0) {
        location.replace(location.pathname + '?v=' + d.version);
      }
    }).catch(function(){});
  } catch(e){}
})();
