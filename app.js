(function () {
  'use strict';
  var KEY = 'tongji-records-v1';
  var BATCH_KEY = 'tongji-batch-keys-v1';
  var records = load();
  var batchKeys = loadBatchKeys();
  function loadBatchKeys() {
    try { return JSON.parse(localStorage.getItem(BATCH_KEY) || '[]'); } catch (e) { return []; }
  }
  function saveBatchKeys() { localStorage.setItem(BATCH_KEY, JSON.stringify(batchKeys.slice(-200))); }
  var lastBlob = null;

  function load() {
    try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch (e) { return []; }
  }
  // 记录先存本机（关页面/退出不消失）；配了后台接口再同步到服务器，见 BACKEND.md。
  function save() {
    localStorage.setItem(KEY, JSON.stringify(records));
    setSaveState('记录已保存');
    if (window.TONGJI_API_BASE) {
      fetch(window.TONGJI_API_BASE + '/api/records', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ records: records })
      }).then(function () { setSaveState('记录已保存到后台'); })
        .catch(function () { setSaveState('已存本机，后台同步失败'); });
    }
  }
  function setSaveState(t) { document.getElementById('saveState').textContent = t; }
  function today() { return new Date().toISOString().slice(0, 10); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  function render() {
    var s = TongjiParser.summarize(records);
    document.getElementById('todayTotal').textContent = s.totalQty + '（' + s.totalCount + '条）';
    document.getElementById('detailList').innerHTML = records.length
      ? records.map(function (r) {
          return '<div><span>' + esc(r.customer || '未识别客户') + ' · ' + esc(r.person) +
            ' · ' + esc(r.project) + '</span><b>' + r.qty + esc(r.unit) + '</b></div>';
        }).join('')
      : '<div class="empty">还没有记录，先粘贴订单识别。</div>';
    fill('sumProject', s.byProject); fill('sumCustomer', s.byCustomer); fill('sumPerson', s.byPerson);
  }
  function fill(id, rows) {
    document.getElementById(id).innerHTML = rows.length
      ? rows.map(function (r) { return '<div><span>' + esc(r.name) + '</span><b>' + r.qty + '</b></div>'; }).join('')
      : '<div class="empty">暂无</div>';
  }

  document.getElementById('btnParse').onclick = function () {
    var text = document.getElementById('paste').value.trim();
    var msg = document.getElementById('parseMsg');
    if (!text) { msg.textContent = '先把微信订单文字粘贴进来。'; return; }
    var found = TongjiParser.parseOrders(text);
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
    found.forEach(function (r) { r.date = today(); records.push(r); });
    save(); render();
    msg.textContent = '识别了 ' + found.length + ' 条，已保存。';
  };
  document.getElementById('btnClearInput').onclick = function () {
    document.getElementById('paste').value = '';
    document.getElementById('parseMsg').textContent = '';
  };
  document.getElementById('btnClearAll').onclick = function () {
    if (!records.length) return;
    if (!confirm('确定清空全部统计记录吗？清空后不能恢复。')) return;
    records = []; batchKeys = []; saveBatchKeys(); save(); render();
  };

  function summaryText() {
    var s = TongjiParser.summarize(records);
    function lines(title, rows) {
      return title + '\n' + rows.map(function (r) { return r.name + '：' + r.qty; }).join('\n');
    }
    return '统计汇总 ' + today() + '\n合计：' + s.totalQty + '\n\n' +
      lines('【按项目】', s.byProject) + '\n\n' + lines('【按客户】', s.byCustomer) +
      '\n\n' + lines('【按人】', s.byPerson);
  }
  document.getElementById('btnCopy').onclick = function () {
    var t = summaryText();
    if (navigator.clipboard) navigator.clipboard.writeText(t).then(function () { alert('汇总已复制，可以粘贴到微信。'); });
    else prompt('复制下面的汇总：', t);
  };
  document.getElementById('btnCsv').onclick = function () {
    var rows = [['日期', '客户', '姓名', '项目', '数量', '单位']].concat(records.map(function (r) {
      return [r.date || '', r.customer || '', r.person, r.project, r.qty, r.unit];
    }));
    var csv = '\ufeff' + rows.map(function (r) {
      return r.map(function (c) { return '"' + String(c).replace(/"/g, '""') + '"'; }).join(',');
    }).join('\n');
    download(new Blob([csv], { type: 'text/csv' }), '统计-' + today() + '.csv');
  };
  function download(blob, name) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name; a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  }

  // 一键生成表格图片
  function makeTableImage() {
    var s = TongjiParser.summarize(records);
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
    if (!records.length) { alert('还没有记录，先粘贴订单识别。'); return; }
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
