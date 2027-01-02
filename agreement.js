/* 简印协议确认弹窗（通用 AgreementModal）
   三场景：首次启动 / 购买付款前 / 开启 AI 复核前。
   同意记录：协议名、协议版本号、同意时间、设备标识、激活码或订单号（如有）、
   客户端版本；本地保存 + 上传授权服务器 /agreement/consent。
   协议版本更新后重新弹窗。同意按钮不默认高亮、复选框不默认勾选，
   不用「我知道了」代替同意，拒绝不强制关闭软件。
   阅读门控：协议正文在弹窗内滚动，滚到底（或内容不满一屏）才解锁
   同意按钮/复选框，并显示阅读进度条/百分比；读到底后解锁锁定
   （再往回滚不重新上锁，进度按读到的最远处算）。
   首次启动是短摘要，内容短可直接解锁，但仍显示进度 100%。 */
(function (root) {
  'use strict';
  var AGREEMENT_VERSIONS = {
    terms: '2027-01-02.1',    // 《服务条款》
    privacy: '2027-01-02.1',  // 《隐私政策》
    ai: '2027-01-02.1'        // 《AI 服务说明》
  };
  var LINKS = {
    terms: 'https://hzcm9.github.io/jinzhi/terms.html',
    privacy: 'https://hzcm9.github.io/jinzhi/privacy.html',
    ai: 'https://hzcm9.github.io/jinzhi/ai-service.html'
  };
  var NAMES = { terms: '服务条款', privacy: '隐私政策', ai: 'AI 服务说明' };
  var LOCAL_KEY = 'jinzhi-agreements-v1';
  var API_BASES = [
    'https://8787-agrlzg5nosqgz2tfor644so2ka.instabox.tech',
    'https://8787-agrnbjsw6kqcyrgvoxcwrhju3m.instabox.tech'
  ];

  var SCENES = {
    first: {
      title: '欢迎使用简印',
      agreements: ['terms', 'privacy', 'ai'],
      body: '欢迎使用简印。\n' +
        '在使用前，请阅读并同意《服务条款》《隐私政策》和《AI 服务说明》。\n' +
        '简印会在本地处理订单内容；开启 AI 复核时，可能上传必要的脱敏或结构化信息。' +
        'AI 结果仅供辅助参考，最终内容请以人工核对为准。',
      checkbox: null,
      primary: '同意并继续', secondary: '不同意',
      versionGated: true,
      requireScrollToBottom: false // 短摘要：直接解锁，进度仍显示 100%
    },
    purchase: {
      title: '请确认购买信息',
      agreements: ['terms', 'privacy'],
      body: '请确认购买信息：\n' +
        'Pro：¥599，一码最多 5 台设备；\n' +
        'Pro Max：¥1399，包含简印理单和 AI 复核相关权益，一码最多 5 台设备；\n' +
        'Pro 升级 Pro Max 差价：¥800。\n' +
        '退款规则：这是数字产品，激活后原则上不退款；未激活、重复付款、' +
        '或软件确实无法使用且无法修复的，联系客服处理。\n' +
        '付款前请阅读《服务条款》《隐私政策》和退款规则。',
      checkbox: '我已阅读并同意上述协议',
      primary: '确认支付', secondary: '取消',
      versionGated: false, // 每次购买都确认，复选框不默认勾选
      requireScrollToBottom: true
    },
    ai: {
      title: '开启 AI 复核前请确认',
      agreements: ['ai', 'privacy'],
      body: 'AI 复核会将必要的订单字段发送至第三方 AI 服务，用于辅助核对。' +
        '发送前会脱敏（姓名换编号、删生日地址电话等），但规则脱敏不能保证 100%。\n' +
        'AI 可能出现错误、遗漏或延迟，结果仅供参考，不能替代人工确认，修正会先弹窗由你确认。\n' +
        '你可以随时关闭 AI 复核，关闭后仅使用本地解析和打印功能。',
      checkbox: null,
      primary: '同意并开启', secondary: '暂不开启',
      versionGated: true,
      requireScrollToBottom: true
    }
  };

  /* ===== 纯逻辑（可测） ===== */
  function sceneVersions(scene) {
    var out = {};
    SCENES[scene].agreements.forEach(function (k) { out[k] = AGREEMENT_VERSIONS[k]; });
    return out;
  }
  function needsConsent(records, scene, versions) {
    if (!SCENES[scene].versionGated) return true;
    versions = versions || AGREEMENT_VERSIONS;
    return SCENES[scene].agreements.some(function (k) {
      return !(records || []).some(function (r) {
        return r && r.scene === scene && r.agreement === k &&
          r.version === versions[k] && r.agreedAt;
      });
    });
  }
  function makeRecords(scene, ctx, nowIso) {
    ctx = ctx || {};
    return SCENES[scene].agreements.map(function (k) {
      return {
        scene: scene,
        agreement: k,
        agreementName: NAMES[k],
        version: AGREEMENT_VERSIONS[k],
        agreedAt: nowIso || new Date().toISOString(),
        deviceId: ctx.deviceId || '',
        code: ctx.code || '',
        orderId: ctx.orderId || '',
        clientVersion: ctx.clientVersion || ''
      };
    });
  }

  /* 阅读进度（纯逻辑，可测）：入参是滚动容器的
     scrollTop / clientHeight / scrollHeight，返回 0~1。
     内容不满一屏（scrollHeight <= clientHeight）直接算读完 = 1；
     距底部 SCROLL_BOTTOM_EPSILON_PX 以内算滚到底（容忍小数像素/
     移动端回弹停不准），也返回 1。尺寸异常时：无内容算读完，
     容器还没量到高度（clientHeight<=0）且有内容时算未读。 */
  var SCROLL_BOTTOM_EPSILON_PX = 8;
  function readingProgress(scrollTop, clientHeight, scrollHeight) {
    scrollTop = +scrollTop; clientHeight = +clientHeight;
    scrollHeight = +scrollHeight;
    if (!isFinite(scrollHeight) || scrollHeight <= 0) return 1;
    if (!isFinite(clientHeight) || clientHeight <= 0) return 0;
    if (!isFinite(scrollTop) || scrollTop < 0) scrollTop = 0;
    if (scrollTop + clientHeight >= scrollHeight - SCROLL_BOTTOM_EPSILON_PX)
      return 1;
    var ratio = scrollTop / (scrollHeight - clientHeight);
    return ratio < 0 ? 0 : (ratio > 1 ? 1 : ratio);
  }
  function isReadToBottom(scrollTop, clientHeight, scrollHeight) {
    return readingProgress(scrollTop, clientHeight, scrollHeight) >= 1;
  }

  /* ===== 本地记录 + 上传 ===== */
  function lsGet(k) { try { return root.localStorage.getItem(k) || ''; } catch (e) { return ''; } }
  function loadRecords() {
    try {
      var v = JSON.parse(lsGet(LOCAL_KEY) || '[]');
      return Array.isArray(v) ? v : [];
    } catch (e) { return []; }
  }
  function saveRecords(recs) {
    try {
      root.localStorage.setItem(LOCAL_KEY,
        JSON.stringify(loadRecords().concat(recs).slice(-200)));
    } catch (e) {}
  }
  function defaultCtx() {
    var orderId = '';
    try {
      var pending = JSON.parse(lsGet('jinzhi_pending_order') || 'null');
      if (pending && pending.id) orderId = String(pending.id);
    } catch (e) {}
    var meta = root.document &&
      root.document.querySelector('meta[name="app-version"]');
    return {
      deviceId: lsGet('jinzhi_device_id'),
      code: lsGet('jinzhi_code'),
      orderId: orderId,
      clientVersion: (meta && meta.content) || root.APP_VERSION || '3.71'
    };
  }
  function upload(records) {
    var body = { records: records };
    if (root.TongjiLock && TongjiLock.api)
      return TongjiLock.api('/agreement/consent', body).catch(function () {});
    var bases = root.API_BASES || API_BASES;
    var once = function (i) {
      return root.fetch(bases[i] + '/agreement/consent', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        credentials: 'omit', referrerPolicy: 'no-referrer',
        body: JSON.stringify(body)
      }).catch(function () {
        if (i + 1 < bases.length) return once(i + 1);
      });
    };
    return once(0);
  }
  function recordConsent(scene, ctx) {
    var recs = makeRecords(scene, Object.assign(defaultCtx(), ctx || {}));
    saveRecords(recs);
    upload(recs); // 上传失败不拦使用，本地记录在
    return recs;
  }

  /* ===== 通用 AgreementModal 组件 =====
     opts: {title, body, links:[{text,href}], checkbox, primary, secondary,
            version, requireScrollToBottom} -> Promise<boolean>（true=同意）
     requireScrollToBottom 缺省 true：正文滚到底（或不满一屏）才解锁
     同意按钮/复选框；传 false（短摘要/非同意提示）直接解锁，
     阅读进度仍显示 100%。拒绝按钮始终可用。 */
  function showAgreementModal(opts) {
    return new Promise(function (resolve) {
      var doc = root.document;
      var wrap = doc.createElement('div');
      wrap.className = 'agreement-modal';
      wrap.setAttribute('role', 'dialog');
      wrap.setAttribute('aria-modal', 'true');
      wrap.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.55);' +
        'display:flex;align-items:center;justify-content:center;padding:18px';
      var requireScroll = opts.requireScrollToBottom !== false;
      var box = doc.createElement('div');
      // 标题/进度/复选框/按钮固定，正文区单独滚动，按钮始终看得见
      box.style.cssText = 'background:#fff;color:#1d1d1f;border-radius:18px;max-width:520px;' +
        'width:100%;max-height:88vh;overflow:hidden;padding:22px;font-size:16px;line-height:1.65;' +
        'display:flex;flex-direction:column;box-sizing:border-box';
      var h = doc.createElement('strong');
      h.textContent = opts.title;
      h.style.cssText = 'font-size:20px;display:block;margin-bottom:10px;flex:none';
      box.appendChild(h);
      var scroller = doc.createElement('div');
      scroller.className = 'agreement-scroll';
      scroller.tabIndex = 0;
      scroller.setAttribute('aria-label', '协议正文，请滚动阅读到底部');
      scroller.style.cssText = 'overflow-y:auto;flex:1 1 auto;min-height:0;' +
        '-webkit-overflow-scrolling:touch;overscroll-behavior:contain;touch-action:pan-y;' +
        'border:1px solid #e5e5ea;border-radius:12px;background:#fbfbfd;padding:14px;margin:0 0 12px';
      box.appendChild(scroller);
      var p = doc.createElement('p');
      p.textContent = opts.body;
      p.style.cssText = 'white-space:pre-line;margin:0 0 12px';
      scroller.appendChild(p);
      if (opts.links && opts.links.length) {
        var lp = doc.createElement('p');
        lp.style.cssText = 'margin:0 0 12px';
        lp.appendChild(doc.createTextNode('阅读完整协议：'));
        opts.links.forEach(function (l, i) {
          if (i) lp.appendChild(doc.createTextNode(' · '));
          var a = doc.createElement('a');
          a.href = l.href; a.target = '_blank'; a.rel = 'noopener';
          a.textContent = l.text;
          lp.appendChild(a);
        });
        scroller.appendChild(lp);
      }
      if (opts.version) {
        var vp = doc.createElement('p');
        vp.textContent = '协议版本：' + opts.version;
        vp.style.cssText = 'margin:0;color:#86868b;font-size:13px';
        scroller.appendChild(vp);
      }
      // 阅读进度条 + 百分比 + 提示（进度按读到的最远处算，不回退）
      var progressWrap = doc.createElement('div');
      progressWrap.className = 'agreement-progress';
      progressWrap.style.cssText = 'flex:none;margin:0 0 12px';
      var progressHead = doc.createElement('div');
      progressHead.style.cssText = 'display:flex;justify-content:space-between;' +
        'gap:10px;font-size:13px;color:#6e6e73;margin:0 0 6px';
      var hint = doc.createElement('span');
      hint.className = 'agreement-read-hint';
      hint.textContent = requireScroll ? '请滚动阅读协议到底部' : '已可继续';
      var progressText = doc.createElement('span');
      progressText.className = 'agreement-progress-text';
      progressText.textContent = '阅读进度 0%';
      progressHead.appendChild(hint);
      progressHead.appendChild(progressText);
      progressWrap.appendChild(progressHead);
      var progressTrack = doc.createElement('div');
      progressTrack.className = 'agreement-progress-track';
      progressTrack.setAttribute('role', 'progressbar');
      progressTrack.setAttribute('aria-label', '协议阅读进度');
      progressTrack.setAttribute('aria-valuemin', '0');
      progressTrack.setAttribute('aria-valuemax', '100');
      progressTrack.setAttribute('aria-valuenow', '0');
      progressTrack.style.cssText = 'height:6px;border-radius:999px;background:#e5e5ea;overflow:hidden';
      var progressFill = doc.createElement('div');
      progressFill.className = 'agreement-progress-fill';
      progressFill.style.cssText = 'height:100%;width:0%;border-radius:999px;background:#0071e3';
      progressTrack.appendChild(progressFill);
      progressWrap.appendChild(progressTrack);
      box.appendChild(progressWrap);
      var check = null, checkLabel = null;
      if (opts.checkbox) {
        var label = doc.createElement('label');
        checkLabel = label;
        label.style.cssText = 'display:flex;gap:8px;align-items:flex-start;margin:0 0 14px;cursor:pointer;flex:none';
        check = doc.createElement('input');
        check.type = 'checkbox'; check.checked = false; // 不默认勾选
        check.style.cssText = 'width:20px;height:20px;margin-top:2px;flex:none';
        label.appendChild(check);
        label.appendChild(doc.createTextNode(opts.checkbox));
        box.appendChild(label);
      }
      var row = doc.createElement('div');
      row.style.cssText = 'display:flex;gap:10px;flex:none';
      // 两个按钮同等样式，同意不默认高亮
      var btnCss = 'flex:1;min-height:52px;font-size:17px;font-weight:700;' +
        'border:1px solid #d2d2d7;border-radius:12px;background:#f5f5f7;color:#1d1d1f;cursor:pointer';
      var secondary = doc.createElement('button');
      secondary.type = 'button'; secondary.textContent = opts.secondary;
      secondary.style.cssText = btnCss;
      var primary = doc.createElement('button');
      primary.type = 'button'; primary.textContent = opts.primary;
      primary.style.cssText = btnCss;
      // 解锁状态：读到底（或短摘要/不满一屏）后锁定解锁，
      // 再往回滚不重新上锁；有复选框时还要勾选才启用同意按钮。
      var readDone = !requireScroll;
      var maxProgress = readDone ? 1 : 0;
      primary.disabled = true;
      primary.style.opacity = '.45';
      if (check) check.disabled = !readDone;
      var refreshPrimary = function () {
        var enabled = readDone && (!check || check.checked);
        primary.disabled = !enabled;
        primary.style.opacity = enabled ? '1' : '.45';
        if (checkLabel)
          checkLabel.style.opacity = readDone ? '1' : '.45';
      };
      var updateReading = function () {
        var progress = requireScroll
          ? readingProgress(scroller.scrollTop, scroller.clientHeight,
              scroller.scrollHeight)
          : 1; // 短摘要/非同意提示：直接解锁，进度显示 100%
        if (progress > maxProgress) maxProgress = progress;
        if (maxProgress >= 1 && !readDone) {
          readDone = true;
          if (check) check.disabled = false;
        }
        var percent = Math.round(maxProgress * 100);
        progressFill.style.width = percent + '%';
        progressText.textContent = '阅读进度 ' + percent + '%';
        progressTrack.setAttribute('aria-valuenow', String(percent));
        hint.textContent = readDone
          ? (check && !check.checked ? '已读完，请勾选同意后继续' : '已读完，可以继续')
          : '请滚动阅读协议到底部';
        refreshPrimary();
      };
      if (check) check.addEventListener('change', updateReading);
      scroller.addEventListener('scroll', updateReading, { passive: true });
      if (typeof root.addEventListener === 'function')
        root.addEventListener('resize', updateReading);
      row.appendChild(secondary);
      row.appendChild(primary);
      box.appendChild(row);
      wrap.appendChild(box);
      doc.body.appendChild(wrap);
      // 挂上页面后量一次：内容不满一屏/短摘要立即 100% 解锁；
      // 下一帧再量一次，防字体/布局晚到导致高度不准。
      updateReading();
      if (typeof root.requestAnimationFrame === 'function')
        root.requestAnimationFrame(updateReading);
      var done = function (v) {
        if (typeof root.removeEventListener === 'function')
          root.removeEventListener('resize', updateReading);
        wrap.remove(); resolve(v);
      };
      secondary.addEventListener('click', function () { done(false); });
      primary.addEventListener('click', function () {
        if (!readDone) return;
        if (check && !check.checked) return;
        done(true);
      });
    });
  }

  function sceneModal(scene) {
    var s = SCENES[scene];
    return showAgreementModal({
      title: s.title, body: s.body, checkbox: s.checkbox,
      primary: s.primary, secondary: s.secondary,
      requireScrollToBottom: s.requireScrollToBottom !== false,
      links: s.agreements.map(function (k) {
        return { text: '《' + NAMES[k] + '》', href: LINKS[k] };
      }),
      version: s.agreements.map(function (k) {
        return NAMES[k] + ' ' + AGREEMENT_VERSIONS[k];
      }).join('；')
    });
  }

  /* 场景1：首次启动（版本更新重弹）。拒绝 -> 提示需同意才能用，
     可退出或重新阅读，不强制关闭。返回 Promise<boolean> */
  function ensureFirstLaunch(ctx) {
    if (!needsConsent(loadRecords(), 'first')) return Promise.resolve(true);
    var attempt = function () {
      return sceneModal('first').then(function (ok) {
        if (ok) { recordConsent('first', ctx); return true; }
        return showAgreementModal({
          title: '需要同意协议',
          body: '你需要同意相关协议后才能使用简印。你可以选择退出，或重新阅读协议。',
          links: ['terms', 'privacy', 'ai'].map(function (k) {
            return { text: '《' + NAMES[k] + '》', href: LINKS[k] };
          }),
          primary: '重新阅读协议', secondary: '退出',
          requireScrollToBottom: false // 非同意提示，不设阅读门控
        }).then(function (again) {
          if (again) return attempt();
          try { root.close(); } catch (e) {}
          return false; // 不强制关闭，留在提示状态
        });
      });
    };
    return attempt();
  }

  /* 场景2：购买付款前（每次确认，勾选才支付） */
  function confirmPurchase(ctx) {
    return sceneModal('purchase').then(function (ok) {
      if (ok) recordConsent('purchase', ctx);
      return ok;
    });
  }

  /* 场景3：开启 AI 复核前（版本更新重弹） */
  function confirmAiEnable(ctx) {
    if (!needsConsent(loadRecords(), 'ai')) return Promise.resolve(true);
    return sceneModal('ai').then(function (ok) {
      if (ok) recordConsent('ai', ctx);
      return ok;
    });
  }

  var api = {
    AGREEMENT_VERSIONS: AGREEMENT_VERSIONS, LINKS: LINKS, NAMES: NAMES,
    SCENES: SCENES, LOCAL_KEY: LOCAL_KEY,
    needsConsent: needsConsent, makeRecords: makeRecords,
    readingProgress: readingProgress, isReadToBottom: isReadToBottom,
    SCROLL_BOTTOM_EPSILON_PX: SCROLL_BOTTOM_EPSILON_PX,
    loadRecords: loadRecords, recordConsent: recordConsent,
    showAgreementModal: showAgreementModal,
    ensureFirstLaunch: ensureFirstLaunch,
    confirmPurchase: confirmPurchase, confirmAiEnable: confirmAiEnable
  };
  root.AgreementModal = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
