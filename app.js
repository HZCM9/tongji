(function () {
  'use strict';
  var KEY = 'tongji-records-v1';
  var BATCH_KEY = 'tongji-batch-keys-v1';
  var DETAIL_CAP = 200; // 明细先显示200条，大批量不卡
  var records = load();
  var batchKeys = loadBatchKeys();
  var lastBlob = null;
  var lastImport = null; // {ids:[], fingerprint}
  var filter = { mode: 'all', date: '', search: '' };
  var showAllDetail = false;

  function loadBatchKeys() {
    try { return JSON.parse(localStorage.getItem(BATCH_KEY) || '[]'); } catch (e) { return []; }
  }
  function saveBatchKeys() {
    try { localStorage.setItem(BATCH_KEY, JSON.stringify(batchKeys.slice(-200))); } catch (e) {}
  }
  function load() {
    try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch (e) { return []; }
  }
  function newId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }
  records.forEach(function (r) { if (!r.id) r.id = newId(); });

  // 记录先存本机（关页面/退出不消失）；配了后台接口再同步到服务器，见 BACKEND.md。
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
      alert('手机存储满了，记录可能没存上。\n请点“备份导出”保存一份，再清空旧记录。');
      return;
    }
    if (window.TONGJI_API_BASE) {
      fetch(window.TONGJI_API_BASE + '/api/records', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ records: records })
      }).then(function () { setSaveState('记录已保存到后台'); })
        .catch(function () { setSaveState('已存本机，后台同步失败'); });
    }
  }
  function setSaveState(t) { document.getElementById('saveState').textContent = t; }
  // 本地日期（不能用UTC，凌晨会差一天）
  function localDate(d) {
    d = d || new Date();
    var m = String(d.getMonth() + 1), day = String(d.getDate());
    return d.getFullYear() + '-' + (m.length < 2 ? '0' + m : m) + '-' + (day.length < 2 ? '0' + day : day);
  }
  function today() { return localDate(); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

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
    var s = TongjiParser.summarize(rows);
    var all = TongjiParser.summarize(records);
    var todayRows = records.filter(function (r) { return r.date === today(); });
    var ts = TongjiParser.summarize(todayRows);
    document.getElementById('todayTotal').textContent = ts.totalQty + '（' + ts.totalCount + '条）';
    document.getElementById('allTotal').textContent = all.totalQty + '（' + all.totalCount + '条）';
    document.getElementById('filterNote').textContent = filterLabel();
    document.getElementById('sumFilterNote').textContent = filterLabel();
    document.getElementById('detailNote').textContent =
      '共 ' + rows.length + ' 条' + (rows.length > DETAIL_CAP && !showAllDetail
        ? '，先显示前 ' + DETAIL_CAP + ' 条' : '');
    var shown = showAllDetail ? rows : rows.slice(0, DETAIL_CAP);
    document.getElementById('detailList').innerHTML = shown.length
      ? shown.map(function (r) {
          return '<div class="detail-row"><span>' + esc(r.date || '') + ' ' +
            esc(r.customer || '未识别客户') + ' · ' + esc(r.person) + ' · ' + esc(r.project) +
            '</span><span class="qty-ctl">' +
            '<button data-act="dec" data-id="' + r.id + '">－</button>' +
            '<b>' + r.qty + esc(r.unit) + '</b>' +
            '<button data-act="inc" data-id="' + r.id + '">＋</button>' +
            '<button data-act="del" data-id="' + r.id + '" class="del">删</button>' +
            '</span></div>';
        }).join('')
      : '<div class="empty">没有符合的记录。</div>';
    var btnAll = document.getElementById('btnShowAll');
    btnAll.classList.toggle('hidden', !(rows.length > DETAIL_CAP && !showAllDetail));
    fill('sumProject', s.byProject); fill('sumCustomer', s.byCustomer);
    fill('sumPerson', s.byPerson.slice(0, DETAIL_CAP));
  }
  function fill(id, rows) {
    document.getElementById(id).innerHTML = rows.length
      ? rows.map(function (r) { return '<div><span>' + esc(r.name) + '</span><b>' + r.qty + '</b></div>'; }).join('')
      : '<div class="empty">暂无</div>';
  }

  // 明细单条改数量/删除
  document.getElementById('detailList').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-act]');
    if (!b) return;
    var r = records.filter(function (x) { return x.id === b.dataset.id; })[0];
    if (!r) return;
    if (b.dataset.act === 'inc') r.qty += 1;
    else if (b.dataset.act === 'dec') { if (r.qty > 1) r.qty -= 1; else return; }
    else if (b.dataset.act === 'del') {
      if (!confirm('删掉这一条？\n' + (r.customer || '') + ' ' + r.person + ' ' + r.project + ' ' + r.qty + r.unit)) return;
      records = records.filter(function (x) { return x.id !== r.id; });
    }
    save(); render();
  });
  document.getElementById('btnShowAll').onclick = function () { showAllDetail = true; render(); };

  // 搜索 + 日期筛选
  document.getElementById('search').addEventListener('input', function (e) {
    filter.search = e.target.value.trim(); showAllDetail = false; render();
  });
  document.querySelectorAll('.filter-btn').forEach(function (b) {
    b.onclick = function () {
      document.querySelectorAll('.filter-btn').forEach(function (x) { x.classList.remove('active'); });
      b.classList.add('active');
      filter.mode = b.dataset.filter; showAllDetail = false; render();
    };
  });
  document.getElementById('btnFilterDate').onclick = function () {
    var v = document.getElementById('filterDate').value;
    if (!v) { alert('先选一个日期。'); return; }
    document.querySelectorAll('.filter-btn').forEach(function (x) { x.classList.remove('active'); });
    filter.mode = 'date'; filter.date = v; showAllDetail = false; render();
  };

  document.getElementById('btnParse').onclick = function () {
    var text = document.getElementById('paste').value.trim();
    var msg = document.getElementById('parseMsg');
    if (!text) { msg.textContent = '先把微信订单文字粘贴进来。'; return; }
    var result = TongjiParser.parseWithReport(text);
    var found = result.records;
    if (!found.length) { msg.textContent = '没识别到订单，检查一下粘贴的内容。'; return; }
    // 重复批次检测：正文相同（忽略昵称行和时间行）默认不重复统计
    var fingerprint = TongjiParser.batchFingerprint(text);
    if (batchKeys.indexOf(fingerprint) >= 0) {
      if (!confirm('这批订单好像已经导入过了（正文相同）。\n确定是新单、要再导入一次吗？')) {
        msg.textContent = '已取消，没有重复统计。';
        return;
      }
    } else {
      batchKeys.push(fingerprint);
      saveBatchKeys();
    }
    var ids = [];
    found.forEach(function (r) {
      r.date = today(); r.id = newId(); ids.push(r.id); records.push(r);
    });
    lastImport = { ids: ids, fingerprint: fingerprint };
    document.getElementById('btnUndo').classList.remove('hidden');
    save(); render();
    msg.textContent = '识别了 ' + found.length + ' 条，已保存。';
    var box = document.getElementById('unrecBox');
    if (result.unrecognized.length) {
      document.getElementById('unrecList').innerHTML =
        result.unrecognized.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('');
      box.classList.remove('hidden');
    } else {
      box.classList.add('hidden');
    }
  };
  document.getElementById('btnUndo').onclick = function () {
    if (!lastImport) return;
    if (!confirm('撤销上次导入的 ' + lastImport.ids.length + ' 条？')) return;
    var ids = lastImport.ids;
    records = records.filter(function (r) { return ids.indexOf(r.id) < 0; });
    batchKeys = batchKeys.filter(function (k) { return k !== lastImport.fingerprint; });
    saveBatchKeys();
    lastImport = null;
    document.getElementById('btnUndo').classList.add('hidden');
    document.getElementById('unrecBox').classList.add('hidden');
    document.getElementById('parseMsg').textContent = '已撤销上次导入。';
    save(); render();
  };
  document.getElementById('btnClearInput').onclick = function () {
    document.getElementById('paste').value = '';
    document.getElementById('parseMsg').textContent = '';
    document.getElementById('unrecBox').classList.add('hidden');
  };
  document.getElementById('btnClearAll').onclick = function () {
    if (!records.length) return;
    if (!confirm('确定清空全部统计记录吗？清空后不能恢复。建议先备份导出。')) return;
    records = []; batchKeys = []; lastImport = null;
    document.getElementById('btnUndo').classList.add('hidden');
    saveBatchKeys(); save(); render();
  };

  // 手动补一条
  document.getElementById('btnManual').onclick = function () {
    var person = document.getElementById('mPerson').value.trim();
    var project = document.getElementById('mProject').value.trim();
    var qty = parseInt(document.getElementById('mQty').value, 10);
    if (!person || !project || !(qty > 0)) { alert('姓名、项目、数量都要填。'); return; }
    records.push({
      id: newId(), date: today(),
      customer: document.getElementById('mCustomer').value.trim(),
      person: person, project: project, qty: qty, unit: '份'
    });
    document.getElementById('mPerson').value = '';
    document.getElementById('mProject').value = '';
    document.getElementById('mQty').value = '1';
    save(); render();
    alert('已添加。');
  };

  function summaryText() {
    var s = TongjiParser.summarize(filtered());
    function lines(title, rows) {
      return title + '\n' + rows.map(function (r) { return r.name + '：' + r.qty; }).join('\n');
    }
    return '统计汇总 ' + today() + (filterLabel() ? '\n' + filterLabel() : '') +
      '\n合计：' + s.totalQty + '\n\n' +
      lines('【按项目】', s.byProject) + '\n\n' + lines('【按客户】', s.byCustomer) +
      '\n\n' + lines('【按人】', s.byPerson);
  }
  document.getElementById('btnCopy').onclick = function () {
    var t = summaryText();
    if (navigator.clipboard) navigator.clipboard.writeText(t).then(function () { alert('汇总已复制，可以粘贴到微信。'); });
    else prompt('复制下面的汇总：', t);
  };
  document.getElementById('btnCsv').onclick = function () {
    var rows = [['日期', '客户', '姓名', '项目', '数量', '单位']].concat(filtered().map(function (r) {
      return [r.date || '', r.customer || '', r.person, r.project, r.qty, r.unit];
    }));
    var csv = '\ufeff' + rows.map(function (r) {
      return r.map(function (c) { return '"' + String(c).replace(/"/g, '""') + '"'; }).join(',');
    }).join('\n');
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
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var data = JSON.parse(reader.result);
        var incoming = Array.isArray(data) ? data : data.records;
        if (!Array.isArray(incoming)) throw new Error('bad');
        var have = {};
        records.forEach(function (r) { have[r.id] = 1; });
        var added = 0;
        incoming.forEach(function (r) {
          if (!r || !r.person || !r.project) return;
          if (!r.id) r.id = newId();
          if (have[r.id]) return;
          have[r.id] = 1;
          records.push(r); added++;
        });
        save(); render();
        alert('导入完成，新增 ' + added + ' 条（重复的自动跳过）。');
      } catch (err) {
        alert('这个文件不对，请选之前导出的统计备份文件。');
      }
      e.target.value = '';
    };
    reader.readAsText(file);
  });

  function download(blob, name) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name; a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  }

  // 一键生成表格图片（按当前筛选）
  function makeTableImage() {
    var s = TongjiParser.summarize(filtered());
    var sections = [['按项目', s.byProject], ['按客户', s.byCustomer], ['按人', s.byPerson]];
    var rows = sections.reduce(function (n, x) { return n + x[1].length + 1; }, 0);
    var W = 750, H = 190 + rows * 52 + 70;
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
        x.fillStyle = '#1d1d1f'; x.fillText(r.name, 56, y + 36);
        var q = String(r.qty);
        x.fillText(q, W - 56 - x.measureText(q).width, y + 36);
        y += 52;
      });
    });
    return c;
  }
  function showTable() {
    if (!filtered().length) { alert('还没有记录，先粘贴订单识别。'); return; }
    var c = makeTableImage();
    document.getElementById('tableImg').src = c.toDataURL('image/png');
    c.toBlob(function (b) { lastBlob = b; }, 'image/png');
    document.getElementById('imgModal').classList.remove('hidden');
  }
  document.getElementById('btnTable').onclick = showTable;
  document.getElementById('btnTable2').onclick = showTable;
  document.getElementById('btnCloseImg').onclick = function () {
    document.getElementById('imgModal').classList.add('hidden');
  };
  document.getElementById('btnSaveImg').onclick = function () {
    if (lastBlob) download(lastBlob, '统计表格-' + today() + '.png');
  };
  document.getElementById('btnShareImg').onclick = function () {
    if (!lastBlob) return;
    var file = new File([lastBlob], '统计表格.png', { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      navigator.share({ files: [file], title: '统计表格' }).catch(function () {});
    } else download(lastBlob, '统计表格-' + today() + '.png');
  };

  document.querySelectorAll('.tabbar button').forEach(function (b) {
    b.onclick = function () {
      document.querySelectorAll('.tabbar button').forEach(function (x) { x.classList.remove('active'); });
      document.querySelectorAll('.tab').forEach(function (x) { x.classList.remove('active'); });
      b.classList.add('active');
      document.getElementById(b.dataset.tab).classList.add('active');
    };
  });

  render();
})();
