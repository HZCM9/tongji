// 统计小程序工具：记录校验、CSV 防公式注入、表格图片文字截断。浏览器与 Node 测试共用。
(function (root) {
  'use strict';

  var MAX_TEXT = 60;
  var MAX_QTY = 99999;

  function cleanText(v, max) {
    if (typeof v !== 'string') return null;
    // 去掉控制字符（含换行），避免渲染/CSV/图片里串行
    var s = v.replace(/[\u0000-\u001F\u007F]/g, ' ').trim();
    if (!s) return null;
    return s.slice(0, max || MAX_TEXT);
  }

  // 校验一条记录（备份导入/本机存储都走这里）：只保留已知字段，
  // 类型不对的整条丢弃，id 不合规就换新 id（防 data-id 属性注入）。
  // newId: () => string
  function sanitizeRecord(r, newId) {
    if (!r || typeof r !== 'object' || Array.isArray(r)) return null;
    var person = cleanText(r.person);
    var project = cleanText(r.project);
    if (!person || !project) return null;
    var qty = typeof r.qty === 'number' ? r.qty : NaN;
    if (!isFinite(qty) || qty <= 0 || qty > MAX_QTY) return null;
    qty = Math.floor(qty);
    if (qty <= 0) return null;
    var customer = cleanText(r.customer) || '';
    var unit = cleanText(r.unit, 4) || '份';
    var date = (typeof r.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.date)) ? r.date : '';
    var id = (typeof r.id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(r.id)) ? r.id : newId();
    return { id: id, date: date, customer: customer, person: person, project: project, qty: qty, unit: unit };
  }

  // CSV 单元格：引号转义 + 公式注入防护（= + - @ | 开头、或空白后跟这些符号，
  // Excel 打开会当公式执行，前缀单引号让它当文本）
  function csvCell(c) {
    var s = String(c == null ? '' : c);
    if (/^\s*[=+\-@|]/.test(s) || /^[\t\r]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  }

  // 表格图片：名字太长截断加省略号，不跟右边数量重叠。measure: (text)=>width
  function fitText(text, maxWidth, measure) {
    var s = String(text == null ? '' : text);
    if (measure(s) <= maxWidth) return s;
    var lo = 0, hi = s.length;
    while (lo < hi) {
      var mid = Math.ceil((lo + hi) / 2);
      if (measure(s.slice(0, mid) + '…') <= maxWidth) lo = mid;
      else hi = mid - 1;
    }
    return s.slice(0, lo) + '…';
  }

  var api = { sanitizeRecord: sanitizeRecord, csvCell: csvCell, fitText: fitText, MAX_QTY: MAX_QTY };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.TongjiUtil = api;
})(typeof window !== 'undefined' ? window : globalThis);
