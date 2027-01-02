/* 简印理单 · 喵喵机（Paperang）打印
   安卓 Chrome：Web Bluetooth 直连 BLE FF00 / A5 协议（社区逆向，未真机验证）。
   iOS Safari 不支持 Web Bluetooth：调用方改走生成图片→保存相册→喵喵机 App 打印。 */
(function (global) {
  'use strict';
  var SERVICE = 0xff00, WRITE_CHAR = 0xff02;
  var CRC_SEED = 0x35769521;
  var IMAGE_WIDTH = 384;        // 57mm 纸宽，384 点（喵喵机 App 图片格式）
  var SEGMENT_MAX_HEIGHT = 1400; // 长图分段高度，防 App/相册截断
  var device = null, characteristic = null, connectedName = '';

  function isSupported() {
    return !!(global.navigator && navigator.bluetooth && navigator.bluetooth.requestDevice);
  }
  function isIOS() {
    var ua = (global.navigator && navigator.userAgent) || '';
    return /iPhone|iPad|iPod/i.test(ua) ||
      (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
  }
  // P2/P2S/P2 HD/P3 等 57mm 机型 576 点；P1 等 384 点
  function detectWidth(name) {
    return /P2|P3|HD|57/i.test(name || '') ? 576 : 384;
  }

  var CRC_TABLE = null;
  function crc32(bytes, seed) {
    if (!CRC_TABLE) {
      CRC_TABLE = [];
      for (var n = 0; n < 256; n++) {
        var c = n;
        for (var k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
        CRC_TABLE[n] = c >>> 0;
      }
    }
    var crc = (seed == null ? CRC_SEED : seed) >>> 0;
    for (var i = 0; i < bytes.length; i++) {
      crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    }
    return crc >>> 0;
  }
  // A5 帧：A5 01 | len(LE16) | payload | crc32(payload,seed)(LE32) | 5A
  // payload：command(BE16) | msgType | contentLen(LE16) | content
  function frame(command, content, msgType) {
    content = content || new Uint8Array(0);
    var payload = new Uint8Array(5 + content.length);
    payload[0] = (command >> 8) & 0xff; payload[1] = command & 0xff;
    payload[2] = msgType || 0;
    payload[3] = content.length & 0xff; payload[4] = (content.length >> 8) & 0xff;
    payload.set(content, 5);
    var out = new Uint8Array(4 + payload.length + 4 + 1);
    out[0] = 0xa5; out[1] = 0x01;
    out[2] = payload.length & 0xff; out[3] = (payload.length >> 8) & 0xff;
    out.set(payload, 4);
    var crc = crc32(payload);
    var p = 4 + payload.length;
    out[p] = crc & 0xff; out[p + 1] = (crc >> 8) & 0xff;
    out[p + 2] = (crc >> 16) & 0xff; out[p + 3] = (crc >> 24) & 0xff;
    out[p + 4] = 0x5a;
    return out;
  }
  // canvas → 1bit 点阵（MSB 在前，1=黑），等比缩放到 width 点宽
  function bitmapFromCanvas(canvas, width) {
    var scale = width / canvas.width;
    var h = Math.max(1, Math.round(canvas.height * scale));
    var c = document.createElement('canvas'); c.width = width; c.height = h;
    var x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, width, h);
    x.drawImage(canvas, 0, 0, width, h);
    var img = x.getImageData(0, 0, width, h).data;
    var rowBytes = width / 8;
    var rows = [];
    for (var yy = 0; yy < h; yy++) {
      var row = new Uint8Array(rowBytes);
      for (var xx = 0; xx < width; xx++) {
        var i = (yy * width + xx) * 4;
        var gray = img[i] * 0.299 + img[i + 1] * 0.587 + img[i + 2] * 0.114;
        if (img[i + 3] > 128 && gray < 180) row[xx >> 3] |= 0x80 >> (xx & 7);
      }
      rows.push(row);
    }
    return rows;
  }
  function printFrames(rows, width) {
    var frames = [
      frame(0x0511, new Uint8Array([80])),      // 浓度
      frame(0x0520, new Uint8Array([0])),       // 纸张类型：普通纸
      frame(0x0519, new Uint8Array(0))          // 开始
    ];
    var seq = 0, perPacket = width >= 576 ? 4 : 8;
    for (var i = 0; i < rows.length; i += perPacket) {
      var chunk = rows.slice(i, i + perPacket);
      var content = new Uint8Array(2 + chunk.length * rows[0].length);
      content[0] = seq & 0xff; content[1] = (seq >> 8) & 0xff; seq++;
      chunk.forEach(function (r, j) { content.set(r, 2 + j * r.length); });
      frames.push(frame(0x051b, content));      // 位图块（序号递增）
    }
    // 尾部走纸：空白行
    for (var f = 0; f < 24; f += perPacket) {
      var blank = new Uint8Array(2 + perPacket * rows[0].length);
      blank[0] = seq & 0xff; blank[1] = (seq >> 8) & 0xff; seq++;
      frames.push(frame(0x051b, blank));
    }
    frames.push(frame(0x051a, new Uint8Array(0))); // 结束
    return frames;
  }


  // 长图分段区间：每段不超过 maxHeight，段间不重叠不丢行
  function segmentRanges(height, maxHeight) {
    maxHeight = maxHeight || SEGMENT_MAX_HEIGHT;
    var ranges = [];
    for (var y = 0; y < height; y += maxHeight) {
      ranges.push({ y: y, height: Math.min(maxHeight, height - y) });
    }
    return ranges.length ? ranges : [{ y: 0, height: 0 }];
  }
  // 纯黑白高对比二值化（无灰阶，热敏打印最清晰）
  function binarizeCanvas(canvas) {
    var x = canvas.getContext('2d');
    var img = x.getImageData(0, 0, canvas.width, canvas.height);
    var d = img.data;
    for (var i = 0; i < d.length; i += 4) {
      var gray = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
      var v = (d[i + 3] > 128 && gray < 180) ? 0 : 255;
      d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255;
    }
    x.putImageData(img, 0, 0);
    return canvas;
  }
  // 384 点宽长图切成多段（每段一张图，顺序打印）
  function segmentCanvas(canvas, maxHeight) {
    return segmentRanges(canvas.height, maxHeight).map(function (r) {
      var c = document.createElement('canvas');
      c.width = canvas.width; c.height = r.height;
      var x = c.getContext('2d');
      x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
      x.drawImage(canvas, 0, r.y, canvas.width, r.height, 0, 0, canvas.width, r.height);
      return binarizeCanvas(c);
    });
  }

  function onDisconnected() { characteristic = null; connectedName = ''; }
  function attach(dev) {
    device = dev;
    if (dev.addEventListener) dev.addEventListener('gattserverdisconnected', onDisconnected);
    return dev.gatt.connect()
      .then(function (server) { return server.getPrimaryService(SERVICE); })
      .then(function (svc) { return svc.getCharacteristic(WRITE_CHAR); })
      .then(function (ch) {
        characteristic = ch; connectedName = dev.name || '喵喵机';
        try { localStorage.setItem('tongji-meow-id', dev.id || ''); } catch (e) {}
        return connectedName;
      });
  }
  function connect() {
    if (!isSupported()) return Promise.reject(new Error('unsupported'));
    if (characteristic && device && device.gatt && device.gatt.connected) {
      return Promise.resolve(connectedName);
    }
    return navigator.bluetooth.requestDevice({
      filters: [{ namePrefix: 'Paperang' }, { namePrefix: 'MiaoMiaoJi' },
        { namePrefix: '喵喵机' }, { services: [SERVICE] }],
      optionalServices: [SERVICE]
    }).then(attach);
  }
  // 自动重连：浏览器记住过的设备（需用户先授权过一次），不用再选
  function autoReconnect() {
    if (!isSupported() || !navigator.bluetooth.getDevices) return Promise.resolve(null);
    return navigator.bluetooth.getDevices().then(function (list) {
      var saved = '';
      try { saved = localStorage.getItem('tongji-meow-id') || ''; } catch (e) {}
      var dev = list.filter(function (d) { return saved && d.id === saved; })[0] ||
        list.filter(function (d) { return /Paperang|MiaoMiaoJi|喵喵机/i.test(d.name || ''); })[0];
      if (!dev) return null;
      return attach(dev).catch(function () { return null; });
    }).catch(function () { return null; });
  }
  function writeAll(bytes) {
    var CHUNK = 180, chain = Promise.resolve();
    for (var i = 0; i < bytes.length; i += CHUNK) {
      (function (part) {
        chain = chain.then(function () {
          if (characteristic.writeValueWithoutResponse) {
            return characteristic.writeValueWithoutResponse(part);
          }
          return characteristic.writeValue(part);
        });
      })(bytes.slice(i, i + CHUNK));
    }
    return chain;
  }
  function printCanvas(canvas, onProgress) {
    return connect().then(function () {
      var width = detectWidth(connectedName);
      var rows = bitmapFromCanvas(canvas, width);
      var frames = printFrames(rows, width);
      var chain = Promise.resolve();
      frames.forEach(function (fr, idx) {
        chain = chain.then(function () {
          if (onProgress) onProgress(idx + 1, frames.length);
          return writeAll(fr);
        });
      });
      return chain.then(function () { return { name: connectedName, width: width, rows: rows.length }; });
    });
  }

  var api = {
    isSupported: isSupported, isIOS: isIOS, detectWidth: detectWidth,
    crc32: crc32, frame: frame, bitmapFromCanvas: bitmapFromCanvas,
    printFrames: printFrames, connect: connect, autoReconnect: autoReconnect,
    IMAGE_WIDTH: IMAGE_WIDTH, SEGMENT_MAX_HEIGHT: SEGMENT_MAX_HEIGHT,
    segmentRanges: segmentRanges, binarizeCanvas: binarizeCanvas, segmentCanvas: segmentCanvas,
    printCanvas: printCanvas,
    connectedName: function () { return connectedName; }
  };
  global.TongjiMeow = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
