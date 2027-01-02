/* 简印理单激活锁：与简印打单共用激活体系。
   同域名(hzcm9.github.io)下与简印共用 localStorage 激活状态，
   在简印激活过 Pro Max 的设备打开这里不用再输码。
   只有服务器签名授权档位为 Pro Max 才解锁；Pro 档引导补差价升级。
   授权 Ed25519 验签、主副服故障切换、心跳续期、绑5台与简印一致。 */
(function () {
  'use strict';
  var API_BASES = ["https://8787-agrlzg5nosqgz2tfor644so2ka.instabox.tech",
                   "https://8787-agrnbjsw6kqcyrgvoxcwrhju3m.instabox.tech"];
  var PINNED_LICENSE_PUBKEYS = {};
  PINNED_LICENSE_PUBKEYS[API_BASES[0]] = "8721e5b8a5b707ac0b7242e584d02fc1fcaaf60079652ed7fd2a23dec1e0eb2f";
  PINNED_LICENSE_PUBKEYS[API_BASES[1]] = "49dcaf355ae7e960d11d4848068e37597146cbd26bcd4091881b2e82e47fb880";
  var LICENSE_PUBKEY_HEX = "", LICENSE_PUBKEYS = {};
  function pinnedPubkeys() {
    return API_BASES.map(function (b) { return PINNED_LICENSE_PUBKEYS[b]; })
      .filter(function (h) { return typeof h === "string" && /^[0-9a-f]{64}$/.test(h); });
  }
  var BUY_URL = "https://hzcm9.github.io/jinzhi/";
  var MAX_DEVICES = 5;

  var _SHA512_H=[0x6a09e667f3bcc908n,0xbb67ae8584caa73bn,0x3c6ef372fe94f82bn,0xa54ff53a5f1d36f1n,0x510e527fade682d1n,0x9b05688c2b3e6c1fn,0x1f83d9abfb41bd6bn,0x5be0cd19137e2179n];
var _SHA512_K=[0x428a2f98d728ae22n,0x7137449123ef65cdn,0xb5c0fbcfec4d3b2fn,0xe9b5dba58189dbbcn,0x3956c25bf348b538n,0x59f111f1b605d019n,0x923f82a4af194f9bn,0xab1c5ed5da6d8118n,0xd807aa98a3030242n,0x12835b0145706fben,0x243185be4ee4b28cn,0x550c7dc3d5ffb4e2n,0x72be5d74f27b896fn,0x80deb1fe3b1696b1n,0x9bdc06a725c71235n,0xc19bf174cf692694n,0xe49b69c19ef14ad2n,0xefbe4786384f25e3n,0xfc19dc68b8cd5b5n,0x240ca1cc77ac9c65n,0x2de92c6f592b0275n,0x4a7484aa6ea6e483n,0x5cb0a9dcbd41fbd4n,0x76f988da831153b5n,0x983e5152ee66dfabn,0xa831c66d2db43210n,0xb00327c898fb213fn,0xbf597fc7beef0ee4n,0xc6e00bf33da88fc2n,0xd5a79147930aa725n,0x6ca6351e003826fn,0x142929670a0e6e70n,0x27b70a8546d22ffcn,0x2e1b21385c26c926n,0x4d2c6dfc5ac42aedn,0x53380d139d95b3dfn,0x650a73548baf63den,0x766a0abb3c77b2a8n,0x81c2c92e47edaee6n,0x92722c851482353bn,0xa2bfe8a14cf10364n,0xa81a664bbc423001n,0xc24b8b70d0f89791n,0xc76c51a30654be30n,0xd192e819d6ef5218n,0xd69906245565a910n,0xf40e35855771202an,0x106aa07032bbd1b8n,0x19a4c116b8d2d0c8n,0x1e376c085141ab53n,0x2748774cdf8eeb99n,0x34b0bcb5e19b48a8n,0x391c0cb3c5c95a63n,0x4ed8aa4ae3418acbn,0x5b9cca4f7763e373n,0x682e6ff3d6b2b8a3n,0x748f82ee5defb2fcn,0x78a5636f43172f60n,0x84c87814a1f0ab72n,0x8cc702081a6439ecn,0x90befffa23631e28n,0xa4506cebde82bde9n,0xbef9a3f7b2c67915n,0xc67178f2e372532bn,0xca273eceea26619cn,0xd186b8c721c0c207n,0xeada7dd6cde0eb1en,0xf57d4f7fee6ed178n,0x6f067aa72176fban,0xa637dc5a2c898a6n,0x113f9804bef90daen,0x1b710b35131c471bn,0x28db77f523047d84n,0x32caab7b40c72493n,0x3c9ebe0a15c9bebcn,0x431d67c49c100d4cn,0x4cc5d4becb3e42b6n,0x597f299cfc657e2an,0x5fcb6fab3ad6faecn,0x6c44198c4a475817n];
function _sha512(bytes){
  var M=(1n<<64n)-1n;
  var rotr=function(x,n){return ((x>>n)|(x<<(64n-n)))&M;};
  var bitLen=BigInt(bytes.length)*8n;
  var msg=Array.prototype.slice.call(bytes); msg.push(0x80);
  while(msg.length%128!==112) msg.push(0);
  for(var i=0;i<8;i++) msg.push(0);
  for(var i=7;i>=0;i--) msg.push(Number((bitLen>>BigInt(i*8))&255n));
  var H=_SHA512_H.slice(), w=new Array(80);
  for(var off=0;off<msg.length;off+=128){
    for(var t=0;t<16;t++){ var v=0n;
      for(var j=0;j<8;j++) v=(v<<8n)|BigInt(msg[off+t*8+j]); w[t]=v; }
    for(t=16;t<80;t++){
      var s0=rotr(w[t-15],1n)^rotr(w[t-15],8n)^(w[t-15]>>7n);
      var s1=rotr(w[t-2],19n)^rotr(w[t-2],61n)^(w[t-2]>>6n);
      w[t]=(w[t-16]+s0+w[t-7]+s1)&M; }
    var a=H[0],b=H[1],cc=H[2],d=H[3],e=H[4],f=H[5],g=H[6],h=H[7];
    for(t=0;t<80;t++){
      var S1=rotr(e,14n)^rotr(e,18n)^rotr(e,41n);
      var ch=(e&f)^((~e&M)&g);
      var t1=(h+S1+ch+_SHA512_K[t]+w[t])&M;
      var S0=rotr(a,28n)^rotr(a,34n)^rotr(a,39n);
      var maj=(a&b)^(a&cc)^(b&cc);
      var t2=(S0+maj)&M;
      h=g;g=f;f=e;e=(d+t1)&M;d=cc;cc=b;b=a;a=(t1+t2)&M; }
    H=[(H[0]+a)&M,(H[1]+b)&M,(H[2]+cc)&M,(H[3]+d)&M,
       (H[4]+e)&M,(H[5]+f)&M,(H[6]+g)&M,(H[7]+h)&M];
  }
  var out=[];
  H.forEach(function(v){ for(var i=7;i>=0;i--) out.push(Number((v>>BigInt(i*8))&255n)); });
  return out;
}
var _ED_Q=(1n<<255n)-19n;
var _ED_L=(1n<<252n)+27742317777372353535851937790883648493n;
function _edMod(x){ x%=_ED_Q; return x<0n?x+_ED_Q:x; }
function _edPow(b,e){ var r=1n; b=_edMod(b);
  while(e>0n){ if(e&1n) r=_edMod(r*b); b=_edMod(b*b); e>>=1n; } return r; }
function _edInv(x){ return _edPow(x,_ED_Q-2n); }
var _ED_D=_edMod(-121665n*_edInv(121666n));
var _ED_I=_edPow(2n,(_ED_Q-1n)/4n);
function _edXrecover(y){
  var xx=_edMod((y*y-1n)*_edInv(_ED_D*y*y+1n));
  var x=_edPow(xx,(_ED_Q+3n)/8n);
  if(_edMod(x*x-xx)!==0n) x=_edMod(x*_ED_I);
  if(x&1n) x=_ED_Q-x;
  return x;
}
var _ED_BY=_edMod(4n*_edInv(5n)), _ED_BX=_edXrecover(_ED_BY);
/* 扩展坐标 (X,Y,Z,T)，避免每步求逆 */
var _ED_D2=_edMod(2n*_ED_D);
function _edAdd(P,Q){
  var A=_edMod((P[1]-P[0])*(Q[1]-Q[0])), B=_edMod((P[1]+P[0])*(Q[1]+Q[0]));
  var C=_edMod(_ED_D2*P[3]*Q[3]), D=_edMod(2n*P[2]*Q[2]);
  var E=_edMod(B-A), F=_edMod(D-C), G=_edMod(D+C), H=_edMod(B+A);
  return [_edMod(E*F),_edMod(G*H),_edMod(F*G),_edMod(E*H)];
}
function _edMul(P,e){
  var Q=[0n,1n,1n,0n], cur=[P[0],P[1],1n,_edMod(P[0]*P[1])];
  while(e>0n){ if(e&1n) Q=_edAdd(Q,cur); cur=_edAdd(cur,cur); e>>=1n; }
  return Q;
}
function _edEq(P,Q){ /* 交叉相乘比 x/z、y/z，免求逆 */
  return _edMod(P[0]*Q[2]-Q[0]*P[2])===0n && _edMod(P[1]*Q[2]-Q[1]*P[2])===0n;
}
function _edDecodeInt(bytes){ var v=0n;
  for(var i=bytes.length-1;i>=0;i--) v=(v<<8n)|BigInt(bytes[i]); return v; }
function _edDecodePoint(bytes){
  if(bytes.length!==32) return null;
  var y=_edDecodeInt(bytes)&((1n<<255n)-1n);
  var sign=(bytes[31]>>7)&1;
  if(y>=_ED_Q) return null;
  var x=_edXrecover(y);
  if(Number(x&1n)!==sign) x=_ED_Q-x;
  if(_edMod(-x*x+y*y-1n-_ED_D*x*x*y*y)!==0n) return null;
  return [x,y];
}
function _hexBytes(hex){ var out=[];
  for(var i=0;i<hex.length;i+=2) out.push(parseInt(hex.substr(i,2),16)); return out; }
function _b64uBytes(t){
  t=String(t||"").replace(/-/g,"+").replace(/_/g,"/");
  while(t.length%4) t+="=";
  var bin=atob(t), out=[];
  for(var i=0;i<bin.length;i++) out.push(bin.charCodeAt(i));
  return out;
}
function ed25519Verify(sig,msg,pub){
  if(sig.length!==64||pub.length!==32) return false;
  var R=_edDecodePoint(sig.slice(0,32)), A=_edDecodePoint(pub);
  if(!R||!A) return false;
  var S=_edDecodeInt(sig.slice(32));
  if(S>=_ED_L) return false;
  var h=_edDecodeInt(_sha512(sig.slice(0,32).concat(pub).concat(msg)));
  var left=_edMul([_ED_BX,_ED_BY],S);
  var right=_edAdd([R[0],R[1],1n,_edMod(R[0]*R[1])],_edMul(A,h));
  return _edEq(left,right);
}
/* 验服务器签发的授权：签名对、未过期、绑定本设备才算激活 */
function verifyLicense(token,devId,pubHex){
  try{
    if(typeof token!=="string"||token.length>2048) return null;
    var parts=token.split(".");
    if(parts.length!==3||parts[0]!=="JZLIC1") return null;
    var body=parts[0]+"."+parts[1], msg=[];
    for(var i=0;i<body.length;i++) msg.push(body.charCodeAt(i)&255);
    var cands = pinnedPubkeys();
    if (!cands.length){ /* 占位符未填时才走旧 TOFU 候选（发布前必须填，见 PINNED_LICENSE_PUBKEYS） */
      if (typeof pubHex === "string" && /^[0-9a-f]{64}$/.test(pubHex)) cands.push(pubHex);
      API_BASES.forEach(function(b){ if (LICENSE_PUBKEYS[b]) cands.push(LICENSE_PUBKEYS[b]); });
      if (LICENSE_PUBKEY_HEX) cands.push(LICENSE_PUBKEY_HEX);
    }
    var sigOk = false;
    for (var ci = 0; ci < cands.length; ci++){
      if (cands.indexOf(cands[ci]) !== ci) continue;
      if (ed25519Verify(_b64uBytes(parts[2]),msg,_hexBytes(cands[ci]))){ sigOk = true; break; }
    }
    if(!sigOk) return null;
    var payload=JSON.parse(decodeURIComponent(escape(
      atob(parts[1].replace(/-/g,"+").replace(/_/g,"/")))));
    if(!payload||payload.v!==1||payload.dev!==devId) return null;
    var _nowS = Math.floor(Date.now()/1000);
    if(!(payload.exp>_nowS) || payload.exp > _nowS + 400*86400) return null; /* 有效期异常（>400天）不认 */
    if (payload.tier !== "promax") payload.tier = "pro";
    return payload;
  }catch(e){ return null; }
}


  function decide(payload) {
    if (!payload) return { unlocked: false, reason: "none" };
    if (payload.tier !== "promax") return { unlocked: false, reason: "pro" };
    return { unlocked: true, reason: "promax" };
  }
  function verifyWithKeys(token, devId, keys) {
    var saved = PINNED_LICENSE_PUBKEYS;
    PINNED_LICENSE_PUBKEYS = {};
    (keys || []).forEach(function (k, i) { PINNED_LICENSE_PUBKEYS[API_BASES[i] || ("k" + i)] = k; });
    try { return verifyLicense(token, devId); }
    finally { PINNED_LICENSE_PUBKEYS = saved; }
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = { decide: decide, verifyWithKeys: verifyWithKeys, API_BASES: API_BASES };
    return;
  }

  function lsGet(k) { try { return localStorage.getItem(k) || ""; } catch (e) { return ""; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function lsDel(k) { try { localStorage.removeItem(k); } catch (e) {} }
  function randHex(n) {
    var a = new Uint8Array(n);
    if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(a);
    else for (var i = 0; i < n; i++) a[i] = Math.floor(Math.random() * 256);
    return Array.prototype.map.call(a, function (x) {
      return x.toString(16).padStart(2, "0"); }).join("");
  }
  var _devCache = "";
  function deviceId() {
    if (_devCache) return _devCache;
    var id = lsGet("jinzhi_device_id");
    if (!id || !/^[A-Za-z0-9-]{4,64}$/.test(id)) {
      id = "dev-" + randHex(12); lsSet("jinzhi_device_id", id);
    }
    _devCache = id; return id;
  }
  function licenseBase() {
    var b = lsGet("jinzhi_license_base");
    return API_BASES.indexOf(b) >= 0 ? b : "";
  }
  function currentPayload() {
    var tok = lsGet("jinzhi_license");
    return tok ? verifyLicense(tok, deviceId()) : null;
  }
  function storeLicense(lic, base) {
    if (!lic || !verifyLicense(lic, deviceId())) return false;
    try {
      localStorage.setItem("jinzhi_license", lic);
      if (API_BASES.indexOf(base) >= 0) localStorage.setItem("jinzhi_license_base", base);
      if (localStorage.getItem("jinzhi_license") !== lic) return false;
    } catch (e) { return false; }
    return true;
  }
  function clearActivation() {
    ["jinzhi_act_v1", "jinzhi_token", "jinzhi_code", "jinzhi_license",
     "jinzhi_license_base"].forEach(lsDel);
  }

  var _apiDownUntil = {};
  function _apiOnce(base, path, body, method) {
    var ctl = window.AbortController ? new AbortController() : null;
    var timer = ctl ? setTimeout(function () { ctl.abort(); }, path === "/ai-verify" ? 120000 : 9000) : null;
    return fetch(base + path, {
      method: method || "POST", headers: { "Content-Type": "application/json" },
      credentials: "omit", referrerPolicy: "no-referrer", redirect: "error",
      signal: ctl ? ctl.signal : undefined,
      body: body ? JSON.stringify(body) : undefined
    }).then(function (r) {
      return r.text().then(function (t) {
        if (timer) clearTimeout(timer);
        if (t.length > (path === "/ai-verify" ? 262144 : 65536)) throw new Error("too_big");
        var j = {}; try { j = JSON.parse(t); } catch (e) {}
        if (!j || typeof j !== "object") j = {};
        j._status = r.status; j._apiBase = base; return j;
      });
    }).catch(function (e) { if (timer) clearTimeout(timer); throw e; });
  }
  function api(path, body, method, onlyBase) {
    if (["/config", "/activate", "/heartbeat", "/ai-verify",
        "/user-api/status", "/user-api/bind", "/user-api/delete",
        "/user-api/test", "/agreement/consent", "/device/challenge"].indexOf(path) < 0)
      return Promise.reject(new Error("bad_path"));
    var bases;
    if (onlyBase) bases = API_BASES.indexOf(onlyBase) >= 0 ? [onlyBase] : [];
    else {
      var now = Date.now();
      bases = API_BASES.filter(function (b) { return !(_apiDownUntil[b] > now); })
        .concat(API_BASES.filter(function (b) { return _apiDownUntil[b] > now; }));
    }
    if (!bases.length) return Promise.reject(new Error("no_api"));
    var safeRetry = path === "/config" || path === "/heartbeat";
    var attempt = function (i, retried) {
      return _apiOnce(bases[i], path, body, method).then(function (j) {
        var gatewayFail = [408, 409, 425, 429].indexOf(j._status) >= 0 ||
          j._status >= 500 || (j._status >= 400 && !j.error) ||
          (j.error && typeof j.error === "object");
        if (gatewayFail && i + 1 < bases.length) {
          _apiDownUntil[bases[i]] = Date.now() + 60000;
          return attempt(i + 1, retried);
        }
        if (gatewayFail && safeRetry && !retried && bases.length > 1 && !onlyBase)
          return attempt(0, true);
        if (!gatewayFail) delete _apiDownUntil[bases[i]];
        return j;
      }).catch(function (e) {
        _apiDownUntil[bases[i]] = Date.now() + 60000;
        // AI 复核已等满 120 秒才 abort：不再切副服重等一轮（防重复
        // 调用+晚到结果被丢），直接降级；连不上（非 abort）才切副服。
        if (path === "/ai-verify" && e && e.name === "AbortError") throw e;
        if (i + 1 < bases.length) return attempt(i + 1, retried);
        if (safeRetry && !retried && bases.length > 1 && !onlyBase)
          return attempt(0, true);
        throw e;
      });
    };
    return attempt(0, false);
  }

  function $(id) { return document.getElementById(id); }
  function msg(text, cls) {
    var box = $("lockMsg"); if (!box) return;
    box.textContent = text || "";
    box.className = "msg lock-msg" + (cls ? " " + cls : "");
  }
  function applyGate(extraMsg) {
    var d = decide(currentPayload());
    document.body.classList.toggle("locked", !d.unlocked);
    var card = $("lockCard");
    if (card) card.classList.toggle("hidden", d.unlocked);
    if (d.unlocked) { msg(""); return true; }
    if (extraMsg) msg(extraMsg, "err");
    else if (d.reason === "pro")
      msg("你现在是 Pro 版。简印理单是买 Pro Max 送的，补差价 ¥800 升级后自动解锁，不用换激活码。", "warn");
    else
      msg("输入简印 Pro Max 激活码就能用。还没有？买 Pro Max 就送简印理单。", "");
    return false;
  }

  // 设备挑战：本机生成 Ed25519 密钥对，私钥只存 localStorage；
  // 激活绑定公钥，心跳签一次性挑战。浏览器不支持则跳过（旧兼容）。
  function _hex(buf) { return Array.prototype.map.call(new Uint8Array(buf),
    function (x) { return ("0" + x.toString(16)).slice(-2); }).join(""); }
  function _unhex(h) { var a = new Uint8Array(h.length / 2);
    for (var i = 0; i < a.length; i++) a[i] = parseInt(h.substr(i * 2, 2), 16);
    return a; }
  function deviceKey() {
    if (!window.crypto || !crypto.subtle) return Promise.resolve(null);
    var saved = lsGet("jinzhi_devkey");
    var imp = saved ? crypto.subtle.importKey("jwk", JSON.parse(saved),
        { name: "Ed25519" }, true, ["sign"])
      : crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"])
        .then(function (kp) {
          return crypto.subtle.exportKey("jwk", kp.privateKey).then(function (j) {
            lsSet("jinzhi_devkey", JSON.stringify(j)); return kp.privateKey; });
        });
    return imp.then(function (priv) {
      return crypto.subtle.exportKey("jwk", priv).then(function (j) {
        var x = j.x.replace(/-/g, "+").replace(/_/g, "/");
        var bin = atob(x + "==".slice(0, (4 - x.length % 4) % 4));
        var pub = ""; for (var i = 0; i < bin.length; i++)
          pub += ("0" + bin.charCodeAt(i).toString(16)).slice(-2);
        return { priv: priv, pubHex: pub };
      });
    }).catch(function () { return null; });
  }
  function withChallenge(body) {
    return deviceKey().then(function (dk) {
      if (!dk) return body;
      return api("/device/challenge", { deviceId: body.deviceId })
        .then(function (ch) {
          if (!ch.ok || !ch.nonce) return body;
          var msg = new TextEncoder().encode(
            "jinzhi-device-challenge:v1:" + body.deviceId + ":" + ch.nonce);
          return crypto.subtle.sign({ name: "Ed25519" }, dk.priv, msg)
            .then(function (sig) {
              body.challengeId = ch.challengeId;
              body.challengeSig = _hex(sig);
              body.devicePubKey = dk.pubHex;
              return body;
            });
        }).catch(function () { return body; });
    });
  }
  function heartbeat() {
    var code = lsGet("jinzhi_code"), token = lsGet("jinzhi_token");
    if (!code || !token) return Promise.resolve(false);
    var body = { code: code, deviceId: deviceId(), token: token,
      license: lsGet("jinzhi_license"), ua: "jinzhi-tongji", platform: "web" };
    var handle = function (r, retried) {
      var lb = licenseBase();
      if (!retried && lb && r && r._apiBase && r._apiBase !== lb &&
          ["bad_token", "bad_code", "device_limit", "revoked"].indexOf(r.error) >= 0) {
        var retryBody = Object.assign({}, body);
        delete retryBody.challengeId; delete retryBody.challengeSig;
        return withChallenge(retryBody).then(function (b3) {
          return api("/heartbeat", b3, "POST", lb); })
          .then(function (r2) { return handle(r2, true); })
          .catch(function () { return false; });
      }
      if (r && r.ok && r.license && storeLicense(r.license, r._apiBase)) {
        applyGate(); return true;
      }
      if (r && (r.error === "device_limit" || r.error === "revoked") &&
          (!lb || !r._apiBase || r._apiBase === lb)) {
        clearActivation();
        applyGate(r.error === "revoked"
          ? "这个激活码已被停用，请联系卖家。"
          : "这个激活码绑定的设备已达上限（最多 " + MAX_DEVICES + " 台），本设备已被挤下。换设备请联系卖家解绑。");
      }
      return false;
    };
    return withChallenge(body).then(function (b2) {
      return api("/heartbeat", b2);
    }).then(function (r) { return handle(r, false); })
      .catch(function () { return false; });
  }

  function activate() {
    var inp = $("lockCode"), btn = $("lockBtn");
    var code = (inp.value || "").trim().toUpperCase().replace(/\s+/g, "");
    if (!code) { msg("先输入激活码。没有码点下面购买，付完自动发码。", "warn"); return; }
    if (!/^[A-Z0-9][A-Z0-9-]{3,63}$/.test(code)) {
      msg("激活码格式不对，请核对后再输。注意区分 0 和 O、1 和 I。", "err"); return;
    }
    var fails = Number(lsGet("jinzhi_act_fails") || 0);
    var lockUntil = Number(lsGet("jinzhi_act_lock") || 0);
    if (Date.now() < lockUntil) {
      msg("输错次数太多，请 " + Math.ceil((lockUntil - Date.now()) / 1000) + " 秒后再试。", "err");
      return;
    }
    var noteFail = function () {
      fails++;
      lsSet("jinzhi_act_fails", String(fails));
      if (fails >= 5) lsSet("jinzhi_act_lock",
        String(Date.now() + Math.min(900000, 60000 * Math.pow(2, fails - 5))));
    };
    btn.disabled = true;
    msg("正在联网验证并绑定本设备…", "");
    withChallenge({ code: code, deviceId: deviceId(), ua: "jinzhi-tongji", platform: "web" })
    .then(function (ab) { return api("/activate", ab); })
    .then(function (r) {
      btn.disabled = false;
      if (r.ok && r.license && storeLicense(r.license, r._apiBase)) {
        lsSet("jinzhi_code", code); lsSet("jinzhi_act_fails", "0");
        if (r.token) lsSet("jinzhi_token", r.token);
        inp.value = "";
        if (applyGate()) heartbeat();
      }
      else if (r.error === "device_limit") {
        var bc = Math.floor(Number(r.boundCount));
        msg("这个激活码绑定的设备已达上限（最多 " + MAX_DEVICES + " 台" +
          (bc >= 0 && bc <= 1000 ? "，已绑 " + bc + " 台" : "") +
          "）。换设备请联系卖家在后台解绑一台再激活。", "err");
      }
      else if (r.error === "revoked") msg("这个激活码已被停用，请联系卖家。", "err");
      else if (r.error === "server_misconfigured" || r._status === 503)
        msg("验证服务器还没配好，请联系卖家。", "err");
      else if (r.ok && r.license)
        msg("激活码是对的，但手机/浏览器存储满了，授权没存上。清理存储或换浏览器后重新激活。", "err");
      else if (r._apiBase && r._apiBase !== API_BASES[0] &&
               (r.error === "bad_code" || r.error === "not_bound" || !r.error))
        msg("主服务器可能在休眠/暂停，备用服务器还没同步这个激活码。等一分钟再点激活，别反复改码。", "err");
      else if (r._status >= 500 || r._status === 409 || r._status === 429)
        msg("验证服务器忙/休眠唤醒中，等一分钟再点激活（这次不算输错）。", "err");
      else { noteFail(); msg("激活码不对，请核对后再输。注意区分 0 和 O、1 和 I。", "err"); }
    }).catch(function () {
      btn.disabled = false;
      msg(navigator.onLine === false
        ? "现在没网，激活要联网验证。连上网再点激活。"
        : "连不上验证服务器（可能在休眠唤醒），等一分钟再试。", "err");
    });
  }

  window.TongjiLock = {
    api: api, deviceId: deviceId,
    credentials: function () {
      return { code: lsGet("jinzhi_code"), token: lsGet("jinzhi_token"),
        license: lsGet("jinzhi_license") };
    }
  };
  function init() {
    var btn = $("lockBtn"), inp = $("lockCode"), buy = $("lockBuy");
    if (buy) buy.href = BUY_URL;
    if (btn) btn.addEventListener("click", activate);
    if (inp) inp.addEventListener("keydown", function (e) {
      if (e.key === "Enter") activate();
    });
    var recheck = $("lockRecheck");
    if (recheck) recheck.addEventListener("click", function () {
      msg("正在向服务器确认…", "");
      heartbeat().then(function () {
        if (!applyGate()) msg("还没解锁：确认已是 Pro Max 后等一分钟再点，或重新输入激活码。", "warn");
      });
    });
    applyGate();
    /* 已激活续期；Pro 补差升级/授权过期时靠心跳拿新授权自动解锁 */
    heartbeat();
    setInterval(heartbeat, 30000);
    setInterval(applyGate, 60000);
  }
  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", init);
  else init();
})();
