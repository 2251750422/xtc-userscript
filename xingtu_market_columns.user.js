// ==UserScript==
// @name         星图短视频广场·收入视角列
// @namespace    feishu-claude
// @version      3.110
// @updateURL    https://raw.githubusercontent.com/2251750422/xtc-userscript/main/xingtu_market_columns.user.js
// @downloadURL  https://raw.githubusercontent.com/2251750422/xtc-userscript/main/xingtu_market_columns.user.js
// @description  星图找达人 + B站花火找UP主：列改为 达人信息 / MCN / 客户 / 客单价 / 近30天销量·投稿数 / 月收入估算 / CPM
// @match        https://www.xingtu.cn/*
// @match        https://huahuo.bilibili.com/*
// @match        https://buyin.jinritemai.com/*
// @match        https://store.weixin.qq.com/shop/*
// @run-at       document-start
// @grant        none
// ==/UserScript==
(function () {
  'use strict';
  // v3.43：退回 @grant none（直接跑在网页里）。v3.36~3.42 用过 GM 沙箱，手机 Firefox 上沙箱里的脚本改不了网页的请求函数、读不到 Vue 数据，整个插件失效。
  // @grant none 下没有 GM_* 接口（GM 沙箱版的封装 v3.52 已删）：存储走 localStorage，请求走网页自己的 fetch；PW 就是网页 window
  const PW = typeof unsafeWindow !== 'undefined' && unsafeWindow ? unsafeWindow : window;
  if (PW.__xtCols) return; PW.__xtCols = true;
  // ---------- v3.80 微信小店 带货者广场：商家视角（近30天视频精确成交 / 单条中位 / 过万条数 / 前3条占比 / 商品价位 / 给谁带货）----------
  // 只旁听页面自己发的请求，不自己拼接口。精确数字来自达人详情页的短视频明细：用隐藏的同源小窗逐个打开详情页，由页面自己请求和翻页。
  // 遇到平台报错立即停；一次只开一个（多个标签页也合计一个）、间隔 4 秒、每天最多 WX_DAY 位。v3.84：切到别的标签页也继续读，翻过的页排队读完，当前页优先。源码 tools/xingtu/wxshop/wx.js，用 insert_wx.py 写回插件
  if (location.hostname === 'store.weixin.qq.com') {
    const WORKER = PW.name === 'xtc-wx-worker';
    if (!WORKER && PW.top !== PW) return;
    const WX_DAY = 150, WX_GAP = 4000, WX_TTL = 6048e5, WX_KEEP = 1500, WX_PAGES = 20, WX_REST = 100, WX_LINE = 300;   // WX_REST：当天读到这么多位后不再补读翻过的页，剩下的留给新打开的页；WX_LINE：最多排队多少位
    const wJ = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
    const wS = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
    const wE = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
    const hook = cb => {   // 旁听 XHR / fetch：只读响应，不改请求
      const X = PW.XMLHttpRequest.prototype, o = X.open, s = X.send, want = u => /finderSquare\/cgi\/(getSquareTalentList|GetSameIndustryDetailLiveFeedList|getSquareTalentCoreDataNew|getTalentFansFeature)/.test(u);
      X.open = function (m, u) { this.__xtu = String(u); return o.apply(this, arguments); };
      X.send = function (b) {
        if (want(this.__xtu || '')) this.addEventListener('load', () => { try { cb(this.__xtu, JSON.parse(b || '{}'), typeof this.response === 'object' && this.response ? this.response : JSON.parse(this.responseText)); } catch (e) {} });
        return s.apply(this, arguments);
      };
      const f = PW.fetch;
      PW.fetch = function (r, i) {
        const p = f.apply(this, arguments), u = String(r && r.url || r);
        if (want(u)) p.then(x => x.clone().json()).then(j => cb(u, JSON.parse(i && i.body || '{}'), j)).catch(() => {});
        return p;
      };
    };
    const deep = (r, sel, out = []) => { for (const e of r.querySelectorAll('*')) { if (e.matches(sel)) out.push(e); if (e.shadowRoot) deep(e.shadowRoot, sel, out); } return out; };
    const txt = e => (e.textContent || '').trim();
    // 标签页切到后台后，浏览器会把 setTimeout 压到最慢 1 分钟一次；Worker 里的计时不受影响。两边同时计时，谁先到算谁的
    const tq = {}; let tn = 0, tw = null; const tHit = id => { const f = tq[id]; if (f) { delete tq[id]; f(); } };
    try { const u = URL.createObjectURL(new Blob(['onmessage=e=>setTimeout(()=>postMessage(e.data[0]),e.data[1])'])); tw = new PW.Worker(u); tw.onmessage = e => tHit(e.data); tw.onerror = () => { tw = null; }; } catch (e) {}
    const tSet = (f, ms) => { const id = ++tn; tq[id] = f; setTimeout(() => tHit(id), ms); if (tw) tw.postMessage([id, ms]); return id; }, tClr = id => { delete tq[id]; };
    const nap = ms => new Promise(r => tSet(r, ms));

    if (WORKER) {   // 隐藏小窗：收集这位达人的近30天短视频明细，翻完页交回外层
      const vids = {}, ext = {}; let total = 0, pages = 0, seen = 0, bad = '';
      hook((u, q, j) => {
        // 详情页打开时本来就会请求的两份官方数据：近30天支付件数/人数/复购/客单价（所有带货方式合计）、粉丝画像。原样记下，不换算
        if (/TalentCoreDataNew/.test(u)) { if (j.code === 0 && (q.filter || {}).dayType === 30) ext.q = [j.payProductCnt, j.payUv, j.repeatCustomeUv, j.perUvPrice, j.gmv].map(x => String(x == null ? '' : x)); return; }
        if (/TalentFansFeature/.test(u)) { const f = j.code === 0 && j.fanFeatureInfo; if (f) ext.f = f.noFans ? [] : [['', f.featureSex, f.featureSexRatio], ['', f.featureAge, f.featureAgeRatio], ['', f.featureProvince, f.featureProvinceRatio], ['', f.featureEcomUserLevel, f.featureEcomUserLevelRatio], ['客单价 ', f.perUvPrice, f.perUvPriceRatio], ['爱买 ', f.userFirstCateName, f.userFirstCateNameRatio]].filter(x => x[1]).map(x => [x[0] + x[1], Math.round((+x[2] || 0) / 1e4)]); return; }
        if (!/DetailLiveFeedList/.test(u) || q.liveOrFeed !== 2) return;
        if (j.code !== 0) { bad = j.msg || '异常 ' + j.code; seen++; return; }
        total = +(j.totalNum != null ? j.totalNum : j.total) || 0;
        for (const y of j.list || []) vids[y.objectId] = [Math.round(+y.finderxshortvideoPayGmv || 0) / 100, (+y.spuPrice || 0) / 100, y.spuShopNickname || '', y.spuName || '', String(y.feedObjectDescription || '').slice(0, 90), +y.feedObjectStartTime || 0, y.feedShortUrl || '', +y.finderxshortvideoLikeCnt || 0, +y.finderxshortvideoCommentCnt || 0, +y.finderxshortvideoShareCnt || 0, (String(y.spuImgUrl || '').match(/^https?:\/\/wst\.wxapp\.tc\.qq\.com\/([\w./-]+)/) || [])[1] || ''];   // 最后一项是商品图路径；前 4 项给 calc 用，后面给悬停柱状图用
        seen++;
      });
      const id = new URLSearchParams(location.search).get('talentAppid');
      const wait = async (f, ms) => { for (const t = Date.now(); Date.now() - t < ms;) { if (f()) return true; await nap(200); } return false; };
      (async () => {
        let err = '';
        if (!await wait(() => seen, 6000)) {
          await wait(() => document.body && deep(document, '*').some(e => !e.childElementCount && txt(e) === '短视频带货'), 14000);
          const b = document.body && deep(document, '*').filter(e => !e.childElementCount && txt(e) === '短视频带货').pop();
          if (b && !seen) b.click();
          if (!await wait(() => seen, 8000)) {   // 电脑忙时页面还没准备好，第一下会点空：再点一次、多等一会儿，免得白扣一位额度
            const c = document.body && deep(document, '*').filter(e => !e.childElementCount && txt(e) === '短视频带货').pop();
            if (c && !seen) c.click();
            if (!await wait(() => seen, 20000)) err = 'noresp';
          }
        }
        while (!err && !bad && ++pages < WX_PAGES && Object.keys(vids).length < total) {
          await nap(700);
          const n = seen, b = deep(document, 'a,button').filter(e => txt(e) === '下一页' && e.offsetParent !== null).pop();
          if (!b || b.disabled || /disabled/.test(b.className)) break;
          b.click(); if (!await wait(() => seen > n, 25000)) { err = 'page'; break; }
        }
        if (!err) await wait(() => ext.q && ext.f, 3000);
        PW.parent.postMessage({ xtcWx: 1, id, vids: Object.values(vids), ext, total, bad, err }, location.origin);
      })();
      return;
    }

    const K = 'xtcols_wx_v1', KF = 'xtcols_wx_fav', KD = 'xtcols_wx_day', KM = 'xtcols_wx_off', KP = 'xtcols_wx_pause', KV = 'xtcols_wx_vids', KB = 'xtcols_wx_block', KL = 'xtcols_wx_big', KZ = 'xtcols_wx_hide0', KT = 'xtcols_wx_hideplat', KS = 'xtcols_wx_last', KQ = 'xtcols_wx_line', KE = 'xtcols_wx_stop', KW = 'xtcols_wx_front', KG = 'xtcols_wx_gh', KI = 'xtcols_wx_gid', KY = 'xtcols_wx_stamp', KO = 'xtcols_wx_others', KR = 'xtcols_wx_grant', KH = 'xtcols_wx_gw', KC = 'xtcols_wx_synced', KX = 'xtcols_wx_vsig', KN = 'xtcols_wx_name', ME = Math.random().toString(36).slice(2);
    { const h = location.hash.match(/[#?&]xtcgh=([^&#]+)/); if (h) { try { localStorage.setItem(KG, decodeURIComponent(h[1])); localStorage.removeItem(KI); } catch (e) {} history.replaceState(history.state, '', location.pathname + location.search); } }   // 「#xtcgh=令牌」链接：记住并从地址栏抹掉
    let data = wJ(K, {}), fav = wJ(KF, {}), vids = wJ(KV, {}), blk = wJ(KB, {}), big = wJ(KL, {}), hide0 = wJ(KZ, 0) === 1, hideP = wJ(KT, 0) === 1, list = [], mode = '', flt = 'all', queue = [], cur = null, frame = null, timer = 0, guard = 0, asking = false, free = null, lastSig = '', ord = [0, 0], ordN = '', again = null;   // ord：官方当前排序 [sortKey, sortDirection]，方向 1=从低到高 0=从高到低；ordN：排的是哪一列
    // 每条视频的明细存 IndexedDB（和星图一样放得下几千位），以前只留 250 位，超出的悬停要重读
    const vdb = new Promise(ok => { try { const q = indexedDB.open(KV, 1); q.onupgradeneeded = () => q.result.createObjectStore('v'); q.onsuccess = () => ok(q.result); q.onerror = () => ok(null); } catch (e) { ok(null); } });
    const vPut = id => vdb.then(b => { try { b.transaction('v', 'readwrite').objectStore('v').put(vids[id], id); } catch (e) {} });
    vdb.then(b => {
      if (!b) return; const t = b.transaction('v', 'readwrite'), o = t.objectStore('v');
      for (const [k, v] of Object.entries(vids)) o.put(v, k);   // 旧版存在 localStorage 的搬过来，搬成了才删旧的
      o.openCursor().onsuccess = e => { const c = e.target.result; if (!c) return; if (Date.now() - c.value.t > 2592e6) c.delete(); else if (!vids[c.key]) vids[c.key] = c.value; c.continue(); };
      t.oncomplete = () => { localStorage.removeItem(KV); tClr(timer); timer = tSet(next, 1500); };   // 明细到齐了才知道谁缺商品图
    });
    const today = () => new Date(Date.now() + 288e5).toISOString().slice(0, 10);   // 北京时间
    const own = () => { const d = wJ(KD, {}); return d.d === today() ? d.n : 0; }, othS = k => localStorage.getItem(KG) ? wJ(KO, []).reduce((a, q) => a + (q.d === today() ? Math.max(+q[k] || 0, +q.n || 0) : 0), 0) : 0;
    const used = () => own() + othS('n'), othR = () => othS('r');   // 今日已读＝几台电脑合计
    const med = a => { const b = [...a].sort((x, y) => x - y), m = b.length >> 1; return !b.length ? 0 : b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
    const d30 = q => { const m = q && String(q[0]).replace(/,/g, '').match(/([\d.]+)(万|亿)?/); return m ? m[1] * (m[2] === '亿' ? 1e8 : m[2] ? 1e4 : 1) : -1; };   // 只用来排序
    const calc = (v, total) => {
      const g = v.map(x => x[0]).sort((a, b) => b - a), s = g.reduce((a, b) => a + b, 0), shop = {};
      for (const x of v) { const k = x[2] || '未知店铺'; shop[k] = (shop[k] || 0) + x[0]; }
      const sh = Object.entries(shop).sort((a, b) => b[1] - a[1]), pr = v.map(x => x[1]).filter(Boolean);
      return { t: Date.now(), n: v.length, tot: total, s: Math.round(s), med: Math.round(med(g)), hit: g.filter(x => x >= 1e4).length, top3: s ? Math.round(g.slice(0, 3).reduce((a, b) => a + b, 0) / s * 1000) / 10 : 0, pr: Math.round(med(pr) * 10) / 10, sh: sh.slice(0, 2).map(x => [x[0], s ? Math.round(x[1] / s * 100) : 0]), ns: sh.length };
    };
    const save = () => {
      sync();
      const e = Object.entries(data); if (e.length > WX_KEEP) data = Object.fromEntries(e.sort((a, b) => b[1].t - a[1].t).slice(0, WX_KEEP));
      if (!wS(K, data)) { data = Object.fromEntries(Object.entries(data).sort((a, b) => b[1].t - a[1].t).slice(0, 300)); wS(K, data); }
    };
    const row = x => {
      const f = x.finderInfo || {}, p = x.promotionInfo || {}, a = (x.accountList || []).find(y => y.finderUsername);
      return { id: x.talentAppid, u: a ? a.finderUsername : '', n: f.nickname || '', ch: (x.accountList || []).filter(y => y.nickname).map(y => [y.finderUsername ? 1 : 2, y.nickname]).sort((a, b) => a[0] - b[0]), img: String(f.headImg || '').replace(/^http:/, 'https:'), cat: (f.topCatList || []).slice(0, 2).map(c => c.topCatName), fans: f.fansNumber || '', cert: !+f.officialCertification ? 0 : /enterprise/.test(f.officialCertificationUrl || '') ? 2 : /auth_icon_level/.test(f.officialCertificationUrl || '') ? 3 : 1,   // 2 企业认证 3 个人认证 1 没给图标的老数据
        tel: +f.hasContact || 0, hi: +f.highResponse || 0, sc: +p.windowsScore || 0, sl: p.windowsScoreLevel || '', au: p.videoAvgUv && p.videoAvgUv !== '0' ? p.videoAvgUv : '', inv: +f.canInvoice || 0, gmv: p.videoGmv || '', cnt: p.videoCnt || '', gpm: p.videoGpm || '', g0: p.gmv || '', gl: p.liveGmv || '', gb: p.bizPayGmv || '' };
    };
    const cn = r => r.ch && r.ch[0] ? r.ch[0][1] : r.n;   // 显示用的名字＝带货渠道（视频号优先，没有就公众号）的昵称；r.n 仍是带货者昵称，对官方那一行时要用
    // 明细是空的、官方却写着有成交或有视频：是接口没给明细，不是真的 0，不能显示 ¥0
    const hollow = r => { const d = data[r.id]; if (d && !d.no && !d.n && (!/^[￥¥]?0?$/.test(String(r.gmv || '').trim()) || +r.cnt > 0)) { data[r.id] = { t: d.t, no: '官方没给出视频明细', q: d.q, f: d.f, qn: d.qn }; delete vids[r.id]; } };
    const fresh = id => data[id] && Date.now() - data[id].t < (/^没读到/.test(data[id].no) ? 36e5 : WX_TTL);
    const none = r => /^[￥¥]?0$/.test(String(r.gmv).trim()) && /^0$/.test(String(r.cnt).trim());   // 官方写明 0 成交 0 条视频，不用花额度去读
    const need = r => r.u && !fresh(r.id) && !blk[r.id] && !none(r);
    const paused = () => wJ(KP, 0) === 1;
    // 3.92 以前读的明细没存商品图：排在新达人后面补读一遍。im 2＝已按新格式读过（真没图的不再重读）；3.94 记的 1 不算，里面有零点误读的
    const noImg = id => { const V = vids[id]; return !!V && V.im !== 2 && V.v.some(x => x[3]) && !V.v.some(x => x[10]); };
    const pics = () => mode === 'video' ? list.filter(r => r.u && !blk[r.id] && noImg(r.id)) : [];

    // 停止原因所有标签页共用、刷新后仍有效：微信提示过之后，要用户点「继续」才会再读
    // 电脑时区比北京快时（如东京），本地过了零点、北京还没过：网页会去要北京当天的数据，微信回空列表（12-31 实测）。这段时间不读，免得白扣额度、把有数据的人记成没有
    const ahead = () => new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10) > today();
    const stopMsg = () => wJ(KE, '') || (ahead() ? '北京时间过零点后自动继续读取' : '') || (used() >= WX_DAY ? `今天已读满 ${WX_DAY} 位，明天继续` : '');
    // 翻过去但没读完的人：存本机排队，最近翻过的排前面；7 天没轮到就算了
    const rest = () => wJ(KQ, []).filter(r => need(r) && Date.now() - r.at < 6048e5);
    const setQ = L => {
      if (!back) { const has = new Set(L.map(r => r.id)), a = queue.filter(r => need(r) && !has.has(r.id)).map(r => ({ id: r.id, u: r.u, n: r.n, gmv: r.gmv, cnt: r.cnt, at: Date.now() })); if (a.length) { a.forEach(r => has.add(r.id)); wS(KQ, [...a, ...rest().filter(r => !has.has(r.id))].slice(0, WX_LINE)); } }
      queue = L;
    };
    const sync = () => { const o = wJ(K, {}), got = []; for (const id in o) if (!data[id] || o[id].t > data[id].t) { data[id] = o[id]; got.push(id); } return got; };   // 收下别的标签页读到的
    const trim = () => { while (queue.length && (queue[0].pic ? !noImg(queue[0].id) : fresh(queue[0].id) && !queue[0].force)) queue.shift(); return queue.length; };
    const can = () => !back && !cur && !stopMsg() && !paused() && localStorage.getItem(KM) !== '1' && !!(trim() || used() < WX_REST && (rest().length || pics().length));
    const next = () => {
      tClr(timer);
      if (cur || asking || back) return;
      if (!can()) { if (used() >= WX_REST || ahead()) timer = tSet(next, ahead() ? 6e4 : 6e5); return; }   // 额度用完：过了零点自己接着读
      asking = true; if (!document.hidden && queue.length) wS(KW, [ME, Date.now()]);
      navigator.locks.request('xtcols_wx_read', async () => {   // 排队拿锁：开几个标签页，同一时间也只有一位在读
        asking = false; sync(); if (!can()) return wxDraw();
        const w = wJ(KW, []), front = w[0] && w[0] !== ME && Date.now() - w[1] < 9e4;
        if (document.hidden && front) { timer = tSet(next, 15000); return; }   // 用户正看着另一个标签页，那一页还没读完：让它先读
        if (!document.hidden && queue.length) wS(KW, [ME, Date.now()]); else if (w[0] === ME) localStorage.removeItem(KW);
        if (!await grant()) { wxDraw(); if (!stopMsg()) timer = tSet(next, 6e4); return; } if (!can()) return wxDraw();
        start(queue.length ? queue.shift() : rest()[0] || Object.assign({}, pics()[0], { pic: 1 }));
        return new Promise(r => { free = r; });
      }).catch(() => { asking = false; });
    };
    const start = r => {
      cur = r; wS(KD, { d: today(), n: own() + 1 });
      if (frame) frame.remove();
      frame = document.createElement('iframe'); frame.name = 'xtc-wx-worker'; frame.tabIndex = -1; frame.setAttribute('aria-hidden', 'true');
      frame.style.cssText = 'position:fixed;left:-3000px;top:0;width:1400px;height:900px;border:0;visibility:visible;pointer-events:none';
      frame.src = `/shop/findersquare/finder-detail?from=5&fromTab=video&finderUsername=${encodeURIComponent(cur.u)}&talentAppid=${encodeURIComponent(cur.id)}`;
      document.body.appendChild(frame); wxDraw();
      guard = tSet(() => finish({ id: r.id, err: 'timeout' }), 240000);
    };
    let failRun = 0;
    const finish = m => {
      if (!cur || m.id !== cur.id) return;
      tClr(guard); if (frame) { frame.remove(); frame = null; }
      const r0 = cur, id = cur.id, un = free; cur = free = null; tSet(un, WX_GAP);   // 隔 4 秒才放锁，别的标签页也得等
      { const q = wJ(KQ, []), l = q.filter(x => x.id !== id); if (l.length < q.length) wS(KQ, l); }
      if (m.bad && !/未绑定/.test(m.bad)) wS(KE, '微信提示：' + m.bad + '，已停止读取');
      else if (r0.pic && vids[id] && (m.bad || m.err || !m.vids.length)) { vids[id].im = 2; if (!m.bad && ++failRun >= 3) wS(KE, '连续 3 位没读到，已停止'); }   // 补图没读成：原来的成交数据照留
      else if (m.bad) data[id] = Object.assign({ t: Date.now(), no: '没有视频号明细' }, m.ext || {}, { qn: d30((m.ext || {}).q) });
      else if (m.err) { data[id] = { t: Date.now(), no: '没读到，1 小时后可重试' }; if (++failRun >= 3) wS(KE, '连续 3 位没读到，已停止'); }
      else { failRun = 0; data[id] = Object.assign(calc(m.vids, m.total), m.ext || {}); data[id].qn = d30(data[id].q);
        vids[id] = { t: Date.now(), im: 2, v: [...m.vids].sort((a, b) => b[5] - a[5]).slice(0, 15).reverse() };   // 最新 15 条，旧→新
        if (fav[id]) { fav[id].d = data[id]; wS(KF, fav); } }
      hollow(r0); if (vids[id]) vPut(id); save(); wxDraw(); if (pop.id === id) { popFill(); const h = pop.el && pop.el.querySelector('.xb:hover'); if (h) h.onmouseenter(); } next();
    };
    PW.addEventListener('message', e => { if (e.origin === location.origin && e.data && e.data.xtcWx && frame && e.source === frame.contentWindow) finish(e.data); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) next(); });
    PW.addEventListener('storage', e => {   // 别的标签页改了什么，这边跟着更新，免得互相盖掉
      if (e.key === KF) fav = wJ(KF, {}); else if (e.key === KB) blk = wJ(KB, {}); else if (e.key === KL) big = wJ(KL, {});
      else if (e.key === K) { const g = sync(); if (g.length) tSet(() => vdb.then(b => { if (b) for (const id of g) b.transaction('v').objectStore('v').get(id).onsuccess = x => { if (x.target.result) vids[id] = x.target.result; }; }), 800); }
      else if (e.key === KP || e.key === KE || e.key === KM) { failRun = 0; next(); }
    });

    // ---- 刷新网页后保持原样：页签、筛选、搜索词、排序、页码、这批人都存本机。恢复时调用页面自己的控件回调，等于替用户再点一遍 ----
    let nat = [], keep = null, back = true, lsig = '', at = 0, lastS = '';
    const ctl = () => {   // 页面自己的筛选区和表格组件
      const s = host(), root = s && [...s.querySelectorAll('*')].find(e => e.__vue_app__ && e._vnode); if (!root) return null; let F, T;
      const walk = v => { if (!v || (F && T)) return; if (v.component) { const p = v.component.vnode.props || {}; if (p.onFilterChange && p.onTabClick) F = p; if (p.onPageChange && p.onSort) T = p; walk(v.component.subTree); } if (Array.isArray(v.children)) v.children.forEach(x => x && typeof x === 'object' && walk(x)); };
      walk(root._vnode); return F && T ? { F, T } : null;
    };
    const tabNow = () => { const c = ctl(); return c ? c.F['selected-tab'] : ''; };
    const lastGet = () => { let o = null; try { o = JSON.parse(sessionStorage.getItem(KS)); } catch (e) {} return o || wJ(KS, null); };   // 先用本标签页自己的，新开的标签页用最近一次的
    const until = async (f, ms) => { for (const t = Date.now(); Date.now() - t < ms;) { let x = null; try { x = f(); } catch (e) {} if (x) return x; await nap(200); } return null; };
    const lastPut = () => {
      if (back) return; const c = ctl(); if (!c) return;
      const o = { tab: c.F['selected-tab'], vals: c.F['filter-values'] || {}, kw: c.F['search-keyword'] || '', page: c.T['current-page'] || 1, ord: [...ord], ordN, sig: lsig, mode, at, flt, list: mode === 'video' ? list : [] }, x = JSON.stringify(o);
      if (x === lastS || !lsig) return; lastS = x; try { sessionStorage.setItem(KS, x); localStorage.setItem(KS, x); } catch (e) {}
    };
    // 官方排序编号对应的列。列名没记下来时（在微信原表头上点的排序、旧版本存的状态）按编号找回，否则刷新后排序恢复不了、名单会换掉
    const ORDK = { 1: /^粉丝数/, 2: /带货销售总额/, 3: /场均销售额|直播销售额/, 4: /直播观众数/, 5: /开播场次/, 6: /直播GPM/, 7: /带货视频条数/, 8: /视频观众数/, 9: /视频销售额/, 10: /视频GPM/, 13: /公众号销售额/, 14: /带货内容数/, 16: /条均销售额/ };
    const ordOf = k => { const h = k && ORDK[k] && host() && offThs(host()).find(x => ORDK[k].test(txt(x))); return h ? txt(h) : ''; };
    const restore = async () => {
      const o = lastGet(); if (o && o.sig) try { o.sig = sigOf(JSON.parse(o.sig)); } catch (e) {}
      if (!o || !o.tab) { back = false; tClr(timer); timer = tSet(next, 1500); return; }
      await until(host, 1e9);   // 先开了别的页面、之后才点进带货者广场也能恢复
      if (o.mode === 'video' && o.list.length && Date.now() - o.at < WX_TTL) { keep = o; list = o.list; at = o.at; lsig = o.sig; mode = 'video'; ord = o.ord; ordN = o.ordN; flt = o.flt || 'all'; queue = list.filter(need); wxDraw(); }
      // 恢复途中用户自己点了或打字了：立刻让位，以用户的操作为准。两边同时操作会让微信页面内部报错、翻页栏消失
      let give = false, calm = 0; const yieldTo = e => { if (e.isTrusted && !(e.type === 'keydown' && /^(F5|Control|Shift|Alt|Meta)$/.test(e.key))) give = true; };
      ['pointerdown', 'keydown'].forEach(k => PW.addEventListener(k, yieldTo, true));
      const idle = () => { if (give) throw 0; const c = ctl(); if (!c || c.T.loading || !nat.length) { calm = 0; return null; } return ++calm >= 2 ? (calm = 0, c) : null; };   // 连续两次都空闲才算稳定
      const step = async (f, ms) => { for (const t = Date.now(); Date.now() - t < ms;) { if (give) throw 0; const x = f(); if (x) return x; await nap(150); } return null; };
      try {
        let c = await step(idle, 15000); if (!c) throw 0;
        if (c.F['selected-tab'] !== o.tab) { nat = []; c.F.onTabClick(o.tab); if (!await step(idle, 10000)) throw 0; c = ctl(); }
        if (Object.keys(o.vals).length) { nat = []; c.F.onFilterChange(o.vals); if (!await step(idle, 10000)) throw 0; c = ctl(); }
        if (o.kw) { nat = []; c.F.onSearch(o.kw); if (!await step(idle, 10000)) throw 0; }
        if (o.ord[0] && !o.ordN) { o.ordN = ordOf(o.ord[0]); if (keep) ordN = o.ordN; }
        if (o.ord[0] && o.ordN) for (let i = 0; i < (o.ord[1] === 1 ? 1 : 2); i++) { const h = offThs(host()).find(x => txt(x) === o.ordN); if (!h) break; nat = []; h.querySelector('.weui-desktop-table__sort-icon').click(); if (!await step(idle, 10000)) throw 0; }
        if (o.page > 1) { nat = []; ctl().T.onPageChange(o.page); if (!await step(idle, 10000)) throw 0; }
      } catch (e) {}
      ['pointerdown', 'keydown'].forEach(k => PW.removeEventListener(k, yieldTo, true)); if (give) await nap(400);
      back = false;
      if (keep && natSig !== keep.sig) { keep = null; list = nat; at = Date.now(); lsig = natSig; mode = natMode; ord = natOrd; setQ(mode === 'video' ? list.filter(need) : []); }   // 没能恢复到同样的条件：如实显示微信现在给的
      if (!keep) { list = nat; at = Date.now(); lsig = natSig; list.forEach(hollow); setQ(mode === 'video' ? list.filter(need) : []); }
      wxDraw(); tClr(timer); timer = tSet(next, 1500);
    };
    const sigOf = f => JSON.stringify(Object.assign({}, f, { randomSeed: 0 }, +f.sortKey ? {} : { sortDirection: 0 }));   // 没排序时方向有 0 和 1 两种写法（点过排序又取消就变 0），是一回事
    let natSig = '', natMode = '', natOrd = [0, 0];
    const swap = () => { keep = null; list = nat; at = Date.now(); list.forEach(hollow); flt = 'all'; setQ(list.filter(need)); tClr(timer); timer = tSet(next, 1500); };
    setTimeout(restore, 0); setInterval(lastPut, 1000);

    hook((u, q, j) => {
      const f = q.filter || {};
      if (!/getSquareTalentList/.test(u) || f.finderUsername || f.limit !== 20 || j.code !== 0) return;
      const m = +f.isLiveFinder ? 'live' : +f.isMpPromoter ? 'mp' : 'video', tb = tabNow();
      if (tb && tb !== (m === 'video' && !+f.isVideoFinder ? 'all' : m)) return;   // 已经切走的页签迟到的结果：不能盖掉当前页签
      natMode = m; natOrd = [+f.sortKey || 0, +f.sortDirection || 0]; natSig = sigOf(f);
      if (!back || !keep) { mode = natMode; ord = natOrd; if (!ord[0]) ordN = ''; else if (!ordN) ordN = ordOf(ord[0]); }
      const sig = natSig, L = (j.list || []).map(row);
      if (again) { const g = again; again = null; if (ord[0] && ord[1] === 1) { setTimeout(g, 250); return; } }
      { let c = 0, g = 0; for (const x of L) if (x.ch.length) { const o = list.find(y => y.id === x.id), v = fav[x.id]; if (o && !o.ch) { o.ch = x.ch; c = 1; } if (v && !v.ch) { v.ch = x.ch; g = 1; } } if (g) wS(KF, fav); if (c || g) { lastSig = ''; setTimeout(wxDraw, 60); } }   // 旧版存下的名单和收藏没有渠道昵称：再次见到这位时补上
      nat = L; if (keep && (back || sig === keep.sig)) return;   // 微信每次刷新都随机换一批人；条件没变就继续显示上次那批
      keep = null; list = L; at = Date.now(); lsig = sig; list.forEach(hollow); if (flt === 'fav') flt = 'all';
      setQ(mode === 'video' ? list.filter(need) : []);
      setTimeout(wxDraw, 60); tClr(timer); timer = tSet(next, 1500);
    });

    const W1 = x => x >= 1e8 ? (x / 1e8).toFixed(2) + '亿' : x >= 1e4 ? (x / 1e4).toFixed(1) + '万' : Math.round(x).toLocaleString('en-US');
    // 画风跟微信小店走（12-28 用户定：功能各平台统一，长相各用各的）。主色 #0ab8a6、链接 #576b95、黑字用透明度分层，都是从官方页面量出来的
    const CSS = `.xw-on .table_out{display:none!important}
#xtc-wx{font-size:14px;color:rgba(0,0,0,.9);margin-bottom:8px}#xtc-wx *{box-sizing:border-box}
#xtc-wx .bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:4px 0 12px}
#xtc-wx button{font:inherit;font-size:14px;border:1px solid rgba(0,0,0,.12);background:#fff;color:rgba(0,0,0,.9);border-radius:8px;padding:5px 14px;cursor:pointer}
#xtc-wx button:hover{background:rgba(0,0,0,.03)}#xtc-wx button.pri{background:#0ab8a6;border-color:#0ab8a6;color:#fff;font-weight:500}#xtc-wx button.pri:hover{background:#09a696}
#xtc-wx button[data-f]{border:0;border-radius:0;background:none;padding:6px 0;margin-right:20px;color:rgba(0,0,0,.55);border-bottom:2px solid transparent}#xtc-wx button[data-f]:hover{color:rgba(0,0,0,.9)}#xtc-wx button[data-f].on{color:rgba(0,0,0,.9);font-weight:500;border-bottom-color:rgba(0,0,0,.9)}
#xtc-wx button[data-o]{border:0;border-radius:4px;background:none;padding:0 4px;line-height:inherit;vertical-align:baseline;margin-left:-4px;color:rgba(0,0,0,.55);white-space:nowrap}#xtc-wx button[data-o] s{text-decoration:none;margin-left:2px;color:rgba(0,0,0,.3)}#xtc-wx button[data-o]:hover{background:rgba(0,0,0,.05);color:rgba(0,0,0,.9)}#xtc-wx button[data-o].on,#xtc-wx button[data-o].on s{color:#0ab8a6;font-weight:500}
#xtc-wx label{cursor:pointer;display:inline-flex;gap:6px;align-items:center}#xtc-wx input[type=checkbox]{accent-color:#0ab8a6;width:16px;height:16px;margin:0}#xtc-wx .upd{color:#576b95}#xtc-wx .st{margin-left:auto;color:rgba(0,0,0,.55)}
#xtc-wx .scr{overflow-x:auto}#xtc-wx table{width:100%;border-collapse:collapse}#xtc-wx th{text-align:left;font-weight:400;color:rgba(0,0,0,.55);padding:12px 6px;white-space:nowrap;font-size:14px;border-bottom:1px solid rgba(0,0,0,.1)}
#xtc-wx td{padding:16px 6px;border-bottom:1px solid rgba(0,0,0,.1);vertical-align:middle;white-space:nowrap}#xtc-wx td b{font-weight:500}#xtc-wx td p{margin:4px 0 0;color:rgba(0,0,0,.55);font-size:12px}
#xtc-wx .u{position:relative;display:flex;gap:12px;align-items:center}#xtc-wx .u img{width:48px;height:48px;border-radius:50%;background:rgba(0,0,0,.05)}#xtc-wx .ci{display:inline-block;padding:0;position:relative;top:-2px;width:18px;height:18px;margin-right:4px;vertical-align:bottom;background:center/contain no-repeat}#xtc-wx .ci.c1{background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath fill='%23fa9d3b' fill-rule='evenodd' d='M10.9 10.708c.427.705.802 1.333 1.097 1.83.295-.497.67-1.125 1.095-1.83 3.83-6.36 5.544-7.073 6.62-7.004.489.037 1.162.3 1.592 1.343 1.1 2.662-.598 10.758-2.31 13.768-.46.811-1.118 1.493-2.101 1.487-1.942 0-3.874-2.917-4.896-4.75-.99 1.774-2.83 4.563-4.71 4.741-1.08.041-1.774-.569-2.288-1.478-1.712-3.01-3.41-11.106-2.31-13.768.43-1.043 1.103-1.306 1.59-1.343 1.078-.069 2.79.644 6.622 7.004m7.989-5.26c-.477.346-1.178 1.116-1.683 1.75-1.685 2.117-3.018 4.482-4.395 6.806.86 1.711 2.01 3.415 2.974 4.275.447.4.863.591 1.173.57.363-.024.593-.333.802-.722 1.12-2.079 2.546-7.98 2.445-11.134a5.3 5.3 0 0 0-.104-1.012c-.061-.268-.172-.727-.474-.82-.242-.075-.558.156-.738.287M4.367 5.16c-.302.094-.414.553-.475.821-.075.33-.092.667-.104 1.012-.1 3.154 1.324 9.055 2.445 11.134.21.39.439.698.803.722.31.021.726-.17 1.172-.57.964-.86 2.113-2.564 2.974-4.275-1.37-2.32-2.712-4.691-4.395-6.806-.504-.634-1.205-1.404-1.683-1.75-.18-.13-.495-.362-.737-.288' clip-rule='evenodd'/%3E%3C/svg%3E")}#xtc-wx .ci.c2{background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath fill='%230fafff' fill-rule='evenodd' d='M2.65 4.44c0-.642.632-1.082 1.23-.898l.119.046L8.877 5.82A6.8 6.8 0 0 1 12 8.7a6.8 6.8 0 0 1 3.123-2.88l4.878-2.233.12-.046c.597-.184 1.229.256 1.229.899v7.787a6.77 6.77 0 0 1-3.973 6.148l-5.02 2.298-.032.011a.9.9 0 0 1-.267.065h-.116a.9.9 0 0 1-.268-.065l-.031-.011-5.02-2.298a6.77 6.77 0 0 1-3.973-6.148zm1.7 7.788a5.09 5.09 0 0 0 2.987 4.622l3.813 1.745V11.97a5.09 5.09 0 0 0-2.987-4.623L4.35 5.6zm11.487-4.882a5.09 5.09 0 0 0-2.987 4.623v6.626l3.813-1.745a5.09 5.09 0 0 0 2.987-4.622V5.6z' clip-rule='evenodd'/%3E%3C/svg%3E")}
#xtc-wx .nm{display:inline-block;max-width:150px;overflow:hidden;text-overflow:ellipsis;font-weight:500;cursor:pointer;vertical-align:bottom}
#xtc-wx .sr{cursor:pointer;color:rgba(0,0,0,.3);margin-left:6px;font-size:16px}#xtc-wx .sr.on{color:#fa9d3b}
#xtc-wx i{font-style:normal;font-size:12px;padding:1px 6px;border-radius:4px;margin-right:5px;background:rgba(0,0,0,.05);color:rgba(0,0,0,.55)}#xtc-wx i.ok{background:rgba(10,184,166,.1);color:#0ab8a6}#xtc-wx i.bad{background:rgba(250,157,59,.12);color:#c87d2f}
#xtc-wx .m{font-size:16px}#xtc-wx tr[data-id]{transition:opacity .2s}#xtc-wx tr[data-id]:hover td{background:rgba(0,0,0,.02)}#xtc-wx tr.fav td{background:rgba(250,157,59,.07)}#xtc-wx tr.fav:hover td{background:rgba(250,157,59,.12)}#xtc-wx table.dim tr[data-id]:not(.cur){opacity:.3}#xtc-wx .nm:hover{color:#576b95}
#xtc-wx .big{margin-left:auto;flex-shrink:0;display:inline-flex;align-items:center;min-width:64px;min-height:28px;padding:3px 10px;border-radius:4px;font-size:14px;cursor:pointer;border:1px dashed rgba(0,0,0,.15);color:rgba(0,0,0,.3);opacity:0;transition:opacity .15s}#xtc-wx .u p.tg{white-space:normal;min-width:200px;line-height:22px}#xtc-wx .tg i{white-space:nowrap;display:inline-block;line-height:18px}#xtc-wx th{vertical-align:top}#xtc-wx .t2{font-size:12px;margin-top:2px}#xtc-wx .t2 button{font-size:12px;padding:1px 4px}#xtc-wx .t2 button+button{margin-left:0}#xtc-wx td p.au{white-space:normal;min-width:72px}#xtc-wx .u p.ct{max-width:200px;overflow:hidden;text-overflow:ellipsis}#xtc-wx tr:hover .big,#xtc-wx .big.has,#xtc-wx .big.edit{opacity:1}#xtc-wx .big.has{border:0;color:#0ab8a6;background:rgba(10,184,166,.1);font-weight:500}#xtc-wx .big.edit{border:1px solid #0ab8a6;background:#fff;padding:0 6px}#xtc-wx .big input{border:0;outline:none;width:100px;font-size:14px;color:rgba(0,0,0,.9);background:transparent}#xtc-wx .pb{width:70px;height:4px;background:rgba(0,0,0,.05);border-radius:2px;margin-top:6px}#xtc-wx .pb u{display:block;height:4px;border-radius:2px}
#xtc-wx .s{display:flex;justify-content:space-between;gap:8px;width:180px;line-height:1.6}#xtc-wx .s span{flex:1}#xtc-wx i.co{background:rgba(87,107,149,.1);color:#576b95}#xtc-wx i.pf{flex-shrink:0;align-self:center;margin:0;line-height:18px;background:rgba(87,107,149,.1);color:#576b95}#xtc-wx .s span{overflow:hidden;text-overflow:ellipsis}#xtc-wx .s em{font-style:normal;color:rgba(0,0,0,.55)}#xtc-wx .w{color:rgba(0,0,0,.3)}#xtc-wx .lk{color:#576b95;cursor:pointer}#xtc-wx td:first-child{width:1px}#xtc-wx .tg .big{min-width:0;min-height:0;height:20px;box-sizing:border-box;padding:0 6px;margin-right:5px;font-size:12px;line-height:18px;vertical-align:middle}#xtc-wx .u img{flex-shrink:0}#xtc-wx th .t2{white-space:normal}#xtc-wx th .t2 button{white-space:nowrap}#xtc-wx .tg .big:not(.edit){display:inline-block;height:auto;padding:0 5px;vertical-align:baseline}#xtc-wx .tg .big.has:not(.edit){padding:1px 6px}#xtc-wx .tg .big input{font-size:12px;height:16px}`;
    const CERT = ['', '有认证', '企业认证', '个人认证'];
    const tags = (r, d) => [d && d.s && d.n >= 5 && d.top3 <= 40 && ['ok', '出单稳定'], d && d.s && d.top3 >= 70 && ['bad', '靠个别爆款'], d && d.s && d.ns === 1 && ['', '只带一家店'], r.tel && ['', '有联系方式'], r.hi && ['', '回复快'], r.inv && ['', '可开发票'], r.cert && [r.cert === 2 ? 'co' : '', CERT[r.cert]]].filter(Boolean).map(([c, t]) => `<i class="${c}">${t}</i>`).join('');
    // 平台店：携程、美团这类平台自己的店，货多走合作渠道，普通商家参考价值低。占比≥80% 算「主要带平台店」；没读到明细的不算
    const PLAT = /^(携程|同程|美团|飞猪|去哪儿|途牛)/, isPlat = d => !!(d && d.sh && d.s > 0 && d.sh.reduce((a, x) => a + (PLAT.test(x[0]) ? x[1] : 0), 0) >= 80);
    const bigH = id => `<span class="big${big[id] ? ' has' : ''}" title="${big[id] ? '点击修改' : '点击添加标签'}">${big[id] ? wE(big[id]) : '＋ 标签'}</span>`;
    const qtyH = (d, r) => { const q = d && d.q, x = tdX('qty', r); return q ? `<td title="官方数据：这位近30天所有带货方式（直播、视频、公众号）合计，不只是视频"><b>${wE(q[0] || '-')}</b> 件<p>${wE(q[1] || '-')}人买 · 复购${wE(q[2] || '-')}</p>${x}</td>` : `<td class="w"${d ? ' title="这位是旧版读取的，右键点「刷新」就会补上"' : ''}>${d ? '右键刷新' : x ? '' : '-'}${x}</td>`; };
    const scH = r => r.sc ? `<i class="${r.sl === '低' ? 'bad' : ''}" title="官方带货评分${r.sl ? '，官方评级：' + wE(r.sl) : ''}">评分 ${r.sc.toFixed(2)}${r.sl ? ' ' + wE(r.sl) : ''}</i>` : '';
    // 去掉商品名开头的【活动】[专属]（免费试睡）之类，全名放悬停提示
    const gName = n => n.replace(/^(\s*(【[^】]*】|\[[^\]]*\]|（[^）]*）|\([^)]*\)|\[))+[\s.·。]*/, '') || n;
    const line = r => {
      const d = data[r.id] || r.d, has = d && !d.no, wt = d && d.no ? d.no : !r.u ? '没有视频号' : none(r) ? '官方显示近30天没有带货视频' : cur && cur.id === r.id ? '正在读取…' : '待读取';
      const c = has ? d.top3 <= 40 ? '#0ab8a6' : d.top3 >= 70 ? '#c87d2f' : 'rgba(0,0,0,.9)' : '';
      const part = has && d.n < d.tot ? `<p title="视频太多，只读了前 ${d.n} 条">已读 ${d.n}/${d.tot} 条</p>` : '';
      return `<tr data-id="${wE(r.id)}"${fav[r.id] ? ' class="fav"' : ''}><td><div class="u"><img referrerpolicy="no-referrer" src="${wE(r.img)}"><div>${r.ch && r.ch[0] ? `<i class="ci c${r.ch[0][0]}" title="${r.ch[0][0] === 1 ? '视频号' : '公众号'}"></i>` : ''}<span class="nm" data-n="${wE(r.n)}" title="${wE([cn(r), cn(r) === r.n ? '' : '带货者昵称：' + r.n, ...(r.ch || []).slice(1).map(x => (x[0] === 1 ? '视频号：' : '公众号：') + x[1])].filter(Boolean).join('\n'))}">${wE(cn(r))}</span><span class="sr${fav[r.id] ? ' on' : ''}" title="收藏">${fav[r.id] ? '★' : '☆'}</span><p class="ct" title="${wE(r.cat.join(' '))}">粉 ${wE(r.fans)} · ${wE(r.cat.join(' '))}</p><p class="tg">${big[r.id] ? bigH(r.id) : ''}${scH(r)}${tags(r, d)}${big[r.id] ? '' : bigH(r.id)}</p></div></div></td>`
        + (has ? `<td title="上面是近30天发布的带货视频成交合计；官方区间还可能包含更早发布、仍在出单的视频，所以两个数会不一样"><b class="m">¥${W1(d.s)}</b>${part}${r.gmv ? `<p>官方 ${wE(r.gmv)}</p>` : ''}${Date.now() - d.t > 864e5 ? `<p>${ago(d.t)}读取</p>` : ''}${tdX('s', r)}</td>${qtyH(d, r)}<td>${d.n}${tdX('n', r)}</td><td><b>¥${W1(d.med)}</b></td><td>${d.hit} 条<p>${d.n ? Math.round(d.hit / d.n * 100) : 0}%</p></td><td>${d.s ? `<b style="color:${c}">${Math.round(d.top3)}%</b><div class="pb"><u style="width:${Math.min(100, d.top3)}%;background:${c}"></u></div>` : '-'}</td><td>${d.pr ? '¥' + d.pr : '-'}</td><td>${d.s ? d.sh.map(x => `<div class="s"><span title="${wE(x[0])}">${wE(x[0])}</span>${PLAT.test(x[0]) ? '<i class="pf" title="平台自己的店，货多走合作渠道，不代表能带普通商家的货">平台店</i>' : ''}<em>${x[1]}%</em></div>`).join('') + `<p>共 ${d.ns} 家</p>` : '-'}</td>`
          : `<td>${wE(r.gmv)}<p>官方区间</p>${tdX('s', r)}</td>${qtyH(d && d.q ? d : null, r)}<td>${wE(r.cnt)}${tdX('n', r)}</td><td colspan="5" class="w">${wt}</td>`)
        + `<td><span class="lk">详情</span></td></tr>`;
    };
    // 表头只有微信原列表能排的列可以点（12-28 用户定），点了就是点微信自己的排序，排全站；原列表有、我们表里没有的列叠在相关列的第二行，不另加列（1440 宽放不下）
    const EXT = { qty: [[2, '销售总额', 'g0', '总额', '近30天所有带货方式合计的官方区间'], [3, '直播', 'gl', '直播', '近30天直播销售额的官方区间'], [13, '公众号', 'gb', '公众号', '近30天公众号销售额的官方区间']], s: [[10, 'GPM', 'gpm', 'GPM', '近30天每千次观看带来的成交额，官方区间']], n: [[8, '观众数', 'au', '条均', '近30天平均每条带货视频的观众数区间']] };
    let extN = {}; const extGet = () => { if (offThs(host()).length) extN = Object.fromEntries(Object.entries(EXT).map(([c, L]) => [c, L.filter(x => ordOf(x[0]))])); };
    const thX = c => (extN[c] || []).length ? `<div class="t2">${extN[c].map(x => thB(x[0], x[1])).join('')}</div>` : '';
    const zero = v => !v || /^[￥¥]?0?$/.test(String(v).trim());
    const tdX = (c, r) => (c === 'n' ? EXT.n : extN[c] || []).filter(x => !zero(r[x[2]])).map(x => `<p class="au" title="官方数据：${x[4]}">${x[3]}${c === 'n' ? '' : ' '}${wE(r[x[2]])}${c === 'n' ? '<span style="white-space:nowrap">人看</span>' : ''}</p>`).join('');
    const thB = (k, t) => { const n = ordOf(k), on = n && ord[0] === k; return n ? `<button data-o="${wE(n)}" class="${on ? 'on' : ''}" title="全站排序，微信原列表同步排序；再点一次取消">${t}<s>${on ? ord[1] === 1 ? '↑' : '↓' : '↕'}</s></button>` : t; };
    const FL = [['all', '全部'], ['ok', '只看出单稳定'], ['multi', '隐藏只带一家店'], ['tel', '有联系方式'], ['fav', '★ 我的收藏']];
    const view = () => {
      let L = flt === 'fav' ? Object.values(fav) : list; const D = r => data[r.id] && !data[r.id].no ? data[r.id] : r.d && !r.d.no ? r.d : null;
      L = L.filter(r => !blk[r.id]);
      if (hide0) L = L.filter(r => { const d = D(r); return (d && d.s > 0) || !/^[￥¥]?0?$/.test(String(r.gmv || '').trim()) || (!d && !r.gmv); });
      if (hideP) L = L.filter(r => !isPlat(D(r)));
      if (flt === 'ok') L = L.filter(r => { const d = D(r); return d && d.s && d.n >= 5 && d.top3 <= 40; });
      if (flt === 'multi') L = L.filter(r => { const d = D(r); return !d || d.ns !== 1; });
      if (flt === 'tel') L = L.filter(r => r.tel);
      return L;
    };
    const host = () => { if (!/\/findersquare\/find\b/.test(location.pathname)) return null; const m = document.querySelector('micro-app'), s = m && (m.shadowRoot || m); return s && s.querySelector('.talent-table') ? s : null; };
    const offThs = s => [...s.querySelectorAll('.table_out .weui-desktop-table__main th')].filter(e => e.querySelector('.weui-desktop-table__sort-icon'));   // 各页签表头不同，按官方实际能排的列生成按钮
    const openRow = id => {   // 替用户点官方那一行的「详情」；收藏里不在本页的，自己开详情页
      const s = host(), r = list.find(x => x.id === id);
      if (r && s) { const i = list.indexOf(r), a = [...s.querySelectorAll('.table_out .weui-desktop-table__main tbody tr')].filter(x => x.querySelector('a[data-eleid]')); if (a[i] && txt(a[i]).includes(r.n)) return a[i].querySelector('a[data-eleid]').click(); }
      const f = r || fav[id]; if (f && f.u) PW.open(`/shop/findersquare/finder-detail?from=5&fromTab=video&finderUsername=${encodeURIComponent(f.u)}&talentAppid=${encodeURIComponent(f.id)}`);
    };
    // ---- 和星图/花火一致的操作：提示、右键菜单、屏蔽、收藏、自定义标签、导出、悬停昵称柱状图 ----
    const WX_UPD = 'https://raw.githubusercontent.com/2251750422/xtc-userscript/main/xingtu_market_columns.user.js'; let newVer = '';
    (async () => {   // 每 6 小时看一次有没有新版（和星图同一个更新源）
      const cur = typeof GM_info !== 'undefined' && GM_info.script && GM_info.script.version; if (!cur) return;
      let c = wJ('xtcols_latest', null);
      try { if (!c || Date.now() - c.ts > 216e5) { const m = (await (await fetch(WX_UPD + '?t=' + Math.floor(Date.now() / 6e5), { cache: 'no-store' })).text()).match(/@version\s+([\d.]+)/); if (m) { c = { v: m[1], ts: Date.now() }; wS('xtcols_latest', c); } } } catch (e) {}
      if (c && +c.v.split('.')[1] > +cur.split('.')[1]) newVer = c.v;
    })();
    // 本机备份：收藏、我的标签、屏蔽名单每 3 分钟存一份；浏览器数据被清掉（alive 标记没了）时自动补回
    const BK = 'http://127.0.0.1:17892/backup/wx-', BKK = [KF, KL, KB], dev = localStorage.getItem('xtcols_wx_dev') || Math.random().toString(36).slice(2, 10); try { localStorage.setItem('xtcols_wx_dev', dev); } catch (e) {}
    const bkGet = () => fetch(BK + 'ls').then(r => r.json()).catch(() => null), bkN = d => BKK.reduce((n, k) => n + Object.keys(JSON.parse((d || {})[k] || '{}')).length, 0); let bkLast = '', bkOk = false;
    let bkD = 0; const bkData = async () => { if (!bkOk || Date.now() - bkD < 18e5 || !Object.keys(data).length) return; const o = await fetch(BK + 'data').then(r => r.json()).catch(() => null), m = Object.assign({}, (o && o.data) || {}); for (const [k, v] of Object.entries(data)) if (!m[k] || m[k].t < v.t) m[k] = v; if (await fetch(BK + 'data', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ts: Date.now(), dev, data: Object.fromEntries(Object.entries(m).sort((a, b) => b[1].t - a[1].t).slice(0, WX_KEEP * 2)) }) }).then(r => r.ok).catch(() => false)) bkD = Date.now(); };   // 已读到的成交数据每 30 分钟备份一次，和旧备份合并
    const bkPut = async () => {
      const d = {}; BKK.forEach(k => { const v = localStorage.getItem(k); if (v) d[k] = v; }); const s = JSON.stringify(d); if (!bkOk || s === bkLast) return;
      const put = n => fetch(BK + n, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ts: Date.now(), dev, data: d }) }).then(r => r.ok).catch(() => false);
      if (!await put('ls-' + dev)) return; bkLast = s; const o = await bkGet();
      if (!o || !o.data || o.dev === dev || bkN(d) >= bkN(o.data)) await put('ls');   // 共用那份只有自己写的、或数据不比它少才更新
    };
    (async () => {
      if (localStorage.getItem('xtcols_wx_alive') === null) {
        const o = await bkGet(); if (o && o.data) { BKK.forEach(k => { if (o.data[k] && localStorage.getItem(k) === null) try { localStorage.setItem(k, o.data[k]); } catch (e) {} }); fav = wJ(KF, {}); big = wJ(KL, {}); blk = wJ(KB, {}); }
        if (!Object.keys(data).length) { const b = await fetch(BK + 'data').then(r => r.json()).catch(() => null); if (b && b.data) { data = b.data; save(); } }
        try { localStorage.setItem('xtcols_wx_alive', '1'); } catch (e) {}
      }
      bkOk = true; setTimeout(bkPut, 20000); setInterval(bkPut, 18e4); setTimeout(bkData, 25000); setInterval(bkData, 6e5);
    })();
    // ---- 多电脑同步（v3.90）：存在用户自己 GitHub 账号的私密 Gist。每台电脑只写自己那份文件，读时按时间合并，不会互相盖掉 ----
    // KY 记每个收藏/标签/屏蔽最后一次改动的时间（含删除）；额度：先登记名额（r）再读，几台合计不超过 WX_DAY
    const GT = () => localStorage.getItem(KG) || '', GDS = ['收入视角·微信小店同步（请勿删除）', '收入视角·微信小店视频明细（请勿删除）'], KIND = { f: [KF, () => fav, v => { fav = v; }], b: [KL, () => big, v => { big = v; }], k: [KB, () => blk, v => { blk = v; }] };
    let syT = 0, sySt = '', syBusy = null, syTag = ['', ''], syPut = ['', ''], syVT = 0, syDirty = 0;
    const gz = async s => { const b = new Uint8Array(await new Response(new Blob([s]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()); let o = ''; for (let i = 0; i < b.length; i += 8192) o += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(o); };
    const ungz = async s => new Response(new Blob([Uint8Array.from(atob(s), c => c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
    const ghq = async (p, o = {}) => {
      const c = new AbortController(), k = setTimeout(() => c.abort(), 25000);
      try { const r = await fetch('https://api.github.com' + p, Object.assign({ cache: 'no-store', signal: c.signal }, o, { headers: Object.assign({ Authorization: 'Bearer ' + GT(), Accept: 'application/vnd.github+json' }, o.headers || {}) }));
        if (r.status === 304) return { same: 1 }; if (r.status === 401) throw new Error('令牌失效，请重新填'); if (r.status === 404) throw new Error('404'); if (!r.ok) throw new Error(r.status === 403 || r.status === 429 ? 'GitHub 次数用完，稍后自动重试' : 'GitHub 返回 ' + r.status);
        return { d: await r.json(), tag: r.headers.get('etag') || '' };
      } catch (e) { throw e.name === 'AbortError' || e instanceof TypeError ? new Error('连不上 GitHub') : e; } finally { clearTimeout(k); }
    };
    const gwOk = keep => { const a = wJ(KH, []).filter(t => Date.now() - t < 36e5); if (a.length >= 30 - keep) return false; a.push(Date.now()); wS(KH, a); return true; };   // 本机每小时最多写 30 次，留几次给额度登记
    const gid = async i => {
      const m = wJ(KI, {}); if (m[i]) return m[i];
      return navigator.locks.request('xtcols_wx_gid', async () => {
        const n = wJ(KI, {}); if (n[i]) return n[i];
        const L = (await ghq('/gists?per_page=100')).d.filter(x => x.description === GDS[i]).sort((a, b) => a.created_at < b.created_at ? -1 : 1);
        n[i] = L[0] ? L[0].id : (await ghq('/gists', { method: 'POST', body: JSON.stringify({ description: GDS[i], public: false, files: { '说明.txt': { content: '收入视角插件的多电脑同步数据，删掉后各电脑的本机数据不受影响。' } } }) })).d.id;
        wS(KI, n); return n[i];
      });
    };
    const stamp = () => {   // 对比上次记录，找出这台电脑新增/改动/删除了什么，记下时间
      const y = wJ(KY, null), first = !y, m = y || { f: {}, b: {}, k: {} }; let ch = 0;
      for (const k in KIND) { const o = KIND[k][1](), z = m[k], val = id => k === 'b' ? o[id] : 1;
        for (const id in o) if (!z[id] || z[id][1] !== val(id)) { z[id] = [first ? 1 : Date.now(), val(id)]; ch = 1; }
        for (const id in z) if (!(id in o) && z[id][1] !== 0) { z[id] = [Date.now(), 0]; ch = 1; }
      }
      if (ch || first) wS(KY, m); if (ch) syDirty = 1; return m;
    };
    const mergeIn = s => {   // 收下别的电脑的改动：同一项谁改得晚听谁的
      const m = stamp(); let ch = 0;
      for (const k in KIND) { const o = Object.assign({}, KIND[k][1]()), z = m[k], R = (s.m || {})[k] || {}, V = (s.v || {})[k] || {}; let c = 0;
        for (const id in R) { const [t, v] = R[id], a = z[id] ? z[id][0] : 0; if (t <= a) continue; if (v !== 0 && !(id in V)) continue; z[id] = [t, v]; if (v === 0) delete o[id]; else o[id] = V[id]; c = 1; }
        if (c) { KIND[k][2](o); wS(KIND[k][0], o); ch = 1; }
      }
      if (ch) wS(KY, m);
      let g = 0; for (const [id, v] of Object.entries(s.d || {})) if (v && v.t <= Date.now() + 6e5 && (!data[id] || v.t > data[id].t) && !/^没读到/.test(v.no || '')) { data[id] = v; g = 1; if (fav[id]) fav[id].d = v; }
      if (g) { save(); wS(KF, fav); } return ch || g;
    };
    const pull = async () => {
      const r = await ghq('/gists/' + await gid(0), { headers: syTag[0] ? { 'If-None-Match': syTag[0] } : {} }); if (r.same) return 0;
      const q = [], F = Object.entries(r.d.files || {}); let ch = 0;
      const text = async f => f.truncated ? (await fetch(f.raw_url, { cache: 'no-store' })).text() : f.content;
      for (const [n, f] of F) { const a = n.match(/^wx_(\w+)_(q|s)\.txt$/); if (!a || a[1] === dev) continue;
        try { if (a[2] === 'q') q.push(Object.assign(JSON.parse(await text(f)), { dev: a[1] })); else if (mergeIn(JSON.parse(await ungz(await text(f))))) ch = 1; } catch (e) {} }
      syTag[0] = r.tag; wS(KO, q); return ch;
    };
    const patch = (i, files) => gid(i).then(id => ghq('/gists/' + id, { method: 'PATCH', body: JSON.stringify({ files: Object.fromEntries(Object.entries(files).map(([k, v]) => [k, { content: v }])) }) })).then(() => { syTag[i] = ''; });
    const myQ = r => JSON.stringify({ d: today(), n: own(), r: Math.max(r, own()), ts: Date.now(), name: wJ(KN, '') || (/Edg\//.test(navigator.userAgent) ? 'Edge' : 'Chrome') + ' ' + dev.slice(0, 4) });
    const push = async () => {
      const m = stamp(), s = JSON.stringify({ m, v: { f: Object.fromEntries(Object.entries(fav).map(([k, v]) => [k, Object.assign({}, v, { d: undefined })])), b: big, k: blk }, d: Object.fromEntries(Object.entries(data).filter(x => !/^没读到/.test(x[1].no || ''))) });
      const idle = !cur && !queue.length, h = wJ(KR, {}); if (idle && h.d === today() && h.r > own()) wS(KR, { d: today(), r: own() });   // 用不完的名额退回去
      const r = wJ(KR, {}), qs = `${today()} ${own()} ${r.d === today() ? r.r : 0}`; if (s === syPut[0] && qs === syPut[1]) return; if (!gwOk(6)) return;
      const files = { [`wx_${dev}_q.txt`]: myQ(r.d === today() ? r.r : 0) }; if (s !== syPut[0]) files[`wx_${dev}_s.txt`] = await gz(s);
      await patch(0, files); syPut = [s, qs]; syDirty = 0;
    };
    const vSync = async () => {   // 柱状图用的逐条视频：另放一个 Gist，10 分钟一次
      const r = await ghq('/gists/' + await gid(1), { headers: syTag[1] ? { 'If-None-Match': syTag[1] } : {} });
      if (!r.same) { for (const [n, f] of Object.entries(r.d.files || {})) { const a = n.match(/^wx_(\w+)_v\.txt$/); if (!a || a[1] === dev) continue; try { const o = JSON.parse(await ungz(f.truncated ? await (await fetch(f.raw_url, { cache: 'no-store' })).text() : f.content)); for (const id in o) if (o[id] && Array.isArray(o[id].v) && (!vids[id] || o[id].t > vids[id].t)) { vids[id] = o[id]; vPut(id); } } catch (e) {} } syTag[1] = r.tag; }
      const L = Object.entries(vids).sort((a, b) => b[1].t - a[1].t).slice(0, 600), sig = L.length + ' ' + (L[0] ? L[0][1].t : 0); if (L.length && sig !== localStorage.getItem(KX) && gwOk(12)) { await patch(1, { [`wx_${dev}_v.txt`]: await gz(JSON.stringify(Object.fromEntries(L))) }); try { localStorage.setItem(KX, sig); } catch (e) {} }
    };
    const syncNow = () => syBusy || (syBusy = navigator.locks.request('xtcols_wx_sync', async () => {
      if (!GT()) { sySt = ''; return; }
      try { const c = await pull(); await push(); sySt = 'ok'; syT = Date.now(); wS(KC, syT); if (Date.now() - syVT > 6e5) { syVT = Date.now(); await vdb; await vSync(); } if (c) lastSig = ''; }
      catch (e) { if (e.message === '404') { localStorage.removeItem(KI); syTag = ['', '']; syPut = ['', '']; sySt = '同步数据被删了，正在重建'; } else sySt = e.message; }
    }).catch(() => {}).then(() => { syBusy = null; lastSig = ''; wxDraw(); }));
    const others = () => wJ(KO, []).filter(q => q.dev !== dev && Date.now() - q.ts < 6048e5);
    const grant = async () => {   // 读下一位之前：名额不够就先登记 10 个，再看别的电脑登记了多少
      if (!GT()) return true; const h = wJ(KR, {}); if (h.d === today() && own() < h.r) return true;
      if (others().length && own() + othR() >= WX_DAY) return false;   // 别的电脑已登记满，不用再写
      if (!gwOk(0)) { sySt = '本机这小时同步次数用完'; return false; }
      try {
        const want = Math.min(own() + 10, WX_DAY); await patch(0, { [`wx_${dev}_q.txt`]: myQ(want) }); await pull();
        const r = Math.min(want, WX_DAY - othR()); wS(KR, { d: today(), r: Math.max(r, own()) }); sySt = 'ok'; syT = Date.now(); return own() < r;
      } catch (e) { sySt = e.message; if (others().length) return false; wS(KR, { d: today(), r: own() + 10 }); return true; }   // 连不上：只有这一台就照常读；还有别的电脑在用就先不读，免得叠加超量
    };
    const syLink = () => `https://store.weixin.qq.com/shop/findersquare/find#xtcgh=${encodeURIComponent(GT())}`;
    const syLabel = () => !GT() ? '多电脑同步' : sySt && sySt !== 'ok' ? '同步出错' : `已同步 · ${others().length + 1} 台`;
    const syPanel = b => {
      const q = b.getBoundingClientRect(), t = wJ(KC, 0), row = (n, x, y) => `<div class="row"><span>${wE(n)}</span><span style="color:rgba(0,0,0,.55)">今日读 ${x} 位 · ${y}</span></div>`;
      const m = menuOn(q.left, q.bottom + 4, GT() ? `<div class="hd">多电脑同步${sySt && sySt !== 'ok' ? ' · ' + wE(sySt) : t ? ' · ' + ago(t) + '同步过' : ''}</div>${row(JSON.parse(myQ(0)).name + '（这台）', own(), '在用')}${others().map(o => row(o.name || o.dev, o.d === today() ? o.n : 0, ago(o.ts))).join('')}<div class="hd" style="border-top:1px solid rgba(0,0,0,.1);border-bottom:0;margin:4px 0 0;white-space:normal">合计每天最多读 ${WX_DAY} 位。收藏、标签、屏蔽、已读数据各电脑互通</div><div class="it" data-y="copy">复制给其他电脑用的链接</div><div class="it" data-y="now">立即同步</div><div class="it danger" data-y="off">这台停止同步</div>`
        : `<div class="hd" style="white-space:normal">在已同步的电脑上点「复制给其他电脑用的链接」，到这台打开一次就行。也可以把同步令牌粘贴在这里：</div><div class="row"><input type="password" autocomplete="off" placeholder="同步令牌" style="width:180px;border:1px solid rgba(0,0,0,.15);border-radius:4px;padding:4px 8px"><a data-y="set">连接</a></div>`);
      m.onclick = async e => {
        const k = e.target.dataset.y; if (!k) return; wcss();
        if (k === 'copy') { try { await navigator.clipboard.writeText(syLink()); tip('已复制。链接里有同步令牌，只发给自己'); } catch (x) { tip('复制失败，请再点一次'); } menuOff(); }
        else if (k === 'now') { menuOff(); tip('正在同步…'); await syncNow(); tip(sySt === 'ok' ? '已同步' : '没同步成：' + sySt); }
        else if (k === 'off') { menuOff(); [KG, KI, KO, KR, KC, KX].forEach(x => localStorage.removeItem(x)); sySt = ''; syTag = ['', '']; syPut = ['', '']; lastSig = ''; wxDraw(); tip('这台已停止同步，本机数据还在'); }
        else if (k === 'set') { const v = m.querySelector('input').value.trim(); if (!/^[\w-]{20,}$/.test(v)) return tip('令牌格式不对'); localStorage.setItem(KG, v); menuOff(); tip('正在连接…'); await syncNow(); tip(sySt === 'ok' ? '已连接并同步' : '没连上：' + sySt); next(); }
      };
    };
    let syLast = 0; const syTick = () => { if (!GT() || back) return; stamp(); const gap = syDirty ? 15e3 : document.hidden ? 3e5 : 6e4; if (Date.now() - syLast < gap) return; syLast = Date.now(); syncNow().then(() => { if (!cur) next(); }); };
    setInterval(syTick, 5000);
    const who = id => list.find(x => x.id === id) || fav[id] || { id, n: (blk[id] || {}).n || id };
    const tip = t => { const e = document.createElement('div'); e.id = 'xtc-toast'; e.textContent = t; document.body.appendChild(e); setTimeout(() => e.remove(), 3000); };
    const WCSS = `#xtc-toast{position:fixed;right:20px;bottom:20px;background:rgba(0,0,0,.8);color:#fff;padding:8px 14px;border-radius:8px;z-index:100001;font-size:14px}
#xtc-menu{position:fixed;z-index:100000;min-width:150px;background:#fff;border-radius:8px;box-shadow:0 6px 24px rgba(0,0,0,.18);padding:4px 0;font-size:14px;line-height:1.5;color:rgba(0,0,0,.9);transform-origin:0 0}#xtc-menu .hd{padding:6px 14px;color:rgba(0,0,0,.55);font-size:12px;border-bottom:1px solid rgba(0,0,0,.1);margin-bottom:2px;max-width:260px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#xtc-menu .it{padding:7px 14px;cursor:pointer}#xtc-menu .it:hover{background:rgba(0,0,0,.05)}#xtc-menu .it.danger{color:#fa5151}#xtc-menu .lst{max-height:320px;overflow:auto}#xtc-menu .row{display:flex;justify-content:space-between;gap:16px;padding:6px 14px}#xtc-menu .row a{color:#576b95;cursor:pointer}
#xtc-pop{position:fixed;z-index:99998;width:880px;max-width:calc(100vw - 16px);box-sizing:border-box;background:#fff;border-radius:12px;box-shadow:0 8px 32px rgba(0,0,0,.18);padding:16px 18px 12px;font-size:14px;line-height:1.5;color:rgba(0,0,0,.9)}#xtc-pop .hd{display:flex;justify-content:space-between;align-items:center;margin-bottom:10px}
#xtc-pop .seg{display:inline-flex;background:rgba(0,0,0,.05);border-radius:8px;padding:2px}#xtc-pop .seg span{padding:3px 14px;cursor:pointer;color:rgba(0,0,0,.55)}#xtc-pop .seg span.on{color:rgba(0,0,0,.9);background:#fff;font-weight:500;border-radius:6px}
#xtc-pop .tp .gc{display:flex;gap:10px;align-items:flex-start;padding-bottom:8px;border-bottom:1px solid rgba(255,255,255,.15)}#xtc-pop .tp .gc>div{min-width:0;flex:1}#xtc-pop .tp .gc img{width:64px;height:64px;border-radius:4px;object-fit:cover;flex-shrink:0;background:#444}#xtc-pop .tp .gn,#xtc-pop .tp .vt{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}#xtc-pop .tp .gn{font-weight:600;color:#fff;-webkit-line-clamp:3}#xtc-pop .tp .pr{display:flex;align-items:baseline;gap:8px;white-space:nowrap}#xtc-pop .tp .pr b{color:#ffc36b;font-size:14px}#xtc-pop .tp .pr .g{min-width:0;overflow:hidden;text-overflow:ellipsis}#xtc-pop .tp .pr em{margin-left:auto;font-style:normal}#xtc-pop .tp .cj{padding:10px 0}#xtc-pop .tp .vb{margin:0 -10px 8px;padding:9px 10px;background:#000}#xtc-pop .tp .vf{display:flex;align-items:center;gap:8px;margin-top:8px}#xtc-pop .tp .vf img{width:30px;height:30px;border-radius:50%;object-fit:cover;flex-shrink:0}#xtc-pop .tp .vn{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#xtc-pop .tp .vi{display:flex;flex-direction:column;align-items:center;min-width:32px;font-size:11px;line-height:1.3}#xtc-pop .tp .vi svg{width:17px;height:17px;fill:none;stroke:#fff;stroke-width:1.6;stroke-linejoin:round;margin-bottom:2px}#xtc-pop .met{display:flex;gap:24px;margin-bottom:12px}#xtc-pop .met span{padding:4px 0;cursor:pointer;color:rgba(0,0,0,.55);border-bottom:2px solid transparent}#xtc-pop .met span.on{color:rgba(0,0,0,.9);font-weight:500;border-color:rgba(0,0,0,.9)}#xtc-pop .sum{background:rgba(0,0,0,.03);border-radius:8px;padding:7px 10px;color:rgba(0,0,0,.55);margin-bottom:6px}#xtc-pop .sum b{color:rgba(0,0,0,.9)}#xtc-pop .fan{color:rgba(0,0,0,.55);font-size:12px;margin:-2px 0 10px}#xtc-pop .fan span{display:inline-block;margin-right:14px}#xtc-pop .fan b{color:rgba(0,0,0,.9);font-weight:500}#xtc-pop .lab{color:rgba(0,0,0,.55);font-size:11px;margin-left:4px}#xtc-pop .lab i{display:inline-block;width:10px;height:10px;border-radius:2px;margin:0 4px 0 12px;vertical-align:-1px}#xtc-pop .emp{padding:60px 0;text-align:center;color:rgba(0,0,0,.55)}
#xtc-pop .xb{cursor:pointer}#xtc-pop .xb>*{transition:opacity .25s}#xtc-pop svg.sel .xb:not(.on)>*{opacity:.22}#xtc-pop .xb.on text{font-weight:700;fill:#0ab8a6}
#xtc-pop .tp{display:none;position:absolute;z-index:4;width:300px;box-sizing:border-box;background:rgba(0,0,0,.8);color:#fff;border-radius:6px;padding:8px 10px;font-size:12px;line-height:1.6;box-shadow:0 6px 18px rgba(0,0,0,.25);pointer-events:none}#xtc-pop .tp .t{font-weight:500}#xtc-pop .tp .g{color:rgba(255,255,255,.7)}`;
    const wcss = () => { if (!document.getElementById('xtc-wx-css2')) { const c = document.createElement('style'); c.id = 'xtc-wx-css2'; c.textContent = WCSS; document.head.appendChild(c); } };
    const menuOff = () => { const m = document.getElementById('xtc-menu'); if (m) m.remove(); };
    const menuOn = (x, y, h) => {
      menuOff(); wcss(); const m = document.createElement('div'); m.id = 'xtc-menu'; m.innerHTML = h; document.body.appendChild(m);
      m.style.left = Math.min(x, innerWidth - m.offsetWidth - 8) + 'px'; m.style.top = Math.min(y, innerHeight - m.offsetHeight - 8) + 'px';
      m.animate([{ opacity: 0, transform: 'scale(.92)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 140, easing: 'cubic-bezier(.2,.9,.3,1)' }); return m;
    };
    document.addEventListener('mousedown', e => { if (!e.target.closest || !e.target.closest('#xtc-menu')) menuOff(); }, true);
    document.addEventListener('keydown', e => { if (e.key === 'Escape') { menuOff(); popOff(); } });
    document.addEventListener('scroll', e => { if (!e.target.closest || !e.target.closest('#xtc-menu')) menuOff(); if (pop.id) popOff(); }, true);   // 只关已弹出的；滚动刚停、鼠标停在昵称上时，晚到的滚动事件不能把正要弹的取消
    const favTog = id => { const r = who(id); if (fav[id]) delete fav[id]; else fav[id] = Object.assign({}, r, { d: data[id] }); wS(KF, fav); wcss(); tip(fav[id] ? `已收藏「${cn(r)}」` : `已取消收藏「${cn(r)}」`); };
    const again1 = id => {   // 右键「刷新」/悬停没有逐条数据时：插到最前面重读这一位
      const r = who(id); if (!r.u) return '这位没有视频号，读不到';
      if (cur && cur.id === id) return ''; if (stopMsg()) return stopMsg(); if (paused()) return '读取已暂停，点「继续」后再试'; 
      queue = queue.filter(x => x.id !== id); queue.unshift(Object.assign({}, r, { force: 1 })); tClr(timer); timer = tSet(next, 600); return '';
    };
    const ctx = e => {
      const tr = e.target.closest('tr[data-id]'); if (!tr) return; e.preventDefault(); popOff();
      const id = tr.dataset.id, r = who(id), m = menuOn(e.clientX, e.clientY, `<div class="hd">${wE(cn(r))}</div><div class="it danger" data-m="block">屏蔽该达人</div><div class="it" data-m="refresh">刷新</div><div class="it" data-m="fav">${fav[id] ? '取消收藏' : '收藏'}</div>`);
      m.onclick = ev => {
        const k = ev.target.dataset.m; if (!k) return; menuOff();
        if (k === 'fav') { favTog(id); return wxDraw(); }
        if (k === 'refresh') { const x = again1(id); tip(x ? x : `正在刷新「${r.n}」…`); return wxDraw(); }
        blk[id] = { n: cn(r), ts: Date.now() }; wS(KB, blk); queue = queue.filter(x => x.id !== id);
        tr.style.transition = 'opacity .25s, transform .25s'; tr.style.opacity = '0'; tr.style.transform = 'translateX(30px)'; setTimeout(wxDraw, 260);
        tip(`已屏蔽「${cn(r)}」，可点上方「已屏蔽」按钮恢复`);
      };
    };
    const blkPanel = b => {
      const q = b.getBoundingClientRect(), ids = Object.keys(blk).sort((x, y) => blk[y].ts - blk[x].ts);
      const m = menuOn(q.left, q.bottom + 4, `<div class="hd">已屏蔽的达人（${ids.length}）</div><div class="lst">${ids.map(id => `<div class="row"><span>${wE(blk[id].n || id)}</span><a data-un="${wE(id)}">取消屏蔽</a></div>`).join('')}</div>`);
      m.onclick = e => { const id = e.target.dataset.un; if (!id) return; delete blk[id]; wS(KB, blk); menuOff(); const r = list.find(x => x.id === id); if (r && need(r) && mode === 'video') { queue.push(r); tClr(timer); timer = tSet(next, 1500); } wxDraw(); const s = host(), n = s && s.querySelector('#xtc-wx [data-a=blk]'); if (n) blkPanel(n); };
    };
    const bigEdit = (t, id) => {
      if (t.querySelector('input')) return; popOff();
      t.classList.add('edit'); t.innerHTML = `<input maxlength="12" value="${wE(big[id] || '')}" placeholder="输入标签">`; const i = t.querySelector('input'); i.focus(); i.select(); let done = false;
      const end = ok => { if (done) return; done = true; if (ok) { const v = i.value.trim(); if (v) big[id] = v; else delete big[id]; wS(KL, big); } t.classList.remove('edit'); lastSig = ''; wxDraw(); };
      i.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); end(true); } else if (e.key === 'Escape') end(false); };
      i.onblur = () => end(true);
    };
    const csvOut = () => {
      const D = r => data[r.id] && !data[r.id].no ? data[r.id] : r.d && !r.d.no ? r.d : null, L = view();
      const rows = [['带货者', '小店AppID', '粉丝区间', '类目', '我的标签', '官方视频成交区间', '近30天发布视频成交合计', '带货视频数', '已读条数', '单条中位成交', '过万视频数', '前3条占比%', '商品价位中位', '店铺1', '店铺1占比%', '店铺2', '店铺2占比%', '店铺数', '有联系方式', '认证', '近30天支付件数(全部带货方式)', '支付人数', '复购人数', '客单价区间', '粉丝画像', '条均观众数', '带货评分', '评分等级', '回复快', '可开发票']].concat(L.map(r => { const d = D(r), e = data[r.id] || r.d || {}, a = (d && d.sh[0]) || ['', ''], b = (d && d.sh[1]) || ['', '']; return [r.n, r.id, r.fans, r.cat.join(' '), big[r.id] || '', r.gmv, d ? d.s : '', d ? d.tot : r.cnt, d ? d.n : '', d ? d.med : '', d ? d.hit : '', d ? d.top3 : '', d ? d.pr : '', a[0], a[1], b[0], b[1], d ? d.ns : '', r.tel ? '是' : '', CERT[r.cert] || '', ...(e.q || ['', '', '', '']).slice(0, 4), (e.f || []).map(x => x[0] + ' ' + x[1] + '%').join('；'), r.au || '', r.sc || '', r.sl || '', r.hi ? '是' : '', r.inv ? '是' : '']; }));
      const cell = v => { let t = String(v == null ? '' : v); if (typeof v !== 'number' && /^[=+\-@\t\r]/.test(t)) t = "'" + t; return '"' + t.replace(/"/g, '""') + '"'; };
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + rows.map(x => x.map(cell).join(',')).join('\n')], { type: 'text/csv' })); a.download = `微信小店带货者_${today()}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      wcss(); tip(`已导出 ${L.length} 位`);
    };
    // 悬停昵称：最新 15 条带货视频柱状图（数据来自已经读到的明细，不另发请求）
    const pop = { id: '', el: null, m: 0, only: 0, t1: 0, t2: 0 }, METS = [['成交', 0], ['点赞', 7], ['评论', 8], ['转发', 9]];
    const dim = () => { const s = host(), b = s && s.querySelector('#xtc-wx table'); if (!b) return; b.classList.toggle('dim', !!pop.id); b.querySelectorAll('tr[data-id]').forEach(x => x.classList.toggle('cur', x.dataset.id === pop.id)); };
    const popOff = () => { clearTimeout(pop.t1); clearTimeout(pop.t2); if (!pop.id) return; pop.id = ''; if (pop.el) pop.el.remove(); pop.el = null; dim(); };
    const popSoon = () => { clearTimeout(pop.t1); clearTimeout(pop.t2); pop.t2 = setTimeout(popOff, 260); };
    const over = e => { const n = e.target.closest('.nm'); if (!n || document.getElementById('xtc-menu')) return; const id = n.closest('tr').dataset.id; clearTimeout(pop.t2); clearTimeout(pop.t1); if (pop.id !== id) pop.t1 = setTimeout(() => popOn(id), 250); };
    const out = e => { if (e.target.closest('.nm')) popSoon(); };
    document.addEventListener('mousemove', e => { if (!pop.id || !e.target.closest) return; if (e.target.closest('.nm, #xtc-pop')) { pop.gone = 0; return; } if (!pop.gone) { pop.gone = 1; popSoon(); } }, true);   // 表格重画会把鼠标底下的昵称换掉，这时移开收不到 mouseout，弹窗会一直挂着：鼠标一动发现已不在昵称/弹窗上就关
    const popOn = id => {
      if (document.getElementById('xtc-menu')) return;   // 右键菜单开着时不弹，否则表格一重画就把菜单顶掉
      wcss(); if (pop.el) pop.el.remove(); pop.id = id; pop.only = 0; pop.gone = 0;
      const el = pop.el = document.createElement('div'); el.id = 'xtc-pop'; document.body.appendChild(el);
      el.onmouseenter = () => clearTimeout(pop.t2); el.onmouseleave = popSoon;
      el.oncontextmenu = e => { e.preventDefault(); pop.only ^= 1; popFill(); };   // 和星图一样：卡片上点右键切换
      if (!vids[id] && !(data[id] && data[id].no && fresh(id))) { const x = again1(id); pop.msg = x || '正在读取这位的近30天视频，约半分钟…'; }
      else if (noImg(id) && !again1(id) && queue[0] && queue[0].id === id) queue[0].pic = 1;   // 缺商品图：先补这位
      popFill(); dim(); el.animate([{ opacity: 0, transform: 'translateX(-8px)' }, { opacity: 1, transform: 'none' }], { duration: 160, easing: 'ease-out' });
    };
    // 件数＝成交额÷标价，正好除尽才算（按分比，不四舍五入）；除不尽说明有优惠或多种规格，不猜
    const pcs = x => { const g = Math.round(x[0] * 100), p = Math.round(x[1] * 100); return g > 0 && p > 0 && g % p === 0 ? g / p : 0; };
    const popFill = () => {
      const el = pop.el; if (!el) return; const r = who(pop.id), V = vids[pop.id], all = V ? V.v : [], L = pop.only ? all.filter(x => x[0] > 0) : all, [mn, mi] = METS[pop.m], F = x => (mi ? '' : '¥') + W1(x), d = data[pop.id];
      let body = `<div class="emp">${wE(V ? '近30天没有符合条件的视频' : d && d.no ? d.no : pop.msg || '')}</div>`;
      if (L.length) {
        const a = L.map(x => x[mi]), mx = Math.max(...a, 1), p = Math.pow(10, Math.floor(Math.log10(mx))), top = [1, 2, 2.5, 4, 5, 8, 10].map(f => f * p).find(x => x >= mx), avg = a.reduce((x, y) => x + y, 0) / a.length;
        const Wd = 820, Ht = 342, l = 62, R = 78, T = 38, B = 44, cw = (Wd - l - R) / L.length, ph = Ht - T - B, yy = v => T + ph - v / top * ph;
        let g = ''; for (let i = 0; i <= 4; i++) g += `<line x1="${l}" x2="${Wd - R}" y1="${yy(top * i / 4)}" y2="${yy(top * i / 4)}" stroke="rgba(0,0,0,.08)"/><text x="${l - 8}" y="${yy(top * i / 4) + 4}" text-anchor="end" fill="rgba(0,0,0,.55)" font-size="11">${W1(top * i / 4)}</text>`;
        L.forEach((x, i) => {
          const cx = l + i * cw + cw / 2, bw = Math.min(14, cw * .45), y = yy(a[i]), t = new Date(x[5] * 1000 + 288e5).toISOString();
          g += `<g class="xb" data-i="${i}"><rect x="${cx - cw / 2}" y="${T}" width="${cw}" height="${ph + B}" fill="transparent"/><rect x="${cx - bw / 2}" y="${y}" width="${bw}" height="${Math.max(T + ph - y, 1)}" rx="1" fill="${x[0] > 0 ? '#0ab8a6' : '#c4c9ce'}"/><text x="${cx}" y="${y - 5}" text-anchor="middle" fill="rgba(0,0,0,.9)" font-size="11">${W1(a[i])}</text>${!mi && pcs(x) ? `<text class="pc" x="${cx}" y="${y - 19}" text-anchor="middle" fill="#576b95" font-size="11">${W1(pcs(x))}件</text>` : ''}<text x="${cx}" y="${Ht - B + 16}" text-anchor="middle" fill="rgba(0,0,0,.55)" font-size="10">${x[5] ? t.slice(5, 10) : ''}</text><text x="${cx}" y="${Ht - B + 29}" text-anchor="middle" fill="rgba(0,0,0,.55)" font-size="10">${x[5] ? t.slice(11, 16) : ''}</text></g>`;
        });
        g += `<line x1="${l}" x2="${Wd - R}" y1="${yy(avg)}" y2="${yy(avg)}" stroke="#0ab8a6" stroke-dasharray="3 3"/><text x="${Wd - R + 4}" y="${yy(avg) + 4}" fill="#0ab8a6" font-size="11">均值${W1(avg)}</text>`;
        body = `<div class="sum"><b>结果概览</b>　最新${L.length}条视频中最低${mn} <b>${F(Math.min(...a))}</b>　最高${mn} <b>${F(Math.max(...a))}</b>　${mn}均值为 <b>${F(avg)}</b></div><div class="lab">${mn}<i style="background:#0ab8a6"></i>有成交<i style="background:#c4c9ce"></i>没有成交${mi ? '' : '<span style="margin-left:14px" title="除不尽说明有优惠或多种规格，算不准，所以不标">件数＝成交额÷标价，除不尽的不标</span>'}</div><svg viewBox="0 0 ${Wd} ${Ht}" width="100%" style="display:block">${g}</svg><div class="tp"></div>`;
      }
      const fd = d || r.d, fans = fd && fd.f ? `<div class="fan">粉丝画像　${fd.f.length ? fd.f.map(x => `<span>${wE(x[0])} <b>${x[1]}%</b></span>`).join('') : '官方显示没有足够的粉丝数据'}${fd.q && fd.q[3] ? `<span>达人近30天客单价 <b>${wE(fd.q[3])}</b></span>` : ''}</div>` : '';
      el.innerHTML = `<div class="hd"><b>${wE(cn(r))} · 近30天最新${all.length || 15}条带货视频</b><span class="seg" title="在卡片上点鼠标右键可切换"><span data-s="0" class="${pop.only ? '' : 'on'}">全部</span><span data-s="1" class="${pop.only ? 'on' : ''}">只看有成交</span></span></div><div class="met">${METS.map((x, i) => `<span data-k="${i}" class="${i === pop.m ? 'on' : ''}">${x[0]}</span>`).join('')}</div>${fans}${body}`;
      el.onclick = e => { const q = e.target.dataset; if (q.k) { pop.m = +q.k; popFill(); } else if (q.s) { pop.only = +q.s; popFill(); } else { const b = e.target.closest('.xb'), x = b && L[b.dataset.i]; if (x && /^https:\/\/weixin\.qq\.com\//.test(x[6])) PW.open(x[6], '_blank', 'noopener'); } };
      const tpE = el.querySelector('.tp'), sv = el.querySelector('svg');
      if (sv) el.querySelectorAll('.xb').forEach(b => { b.onmouseenter = () => {
        const x = L[b.dataset.i]; el.querySelectorAll('.xb.on').forEach(y => y.classList.remove('on')); b.classList.add('on'); sv.classList.add('sel');
        tpE.innerHTML = `<div class="gc">${x[10] ? `<img referrerpolicy="no-referrer" src="https://wst.wxapp.tc.qq.com/${wE(x[10])}?imageView2/1/w/160/h/160/q/70" onerror="this.remove()">` : ''}<div><div class="gn">${wE(x[3] ? gName(x[3]) : '（没挂商品）')}</div><div class="pr">${x[1] ? `<b>¥${x[1]}</b>` : ''}<span class="g">${wE(x[2] || '')}</span>${!x[3] ? '' : pcs(x) || !x[0] ? `<em>卖了 ${W1(pcs(x))} 件</em>` : '<em class="g">件数算不准</em>'}</div></div></div><div class="cj">本条视频成交 <b>¥${W1(x[0])}</b></div><div class="vb"><div class="vt">${wE(x[4] || '（这条视频没有文字标题）')}</div><div class="vf">${/^https:/.test(r.img) ? `<img referrerpolicy="no-referrer" src="${wE(r.img)}" onerror="this.remove()">` : ''}<span class="vn">${wE(cn(r))}</span>${[['M7 10v11H3V10zM7 10l4-8c2 0 3 1.3 3 3l-1 4h6a2 2 0 0 1 2 2.3l-1.3 7.7a2 2 0 0 1-2 2H7', 7, '点赞'], ['M14 4l8 7-8 7v-4C8 14 4.5 16 2 20c.5-6 4-11 12-12z', 9, '转发'], ['M3 4h18v13h-9l-4 4v-4H3z', 8, '评论']].map(y => `<span class="vi" data-n="${y[2]}"><svg viewBox="0 0 24 24"><path d="${y[0]}"/></svg>${W1(x[y[1]])}</span>`).join('')}</div></div>${x[6] ? '<div class="g">点击柱子打开这条视频</div>' : ''}`; tpE.style.display = 'block';
        const q = el.getBoundingClientRect(), c = b.children[1].getBoundingClientRect(), z = sv.getBoundingClientRect(), rt = c.left + c.width / 2 < z.left + z.width / 2;
        tpE.style.left = (rt ? c.right + 12 : c.left - 312) - q.left + 'px'; tpE.style.top = z.top - q.top + 20 + 'px';   // 放在柱子旁边的图表空白处，不压住上面的概览和选项
      }; });
      if (sv) sv.onmouseleave = () => { sv.classList.remove('sel'); el.querySelectorAll('.xb.on').forEach(y => y.classList.remove('on')); tpE.style.display = 'none'; };
      const s = host(), tr = s && [...s.querySelectorAll('#xtc-wx tr[data-id]')].find(x => x.dataset.id === pop.id), n = tr && tr.querySelector('.nm').getBoundingClientRect();
      if (n) { el.style.left = Math.max(8, Math.min(n.right + 14, innerWidth - el.offsetWidth - 8)) + 'px'; el.style.top = Math.max(8, Math.min(n.top + n.height / 2 - el.offsetHeight / 2, innerHeight - el.offsetHeight - 8)) + 'px'; }
    };
    const click = e => {
      const t = e.target, b = t.closest('button'), tr = t.closest('tr[data-id]');
      if (b && b.dataset.f) flt = b.dataset.f;
      else if (b && b.dataset.o) { const h = offThs(host()).find(x => txt(x) === b.dataset.o); if (!h) return;
        const go = () => { const x = offThs(host()).find(y => txt(y) === b.dataset.o); if (x) x.querySelector('.weui-desktop-table__sort-icon').click(); };
        again = ord[0] && ordN === b.dataset.o && ord[1] === 0 ? null : go; ordN = b.dataset.o; go(); return;   // 官方是 低→高、高→低、取消 三连，第一下没用：自动补第二下；已是高→低时再点＝取消
      }
      else if (b && b.dataset.a === 'off') { localStorage.setItem(KM, localStorage.getItem(KM) === '1' ? '0' : '1'); next(); }
      else if (b && b.dataset.a === 'pause') { if (wJ(KE, '')) { localStorage.removeItem(KE); failRun = 0; wS(KP, 0); } else wS(KP, paused() ? 0 : 1); next(); }
      else if (b && b.dataset.a === 'swap') swap();
      else if (b && b.dataset.a === 'csv') return csvOut();
      else if (b && b.dataset.a === 'sync') return syPanel(b);
      else if (b && b.dataset.a === 'blk') return blkPanel(b);
      else if (t.dataset && t.dataset.c === 'zero') { hide0 = t.checked; wS(KZ, hide0 ? 1 : 0); }
      else if (t.dataset && t.dataset.c === 'plat') { hideP = t.checked; wS(KT, hideP ? 1 : 0); }
      else if (tr && t.classList.contains('big')) return bigEdit(t, tr.dataset.id);
      else if (tr && t.classList.contains('sr')) favTog(tr.dataset.id);
      else if (tr && (t.classList.contains('lk') || t.classList.contains('nm'))) return openRow(tr.dataset.id);
      else return;
      wxDraw();
    };
    const ago = t => { const m = Math.floor((Date.now() - t) / 6e4); return m < 1 ? '刚刚' : m < 60 ? m + ' 分钟前' : m < 1440 ? Math.floor(m / 60) + ' 小时前' : Math.floor(m / 1440) + ' 天前'; };
    // 微信这页是服务器先出好静态内容、再由页面脚本接管。接管完成前插东西会让它内部报错，翻页栏跟着消失，所以必须等
    let rdy = null; const ready = s => { const m = s.querySelector('.talent-table'); if (rdy === m) return true; if (!ctl()) return false; rdy = m; return true; };
    const wxDraw = () => {
      const s = host(); if (!s || !ready(s)) return;
      const box = s.querySelector('.talent-table'); let el = s.querySelector('#xtc-wx');
      if (!s.querySelector('#xtc-wx-css')) { const c = document.createElement('style'); c.id = 'xtc-wx-css'; c.textContent = CSS; s.insertBefore(c, s.firstChild); }
      const show = mode === 'video' && list.length > 0 && (back || /^(video|all)?$/.test(tabNow() || '')), off = localStorage.getItem(KM) === '1';
      box.classList.toggle('xw-on', show && !off);
      if (!show) { if (el) el.remove(); lastSig = ''; return; }
      if (!el || el.parentNode !== box) { if (el) el.remove(); el = document.createElement('div'); el.id = 'xtc-wx'; el.addEventListener('click', click); el.addEventListener('contextmenu', ctx); el.addEventListener('mouseover', over); el.addEventListener('mouseout', out); box.insertBefore(el, box.firstChild); lastSig = ''; }
      const left = queue.filter(r => !r.pic && (r.force || !fresh(r.id))).length + (cur && !cur.pic && list.some(r => r.id === cur.id) ? 1 : 0), more = rest().filter(r => !list.some(x => x.id === r.id)).length, pn = pics().length, stop = stopMsg(), hold = wJ(KE, '') || paused();
      const st = stop ? stop + (more ? `，翻过的页还有 ${more} 位在排队` : '') : left ? `${paused() ? '已暂停' : '正在读取精确成交'}，本页还剩 ${left} 位${more ? `，翻过的页还有 ${more} 位在排队` : ''}`
        : !more && pn ? `本页已读完，${paused() ? `已暂停，还有 ${pn} 位缺商品图` : used() >= WX_REST && !(cur && cur.pic) ? `还有 ${pn} 位的商品图明天接着补` : `正在补商品图，还剩 ${pn} 位`}` : !more ? '本页已读完' : paused() ? `已暂停，翻过的页还有 ${more} 位在排队` : used() >= WX_REST ? `本页已读完，翻过的页还有 ${more} 位明天接着读` : `本页已读完，正在补读翻过的页，还剩 ${more} 位`;
      extGet();
      const h = off ? `<div class="bar"><button class="pri" data-a="off">切到商家视角</button></div>`
        : `<div class="bar"><button data-a="off">切回微信原列表</button><label><input type="checkbox" data-c="zero" ${hide0 ? 'checked' : ''}> 隐藏近30天视频 0 成交</label><label title="近30天视频成交里，携程、美团、同程、飞猪、去哪儿、途牛的店合计占八成以上的达人；还没读到明细的不会被隐藏"><input type="checkbox" data-c="plat" ${hideP ? 'checked' : ''}> 隐藏主要带平台店的达人</label><button data-a="csv">导出 CSV</button><button data-a="sync" title="${wE(sySt && sySt !== 'ok' ? sySt : '收藏、标签、屏蔽、已读数据在几台电脑之间互通，每天的读取额度合并计算')}">${syLabel()}</button>${keep ? `<button data-a="swap" title="微信每次刷新都会随机推荐另一批人。现在保留的是你刷新前那批，点这里换成新的">保留了刷新前的名单（${ago(at)}）· 换一批</button>` : ''}${Object.keys(blk).length ? `<button data-a="blk">已屏蔽 ${Object.keys(blk).length} 人</button>` : ''}<span class="st" title="切到别的标签页也会继续读；翻过的页自动排队，正在看的这页优先。每天读到 ${WX_REST} 位后先不补旧页，剩下的留给你新打开的页">${newVer ? `<a class="upd" href="${WX_UPD}" target="_blank">有新版 v${newVer}，点此更新</a>　` : ''}${wE(st)} · 今日已读 ${used()}/${WX_DAY}</span>${left || more || hold ? `<button data-a="pause">${hold ? '继续' : '暂停'}</button>` : ''}</div>`
        + `<div class="bar">${FL.map(([k, t]) => `<button data-f="${k}" class="${flt === k ? 'on' : ''}">${t}</button>`).join('')}<span style="color:rgba(0,0,0,.3);font-size:12px">只筛当前这一页</span></div>`
        + `<div class="scr"><table><tr><th>带货者${ordOf(1) ? '<div class="t2">' + thB(1, '粉丝数') + '</div>' : ''}</th><th>${thB(9, '近30天视频成交')}${thX('s')}</th><th>近30天销量${thX('qty')}</th><th>${thB(7, '带货视频')}${thX('n')}</th><th>单条中位成交</th><th>过万视频</th><th>前3条占比</th><th>商品价位</th><th>给谁带货（成交占比）</th><th>操作</th></tr>${view().map(line).join('') || '<tr><td colspan="10" class="w">没有符合的带货者</td></tr>'}</table></div>`;
      if (h !== lastSig && !el.querySelector('.big.edit')) { lastSig = h; el.innerHTML = h; dim(); }   // 正在改标签时不重画
    };
    setInterval(wxDraw, 1000);   // 单页应用切路由、页面重画后把表补回来（内容没变不动 DOM）
    PW.__xtcWx = { state: () => ({ mode, n: list.length, q: queue.length, cur: cur && cur.n, stop: stopMsg(), line: rest().length, used: used(), done: list.filter(r => fresh(r.id)).length }), calc };
    return;
  }
  // ---------- 微信小店 结束
  // ---------- v3.53 抖音精选联盟（百应）达人广场：手机排版（官方只有电脑版布局，手机上左菜单占半屏、内容挤出屏外）----------
  // 只在手机、只在达人广场 /servicehall/daren-square 和达人主页 /servicehall/daren-profile 生效；星图/花火的功能都不在百应上跑。左菜单收进「☰」抽屉，去掉 1280/1024/1184 最小宽度，
  // 表格保留左侧达人信息列、数据列左右滑；顺手关掉「建议用 PC 访问」弹窗。样式按 html.xtc-by 作用域，离开达人广场即撤掉
  if (/(^|\.)buyin\.jinritemai\.com$/.test(location.hostname)) {
    const mob = (/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) || matchMedia('(pointer:coarse)').matches) && Math.min(screen.width, screen.height) < 820;
    // ---------- v3.96 抖音·百应 达人广场：商家视角（电脑版）----------
    // 本段由 tools/xingtu/byshop/build.py 生成：读取队列、额度、右键菜单、收藏标签、弹窗框架、备份、样式都取自微信版源码 wxshop/wx.js 的「共用」段，改那边两个平台一起更新；这里只写百应自己的部分
    // 列表只旁听页面自己的 search_feed_author，不另发请求。逐条视频点了「读取」才读：隐藏小窗打开这位的官方详情页，由页面自己请求；每天最多 WX_DAY 位、同一时间只读一位、读完隔 3 秒（v3.108 用户要求悬停直接读，原来隔 12 秒），平台一报错立即停
    // 官方只给成交区间，这里原样显示区间，不折算、不求均值
    if (!mob) {
      const wName = String(PW.name || ''), WORKER = wName.startsWith('xtc-bp-worker|');
      if (!WORKER && PW.top !== PW) return;
      const WX_DAY = 20, WX_GAP = 3000, WX_TTL = 6048e5, WX_KEEP = 1500, WX_REST = 20, WX_LINE = 60;
      const wJ = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
      const wS = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
      const wE = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
      // 旁听 XHR / fetch：只读响应，不改请求。on(网址, 请求参数) 在发出时调用，返回的函数在收到结果时调用
      const hook = (want, on) => {
        const X = PW.XMLHttpRequest.prototype, o = X.open, s = X.send, F = PW.fetch, arg = (u, b) => { let q = {}; try { q = Object.fromEntries(new URL(u, location.href).searchParams); } catch (e) {} try { if (typeof b === 'string') Object.assign(q, JSON.parse(b)); } catch (e) {} return q; };
        X.open = function (m, u) { this.__xtu = String(u); return o.apply(this, arguments); };
        X.send = function (b) {
          const u = this.__xtu || '';
          if (want.test(u)) { const f = on(u, arg(u, b)); if (f) this.addEventListener('loadend', () => { let j = null; try { j = typeof this.response === 'object' && this.response ? this.response : JSON.parse(this.responseText); } catch (e) {} f(j); }); }
          return s.apply(this, arguments);
        };
        PW.fetch = function (r, i) {
          const p = F.apply(this, arguments), u = String(r && r.url || r);
          if (want.test(u)) { const f = on(u, arg(u, i && i.body)); if (f) p.then(x => x.clone().json()).then(f, () => f(null)); }
          return p;
        };
      };
      const txt = e => (e.textContent || '').trim();
      // 标签页切到后台后，浏览器会把 setTimeout 压到最慢 1 分钟一次；Worker 里的计时不受影响。两边同时计时，谁先到算谁的
      const tq = {}; let tn = 0, tw = null; const tHit = id => { const f = tq[id]; if (f) { delete tq[id]; f(); } };
      try { const u = URL.createObjectURL(new Blob(['onmessage=e=>setTimeout(()=>postMessage(e.data[0]),e.data[1])'])); tw = new PW.Worker(u); tw.onmessage = e => tHit(e.data); tw.onerror = () => { tw = null; }; } catch (e) {}
      const tSet = (f, ms) => { const id = ++tn; tq[id] = f; setTimeout(() => tHit(id), ms); if (tw) tw.postMessage([id, ms]); return id; }, tClr = id => { delete tq[id]; };
      const nap = ms => new Promise(r => tSet(r, ms));
      // ---- 达人详情页：打开时页面自己会请求这三份（逐条视频、资料、粉丝画像），原样收下 ----
      const PROF = /homePage\/(author\/profile|overview\/(history_content|fans_portrait))/;
      const gather = () => {
        const g = { vids: {}, ext: {}, id: '', seen: 0, prof: 0, port: 0, bad: '' };
        g.on = (u, q) => j => {
          const h = /history_content/.test(u);
          if (h && (+q.content_type !== 3 || +q.sort_type !== 1 || (q.date_type && q.date_type !== '30d') || String(q.is_only_ecom) === 'true')) return;
          if (!j || j.code !== 0) { if (j && (h || j.code === 11001)) { g.bad = j.msg || '异常 ' + j.code; g.seen++; } else if (/profile/.test(u)) g.prof = 1; else if (/portrait/.test(u)) g.port = 1; return; }
          const d = j.data || {};
          if (h) {
            for (const c of d.content_list || []) {
              const p = (c.related_product_list || {}).list || [], t = Date.parse(c.date_create + 'T00:00:00+08:00') / 1000 || 0, k = Number(BigInt(c.item_id || 0) >> 32n);
              g.vids[c.item_id] = [+c.sales_low || 0, +String((p[0] || {}).real_price_string || '').replace(/,/g, '') || 0, '', (p[0] || {}).title || '', String(c.title || '').slice(0, 90), t + Math.max(0, Math.min(86399, k - t)), String(c.item_id), +c.like_sum || 0, +c.comment_sum || 0, +c.reshare_sum || 0, (p[0] || {}).img || '', +c.sales_high || 0, +c.sales_low_settle || 0, +c.viewer || 0, +c.duration || 0, +c.sales_high_settle || 0, p.length, +c.sale_status || 0];   // 前 11 项的位置和微信版一样；第 6 项里的时分只用来给同一天的视频排先后，不显示
            }
            g.seen++;
          } else if (/profile/.test(u)) {
            g.prof = 1; g.id = String(d.account_douyin || ''); const b = d.binding_shop_info || {};
            Object.assign(g.ext, { ag: d.agency || '', co: b.company_name || '', nt: String(d.introduction || '').slice(0, 200), hp: /^https:\/\/www\.douyin\.com\//.test(d.web_homepage_url) ? d.web_homepage_url : '' });
          } else {
            g.port = 1; const pc = x => Math.round((+x || 0) * 100), one = k => d[k] && d[k].desc ? [[String(d[k].desc).replace(/^.*?：/, ''), pc(d[k].ratio)]] : [], top = k => ((d[k] || {}).details || []).filter(x => x.name !== '其他').sort((a, b) => b.ratio - a.ratio)[0], b = top('buying_preference'), c = top('consumption_level');
            g.ext.f = [...one('gender'), ...one('age'), ...one('city'), ...one('crowd'), ...(b ? [['爱买 ' + b.name, pc(b.ratio)]] : []), ...(c ? [['客单价 ' + c.name + '元', pc(c.ratio)]] : [])];
          }
        };
        return g;
      };
      if (WORKER) {   // 隐藏小窗：收完交回外层
        const g = gather(), id = wName.slice(14); hook(PROF, g.on);
        (async () => {
          const wait = async (f, ms) => { for (const t = Date.now(); Date.now() - t < ms;) { if (f()) return true; await nap(200); } return false; };
          const err = await wait(() => g.seen, 40000) ? '' : 'noresp'; if (!err && !g.bad) await wait(() => g.prof && g.port, 5000), await nap(800);
          PW.parent.postMessage({ xtcBp: 1, id, vids: Object.values(g.vids), ext: g.ext, total: Object.keys(g.vids).length, bad: g.bad, err }, location.origin);
        })();
        return;
      }

      const K = 'xtcols_bp_v1', KF = 'xtcols_bp_fav', KD = 'xtcols_bp_day', KM = 'xtcols_bp_off', KP = 'xtcols_bp_pause', KV = 'xtcols_bp_vids', KB = 'xtcols_bp_block', KL = 'xtcols_bp_big', KZ = 'xtcols_bp_hide0', KS = 'xtcols_bp_last', KQ = 'xtcols_bp_line', KE = 'xtcols_bp_stop', KW = 'xtcols_bp_front', KG = 'xtcols_bp_gh', KO = 'xtcols_bp_others', KN = 'xtcols_bp_goods', ME = Math.random().toString(36).slice(2);
      let data = wJ(K, {}), fav = wJ(KF, {}), vids = {}, blk = wJ(KB, {}), big = wJ(KL, {}), hide0 = wJ(KZ, 0) === 1, list = [], mode = 0, flt = 'all', queue = [], cur = null, frame = null, timer = 0, guard = 0, asking = false, free = null, lastSig = '', goods = wJ(KN, {});
      PW.addEventListener('storage', e => { if (e.key === KN) { goods = wJ(KN, {}); if (pop.el && pop.id) popFill(); } });   // 详情页一般开在另一个标签页，那边记下商品后这边跟着更新
      const vdb = new Promise(ok => { try { const q = indexedDB.open(KV, 1); q.onupgradeneeded = () => q.result.createObjectStore('v'); q.onsuccess = () => ok(q.result); q.onerror = () => ok(null); } catch (e) { ok(null); } });
      const vPut = id => vdb.then(b => { try { b.transaction('v', 'readwrite').objectStore('v').put(vids[id], id); } catch (e) {} });
      vdb.then(b => {
        if (!b) return; const t = b.transaction('v', 'readwrite'), o = t.objectStore('v');
        for (const [k, v] of Object.entries(vids)) o.put(v, k);   // 旧版存在 localStorage 的搬过来，搬成了才删旧的
        o.openCursor().onsuccess = e => { const c = e.target.result; if (!c) return; if (Date.now() - c.value.t > 2592e6) c.delete(); else if (!vids[c.key]) vids[c.key] = c.value; c.continue(); };
        t.oncomplete = () => { localStorage.removeItem(KV); tClr(timer); timer = tSet(next, 1500); };   // 明细到齐了才知道谁缺商品图
      });
      const today = () => new Date(Date.now() + 288e5).toISOString().slice(0, 10);   // 北京时间
      const own = () => { const d = wJ(KD, {}); return d.d === today() ? d.n : 0; }, othS = k => localStorage.getItem(KG) ? wJ(KO, []).reduce((a, q) => a + (q.d === today() ? Math.max(+q[k] || 0, +q.n || 0) : 0), 0) : 0;
      const used = () => own() + othS('n'), othR = () => othS('r');   // 今日已读＝几台电脑合计
      const med = a => { const b = [...a].sort((x, y) => x - y), m = b.length >> 1; return !b.length ? 0 : b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
      const d30 = () => -1, grant = async () => true, ahead = () => false, noImg = () => false, pics = () => [], need = () => false;   // 百应点了才读：没有自动排队、补图这些
      const calc = v => { const s = v.filter(x => x[11] > 0), t = s.sort((a, b) => b[11] - a[11] || b[0] - a[0])[0]; return { t: Date.now(), n: v.length, so: s.length, lo: t ? t[0] : 0, hi: t ? t[11] : 0, au: v.some(x => x[17] === 1) ? 1 : 0 }; };   // so 有成交的条数；lo/hi 最高一条的官方区间
      const save = () => {
        sync();
        const e = Object.entries(data); if (e.length > WX_KEEP) data = Object.fromEntries(e.sort((a, b) => b[1].t - a[1].t).slice(0, WX_KEEP));
        if (!wS(K, data)) { data = Object.fromEntries(Object.entries(data).sort((a, b) => b[1].t - a[1].t).slice(0, 300)); wS(K, data); }
      };
      const m4 = s => s ? [+s.sale_status || 0, +s.sale_low || 0, +s.sale_high || 0, +s.sale_value || 0] : [2, 0, 0, 0];
      const more1 = a => {   // 列表里自带、弹窗直接显示的，不占额度
        const l = (a.latest_content || {}).latest_video || {}, w = a.author_window || {};
        return { ts: m4((a.sale_info || {}).total_sales_settle), lt: l.date_create || l.title ? [String(l.title || '').slice(0, 90), l.date_create || '', l.preview_pic || ''] : 0, vpay: m4((a.sale_info || {}).video_total_sales), wo: [w.status === undefined ? 2 : +w.status, +w.order_low || 0, +w.order_high || 0], wp: +w.product_num || 0, kd: (a.author_sale || {}).main_sale_type || '' };
      };
      const row = a => {
        const b = a.author_base || {}, t = a.author_tag || {}, v = a.author_video || {}, s = a.sale_info || {}, why = (t.author_rec_reasons || []).map(r => r && r.reason).filter(Boolean);
        return { id: String(b.aweme_id || b.uid), u: b.uid || '', n: b.nickname || '', img: b.avatar || '', im2: b.avatar_big || '', lv: +b.author_level || 0, fans: +b.fans_num || 0, city: b.city || '', cat: t.main_cate || [], tg: why.filter(x => x !== '潜力合作'), hi: why.includes('回复率高') ? 1 : 0, tel: why.includes('有联系方式') ? 1 : 0, dh: t.dark_horse ? 1 : 0, crm: (a.author_crm || {}).is_join ? 1 : 0,
          vs: m4(s.video_total_sales_settle), lvs: m4(s.live_total_sales_settle), its: m4(s.image_text_total_sales_settle), wds: m4(s.window_total_sales_settle), one: [+v.video_sale_status_settle || 0, +v.video_sale_low_settle || 0, +v.video_sale_high_settle || 0, 0], gpm: [+v.gpm_status_settle || 0, +v.gpm_low_settle || 0, +v.gpm_high_settle || 0, 0], pl: +v.watching_times || 0, pm: +v.play_median || 0, vn: +v.all_video_num_30d || 0, ...more1(a) };
      };
      const cn = r => r.n;
      const hollow = r => { const d = data[r.id]; if (d && !d.no && !d.n && +r.vn > 0) { data[r.id] = Object.assign({}, d, { no: '没读到明细（官方返回空），1 小时后可重试' }); delete vids[r.id]; } };
      const fresh = id => data[id] && Date.now() - data[id].t < (/^没读到/.test(data[id].no) ? 36e5 : WX_TTL);
      const paused = () => wJ(KP, 0) === 1;
      const stopMsg = () => wJ(KE, '') || (ahead() ? '北京时间过零点后自动继续读取' : '') || (used() >= WX_DAY ? `今天已读满 ${WX_DAY} 位，明天继续` : '');
      // 翻过去但没读完的人：存本机排队，最近翻过的排前面；7 天没轮到就算了
      const rest = () => wJ(KQ, []).filter(r => need(r) && Date.now() - r.at < 6048e5);
      const setQ = L => {
        if (!back) { const has = new Set(L.map(r => r.id)), a = queue.filter(r => need(r) && !has.has(r.id)).map(r => ({ id: r.id, u: r.u, n: r.n, gmv: r.gmv, cnt: r.cnt, at: Date.now() })); if (a.length) { a.forEach(r => has.add(r.id)); wS(KQ, [...a, ...rest().filter(r => !has.has(r.id))].slice(0, WX_LINE)); } }
        queue = L;
      };
      const sync = () => { const o = wJ(K, {}), got = []; for (const id in o) if (!data[id] || o[id].t > data[id].t) { data[id] = o[id]; got.push(id); } return got; };   // 收下别的标签页读到的
      const trim = () => { while (queue.length && (queue[0].pic ? !noImg(queue[0].id) : fresh(queue[0].id) && !queue[0].force)) queue.shift(); return queue.length; };
      const can = () => !back && !cur && !stopMsg() && !paused() && localStorage.getItem(KM) !== '1' && !!(trim() || used() < WX_REST && (rest().length || pics().length));
      const next = () => {
        tClr(timer);
        if (cur || asking || back) return;
        if (!can()) { if (used() >= WX_REST || ahead()) timer = tSet(next, ahead() ? 6e4 : 6e5); return; }   // 额度用完：过了零点自己接着读
        asking = true; if (!document.hidden && queue.length) wS(KW, [ME, Date.now()]);
        navigator.locks.request('xtcols_bp_read', async () => {   // 排队拿锁：开几个标签页，同一时间也只有一位在读
          asking = false; sync(); if (!can()) return wxDraw();
          const w = wJ(KW, []), front = w[0] && w[0] !== ME && Date.now() - w[1] < 9e4;
          if (document.hidden && front) { timer = tSet(next, 15000); return; }   // 用户正看着另一个标签页，那一页还没读完：让它先读
          if (!document.hidden && queue.length) wS(KW, [ME, Date.now()]); else if (w[0] === ME) localStorage.removeItem(KW);
          if (!await grant()) { wxDraw(); if (!stopMsg()) timer = tSet(next, 6e4); return; } if (!can()) return wxDraw();
          start(queue.length ? queue.shift() : rest()[0] || Object.assign({}, pics()[0], { pic: 1 }));
          return new Promise(r => { free = r; });
        }).catch(() => { asking = false; });
      };
      const start = r => {
        cur = r; wS(KD, { d: today(), n: own() + 1 });
        if (frame) frame.remove();
        frame = document.createElement('iframe'); frame.name = 'xtc-bp-worker|' + cur.id; frame.tabIndex = -1; frame.setAttribute('aria-hidden', 'true');
        frame.style.cssText = 'position:fixed;left:-3000px;top:0;width:1400px;height:900px;border:0;visibility:visible;pointer-events:none';
        frame.src = `/dashboard/servicehall/daren-profile?uid=${encodeURIComponent(cur.u)}&enter_from=1&scene=1&author_type=1`;
        document.body.appendChild(frame); wxDraw();
        guard = tSet(() => finish({ id: r.id, err: 'timeout' }), 240000);
      };
      let failRun = 0;
      const finish = m => {
        if (!cur || m.id !== cur.id) return;
        tClr(guard); if (frame) { frame.remove(); frame = null; }
        const r0 = cur, id = cur.id, un = free; cur = free = null; tSet(un, WX_GAP);   // 隔 3 秒才放锁，别的标签页也得等
        { const q = wJ(KQ, []), l = q.filter(x => x.id !== id); if (l.length < q.length) wS(KQ, l); }
        if (m.bad && !/未绑定/.test(m.bad)) wS(KE, '百应提示：' + m.bad + '，已停止读取');
        else if (r0.pic && vids[id] && (m.bad || m.err || !m.vids.length)) { vids[id].im = 2; if (!m.bad && ++failRun >= 3) wS(KE, '连续 3 位没读到，已停止'); }   // 补图没读成：原来的成交数据照留
        else if (m.bad) data[id] = Object.assign({ t: Date.now(), no: '没有视频明细' }, m.ext || {}, { qn: d30((m.ext || {}).q) });
        else if (m.err) { data[id] = { t: Date.now(), no: '没读到，1 小时后可重试' }; if (++failRun >= 3) wS(KE, '连续 3 位没读到，已停止'); }
        else { failRun = 0; data[id] = Object.assign(calc(m.vids, m.total), m.ext || {}); data[id].qn = d30(data[id].q);
          vids[id] = { t: Date.now(), im: 2, v: [...m.vids].sort((a, b) => b[5] - a[5]).slice(0, 24).reverse() };   // 最新 24 条，旧→新
          if (fav[id]) { fav[id].d = data[id]; wS(KF, fav); } }
        hollow(r0); if (vids[id]) vPut(id); save(); wxDraw(); if (pop.id === id) { popFill(); const h = pop.el && pop.el.querySelector('.xb:hover'); if (h) h.onmouseenter(); } next();
      };
      PW.addEventListener('message', e => { if (e.origin === location.origin && e.data && e.data.xtcBp && frame && e.source === frame.contentWindow) finish(e.data); });
      document.addEventListener('visibilitychange', () => { if (!document.hidden) next(); });
      PW.addEventListener('storage', e => {   // 别的标签页改了什么，这边跟着更新，免得互相盖掉
        if (e.key === KF) fav = wJ(KF, {}); else if (e.key === KB) blk = wJ(KB, {}); else if (e.key === KL) big = wJ(KL, {});
        else if (e.key === K) { const g = sync(); if (g.length) tSet(() => vdb.then(b => { if (b) for (const id of g) b.transaction('v').objectStore('v').get(id).onsuccess = x => { if (x.target.result) vids[id] = x.target.result; }; }), 800); }
        else if (e.key === KP || e.key === KE || e.key === KM) { failRun = 0; next(); }
      });
      // 用户自己点开详情页时，页面请求的数据也收下（同样算一次今日已读）
      {
        let g = null, path = '', tm = 0;
        const put = () => {
          const x = g; if (!x) return; if (x.bad) { wS(KE, '百应提示：' + x.bad + '，已停止读取'); return; } if (!x.seen || !x.id) return;
          const v = Object.values(x.vids), old = vids[x.id]; if (!v.length) return;
          sync(); if (!x.cnt) { x.cnt = 1; wS(KD, { d: today(), n: own() + 1 }); }
          data[x.id] = Object.assign(calc([...v]), x.ext); vids[x.id] = { t: Date.now(), im: 2, v: v.sort((a, b) => b[5] - a[5]).slice(0, 24).reverse() };
          if (fav[x.id]) { fav[x.id].d = data[x.id]; wS(KF, fav); } vPut(x.id); save();
        };
        // v3.108 用户自己点「带货分析」时，页面请求的商品和销量也记下（脚本不点这个页签）。只记近30天、第 1 页、没加筛选的默认排序；每位留成交最高的 8 个，最多留 150 位
        const gput = (me, v, n) => { if (me !== g) return; if (!me.id) { if (!n) setTimeout(() => gput(me, v, 1), 3000); return; } goods = wJ(KN, {}); goods[me.id] = Object.assign(goods[me.id] || {}, v, { t: Date.now() }); const ks = Object.keys(goods); if (ks.length > 150) ks.sort((a, b) => goods[a].t - goods[b].t).slice(0, ks.length - 150).forEach(k => delete goods[k]); wS(KN, goods); };
        const gsale = (u, q, me) => j => {
          const d = j && j.code === 0 && j.data; if (!d) return;
          if (/sale_analysis\/overview/.test(u)) { const k = d.key_data; if (q.range === '30d' && k) gput(me, { n: +k.promotion_sum || 0, s: +k.cooperate_shop_num || 0 }); return; }
          if (q.date_type !== '30d' || +q.page !== 1 || q.indus_cat || q.brand || q.match_type || +q.sort_type || (q.room_id && q.room_id !== '0') || !Array.isArray(d.product_info)) return;
          gput(me, { tot: +d.total || d.product_info.length, p: d.product_info.slice(0, 8).map(x => { const i = x.good_info || {}; return [String(i.title || '').slice(0, 80), String(i.img || ''), +i.cur_price || 0, +x.goods_sale_low || 0, +x.goods_sale_high || 0, +x.goods_sale_status || 0, +x.goods_sales_volume_low || 0, +x.goods_sales_volume_high || 0, +x.goods_sales_volume_status || 0, +x.related_video_num || 0, String((x.shop_info || {}).name || '').slice(0, 30)]; }) });
        };
        hook(/search_feed_author|homePage\/(author\/profile|overview\/(history_content|fans_portrait)|sale_analysis\/(overview|sale_product_list))/, (u, q) => {
          if (/search_feed_author/.test(u)) return feed(q);
          if (!/daren-profile/.test(location.pathname)) return null;
          if (path !== location.search) { path = location.search; g = gather(); }
          if (/sale_analysis/.test(u)) return gsale(u, q, g);
          const me = g, f = me.on(u, q); return j => { f(j); if (me !== g) return; clearTimeout(tm); tm = setTimeout(put, 2500); };
        });
      }

      // ---- 列表：跟着页面自己的请求走。第 1 页是新名单，后面的页往下接；换了条件之后才到的旧结果丢掉 ----
      let gen = 0, busy = 0, more = false, err = '', nat = 0, natSig = '', lsig = '', lastQ = {}, keep = null, back = true, at = 0, lastS = '', lastK = '', lmAt = 0, auto = 0;
      const sigOf = q => JSON.stringify(Object.keys(q).filter(k => !/^(page|refresh|search_id|page_size|size|ewid)$/.test(k) && !/token|bogus|^_|verify|^fp$|^msToken$/i.test(k)).sort().map(k => [k, q[k]]));
      const add = L => { const by = new Map(list.map(r => [r.id, r])); for (const r of L) { const o = by.get(r.id); if (o) { for (const k of ['u', 'img', 'ts', 'lt', 'vpay', 'wo', 'wp', 'kd']) o[k] = r[k]; } else { by.set(r.id, r); list.push(r); } } };
      function feed(q) {
        const first = (+q.page || 1) === 1 || q.refresh === true || q.refresh === 'true'; if (first) gen++; const g = gen; busy = Date.now();
        return j => {
          if (g !== gen) return; busy = 0;
          if (!j || j.code !== 0 || !j.data) { err = (j && (j.msg || j.message)) || '没有返回数据'; if (first) nat++; wxDraw(); return; }
          err = ''; more = !!j.data.has_more; const L = (j.data.list || []).map(row), sig = sigOf(q), ty = +q.type || 1;
          if (first) {
            natSig = sig; lastQ = { type: ty }; nat++; setTimeout(fltTick, 700);
            if (keep && (back || sig === keep.sig)) { const has = new Set(list.map(r => r.id)); add(L.filter(r => has.has(r.id))); return wxDraw(); }   // 刷新网页后条件没变：继续显示上次那批
            keep = null; list = []; add(L); at = Date.now(); lsig = sig; mode = ty; if (flt === 'fav') flt = 'all';
          } else if (!keep || sig === keep.sig) add(L);
          setTimeout(wxDraw, 30);
        };
      }
      const swap = () => { const c = keep; keep = null; list = []; const t = tabEl(c && c.type === 1 ? 1 : 3), o = tabEl(c && c.type === 1 ? 3 : 1); if (o && t) { o.click(); setTimeout(() => t.click(), 1500); } };
      const TABS = { 1: '全部达人', 2: '直播达人', 3: '视频达人', 4: '图文达人', 5: '橱窗达人' };
      const tabEl = k => { const h = host(); if (!h) return null; return [...document.querySelectorAll('.auxo-segmented-item,.aurora-segmented-item,[role=tab],[class*=segment] *,[class*=tab] *,label,span,div')].filter(e => !e.childElementCount && txt(e) === TABS[k] && !e.closest('#xtc-bp')).pop() || null; };
      const heads = () => [...document.querySelectorAll('.select_peoples_table .aurora-table-thead th.aurora-table-column-has-sorters')];
      const headOf = re => heads().find(e => re.test(txt(e))), dirOf = h => h ? h.getAttribute('aria-sort') || '' : '';
      const sorted = () => { const h = heads().find(dirOf); return h ? [txt(h), dirOf(h)] : ['', '']; };
      // 隐藏投流：替用户点官方筛选「视频非推广流量占比」，由平台全站筛；勾没勾以平台实际请求里带没带这个条件为准
      const RATE = ['60%-90%', '90%以上'],   // 只留 90%以上（用户定）；60%-90% 若选着就点掉
        natOn = s => /common_range_selection_video_nature_rate\\*":\s*\[\s*[^\]\s]/.test(s || ''); let natBusy = 0;
      const setNat = async on => {
        if (natBusy) return; if (natOn(natSig) === on) { if (keep) swap(); return wxDraw(); }   // 显示的是刷新前的名单，平台那边已经是想要的状态
        natBusy = on ? 1 : -1; wxDraw(); let ok = false, hit = 0;
        try {
          const shut = x => txt(x).replace(/\s+/g, ''), btn = () => { const t = [...document.querySelectorAll('.quick-filter *')].filter(x => !x.childElementCount && shut(x) === '视频非推广流量占比' && x.closest('button'))[0]; return t && t.closest('button'); };
          if (!btn()) { document.querySelectorAll('.quick-filter-button-enums-btn').forEach(b => /展开/.test(shut(b)) && b.click()); await nap(800); }
          const b = btn(), open = () => [...document.querySelectorAll('.aurora-select-dropdown')].filter(e => e.offsetParent && !/hidden/.test(e.className) && e.textContent.includes('90%以上')).pop();
          if (b) {
            if (!open()) { b.click(); for (let i = 0; i < 15 && !open(); i++) await nap(200); }
            for (const r of RATE) { const d = open(), it = d && [...d.querySelectorAll('[class*=option]')].filter(e => txt(e) === r).pop(); if (!it) continue; const box = it.closest('[aria-selected],.aurora-select-item-option,[class*=option-selected]') || it; if ((/selected/.test(box.className) || box.getAttribute('aria-selected') === 'true') !== (on && r === '90%以上')) { it.click(); hit = 1; await nap(900); } }
            ['mousedown', 'mouseup', 'click'].forEach(k => document.body.dispatchEvent(new MouseEvent(k, { bubbles: true }))); for (let i = 0; i < 10 && open(); i++) await nap(200); if (open()) b.click();
            for (let i = 0; hit && i < 40 && !(natOn(natSig) === on && !busy); i++) await nap(200);
            ok = natOn(natSig) === on;
          }
        } catch (e) {}
        natBusy = 0; wxDraw(); if (!ok) { wcss(); tip('没点成官方的「视频非推广流量占比」筛选，请在上方筛选区手动选'); }
      };
      // 刷新后恢复筛选：平台一刷新就把筛选清空。平时记下「已筛选」那一排，刷新后替用户点回去；点不回去的写明，不假装已筛
      const KFL = 'xtcols_bp_flt', sh = x => txt(x).replace(/\s+/g, ''); let fltSt = 0;
      const chipBox = () => { const r = [...document.querySelectorAll('.quick-filter *')].filter(x => !x.childElementCount && sh(x) === '重置筛选').pop(), c = r && r.closest('div[class*="-col"]'); return c && c.previousElementSibling; };   // 真实页面：一行三格＝「已筛选」｜各条件标签（带关闭图标）｜重置筛选
      const chips = () => { if (!document.querySelector('.quick-filter')) return null; const b = chipBox(); return b ? [...new Set([...b.querySelectorAll('[class*=tag-close]')].map(x => sh(x.parentElement)).filter(Boolean))] : []; };
      const ddAny = () => [...document.querySelectorAll('.aurora-select-dropdown')].filter(e => e.offsetParent && !/hidden/.test(e.className)).pop();
      const ddShut = async b => { ['mousedown', 'mouseup', 'click'].forEach(k => document.body.dispatchEvent(new MouseEvent(k, { bubbles: true }))); for (let i = 0; i < 10 && ddAny(); i++) await nap(200); if (ddAny()) { b.click(); await nap(400); } };
      const putF = async c => {
        const i = c.search(/[:：]/), n = i < 0 ? c : c.slice(0, i), vs = i < 0 ? null : c.slice(i + 1).split('，').filter(Boolean), box = chipBox(), out = x => !box || !box.contains(x);
        const leaf = (root, t) => [...root.querySelectorAll('*')].filter(x => !x.childElementCount && sh(x) === t && out(x))[0], hit = e => (e.closest('button') || e).click();
        if (!vs) { const e = leaf(document.querySelector('.quick-filter'), n); if (e) { hit(e); await nap(1200); } return; }   // 开关类：结算率高、回复率高…
        const row = [...document.querySelectorAll('.square-filter-item')].find(r => { const l = r.querySelector('label,.aurora-form-item-label'); return l && sh(l) === n; });
        if (row) { for (const v of vs) { const e = leaf(row, v); if (e) { hit(e); await nap(1200); } } return; }   // 成排的标签：内容类型…
        const e = leaf(document.querySelector('.quick-filter'), n), b = e && e.closest('button'); if (!b) return;   // 下拉类：粉丝指数、结算总额…
        b.click(); for (let k = 0; k < 15 && !ddAny(); k++) await nap(200);
        for (const v of vs) { const d = ddAny(), it = d && [...d.querySelectorAll('[class*=option]')].filter(x => sh(x) === v).pop(); if (!it) continue; const o = it.closest('[aria-selected],.aurora-select-item-option,[class*=option-selected]') || it; if (!(/selected/.test(o.className) || o.getAttribute('aria-selected') === 'true')) { it.click(); await nap(900); } }
        await ddShut(b);
      };
      const fltBack = async (sv, ty) => {
        if (ty && ty !== lastQ.type) { const t = tabEl(ty); if (t) { t.click(); await nap(1500); for (let i = 0; i < 15 && busy; i++) await nap(200); } }   // 先切回刷新前的页签（视频达人…），再点条件
        const ex = [...document.querySelectorAll('.quick-filter-button-enums-btn')].filter(b => /展开/.test(sh(b))); if (sv.length) { ex.forEach(b => b.click()); await nap(800); }
        for (const c of sv) { try { if (!(chips() || []).includes(c)) await putF(c); } catch (e) {} }
        for (let i = 0; i < 15 && busy; i++) await nap(200); await nap(600);
        const now = chips() || [], miss = sv.filter(c => !now.includes(c)); if (ty && ty !== lastQ.type) miss.unshift(TABS[ty] + '页签');
        ex.forEach(b => /收起/.test(sh(b)) && b.click());
        tip(miss.length ? '这些筛选没能自动恢复，请手动选：' + miss.join('；') : '已恢复刷新前的筛选'); return now;
      };
      const fltTick = async () => {
        if (fltSt === 1) return; const now = chips(); if (!now) return;
        if (fltSt === 0) { const o = wJ(KFL, {}), sv = o.c || [], ty = +o.t || 0, lost = sv.length && !now.length; fltSt = 2; if (lost || !now.length && ty && ty !== lastQ.type) { fltSt = 1; natBusy = 1; wxDraw(); let r = now; try { r = await fltBack(lost ? sv : [], ty); } catch (e) {} fltSt = 2; natBusy = 0; wS(KFL, { c: r, t: lastQ.type }); wxDraw(); return; } }
        wS(KFL, { c: now, t: lastQ.type });
      };
      const loadMore = () => {   // 替官方表格滚到底，由官方自己请求下一页
        if (!more || back || err || auto > 2 || busy && Date.now() - busy < 8000 || flt === 'fav' || keep && natSig !== keep.sig) return;
        const b = document.querySelector('.select_peoples_table .aurora-table-body'); if (!b) return;
        auto++; busy = lmAt = Date.now(); b.scrollTop = 0; b.scrollTop = b.scrollHeight; b.dispatchEvent(new Event('scroll'));
      };
      {   // 官方每翻一页会把页面滚回表格顶部：替它翻页后 5 秒内拦掉
        const EP = PW.Element.prototype;
        for (const f of ['scrollTo', 'scroll']) { const o = EP[f]; EP[f] = function () { if (this.id === 'portal' && Date.now() - lmAt < 5000 && document.documentElement.classList.contains('xb-on')) return; return o.apply(this, arguments); }; }
        ['wheel', 'keydown', 'pointerdown', 'touchmove'].forEach(k => document.addEventListener(k, () => { auto = 0; }, { capture: true, passive: true }));   // 筛选后剩几行时别自己一直翻页：用户没动作最多连翻 3 页
        document.addEventListener('scroll', () => { const e = document.getElementById('xtc-bp-end'); if (e && e.getBoundingClientRect().top < innerHeight + 700) loadMore(); }, { capture: true, passive: true });
      }

      // ---- 刷新网页后保持原样：页签、排序、筛选条件的指纹和这批人都存到本机。页签和排序替用户点回去；官方的筛选条件刷新后会清空，这时保留上次那批人并注明 ----
      const lastGet = () => { let o = null; try { o = JSON.parse(sessionStorage.getItem(KS)); } catch (e) {} return o || wJ(KS, null); };
      const lastPut = () => {
        if (back || !lsig || !list.length || !host()) return; const ord = keep ? keep.ord : sorted(), k = [mode, ord, lsig, at, flt, list.length, list[0] && list[0].id].join('|'); if (k === lastK) return; lastK = k; const x = JSON.stringify({ type: mode, ord, sig: lsig, at, flt, list: list.slice(0, 200) }); lastS = x;
        try { sessionStorage.setItem(KS, x); localStorage.setItem(KS, x); } catch (e) {}
      };
      const restore = async () => {
        const until = async (f, ms) => { for (const t = Date.now(); Date.now() - t < ms;) { if (give) return null; const x = f(); if (x) return x; await nap(200); } return null; };
        let give = false; const yieldTo = e => { if (e.isTrusted && !(e.type === 'keydown' && /^(F5|Control|Shift|Alt|Meta)$/.test(e.key))) give = true; };
        const o = lastGet(); if (!o || !o.list || !o.list.length || Date.now() - o.at > WX_TTL) { back = false; return; }
        for (;;) { if (host() || nat) break; await nap(300); }
        ['pointerdown', 'keydown'].forEach(k => PW.addEventListener(k, yieldTo, true));
        keep = o; list = o.list; at = o.at; lsig = o.sig; mode = o.type; flt = o.flt || 'all'; wxDraw();
        const act = async f => { const n = nat; await nap(500); if (give) return false; f(); return !!await until(() => nat > n && !busy, 12000); };
        if (await until(() => nat && host(), 20000)) {
          let ok = true;
          if (o.type !== lastQ.type) { const t = tabEl(o.type); ok = !!t && await act(() => t.click()); }
          if (ok && o.ord && o.ord[0] && (wJ(KFL, {}).c || []).length) { await nap(1200); await until(() => fltSt === 2 && !busy, 60000); await nap(600); }   // v3.109 排序放在最后点：平台一改筛选条件就把排序清掉，先点排序会白点
          if (ok && o.ord && o.ord[0]) for (let i = 0; i < 3 && !give; i++) { const h = heads().find(x => txt(x) === o.ord[0]); if (!h || dirOf(h) === o.ord[1] || !await act(() => h.click())) break; }
        }
        ['pointerdown', 'keydown'].forEach(k => PW.removeEventListener(k, yieldTo, true)); back = false; wxDraw();
      };
      setTimeout(restore, 0); setInterval(lastPut, 1000);

      const W1 = x => x >= 1e8 ? (x / 1e8).toFixed(2) + '亿' : x >= 1e4 ? (x / 1e4).toFixed(1) + '万' : Math.round(x).toLocaleString('en-US');
      const CSS = `#xtc-bp{font-size:14px;color:rgba(0,0,0,.9);margin-bottom:8px}#xtc-bp *{box-sizing:border-box}
  #xtc-bp .bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:4px 0 12px}
  #xtc-bp button{font:inherit;font-size:14px;border:1px solid rgba(0,0,0,.12);background:#fff;color:rgba(0,0,0,.9);border-radius:8px;padding:5px 14px;cursor:pointer}
  #xtc-bp button:hover{background:rgba(0,0,0,.03)}#xtc-bp button.pri{background:#1966ff;border-color:#1966ff;color:#fff;font-weight:500}#xtc-bp button.pri:hover{background:#0f55e0}
  #xtc-bp button[data-f]{border:0;border-radius:0;background:none;padding:6px 0;margin-right:20px;color:rgba(0,0,0,.55);border-bottom:2px solid transparent}#xtc-bp button[data-f]:hover{color:rgba(0,0,0,.9)}#xtc-bp button[data-f].on{color:rgba(0,0,0,.9);font-weight:500;border-bottom-color:rgba(0,0,0,.9)}
  #xtc-bp button[data-o]{border:0;border-radius:4px;background:none;padding:0 4px;line-height:inherit;vertical-align:baseline;margin-left:-4px;color:rgba(0,0,0,.55);white-space:nowrap}#xtc-bp button[data-o] s{text-decoration:none;margin-left:2px;color:rgba(0,0,0,.3)}#xtc-bp button[data-o]:hover{background:rgba(0,0,0,.05);color:rgba(0,0,0,.9)}#xtc-bp button[data-o].on,#xtc-bp button[data-o].on s{color:#1966ff;font-weight:500}
  #xtc-bp label{cursor:pointer;display:inline-flex;gap:6px;align-items:center}#xtc-bp input[type=checkbox]{accent-color:#1966ff;width:16px;height:16px;margin:0}#xtc-bp .upd{color:#1966ff}#xtc-bp .st{margin-left:auto;color:rgba(0,0,0,.55)}
  #xtc-bp .scr{overflow-x:auto}#xtc-bp table{width:100%;border-collapse:collapse}#xtc-bp th{text-align:left;font-weight:400;color:rgba(0,0,0,.55);padding:12px 6px;white-space:nowrap;font-size:14px;border-bottom:1px solid rgba(0,0,0,.1)}
  #xtc-bp td{padding:16px 6px;border-bottom:1px solid rgba(0,0,0,.1);vertical-align:middle;white-space:nowrap}#xtc-bp td b{font-weight:500}#xtc-bp td p{margin:4px 0 0;color:rgba(0,0,0,.55);font-size:12px}
  #xtc-bp .u{position:relative;display:flex;gap:12px;align-items:center}#xtc-bp .u img{width:48px;height:48px;border-radius:50%;background:rgba(0,0,0,.05)}
  #xtc-bp .nm{display:inline-block;max-width:150px;overflow:hidden;text-overflow:ellipsis;font-weight:500;cursor:pointer;vertical-align:bottom}
  #xtc-bp .sr{cursor:pointer;color:rgba(0,0,0,.3);margin-left:6px;font-size:16px}#xtc-bp .sr.on{color:#1966ff}
  #xtc-bp i{font-style:normal;font-size:12px;padding:1px 6px;border-radius:4px;margin-right:5px;background:rgba(0,0,0,.05);color:rgba(0,0,0,.55)}#xtc-bp i.ok{background:rgba(25,102,255,.1);color:#1966ff}#xtc-bp i.bad{background:rgba(250,157,59,.12);color:#c87d2f}
  #xtc-bp .m{font-size:16px}#xtc-bp tr[data-id]{transition:opacity .2s}#xtc-bp tr[data-id]:hover td{background:rgba(0,0,0,.02)}#xtc-bp tr.fav td{background:rgba(25,102,255,.05)}#xtc-bp tr.fav:hover td{background:rgba(25,102,255,.09)}#xtc-bp table.dim tr[data-id]:not(.cur){opacity:.3}#xtc-bp .nm:hover{color:#1966ff}
  #xtc-bp .big{margin-left:auto;flex-shrink:0;display:inline-flex;align-items:center;min-width:64px;min-height:28px;padding:3px 10px;border-radius:4px;font-size:14px;cursor:pointer;border:1px dashed rgba(0,0,0,.15);color:rgba(0,0,0,.3);opacity:0;transition:opacity .15s}#xtc-bp .u p.tg{white-space:normal;min-width:200px;line-height:22px}#xtc-bp .tg i{white-space:nowrap;display:inline-block;line-height:18px}#xtc-bp th{vertical-align:top}#xtc-bp .t2{font-size:12px;margin-top:2px}#xtc-bp .t2 button{font-size:12px;padding:1px 4px}#xtc-bp .t2 button+button{margin-left:0}#xtc-bp td p.au{white-space:normal;min-width:72px}#xtc-bp .u p.ct{max-width:200px;overflow:hidden;text-overflow:ellipsis}#xtc-bp tr:hover .big,#xtc-bp .big.has,#xtc-bp .big.edit{opacity:1}#xtc-bp .big.has{border:0;color:#1966ff;background:rgba(25,102,255,.1);font-weight:500}#xtc-bp .big.edit{border:1px solid #1966ff;background:#fff;padding:0 6px}#xtc-bp .big input{border:0;outline:none;width:100px;font-size:14px;color:rgba(0,0,0,.9);background:transparent}#xtc-bp .pb{width:70px;height:4px;background:rgba(0,0,0,.05);border-radius:2px;margin-top:6px}#xtc-bp .pb u{display:block;height:4px;border-radius:2px}
  #xtc-bp .s{display:flex;justify-content:space-between;gap:8px;width:180px;line-height:1.6}#xtc-bp .s span{flex:1}#xtc-bp i.co{background:rgba(25,102,255,.1);color:#1966ff}#xtc-bp i.pf{flex-shrink:0;align-self:center;margin:0;line-height:18px;background:rgba(25,102,255,.1);color:#1966ff}#xtc-bp .s span{overflow:hidden;text-overflow:ellipsis}#xtc-bp .s em{font-style:normal;color:rgba(0,0,0,.55)}#xtc-bp .w{color:rgba(0,0,0,.3)}#xtc-bp .lk{color:#1966ff;cursor:pointer}#xtc-bp td:first-child{width:1px}#xtc-bp .tg .big{min-width:0;min-height:0;height:20px;box-sizing:border-box;padding:0 6px;margin-right:5px;font-size:12px;line-height:18px;vertical-align:middle}#xtc-bp .u img{flex-shrink:0}#xtc-bp th .t2{white-space:normal}#xtc-bp th .t2 button{white-space:nowrap}#xtc-bp .tg .big:not(.edit){display:inline-block;height:auto;padding:0 5px;vertical-align:baseline}#xtc-bp .tg .big.has:not(.edit){padding:1px 6px}#xtc-bp .tg .big input{font-size:12px;height:16px}`;
      // 数字写法和官方表格逐格对过：1,189.24万、¥1万-2.5万、只有下限写「以上」
      const wan = (v, g) => (v / 1e4).toLocaleString('en-US', { maximumFractionDigits: 2, useGrouping: g }) + '万', num = (v, g = true) => (v = +v || 0) >= 1e8 ? (v / 1e8).toLocaleString('en-US', { maximumFractionDigits: 2 }) + '亿' : v >= 1e4 ? wan(v, g) : v.toLocaleString('en-US');
      const rng = (lo, hi) => !hi && lo ? `¥${num(lo, false)}以上` : `¥${num(lo, false)}-${num(hi, false)}`;
      const amt = a => !a || a[0] === 2 ? '-' : a[0] === 1 ? '未授权' : a[3] ? '¥' + num(a[3]) : a[1] || a[2] ? rng(a[1], a[2]) : '¥0', amH = a => { const t = amt(a); return /^¥/.test(t) ? `<b>${t}</b>` : `<span class="w"${t === '未授权' ? ' title="达人没有授权平台展示成交数据"' : ''}>${t}</span>`; };
      const zero = r => !r.vs || r.vs[0] === 2 || r.vs[0] === 0 && !r.vs[1] && !r.vs[2] && !r.vs[3];
      // Ai预估利润＝达人到手佣金：官方结算区间（全渠道）× 类目佣金 × 0.9（平台抽佣金的 10%）。佣金是估的：官方最低 5%，拿不准的类目往低了取
      const COS = [[/服饰|内衣|鞋靴|箱包|美妆|个护/, 20], [/食品|饮料/, 12], [/滋补|生鲜|3C|数码|家电|珠宝|文玩|酒类/, 5]], cosOf = r => { const c = (r.cat || [])[0] || '', x = COS.find(y => y[0].test(c)); return x ? x[1] : 10; };
      const pfT = r => { const a = r.ts || r.vs; if (!a || a[0] === 2 || a[0] === 1) return amt(a); const k = cosOf(r) * .009, f = v => Math.round(v * k); return amt([0, f(a[1]), f(a[2]), f(a[3])]); };
      const pfH = r => { const t = pfT(r); return /^¥[^0]|^¥0-/.test(t) ? `<b class="pf">约${t}</b><p>按佣金 ${cosOf(r)}% 估</p>` : `<span class="w">${t}</span>`; };
      const CSS2 = `.xb-on .select_peoples_table{position:absolute!important;left:-9999px!important;top:0!important;width:1200px!important;height:700px!important;overflow:hidden!important;visibility:hidden!important;pointer-events:none!important}
#xtc-bp button{border-radius:6px}#xtc-bp button[data-f].on{color:#1966ff;border-bottom-color:#1966ff}#xtc-bp th{background:#f7f8fa;font-weight:500;color:rgba(0,0,0,.9);padding:12px 10px;font-size:13px}#xtc-bp th button[data-o]{color:rgba(0,0,0,.9);font-weight:500}#xtc-bp th .t2 button[data-o]{color:rgba(0,0,0,.55);font-weight:400}#xtc-bp th,#xtc-bp td{padding-left:7px;padding-right:7px}#xtc-bp td{padding-top:12px;padding-bottom:12px}#xtc-bp .u p.tg{max-width:250px}
#xtc-bp .lv{font:700 11px Arial;color:#a8703a;background:#fbf0e4;border-radius:3px;padding:1px 5px;margin:0 0 0 6px}#xtc-bp .u p.ct{max-width:240px}#xtc-bp .u p.tg{min-width:0;width:max-content;max-width:270px}#xtc-bp i{background:rgba(25,102,255,.08);color:#1966ff;margin-right:4px}#xtc-bp i.no{background:rgba(0,0,0,.05);color:rgba(0,0,0,.55)}#xtc-bp button.rd{border-color:#1966ff;color:#1966ff;padding:2px 12px;font-size:13px}#xtc-bp .ops .lk{display:inline-block;line-height:24px;margin-right:8px}#xtc-bp .end{padding:14px;text-align:center;color:rgba(0,0,0,.45);font-size:13px}#xtc-bp .bar{margin-bottom:8px}
#xtc-pop .fr{display:flex;align-items:center;gap:20px;background:#f7f8fa;border-radius:8px;padding:10px 12px;margin-bottom:10px}#xtc-pop .fr span{color:rgba(0,0,0,.55);font-size:12px}#xtc-pop .lt{display:flex;gap:10px;align-items:center;width:310px;flex-shrink:0}#xtc-pop .lt>div{min-width:0}#xtc-pop .lt img{width:42px;height:56px;border-radius:4px;object-fit:cover;flex-shrink:0;background:#e5e6eb}#xtc-pop .lt p{margin:2px 0 0;font-size:13px;line-height:1.45;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}#xtc-pop .gr{flex:1;display:flex;justify-content:space-between;gap:14px}#xtc-pop .gr b{display:block;font-weight:600;white-space:nowrap;margin-top:2px}#xtc-pop .gr span{white-space:nowrap}
#xtc-pop .xb.on text.hv{fill:#d9540b}#xtc-pop .es{font-style:normal;font-size:11px;background:#fff3e0;color:#d46b08;border-radius:3px;padding:0 4px}#xtc-pop .ev{color:#1966ff}#xtc-pop .w{color:rgba(0,0,0,.45)}#xtc-pop .gt{width:100%;border-collapse:collapse;margin-top:8px;font-size:13px}#xtc-pop .gt th{text-align:left;font-weight:400;color:rgba(0,0,0,.55);font-size:12px;padding:6px 10px;border-bottom:1px solid #eee;white-space:nowrap}#xtc-pop .gt td{padding:6px 10px;border-bottom:1px solid #f2f3f5;white-space:nowrap;vertical-align:middle}#xtc-pop .gt img{width:36px;height:36px;border-radius:4px;object-fit:cover;background:#e5e6eb;display:block}#xtc-pop .gn2{max-width:330px}#xtc-pop .gn2 div{overflow:hidden;text-overflow:ellipsis}#xtc-pop .gn2 p{margin:0;color:rgba(0,0,0,.5);font-size:12px}#xtc-pop .gf{color:rgba(0,0,0,.45);font-size:12px;margin-top:8px}
#xtc-pop .emp{padding:14px 0 12px!important}#xtc-pop .sk{padding:0!important}#xtc-pop .sk>div{display:flex;align-items:flex-end;justify-content:space-around;height:150px;padding:0 40px;border-bottom:1px solid rgba(0,0,0,.08)}#xtc-pop .sk i{width:14px;background:rgba(25,102,255,.1);border-radius:2px 2px 0 0;animation:xtcSk 1.2s ease-in-out infinite alternate}#xtc-pop .sk p{margin:10px 0 6px}@keyframes xtcSk{to{opacity:.45}}`;
      const bigH = id => `<span class="big${big[id] ? ' has' : ''}" title="${big[id] ? '点击修改' : '点击添加标签'}">${big[id] ? wE(big[id]) : '＋ 标签'}</span>`;
      const LM = new WeakMap(), line = r => { const d = data[r.id] || r.d, now = Date.now(), k = [d && [d.t, d.no, d.n, d.so, d.lo, d.hi, d.au, d.ag, d.co, d.no ? fresh(r.id) : 0, now - d.t > 864e5 ? Math.floor((now - d.t) / 6e4) : 0], cur && cur.id === r.id, queue.some(x => x.id === r.id), fav[r.id] ? 1 : 0, big[r.id] || '', r.crm ? 1 : 0].join('|'), m = LM.get(r); if (m && m[0] === k) return m[1]; const h = line0(r); LM.set(r, [k, h]); return h; };
      const line0 = r => {
        const d = data[r.id] || r.d, has = d && !d.no, q = queue.some(x => x.id === r.id), st = cur && cur.id === r.id ? '正在读取…' : q ? '排队中…' : d && d.no && fresh(r.id) ? d.no : '';
        const sold = st ? `<span class="w">${wE(st)}</span>` : has ? (d.n ? `<b>${d.so}</b> / ${d.n} 条<p>${d.so ? '最高一条 ' + rng(d.lo, d.hi) : d.au ? '未授权' : '都没有成交'}</p>${Date.now() - d.t > 864e5 ? `<p>${ago(d.t)}读取</p>` : ''}` : '<span class="w">没有视频</span>') : `<button class="rd" title="打开这位的官方详情页读一次，算 1 位今日额度">读取</button>`;
        const oth = [['直播', r.lvs], ['橱窗', r.wds], ['图文', r.its]].filter(x => x[1] && x[1][0] !== 2 && (x[1][0] === 1 || x[1][1] || x[1][2] || x[1][3])), na = oth.length && oth.every(x => x[1][0] === 1);
        const mcn = d && d.ag ? `<i title="官方详情页写的签约机构">${wE(d.ag)}</i>` : '';
        return `<tr data-id="${wE(r.id)}"${fav[r.id] ? ' class="fav"' : ''}><td><div class="u"><img referrerpolicy="no-referrer" src="${wE(r.img)}" data-b="${wE(r.im2)}"><div><span class="nm" title="${wE(r.n + '\n抖音号：' + r.id + (d && d.co ? '\n关联企业：' + d.co : ''))}">${wE(r.n)}</span>${r.lv ? `<span class="lv">LV${r.lv}</span>` : ''}<span class="sr${fav[r.id] ? ' on' : ''}" title="收藏">${fav[r.id] ? '★' : '☆'}</span><p class="ct">${wE(['粉 ' + num(r.fans), r.cat.join('/'), r.city].filter(Boolean).join(' · '))}</p><p class="tg">${big[r.id] ? bigH(r.id) : ''}${mcn}${r.tg.map(x => `<i class="${/无回复|率低/.test(x) ? 'no' : ''}">${wE(x)}</i>`).join('')}${big[r.id] ? '' : bigH(r.id)}</p></div></div></td>`
          + `<td>${amH(r.vs)}</td><td>${pfH(r)}</td><td>${amH(r.one)}</td><td>${amH(r.gpm)}</td><td>${num(r.vn)}</td><td>${sold}</td><td>${na ? '<span class="w">未授权</span>' : oth.length ? oth.map(x => `<p class="c">${x[0]} ${amt(x[1])}</p>`).join('') : '<span class="w">-</span>'}</td>`
          + `<td class="ops"><span class="lk" data-k="open">详情</span><span class="lk" data-k="talk">在线沟通</span><br><span class="lk" data-k="join">${r.crm ? '已在达人库' : '加入达人库'}</span></td></tr>`;
      };
      // 表头：官方这个页签能排的列才能点，点了就是点官方自己的排序（全站），降 → 升 → 取消
      const thB = (re, t) => { const h = headOf(re), a = dirOf(h); return h ? `<button data-o="${wE(txt(h))}" class="${a ? 'on' : ''}" title="全站排序，和平台原列表同步；依次为从高到低、从低到高、取消">${t}<s>${a === 'ascending' ? '↑' : a ? '↓' : '↕'}</s></button>` : t; };
      const thL = L => { const x = L.filter(y => headOf(y[0])); return x.length ? `<div class="t2">${x.map(y => thB(...y)).join('')}</div>` : ''; };
      const FL = [['all', '全部'], ['tel', '有联系方式'], ['hi', '回复率高'], ['fav', '★ 我的收藏']];
      const view = () => { let L = (flt === 'fav' ? Object.values(fav) : list).filter(r => !blk[r.id]); if (hide0) L = L.filter(r => !zero(r) && (+r.vn > 0 || r.vs[0] !== 1)); return flt === 'tel' ? L.filter(r => r.tel) : flt === 'hi' ? L.filter(r => r.hi) : L; };
      const host = () => /\/servicehall\/daren-square/.test(location.pathname) && document.querySelector('.select_peoples_table') ? document : null;
      const openRow = id => { const r = who(id); if (r.u) PW.open(`/dashboard/servicehall/daren-profile?uid=${encodeURIComponent(r.u)}&enter_from=1&scene=1&author_type=1`); else tip('这位没有详情页地址，读不到'); };
      const offBtn = (id, re) => {   // 替用户点官方那一行的按钮；这一行不在官方表格里（收藏、上次的名单）就打开详情页
        const r = who(id), t = [...document.querySelectorAll('.select_peoples_table tbody tr')].filter(x => [...x.querySelectorAll('*')].some(e => !e.childElementCount && txt(e) === r.n)), b = t.length === 1 && [...t[0].querySelectorAll('button,a,span,div')].filter(e => !e.childElementCount && re.test(txt(e))).pop();
        if (b) return b.click(); wcss(); tip('这位不在平台当前列表里，已打开详情页，在那里操作'); openRow(id);
      };
      let newVer = ''; setTimeout(async () => {   // 百应页面不许访问 GitHub，新版号由发布脚本写在本机备份服务里；别的电脑靠油猴自己更新
        const c = typeof GM_info !== 'undefined' && GM_info.script && GM_info.script.version, o = c && await fetch(BK + 'latest').then(r => r.json()).catch(() => null);
        if (o && o.v && +o.v.split('.')[1] > +c.split('.')[1]) newVer = o.v;
      }, 3000);
      const WX_UPD = 'https://raw.githubusercontent.com/2251750422/xtc-userscript/main/xingtu_market_columns.user.js';
      // 本机备份：收藏、我的标签、屏蔽名单每 3 分钟存一份；浏览器数据被清掉（alive 标记没了）时自动补回
      const BK = 'http://localhost:17892/backup/by-', BKK = [KF, KL, KB], dev = localStorage.getItem('xtcols_bp_dev') || Math.random().toString(36).slice(2, 10); try { localStorage.setItem('xtcols_bp_dev', dev); } catch (e) {}
      const bkGet = () => fetch(BK + 'ls').then(r => r.json()).catch(() => null), bkN = d => BKK.reduce((n, k) => n + Object.keys(JSON.parse((d || {})[k] || '{}')).length, 0); let bkLast = '', bkOk = false;
      let bkD = 0; const bkData = async () => { if (!bkOk || Date.now() - bkD < 18e5 || !Object.keys(data).length) return; const o = await fetch(BK + 'data').then(r => r.json()).catch(() => null), m = Object.assign({}, (o && o.data) || {}); for (const [k, v] of Object.entries(data)) if (!m[k] || m[k].t < v.t) m[k] = v; if (await fetch(BK + 'data', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ts: Date.now(), dev, data: Object.fromEntries(Object.entries(m).sort((a, b) => b[1].t - a[1].t).slice(0, WX_KEEP * 2)) }) }).then(r => r.ok).catch(() => false)) bkD = Date.now(); };   // 已读到的成交数据每 30 分钟备份一次，和旧备份合并
      const bkPut = async () => {
        const d = {}; BKK.forEach(k => { const v = localStorage.getItem(k); if (v) d[k] = v; }); const s = JSON.stringify(d); if (!bkOk || s === bkLast) return;
        const put = n => fetch(BK + n, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ts: Date.now(), dev, data: d }) }).then(r => r.ok).catch(() => false);
        if (!await put('ls-' + dev)) return; bkLast = s; const o = await bkGet();
        if (!o || !o.data || o.dev === dev || bkN(d) >= bkN(o.data)) await put('ls');   // 共用那份只有自己写的、或数据不比它少才更新
      };
      (async () => {
        if (localStorage.getItem('xtcols_bp_alive') === null) {
          const o = await bkGet(); if (o && o.data) { BKK.forEach(k => { if (o.data[k] && localStorage.getItem(k) === null) try { localStorage.setItem(k, o.data[k]); } catch (e) {} }); fav = wJ(KF, {}); big = wJ(KL, {}); blk = wJ(KB, {}); }
          if (!Object.keys(data).length) { const b = await fetch(BK + 'data').then(r => r.json()).catch(() => null); if (b && b.data) { data = b.data; save(); } }
          try { localStorage.setItem('xtcols_bp_alive', '1'); } catch (e) {}
        }
        bkOk = true; setTimeout(bkPut, 20000); setInterval(bkPut, 18e4); setTimeout(bkData, 25000); setInterval(bkData, 6e5);
      })();
      const who = id => list.find(x => x.id === id) || fav[id] || { id, n: (blk[id] || {}).n || id };
      const tip = t => { const e = document.createElement('div'); e.id = 'xtc-toast'; e.textContent = t; document.body.appendChild(e); setTimeout(() => e.remove(), 3000); };
      const WCSS = `#xtc-toast{position:fixed;right:20px;bottom:20px;background:rgba(0,0,0,.8);color:#fff;padding:8px 14px;border-radius:8px;z-index:100001;font-size:14px}
  #xtc-menu{position:fixed;z-index:100000;min-width:150px;background:#fff;border-radius:8px;box-shadow:0 6px 24px rgba(0,0,0,.18);padding:4px 0;font-size:14px;line-height:1.5;color:rgba(0,0,0,.9);transform-origin:0 0}#xtc-menu .hd{padding:6px 14px;color:rgba(0,0,0,.55);font-size:12px;border-bottom:1px solid rgba(0,0,0,.1);margin-bottom:2px;max-width:260px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#xtc-menu .it{padding:7px 14px;cursor:pointer}#xtc-menu .it:hover{background:rgba(0,0,0,.05)}#xtc-menu .it.danger{color:#fa5151}#xtc-menu .lst{max-height:320px;overflow:auto}#xtc-menu .row{display:flex;justify-content:space-between;gap:16px;padding:6px 14px}#xtc-menu .row a{color:#1966ff;cursor:pointer}
  #xtc-pop{position:fixed;z-index:99998;width:1040px;max-width:calc(100vw - 16px);box-sizing:border-box;background:#fff;border-radius:12px;box-shadow:0 8px 32px rgba(0,0,0,.18);padding:16px 18px 12px;font-size:14px;line-height:1.5;color:rgba(0,0,0,.9)}#xtc-pop .hd{display:flex;justify-content:space-between;align-items:center;margin-bottom:10px}
  #xtc-pop .seg{display:inline-flex;background:rgba(0,0,0,.05);border-radius:8px;padding:2px}#xtc-pop .seg span{padding:3px 14px;cursor:pointer;color:rgba(0,0,0,.55)}#xtc-pop .seg span.on{color:rgba(0,0,0,.9);background:#fff;font-weight:500;border-radius:6px}
  #xtc-pop .tp .gc{display:flex;gap:10px;align-items:flex-start;padding-bottom:8px;border-bottom:1px solid rgba(255,255,255,.15)}#xtc-pop .tp .gc>div{min-width:0;flex:1}#xtc-pop .tp .gc img{width:64px;height:64px;border-radius:4px;object-fit:cover;flex-shrink:0;background:#444}#xtc-pop .tp .gn,#xtc-pop .tp .vt{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}#xtc-pop .tp .gn{font-weight:600;color:#fff;-webkit-line-clamp:3}#xtc-pop .tp .pr{display:flex;align-items:baseline;gap:8px;white-space:nowrap}#xtc-pop .tp .pr b{color:#ffc36b;font-size:14px}#xtc-pop .tp .pr .g{min-width:0;overflow:hidden;text-overflow:ellipsis}#xtc-pop .tp .pr em{margin-left:auto;font-style:normal}#xtc-pop .tp .cj{padding:10px 0}#xtc-pop .tp .vb{margin:0 -10px 8px;padding:9px 10px;background:#000}#xtc-pop .tp .vf{display:flex;align-items:center;gap:8px;margin-top:8px}#xtc-pop .tp .vf img{width:30px;height:30px;border-radius:50%;object-fit:cover;flex-shrink:0}#xtc-pop .tp .vn{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#xtc-pop .tp .vi{display:flex;flex-direction:column;align-items:center;min-width:32px;font-size:11px;line-height:1.3}#xtc-pop .tp .vi svg{width:17px;height:17px;fill:none;stroke:#fff;stroke-width:1.6;stroke-linejoin:round;margin-bottom:2px}#xtc-pop .met{display:flex;gap:24px;margin-bottom:12px}#xtc-pop .met span{padding:4px 0;cursor:pointer;color:rgba(0,0,0,.55);border-bottom:2px solid transparent}#xtc-pop .met span.on{color:rgba(0,0,0,.9);font-weight:500;border-color:rgba(0,0,0,.9)}#xtc-pop .sum{background:rgba(0,0,0,.03);border-radius:8px;padding:7px 10px;color:rgba(0,0,0,.55);margin-bottom:6px}#xtc-pop .sum b{color:rgba(0,0,0,.9)}#xtc-pop .fan{color:rgba(0,0,0,.55);font-size:12px;margin:-2px 0 10px}#xtc-pop .fan span{display:inline-block;margin-right:14px}#xtc-pop .fan b{color:rgba(0,0,0,.9);font-weight:500}#xtc-pop .lab{color:rgba(0,0,0,.55);font-size:11px;margin-left:4px}#xtc-pop .lab i{display:inline-block;width:10px;height:10px;border-radius:2px;margin:0 4px 0 12px;vertical-align:-1px}#xtc-pop .emp{padding:60px 0;text-align:center;color:rgba(0,0,0,.55)}
  #xtc-pop .xb{cursor:pointer}#xtc-pop .xb>*{transition:opacity .25s}#xtc-pop svg.sel .xb:not(.on)>*{opacity:.22}#xtc-pop .xb.on text{font-weight:700;fill:#1966ff}
  #xtc-pop .tp{display:none;position:absolute;z-index:4;width:300px;box-sizing:border-box;background:rgba(0,0,0,.8);color:#fff;border-radius:6px;padding:8px 10px;font-size:12px;line-height:1.6;box-shadow:0 6px 18px rgba(0,0,0,.25);pointer-events:none}#xtc-pop .tp .t{font-weight:500}#xtc-pop .tp .g{color:rgba(255,255,255,.7)}`;
      const wcss = () => { if (!document.getElementById('xtc-bp-css2')) { const c = document.createElement('style'); c.id = 'xtc-bp-css2'; c.textContent = WCSS; document.head.appendChild(c); } };
      const menuOff = () => { const m = document.getElementById('xtc-menu'); if (m) m.remove(); };
      const menuOn = (x, y, h) => {
        menuOff(); wcss(); const m = document.createElement('div'); m.id = 'xtc-menu'; m.innerHTML = h; document.body.appendChild(m);
        m.style.left = Math.min(x, innerWidth - m.offsetWidth - 8) + 'px'; m.style.top = Math.min(y, innerHeight - m.offsetHeight - 8) + 'px';
        m.animate([{ opacity: 0, transform: 'scale(.92)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 140, easing: 'cubic-bezier(.2,.9,.3,1)' }); return m;
      };
      document.addEventListener('mousedown', e => { if (!e.target.closest || !e.target.closest('#xtc-menu')) menuOff(); }, true);
      document.addEventListener('keydown', e => { if (e.key === 'Escape') { menuOff(); popOff(); } });
      document.addEventListener('scroll', e => { if (!e.target.closest || !e.target.closest('#xtc-menu')) menuOff(); if (pop.id) popOff(); }, true);   // 只关已弹出的；滚动刚停、鼠标停在昵称上时，晚到的滚动事件不能把正要弹的取消
      const favTog = id => { const r = who(id); if (fav[id]) delete fav[id]; else fav[id] = Object.assign({}, r, { d: data[id] }); wS(KF, fav); wcss(); tip(fav[id] ? `已收藏「${cn(r)}」` : `已取消收藏「${cn(r)}」`); };
      const again1 = id => {   // 右键「刷新」/悬停没有逐条数据时：插到最前面重读这一位
        const r = who(id); if (!r.u) return '这位没有详情页地址，读不到';
        if (cur && cur.id === id) return ''; if (stopMsg()) return stopMsg(); if (paused()) return '读取已暂停，点「继续」后再试'; 
        queue = queue.filter(x => x.id !== id); queue.unshift(Object.assign({}, r, { force: 1 })); tClr(timer); timer = tSet(next, 600); return '';
      };
      const ctx = e => {
        const tr = e.target.closest('tr[data-id]'); if (!tr) return; e.preventDefault(); popOff();
        const id = tr.dataset.id, r = who(id), m = menuOn(e.clientX, e.clientY, `<div class="hd">${wE(cn(r))}</div><div class="it danger" data-m="block">屏蔽该达人</div><div class="it" data-m="refresh">刷新</div><div class="it" data-m="fav">${fav[id] ? '取消收藏' : '收藏'}</div>`);
        m.onclick = ev => {
          const k = ev.target.dataset.m; if (!k) return; menuOff();
          if (k === 'fav') { favTog(id); return wxDraw(); }
          if (k === 'refresh') { const x = again1(id); tip(x ? x : `正在刷新「${r.n}」…`); return wxDraw(); }
          blk[id] = { n: cn(r), ts: Date.now() }; wS(KB, blk); queue = queue.filter(x => x.id !== id);
          tr.style.transition = 'opacity .25s, transform .25s'; tr.style.opacity = '0'; tr.style.transform = 'translateX(30px)'; setTimeout(wxDraw, 260);
          tip(`已屏蔽「${cn(r)}」，可点上方「已屏蔽」按钮恢复`);
        };
      };
      const blkPanel = b => {
        const q = b.getBoundingClientRect(), ids = Object.keys(blk).sort((x, y) => blk[y].ts - blk[x].ts);
        const m = menuOn(q.left, q.bottom + 4, `<div class="hd">已屏蔽的达人（${ids.length}）</div><div class="lst">${ids.map(id => `<div class="row"><span>${wE(blk[id].n || id)}</span><a data-un="${wE(id)}">取消屏蔽</a></div>`).join('')}</div>`);
        m.onclick = e => { const id = e.target.dataset.un; if (!id) return; delete blk[id]; wS(KB, blk); menuOff(); const r = list.find(x => x.id === id); if (r && need(r) && mode === 'video') { queue.push(r); tClr(timer); timer = tSet(next, 1500); } wxDraw(); const s = host(), n = s && s.querySelector('#xtc-bp [data-a=blk]'); if (n) blkPanel(n); };
      };
      const bigEdit = (t, id) => {
        if (t.querySelector('input')) return; popOff();
        t.classList.add('edit'); t.innerHTML = `<input maxlength="12" value="${wE(big[id] || '')}" placeholder="输入标签">`; const i = t.querySelector('input'); i.focus(); i.select(); let done = false;
        const end = ok => { if (done) return; done = true; if (ok) { const v = i.value.trim(); if (v) big[id] = v; else delete big[id]; wS(KL, big); } t.classList.remove('edit'); lastSig = ''; wxDraw(); };
        i.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); end(true); } else if (e.key === 'Escape') end(false); };
        i.onblur = () => end(true);
      };
      const csvOut = () => {
        const L = view(), S = a => amt(a).replace('¥0', '0');
        const rows = [['带货者', '抖音号', '等级', '粉丝数', '类目', '城市', '官方标签', '我的标签', '近30天视频结算(官方区间)', 'Ai预估利润(估算，非官方)', '估算用的佣金%', '千次播放成交(视频GPM，官方区间)', '单条视频结算(官方区间)', '近30天播放', '播放中位', '视频数', '已读视频条数', '有成交条数', '最高一条成交(官方区间)', '直播结算', '橱窗结算', '图文结算', '签约机构', '关联企业', '粉丝画像', '抖音主页']].concat(L.map(r => { const d = data[r.id] || r.d || {}, h = d.t && !d.no; return [r.n, r.id, r.lv || '', r.fans, r.cat.join('/'), r.city, r.tg.join(' '), big[r.id] || '', S(r.vs), pfT(r).replace('¥0', '0'), cosOf(r), S(r.gpm), S(r.one), r.pl, r.pm || '', r.vn, h ? d.n : '', h ? d.so : '', h && d.so ? rng(d.lo, d.hi) : '', S(r.lvs), S(r.wds), S(r.its), d.ag || '', d.co || '', (d.f || []).map(x => x[0] + ' ' + x[1] + '%').join('；'), d.hp || '']; }));
        const cell = v => { let t = String(v == null ? '' : v); if (typeof v !== 'number' && /^[=+\-@\t\r]/.test(t)) t = "'" + t; return '"' + t.replace(/"/g, '""') + '"'; };
        const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + rows.map(x => x.map(cell).join(',')).join('\n')], { type: 'text/csv' })); a.download = `百应达人_${today()}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
        wcss(); tip(`已导出 ${L.length} 位`);
      };
      // 悬停昵称：列表自带的数据马上显示；最新 24 条视频柱状图没读过的，停满约 1 秒才自动读，划过不读
      const pop = { id: '', el: null, m: 0, only: 0, t1: 0, t2: 0 }, METS = [['播放', 13], ['成交', 0], ['点赞', 7], ['评论', 8], ['转发', 9]];
      const canAuto = id => { const d = data[id]; return who(id).u && !vids[id] && !(d && d.no && fresh(id)) && !(cur && cur.id === id) && !queue.some(x => x.id === id) && !stopMsg() && !paused(); };
      const popAuto = id => { pop.wait = canAuto(id); if (pop.wait) pop.t3 = setTimeout(() => { pop.wait = false; if (pop.id !== id) return; if (canAuto(id) && !again1(id)) pop.au = id; popFill(); wxDraw(); }, 800); };
      const popAutoOff = () => { clearTimeout(pop.t3); pop.wait = false; const a = pop.au; pop.au = ''; if (a && queue.some(x => x.id === a)) { queue = queue.filter(x => x.id !== a); wxDraw(); } };   // 还在排队就移开了：取消，不花额度
      const dim = () => { const s = host(), b = s && s.querySelector('#xtc-bp table'); if (!b) return; b.classList.toggle('dim', !!pop.id); b.querySelectorAll('tr[data-id]').forEach(x => x.classList.toggle('cur', x.dataset.id === pop.id)); };
      const popOff = () => { clearTimeout(pop.t1); clearTimeout(pop.t2); if (!pop.id) return; popAutoOff(); pop.id = ''; if (pop.el) pop.el.remove(); pop.el = null; dim(); };
      const popSoon = () => { clearTimeout(pop.t1); clearTimeout(pop.t2); pop.t2 = setTimeout(popOff, 260); };
      const over = e => { const n = e.target.closest('.nm'); if (!n || document.getElementById('xtc-menu')) return; const id = n.closest('tr').dataset.id; clearTimeout(pop.t2); clearTimeout(pop.t1); if (pop.id !== id) pop.t1 = setTimeout(() => popOn(id), 250); };
      const out = e => { if (e.target.closest('.nm')) popSoon(); };
      document.addEventListener('mousemove', e => { if (!pop.id || !e.target.closest) return; if (e.target.closest('.nm, #xtc-pop')) { pop.gone = 0; return; } if (!pop.gone) { pop.gone = 1; popSoon(); } }, true);   // 表格重画会把鼠标底下的昵称换掉，这时移开收不到 mouseout，弹窗会一直挂着：鼠标一动发现已不在昵称/弹窗上就关
      const popOn = id => {
        if (document.getElementById('xtc-menu')) return;   // 右键菜单开着时不弹，否则表格一重画就把菜单顶掉
        wcss(); if (pop.el) pop.el.remove(); popAutoOff(); pop.id = id; pop.only = 0; pop.gone = 0;
        const el = pop.el = document.createElement('div'); el.id = 'xtc-pop'; document.body.appendChild(el);
        el.onmouseenter = () => clearTimeout(pop.t2); el.onmouseleave = popSoon;
        el.oncontextmenu = e => { e.preventDefault(); pop.only ^= 1; popFill(); };   // 和星图一样：卡片上点右键切换
        if (!vids[id] && !(data[id] && data[id].no && fresh(id))) popAuto(id);
        else if (noImg(id) && !again1(id) && queue[0] && queue[0].id === id) queue[0].pic = 1;   // 缺商品图：先补这位
        popFill(); dim(); el.animate([{ opacity: 0, transform: 'translateX(-8px)' }, { opacity: 1, transform: 'none' }], { duration: 160, easing: 'ease-out' });
      };
      const popFree = r => {
        const o = r.wo || [2, 0, 0], cell = (t, v) => v && v !== '-' ? `<div><span>${t}</span><b>${v}</b></div>` : '', l = r.lt, day = l && l[1] ? Math.floor((Date.parse(today()) - Date.parse(l[1])) / 864e5) : -1;
        const c = [cell('近30天视频成交', r.vpay && amt(r.vpay)), cell('近30天视频结算', amt(r.vs)), cell('橱窗订单量', o[0] === 1 ? '未授权' : o[0] === 0 && (o[1] || o[2]) ? o[2] ? `${num(o[1], false)}-${num(o[2], false)}` : num(o[1], false) + '以上' : ''), cell('橱窗出单商品数', r.wp ? num(r.wp) : ''), cell('带货方式', wE(r.kd || ''))].join('');
        if (!c && !l) return '';
        return `<div class="fr">${l ? `<div class="lt">${/^https:\/\/[\w.-]+\.com\//.test(l[2]) ? `<img referrerpolicy="no-referrer" src="${wE(l[2])}" onerror="this.remove()">` : ''}<div><span>最新视频 ${wE(l[1])}${day >= 0 ? ` · ${day ? day + '天前' : '今天'}` : ''}</span><p title="${wE(l[0])}">${wE(l[0] || '（没有文字标题）')}</p></div></div>` : ''}<div class="gr">${c}</div></div>`;
      };
      // v3.108 估销量＝官方成交区间 ÷ 现价，一律标「估」；和官方销量区间对不上的不估
      const EST = '<i class="es">估</i>', r2 = v => v >= 100 ? +v.toPrecision(2) : v, estN = (yuan, lo, hi) => { if (!(yuan > 0) || !(hi > 0)) return null; const a = Math.max(1, Math.ceil(lo / yuan)), b = Math.floor(hi / yuan); return b >= a ? [a, b] : null; }, estT = e => `约 ${e[0] === e[1] ? num(r2(e[0]), false) : num(r2(e[0]), false) + '～' + num(r2(e[1]), false)} 件`;
      const gVol = p => p[8] === 0 && (p[6] || p[7]) ? (p[7] ? `${num(p[6], false)}-${num(p[7], false)}` : num(p[6], false) + '以上') + ' 件' : '-', gAmt = p => p[5] === 1 ? '未授权' : p[5] === 0 ? p[3] || p[4] ? rng(p[3], p[4]) : '¥0' : '-';
      const gEst = p => { const e = p[5] === 0 && estN(p[2] / 100, p[3], p[4]); if (!e) return '<span class="w">-</span>'; return p[8] === 0 && (p[6] || p[7]) && !(e[0] <= (p[7] || Infinity) && e[1] >= p[6]) ? '<span class="w">对不上，不估</span>' : `<span class="ev">${estT(e)}</span> ${EST}`; };
      const goodsH = gd => { const P = gd.p || [], pic = s => /^https:\/\/[\w.-]+\.com\//.test(s) ? `<img referrerpolicy="no-referrer" src="${wE(s)}" onerror="this.style.visibility='hidden'">` : '';
        return `<div class="sum"><b>结果概览</b>　${gd.n ? `近30天带货 <b>${gd.n}</b> 个商品　` : ''}${gd.s ? `合作 <b>${gd.s}</b> 家店铺　` : ''}<span class="w">${new Date(gd.t + 288e5).toISOString().slice(5, 10)} 你打开「带货分析」时记下的</span></div>${P.length ? `<table class="gt"><tr><th></th><th>商品 / 店铺</th><th>现价</th><th>这位达人带的成交</th><th>销量（官方区间）</th><th>销量（成交÷现价）</th><th>关联视频</th></tr>${P.map(p => `<tr><td>${pic(p[1])}</td><td class="gn2"><div title="${wE(p[0])}">${wE(p[0])}</div><p>${wE(p[10])}</p></td><td>${p[2] ? '¥' + p[2] / 100 : '-'}</td><td><b>${gAmt(p)}</b></td><td>${gVol(p)}</td><td>${gEst(p)}</td><td>${p[9] ? p[9] + ' 条' : '-'}</td></tr>`).join('')}</table><div class="gf">只显示成交最高的 ${P.length} 个${gd.tot > P.length ? `（共 ${gd.tot} 个）` : ''}。销量是「这位达人带这个商品」的，不是单条视频的。</div>` : '<div class="emp">还没记到商品：打开这位的详情页，点一下「带货分析」就会记下</div>'}`; };
      const popFill = () => {
        const el = pop.el; if (!el) return; const id = pop.id, r = who(id), V = vids[id], all = V ? V.v : [], L = pop.only ? all.filter(x => x[11] > 0) : all, gd = goods[id] && goods[id].p ? goods[id] : null, gm = pop.m === 5 && gd, pm = pop.m < 5 ? pop.m : 0, [mn, mi] = METS[pm], d = data[id] || r.d, on = cur && cur.id === id, q = queue.some(x => x.id === id);
        const stop = stopMsg() || (paused() ? '读取已暂停，点列表上方「继续」后再试' : ''), ld = on ? '正在读取逐条视频，约十秒…' : q ? '正在读取逐条视频，约十秒…' : pop.wait ? `停留约 1 秒自动读取逐条视频，移开不扣（今日已读 ${used()}/${WX_DAY}）` : '';
        let body = ld ? `<div class="emp sk"><div>${Array.from({ length: 24 }, (_, i) => `<i style="height:${[30, 46, 24, 60, 38, 78, 33, 52][i % 8]}%"></i>`).join('')}</div><p>${ld}</p></div>` : `<div class="emp">${V ? '最新视频里没有符合条件的' : d && d.no && fresh(id) ? wE(d.no) : stop ? '逐条视频读不了：' + wE(stop) : `还没读过这位的逐条视频<br><button class="go">读取（今日已读 ${used()}/${WX_DAY}）</button>`}</div>`;
        // v3.108 成交页：播放柱半透明垫在后面（右轴），并标出高杠杆作品＝每千次播放成交（区间取中间值，估）高于这批视频的均值
        const mid = x => x[11] ? (x[0] + x[11]) / 2 : x[0], lev = x => x[13] > 0 ? mid(x) / x[13] * 1000 : 0, lvA = mi ? 0 : (t => t.length ? t.reduce((u, x) => u + lev(x), 0) / t.length : 0)(L.filter(x => x[13] > 0)), hot = x => !mi && lvA > 0 && x[0] >= 500 && lev(x) > lvA;   // 成交下限不满 500 元的不算：播放才几百的小视频算出来也很高，没意义
        if (gm) body = goodsH(gd); else if (L.length) {
          const a = L.map(x => mi ? x[mi] : x[11] || x[0]), mx = Math.max(...a, 1), p = Math.pow(10, Math.floor(Math.log10(mx))), top = [1, 2, 2.5, 4, 5, 8, 10].map(f => f * p).find(x => x >= mx), avg = a.reduce((x, y) => x + y, 0) / a.length;
          const Wd = 980, Ht = 330, l = 58, R = 74, T = 40, B = 30, cw = (Wd - l - R) / L.length, ph = Ht - T - B, yy = v => T + ph - v / top * ph;
          const pmx = mi ? 0 : Math.max(...L.map(x => x[13]), 1), py = v => T + ph - Math.sqrt(v / pmx) * ph * .92;   // 播放差距常常上百倍：开平方压缩后再画，小的也看得见；只看相对高低，所以不画刻度，具体数字在悬停卡里
          let g = ''; for (let i = 0; i <= 4; i++) g +=  `<line x1="${l}" x2="${Wd - R}" y1="${yy(top * i / 4)}" y2="${yy(top * i / 4)}" stroke="rgba(0,0,0,.08)"/><text x="${l - 8}" y="${yy(top * i / 4) + 4}" text-anchor="end" fill="rgba(0,0,0,.55)" font-size="11">${W1(top * i / 4)}</text>`;
          L.forEach((x, i) => {
            const cx = l + i * cw + cw / 2, bw = Math.min(14, cw * .45), y = yy(a[i]), y2 = mi ? T + ph : yy(x[0]), t = new Date(x[5] * 1000 + 288e5).toISOString(), h = hot(x), tx = (dy, s) => `<text x="${cx}" y="${y - dy}" text-anchor="middle" fill="${h ? '#d9540b' : 'rgba(0,0,0,.9)'}"${h ? ' class="hv" font-weight="700"' : ''} font-size="11">${s}</text>`, pb = mi ? '' : `<rect class="pv" x="${cx - Math.min(26, cw * .8) / 2}" y="${py(x[13])}" width="${Math.min(26, cw * .8)}" height="${Math.max(T + ph - py(x[13]), x[13] ? 1 : 0)}" rx="1" fill="rgba(90,100,120,.16)"/>`;
            g += `<g class="xb" data-i="${i}"><rect x="${cx - cw / 2}" y="${T}" width="${cw}" height="${ph + B}" fill="transparent"/><rect x="${cx - bw / 2}" y="${y}" width="${bw}" height="${Math.max(y2 - y, 1)}" rx="1" fill="${h ? '#ff7a1a' : x[11] > 0 ? '#1966ff' : '#c4c9ce'}"/>${pb}${h ? `<text x="${cx}" y="${T - 26}" text-anchor="middle" class="hv" fill="#ff7a1a" font-size="12">★</text>` : ''}${mi ? tx(5, W1(a[i])) : x[11] || x[0] ? tx(17, num(x[0], false) + '-') + tx(5, x[11] ? num(x[11], false) : '以上') : tx(5, '0')}<text x="${cx}" y="${Ht - B + 16}" text-anchor="middle" fill="rgba(0,0,0,.55)" font-size="10">${x[5] ? t.slice(5, 10) : ''}</text></g>`;
          });
          if (mi) g += `<line x1="${l}" x2="${Wd - R}" y1="${yy(avg)}" y2="${yy(avg)}" stroke="#1966ff" stroke-dasharray="3 3"/><text x="${Wd - R + 4}" y="${yy(avg) + 4}" fill="#1966ff" font-size="11">均值${W1(avg)}</text>`;
          const c = calc([...L]);
          body = `<div class="sum"><b>结果概览</b>　${mi ? `最新${L.length}条视频中最低${mn} <b>${W1(Math.min(...a))}</b>　最高${mn} <b>${W1(Math.max(...a))}</b>　${mn}均值为 <b>${W1(avg)}</b>　` : ''}有成交 <b>${c.so}/${L.length}</b> 条${mi || !c.so ? '' : `　最高一条 <b>${rng(c.lo, c.hi)}</b>`}${mi || !lvA ? '' : `　<span style="color:#d9540b">★ 高杠杆 <b>${L.filter(hot).length}</b> 条</span>`}</div><div class="lab">${mn}<i style="background:#1966ff"></i>有成交<i style="background:#c4c9ce"></i>没有成交${mi ? '' : `<i style="background:#ff7a1a"></i>高杠杆<i style="background:rgba(90,100,120,.22)"></i>播放（压缩画法，只看相对高低）<span style="margin-left:14px" title="高杠杆：每千次播放的成交高于这批视频的均值（约 ¥${Math.round(lvA)}），并且成交下限满 500 元。成交按官方区间的中间值估">平台只给区间，柱子从下限画到上限</span>`}</div><svg viewBox="0 0 ${Wd} ${Ht}" width="100%" style="display:block">${g}</svg><div class="tp"></div>`;
        }
        const info = d && !d.no ? [d.ag !== undefined && `签约机构 <b>${wE(d.ag || '暂无')}</b>`, d.co && `关联企业 <b>${wE(d.co)}</b>`].filter(Boolean).map(x => `<span>${x}</span>`).join('') : '', fans = d && d.f && d.f.length ? `<div class="fan">粉丝画像　${d.f.map(x => `<span>${wE(x[0])} <b>${x[1]}%</b></span>`).join('')}</div>` : '';
        el.innerHTML = `<div class="hd"><b>${wE(r.n)}${all.length ? ` · 最新${all.length}条视频` : ''}</b><span class="seg"${all.length && !gm ? '' : ' style="display:none"'} title="在卡片上点鼠标右键可切换"><span data-s="0" class="${pop.only ? '' : 'on'}">全部</span><span data-s="1" class="${pop.only ? 'on' : ''}">只看有成交</span></span></div>${popFree(r)}<div class="met"${all.length || gd ? '' : ' style="display:none"'}>${all.length ? METS.map((x, i) => `<span data-k="${i}" class="${!gm && i === pm ? 'on' : ''}">${x[0]}</span>`).join('') : ''}${gd ? `<span data-k="5" class="${gm ? 'on' : ''}" title="你打开这位的「带货分析」时记下的商品和销量">商品</span>` : ''}</div>${info ? `<div class="fan">${info}</div>` : ''}${fans}${body}`;
        el.onclick = e => { const z = e.target.dataset; if (e.target.classList.contains('go')) { const x = again1(id); if (x) tip(x); popFill(); wxDraw(); } else if (z.k) { pop.m = +z.k; popFill(); } else if (z.s) { pop.only = +z.s; popFill(); } else { const b = e.target.closest('.xb'), x = b && L[b.dataset.i]; if (x && /^\d+$/.test(x[6])) PW.open('https://www.douyin.com/video/' + x[6], '_blank', 'noopener'); } };
        const tpE = el.querySelector('.tp'), sv = el.querySelector('svg'), pic = (s, x) => /^https:\/\/[\w.-]+\.com\//.test(s) ? `<img referrerpolicy="no-referrer" src="${wE(s)}"${x || ''} onerror="this.remove()">` : '';
        if (sv && tpE) el.querySelectorAll('.xb').forEach(b => { b.onmouseenter = () => {
          const x = L[b.dataset.i], set = x[15] || x[12], e1 = x[16] <= 1 && x[11] > 0 && estN(x[1], x[0], x[11]), ev = e1 ? `<em>卖了 ${estT(e1)} ${EST}</em>` : x[16] > 1 && x[11] > 0 ? '<em class="g">件数算不准</em>' : '', gp = gd && x[3] && (gd.p || []).find(p => p[0] === String(x[3]).slice(0, 80)); el.querySelectorAll('.xb.on').forEach(y => y.classList.remove('on')); b.classList.add('on'); sv.classList.add('sel');
          tpE.innerHTML = `<div class="gc">${pic(x[10])}<div><div class="gn">${wE(x[3] || '（没挂商品）')}</div><div class="pr">${x[1] ? `<b>¥${x[1]}</b>` : ''}${x[16] > 1 ? `<span class="g">共挂 ${x[16]} 件商品</span>` : ''}${ev}</div></div></div><div class="cj">${x[17] === 1 ? '达人未授权成交数据' : x[11] || x[0] ? `本条视频成交 <b>${rng(x[0], x[11])}</b><br><span class="g">其中已结算 ${set ? rng(x[12], x[15]) : '暂无'}</span>${x[13] > 0 && pm === 1 ? `<br><span class="g">每千次播放成交 约¥${num(Math.round(lev(x)), false)} ${EST}${hot(x) ? ` <b style="color:#ff9a4d">★ 高杠杆</b>（均值 ¥${num(Math.round(lvA), false)}）` : ''}</span>` : ''}${gp ? `<br><span class="g">这个商品近30天（这位达人全部视频）：成交 ${gAmt(gp)}${gVol(gp) === '-' ? '' : '，销量 ' + gVol(gp)}</span>` : ''}` : '本条视频没有成交'}</div><div class="vb"><div class="vt">${wE(x[4] || '（这条视频没有文字标题）')}</div><div class="vf">${pic(r.img)}<span class="vn">${wE(r.n)}</span>${[['M7 10v11H3V10zM7 10l4-8c2 0 3 1.3 3 3l-1 4h6a2 2 0 0 1 2 2.3l-1.3 7.7a2 2 0 0 1-2 2H7', 7, '点赞'], ['M14 4l8 7-8 7v-4C8 14 4.5 16 2 20c.5-6 4-11 12-12z', 9, '转发'], ['M3 4h18v13h-9l-4 4v-4H3z', 8, '评论']].map(y => `<span class="vi" data-n="${y[2]}"><svg viewBox="0 0 24 24"><path d="${y[0]}"/></svg>${W1(x[y[1]])}</span>`).join('')}</div></div><div class="g">播放 ${W1(x[13])}${x[14] ? ` · 时长 ${x[14] >= 60 ? Math.floor(x[14] / 60) + '分' : ''}${x[14] % 60}秒` : ''} · 点击柱子打开视频</div>`; tpE.style.display = 'block';
          const w = el.getBoundingClientRect(), c = b.children[1].getBoundingClientRect(), z = sv.getBoundingClientRect(), rt = c.left + c.width / 2 < z.left + z.width / 2;
          const k = el._k || 1; tpE.style.left = (rt ? (c.right - w.left) / k + 12 : (c.left - w.left) / k - 312) + 'px'; tpE.style.top = (z.top - w.top) / k + 20 + 'px';
        }; });
        if (sv && tpE) sv.onmouseleave = () => { sv.classList.remove('sel'); el.querySelectorAll('.xb.on').forEach(y => y.classList.remove('on')); tpE.style.display = 'none'; };
        const tr = [...document.querySelectorAll('#xtc-bp tr[data-id]')].find(x => x.dataset.id === id), n = tr && tr.querySelector('.nm').getBoundingClientRect();
        if (n) { el.style.zoom = ''; const k = Math.min(.85, (innerWidth - 16) / el.offsetWidth, (innerHeight - 16) / el.offsetHeight), W = el.offsetWidth * k, H = el.offsetHeight * k; el.style.zoom = el._k = k;   // 弹窗整体缩小一档；窗口再小就继续缩到整个放得下
          el.style.left = Math.max(8, Math.min(n.right + 14, innerWidth - W - 8)) / k + 'px'; el.style.top = Math.max(8, Math.min(n.top + n.height / 2 - H / 2, innerHeight - H - 8)) / k + 'px'; }
      };
      const click = e => {
        const t = e.target, b = t.closest('button'), tr = t.closest('tr[data-id]'), id = tr && tr.dataset.id;
        if (b && b.dataset.f) flt = b.dataset.f;
        else if (b && b.dataset.o) { const h = heads().find(x => txt(x) === b.dataset.o); if (h) { h.click(); setTimeout(wxDraw, 60); } return; }
        else if (b && b.dataset.a === 'off') { localStorage.setItem(KM, localStorage.getItem(KM) === '1' ? '0' : '1'); next(); }
        else if (b && b.dataset.a === 'pause') { if (wJ(KE, '')) { localStorage.removeItem(KE); failRun = 0; wS(KP, 0); } else wS(KP, paused() ? 0 : 1); next(); }
        else if (b && b.dataset.a === 'swap') swap();
        else if (b && b.dataset.a === 'csv') return csvOut();
        else if (b && b.dataset.a === 'blk') return blkPanel(b);
        else if (b && b.classList.contains('rd')) { const x = again1(id); if (x) { wcss(); tip(x); } }
        else if (t.dataset && t.dataset.c === 'zero') { hide0 = t.checked; wS(KZ, hide0 ? 1 : 0); }
        else if (t.dataset && t.dataset.c === 'nat') { setNat(t.checked); return; }
        else if (tr && t.classList.contains('big')) return bigEdit(t, id);
        else if (tr && t.classList.contains('sr')) favTog(id);
        else if (tr && t.dataset.k === 'talk') return offBtn(id, /^在线沟通$/);
        else if (tr && t.dataset.k === 'join') return offBtn(id, /达人库/);
        else if (tr && (t.dataset.k === 'open' || t.classList.contains('nm'))) return openRow(id);
        else return;
        wxDraw();
      };
      const ago = t => { const m = Math.floor((Date.now() - t) / 6e4); return m < 1 ? '刚刚' : m < 60 ? m + ' 分钟前' : m < 1440 ? Math.floor(m / 60) + ' 小时前' : Math.floor(m / 1440) + ' 天前'; };
      const wxDraw = () => {
        const s = host(), show = !!s && (mode === 1 || mode === 3) && list.length > 0, off = localStorage.getItem(KM) === '1'; let el = document.getElementById('xtc-bp');
        document.documentElement.classList.toggle('xb-on', show && !off);
        if (!show) { if (el) el.remove(); lastSig = ''; return; }
        const T = s.querySelector('.select_peoples_table');
        if (!document.getElementById('xtc-bp-css')) { const c = document.createElement('style'); c.id = 'xtc-bp-css'; c.textContent = CSS + CSS2; document.head.appendChild(c); }
        if (!el || el.nextElementSibling !== T) { if (el) el.remove(); el = document.createElement('div'); el.id = 'xtc-bp'; el.addEventListener('click', click); el.addEventListener('contextmenu', ctx); el.addEventListener('mouseover', over); el.addEventListener('mouseout', out); el.addEventListener('error', e => { const i = e.target; if (i.dataset && i.dataset.b) { i.src = i.dataset.b; delete i.dataset.b; } }, true); T.parentNode.insertBefore(el, T); lastSig = ''; }
        const stop = stopMsg(), hold = wJ(KE, '') || paused(), n = queue.length, V = view(), lost = keep && !back && natSig !== keep.sig;
        const st = err ? '平台返回：' + err : stop ? stop : cur ? `正在读取「${cur.n}」${n ? `，还有 ${n} 位排队` : ''}` : n ? `${paused() ? '已暂停，' : ''}${n} 位排队` : busy ? '正在加载名单…' : '';
        const h = off ? `<div class="bar"><button class="pri" data-a="off">切到商家视角</button></div>`
          : `<div class="bar">${FL.map(([k, t]) => `<button data-f="${k}" class="${flt === k ? 'on' : ''}">${t}</button>`).join('')}<label title="近30天视频没有结算的都隐藏，没发视频又看不到成交的也隐藏；没发新视频但老视频还在出单的、发了视频但没授权展示成交的不隐藏"><input type="checkbox" data-c="zero" ${hide0 ? 'checked' : ''}> 隐藏近30天 0 视频 / 0 结算</label><label title="替你点官方筛选「视频非推广流量占比」的 90%以上，由平台在全站里筛；取消勾选会一起取消"><input type="checkbox" data-c="nat" ${natBusy ? 'disabled' : ''} ${(natBusy ? natBusy > 0 : natOn(lsig)) ? 'checked' : ''}> 隐藏投流${natBusy ? '（正在筛选…）' : ''}</label><span class="st">${newVer ? `<a class="upd" href="${WX_UPD}" target="_blank">有新版 v${newVer}，点此更新</a>　` : ''}${st ? wE(st) + ' · ' : ''}今日已读 ${used()}/${WX_DAY}</span>${n || hold ? `<button data-a="pause">${hold ? '继续' : '暂停'}</button>` : ''}${Object.keys(blk).length ? `<button data-a="blk">已屏蔽 ${Object.keys(blk).length} 人</button>` : ''}${keep ? `<button data-a="swap" title="${lost ? '平台刷新后会清空筛选条件，这里保留的是刷新前那批人' : '保留的是刷新前那批人'}，点这里换成平台现在给的">刷新前的名单（${ago(at)}）· 换一批</button>` : ''}<button data-a="csv">导出 CSV</button><button data-a="off">切回平台原列表</button></div>`
          + `<div class="scr"><table><tr><th>带货者${thL([[/^粉丝/, '粉丝数']])}</th><th>${thB(/^视频结算总额/, '近30天视频结算')}</th><th title="达人近30天大概到手多少佣金：官方全渠道结算额 × 估的佣金比例，再扣平台抽的 10%。佣金比例按类目估，不是官方数据；没扣机构分成、投流和拍摄成本">Ai预估利润</th><th>${thB(/^单视频结算额/, '单条视频结算')}</th><th title="官方的视频 GPM：视频每被播放 1000 次，卖出多少钱。越高说明内容越能卖货">${thB(/^视频GPM/, '千次播放成交')}</th><th>${thB(/^视频数/, '视频数')}</th><th title="点「读取」后显示；成交含还没结算的订单">最新24条有成交</th><th>其他渠道结算${thL([[/^直播结算总额/, '直播'], [/^橱窗结算总额/, '橱窗'], [/^图文结算总额/, '图文']])}</th><th>操作</th></tr>${V.map(line).join('') || '<tr><td colspan="9" class="w">没有符合的带货者</td></tr>'}</table></div><div class="end" id="xtc-bp-end">${flt === 'fav' ? '' : lost ? '这是刷新前的名单。要看更多，请点「换一批」' : more ? '往下滑加载更多…' : `已显示全部 ${list.length} 位`}</div>`;
        if (h !== lastSig && !el.querySelector('.big.edit')) { lastSig = h; el.innerHTML = h; dim(); }
        const z = document.getElementById('xtc-bp-end'); if (z && !off && z.getBoundingClientRect().top < innerHeight + 700) loadMore();
      };
      setInterval(wxDraw, 1000);
      PW.__xtcBp = { v: typeof GM_info !== 'undefined' && GM_info.script ? GM_info.script.version : '', state: () => ({ mode, n: list.length, q: queue.length, cur: cur && cur.n, stop: stopMsg(), used: used(), keep: !!keep, back, more, natSig, lsig }), calc };
      return;
    }
    // ---------- 百应电脑版 结束
    if (!mob) return;
    const BY_CSS = `html.xtc-by #mobileModal{display:none!important}
html.xtc-by,html.xtc-by body{overflow-x:hidden!important;min-width:0!important}
/* 顶栏：导航横向滑动，右侧账号区收起名字 */
html.xtc-by .header-wrap .header{padding:0 4px 0 44px!important;min-width:0!important}
html.xtc-by .header-wrap .logo{min-width:0!important;width:96px!important;flex:none!important}
html.xtc-by .header-wrap .logo img{width:96px!important;height:auto!important}
html.xtc-by .header-wrap ul.auxo-menu-root{flex:1 1 auto!important;min-width:0!important;overflow-x:auto!important;scrollbar-width:none}
html.xtc-by .header-wrap ul.auxo-menu-root>li{padding:0 8px!important}
html.xtc-by .header-wrap .auxo-space.auxo-space-horizontal{flex:none!important;gap:0!important}
html.xtc-by .header-wrap .auxo-divider,html.xtc-by .btn-item-role-exchange-name{display:none!important}
/* 主体：去掉 1280/1024/1184 的最小宽度，左侧菜单改成抽屉 */
html.xtc-by .buyin-content-base-max-screen{min-width:0!important;width:100%!important;padding:0!important}
html.xtc-by .buyin-content-base-max-screen>div{padding:0!important;width:100%!important}
html.xtc-by .auxo-layout-has-sider{width:100%!important}
html.xtc-by aside.auxo-layout-sider{transform:translateX(-110%);transition:transform .2s;z-index:1001!important;left:0!important;top:64px!important;height:calc(100% - 64px)!important;box-shadow:2px 0 12px rgba(0,0,0,.15)}
html.xtc-by.xtc-by-nav aside.auxo-layout-sider{transform:none}
html.xtc-by.xtc-by-nav::after{content:'';position:fixed;inset:64px 0 0 0;background:rgba(0,0,0,.35);z-index:1000}
html.xtc-by .content-layout-has-nav{width:100%!important;margin:0!important;padding:0!important}
html.xtc-by .content-container{min-width:0!important;width:100%!important;margin:0!important;left:0!important;padding:8px!important;box-sizing:border-box}
#xtc-by-btn{position:fixed;left:6px;top:14px;z-index:1002;width:34px;height:34px;border-radius:8px;border:1px solid #e5e6eb;background:#fff;font-size:18px;line-height:32px;text-align:center;color:#1f2329;padding:0}
/* 达人广场内容 */
html.xtc-by .daren-square-container{min-width:0!important;max-width:none!important;width:100%!important}
html.xtc-by .square-container{min-width:0!important;width:100%!important;box-sizing:border-box;padding:12px!important;margin-bottom:8px!important}
html.xtc-by .square-container>.flex{flex-wrap:wrap!important}
html.xtc-by .square-container>.flex>div:first-child{width:100%!important;min-width:0!important}
html.xtc-by .aurora-tabs-nav-wrap{overflow-x:auto!important;scrollbar-width:none}
html.xtc-by .aurora-tabs-nav-list{flex:none!important}
html.xtc-by .aurora-tabs-tab{margin:0 0 0 16px!important;padding:6px 0!important}
html.xtc-by .aurora-tabs-tab:first-child{margin-left:0!important}
html.xtc-by .aurora-select-auto-complete{width:100%!important}
html.xtc-by .tab-right-content{margin:8px 0 0!important}
html.xtc-by .square-filter-item{margin-bottom:8px!important}
html.xtc-by .square-filter-item .aurora-form-item-label{padding-bottom:4px!important}
html.xtc-by .square-container>div:first-child{flex-wrap:wrap!important;height:auto!important}
html.xtc-by .square-container>div:first-child>div{min-width:0!important;max-width:100%!important}
html.xtc-by .quick-filter-button-enums{display:flex!important;align-items:flex-start}
html.xtc-by .quick-filter-button-enums-wrapper{flex:1 1 auto!important;min-width:0!important}
html.xtc-by .quick-filter-button-enums-content{display:flex!important;flex-wrap:wrap!important;gap:6px}
html.xtc-by .quick-filter-button-enums-content>.aurora-btn{margin:0!important;padding:0 10px!important}
html.xtc-by .quick-filter-button-enums-btn{flex:none!important;margin-left:6px!important}
/* 表格：左边达人信息固定，数据列左右滑 */
html.xtc-by .select_peoples_table{margin:0 -12px!important}
html.xtc-by .square-table-section{width:100%!important}
html.xtc-by .square-table-section col:nth-child(2){width:min(50vw,200px)!important;min-width:min(50vw,200px)!important}
html.xtc-by .square-table-section col:nth-child(n+3){width:96px!important;min-width:96px!important}
html.xtc-by .square-table-section col:last-child{width:84px!important}
html.xtc-by .square-table-section table{min-width:0!important;width:max-content!important}
html.xtc-by .square-table-section .aurora-table-cell{padding:8px 6px!important;font-size:12px!important}
html.xtc-by .square-table-section .aurora-table-cell-fix:last-child{position:static!important}
/* 达人名字和等级/黑马徽章同一行放不下时，徽章换到下一行（以前名字被挤成一字一行） */
html.xtc-by [class*="daren-cell"] div:has(> div > [class*="title___"]){display:flex!important;flex-wrap:wrap!important;align-items:center;gap:2px 6px}
html.xtc-by [class*="daren-cell"] div:has(> [class*="title___"]){flex:0 1 auto!important;min-width:0!important;max-width:100%}
html.xtc-by [class*="daren-cell"] [class*="title___"]{white-space:normal!important;word-break:break-all;overflow:visible!important}
/* ===== v3.55 广场紧凑化：筛选收进按钮、字号间距按手机 ===== */
html.xtc-by .quick-filter{display:none!important}
html.xtc-by.xtc-by-flt .quick-filter{display:block!important}
#xtc-by-flt{display:flex;align-items:center;justify-content:space-between;width:100%;margin:10px 0 0;padding:8px 12px;border:1px solid #e5e6eb;border-radius:8px;background:#f7f8fa;color:#1f2329;font-size:14px;line-height:20px}
#xtc-by-flt b{font-weight:500;color:#1966ff}
html.xtc-by .square-container{padding:10px 12px!important;border-radius:10px!important}
html.xtc-by .aurora-tabs-tab,html.xtc-by .aurora-tabs-tab .mt-4{font-size:15px!important}
html.xtc-by .aurora-tabs-nav{margin-bottom:6px!important}
html.xtc-by .square-container>.flex>div:first-child>div:nth-child(2){padding-top:4px!important;height:auto!important}
html.xtc-by .tab-right-content{display:none!important}
html.xtc-by .square-filter-item .aurora-form-item-label label{font-size:13px!important;height:auto!important}
html.xtc-by .quick-filter-button-enums-content>.aurora-btn{height:28px!important;font-size:13px!important}
html.xtc-by .desc-text{font-size:12px!important;margin:4px 0!important}
html.xtc-by .square-table-section .aurora-table-cell{font-size:13px!important}
html.xtc-by [class*="daren-cell"] [class*="title___"]{font-size:14px!important;font-weight:500}
html.xtc-by [class*="daren-cell"] .img-default-wrapper{width:44px!important;height:44px!important;min-width:44px!important}
html.xtc-by [class*="daren-cell"] .aurora-card-body{padding:4px 0!important}
html.xtc-by [class*="daren-cell"] .aurora-tag{font-size:11px!important;line-height:18px!important;padding:0 4px!important;margin:2px 4px 0 0!important}
html.xtc-by [class*="daren-cell"] ._daren-cell-desc{font-size:12px!important}
html.xtc-by .daren_info_rec_new_reason{font-size:12px!important}
/* ===== v3.55 达人主页：左资料卡 + 右 1040 数据面板 → 单列 ===== */
html.xtc-by .daren-profile-v2{flex-direction:column!important;min-width:0!important;width:100%!important;gap:10px}
html.xtc-by .daren-profile-v2>[class*="block-item"]{display:none!important}
html.xtc-by .daren-profile-v2>[class*="info-wrapper"]{position:static!important;width:100%!important;min-width:0!important;height:auto!important;overflow:visible!important}
html.xtc-by .daren-profile-v2 [class*="info-card___"]{width:100%!important;min-width:0!important;margin-bottom:10px!important;border-radius:10px!important}
html.xtc-by .daren-profile-v2 [class*="info-card___"]>div{width:100%!important}
html.xtc-by .live-board-v2{min-width:0!important;width:100%!important;flex-direction:column!important;margin:0!important}
html.xtc-by .live-board-v2 .board-tabs{min-width:0!important;width:100%!important;flex-wrap:wrap!important;height:auto!important;top:64px!important;z-index:5;padding:0 8px!important}
html.xtc-by .live-board-v2 .board-tabs .auxo-tabs-nav-wrap{overflow-x:auto!important;padding:0!important}
html.xtc-by .live-board-v2 .board-tabs .auxo-tabs-tab{margin:0 14px 0 0!important}
html.xtc-by .live-board-v2 .board-tabs>.flex{flex-wrap:wrap;gap:6px;padding:4px 0 8px}
html.xtc-by .live-board-v2 .content-box{width:100%!important;min-width:0!important;margin:10px 0 0!important;border-radius:10px!important}
html.xtc-by .live-board-v2 .content-box>div{padding:12px!important;width:auto!important}
html.xtc-by .live-board-v2 .card-title{flex-wrap:wrap!important;height:auto!important;gap:6px}
html.xtc-by .live-board-v2 .card-title-more{flex-wrap:wrap!important;gap:6px}
html.xtc-by [class*="match-data___"]{flex-wrap:wrap!important;height:auto!important;gap:4px 12px;padding:10px!important}
html.xtc-by [class*="match-data___"]>.auxo-space[style*="absolute"],html.xtc-by [class*="match-data___"]>.auxo-space:first-child{position:static!important}
html.xtc-by [class*="detail-data___"]{flex-direction:column!important;gap:10px}
html.xtc-by [class*="detail-data___"]>div{width:100%!important;min-width:0!important;overflow:hidden}
html.xtc-by [class*="history-content___"]{grid-template-columns:1fr 1fr!important;gap:8px!important}
html.xtc-by [class*="history-content-item___"]{width:auto!important;min-width:0!important}
html.xtc-by [class*="history-content-item___"] img{max-width:100%}
html.xtc-by [class*="ring-container___"]{flex-direction:column!important;height:auto!important}
html.xtc-by [class*="ring-container-item___"]{width:100%!important;min-width:0!important;overflow:hidden}
html.xtc-by [class*="ring-container-title___"]{height:auto!important}
html.xtc-by [class*="fans-data___"]{flex-wrap:wrap!important;height:auto!important}
html.xtc-by [class*="fans-data___"]>.auxo-space{width:50%!important;margin:4px 0!important}
/* 多选框列压窄（官方表格列宽内部算好，直接隐藏会错位） */
html.xtc-by .square-table-section col:first-child{width:32px!important;min-width:32px!important}
html.xtc-by .square-table-section .aurora-table-selection-column{padding:8px 4px!important}
html.xtc-by [class*="daren-cell"] .aurora-tag{display:inline-block!important}
/* 达人主页细节：顶栏白底；数据块数字并排 + 明细改成小标签（去掉只有 3 个点的雷达图）；历史内容单列；类目切换另起一行 */
html.xtc-by header.header-wrap,html.xtc-by header.header-wrap .header{background:#fff!important}
html.xtc-by [class*="detail-data___"]>div{height:auto!important;padding:12px!important;border:1px solid #f0f1f2;border-radius:8px;box-sizing:border-box}
html.xtc-by [class*="detail-data-container___"]{position:static!important;max-width:none!important;display:grid!important;grid-template-columns:1fr 1fr;column-gap:12px;height:auto!important}
html.xtc-by [class*="detail-data-container___"]>.card-title{grid-column:1/-1;margin-bottom:6px}
html.xtc-by [class*="detail-data-container___"]>div:nth-child(4){display:none!important}
html.xtc-by [class*="detail-data-container___"]>div:nth-child(2){grid-column:1;grid-row:2}
html.xtc-by [class*="detail-data-container___"]>div:nth-child(3){grid-column:1;grid-row:3}
html.xtc-by [class*="detail-data-container___"]>div:nth-child(5){grid-column:2;grid-row:2}
html.xtc-by [class*="detail-data-container___"]>div:nth-child(6){grid-column:2;grid-row:3}
html.xtc-by [class*="detail-data-container___"] [class*="detail-data-num___"]{font-size:20px!important;line-height:26px!important}
html.xtc-by [class*="detail-data___"] [class*="detail-data-chart___"]{display:none!important}
html.xtc-by [class*="detail-data-chart-label___"]{position:static!important;display:flex!important;flex-wrap:wrap;gap:6px;margin-top:10px;width:auto!important;height:auto!important}
html.xtc-by [class*="detail-data-chart-label___"]>div{position:static!important;display:flex;align-items:center;flex-wrap:wrap;gap:4px;padding:4px 8px;background:#f7f8fa;border-radius:6px;width:auto!important;height:auto!important;font-size:12px}
html.xtc-by [class*="detail-data-chart-label___"]>div br{display:none}
html.xtc-by [class*="detail-data-chart-label___"] [class*="label___"]{font-weight:500;color:#1f2329}
html.xtc-by [class*="history-content___"]{grid-template-columns:1fr!important}
html.xtc-by [class*="history-content-item___"]{padding:10px!important;overflow:hidden}
html.xtc-by [class*="history-content-item___"] [class*="content-data___"]{flex:1 1 auto;min-width:0}
html.xtc-by [class*="history-content-item___"] [class*="content-data___"]>div:first-child{max-width:none!important}
html.xtc-by [class*="history-content-item___"]>.mt-12{min-width:0;overflow:hidden}
html.xtc-by [class*="history-content-item___"]>.mt-12 *{min-width:0}
html.xtc-by [class*="history-content-item___"]>.mt-12>div:last-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
html.xtc-by [class*="ring-container-title___"] [class*="radio-group___"]{position:static!important;float:none!important;display:flex!important;margin:6px 0!important;transform:none!important}
html.xtc-by [class*="fans-data___"]>.auxo-space{width:100%!important}
html.xtc-by [class*="detail-data-chart-label___"]>div{inset:auto!important;transform:none!important;margin:0!important;left:auto!important;top:auto!important;right:auto!important;bottom:auto!important}
html.xtc-by [class*="detail-data-container___"]::before,html.xtc-by [class*="detail-data-container___"]::after,html.xtc-by [class*="detail-data___"]>div::before,html.xtc-by [class*="detail-data___"]>div::after{display:none!important}
html.xtc-by [class*="history-content-item___"] [class*="content-data___"]>div:last-child{gap:6px 16px!important}
html.xtc-by [class*="daren-cell"] .aurora-card-body>div{display:flex!important;gap:8px!important}
html.xtc-by [class*="daren-cell"] .aurora-card-body>div>div:first-child{width:44px!important;min-width:44px!important;max-width:44px!important;margin:0!important;flex:none!important}
html.xtc-by [class*="daren-cell"] .aurora-card-body>div>div:nth-child(2){flex:1 1 auto!important;min-width:0!important;margin:0!important}
html.xtc-by .square-table-section .aurora-table-cell-fix-left{padding-left:4px!important}
/* ===== v3.56 达人主页其他标签页（场景/粉丝/带货分析、评价详情）===== */
html.xtc-by .live-board-v2>*,html.xtc-by .live-board-v2 .content-block{min-width:0!important;max-width:100%!important;width:auto!important;box-sizing:border-box}
html.xtc-by .live-board-v2 .content-block{margin:10px 0 0!important;padding:12px!important;border-radius:10px!important}
html.xtc-by .live-board-v2{overflow-x:hidden!important}
html.xtc-by .data-overview-core{flex-wrap:wrap!important;gap:10px 0;height:auto!important}
html.xtc-by .data-overview-core__item{width:50%!important;min-width:0!important;flex:none!important;margin:0!important;padding:0!important}
html.xtc-by .data-overview-core__item .data-overview-dashboard-items-item{min-width:0!important;padding-left:6px!important}
html.xtc-by .data-overview-dashboard-items-item__newValue{font-size:18px!important}
html.xtc-by .data-overview-dashboard-items-item__newValue span[style*="nowrap"]{white-space:normal!important}
html.xtc-by .data-overview-panels{flex-direction:column!important;gap:12px;height:auto!important}
html.xtc-by .data-overview-panel{width:100%!important;min-width:0!important;padding:0!important;border:0!important}
html.xtc-by .data-overview-panel__content{width:auto!important;padding:0!important}
html.xtc-by .data-overview-dashboard-items{flex-wrap:wrap!important;height:auto!important;width:auto!important}
html.xtc-by .data-overview-dashboard-items>.data-overview-dashboard-items-item{width:33.33%!important;min-width:0!important;flex:none!important;height:auto!important;padding:6px 4px 6px 0!important;box-sizing:border-box}
html.xtc-by .data-overview-dashboard-items-item__label{white-space:normal!important;height:auto!important;line-height:16px!important;font-size:12px!important}
html.xtc-by [class*="key-data___"]{width:100%!important}
html.xtc-by [class*="key-data-desc"]{width:auto!important;flex-wrap:wrap}
html.xtc-by .live-board-v2 .auxo-table-wrapper,html.xtc-by .live-board-v2 .aurora-table-wrapper{max-width:100%;overflow-x:auto!important}
html.xtc-by .live-board-v2 .auxo-table-content,html.xtc-by .live-board-v2 .aurora-table-content,html.xtc-by .live-board-v2 .auxo-table-container,html.xtc-by .live-board-v2 .aurora-table-container{overflow-x:auto!important}
html.xtc-by .his-comment-overview-allrating,html.xtc-by .his-comment-overview-rating{flex-wrap:wrap!important;height:auto!important;width:100%!important}
html.xtc-by .his-comment-overview-rating .rating-seperator{display:none!important}
html.xtc-by .his-comment-other-rating{flex-direction:column!important;align-items:flex-start!important;width:100%!important;height:auto!important;padding:6px 0 0!important}
html.xtc-by .his-comment-other-rating .daren-profile__score_progress{width:100%!important;margin:2px 0!important}
html.xtc-by .his-comment-category-wrapper{flex-wrap:wrap!important;height:auto!important;width:auto!important}
html.xtc-by .his-comment-category{flex-wrap:wrap!important;width:auto!important}
html.xtc-by .his-comment-card-shop{max-width:100%!important;width:auto!important}
html.xtc-by [class*="productName___"]{max-width:100%!important;white-space:normal!important;text-align:left;height:auto!important}
/* 手机上点历史视频：官方「鼠标悬停预览」浮窗(z1030)会叠在大播放器(z1000)上面 → 不显示 */
html.xtc-by .video-popover-overlay{display:none!important}
/* 场景分析、粉丝分析是宽屏图表/表格：不硬压，保持原排版、在卡片里左右滑（压窄会竖排叠字，且官方一改版就乱） */
html.xtc-by .live-board-v2>.content-box:has(>.fans-analysis)>.tabs{min-width:0!important;overflow-x:auto}
/* 评价详情：评论卡片网格 → 单列 */
html.xtc-by .his-comment-content{min-width:0!important;width:100%!important}
html.xtc-by .his-comment-display{grid-template-columns:1fr!important;width:100%!important;gap:10px!important}
html.xtc-by .his-comment-card-shop{width:100%!important;max-width:100%!important}
html.xtc-by .his-comment-card-shop .his-comment-card{width:auto!important;margin:0!important}
/* v3.57 窄屏（360）：整页不许横滑；标签栏/通知条限宽；达人信息列再紧凑，右侧至少露两列数据 */
html.xtc-by #portal{overflow-x:hidden!important}
html.xtc-by .square-container .aurora-tabs,html.xtc-by .square-container .aurora-tabs-nav{max-width:100%!important;min-width:0!important}
html.xtc-by .square-container .aurora-tabs-nav-wrap{max-width:100%!important}
html.xtc-by [class*="top-notice"]{max-width:100%!important;min-width:0!important;white-space:normal!important;flex-wrap:wrap!important;height:auto!important}
html.xtc-by [class*="top-notice"] span{white-space:normal!important;max-width:100%}
html.xtc-by [class*="daren-cell"] .img-default-wrapper{width:36px!important;height:36px!important;min-width:36px!important}
html.xtc-by [class*="daren-cell"] .aurora-card-body>div>div:first-child{width:36px!important;min-width:36px!important;max-width:36px!important}
html.xtc-by [class*="daren-cell"] .aurora-card-body>div{gap:6px!important}
html.xtc-by [class*="daren-cell"] [class*="title___"]{font-size:13px!important;line-height:18px}
html.xtc-by [class*="daren-cell"] ._daren-cell-desc{font-size:11px!important;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
html.xtc-by [class*="daren-cell"] .aurora-tag{font-size:10.5px!important;line-height:16px!important;padding:0 3px!important;margin:2px 3px 0 0!important}
html.xtc-by .daren_info_rec_new_reason{font-size:11px!important}
html.xtc-by .square-table-section .aurora-table-cell{padding:6px 4px!important}
/* ===== v3.58 达人广场卡片版：官方表格挪到屏幕外（保留，用于加载下一页），插件画卡片 ===== */
html.xtc-by-sq .select_peoples_table{position:absolute!important;left:-9999px!important;top:0!important;width:400px!important;height:700px!important;overflow:hidden!important;visibility:hidden!important;pointer-events:none!important}
html.xtc-by-sq .square-container:has(.select_peoples_table){position:relative!important;overflow:hidden!important}
#xtc-by-cards{display:flex;flex-direction:column;gap:10px;margin:6px 0 0}
.xtc-bc{background:#fff;border:1px solid #eef0f3;border-radius:12px;padding:12px;box-shadow:0 1px 3px rgba(0,0,0,.04);cursor:pointer}
.xtc-bc:active{background:#f7f8fa}
.xtc-bc-h{display:flex;gap:10px;align-items:flex-start}
.xtc-bc-av{width:48px;height:48px;border-radius:50%;object-fit:cover;flex:none;background:#f2f3f5}
.xtc-bc-hi{flex:1;min-width:0}
.xtc-bc-n{display:flex;align-items:center;flex-wrap:wrap;gap:4px 6px;line-height:20px}
.xtc-bc-n b{font-size:15px;font-weight:600;color:#1f2329;word-break:break-all}
.xtc-bc-n i{font-style:normal;font-size:11px;line-height:16px;padding:0 5px;border-radius:4px}
.xtc-bc-lv{background:#fbf0e4;color:#a0672d}
.xtc-bc-dh{background:#f3eefe;color:#6f42c1}
.xtc-bc-s{font-size:12px;color:#8f959e;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.xtc-bc-t{display:flex;flex-wrap:wrap;gap:4px;margin-top:5px}
.xtc-bc-t span{font-size:11px;line-height:17px;padding:0 5px;border-radius:4px;border:1px solid #d6e4ff;color:#1966ff;background:#f5f8ff}
.xtc-bc-t span.g{border-color:#c9ebd2;color:#1a9b46;background:#f3fbf5}
.xtc-bc-g{display:grid;grid-template-columns:repeat(3,1fr);gap:8px 6px;margin-top:10px;padding-top:10px;border-top:1px dashed #eef0f3}
.xtc-bc-g div{min-width:0}
.xtc-bc-g em{display:block;font-style:normal;font-size:11px;color:#8f959e;line-height:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.xtc-bc-g strong{display:block;font-size:14px;font-weight:600;color:#1f2329;line-height:20px;margin-top:1px;word-break:break-all}
.xtc-bc-empty,#xtc-by-more{text-align:center;color:#8f959e;font-size:12px;padding:14px 0}
/* v3.59 卡片版排序栏：横向滑动的一排按钮 */
#xtc-by-sort{display:flex;align-items:center;gap:6px;overflow-x:auto;scrollbar-width:none;margin:4px 0 2px;padding:2px 0}
#xtc-by-sort::-webkit-scrollbar{display:none}
#xtc-by-sort span{flex:none;font-size:12px;color:#8f959e}
#xtc-by-sort button{flex:none;font-size:12px;line-height:26px;height:28px;padding:0 10px;border-radius:14px;border:1px solid #e5e6eb;background:#fff;color:#1f2329;white-space:nowrap}
#xtc-by-sort button.on{border-color:#1966ff;color:#1966ff;background:#f0f5ff;font-weight:500}
/* v3.59 达人主页表格 → 卡片（.xtc-tc 由 JS 标记，每格 data-xl=表头名） */
html.xtc-by .xtc-tc,html.xtc-by .xtc-tc .auxo-table,html.xtc-by .xtc-tc .aurora-table,html.xtc-by .xtc-tc [class*="table-container"],html.xtc-by .xtc-tc [class*="table-content"]{overflow:visible!important;width:100%!important;min-width:0!important;max-width:100%!important}
html.xtc-by .xtc-tc table{display:block!important;width:100%!important;min-width:0!important;table-layout:auto!important}
html.xtc-by .xtc-tc colgroup{display:none!important}
html.xtc-by .xtc-tc thead,html.xtc-by .xtc-tc tbody{display:block!important}
html.xtc-by .xtc-tc thead tr{display:flex!important;flex-wrap:wrap;gap:6px;margin-bottom:8px}
html.xtc-by .xtc-tc thead th{display:none!important}
html.xtc-by .xtc-tc thead th[class*="has-sorters"]{display:flex!important;position:static!important;width:auto!important;padding:3px 10px!important;border:1px solid #e5e6eb!important;border-radius:14px;background:#fff!important;font-size:12px!important;line-height:18px}
html.xtc-by .xtc-tc thead th[aria-sort]{border-color:#1966ff!important;color:#1966ff!important;background:#f0f5ff!important}
html.xtc-by .xtc-tc thead th[class*="has-sorters"]::before{display:none!important}
html.xtc-by .xtc-tc tbody tr{display:grid!important;grid-template-columns:1fr 1fr;gap:8px 12px;border:1px solid #eef0f3;border-radius:12px;padding:10px 12px;margin:0 0 10px;background:#fff!important}
html.xtc-by .xtc-tc tbody tr[class*="measure-row"],html.xtc-by .xtc-tc tbody tr[aria-hidden="true"]{display:none!important}
html.xtc-by .xtc-tc tbody td{display:block!important;position:static!important;width:auto!important;min-width:0!important;max-width:none!important;padding:0!important;border:0!important;text-align:left!important;background:transparent!important;white-space:normal!important;word-break:break-all;font-size:13px}
html.xtc-by .xtc-tc tbody td:first-child{grid-column:1/-1}
html.xtc-by .xtc-tc tbody td[data-xl]:not(:first-child)::before{content:attr(data-xl);display:block;font-size:11px;color:#8f959e;line-height:15px;margin-bottom:1px}
html.xtc-by .xtc-tc tbody td *{max-width:100%!important;white-space:normal!important}
html.xtc-by .xtc-tc tbody td [style*="width"]{width:auto!important}
html.xtc-by .xtc-tc tbody td img{flex:none}
html.xtc-by .xtc-tc tbody tr td[class*="placeholder"]{grid-column:1/-1}
html.xtc-by .xtc-tc tbody td .smaller-image{width:48px!important;height:48px!important;min-width:48px!important;flex:none!important;position:relative!important;border-radius:6px;overflow:hidden}
html.xtc-by .xtc-tc tbody td .goods-info{display:flex!important;align-items:center;gap:10px}
html.xtc-by .xtc-tc tbody td div[style*="justify-content"]{justify-content:flex-start!important}
html.xtc-by .xtc-tc tbody td span[style*="nowrap"]{white-space:nowrap!important}
/* v3.59 场景分析不再整块横滑（表格已变卡片）：整体/流量/带货数据小卡片竖排，趋势切换按钮换行，图表在自己框里横滑 */
html.xtc-by .live-board-v2 *:has(>[class*="key-data___"]){display:flex!important;flex-direction:column!important;gap:10px!important;width:100%!important;height:auto!important}
html.xtc-by [class*="key-data___"]{width:100%!important;max-width:100%!important;margin:0!important}
html.xtc-by [class*="key-data___"] .auxo-row{flex-wrap:wrap!important}
html.xtc-by [class*="key-data___"] .auxo-col{flex:0 0 33.33%!important;max-width:33.33%!important;margin-bottom:8px}
html.xtc-by .live-board-v2 .auxo-radio-group{display:flex!important;flex-wrap:wrap!important;gap:4px;height:auto!important}
html.xtc-by .live-board-v2 .auxo-radio-button-wrapper{white-space:nowrap!important;height:auto!important;line-height:26px!important;padding:0 10px!important}
html.xtc-by .live-board-v2 div:has(>canvas){max-width:100%!important}
html.xtc-by .live-board-v2 *:has(>div>canvas){max-width:100%!important;overflow-x:auto!important}
html.xtc-by .live-board-v2 .card-title,html.xtc-by .live-board-v2 [class*="title"]:has(.auxo-radio-group){flex-wrap:wrap!important;height:auto!important;gap:6px}
html.xtc-by .live-board-v2 .content-box>.auxo-row{flex-wrap:wrap!important;margin:0 0 12px!important;row-gap:12px}
html.xtc-by .live-board-v2 .content-box>.auxo-row>.auxo-col{flex:0 0 100%!important;max-width:100%!important;padding:0!important}
html.xtc-by .live-board-v2 .content-box>.auxo-row>.auxo-col>div{width:100%!important;max-width:100%!important}
html.xtc-by [class*="key-data-content"]{padding:10px!important}
html.xtc-by [class*="key-data-desc"]{flex-wrap:wrap}
/* 粉丝分析也不横滑：图表按屏宽重画，趋势数据换行 */
html.xtc-by .fans-analysis,html.xtc-by .fans-analysis *:not(canvas){max-width:100%!important}
html.xtc-by .fans-analysis [class*="flex"],html.xtc-by .fans-analysis-trending-data,html.xtc-by .fans-analysis-trending-data__item{flex-wrap:wrap!important;height:auto!important}
html.xtc-by .fans-analysis .auxo-row>.auxo-col{flex:0 0 100%!important;max-width:100%!important}
html.xtc-by .fans-analysis :has(> * canvas):has(> * + * canvas){display:flex!important;flex-direction:column!important;flex-wrap:nowrap!important;gap:16px}
html.xtc-by .fans-analysis :has(> * canvas):has(> * + * canvas)>*{flex:0 0 auto!important;width:100%!important;max-width:100%!important;margin:0!important}
/* ===== v3.60 用户回报的一批问题 ===== */
/* 标签栏不再吸顶（吸顶时会盖住评分等内容，左侧还有灰色阴影） */
html.xtc-by .live-board-v2 .board-tabs{position:static!important}
html.xtc-by .live-board-v2 .board-tabs .auxo-tabs-nav::before,html.xtc-by .live-board-v2 .board-tabs .auxo-tabs-nav::after,html.xtc-by .live-board-v2 .board-tabs .auxo-tabs-nav-wrap::before,html.xtc-by .live-board-v2 .board-tabs .auxo-tabs-nav-wrap::after{display:none!important}
/* 评价详情：全部/好评/中评/差评一行放下 */
html.xtc-by .his-comment-category .rate-tab{padding:0 10px 0 0!important;width:auto!important}
html.xtc-by .his-comment-category .rate-tab::after{display:none!important}
/* 图表：官方给外框写死像素宽度 → 占满（JS 再让 echarts 按新宽度重画） */
/* 带货分析筛选区：搜索框不再压住「带货商品/合作店铺」；筛选项不限高（第 4 行被切）；标题列收窄 */
html.xtc-by .sell-analysis-filter [class*="containerHeader"]{position:static!important;width:100%!important;margin:0 0 8px!important}
html.xtc-by .sell-analysis-filter [class*="searchInput"],html.xtc-by .sell-analysis-filter .auxo-sp-input{width:100%!important}
html.xtc-by .sell-analysis-filter [class*="selectorItems"]{height:auto!important;overflow:visible!important;flex-direction:column!important}
html.xtc-by .sell-analysis-filter [class*="selectorItem___"]{width:100%!important;flex-wrap:nowrap!important}
html.xtc-by .sell-analysis-filter [class*="selectorItemTitle"]{width:68px!important;min-width:68px!important;flex:none!important}
html.xtc-by .sell-analysis-filter [class*="selector_list_container"]{flex:1 1 auto!important;width:auto!important;min-width:0!important}
html.xtc-by .sell-analysis-filter [class*="selectorItem___"]:not([class*="Fold"]) [class*="selector_list_container"]{height:auto!important}
html.xtc-by .sell-analysis-filter [class*="container___"]{padding-top:8px!important}
/* 相似达人推荐（JS 标记 .xtc-sim）：取消固定高度，卡片一行一张 */
html.xtc-by .xtc-sim{height:auto!important}
html.xtc-by .xtc-sim>:not(.card-title){display:flex!important;flex-direction:column!important;flex-wrap:nowrap!important;gap:10px!important;height:auto!important;width:100%!important;overflow:visible!important}
html.xtc-by .xtc-sim>:not(.card-title)>*{width:100%!important;max-width:100%!important;min-width:0!important;flex:none!important;margin:0!important;box-sizing:border-box}
html.xtc-by .xtc-sim>:not(.card-title)>*>*{flex-wrap:nowrap}
html.xtc-by .sell-analysis-filter [class*="selectorItemFold"] [class*="selector_list_container"]{overflow:hidden!important}
/* v3.60 复检修：直播卡片里的链接左对齐；流量结构标题不折行；「更多」不竖排；粉丝分析子标签不折行 */
html.xtc-by .xtc-tc tbody td .flex,html.xtc-by .xtc-tc tbody td [class*="flex"]{justify-content:flex-start!important;text-align:left!important}
html.xtc-by .xtc-tc tbody td a,html.xtc-by .xtc-tc tbody td [class*="link"]{display:inline!important;text-align:left!important;white-space:normal!important}
html.xtc-by [class*="traffic-chart___"]>.flex{flex-wrap:wrap!important;gap:4px 10px}
html.xtc-by [class*="traffic-chart___"]>.flex>*:first-child,html.xtc-by [class*="key-chart-title"]>*:first-child{white-space:nowrap!important;flex:none!important}
html.xtc-by .sell-analysis-filter [class*="foldIcon"]{flex:none!important;white-space:nowrap!important;width:auto!important;writing-mode:horizontal-tb!important}
html.xtc-by .sell-analysis-filter [class*="foldIcon"] *{white-space:nowrap!important}
html.xtc-by .live-board-v2 .tabs-text,html.xtc-by .live-board-v2 .tabs{display:flex!important;flex-wrap:nowrap!important;overflow-x:auto!important;scrollbar-width:none}
html.xtc-by .live-board-v2 .tabs-text>*,html.xtc-by .live-board-v2 .tabs>*{flex:none!important;white-space:nowrap!important}
html.xtc-by .xtc-tc tbody td:has(a),html.xtc-by .xtc-tc tbody td:has([class*="link"]){grid-column:1/-1}
html.xtc-by .xtc-tc tbody td a,html.xtc-by .xtc-tc tbody td [class*="link"]{word-break:keep-all!important}
html.xtc-by .xtc-tc tbody td:not(:first-child):has(img){grid-column:1/-1}
html.xtc-by .xtc-sim .auxo-card-body>.flex,html.xtc-by .xtc-sim .auxo-card-body .flex-grow-1{width:100%!important;max-width:100%!important;min-width:0!important}
html.xtc-by .xtc-sim .auxo-card-body .flex-grow-1 *{white-space:nowrap!important}
html.xtc-by .xtc-sim .auxo-card-body [style*="width"]:not(.smaller-image){width:auto!important}
html.xtc-by .xtc-tc tbody td:not(:first-child):has(img) :not(:has(img)){white-space:nowrap!important;word-break:keep-all!important}`;
    let root = null, btn = null, pfResized = false, pfTab = '';
    const fltLabel = () => { const fb = document.getElementById('xtc-by-flt'); if (fb) fb.innerHTML = root.classList.contains('xtc-by-flt') ? '<span>收起筛选</span><b>▲</b>' : '<span>筛选条件</span><b>▼</b>'; };
    const boot = () => {   // document-start 时根节点可能还没生成：等它出现再挂样式
      root = document.documentElement; if (!root) return setTimeout(boot, 30);
      const st = document.createElement('style'); st.id = 'xtc-by-css'; st.textContent = BY_CSS; root.appendChild(st);
      sync(); setInterval(sync, 800);   // 单页应用切路由不刷新页面，定时对一下路径（只做类名切换，开销可忽略）
    };
    const closeNav = () => root.classList.remove('xtc-by-nav');
    const sync = () => {
      const sq = /\/servicehall\/daren-square/.test(location.pathname), pf = /\/servicehall\/daren-profile/.test(location.pathname), on = sq || pf;
      root.classList.toggle('xtc-by', on); root.classList.toggle('xtc-by-sq', sq);
      if (!pf) pfResized = false;
      if (!on) { closeNav(); if (btn) btn.style.display = 'none'; return; }
      if (!btn && document.body) {
        btn = document.createElement('button'); btn.id = 'xtc-by-btn'; btn.type = 'button'; btn.textContent = '☰'; btn.title = '菜单';
        btn.addEventListener('click', e => { e.stopPropagation(); root.classList.toggle('xtc-by-nav'); });
        document.body.appendChild(btn);
      }
      if (btn) btn.style.display = '';
      const qf = sq && document.querySelector('.quick-filter');   // 筛选区收进「筛选」按钮，第一屏直接看到达人
      if (qf && !document.getElementById('xtc-by-flt')) {
        const fb = document.createElement('button'); fb.id = 'xtc-by-flt'; fb.type = 'button';
        fb.addEventListener('click', () => { root.classList.toggle('xtc-by-flt'); fltLabel(); });
        qf.parentNode.insertBefore(fb, qf); fltLabel();
      }
      if (pf) tablesToCards();
      const tabKey = pf ? [...document.querySelectorAll('.live-board-v2 .auxo-tabs-tab-active, .live-board-v2 .auxo-radio-button-wrapper-checked')].map(e => e.textContent).join('|') : '';
      if (pf && document.querySelector('.live-board-v2') && (!pfResized || tabKey !== pfTab)) { pfResized = true; pfTab = tabKey; for (const t of [300, 1200]) setTimeout(() => PW.dispatchEvent(new Event('resize')), t); }   // 改成单列后、切标签后，让图表按新宽度重画   // 改成单列后让图表按新宽度重画
      if (sq) cardsDraw();
      const ok = document.querySelector('#mobileModal .mobile-modal-footer');   // 「建议您使用 PC 谷歌浏览器访问」→ 替用户点「我知道了」
      if (ok && ok.offsetParent !== null) ok.click();
    };
    document.addEventListener('click', e => {   // 抽屉开着：点外面关；点了菜单项也收起（等页面切换）
      if (!root || !root.classList.contains('xtc-by-nav')) return;
      const side = e.target.closest && e.target.closest('aside.auxo-layout-sider');
      if (!side) { closeNav(); return; }
      if (e.target.closest('.auxo-menu-item')) setTimeout(closeNav, 250);
    }, true);
    document.addEventListener('play', e => { if (e.target.closest && e.target.closest('.video-popover-overlay') && root && root.classList.contains('xtc-by')) e.target.pause(); }, true);   // 隐藏的悬停预览浮窗别在后台出声
    // ---- v3.58 达人广场卡片版：官方表格在手机上「达人信息」和数据列抢宽度，怎么排都要左右滑 → 插件自己画卡片 ----
    // 数据只用页面自己请求回来的 search_feed_author（不额外发请求）；官方表格挪到屏幕外但保留，滑到底时替它滚到底，由官方照常加载下一页
    const CARD = { list: [], type: 1, more: false, total: 0, loading: false, ver: 0, gen: 0, state: 'loading', err: '' };   // state：loading 等首页结果 / ok / err
    const FEED_RE = /\/square\/search_feed_author/;
    const feedReq = body => { try { return typeof body === 'string' ? JSON.parse(body) : {}; } catch (e) { return {}; } };
    const feedGen = body => {
      const r = feedReq(body);
      if ((+r.page || 1) === 1 || r.refresh) { CARD.gen++; CARD.list = []; CARD.state = 'loading'; CARD.more = false; CARD.ver++; setTimeout(cardsDraw, 0); }   // 换条件：先显示「加载中」
      return CARD.gen;
    };   // 换条件/排序/标签 = 新一代；旧一代还没回来的翻页结果丢掉
    const onFeed = (body, text, gen) => {
      let j = null; const req = feedReq(body);
      try { j = JSON.parse(text); } catch (e) {}
      CARD.loading = false;
      if (gen !== CARD.gen) return;
      if (!j || j.code !== 0 || !j.data) {   // 接口报错：如实显示官方返回的原文，不再一直「加载中」
        if ((+req.page || 1) === 1 || req.refresh || !CARD.list.length) { CARD.state = 'err'; CARD.err = (j && (j.msg || j.message)) || (text ? String(text).slice(0, 80) : '没有返回数据'); CARD.more = false; CARD.ver++; setTimeout(cardsDraw, 0); }
        return;
      }
      CARD.state = 'ok';
      const page = +req.page || 1;
      if (page === 1 || req.refresh) CARD.list = [];
      CARD.type = +req.type || 1;
      CARD.list.push(...(j.data.list || []));
      CARD.more = !!j.data.has_more; CARD.total = +j.data.total || 0; CARD.ver++;
      setTimeout(cardsDraw, 0);
    };
    {   // 网页自己的 fetch / XHR 加个旁听（只读响应，不改请求）
      const XO = PW.XMLHttpRequest && PW.XMLHttpRequest.prototype;
      if (XO && !XO.__xtcBy) {
        XO.__xtcBy = true;
        const op = XO.open, sd = XO.send;
        XO.open = function (m, u) { this.__xtcU = String(u || ''); return op.apply(this, arguments); };
        XO.send = function (b) {
          if (FEED_RE.test(this.__xtcU || '')) { CARD.loading = true; const g = feedGen(b); this.addEventListener('load', () => { try { onFeed(b, this.responseText, g); } catch (e) {} }); }
          return sd.apply(this, arguments);
        };
      }
      const F0 = PW.fetch;
      if (F0 && !F0.__xtcBy) {
        const f = function (u, o) {
          const url = String((u && u.url) || u || '');
          const p = F0.apply(this, arguments);
          if (FEED_RE.test(url)) { CARD.loading = true; const g = feedGen(o && o.body); p.then(r => r.clone().text()).then(t => onFeed(o && o.body, t, g)).catch(() => { CARD.loading = false; }); }
          return p;
        };
        f.__xtcBy = true; PW.fetch = f;
      }
    }
    {   // 官方每翻一页都会把页面 smooth 滚回表格顶部（#portal.scrollTo top≈800）：卡片模式下是「一加载更多就跳回上面」→ 替它翻页后 5 秒内拦掉
      const EP = PW.Element && PW.Element.prototype;
      if (EP && !EP.__xtcByST) {
        EP.__xtcByST = true;
        for (const f of ['scrollTo', 'scroll']) {
          const o = EP[f];
          EP[f] = function () { if (this.id === 'portal' && CARD.lmAt && Date.now() - CARD.lmAt < 5000 && document.documentElement.classList.contains('xtc-by-sq')) return; return o.apply(this, arguments); };
        }
      }
    }
    const escH = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
    // 格式与官方表格逐格对过：粉丝 1.29万 / 1,189.24万（带千分位）；结算区间 ¥1万-2.5万、¥500万-1000万（「万」前不加逗号）、只有下限写 ¥1000万+
    const wan = (v, grp) => (v / 1e4).toLocaleString('en-US', { maximumFractionDigits: 2, useGrouping: grp }) + '万';
    const num = (v, grp = true) => { v = +v || 0; return v >= 1e4 ? wan(v, grp) : v.toLocaleString('en-US'); };
    const fans = v => num(v);
    const plain = v => { v = +v || 0; return v >= 1e4 ? wan(v, false) : String(v); };   // 「xx+」写法官方不加逗号：1000+、¥1000万+
    const cnt = v => (+v || 0) === 0 ? '-' : num(v);   // 图文、橱窗的次数/个数为 0 时官方显示「-」（直播、视频显示 0，官方自己不统一，逐格对过）
    const rng = (lo, hi, pre) => (+hi || 0) === 0 && (+lo || 0) > 0 ? `${pre || ''}${plain(lo)}+` : `${pre || ''}${num(lo, false)}-${num(hi, false)}`;
    const sale = (o, pre) => !o ? '-' : o.sale_status === 1 ? '达人未授权' : o.sale_status === 2 ? '-' : (o.sale_value ? (pre || '¥') + num(o.sale_value) : rng(o.sale_low, o.sale_high, pre == null ? '¥' : pre));
    const st = (status, lo, hi, pre) => status === 1 ? '达人未授权' : status === 2 ? '-' : rng(lo, hi, pre);
    // 各标签下卡片里显示哪些格（顺序 = 官方表格列顺序，名字与表头一致）
    const CELLS = {
      1: a => [['粉丝指数', fans(a.author_base.fans_num)], ['结算总额', sale(a.sale_info.total_sales_settle)], ['直播结算总额', sale(a.sale_info.live_total_sales_settle)], ['视频结算总额', sale(a.sale_info.video_total_sales_settle)], ['图文结算总额', sale(a.sale_info.image_text_total_sales_settle)], ['橱窗结算总额', sale(a.sale_info.window_total_sales_settle)]],
      3: a => { const v = a.author_video || {}; return [['粉丝指数', fans(a.author_base.fans_num)], ['视频结算总额', sale(a.sale_info.video_total_sales_settle)], ['单视频结算额', st(v.video_sale_status_settle, v.video_sale_low_settle, v.video_sale_high_settle, '¥')], ['视频观看次数', num(v.watching_times)], ['视频数', num(v.all_video_num_30d)], ['视频GPM', st(v.gpm_status_settle, v.gpm_low_settle, v.gpm_high_settle)]]; },
      2: a => { const v = a.author_live || {}; return [['粉丝指数', fans(a.author_base.fans_num)], ['直播结算总额', sale(a.sale_info.live_total_sales_settle)], ['场均直播结算额', st(v.sale_status_settle, v.sale_low_settle, v.sale_high_settle, '¥')], ['直播观看次数', num(v.watching_times)], ['直播场次', num(v.all_live_num_30d)], ['直播GPM', st(v.gpm_status_settle, v.gpm_low_settle, v.gpm_high_settle)]]; },
      4: a => { const v = a.author_image_text || {}; return [['粉丝指数', fans(a.author_base.fans_num)], ['图文结算总额', sale(a.sale_info.image_text_total_sales_settle)], ['单图文结算额', st(v.sale_status_settle, v.sale_low_settle, v.sale_high_settle, '¥')], ['图文观看次数', cnt(v.watching_times)], ['图文数', cnt(v.all_image_text_num_30d)], ['图文GPM', st(v.gpm_status_settle, v.gpm_low_settle, v.gpm_high_settle)]]; },
      5: a => { const v = a.author_window || {}; return [['粉丝指数', fans(a.author_base.fans_num)], ['橱窗结算总额', sale(a.sale_info.window_total_sales_settle)], ['橱窗订单数', st(v.status, v.order_low, v.order_high)], ['橱窗出单商品数', cnt(v.product_num)]]; },
    };
    const tagCls = t => /潜力|优选/.test(t) ? 'g' : /黑马/.test(t) ? 'k' : 'b';
    const card = a => {
      const b = a.author_base || {}, t = a.author_tag || {};
      const tags = (t.author_rec_reasons || []).map(r => r && r.reason).filter(Boolean);
      const cells = (CELLS[CARD.type] || CELLS[1])(a);
      const cate = (t.main_cate || []).join('/');
      return `<div class="xtc-bc" data-uid="${escH(b.uid)}">
        <div class="xtc-bc-h"><img class="xtc-bc-av" src="${escH(b.avatar)}" loading="lazy" referrerpolicy="no-referrer" alt="">
          <div class="xtc-bc-hi"><div class="xtc-bc-n"><b>${escH(b.nickname)}</b>${b.author_level ? `<i class="xtc-bc-lv">LV${+b.author_level}</i>` : ''}${t.dark_horse ? '<i class="xtc-bc-dh">黑马达人</i>' : ''}</div>
          <div class="xtc-bc-s">${escH([cate, b.city].filter(Boolean).join(' · '))}</div>
          ${tags.length ? `<div class="xtc-bc-t">${tags.map(x => `<span class="${tagCls(x)}">${escH(x)}</span>`).join('')}</div>` : ''}</div></div>
        <div class="xtc-bc-g">${cells.map(([k, v]) => `<div><em>${escH(k)}</em><strong>${escH(v)}</strong></div>`).join('')}</div></div>`;
    };
    let drawnVer = -1, drawnN = 0, cardsBox = null, sentinel = null, io = null, sortBar = null, sortKey = '';
    // 排序：卡片上方一排按钮 = 官方表格里能排序的列；点按钮就是替用户点藏起来的官方表头（降序→升序→取消，由官方重新请求，结果与电脑版一致）
    const sortHeads = () => [...document.querySelectorAll('.select_peoples_table .aurora-table-thead th.aurora-table-column-has-sorters')];
    const drawSort = () => {
      const hs = sortHeads();
      const key = hs.map(t => t.textContent.trim() + ':' + (t.getAttribute('aria-sort') || '')).join('|');
      if (key === sortKey && sortBar && sortBar.isConnected) return;
      sortKey = key;
      if (!sortBar || !sortBar.isConnected) {
        sortBar = document.createElement('div'); sortBar.id = 'xtc-by-sort';
        sortBar.addEventListener('click', e => {
          const b = e.target.closest('button[data-h]'); if (!b) return;
          const th = sortHeads().find(t => t.textContent.trim() === b.dataset.h);
          if (th) { th.click(); setTimeout(() => { sortKey = ''; drawSort(); }, 50); }
        });
        cardsBox.before(sortBar);
      }
      sortBar.innerHTML = hs.length ? '<span>排序</span>' + hs.map(t => { const h = t.textContent.trim(), a = t.getAttribute('aria-sort'); return `<button type="button" data-h="${escH(h)}"${a ? ' class="on"' : ''}>${escH(h)}${a === 'descending' ? ' ↓' : a === 'ascending' ? ' ↑' : ''}</button>`; }).join('') : '';
    };
    const loadMore = () => {   // 替官方表格滚到底 → 官方自己请求下一页（不自己发请求）
      if (!CARD.more || CARD.loading) return;
      const tb = document.querySelector('.select_peoples_table .aurora-table-body');
      if (!tb) return;
      CARD.loading = true; CARD.lmAt = Date.now(); setTimeout(() => { CARD.loading = false; }, 8000);
      tb.scrollTop = tb.scrollHeight; tb.dispatchEvent(new Event('scroll'));
    };
    function cardsDraw() {
      if (!root || !root.classList.contains('xtc-by-sq')) return;
      const tbl = document.querySelector('.select_peoples_table');
      if (!tbl) return;
      if (!cardsBox || !cardsBox.isConnected) {
        cardsBox = document.createElement('div'); cardsBox.id = 'xtc-by-cards';
        cardsBox.addEventListener('click', e => { const c = e.target.closest('.xtc-bc'); if (c && c.dataset.uid) location.href = '/dashboard/servicehall/daren-profile?uid=' + encodeURIComponent(c.dataset.uid); });
        tbl.parentNode.insertBefore(cardsBox, tbl); drawnVer = -1; drawnN = 0;
        sentinel = document.createElement('div'); sentinel.id = 'xtc-by-more';
        cardsBox.after(sentinel);
        // 快到底了就加载：跟着滚动实时判断（以前用 IntersectionObserver，只在「进入视野」那一刻响一次，撞上首屏加载被跳过后就再也不翻页）
        if (!io) { io = true; document.addEventListener('scroll', () => { if (sentinel && sentinel.isConnected && sentinel.getBoundingClientRect().top < innerHeight + 800) loadMore(); }, { capture: true, passive: true }); }
      }
      drawSort();
      if (drawnVer === CARD.ver) return;
      if (!CARD.list.length) {
        cardsBox.innerHTML = '<div class="xtc-bc-empty">' + (CARD.state === 'err' ? '加载失败（官方返回：' + escH(CARD.err) + '），可以下拉刷新或换个条件再试' : CARD.state === 'ok' ? '这组条件下没有符合的达人（官方返回 0 位），可以放宽筛选条件再试' : '加载中…') + '</div>';
        drawnN = 0;
      }
      else if (drawnN && CARD.list.length > drawnN && cardsBox.children.length === drawnN) cardsBox.insertAdjacentHTML('beforeend', CARD.list.slice(drawnN).map(card).join(''));   // 翻页只追加，不重画已有卡片
      else cardsBox.innerHTML = CARD.list.map(card).join('');
      drawnN = CARD.list.length; drawnVer = CARD.ver;
      sentinel.textContent = CARD.more ? '下滑加载更多…' : (CARD.list.length ? `已显示全部 ${CARD.list.length} 位` : '');
      if (CARD.more && sentinel.getBoundingClientRect().top < innerHeight + 800) setTimeout(loadMore, 300);
    }
    // ---- v3.59 达人主页里所有官方表格（带货商品、场景明细等）→ 每行一张卡片：JS 只给每格打上表头名，排版全由 CSS 完成 ----
    let chartAt = 0;
    const tablesToCards = () => {
      for (const t of document.querySelectorAll('.live-board-v2 .card-title')) if (/相似达人/.test(t.textContent) && t.parentElement) t.parentElement.classList.add('xtc-sim');
      // 图表：官方按 ~480 宽设计，硬压到手机宽度标注会被切/叠 → 让 echarts 按 420 宽画，再按外框宽度等比缩小（zoom）
      for (const c of document.querySelectorAll('.live-board-v2 canvas')) {
        let rootEl = c.parentElement && c.parentElement.parentElement; let box = rootEl && rootEl.parentElement; if (!box) continue;
        // 图上叠了网页元素（如环形图中间的「100.00%」）→ 连同外框一起缩放，否则叠加层不跟着缩
        if ([...box.children].some(x => x !== rootEl && /absolute/.test(getComputedStyle(x).position) && x.textContent.trim())) { rootEl = box; box = box.parentElement; if (!box) continue; }
        const bw = box.clientWidth; if (bw < 120) continue;
        const z = Math.min(1, Math.round(bw / 420 * 100) / 100), want = z < 1 ? '420px' : '';
        if (rootEl.style.width !== want || String(rootEl.style.zoom || '') !== (z < 1 ? String(z) : '')) {
          if (z < 1) { rootEl.style.setProperty('width', '420px', 'important'); rootEl.style.zoom = z; } else { rootEl.style.removeProperty('width'); rootEl.style.zoom = ''; }
          if (Date.now() - chartAt > 300) { chartAt = Date.now(); setTimeout(() => PW.dispatchEvent(new Event('resize')), 50); }
        }
      }
      for (const w of document.querySelectorAll('.live-board-v2 .auxo-table-wrapper, .live-board-v2 .aurora-table-wrapper')) {
        const ths = [...w.querySelectorAll('thead th')];
        if (!ths.length) continue;
        w.classList.add('xtc-tc');
        const names = ths.map(t => t.textContent.trim());
        for (const tr of w.querySelectorAll('tbody tr')) {
          if (tr.dataset.xl) continue;
          [...tr.children].forEach((td, i) => { if (names[i]) td.setAttribute('data-xl', names[i]); });
          tr.dataset.xl = '1';
        }
      }
    };
    boot();
    return;
  }
  const SECRET_GH = 'xtcols_gh';   // GitHub 令牌（只有 gist 权限）存本设备 localStorage
  const ghTok = () => localStorage.getItem(SECRET_GH) || '';
  // v3.45：localStorage 写满（约 5MB）时以前静默失败，收藏/屏蔽/标签点了却没存上。现在先清缓存类数据再重试，仍失败就提示一次
  const lsEvict = []; let lsWarned = false;
  // s 可以是函数：清缓存时可能顺带把要写的这份数据本身砍小了（如商单数缓存），重试时要重新生成，不能用旧字符串
  // 清缓存的函数 f(k) 拿到正在写的键：只砍内存、只改别的键，不自己写 k
  const lsSet = (k, s) => {
    const val = () => (typeof s === 'function' ? s() : s);
    try { localStorage.setItem(k, val()); return true; } catch (e) {
      for (const f of lsEvict) { try { f(k); } catch (_) {} try { localStorage.setItem(k, val()); return true; } catch (_) {} }
      console.warn('[收入视角] 本机存储写入失败', k, e);
      if (!lsWarned) { lsWarned = true; setTimeout(() => { try { toast('本机存储已满，清掉缓存后仍写不进去：刚才的改动可能没保存'); } catch (_) {} }, 0); }
      return false;
    }
  };
  // v3.45：同一台设备开了多个标签页时，各页整份写回会互相覆盖（A 页刚屏蔽的人被 B 页旧数据冲掉）。别的页写了就同步到本页内存
  const lsLive = (key, getObj, after) => PW.addEventListener('storage', e => {
    if (e.key !== key || e.newValue == null) return;
    try { const o = JSON.parse(e.newValue), cur = getObj(); if (!o || typeof o !== 'object' || !cur) return; for (const k of Object.keys(cur)) if (!(k in o)) delete cur[k]; Object.assign(cur, o); if (after) after(); } catch (er) {}
  });
  const ghTokSet = t => localStorage.setItem(SECRET_GH, t);
  // 网页自己的 fetch（在页面替换掉 fetch 之前先拿住）；gmFetch 多支持一个 timeout 参数（换成 AbortSignal）
  const F = PW.fetch;
  const gmFetch = (url, opt = {}) => { const o = Object.assign({}, opt); if (o.timeout && !o.signal && typeof AbortSignal !== 'undefined' && AbortSignal.timeout) o.signal = AbortSignal.timeout(o.timeout); delete o.timeout; return F.call(PW, url, o); };
  // GitHub API：令牌只在这里拼进请求头
  const ghFetch = (path, opt = {}) => gmFetch('https://api.github.com' + path, Object.assign({ cache: 'no-store' }, opt, { headers: Object.assign({ Authorization: 'Bearer ' + ghTok(), Accept: 'application/vnd.github+json' }, opt.body ? { 'content-type': 'application/json' } : {}, opt.headers || {}) }));
  // 手机（触屏 + 小屏）走移动版：列表变卡片、点名字出底部面板、点两下才打开、长按出菜单
  const XTC_VER = (typeof GM_info !== 'undefined' && GM_info.script && GM_info.script.version) || '3.110';   // GM_info 在 @grant none 下也有；拿不到时用这个（每次发版跟着 @version 改）
  const MOB = (/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) || matchMedia('(pointer:coarse)').matches) && Math.min(screen.width, screen.height) < 820;
  if (MOB) document.documentElement.classList.add('xtc-mob');
  // v3.63 电脑后台扫描：tools/xingtu/robot/robot.js 在电脑上的无窗口 Chrome 里打开花火、先设 __xtcRobot 再注入本插件；手机点「完整扫描」交给它扫（手机关浏览器、锁屏也不停）
  const ROBOT = !!PW.__xtcRobot;
  // 收藏云同步令牌：用「https://huahuo.bilibili.com/#xtcgh=令牌」打开一次就记住，并从地址栏抹掉
  // 令牌必须放在 # 后面：? 后面的参数会随页面请求发到 B站服务器（日志/统计里都能看到），# 后面的只留在浏览器里
  // 旧链接「?xtcgh=」仍兼容读取，但令牌已经发出去过，应尽快换新令牌
  try {
    const u = new URL(location.href); let t = u.searchParams.get('xtcgh');
    if (t) u.searchParams.delete('xtcgh');
    const hm = u.hash.match(/[#?&]xtcgh=([^&#]*)/);   // 支持 #xtcgh=令牌 和 #/upper/index?xtcgh=令牌
    if (hm) { t = t || decodeURIComponent(hm[1]); const h = u.hash.replace(/([#?&])xtcgh=[^&#]*&?/, '$1').replace(/[?&]$/, ''); u.hash = h === '#' ? '' : h; }
    if (t) { ghTokSet(t); history.replaceState(history.state, '', u.pathname + u.search + u.hash); }
  } catch (e) {}
  // 手机浏览器（Firefox「辅助功能 → 字体大小」跟随系统字号）会把网页字整体放大，导致切字：先锁 100%，锁不住就量出放大倍数整体缩回去
  if (MOB) {
    // 和 A4OS 一样：<meta name="text-scale" content="scale"> 告诉 Chrome / 安卓 WebView「页面自己处理字号」，浏览器的字体大小设置就不再强行放大按像素写的字
    const addTextScale = () => {
      if (document.querySelector('meta[name="text-scale"]')) return true;
      const m = document.createElement('meta'); m.name = 'text-scale'; m.content = 'scale';
      const h = document.head; if (!h) return false; h.prepend(m); return true;
    };
    if (!addTextScale()) { const mo = new MutationObserver(() => { if (addTextScale()) mo.disconnect(); }); mo.observe(document.documentElement, { childList: true, subtree: true }); }
    const st = document.createElement('style');
    st.textContent = 'html.xtc-mob,html.xtc-mob body{-moz-text-size-adjust:none!important;-webkit-text-size-adjust:none!important;text-size-adjust:none!important}html.xtc-mob *{max-height:999999px}';
    (document.head || document.documentElement).appendChild(st);
    PW.__xtcZoomInfo = '';
    const lockTSA = el => { if (!el) return; for (const k of ['-webkit-text-size-adjust', 'text-size-adjust', '-moz-text-size-adjust']) el.style.setProperty(k, 'none', 'important'); };
    const fixZoom = () => {
      const b = document.body; if (!b) return;
      const h = document.documentElement; lockTSA(h); lockTSA(b); h.style.zoom = '';   // 先撤掉之前的修正再量，免得越修越偏
      const s = document.createElement('div'); s.textContent = '国国国'; s.style.cssText = 'position:absolute;left:-9999px;top:0;display:block;font-size:20px;line-height:1;padding:0;margin:0;border:0;white-space:nowrap';
      b.appendChild(s); const rh = s.getBoundingClientRect().height / 20, rc = parseFloat(getComputedStyle(s).fontSize) / 20; s.remove();
      const r = Math.abs(rh - 1) > Math.abs(rc - 1) ? rh : rc;   // 实际渲染高度 和 样式数值，哪个偏得多用哪个
      const z = Math.abs(r - 1) > 0.04 ? Math.round(1000 / r) / 1000 : 1;
      if (z !== 1) h.style.zoom = z;
      PW.__xtcZoomInfo = `字体${Math.round(r * 100)}%${z !== 1 ? '→已校正' : ''}（高${rh.toFixed(2)} 值${rc.toFixed(2)}）`;
      PW.__xtcR = rc; showTag();
    };
    // 显示的小字：浏览器字体缩放倍数 + 校正后实际看到的字号（computed 字号 × 页面缩放）
    const showTag = () => { const tag = document.getElementById('xtc-mver'); if (!tag) return; const z = parseFloat(document.documentElement.style.zoom) || 1;
      placeSync();   // v3.79：云同步/实时状态一律在下面卡片右下角，标题只留版本号
      const nv = PW.__xtcNewVer, t = 'v' + XTC_VER + (z !== 1 ? ' · 字号已校正' : '');
      const h = (nv ? `<a class="xtc-upd">有新版 v${nv}，点此更新</a> · ` : '') + t.replace(/[<>&]/g, ''); if (tag.dataset.h !== h) { tag.dataset.h = h; tag.innerHTML = h; } };
    // 页面打开期间每 1.5 秒复查：浏览器字体滑块拖动后自动重新校正（computed 字号不受页面 zoom 影响，可以直接比）
    setInterval(() => {
      const b = document.body; if (!b || document.hidden) return;
      const s = document.createElement('div'); s.textContent = '国'; s.style.cssText = 'position:absolute;left:-9999px;top:0;font-size:20px;line-height:1';
      b.appendChild(s); const rc = parseFloat(getComputedStyle(s).fontSize) / 20; s.remove();
      if (PW.__xtcR != null && Math.abs(rc - PW.__xtcR) > 0.02) fixZoom(); else showTag();
    }, 1500);
    PW.__xtcFixZoom = fixZoom;
    [1500, 4000].forEach(t => setTimeout(fixZoom, t));
    if (document.body) fixZoom(); else document.addEventListener('DOMContentLoaded', fixZoom);
    addEventListener('resize', () => setTimeout(fixZoom, 300));
  }
  const SITE = /huahuo\.bilibili\.com$/.test(location.hostname) ? 'hh' : 'xt';   // xt = 巨量星图，hh = B站花火
  const SEARCH_API = SITE === 'hh' ? '/upper_square/search' : '/gw/api/gsearch/search_for_author_square';
  const LIST_SEL = SITE === 'hh' ? '.upper-new-square-list' : '.base-author-list';
  const BASE_API = '/gw/api/author/get_author_base_info';
  const MCN_CACHE_KEY = 'xtcols_mcn_cache_v1';
  let authors = [];            // 当前显示的数据
  let srcPage = [];            // 星图原生当前页（未过滤）
  let view = null;             // 当前视图 {fk, page, limit}
  let fillNote = '', scanText = '';
  // 找到星图「找到 XX 个达人」那段文字，在后面挂上扫描进度
  function foundEl() {
    if (SITE === 'hh') return document.getElementById('xtc-found');
    const all = document.querySelectorAll('.search-content *');
    let hit = null;   // 取最内层那个元素
    for (const e of all) if (e.childElementCount <= 2 && e.id !== 'xtc-scan' && /^找到\s*[\d,+]+\s*个达人$/.test((e.textContent || '').trim())) hit = e;
    return hit;
  }
  let scanMore = false;   // 是否显示「完整扫描」按钮
  let scanMoreLeft = 0;    // 完整扫描还要扫的页数（= 约消耗的搜索次数）
  const fullScan = new Set();   // 已点「完整扫描」的扫描键：扫完全部页，不在凑满一页时停下（存本机 30 天，刷新后保持）
  const FS_KEY = 'xtcols_fullscan_v1';
  const fsSaved = (() => { try { return JSON.parse(localStorage.getItem(FS_KEY) || '{}'); } catch (e) { return {}; } })();
  const saveFs = () => lsSet(FS_KEY, JSON.stringify(fsSaved));
  function putScanText() {
    let sp = document.getElementById('xtc-scan');
    const el = foundEl();
    if (!scanText || !el) { if (sp) sp.remove(); return; }
    if (!sp || sp.previousSibling !== el) { if (sp) sp.remove(); sp = document.createElement('span'); sp.id = 'xtc-scan'; sp.style.cssText = 'color:#fe2c55;font-size:14px;margin-left:6px;font-weight:500'; el.after(sp); }
    const html = ((MOB || SITE === 'hh') ? scanText.replace(/[<>&（）]/g, '').replace(/，/, ' · ') : scanText.replace(/[<>&]/g, '')) + (rescanSk ? `<button id="xtc-rescan" title="清掉这组条件的本地缓存，按今天的数据重新扫描" style="margin-left:10px;border:1px solid #d0d3d6;background:#fff;color:#646a73;border-radius:6px;padding:2px 10px;cursor:pointer;font-size:13px">重新扫描</button>` : '') + (scanMore ? `<button id="xtc-scan-more" title="扫描当前条件下的全部页，还剩约 ${scanMoreLeft} 页（约消耗 ${scanMoreLeft} 次搜索次数）" style="margin-left:10px;border:1px solid #fe2c55;background:#fff;color:#fe2c55;border-radius:6px;padding:2px 10px;cursor:pointer;font-size:13px">完整扫描</button>` : '');
    if (sp.dataset.h !== html) { sp.dataset.h = html; sp.innerHTML = html; }
  }
  // 花火：近30天商单数补查中 → 原生标题「为您找到 N 位UP主」前加转圈动画、后面写「，正在补查中...」
  function syncTxt(short) { let rt = false; try { rt = hhJob.rt(); } catch (e) {} let t = PW.__xtcSyncTxt || ''; if (short) t = t.replace(/ 拉取\d+条| 已上传/g, ''); return [t, rt ? '实时 ✓' : ''].filter(Boolean).join(' · '); }   // short：卡片右下角只放时间和打勾，放得下一行
  // 手机：同步状态放卡片右下角。补查进度条里有位置（#xtc-msy）就放那里，没有就放卡片自己的 #xtc-msy2（筛选那条分割线上方），两处只显示一处
  function placeSync() {
    const a = document.getElementById('xtc-msy'), b = document.getElementById('xtc-msy2'), t = syncTxt(true);
    if (a && a.textContent !== t) a.textContent = t;
    const tb = a ? '' : t; if (b && b.textContent !== tb) b.textContent = tb;
  }
  function putHhLoading() {
    if (SITE !== 'hh') return;
    {   // 收入视角卡片里放一条补查进度（手机、电脑一样）
      const body = document.getElementById('xtc-mhhslot') || (MOB && document.querySelector('#xtc-m .mbody')); let m = document.getElementById('xtc-mhh');
      const ro = hhJob.other(), conn = !ro && !hhQueue.length && !!(hhJob.connecting && hhJob.connecting());
      if (!(body && enabled && (hhQueue.length || hhStop || ro || conn))) { if (m) m.remove(); }
      else {
        if (!m) { m = document.createElement('div'); m.id = 'xtc-mhh'; }
        const slot = document.getElementById('xtc-mhhslot') || body; if (m.parentElement !== slot) slot.prepend(m);
        const tot = ro ? (+ro.tot || 0) : Math.max(hhTotal, hhQueue.length), done = ro ? (+ro.done || 0) : tot - hhQueue.length, pc = tot ? Math.round(done / tot * 100) : 0;
        const h = ro ? `<div class="t"><i class="sp"></i>${esc(ro.label || '另一台设备')}正在补查近30天商单数<span class="n">${done} / ${tot}</span></div><div class="bar"><i style="width:${pc}%"></i></div><div class="rs"><span>${ro.stop ? '⏸ ' + esc(ro.stop) + ' · ' : ''}${ro._src === 'rt' ? '本机不重复查，进度实时同步' : '本机不重复查 · 这是 ' + Math.max(1, Math.round((Date.now() - ro.ts) / 60000)) + ' 分钟前的进度（实时通道未连上）'}</span>${MOB ? '<span id="xtc-msy">' + esc(syncTxt(true)) + '</span>' : ''}</div>` : conn ? '<div class="t"><i class="sp"></i>正在连接电脑后台，读取补查进度…</div>' : hhStop ? `<div class="t pz">⏸ ${esc(hhStop)}</div>` : `<div class="t"><i class="sp"></i>补查近30天商单数<span class="n">${done} / ${tot}</span></div><div class="bar"><i style="width:${pc}%"></i></div>`;
        if (m.dataset.h !== h) { m.dataset.h = h; m.innerHTML = h; }
      }
    }
    if (MOB) placeSync();
    if (document.getElementById('xtc-mhhslot')) { const a = document.getElementById('xtc-hhld'), b = document.getElementById('xtc-hhtx'); if (a) a.remove(); if (b) b.remove(); return; }
    const span = document.querySelector('#contentUpperList .number-font-bold > span');
    let ld = document.getElementById('xtc-hhld'), tx = document.getElementById('xtc-hhtx');
    const on = !!(span && enabled && hhQueue.length);
    if (!on) { if (ld) ld.remove(); if (tx) tx.remove(); return; }
    if (!document.getElementById('xtc-hhld-st')) { const st = document.createElement('style'); st.id = 'xtc-hhld-st'; st.textContent = '@keyframes xtcSpin{to{transform:rotate(360deg)}}#xtc-hhld{display:inline-block;width:16px;height:16px;margin-right:8px;border:2px solid #ffd0dc;border-top-color:#fe2c55;border-radius:50%;animation:xtcSpin .8s linear infinite;flex-shrink:0}#xtc-hhtx{color:#fe2c55;font-weight:500;margin-left:2px}'; document.head.appendChild(st); }
    if (!ld || ld.nextSibling !== span) { if (ld) ld.remove(); ld = document.createElement('i'); ld.id = 'xtc-hhld'; span.before(ld); }
    if (!tx || tx.previousSibling !== span) { if (tx) tx.remove(); tx = document.createElement('span'); tx.id = 'xtc-hhtx'; span.after(tx); }
    const t = hhStop ? '，' + hhStop + '...' : `，正在补查中...（还剩 ${hhQueue.length} 位）`;
    if (tx.textContent !== t) tx.textContent = t;
  }
  let rescanSk = '';
  document.addEventListener('click', e => {
    if (!e.target || e.target.id !== 'xtc-rescan') return;
    if (!confirm('清掉这组筛选条件的本地缓存，按今天的数据重新扫描？会重新消耗搜索次数。')) return;
    clearGroup(rescanSk); scanLimit.delete(rescanSk); fullScan.delete(rescanSk); delete fsSaved[rescanSk]; saveFs(); failed.set(rescanSk, 0); fillErr = ''; lastFk = null; schedule();
  }, true);
  document.addEventListener('click', e => {
    if (!e.target || e.target.id !== 'xtc-scan-more') return;
    const sk = view && scanKey(view.fk); if (!sk) return;
    if (rScan.can()) { e.stopPropagation(); rScan.submit(sk); return; }   // v3.63：默认交给电脑后台扫描；电脑连不上才在本机扫
    fullScanLocal(sk);
  }, true);
  function fullScanLocal(sk, why) {
    if (scanMoreLeft > 30 && !confirm((why ? why + '\n\n' : '') + `完整扫描还要扫约 ${scanMoreLeft} 页，大约消耗 ${scanMoreLeft} 次${PN}搜索次数（用完会自动切换账号）。

确定开始吗？`)) return;
    scanLimit.set(sk, Infinity); fullScan.add(sk); fsSaved[sk] = Date.now(); saveFs(); failed.set(sk, 0); fillErr = ''; lastFk = null; scanMore = false; schedule();
  }
  // 本地数据库（IndexedDB，容量大）：扫过的列表页、达人视频数据保存 30 天
  const DAY = 864e5, CACHE_DAYS = 30;
  // GitHub「修改 Gist」整个账号 100 次/小时。计数存 localStorage（按域名分开、同站点各标签页合计）：每个站点每小时最多 GW_MAX 次，2 台设备 × 2 个站点 × 25 = 100，不超账号上限。
  // 补查心跳、扫描数据同步只能用到 GW_MAX-GW_RESERVE 次（gwTake(GW_RESERVE)），最后 GW_RESERVE 次只给收藏同步
  const GW_KEY = 'xtcols_gw', GW_MAX = ROBOT ? 20 : 25, GW_RESERVE = 6;   // 后台扫描机器人少给一点，账号总额度 100 次/小时
  const NETERR = /Failed to fetch|NetworkError|Load failed|network|timeout|aborted/i;
  const gwGive = () => { try { const a = JSON.parse(localStorage.getItem(GW_KEY) || '[]'); if (Array.isArray(a) && a.length) { a.pop(); localStorage.setItem(GW_KEY, JSON.stringify(a)); } } catch (e) {} };   // 退还刚才 gwTake 记的一次
  const gwTake = (reserve = 0) => { let a = []; try { a = JSON.parse(localStorage.getItem(GW_KEY) || '[]'); } catch (e) {} if (!Array.isArray(a)) a = []; const now = Date.now(); a = a.filter(t => now - t < 3600e3); if (a.length >= GW_MAX - reserve) return false; a.push(now); try { localStorage.setItem(GW_KEY, JSON.stringify(a)); } catch (e) {} return true; };
  // 收藏 / 扫描数据 / 补查进度三个 Gist 共用：列出账号下的 Gist，同名的取最早建的那个（两台设备同时首次运行各建一个时自动归一）；一个都没有就新建（gh 是各自的请求函数）
  // 返回 {id, listed, changed}：listed=false 表示列表没读到、先用记住的 cur；changed=换成了另一个 Gist
  async function gistEnsure(gh, desc, cur, file, content, reserve) {
    let found = null;
    try { for (let pg = 1; pg <= 10; pg++) { const r = await gh(`/gists?per_page=100&page=${pg}`); const d = r.d || []; const g = d.filter(x => x.description === desc).sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))[0]; if (g && (!found || String(g.created_at) < found.c)) found = { id: g.id, c: String(g.created_at) }; if (d.length < 100) break; } }
    catch (e) { if (cur) return { id: cur, listed: false }; throw e; }
    let id = found ? found.id : cur;
    if (!id) { if (!gwTake(reserve)) throw new Error('本设备本小时 GitHub 写入次数已用完'); id = (await gh('/gists', { method: 'POST', body: JSON.stringify({ description: desc, public: false, files: { [file]: { content } } }) })).d.id; }
    return { id, listed: true, changed: !!found && found.id !== cur };
  }
  // 按天计的额度计数键（xtcols_views_账号_日期 等）只留 7 天，免得 localStorage 写满后收藏、屏蔽名单静默保存失败
  try { const cut = new Date(Date.now() - 7 * 864e5 + 8 * 3600e3).toISOString().slice(0, 10); for (let i = localStorage.length - 1; i >= 0; i--) { const k = localStorage.key(i), m = k && k.match(/^xtcols_(views|search|viewcap)_.+_(\d{4}-\d{2}-\d{2})$/); if (m && m[2] < cut) localStorage.removeItem(k); } } catch (e) {}
  let idbDirty = false;
  const idb = (() => {
    let p; const open = () => p || (p = new Promise((res, rej) => { const r = indexedDB.open('xtcols', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => { p = null; rej(r.error); }; }));
    return {
      get: (k, strict) => open().then(db => new Promise((res, rej) => { const q = db.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => res(q.result); q.onerror = () => strict ? rej(q.error) : res(undefined); })).catch(e => { if (strict) throw e; return undefined; }),   // strict：读失败要抛出（区分「没有数据」和「读不出来」）
      set: (k, v) => { idbDirty = true; return open().then(db => new Promise(res => { const tx = db.transaction('kv', 'readwrite'); tx.objectStore('kv').put(v, k); tx.oncomplete = tx.onerror = () => res(); })).catch(() => {}); },
      all: () => open().then(db => new Promise(res => { const st = db.transaction('kv').objectStore('kv'), out = []; const c = st.openCursor(); c.onsuccess = () => { const cur = c.result; if (cur) { out.push([cur.key, cur.value]); cur.continue(); } else res(out); }; c.onerror = () => res(out); })).catch(() => []),
      prefix: p => open().then(db => new Promise(res => { const out = []; const c = db.transaction('kv').objectStore('kv').openCursor(IDBKeyRange.bound(p, p + '\uffff')); c.onsuccess = () => { const cur = c.result; if (cur) { out.push([cur.key, cur.value]); cur.continue(); } else res(out); }; c.onerror = () => res(out); })).catch(() => []),
      del: k => { idbDirty = true; return open().then(db => new Promise(res => { const tx = db.transaction('kv', 'readwrite'); tx.objectStore('kv').delete(k); tx.oncomplete = tx.onerror = () => res(); })).catch(() => {}); },
      prune: fn => open().then(db => new Promise(res => { let n = 0; const tx = db.transaction('kv', 'readwrite'); const c = tx.objectStore('kv').openCursor(); c.onsuccess = () => { const cur = c.result; if (!cur) return; if (fn(cur.key, cur.value)) { cur.delete(); n++; } cur.continue(); }; tx.oncomplete = tx.onerror = () => res(n); })).catch(() => 0),
    };
  })();
  const pageCache = new Map(); // `${fk}#${page}` → 该页达人（未过滤），用于补齐；同一组条件整组保存 30 天
  const pageTs = new Map();    // 同上 key → 抓取时间
  const PC_MAX = 5000;         // 最多存 5000 页（约 10 万人）
  const bjDay = () => new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
  let pcTimer = null;
  let pcVer = 0, rowIdx = null, rowIdxVer = -1;   // 行索引：id → 行对象。pageCache 有变化就把 pcVer 加 1，下次查找时重建（以前每次悬停都把整个缓存摊平再找）
  const findRow = id => { if (!rowIdx || rowIdxVer !== pcVer) { rowIdx = new Map(); for (const l of pageCache.values()) for (const a of l) rowIdx.set(String(a.id), a); rowIdxVer = pcVer; } return rowIdx.get(String(id)); };
  // v3.45：多个标签页各自整份写 IndexedDB，会把别的页刚扫的页冲掉。现在扫到新页 / 重新扫描时广播给同站点的其他标签页，大家内存一致，谁写都不丢
  const pcBC = typeof BroadcastChannel === 'function' ? new BroadcastChannel('xtc-pc-' + SITE) : null;
  const pcPost = m => { if (pcBC) try { pcBC.postMessage(m); } catch (e) {} };
  if (pcBC) pcBC.onmessage = e => { const m = e.data || {}; try {
    if (m.t === 'put' && typeof m.k === 'string' && Number.isFinite(m.ts) && !((pageTs.get(m.k) || 0) >= m.ts)) { pageCache.set(m.k, cleanRows(m.l)); pageTs.set(m.k, m.ts); if (typeof m.fk === 'string' && Number.isFinite(m.tot)) totals.set(m.fk, m.tot); pcVer++; schedule(); }
    else if (m.t === 'clr' && typeof m.sk === 'string') { clearGroup(m.sk, true); schedule(); }
  } catch (er) {} };
  function putPage(k, list) { pageCache.set(k, list); pageTs.set(k, Date.now()); pcVer++; try { hhCacheSync.dirty(); } catch (e) {} }
  // v3.44：以前每抓一页都把计时器清零重计 8 秒，连续扫描（尤其完整扫描）期间一页都不落盘，刷新就全丢。改成最多 3 秒写一次，离开/刷新页面时立即写
  function savePageCache() {
    if (pcTimer) return;
    pcTimer = setTimeout(flushPageCache, 3000);
  }
  let bkRestoring = false;   // 正在从本机备份恢复（恢复完要刷新页面）：这期间页缓存不写，免得内存里的旧数据冲掉刚恢复的
  // 恢复页缓存时把本机内存里更新的页并进备份那份（恢复期间新扫的页不丢）
  function pcMerge(v) {
    if (!v || !Array.isArray(v.pages)) return v;
    const pages = new Map(v.pages.map(p => [p[0], p])), tot = new Map(Array.isArray(v.totals) ? v.totals : []), newer = new Set();
    for (const [k, l] of pageCache) { const ts = pageTs.get(k) || 0, o = pages.get(k); if (!o || !(o[2] >= ts)) { pages.set(k, [k, l, ts]); newer.add(k.slice(0, k.lastIndexOf('#'))); } }
    for (const [k, n] of totals) if (!tot.has(k) || newer.has(k)) tot.set(k, n);
    return Object.assign({}, v, { pages: [...pages.values()], totals: [...tot] });
  }
  function flushPageCache() {
    clearTimeout(pcTimer); pcTimer = null;
    if (bkRestoring) { savePageCache(); return; }   // 恢复完会刷新页面；没刷新（没恢复出东西）就 3 秒后照常写
    if (!pcLoaded || pcLoadFail) { if (!pcLoaded) savePageCache(); return; }   // 还没读完就等读完；读失败就不写（不然会用只有本次新页的缓存覆盖整份 30 天数据）
    (() => {
      const cur = view ? scanKey(view.fk) + '#' : '\u0000';
      if (pageCache.size > PC_MAX) { for (const k of [...pageCache.keys()].filter(k => !k.startsWith(cur)).sort((a, b) => (pageTs.get(a) || 0) - (pageTs.get(b) || 0))) { if (pageCache.size <= PC_MAX) break; pageCache.delete(k); pageTs.delete(k); } pcVer++; }   // 按抓取时间淘汰最旧的
      idb.set('pagecache', { pages: [...pageCache].map(([k, l]) => [k, l, pageTs.get(k) || Date.now()]), totals: [...totals] });
    })();
  }
  let pcLoaded = false, pcLoadFail = false;
  const pcReady = idb.get('pagecache', true).then(c => {
    const cut = Date.now() - CACHE_DAYS * DAY;
    const mig = k => { const i = k.lastIndexOf('#'); return i < 0 ? k : expMigrate(k.slice(0, i)) + k.slice(i); };   // v3.52 旧键换新键（见 expMigrate）
    if (c && c.pages) for (const [k0, l, ts] of c.pages) { const k = mig(k0); if (ts > cut && !pageCache.has(k)) { pageCache.set(k, cleanRows(l)); pageTs.set(k, ts); } } pcVer++;   // 以前从云端合并进来的页也存在这里，同样清洗
    if (c && c.totals) for (const [k0, v] of c.totals) { const k = expMigrate(k0); if (!totals.has(k)) totals.set(k, v); }
    try { localStorage.removeItem('xtcols_pagecache_v1'); } catch (e) {}
  }).catch(() => { pcLoadFail = true; }).finally(() => { pcLoaded = true; schedule(); });
  const flushNow = () => { if (pcTimer) flushPageCache(); };
  PW.addEventListener('pagehide', flushNow); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushNow(); });
  // 某组条件下已扫页的最早抓取日期（显示「数据日期」用）
  function groupDate(sk, upto) { let t = Infinity; for (let n = 1; n <= upto; n++) { const ts = pageTs.get(sk + '#' + n); if (ts && ts < t) t = ts; } return t; }
  function clearGroup(sk, fromPeer) {
    const base = sk.endsWith('|exp') ? sk.slice(0, -4) : sk;
    for (const k of [...pageCache.keys()]) if (k.startsWith(sk + '#') || k.startsWith(base + '#')) { pageCache.delete(k); pageTs.delete(k); } pcVer++;
    totals.delete(sk); totals.delete(base); if (fromPeer) return; grpClr[sk] = grpClr[base] = Date.now(); saveGrpClr(); savePageCache(); pcPost({ t: 'clr', sk });
  }
  // 「重新扫描」的时间（组 → 时间）：跨设备同步时，比这个时间早的页一律作废，免得另一台设备把旧页、旧总人数又推回来（保留 30 天）
  const GRP_CLR_KEY = 'xtcols_grpclr';
  const grpClr = (() => { try { const o = JSON.parse(localStorage.getItem(GRP_CLR_KEY) || '{}'); for (const k in o) if (!(Date.now() - o[k] < 30 * 864e5)) delete o[k]; return o; } catch (e) { return {}; } })();
  function saveGrpClr() { lsSet(GRP_CLR_KEY, JSON.stringify(grpClr)); }
  lsLive(GRP_CLR_KEY, () => grpClr);
  const totals = new Map();    // fk → 总人数
  const reqTpl = new Map();    // fk → 原始请求模板 {url, headers, body}
  const MAX_SCAN = 100;        // 每组筛选条件默认最多扫描的页数（每页 20 人）；点「继续完整扫描」后不设上限
  const CONC = 4, CONC_FULL = 2;   // 并行请求数（完整扫描 2 个，防风控）。星图搜索有「每日访问量上限」，按次数计，所以只拉必要的页
  let quotaHit = false;        // 今日搜索额度已用完：停止一切后台扫描
  // 额度用完 → 请本机切换服务（127.0.0.1:17892）换成下一个还有额度的星图账号，然后刷新页面继续
  let switchState = '';        // '' | 'switching' | 'switched:<账号>' | 'all' | 'nosvc'
  async function trySwitchAccount() {
    if (SITE === 'hh') return;
    if (switchState) return;
    if (Date.now() - (+sessionStorage.getItem('xtcols_switched_at') || 0) < 60000) { switchState = 'all'; schedule(); return; }   // 刚切过号又没额度：不再连环切换刷新
    switchState = 'switching'; schedule(); sessionStorage.setItem('xtcols_switched_at', String(Date.now()));
    try {
      const r = await (await F.call(PW, 'http://127.0.0.1:17892/switch?from=' + encodeURIComponent(acct || ''), { method: 'POST' })).json();
      if (r.ok) { switchState = 'switched:' + r.account; schedule(); sessionStorage.setItem('xtcols_switched', r.account); setTimeout(() => location.reload(), 1500); }
      else { switchState = r.reason === 'all_exhausted' ? 'all' : 'nosvc'; schedule(); }
    } catch (e) { console.warn('[星图列] 账号切换服务不可用', e); switchState = 'nosvc'; schedule(); }
  }
  const PN = SITE === 'hh' ? '花火' : '星图';   // 提示文字里的平台名
  function quotaText(bv) {
    if (switchState === 'switching') return '（' + PN + '本账号今日搜索次数已达上限，正在自动切换到下一个账号…）';
    if (switchState.startsWith('switched:')) return `（已切换到「${switchState.slice(9)}」，正在刷新继续扫描…）`;
    if (switchState === 'all') return `（刚切换的${PN}账号也没有搜索次数了，已停止自动切换，扫描停在${bv.scanned}/${bv.scanMax}页，有${bv.good}个符合条件的达人；明天恢复）`;
    return `（${PN}今日搜索次数已达上限，扫描已停在${bv.scanned}/${bv.scanMax}页，有${bv.good}个符合条件的达人；明天恢复）`;
  }
  const scanLimit = new Map(); // 扫描键 → 本组条件的扫描上限
  const fsRestored = new Set();
  for (const [k, ts] of Object.entries(fsSaved)) { if (Date.now() - ts < CACHE_DAYS * DAY) { fullScan.add(k); scanLimit.set(k, Infinity); fsRestored.add(k); } else delete fsSaved[k]; }
  // 预筛：后台补齐时加上「近90天合作过的行业 = 全部行业」，只在近 90 天接过商单的达人里找（近 30 天有单的人一定在其中）
  const EXP_FIELD = 'order_experience_category_level_one_90d';
  let allInds = null;
  const indsCached = (any) => { try { const c = JSON.parse(localStorage.getItem('xtcols_inds') || 'null'); if (c && (any || Date.now() - c.ts < 864e5) && c.ids.length) return c.ids; } catch (e) {} return null; };   // 行业列表本机缓存只信 24 小时（any：不管过没过期）
  async function getAllInds() {
    if (allInds) return allInds;
    const c = indsCached(); if (c) return (allInds = c);
    const r = await fetch('/gw/api/generic/industry_category?platform_source=1', { credentials: 'include', headers: { 'agw-js-conv': 'str', 'x-login-source': '1' } });
    const j = await r.json();
    const ids = (j.industry_categories || []).flatMap(x => (x.children || []).map(y => y.category_id));
    if (!ids.length) throw new Error('no industries');
    try { localStorage.setItem('xtcols_inds', JSON.stringify({ ts: Date.now(), ids })); } catch (e) {}
    return (allInds = ids);
  }
  allInds = indsCached();
  if (!allInds && SITE === 'xt') setTimeout(() => getAllInds().catch(() => {}), 0);
  // v3.52 缓存键迁移：加了预筛的页以前存在「原请求体 + 全部行业条件」这个键下，现在存在「原请求体|exp」下（见 meta）。
  // 本机已扫的页、总人数、「完整扫描」标记按这里换成新键，不用重扫；换不了的（行业列表变了）就当没缓存
  function expMigrate(g) {   // g：组键（不含 #页码）；不是旧格式原样返回
    if (SITE !== 'xt' || g.endsWith('|exp') || !g.includes(EXP_FIELD)) return g;
    const ids = allInds || indsCached(true); if (!ids) return g;
    try { const o = JSON.parse(g), af = o.attribute_filter || [], all = JSON.stringify(ids); const i = af.findIndex(f => f && f.field && f.field.field_name === EXP_FIELD && f.field_value === all); if (i < 0) return g; af.splice(i, 1); return JSON.stringify(o) + '|exp'; } catch (e) { return g; }
  }
  for (const k of Object.keys(fsSaved)) { const n = expMigrate(k); if (n !== k) { fsSaved[n] = fsSaved[k]; delete fsSaved[k]; for (const st of [fullScan, fsRestored]) if (st.delete(k)) st.add(n); if (scanLimit.has(k)) { scanLimit.set(n, scanLimit.get(k)); scanLimit.delete(k); } } }
  function scanKey(fk) {
    if (SITE === 'hh') return fk;
    const t = reqTpl.get(fk); if (!t || !t.body) return fk;
    const has = (t.body.attribute_filter || []).some(f => f.field && f.field.field_name === EXP_FIELD);
    return has ? fk : fk + '|exp';   // 用户自己选了合作行业就不再叠加
  }
  let sortKey = 'income', sortDir = -1;   // 默认按月收入估算从高到低
  let enabled = localStorage.getItem('xtcols_off') !== '1';
  const responses = [];   // 最近收到的各批搜索结果；星图走缓存、不发请求时，用原生列表里能看到的昵称去匹配
  let lastSig = '';
  let mergeMx = localStorage.getItem('xtcols_merge_mx') !== '0';   // 默认合并矩阵号
  const mxOpen = new Set();   // 展开着的矩阵组
  let hideZero = localStorage.getItem('xtcols_show_zero') !== '1';   // 默认隐藏近30天 0 单的达人
  const mcnCache = (() => { try { return JSON.parse(localStorage.getItem(MCN_CACHE_KEY) || '{}'); } catch (e) { return {}; } })();
  // MCN 缓存以前只增不减、永不过期：UP 换了 MCN 还显示旧的，还和收藏/屏蔽名单抢 localStorage。现在每条记录查到的时间，30 天过期，最多留最新 8000 条
  const MCN_TS_KEY = 'xtcols_mcn_ts_v1', MCN_TTL = 30 * 864e5, MCN_MAX = 8000;
  const mcnTs = (() => { try { return JSON.parse(localStorage.getItem(MCN_TS_KEY) || '{}'); } catch (e) { return {}; } })();
  const saveMcn = () => {
    const now = Date.now(); for (const id in mcnCache) if (!mcnTs[id]) mcnTs[id] = now;
    for (const id in mcnTs) if (!(id in mcnCache) || now - mcnTs[id] > MCN_TTL) { delete mcnTs[id]; delete mcnCache[id]; }
    const ids = Object.keys(mcnTs); if (ids.length > MCN_MAX) for (const id of ids.sort((a, b) => mcnTs[a] - mcnTs[b]).slice(0, ids.length - MCN_MAX)) { delete mcnTs[id]; delete mcnCache[id]; }
    try { localStorage.setItem(MCN_CACHE_KEY, JSON.stringify(mcnCache)); localStorage.setItem(MCN_TS_KEY, JSON.stringify(mcnTs)); } catch (e) {}
  };
  { let n = 0; const now = Date.now(); for (const id in mcnCache) { if (!mcnTs[id]) { mcnTs[id] = now; n++; } else if (now - mcnTs[id] > MCN_TTL) n++; } if (n) setTimeout(saveMcn, 5000); }   // 老数据从今天起算 30 天

  // ---------- 1. 拦截页面自己的搜索请求 ----------
  // 请求体去掉分页参数 = 这组筛选条件的指纹
  // fk = 这组筛选条件（原请求体，不含插件加的预筛）；pk = 这一页存进缓存用的组键：插件加了预筛的页存在 fk|exp 下（和后台补齐同一个键），没加的存在 fk 下
  // v3.52：以前加了预筛的页用「带全部行业条件的请求体」当键，和后台补齐的 fk|exp 不是同一个键，同一组条件会扫两遍（键因行业列表加载早晚而不同）
  function meta(bodyText) {
    try {
      const orig = SITE === 'xt' && prefOrig.get(bodyText), exp = !!orig; if (orig) bodyText = orig;
      const b = JSON.parse(bodyText);
      if (SITE === 'hh') { const c = JSON.parse(bodyText); delete c.page; delete c.size; delete c.request_id; const fk = JSON.stringify(c); return { fk, pk: fk, page: Number(b.page) || 1, limit: Number(b.size) || 20, body: b }; }
      const pp = b.page_param || {};
      const c = JSON.parse(bodyText); delete c.page_param; const fk = JSON.stringify(c);
      return { fk, pk: exp ? fk + '|exp' : fk, page: Number(pp.page) || 1, limit: Number(pp.limit) || 20, body: b };
    } catch (e) { return { fk: 'unknown', pk: 'unknown', page: 1, limit: 20, body: null }; }
  }
  function onSearch(text, url, headers, bodyText) {
    if (ROBOT) return;   // 后台扫描机器人只扫手机交来的条件，页面自己发的搜索不管（不然会把正在扫的条件换掉）
    try {
      const j = JSON.parse(text);
      if (j && j.base_resp && /访问量已达上限|访问次数/.test(j.base_resp.status_message || '')) { quotaHit = true; trySwitchAccount(); return; }
      if (SITE === 'hh') { if (!j || j.code !== 0) return; j.authors = ((j.result && j.result.data) || []).map(x => ({ attribute_datas: x })); j.pagination = { total_count: j.result && j.result.total_count }; }
      else if (!j || (j.base_resp && j.base_resp.status_code !== 0)) return;
      // 没搜到人时 authors 字段可能缺失，也要当作空列表刷新，不能沿用上一次的数据
      const list = (Array.isArray(j.authors) ? j.authors : []).map(a => parse(a.attribute_datas || {}));
      const m = meta(bodyText || '');
      // 网页刚返回的是最新数据（搜索次数已经花了）：一律覆盖本地旧缓存，不再沿用最多 30 天前的那份
      putPage(m.pk + '#' + m.page, list); if (j.pagination && j.pagination.total_count != null) totals.set(m.pk, Number(j.pagination.total_count));
      pcPost({ t: 'put', k: m.pk + '#' + m.page, l: list, ts: pageTs.get(m.pk + '#' + m.page), fk: m.pk, tot: totals.has(m.pk) ? totals.get(m.pk) : NaN });
      savePageCache();
      if (m.body) reqTpl.set(m.fk, { url, headers: headers || {}, body: m.body });
      responses.push({ list, fk: m.fk, pk: m.pk, page: m.page, limit: m.limit }); if (responses.length > 60) responses.shift();
      srcPage = list; view = { fk: m.fk, pk: m.pk, page: m.page, limit: m.limit };
      PW.__xtcDbg = () => { const v = view, sk = v && scanKey(v.fk); let fin = null; try { fin = rScan.finals(sk); } catch (e) {} return { fk: v && v.fk.slice(0, 80), len: v && v.fk.length, tot: sk && totals.get(sk), fin: fin && fin.length, finKeys: Object.keys(JSON.parse(localStorage.getItem('xtcols_rfin_v1') || '{}')).map(k => k.length) }; };   // 调试用（只读）
      sortKey = 'income'; sortDir = -1;
      schedule();

    } catch (e) { console.warn('[星图列] 解析失败', e); }
  }
  const XO = PW.XMLHttpRequest.prototype.open, XS = PW.XMLHttpRequest.prototype.send, XH = PW.XMLHttpRequest.prototype.setRequestHeader;
  PW.XMLHttpRequest.prototype.open = function (m, u) { this.__xtUrl = String(u || ''); this.__xtH = {}; return XO.apply(this, arguments); };
  PW.XMLHttpRequest.prototype.setRequestHeader = function (k, v) { if (this.__xtH) this.__xtH[k] = v; return XH.apply(this, arguments); };
  const prefOrig = new Map();   // 加了预筛的请求体 → 原请求体（收到结果时按原请求体算 fk，页存进 fk|exp）
  function withPrefilter(body) {
    if (SITE === 'hh') return body;
    if (!hideZero || !allInds || typeof body !== 'string') return body;
    try {
      const b = JSON.parse(body); b.attribute_filter = b.attribute_filter || [];
      if (b.attribute_filter.some(f => f.field && f.field.field_name === EXP_FIELD)) return body;
      b.attribute_filter.push({ field: { field_name: EXP_FIELD }, field_value: JSON.stringify(allInds) });
      const out = JSON.stringify(b); prefOrig.set(out, body); if (prefOrig.size > 50) prefOrig.delete(prefOrig.keys().next().value);
      return out;
    } catch (e) { return body; }
  }
  PW.XMLHttpRequest.prototype.send = function (body) {
    const xu = this.__xtUrl || '';   // 页面在插件之前拿到了原生 open 时这里是空的：不能报错，否则整个网站的 XHR 都发不出去
    if (xu.includes('/gw/api/') && !xu.includes(SEARCH_API)) this.addEventListener('load', () => { try { checkViewCap(this.responseText); } catch (e) {} });
    if (!this.__xtSkip && xu.includes(SEARCH_API)) {
      body = withPrefilter(body); arguments[0] = body; onSearchSent();
      const u = xu, h = this.__xtH || {}, b = typeof body === 'string' ? body : '';
      this.addEventListener('load', () => { let t; try { t = !this.responseType || this.responseType === 'text' ? this.responseText : JSON.stringify(this.response); } catch (e) { return; } onSearch(t, u, h, b); });   // 站点若设了 responseType=json，读 responseText 会抛错
    }
    return XS.apply(this, arguments);
  };
  if (F) PW.fetch = function (input, init) {
    const p = F.apply(this, arguments);
    const u = typeof input === 'string' ? input : (input && input.url) || '';
    if (u.includes(SEARCH_API)) {
      const h = {}; try { new Headers((init && init.headers) || (input && typeof input === 'object' && input.headers) || {}).forEach((v, k) => { h[k] = v; }); } catch (e) {}
      // 网站改用 fetch(new Request(url, {body})) 时请求体在 Request 对象里：克隆出来读，不然拿不到筛选条件、后台补齐会静默失效
      const bP = init && typeof init.body === 'string' ? Promise.resolve(init.body) : (input && typeof input === 'object' && typeof input.clone === 'function' && !(init && init.body) ? input.clone().text().catch(() => '') : Promise.resolve(''));
      p.then(r => Promise.all([r.clone().text(), bP]).then(([t, b]) => onSearch(t, u, h, b))).catch(() => {});
    }
    return p;
  };

  // ---------- 1a. 额度显示：查看达人资料（每天 500 位，按当天打开过的不同达人主页计）+ 搜索次数 ----------
  const VIEW_LIMIT = 500;
  let acct = 'default';
  const acctReady = F && SITE === 'xt' && !MOB ? F.call(PW, 'http://127.0.0.1:17892/status').then(r => r.json()).then(j => { if (j && j.current) acct = j.current; }).catch(() => {}) : Promise.resolve();
  const qKey = k => `xtcols_${k}_${acct}_${bjDay()}`;
  const viewedList = () => { try { return JSON.parse(localStorage.getItem(qKey('views')) || '[]'); } catch (e) { return []; } };
  const searchCount = () => Number(localStorage.getItem(qKey('search')) || 0);
  function floatText(txt, x, y, color, size) {
    if (!document.body) return;
    if (!document.getElementById('xtc-fx-style')) { const st = document.createElement('style'); st.id = 'xtc-fx-style'; st.textContent = '@keyframes xtcUp{0%{opacity:0;transform:translate(-50%,0) scale(.6)}15%{opacity:1;transform:translate(-50%,-10px) scale(1.15)}100%{opacity:0;transform:translate(-50%,-70px) scale(1)}}'; document.head.appendChild(st); }
    const e = document.createElement('div'); e.textContent = txt;
    e.style.cssText = `position:fixed;left:${x}px;top:${y}px;z-index:2147483647;pointer-events:none;font-weight:800;font-size:${size}px;color:${color};text-shadow:0 2px 6px rgba(0,0,0,.25);animation:xtcUp 1.2s ease-out forwards;white-space:nowrap`;
    document.body.appendChild(e); setTimeout(() => e.remove(), 1300);
  }
  function btnPoint() { const b = document.getElementById('xtc-quota'); if (!b) return [innerWidth - 260, 70]; const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.bottom + 4]; }
  function updateQuotaBtn() {
    const host = document.getElementById('authorListEntry');
    if (!host || !host.parentElement) return;
    let b = document.getElementById('xtc-quota');
    if (!b) {
      b = document.createElement('button'); b.id = 'xtc-quota'; b.type = 'button';
      b.className = 'el-button el-button--default el-button--medium is-plain xt-button xt-button--default';
      b.style.cssText = 'margin:0;color:#fe2c55;border-color:#fe2c55;font-weight:500';   // 间距由父容器 gap 统一控制
      host.parentElement.insertBefore(b, host);
    }
    const capped = localStorage.getItem(qKey('viewcap'));
    const left = capped ? 0 : Math.max(0, VIEW_LIMIT - viewedList().length);
    const txt = `约剩${left}/${VIEW_LIMIT}`;
    if (b.textContent !== txt) b.textContent = txt;
    b.title = (capped ? `星图已提示查看次数用完：${capped}\n` : `今天大约还能查看 ${left} 位达人资料（每天 ${VIEW_LIMIT} 位）\n`) +
      `计数方式：本机记录今天打开过的达人主页、加载过 MCN/客户的达人，同一达人当天只算一次；星图不提供真实剩余数，碰到星图拦截时会自动归 0\n` +
      `今天搜索已用 ${searchCount()} 次（星图未公开上限，用完会自动切换账号）\n当前账号：${acct}\n注意：在其他电脑/浏览器里看过的达人、装本功能之前看过的，统计不到`;
  }
  // 记一次「查看达人资料」：打开主页、加载 MCN/客户都算；同一达人当天只算一次
  function addView(id) {
    if (!id || SITE === 'hh') return;
    acctReady.then(() => {
      const v = viewedList(); if (v.includes(String(id))) return;
      v.push(String(id)); try { localStorage.setItem(qKey('views'), JSON.stringify(v)); } catch (e) {}
      const go = () => { updateQuotaBtn(); const [x, y] = btnPoint(); floatText('-1', x, y + 10, '#fe2c55', 34); };
      document.getElementById('authorListEntry') ? go() : setTimeout(go, 2500);
    });
  }
  function onAuthorPage() { const m = location.pathname.match(/\/author-homepage\/[^/]+\/(\d+)/); if (m) addView(m[1]); }
  // 星图拦下「查看达人资料」时以星图为准：剩余直接归 0
  const VIEW_CAP_RE = /查看.{0,8}(上限|次数|额度)|达人资料.{0,8}(上限|次数)|浏览.{0,6}上限/;
  function checkViewCap(text) {
    if (!text || text.length > 200000) return;
    let msg = ''; try { const j = JSON.parse(text); msg = (j && j.base_resp && j.base_resp.status_message) || ''; } catch (e) { return; }
    if (msg && VIEW_CAP_RE.test(msg)) { try { localStorage.setItem(qKey('viewcap'), msg.slice(0, 80)); } catch (e) {} updateQuotaBtn(); }
  }
  // 每发出一次搜索请求 = 消耗一次搜索次数
  function onSearchSent() {
    try { localStorage.setItem(qKey('search'), String(searchCount() + 1)); } catch (e) {}
    const [x, y] = btnPoint(); floatText('搜索 -1', x, y + 6, '#ff8a00', 16); updateQuotaBtn();
  }
  // 列表里点达人名字（新标签打开主页）时，在点击处先给一个 -1
  document.addEventListener('click', e => {
    const a = e.target && e.target.closest && e.target.closest('a[href*="/author-homepage/"]'); if (!a) return;
    const m = a.href.match(/\/(\d+)(?:[?#]|$)/); if (m && !viewedList().includes(m[1])) floatText('-1', e.clientX, e.clientY - 10, '#fe2c55', 34);
  }, true);
  let lastHref = '';
  setInterval(() => { updateQuotaBtn(); if (location.href !== lastHref) { lastHref = location.href; onAuthorPage(); } }, 1000);
  acctReady.then(updateQuotaBtn);

  // ---------- 1b. 隐藏 0 单后，从后面的页补齐 ----------
  // 视图第 p 页 = 「有单达人」序列里的第 (p-1)*limit+1 ~ p*limit 个，按星图原始顺序从第 1 页往后扫描
  let fetching = false, fillGen = 0, fillErr = '';
  function rawFetch(url, headers, body) {
    if (SITE === 'hh') {   // 花火页面替换了 XMLHttpRequest，原生 XHR 方法用不了，改用 fetch
      onSearchSent();
      const h = Object.assign({ 'content-type': 'application/json' }, headers || {});
      return F.call(PW, url, { method: 'POST', credentials: 'include', headers: h, body, signal: AbortSignal.timeout(15000) }).then(r => r.json());
    }
    return new Promise((res, rej) => {
      const x = new PW.XMLHttpRequest(); x.__xtSkip = true; XO.call(x, 'POST', url); x.withCredentials = true; onSearchSent();
      for (const [k, v] of Object.entries(headers || {})) { try { XH.call(x, k, v); } catch (e) {} }
      x.timeout = 15000;
      x.onload = () => { try { res(JSON.parse(x.responseText)); } catch (e) { rej(e); } };
      x.onerror = () => rej(new Error('network')); x.onabort = () => rej(new Error('abort')); x.ontimeout = () => rej(new Error('timeout'));
      XS.call(x, body);
    });
  }
  async function fetchPage(fk, n, rt = 0) {
    const base = fk.endsWith('|exp') ? fk.slice(0, -4) : fk;
    const t = reqTpl.get(base); if (!t) throw new Error('no request template');
    const b = JSON.parse(JSON.stringify(t.body)); if (SITE === 'hh') b.page = n; else b.page_param = Object.assign({}, b.page_param, { page: String(n) });
    if (fk !== base) b.attribute_filter = (b.attribute_filter || []).concat([{ field: { field_name: EXP_FIELD }, field_value: JSON.stringify(await getAllInds()) }]);
    const j = await rawFetch(t.url, t.headers, JSON.stringify(b));
    if (j && j.base_resp && /访问量已达上限|访问次数/.test(j.base_resp.status_message || '')) { quotaHit = true; trySwitchAccount(); throw new Error('quota'); }
    const hhMsg = SITE === 'hh' && j && j.code !== 0 ? String(j.msg || '') : '';
    if (hhMsg && /上限|次数/.test(hhMsg)) { quotaHit = true; throw new Error('quota'); }
    if ((j && j.base_resp && /频繁/.test(j.base_resp.status_message || '')) || /频繁|稍后/.test(hhMsg)) { fillErr = PN + '提示请求太频繁，暂停 45 秒后继续'; schedule(); if (rt >= 5) throw new Error('rate limited'); const g0 = fillGen; await new Promise(r => setTimeout(r, 45000 + Math.random() * 5000)); fillErr = ''; if (g0 !== fillGen) throw new Error('stale'); return fetchPage(fk, n, rt + 1); }   // 临时限流：等一会儿再试，不切号
    if (SITE === 'hh') { if (!j || j.code !== 0) throw new Error('search refused: ' + (j && j.msg)); j.authors = ((j.result && j.result.data) || []).map(x => ({ attribute_datas: x })); j.pagination = { total_count: j.result && j.result.total_count }; }
    else if (!j || (j.base_resp && j.base_resp.status_code !== 0)) throw new Error('search refused: ' + (j && j.base_resp ? j.base_resp.status_code + ' ' + j.base_resp.status_message : 'empty'));
    const list = (Array.isArray(j.authors) ? j.authors : []).map(a => parse(a.attribute_datas || {}));
    putPage(fk + '#' + n, list);
    if (j.pagination && j.pagination.total_count != null) totals.set(fk, Number(j.pagination.total_count));
    pcPost({ t: 'put', k: fk + '#' + n, l: list, ts: pageTs.get(fk + '#' + n), fk, tot: totals.has(fk) ? totals.get(fk) : NaN });
    savePageCache();
    return list;
  }
  // ---------- 屏蔽名单：右键行 →「屏蔽该达人」；存在本机，所有页面/条件都不再显示 ----------
  // 收藏：右键 →「收藏」，该行浅黄色；存本机（随插件数据一起备份）
  // 达人大标签：达人信息格右侧，点一下填写，回车保存（清空=删除）；存本机，随插件数据一起备份
  const BIG_KEY = 'xtcols_biglabel_v1';
  const bigLabels = (() => { try { return JSON.parse(localStorage.getItem(BIG_KEY) || '{}'); } catch (e) { return {}; } })();
  const saveBig = () => lsSet(BIG_KEY, JSON.stringify(bigLabels));
  lsLive(BIG_KEY, () => bigLabels, () => schedule());
  const bigHtml = id => bigLabels[id] ? `<span class="xtc-big has" data-id="${id}" title="点击修改">${esc(bigLabels[id])}</span>` : `<span class="xtc-big" data-id="${id}" title="点击添加标签">＋ 标签</span>`;
  const FAV_KEY = 'xtcols_fav_v1';
  const favs = (() => { try { return JSON.parse(localStorage.getItem(FAV_KEY) || '{}'); } catch (e) { return {}; } })();
  const saveFavs = () => lsSet(FAV_KEY, JSON.stringify(favs));
  lsLive(FAV_KEY, () => favs, () => schedule());
  // 花火收藏同步：收藏存进花火账号的 UP主清单「收入视角·收藏」，电脑、手机登同一个花火账号就能看到同一份黄底
  const favSync = (() => {
    if (SITE !== 'hh') return { toggle() {}, pull() {} };
    const API = '/commercialorder/api/web_api/v1/advertiser/new_favorites/', NAME = '收入视角·收藏';
    const MIG = 'xtcols_favsync_v1';   // 本设备是否已把本地收藏合并上云（只做一次，之后以云端为准）
    let fid = 0, fileOf = {}, busy = null, lastPull = 0, ops = 0, sig = '';
    const j = async (path, body) => { const r = await F.call(PW, API + path, body ? { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : { credentials: 'include' }); const d = await r.json(); if (!d || d.code !== 0) throw new Error((d && d.message) || 'fail'); return d.result; };
    const folder = async () => {
      if (fid) return fid;
      const find = async () => { const r = await j('list/get?page=1&size=50&folder_name=' + encodeURIComponent(NAME)); const f = ((r && r.data) || []).find(x => x.folder_name === NAME); return f ? f.folder_id : 0; };
      fid = await find();
      if (!fid) { await j('create', { folder_name: NAME, opportunity_id: '', creator_name: '', remark: '收入视角插件的收藏（电脑和手机同步用），请勿删除' }); fid = await find(); }
      return fid;
    };
    // 花火按「清单+UP+合作类型」去重，删掉的记录仍占位：同一个 UP 取消后再收藏会报「系统繁忙」，换个合作类型重试
    // v3.45：以前遇到「繁忙」就把合作类型 1→20 连着试、中间不停，批量镜像时最坏几百次请求（「繁忙」本身可能就是限流）。
    // 现在记住每个 UP 上次成功用的合作类型，从下一个开始试，最多试 4 次、每次间隔 1.5 秒
    const CT_KEY = 'xtcols_favct_v1';
    const ctOf = (() => { try { return JSON.parse(localStorage.getItem(CT_KEY) || '{}'); } catch (e) { return {}; } })();
    const add = async (id) => {
      if (fileOf[id]) return; const f = await folder(); let err;
      const start = ((ctOf[id] || 0) % 20) + 1;
      for (let i = 0; i < 4; i++) {
        const ct = ((start - 1 + i) % 20) + 1;
        if (i) await sleep(1500);
        try { await j('upper/add', { upper_infos: [{ upper_mid: Number(id), select_reason: '', creative_remark: '' }], folder_ids: [f], cooperation_type: ct, is_from_ai_select: 0 }); ctOf[id] = ct; lsSet(CT_KEY, JSON.stringify(ctOf)); return; }
        catch (e) { err = e; if (!/繁忙|重复|已存在/.test(e.message)) break; ctOf[id] = ct; }
      }
      lsSet(CT_KEY, JSON.stringify(ctOf));   // 下次从没试过的合作类型接着试
      throw err;
    };
    const del = async (id) => { const f = fileOf[id]; if (f) { await j('upper/delete', { file_id: f }); delete fileOf[id]; } };
    const paint = () => document.querySelectorAll('#xtc-table tbody tr[data-id]').forEach(tr => tr.classList.toggle('xtc-fav', !!favs[tr.dataset.id]));
    const fetchAll = async () => { const f = await folder(), out = {}; for (let pg = 1; pg < 50; pg++) { const r = await j(`upper/list/${f}?page=${pg}&size=100`); const d = (r && r.data) || []; for (const x of d) out[String(x.upper_mid)] = x; if (d.length < 100) break; } return out; };
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const favSig = () => Object.keys(favs).sort().join(',');

    // ===== 收藏存在用户自己的 GitHub 私密 Gist（v3.00 起）：不跟花火账号走，换号收藏不丢 =====
    // 令牌只有 gist 权限，存在本设备 localStorage；手机首次用「#xtcgh=令牌」链接打开花火写入（放 # 后面，不会发给 B站服务器）
    const GH_KEY = 'xtcols_gh', GIST_KEY = 'xtcols_gist', TOMB_KEY = 'xtcols_favtomb_v1', GDESC = '收入视角·收藏同步（请勿删除）', GFILE = 'xtc_favs.json';
    const tok = ghTok;
    const tomb = (() => { try { return JSON.parse(localStorage.getItem(TOMB_KEY) || '{}'); } catch (e) { return {}; } })();   // 取消收藏的记录 id → 时间，用来在多台设备之间合并
    for (const k in tomb) if (Date.now() - tomb[k] > 90 * 864e5) delete tomb[k];   // 取消收藏的记录只留 90 天
    const saveTomb = () => lsSet(TOMB_KEY, JSON.stringify(tomb));
    lsLive(TOMB_KEY, () => tomb);
    let gid = localStorage.getItem(GIST_KEY) || '', etag = '', gbusy = null, ghDead = false, gOk = false, gBack = 0, gidP = null;   // gOk：本次打开后云同步成功过；gBack：403/5xx 后暂停到这个时间
    const gh = async (path, opt = {}) => {
      const r = await ghFetch(path, opt);
      if (r.status === 304 || r.status === 404) return { s: r.status };
      if (r.status === 401) { if (!ghDead) { ghDead = true; toast('收藏云同步的 GitHub 令牌失效了，收藏暂时只存在本机'); } throw new Error('GitHub 401'); }
      if (!r.ok) { if (r.status === 403 || r.status === 429) { const rs = +r.headers.get('x-ratelimit-reset'); gBack = rs ? rs * 1000 + 5000 : Date.now() + 600e3; } else if (r.status >= 500) gBack = Date.now() + 60000; throw new Error('GitHub ' + r.status); }   // 额度用完按重置时间等，服务出错歇 1 分钟
      return { s: r.status, etag: r.headers.get('etag') || '', d: await r.json() };
    };
    let gChecked = false;   // 每次打开页面重新列一遍（两台设备同时首次运行各建了一个时，也会归到最早建的那个）
    const ensureGist = () => gid && gChecked ? Promise.resolve(gid) : (gidP || (gidP = ensureGist0().finally(() => { gidP = null; })));   // 同时多处调用只建一个
    const ensureGist0 = async () => {
      const r = await gistEnsure(gh, GDESC, gid, GFILE, '{"v":1,"items":{}}', 0); if (!r.listed) return gid;   // 收藏：可以用到最后的预留次数
      gChecked = true; if (r.changed) etag = ''; gid = r.id;
      localStorage.setItem(GIST_KEY, gid); return gid;
    };
    const readGist = async (cond) => {
      const id = await ensureGist();
      const r = await gh('/gists/' + id, cond && etag ? { headers: { 'If-None-Match': etag } } : {});
      if (r.s === 304) return null;
      if (r.s === 404) { gid = ''; gChecked = false; etag = ''; localStorage.removeItem(GIST_KEY); return readGist(false); }
      etag = r.etag; const f = r.d.files && r.d.files[GFILE]; let c = f ? f.content : '';
      if (f && f.truncated) { const rr = await gmFetch(f.raw_url, { cache: 'no-store' }); if (!rr.ok) { etag = ''; throw new Error('Gist raw ' + rr.status); } c = await rr.text(); }
      if (!f) return {};
      let o; try { o = JSON.parse(c); } catch (e) { etag = ''; throw new Error('云端收藏文件内容损坏，未覆盖'); }   // 读坏了不能当成空的，否则会用本机覆盖云端
      return (o && o.items) || {};
    };
    const writeGist = async (items) => { if (!gwTake()) throw new Error('本设备本小时 GitHub 写入次数已用完'); await gh('/gists/' + (await ensureGist()), { method: 'PATCH', body: JSON.stringify({ files: { [GFILE]: { content: JSON.stringify({ v: 1, items }) } } }) }); etag = ''; };
    // 每个 UP 取最后一次操作（收藏/取消）为准；返回合并结果、本机是否变了、云端是否需要更新
    const merge = (remote) => {
      const local = {};
      for (const id in favs) local[id] = { nick: favs[id].nick || '', ts: favs[id].ts || 0 };
      for (const id in tomb) if (!local[id] || tomb[id] > local[id].ts) local[id] = { del: 1, ts: tomb[id] };
      const out = {}; let push = false, changed = false;
      for (const id in remote) if (remote[id] && remote[id].del && Date.now() - remote[id].ts > 90 * 864e5) { delete remote[id]; push = true; }   // 云端的删除记录也只留 90 天（以前云端永远不清，本机每次打开都清掉又被同步回来）
      for (const id of new Set([...Object.keys(local), ...Object.keys(remote)])) {
        const L = local[id], R = remote[id];
        if (!R || (L && L.ts > R.ts)) { out[id] = L; push = true; continue; }
        out[id] = R;
        if (!L || L.ts !== R.ts || !!L.del !== !!R.del) {
          changed = true;
          if (R.del) { delete favs[id]; tomb[id] = R.ts; } else { favs[id] = { nick: R.nick || (favs[id] && favs[id].nick) || '', ts: R.ts }; delete tomb[id]; }
        }
      }
      return { out, push, changed };
    };
    // 花火「收入视角·收藏」清单只当镜像：跟着本机收藏补齐/删除，方便在花火里一键下单；新租的号也会自动补齐
    let mirT = 0, mirBusy = false;
    const mirror = () => { clearTimeout(mirT); mirT = setTimeout(async () => {
      if (mirBusy) return mirror(); mirBusy = true;
      try {
        const remote = await fetchAll(); fileOf = {}; for (const id in remote) fileOf[id] = remote[id].file_id;
        let addFail = 0; for (const id of Object.keys(favs).filter(id => !remote[id]).slice(0, 15)) { try { await add(id); addFail = 0; } catch (e) { if (++addFail >= 3) break; } await sleep(1500); }   // 每轮最多补 15 个、间隔 1.5 秒；连续 3 个失败就停（多半在限流），下轮再补
        if (gOk) for (const id of Object.keys(remote).filter(id => !favs[id]).slice(0, 30)) { try { await del(id); } catch (e) {} await sleep(800); }   // 云同步成功过才删，免得 GitHub 连不上时把花火清单删空
      } catch (e) { console.warn('[收入视角] 花火清单镜像失败', e); }
      finally { mirBusy = false; }
    }, 1500); };
    const gsync = (cond) => gbusy || (gbusy = (async () => {
      try {
        if (Date.now() < gBack) return;
        const remote = await readGist(cond); if (remote === null) { gOk = true; return; }
        const m = merge(remote);
        const ns = favSig(); if (m.changed || ns !== sig) { sig = ns; saveFavs(); saveTomb(); paint(); mirror(); }   // v3.52：先存本机再写云端（以前云端写失败，合并来的改动只在内存里，刷新就丢）
        if (m.push) await writeGist(m.out); gOk = true;
        lastPull = Date.now();
      } catch (e) { etag = ''; if (/写入次数已用完|预算/.test(e.message)) gBack = Date.now() + 5 * 60e3; console.warn('[收入视角] 收藏云同步失败', e); }   // 清掉 etag：下次轮询完整读一遍并补传本机改动。v3.45：写入额度用完时歇 5 分钟（以前每 4 秒完整读一次 Gist，开几页就能撞上 GitHub 读取上限）
      finally { gbusy = null; }
    })());

    // ===== 没配 GitHub 令牌时：沿用旧办法，以花火清单为准同步（换号会丢） =====
    const pull = (force) => {
      if (tok()) return ghDead || (!force && ops) ? Promise.resolve() : gsync(!force);   // 令牌失效时只用本机，不退回「以花火为准」（会删本机收藏）
      return (!force && ops) ? Promise.resolve() : busy || (busy = (async () => {
      try {
        let remote = await fetchAll(), keepLocal = false;
        if (!localStorage.getItem(MIG)) {   // 第一次：本地有、云端没有的收藏补传上去；有传失败的就先保留本地，下次再传
          const up = Object.keys(favs).filter(id => !remote[id]);
          for (const id of up) { try { await add(id); } catch (e) { keepLocal = true; } await sleep(1500); }
          if (up.length) remote = await fetchAll();
          if (!keepLocal) localStorage.setItem(MIG, String(Date.now()));
        }
        fileOf = {}; for (const id in remote) fileOf[id] = remote[id].file_id;
        if (!keepLocal) for (const id of Object.keys(favs)) if (!remote[id]) delete favs[id];
        for (const id in remote) if (!favs[id]) favs[id] = { nick: remote[id].nickname || '', ts: Date.now() };
        const ns = favSig(); if (ns !== sig) { sig = ns; saveFavs(); paint(); }
        lastPull = Date.now();
      } catch (e) { console.warn('[收入视角] 收藏同步失败', e); }
      finally { busy = null; }
    })()); };
    const toggle = async (id, on, nick) => {
      const now = Date.now();
      if (on) { favs[id] = Object.assign({ nick }, favs[id] || {}, { ts: now }); delete tomb[id]; } else { delete favs[id]; tomb[id] = now; }
      saveFavs(); saveTomb(); sig = favSig(); paint();
      if (tok()) {
        if (ghDead) { mirror(); return; }
        clearTimeout(favT); favT = setTimeout(() => { etag = ''; gsync(false).then(() => mirror()); }, 5000);   // 5 秒防抖：连续点多个收藏只写一次 Gist
        return;
      }
      ops++;   // 操作进行中暂停定时同步，免得半路把刚点的收藏刷回去
      try { await (busy || Promise.resolve()); if (on) { await add(id); await pull(true); } else { if (!fileOf[id]) await pull(true); await del(id); } }
      catch (e) { toast(`收藏没能同步到花火：${e.message}，请稍后再点一次`); }
      finally { ops--; }
      if (on) favs[id] = favs[id] || { nick, ts: now }; else delete favs[id];   // 以这次操作为准（防止中途的同步把它改回去）
      sig = favSig(); saveFavs(); paint();
    };
    // 实时同步：页面在前台时每 4 秒查一次云端（没变化时 GitHub 回 304，不占额度），切回页面/窗口时立刻查；后台标签页不查
    setTimeout(() => { pull(true); if (tok()) setTimeout(mirror, 4000); }, 1500);
    const nowPull = () => { if (document.visibilityState === 'visible' && Date.now() - lastPull > 1500) pull(); };
    document.addEventListener('visibilitychange', nowPull); PW.addEventListener('focus', nowPull); PW.addEventListener('pageshow', nowPull);
    let favT = 0;
    let tick = 0; setInterval(() => { if (document.visibilityState === 'visible' && (tok() || ++tick % 8 === 0)) pull(); }, 4000);   // 有令牌每 4 秒（304 不占额度）；没令牌查的是花火接口，放慢到 32 秒防风控
    return { toggle, pull };
  })();
  const BLOCK_KEY = 'xtcols_blocked_v1';
  let blocked = (() => { try { return JSON.parse(localStorage.getItem(BLOCK_KEY) || '{}'); } catch (e) { return {}; } })();   // id → {nick, ts}
  const isBlocked = a => !!blocked[String(a.id)];
  const saveBlocked = () => lsSet(BLOCK_KEY, JSON.stringify(blocked));
  lsLive(BLOCK_KEY, () => blocked, () => schedule());
  // ---------- 报价区间拼接：选一个大区间时，复用已经扫完的小区间，只补扫缺口 ----------
  // 例：已扫完 0.2~0.5万、0.5~1万、5~10万，再选 0.2~10万 → 直接拼这三段，只去星图补扫 1万~5万
  // 其他筛选条件（粉丝数、合作行业等）必须完全一样才拼
  const grpInfoCache = new Map();
  function groupInfo(sk) {
    if (grpInfoCache.has(sk)) return grpInfoCache.get(sk);
    let info = null;
    if (SITE === 'hh') {   // 花火：报价条件在 price_info[0]（cooperation_type 合作形式 + price_min/price_max）
      try {
        const o = JSON.parse(sk), pi = (o.price_info || [])[0];
        if (pi) {
          const lo = +pi.price_min || 0, hi = !(+pi.price_max > 0) || +pi.price_max >= 99999999 ? Infinity : +pi.price_max;   // 0/空 = 不封顶（「X万以上」）
          const c = JSON.parse(sk); c.price_info = [Object.assign({}, pi, { price_min: 0, price_max: 0 })]; delete c.order_by; delete c.sort;
          info = { base: JSON.stringify(c) + '|' + pi.cooperation_type, lo, hi, rel: pi.cooperation_type, hasPrice: true };
        } else info = { hasPrice: false };
      } catch (e) {}
      grpInfoCache.set(sk, info); return info;
    }
    try {
      const exp = sk.endsWith('|exp'), o = JSON.parse(exp ? sk.slice(0, -4) : sk);
      let lo = 0, hi = Infinity, rel = null; const af = [];
      for (const f of o.attribute_filter || []) {
        const n = f.field && f.field.field_name;
        if (n === 'price_by_video_type__ge') { lo = +f.field_value || 0; rel = f.field.rel_id; }
        else if (n === 'price_by_video_type__le') { hi = +f.field_value; rel = f.field.rel_id; }
        else af.push(f);
      }
      const c = Object.assign({}, o, { attribute_filter: af }); delete c.sort_param;
      info = { base: JSON.stringify(c) + (exp ? '|exp' : '') + '|' + rel, lo, hi, rel, hasPrice: rel != null };
    } catch (e) {}
    grpInfoCache.set(sk, info); return info;
  }
  const HH_CAP = 10000;   // 花火一组条件最多给 10000 人（500 页）：总数到这个值说明被截断了，不算扫全（v3.63）
  function groupComplete(sk, limit, capOk) {
    const t = totals.get(sk); if (t == null) return false;
    if (SITE === 'hh' && !capOk && t >= HH_CAP) return false;
    const last = Math.max(1, Math.ceil(t / limit));
    for (let n = 1; n <= last; n++) if (!pageCache.has(sk + '#' + n)) return false;
    return true;
  }
  function gapKey(sk, lo, hi) {   // 造一个「缺口区间」的查询（用当前条件的请求模板，只改报价上下限）
    if (SITE === 'hh') {
      const t = reqTpl.get(sk); if (!t || !t.body || !(t.body.price_info || [])[0]) return null;
      const b = JSON.parse(JSON.stringify(t.body));
      b.price_info = [Object.assign({}, b.price_info[0], { price_min: lo, price_max: isFinite(hi) ? hi : 99999999 })];
      const c = JSON.parse(JSON.stringify(b)); delete c.page; delete c.size; delete c.request_id;
      const gfk = JSON.stringify(c);
      if (!reqTpl.has(gfk)) reqTpl.set(gfk, { url: t.url, headers: t.headers, body: b });
      return gfk;
    }
    const exp = sk.endsWith('|exp'), fk = exp ? sk.slice(0, -4) : sk, t = reqTpl.get(fk), me = groupInfo(sk);
    if (!t || !t.body || !me) return null;
    const b = JSON.parse(JSON.stringify(t.body));
    b.attribute_filter = (b.attribute_filter || []).filter(f => !(f.field && /^price_by_video_type__(ge|le)$/.test(f.field.field_name)));
    if (lo > 0) b.attribute_filter.push({ field: { field_name: 'price_by_video_type__ge', rel_id: me.rel }, field_value: String(lo) });
    if (isFinite(hi)) b.attribute_filter.push({ field: { field_name: 'price_by_video_type__le', rel_id: me.rel }, field_value: String(hi) });
    const c = JSON.parse(JSON.stringify(b)); delete c.page_param;
    const gfk = JSON.stringify(c);
    if (!reqTpl.has(gfk)) reqTpl.set(gfk, { url: t.url, headers: t.headers, body: b });
    return gfk + (exp ? '|exp' : '');
  }
  // 花火子区间查询（v3.63 电脑后台扫描用）：s = [报价下限, 报价上限(-1=不封顶), 粉丝下限, 粉丝上限]；报价下限为 null 表示不改报价
  // v3.65：两组花火条件「实质相同」吗——只比真正影响结果的筛选项；排序、每页条数、手机版多带的空参数都不看
  const HH_NOISE = new Set(['page', 'size', 'page_size', 'request_id', 'order_by', 'sort', 'label_array', 'cpm_type', 'cpm_cycle', 'cpc_traffic_type', 'cpc_cycle', 'cpe_traffic_type', 'cpe_cycle', 'play_median_traffic_type', 'play_median_cycle', 'use_dynamic_score', 'control_group', 'marketing_target', 'panel_type', 'has_condition', 'av_honor', 'is_x_plan_better_up', 'goods_ctr_type']);
  const hhEmpty = v => v == null || v === '' || v === 0 || v === '0' || v === false || (Array.isArray(v) && !v.length);
  const hhNormV = v => Array.isArray(v) ? v.map(hhNormV) : v && typeof v === 'object' ? Object.keys(v).sort().filter(k => !hhEmpty(v[k])).map(k => [k, hhNormV(v[k])]) : (typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v) ? +v : v);
  const hhNormC = new Map();
  function hhNorm(sk) {
    if (hhNormC.has(sk)) return hhNormC.get(sk);
    let r = sk; try { const b = JSON.parse(sk), o = {}; for (const k in b) if (!HH_NOISE.has(k) && !hhEmpty(b[k])) o[k] = b[k]; r = JSON.stringify(hhNormV(o)); } catch (e) {}
    if (hhNormC.size > 500) hhNormC.clear(); hhNormC.set(sk, r); return r;
  }
  const hhSame = (a, b) => !!a && !!b && (a === b || hhNorm(a) === hhNorm(b));
  function hhSubKey(sk, s) {
    let t = reqTpl.get(sk);
    if ((!t || !t.body) && SITE === 'hh') { try { const b = JSON.parse(sk), any = [...reqTpl.values()].find(x => x && x.url && /upper_square\/search/.test(x.url)); if (b && typeof b === 'object' && any) { t = { url: any.url, headers: any.headers, body: Object.assign({ page: 1, size: 20 }, b) }; reqTpl.set(sk, t); } } catch (e) {} }   // 电脑扫的那组本机没搜过：用条件本身补一个模板
    if (!t || !t.body) return null;
    const b = JSON.parse(JSON.stringify(t.body));
    if (s[0] != null && (b.price_info || [])[0]) b.price_info = [Object.assign({}, b.price_info[0], { price_min: s[0], price_max: s[1] < 0 ? 99999999 : s[1] })];
    b.min_fans_num = s[2]; b.max_fans_num = s[3];
    const c = JSON.parse(JSON.stringify(b)); delete c.page; delete c.size; delete c.request_id;
    const gfk = JSON.stringify(c); if (gfk === sk) return sk;
    if (!reqTpl.has(gfk)) reqTpl.set(gfk, { url: t.url, headers: t.headers, body: b });
    return gfk;
  }
  function hhRange0(sk) {   // 这组条件本身的 [报价下限, 报价上限, 粉丝下限, 粉丝上限]
    const t = reqTpl.get(sk); if (!t || !t.body) return null;
    const b = t.body, pi = (b.price_info || [])[0];
    return [pi ? +pi.price_min || 0 : null, pi ? (+pi.price_max > 0 && +pi.price_max < 99999999 ? +pi.price_max : -1) : null, +b.min_fans_num || 0, +b.max_fans_num > 0 ? +b.max_fans_num : 1e9];
  }
  // 电脑分段扫完的结果：把每一段（本机已收齐的）拼成一个名单
  function buildRobotView(fk, limit, fin) {
    const seen = new Set(), good = [], subs = []; let pages = 0, total = 0, ts = Infinity;
    for (const f of fin) {
      const k = hhSubKey(fk, f), last = Math.max(1, Math.ceil((f[4] || 0) / limit)); total += last;
      if (!k || !groupComplete(k, limit, true)) continue;
      subs.push(k); pages += last;
      for (let n = 1; n <= last; n++) { for (const a of pageCache.get(k + '#' + n) || []) { hhSyncOrd(a); if ((a.orders > 0 || a.orders < 0) && !isBlocked(a) && !seen.has(a.id)) { seen.add(a.id); good.push(a); } } const t = pageTs.get(k + '#' + n); if (t && t < ts) ts = t; }
    }
    return { rows: good, good: good.length, done: true, missing: null, scanned: pages, lastPage: total, sk: fk, scanMax: total, capped: false, exhausted: false, composite: { robot: true, subs, gaps: [], parts: fin.length }, dataTs: ts };
  }
  function compositePlan(sk, limit) {
    const me = groupInfo(sk); if (!me || !me.hasPrice || groupComplete(sk, limit)) return null;
    const sks = new Set(); for (const k of pageCache.keys()) sks.add(k.slice(0, k.lastIndexOf('#')));
    const subs = [];
    for (const g of sks) {
      if (g === sk) continue; const gi = groupInfo(g);
      if (gi && gi.base === me.base && gi.lo >= me.lo && gi.hi <= me.hi && groupComplete(g, limit)) subs.push({ sk: g, lo: gi.lo, hi: gi.hi });
    }
    if (!subs.length) return null;
    subs.sort((a, b) => a.lo - b.lo || b.hi - a.hi);
    const used = [], gaps = []; let cur = me.lo;
    for (const s of subs) {
      if (s.hi <= cur && used.length) continue;   // 被前面的区间完全盖住
      if (s.lo > cur + 1) gaps.push([cur, s.lo]);
      used.push(s); cur = Math.max(cur, s.hi);
    }
    if (cur < me.hi) gaps.push([cur, me.hi]);
    const g2 = gaps.map(([lo, hi]) => ({ lo, hi, sk: gapKey(sk, lo, hi) }));
    if (g2.some(g => !g.sk)) return null;
    return { subs: used, gaps: g2 };
  }
  function buildComposite(fk, limit, plan) {
    const full = fullScan.has(fk), seen = new Set(), good = [];
    const add = l => { for (const a of l || []) if ((SITE !== 'hh' || (hhSyncOrd(a), true)) && (a.orders > 0 || (SITE === 'hh' && a.orders < 0)) && !isBlocked(a) && !seen.has(a.id)) { seen.add(a.id); good.push(a); } };
    let pages = 0, total = 0, missing = null, missSk = null, missMax = 0, ts = Infinity;
    for (const s of plan.subs) {
      const last = Math.max(1, Math.ceil(totals.get(s.sk) / limit));
      for (let n = 1; n <= last; n++) { add(pageCache.get(s.sk + '#' + n)); const t = pageTs.get(s.sk + '#' + n); if (t && t < ts) ts = t; }
      pages += last; total += last;
    }
    for (let n = 1; pageCache.has(fk + '#' + n); n++) add(pageCache.get(fk + '#' + n));   // 当前区间自己已经扫到的页也算上
    for (const g of plan.gaps) {
      if (full) { fullScan.add(g.sk); scanLimit.set(g.sk, Infinity); }
      const t = totals.get(g.sk), last = t != null ? Math.max(1, Math.ceil(t / limit)) : 1;
      let n = 1; for (; n <= last; n++) { const l = pageCache.get(g.sk + '#' + n); if (!l) break; add(l); pages++; const tt = pageTs.get(g.sk + '#' + n); if (tt && tt < ts) ts = tt; }
      total += last;
      const lim = full ? last : 1;   // 默认只扫缺口的第 1 页；点「完整扫描」才把缺口扫完
      if (missing == null && n <= lim) { missing = n; missSk = g.sk; missMax = lim; }
    }
    return { rows: good, good: good.length, done: missing == null, missing, missSk, missMax, scanned: pages, lastPage: total, sk: fk, scanMax: total, capped: false, exhausted: false, composite: plan, dataTs: ts };
  }
  function buildView() {
    if (!view || !hideZero) { if (SITE === 'hh') srcPage.forEach(hhSyncOrd); return { rows: srcPage.filter(a => !isBlocked(a)), done: true, scanned: 0 }; }
    const { limit } = view; const fk = scanKey(view.fk); const need = limit;   // 不分页：至少凑满一屏，其余靠「完整扫描」
    if (SITE === 'hh') { let r = null; try { r = rScan.finFor(fk); } catch (e) {} if (r && r.f.length) return buildRobotView(r.sk, r.l || 20, r.f); }   // 电脑扫过实质相同的条件：直接用电脑的结果（按电脑的每页条数拼）
    const plan = compositePlan(fk, limit); if (plan) return buildComposite(fk, limit, plan);
    const max = scanLimit.get(fk) || MAX_SCAN;
    const total = totals.get(fk); const lastPage = total != null ? Math.max(1, Math.ceil(total / limit)) : Infinity;
    const seen = new Set(); const good = []; let n = 1, missing = null, scanned = 0;
    for (; n <= lastPage; n++) {
      const list = pageCache.get(fk + '#' + n);
      if (!list && fsRestored.has(fk) && n > 1 && !(Date.now() - (fsSaved[fk] || 0) < 864e5)) { fsRestored.delete(fk); fullScan.delete(fk); scanLimit.delete(fk); delete fsSaved[fk]; saveFs(); return buildView(); }   // 以前的完整扫描缓存已过期/被清：不悄悄重扫，等你再点「完整扫描」；24 小时内点的（多半是扫到一半刷新了）就接着扫完
      if (!list) { if (n > max) break; missing = n; break; }   // 超过扫描上限且本地没有：停（不去抓）；上限内没有：去抓
      scanned = n;
      for (const a of list) { if (SITE === 'hh') hhSyncOrd(a); if ((a.orders > 0 || (SITE === 'hh' && a.orders < 0)) && !isBlocked(a) && !seen.has(a.id)) { seen.add(a.id); good.push(a); } }
      if ((good.length >= need && !fullScan.has(fk) && !pageCache.has(fk + '#' + (n + 1))) || !list.length) break;   // 后面的页已在本地缓存里就继续显示
    }
    const rows = good.slice();   // 所有扫到的达人放在同一页
    const short = !missing && good.length < need;
    return { rows, good: good.length, done: !missing, missing, scanned, lastPage, sk: fk, scanMax: Math.max(scanned, Math.min(lastPage, max)), capped: short && scanned >= max && lastPage > max, exhausted: short };
  }
  const failed = new Map();   // fk → 连续失败次数
  async function fillLoop() {
    const gen = ++fillGen; fetching = true; fillErr = '';
    await pcReady; if (gen !== fillGen) return;
    try {
      for (let guard = 0; guard < 2000; guard++) {
        if (gen !== fillGen) return;                       // 已被新条件的任务取代
        if (quotaHit) { fillErr = PN + '今日搜索次数已达上限，已停止补齐，明天恢复'; break; }
        const v = view; if (!v || !hideZero) break;
        const r = buildView(); if (r.done) break;
        const sk = r.missSk || r.sk;
        if ((failed.get(sk) || 0) >= 3) { fillErr = `补齐时${SITE === 'hh' ? '花火' : '星图'}接口连续失败，已暂停（刷新页面可重试）`; break; }
        const batch = [];
        const rate = r.scanned ? r.good / (r.scanned * v.limit) : 0;
        const conc = fullScan.has(sk) ? CONC_FULL : CONC;
        const want = fullScan.has(sk) ? conc : rate > 0 ? Math.ceil((v.page * v.limit - r.good) / (rate * v.limit)) : CONC;
        for (let n = r.missing; n <= (r.missMax || r.scanMax) && batch.length < Math.max(1, Math.min(conc, want)); n++) if (!pageCache.has(sk + '#' + n)) batch.push(n);
        const res = await Promise.allSettled(batch.map(n => fetchPage(sk, n)));
        const bad = res.filter(x => x.status === 'rejected');
        if (quotaHit) { fillErr = PN + '今日搜索次数已达上限，已停止补齐，明天恢复'; break; }
        if (bad.length) { failed.set(sk, (failed.get(sk) || 0) + 1); console.warn('[星图列] 补齐请求失败，稍后重试：' + bad.map(x => x.reason && x.reason.message).join(' / ') + ' 页=' + batch.join(',')); }
        else failed.set(sk, 0);
        if (gen !== fillGen) return;
        schedule();
        await new Promise(s => setTimeout(s, fullScan.has(sk) ? 1000 + Math.random() * 1000 : 120 + Math.random() * 120));   // v3.45：完整扫描（几百页、无人盯着）放慢到每批隔 1~2 秒，前 100 页照旧快
      }
    } finally { if (gen === fillGen) { fetching = false; schedule(); } }
  }
  let lastFk = null, shownRows = [];
  function ensureFill(bv) {
    // 条件变了：立即开新任务（旧任务在下一步自动退出）；条件没变且没有任务在跑：续上
    const fk = view && view.fk;
    if (ROBOT) return;   // 机器人自己按报价区间扫，不走页面补齐
    try { if (SITE === 'hh' && fk && rScan.busy(scanKey(fk))) { lastFk = fk; return; } } catch (e) {}
    if (fk !== lastFk) { lastFk = fk; if (!bv.done && !quotaHit) { fillErr = ''; setTimeout(fillLoop, 0); } return; }
    if (!bv.done && !fetching && !fillErr && !quotaHit) setTimeout(fillLoop, 0);
  }

  // ---------- 2. 字段计算 ----------
  const num = v => { const n = Number(v); return isFinite(n) ? n : 0; };
  function parse(d) {
    if (SITE === 'hh') return hhParse(d);
    const zhi = num(d.price_20_60), ding = num(d.price_60);           // 植入视频 / 定制视频报价
    const prices = [['植入', zhi, num(d.prospective_20_60_cpm)], ['定制', ding, num(d.prospective_60_cpm)]].filter(p => p[1] > 0);
    const low = prices.length ? prices.reduce((a, b) => (b[1] < a[1] ? b : a)) : null;
    const orders = num(d.star_item_count_within_30d);                  // 近30天星图商单（销量）
    let items = []; try { items = JSON.parse(d.last_10_items || '[]'); } catch (e) {}
    const cut = Date.now() / 1000 - 30 * 86400;
    const posts30 = items.filter(i => num(i.item_create_time) >= cut).length;
    return {
      id: d.id, uid: d.core_user_id, nick: d.nick_name, avatar: d.avatar_uri, follower: num(d.follower),
      city: [d.province, d.city].filter(Boolean).join('-'), tags: (() => { try { return Object.keys(JSON.parse(d.tags_relation || '{}')).join('/'); } catch (e) { return ''; } })(),
      fansInc30: num(d.fans_increment_within_30d), vvMid: num(d.vv_median_30d), interact: num(d.interact_rate_within_30d),
      zhi, ding, low, ecomAov: d.ecom_avg_order_value_30d_range || '',
      orders, posts30, postsCapped: items.length >= 10 && posts30 >= 10,
      income: low ? low[1] * orders : 0, cpm: low ? low[2] : 0,
      histPrices: (() => { try { return JSON.parse(d.assign_task_price_list || '[]'); } catch (e) { return []; } })(),
    };
  }
  // ---------- 花火（huahuo.bilibili.com）专用：数据格式转换、近30天商单逐个补查、视频与播放地址 ----------
  const hhJson = async u => { const r = await fetch(u, { credentials: 'include', signal: AbortSignal.timeout(20000) });   /* v3.76：请求挂住 20 秒算失败（以前没超时，一次挂住整个补查永久卡死） */ if (r.status === 429 || r.status === 412) throw new Error('查询太频繁（HTTP ' + r.status + '）'); if (!r.ok) throw new Error('HTTP ' + r.status); const j = await r.json(); if (!j || j.code !== 0) throw new Error((j && j.msg) || 'refused'); return j.result; };
  let hhRobotProg = null;   // 电脑后台机器人：整批补查进度
  const HH_API = '/commercialorder/api/web_api/v1/advertiser/';
  const HH_ORD_KEY = 'xtcols_hhorders_v1';   // up 主 id → [近30天商单数, 查询时间]
  // 「近30天商单数」是滚动窗口：缓存太久就等于拿上个月的窗口当今天用，所以只信 3 天，过期自动重查
  // v3.68：3 天太短——每天上限 2 万，5 万人要查 2.5 天，前面查的还没用上就过期重查，永远凑不齐。改成 7 天（显示的是查询当天的真实近 30 天商单数）
  const HH_ORD_TTL = 7 * 864e5;
  // v3.68：商单数改存 IndexedDB（以前存 localStorage，最多 2 万条，5 万人的完整扫描存不下）。启动时异步读入，读完之前不写、不排队补查
  const hhOrd = {}; let hhOrdLoaded = false;
  const hhOrdBC = typeof BroadcastChannel === 'function' ? new BroadcastChannel('xtc-ord-' + SITE) : null;   // 同设备其他标签页查到的结果（以前靠 localStorage 的 storage 事件）
  let hhOrdNoWrite = false;   // v3.75：IndexedDB 读不出来时只在内存里用，不写回（以前读失败当成空表，把几万条商单数写成 0 条）
  const hhOrdGet = async () => { for (let i = 0; ; i++) { try { return await idb.get('hhord', true); } catch (e) { if (i >= 2) { hhOrdNoWrite = true; console.warn('[收入视角] 商单数缓存读取失败，本次不写回', e); return undefined; } await new Promise(r => setTimeout(r, 3000)); } } };
  const hhOrdReady = hhOrdGet().then(v => {
    const now = Date.now(); let o = v && typeof v === 'object' ? v : null;
    if (!o) try { o = JSON.parse(localStorage.getItem(HH_ORD_KEY) || '{}'); } catch (e) { o = {}; }   // 老版本存在 localStorage 里的搬过来
    for (const k in o) { const x = okOrd(k, o[k], now); if (x && (!hhOrd[k] || hhOrd[k][1] < x[1])) hhOrd[k] = x; }
  }).catch(e => { hhOrdNoWrite = true; console.warn('[收入视角] 商单数缓存读入出错，本次不写回', e); }).then(() => { hhOrdLoaded = true; writeHhOrd(true); try { localStorage.removeItem(HH_ORD_KEY); } catch (e) {} try { schedule(); hhPump(); } catch (e) {} });
  let hhOrdT = 0;   // 整张表有几百 KB：合并 1.5 秒内的多次改动只写一次 localStorage（以前每查一个、每收到一条实时结果都整表写一遍）
  const HH_ORD_MAX = 300000;   // v3.68：存 IndexedDB 后不再和 localStorage 抢 5MB，上限放宽到 30 万
  const trimHhOrd = max => { const ks = Object.keys(hhOrd); if (ks.length > max) for (const k of ks.sort((a, b) => hhOrd[a][1] - hhOrd[b][1]).slice(0, ks.length - max)) delete hhOrd[k]; };
  const writeHhOrd = now => { clearTimeout(hhOrdT); hhOrdT = 0; const go = () => { hhOrdT = 0; if (!hhOrdLoaded || hhOrdNoWrite) return; trimHhOrd(HH_ORD_MAX); idb.set('hhord', hhOrd); }; if (now) go(); else hhOrdT = setTimeout(go, 5000); };
  lsEvict.push(() => { localStorage.removeItem('xtcols_inds'); localStorage.removeItem(MCN_CACHE_KEY); localStorage.removeItem(MCN_TS_KEY); },
    () => { try { localStorage.removeItem(HH_ORD_KEY); } catch (e) {} });   // 写满时先删可再生的缓存（行业列表、MCN），还不够再把商单数缓存砍到最新 5000 条（本来就不到 5000 条就不动；正在写的就是它时只砍内存，由 lsSet 重新生成）
  PW.addEventListener('pagehide', () => { if (hhOrdT) writeHhOrd(true); });
  const saveHhOrd = () => { writeHhOrd(); try { hhCacheSync.dirty(); } catch (e) {} };
  const hhOrdOf = id => { const o = hhOrd[id]; return o && Date.now() - o[1] < HH_ORD_TTL ? o[0] : -1; };
  // 本地缓存页里的行带着当时查到的商单数：每次显示前按 hhOrd 校正，过期的改回「查询中」(-1)，随后自动排队重查
  if (hhOrdBC) hhOrdBC.onmessage = e => { try { const m = e.data; if (!Array.isArray(m)) return; const v = okOrd(String(m[0]), m[1], Date.now()); if (v && (!hhOrd[m[0]] || hhOrd[m[0]][1] < v[1])) { hhOrd[m[0]] = v; schedule(); } } catch (er) {} };
  // v3.45：别的设备 / 云端 / 其他标签页传来的数据一律先清洗再用。以前云端商单数原样拼进网页，拿到令牌的人能往 Gist 里塞脚本
  const okOrd = (k, v, now) => /^\d{1,20}$/.test(k) && Array.isArray(v) && Number.isFinite(+v[0]) && +v[0] >= 0 && Number.isFinite(+v[1]) && now - v[1] < HH_ORD_TTL && +v[1] <= now + 600e3 ? [+v[0], +v[1]] : null;
  const cleanRow = a => {
    if (!a || typeof a !== 'object' || !/^\d{1,24}$/.test(String(a.id))) return null;
    const s = v => v == null ? '' : String(v).slice(0, 300);
    const o = Object.assign({}, a, { id: String(a.id), uid: s(a.uid), nick: s(a.nick), avatar: s(a.avatar), city: s(a.city), tags: s(a.tags), ecomAov: s(a.ecomAov), mcn: a.mcn == null ? a.mcn : s(a.mcn), postsCapped: !!a.postsCapped });
    for (const k of ['follower', 'fansInc30', 'vvMid', 'interact', 'zhi', 'ding', 'orders', 'posts30', 'totalOrders', 'income', 'cpm']) o[k] = num(a[k]);
    o.low = Array.isArray(a.low) && /^(植入|定制)$/.test(a.low[0]) ? [a.low[0], num(a.low[1]), num(a.low[2])] : null;
    o.histPrices = Array.isArray(a.histPrices) ? a.histPrices.map(num) : [];
    o.otherPrices = Array.isArray(a.otherPrices) ? a.otherPrices.filter(Array.isArray).map(([k, v]) => [s(k), num(v)]) : [];
    return o;
  };
  const cleanRows = l => Array.isArray(l) ? l.map(cleanRow).filter(Boolean) : [];
  const hhSyncOrd = a => { const o = hhOrdOf(String(a.id)); if (a.orders !== o) { a.orders = o; a.income = a.low && o > 0 ? a.low[1] * o : 0; } };
  // ---------- 花火扫描数据跨设备同步（v3.20）：近 3 天的商单数 + 已扫列表页 + 总人数，存进收藏同步用的同一个私密 Gist（文件 xtc_hhcache.json，gzip 后 base64）----------
  // 同一个 UP / 同一页以更新的为准；拉：打开 4 秒后 + 前台每 5 分钟（没变化 GitHub 回 304）；推：有新数据 2 分钟后、最快 10 分钟一次（「修改 Gist」整个账号每小时只有 100 次），切走页面时立即
  const hhCacheSync = (() => {
    if (SITE !== 'hh') return { dirty() {}, now() {} };
    const FILE = 'xtc_hhcache.json', KEEP = HH_ORD_TTL, KEEP_PG = CACHE_DAYS * DAY, KEEP_GIST = 7 * DAY, GIST_MAX = 90e6, PART = 7e6, PARTF = i => 'xtc_hhcache_' + i + '.json';   // v3.63：压缩后按 7MB 拆成多个文件（Gist 单文件超 10MB 读不出）   // 商单数只信 3 天；列表页和本地缓存一样留 30 天
    const tok = ghTok, gid = () => localStorage.getItem('xtcols_gist') || '';
    let parts = [];   // 云端现有的分片文件名
    let etag = '', busy = null, dirtyT = 0, lastPush = 0, isDirty = false, back = 0, stat = '', n401 = 0, dead = false, dropOld = false, netFail = 0, dirtyAt = 0;   // netFail：连续几次网络不通（手机切回前台那一刻网络常常还没恢复）
    // 扫描数据单独放一个 Gist（以前和收藏共用：每推一次 1MB 的扫描数据，所有设备 4 秒一轮的收藏轮询都要整份重新下载）
    const CDESC = '收入视角·扫描数据（请勿删除）', CKEY = 'xtcols_cachegist';
    let cgid = localStorage.getItem(CKEY) || '', cgidP = null;
    let cChecked = false;   // 每次打开页面重新列一遍、取最早建的那个（两台设备同时首次运行各建一个时自动归一）
    const ensureC = () => cgid && cChecked ? Promise.resolve(cgid) : (cgidP || (cgidP = (async () => {
      const r = await gistEnsure(gh, CDESC, cgid, FILE, '{"v":1}', GW_RESERVE); if (!r.listed) return cgid;
      cChecked = true; if (r.changed) etag = ''; cgid = r.id;
      try { localStorage.setItem(CKEY, cgid); } catch (e) {} return cgid;
    })().finally(() => { cgidP = null; })));
    const hm = t => { const d = new Date(+t + 288e5);   /* v3.70：一律按北京时间显示（有的手机浏览器时区不对，显示慢一小时） */ return String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0'); };
    const setSt = t => { PW.__xtcSyncTxt = t; };
    const gh = async (path, opt = {}) => {
      const r = await ghFetch(path, opt);
      if (r.status === 304) return { s: 304 };
      if (r.status === 404 && /^\/gists\/\w/.test(path) && cgid && path.startsWith('/gists/' + cgid)) { cgid = ''; cChecked = false; etag = ''; try { localStorage.removeItem(CKEY); } catch (e) {} throw new Error('扫描数据 Gist 不存在，下次重新查找'); }   // 被删了：重新找/建（以前永久 404）
      if (!r.ok) { if (r.status === 401) { if (++n401 >= 3) { dead = true; throw new Error('GitHub 令牌失效，已停止同步'); } back = Date.now() + 60000; setTimeout(() => sync(false), 61000); throw new Error('GitHub 暂时拒绝（401），1 分钟后自动重试'); } if (r.status === 403 || r.status === 429) { const rs = +r.headers.get('x-ratelimit-reset'); back = rs ? rs * 1000 + 5000 : Date.now() + 600e3; setTimeout(() => sync(false), back - Date.now() + 1000); throw new Error('GitHub 写入额度用完，' + hm(back) + ' 恢复'); } if (r.status >= 500) { back = Date.now() + 120000; setTimeout(() => sync(false), 121000); } throw new Error('GitHub ' + r.status + '，稍后自动重试'); }
      n401 = 0; return { s: r.status, etag: r.headers.get('etag') || '', d: await r.json() };
    };
    const gz = async str => { const buf = new Uint8Array(await new Response(new Blob([str]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()); let bin = ''; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000)); return btoa(bin); };
    const gunzip = async b64 => { const bin = atob(b64), buf = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i); return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).text(); };
    const snapshot = () => {
      const now = Date.now(), ord = {}, pages = [];
      for (const k in hhOrd) if (hhOrd[k] && now - hhOrd[k][1] < KEEP) ord[k] = hhOrd[k];
      // 云端只放最近 7 天、最多约 90MB（压缩后约 20MB，拆成几个文件）的列表页，新的优先：GitHub Gist 单文件超过 10MB 就读不出来了（v3.63）
      const all = []; for (const [k, l] of pageCache) { const ts = pageTs.get(k) || 0; if (now - ts < KEEP_GIST) all.push([k, l, ts]); }
      all.sort((a, b) => b[2] - a[2]);
      let size = 0, cut = Math.floor((now - KEEP_GIST) / 36e5) * 36e5;   // v3.75：取整到小时，数据没变时快照逐字节相同，不重送中转、手机也不重下（merge 里还会和 now-7天 取大，不影响结果）
      for (const p of all) { size += JSON.stringify(p[1]).length + p[0].length + 20; if (size > GIST_MAX) { cut = p[2]; break; } pages.push(p); }
      const keys = new Set(pages.map(p => p[0].slice(0, p[0].lastIndexOf('#'))));
      let rfin = {}; try { rfin = rScan.finAll(); } catch (e) {}   // 电脑分段扫描的分段清单也放云端：手机连不上中转也能拼出完整名单
      return { v: 1, ord, pages, cut, totals: [...totals].filter(([k]) => keys.has(k)), clr: grpClr, rfin };
    };
    // v3.73：手机先从电脑中转下载（Gist 大文件走 gist.githubusercontent.com，国内手机经常连不上）；中转里的版本没变就不下载，中转不通再退回 GitHub
    const RELAY_ID_KEY = 'xtcols_hhrelay_id';
    const readRelay = async () => {
      let rl = null; try { rl = hhJob.relay(); } catch (e) {}
      if (!rl || !rl.url) return undefined;
      const hd = { 'x-k': rl.key };
      const mr = await gmFetch(rl.url + '/hh/cache/meta', { timeout: 15000, cache: 'no-store', headers: hd }); if (!mr.ok) throw new Error('中转 ' + mr.status);
      const m = await mr.json(); if (!m || !m.id) return undefined;   // 中转还没收到电脑的数据
      if (m.id === localStorage.getItem(RELAY_ID_KEY)) return null;   // 和上次下载的是同一版
      if (Date.now() - (+localStorage.getItem(RELAY_ID_KEY + '_t') || 0) < 30 * 60e3) return null;   // v3.74：整包约 10MB、隧道约 100KB/s；补查进度已经由实时通道逐条推送，整包 30 分钟内最多重下一次
      const dr = await gmFetch(rl.url + '/hh/cache/data', { timeout: 300000, cache: 'no-store', headers: hd }); if (!dr.ok || !dr.body) throw new Error('中转 ' + dr.status);
      const o = JSON.parse(await new Response(dr.body.pipeThrough(new DecompressionStream('gzip'))).text());
      try { localStorage.setItem(RELAY_ID_KEY, m.id); localStorage.setItem(RELAY_ID_KEY + '_t', Date.now()); } catch (e) {}
      return o;
    };
    const read = async cond => {
      if (SITE === 'hh' && !ROBOT) { try { const o = await readRelay(); if (o !== undefined) return o; } catch (e) { console.warn('[收入视角] 从中转下载扫描数据失败，改走 GitHub', e); } }
      const r = await gh('/gists/' + await ensureC(), cond && etag ? { headers: { 'If-None-Match': etag } } : {});
      if (r.s === 304) return null;
      etag = r.etag; let f = r.d.files && r.d.files[FILE];
      if ((!f || f.size < 20) && gid()) { try { const o = await gh('/gists/' + gid()); const of = o.d && o.d.files && o.d.files[FILE]; if (of) { f = of; dropOld = true; etag = ''; } } catch (e) {} }   // 迁移：旧数据还在收藏 Gist 里
      if (!f) return { v: 1, ord: {}, pages: [], totals: [] };
      let c = f.content; if (f.truncated) { const rr = await gmFetch(f.raw_url, { cache: 'no-store' }); if (!rr.ok) { etag = ''; throw new Error('Gist raw ' + rr.status); } c = await rr.text(); }
      const part = async n => { const pf = r.d.files && r.d.files[n]; if (!pf) return null; if (!pf.truncated) return pf.content; const rr = await gmFetch(pf.raw_url, { cache: 'no-store' }); if (!rr.ok) { etag = ''; throw new Error('Gist raw ' + rr.status); } return rr.text(); };
      parts = Object.keys(r.d.files || {}).filter(n => /^xtc_hhcache_\d+\.json$/.test(n));
      let o; try { o = JSON.parse(c);
        if (o.gz && o.parts > 1) { let all = o.gz; for (let i = 1; i < o.parts; i++) { const p = await part(PARTF(i)); if (!p || !p.startsWith(o.id + ':')) { etag = ''; throw new Error('云端数据正在更新，稍后重试'); } all += p.slice(o.id.length + 1); } o = JSON.parse(await gunzip(all)); }
        else if (o.gz) o = JSON.parse(await gunzip(o.gz)); } catch (e) { etag = ''; throw new Error(/正在更新/.test(e.message) ? e.message : '云端扫描数据损坏，未合并'); }
      return o;
    };
    // 云端并进本机；返回 {push: 本机有云端没有/更新的数据, got: 本机新增条数}
    const merge = R => {
      const now = Date.now(); let push = false, gotO = 0, gotP = 0;
      const ro = R.ord || {};
      // 重扫时间取两边较新的；比它早的页（两边都算）作废
      const rc = R.clr && typeof R.clr === 'object' ? R.clr : {}; let clrCh = false;
      for (const g in rc) { const t = +rc[g]; if (Number.isFinite(t) && now - t < 30 * 864e5 && !(grpClr[g] >= t)) { grpClr[g] = t; clrCh = true; } }
      for (const g in grpClr) if (!(rc[g] >= grpClr[g])) push = true;
      if (clrCh) saveGrpClr();
      const grpOf = k => k.slice(0, k.lastIndexOf('#')), stale = (k, ts) => (grpClr[grpOf(k)] || 0) > ts;
      let dropP = 0; for (const k of [...pageCache.keys()]) if (stale(k, pageTs.get(k) || 0)) { pageCache.delete(k); pageTs.delete(k); dropP++; }
      if (dropP) { for (const g in grpClr) if (!pageCache.has(g + '#1')) totals.delete(g); pcVer++; }
      const p1Ts = new Map(); for (const [k] of pageCache) if (k.endsWith('#1')) p1Ts.set(grpOf(k), pageTs.get(k) || 0);   // 合并前本机各组第 1 页的抓取时间
      for (const k in ro) { const v = okOrd(k, ro[k], now); if (!v || now - v[1] >= KEEP) continue; if (!hhOrd[k] || hhOrd[k][1] < v[1]) { hhOrd[k] = v; gotO++; } }
      for (const k in hhOrd) if (hhOrd[k] && now - hhOrd[k][1] < KEEP && (!ro[k] || ro[k][1] < hhOrd[k][1])) { push = true; break; }
      const rp = new Map(); for (const p of Array.isArray(R.pages) ? R.pages : []) { if (!Array.isArray(p)) continue; const [k, l, ts] = p; if (typeof k === 'string' && Number.isFinite(ts) && now - ts < KEEP_PG && !stale(k, ts)) rp.set(k, [cleanRows(l), ts]); }
      for (const [k, [l, ts]] of rp) if (!pageCache.has(k) || (pageTs.get(k) || 0) < ts) { pageCache.set(k, l); pageTs.set(k, ts); gotP++; } if (gotP) pcVer++;
      const cut = Math.max(now - KEEP_GIST, +R.cut || 0);   // 云端故意不放的旧页不算「云端缺」，不然每次都触发上传
      if (!push) for (const [k] of pageCache) { const lt = pageTs.get(k) || 0; if (lt > cut && (!rp.has(k) || rp.get(k)[1] < lt)) { push = true; break; } }
      for (const [k, v] of (Array.isArray(R.totals) ? R.totals : []).filter(x => Array.isArray(x) && Number.isFinite(+x[1])).map(x => [String(x[0]), +x[1]])) { const rt = rp.has(k + '#1') ? rp.get(k + '#1')[1] : 0; if (!totals.has(k) || rt > (p1Ts.get(k) || 0)) totals.set(k, v); }   // 总人数跟着第 1 页走：云端第 1 页更新就用云端的
      try { const fr = rScan.mergeFin(R.rfin); if (fr.push) push = true; if (fr.got) { gotP++; } } catch (e) {}
      if (gotO) writeHhOrd();   // 直接写，不走 saveHhOrd（免得刚拉下来又标记待上传）
      if (gotP || dropP) savePageCache();
      if (gotO || gotP) { stat = `已从云端同步 ${gotO} 个商单数、${gotP} 页列表`; console.log('[收入视角] ' + stat); schedule(); }
      return { push, got: gotO + gotP };
    };
    // v3.73：电脑把同一份快照交给本机中转，手机优先从中转下载。v3.75：送失败的留着下次同步补送（以前失败就算了，中转一直是旧版，手机也就一直旧）；内容没变不重送
    let relayQ = null, relaySent = '';
    const postRelay = async () => { if (!relayQ) return; const q = relayQ;
      try { const r = await gmFetch('http://127.0.0.1:17893/hh/cache', { method: 'POST', timeout: 120000, headers: { 'content-type': 'application/json' }, body: JSON.stringify(q) }); if (r.ok && relayQ === q) { relayQ = null; relaySent = q.b64; } } catch (e) {} };
    const write = async () => {
      const b64 = await gz(JSON.stringify(snapshot())), n = Math.max(1, Math.ceil(b64.length / PART)), id = Date.now().toString(36), files = {};
      if (ROBOT && b64 !== relaySent) { relayQ = { id, ts: Date.now(), b64 }; await postRelay(); }
      if (!gwTake(GW_RESERVE)) throw new Error('本设备本小时 GitHub 写入次数已用完，稍后自动补传');
      files[FILE] = { content: JSON.stringify(n > 1 ? { v: 1, ts: Date.now(), id, parts: n, gz: b64.slice(0, PART) } : { v: 1, ts: Date.now(), gz: b64 }) };
      for (let i = 1; i < n; i++) files[PARTF(i)] = { content: id + ':' + b64.slice(i * PART, (i + 1) * PART) };
      for (const p of parts) if (!files[p]) files[p] = null;   // 上次多出来的分片删掉
      try { await gh('/gists/' + await ensureC(), { method: 'PATCH', body: JSON.stringify({ files }) }); } catch (e) { if (NETERR.test(String(e && (e.message || e)))) gwGive(); throw e; }   // v3.75：请求根本没发出去就退还额度（以前断网重试几次就把本小时额度耗光，补查心跳也跟着发不出去）
      parts = Object.keys(files).filter(p => files[p] && p !== FILE); etag = ''; lastPush = Date.now(); isDirty = false; };
    const sync = (cond, force) => busy || (busy = (async () => {
      try {
        if (!tok()) { setSt('云同步未开启（本设备没有 GitHub 令牌）'); return; }
        if (dead) { setSt('云同步：GitHub 令牌失效，已停止（重新打开一次 #xtcgh= 链接即可恢复）'); return; }
        if (ROBOT) await postRelay();
        if (Date.now() < back) {   // v3.75：GitHub 限流退避期间，手机照样从电脑中转拿数据（两边额度无关）
          if (SITE === 'hh' && !ROBOT) { await pcReady; const R = await readRelay().catch(() => undefined); if (R) { const m = merge(R); if (m.got) setSt('云同步 ✓ ' + hm(Date.now()) + ` 拉取${m.got}条`); } }
          return; }
        await pcReady;
        let R = await read(cond); let m = { push: isDirty, got: 0 };
        if (R) m = merge(R);
        let pushed = false;
        if (SITE === 'hh' && !ROBOT && !dropOld) m.push = false;   // v3.68：花火以电脑后台为准，手机/其他电脑只下载不上传（以前手机也上传，把每小时 GitHub 写入额度用光）
        if ((m.push || dropOld) && (force || dropOld || Date.now() - lastPush > 10 * 60e3)) { if (R === null) { R = await read(false); if (R) merge(R); } await write(); pushed = true;
          if (dropOld && gid() && gwTake(GW_RESERVE)) { try { await gh('/gists/' + gid(), { method: 'PATCH', body: JSON.stringify({ files: { [FILE]: null } }) }); dropOld = false; } catch (e) {} } }   // 迁移完成：删掉收藏 Gist 里的旧扫描数据
        netFail = 0; setSt('云同步 ✓ ' + hm(Date.now()) + (m.got ? ` 拉取${m.got}条` : '') + (pushed ? ' 已上传' : ''));
        if (m.push && !pushed) { clearTimeout(dirtyT); dirtyT = setTimeout(() => sync(false), 10 * 60e3 - (Date.now() - lastPush) + 1000); }
      } catch (e) { etag = '';
        if (NETERR.test(String(e && (e.message || e)))) {   // v3.72：网络类失败几秒后自动重试，连续 3 次才提示（以前原样显示英文 Failed to fetch，还要等 5 分钟才重试）
          netFail++; clearTimeout(dirtyT); dirtyAt = Date.now() + Math.min(60e3, 4000 * netFail); dirtyT = setTimeout(() => sync(true), dirtyAt - Date.now());
          if (netFail >= 3) setSt('云同步：网络暂时不通，正在自动重试'); return;
        }
        if (/写入次数已用完|预算/.test(e.message)) { back = Date.now() + 5 * 60e3; clearTimeout(dirtyT); dirtyT = setTimeout(() => sync(false), 5 * 60e3 + 1000); } setSt('云同步：' + String(e.message || e).slice(0, 34)); console.warn('[收入视角] 扫描数据云同步失败', e); }
      finally { busy = null; }
    })());
    const dirty = () => { isDirty = true; if (dirtyT && dirtyAt && dirtyAt <= Date.now() + 120e3) return; clearTimeout(dirtyT); dirtyAt = 0; dirtyT = setTimeout(() => sync(false), 120e3); };   // v3.75：已经排了更早的一次（断网重试）就不往后推（以前机器人每查一个就推迟 2 分钟，断网重试永远轮不到、提示也出不来）
    setTimeout(() => sync(false), 4000);
    setInterval(() => { if (document.visibilityState === 'visible') sync(true); }, 5 * 60e3);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { if (isDirty && Date.now() - lastPush > 3 * 60e3) sync(false, true); } else sync(true); });   // 切走页面也至少间隔 3 分钟，手机频繁切 App 不会耗光写入额度
    PW.__xtcHhSync = { now: () => sync(false, true), stat: () => ({ stat, isDirty, lastPush, etag: !!etag }) };   // 调试用
    return { dirty, now: () => sync(false, true), pull: () => sync(true) };
  })();
  const HH_COOP = {};   // 合作形式编号 → 名称（从花火返回的报价里学到）
  // 手机：把当前搜索条件翻成几个短标签（报价、粉丝数等），原生筛选栏被盖住时也能看到
  function hhFilterChips() {
    if (!view || !view.fk) return [];
    let b; try { b = JSON.parse(view.fk); } catch (e) { return []; }
    const w = n => { n = +n; return n >= 1e4 ? (n / 1e4).toFixed(n % 1e4 ? 1 : 0).replace(/\.0$/, '') + '万' : String(n); };
    const rg = (lo, hi, u = '') => { const L = lo !== '' && lo != null && +lo > 0, H = hi !== '' && hi != null && +hi > 0 && +hi < 99999999; return L && H ? `${w(lo)}${u}–${w(hi)}${u}` : L ? `${w(lo)}${u}以上` : H ? `${w(hi)}${u}以下` : ''; };
    const out = [], used = new Set(['page', 'size', 'request_id', 'order_by', 'sort', 'control_group', 'use_dynamic_score', 'marketing_target', 'goods_ctr_type', 'play_median_traffic_type', 'play_median_cycle', 'has_condition', 'panel_type']);
    for (const pi of b.price_info || []) { const r = rg(pi.price_min, pi.price_max); out.push((HH_COOP[pi.cooperation_type] || '报价') + (r ? ' ¥' + r : '')); }
    used.add('price_info');
    const pair = (lo, hi, name, u, pct) => { used.add(lo); used.add(hi); const r = pct ? rg(b[lo], b[hi], '%') : rg(b[lo], b[hi], u); if (r) out.push(name + ' ' + r); };
    pair('min_fans_num', 'max_fans_num', '粉丝', '');
    pair('min_interact_rate', 'max_interact_rate', '互动率', '', true);
    pair('min_avid_cnt', 'max_avid_cnt', '稿件', '');
    pair('min_play_median', 'max_play_median', '播放中位数', '');
    pair('entry_cost_min', 'entry_cost_max', '入驻费', '');
    let other = 0;
    for (const k in b) { if (used.has(k)) continue; const v = b[k]; if (v === '' || v === 0 || v == null || v === false || (Array.isArray(v) && !v.length)) continue;
      if (/key|word|query/i.test(k) && typeof v === 'string') out.unshift('搜「' + v + '」'); else other++; }
    const cat = document.querySelector('.multiple-select-wrapper-dropdown .selected-label'); const ct = cat && cat.textContent.trim(); if (ct && ct !== '全部') out.push(ct);
    if (other) out.push(`其他 ${other} 项`);
    return out;
  }
  function hhParse(d) {
    const id = String(d.upper_mid), pr = {};
    for (const p of d.price_infos || []) { if (p.cooperation_type != null && p.cooperation_type_desc) HH_COOP[p.cooperation_type] = p.cooperation_type_desc; if (p.platform_price > 0) pr[p.cooperation_type_desc] = p.platform_price; }
    const zhi = pr['植入视频'] || 0, ding = pr['定制视频'] || 0;
    const prices = [['植入', zhi, num(d.brand_embedding_platform_price_cpm) || num(d.cpm)], ['定制', ding, num(d.content_customized_platform_price_cpm) || num(d.cpm)]].filter(p => p[1] > 0);
    const low = prices.length ? prices.reduce((a, b) => (b[1] < a[1] ? b : a)) : null;
    if (d.mcn_company_name != null && !(id in mcnCache)) mcnCache[id] = d.mcn_company_name || '';
    const orders = hhOrdOf(id);
    return {
      id, uid: id, mcn: d.mcn_company_name == null ? null : String(d.mcn_company_name), nick: d.nickname, avatar: d.head_img, follower: num(d.fans_num),
      city: [d.region_desc, d.second_region_desc].filter(Boolean).join('-'), tags: [d.partition_name, d.second_partition_name].filter(Boolean).join('/'),
      fansInc30: num(d.fans_inc), vvMid: num(d.play_median), interact: num(d.interactive_rate),
      zhi, ding, low, ecomAov: '', otherPrices: Object.entries(pr).filter(([k]) => !/植入视频|定制视频/.test(k)),
      orders, posts30: num(d.avid_cnt_30d), postsCapped: false, totalOrders: num(d.commercial_avid_cnt),
      income: low && orders > 0 ? low[1] * orders : 0, cpm: num(d.cpm) || (low ? low[2] : 0), histPrices: [],
    };
  }
  // 后台按顺序补查近30天商单数（每 0.8 秒 1 个），查到就更新这一行并重排
  const hhQueue = [], hhQueued = new Set(), hhFail = {}; let hhBusy = false, hhRenderT = null, hhRenderDue = false, hhStop = '', hhCapStop = false, hhFailRun = 0, hhTotal = 0;   // hhCapStop：hhStop 是因为到了每小时/每天上限（屏幕前的优先名单不受它限）   // hhTotal：这一轮补查一共多少位（算进度用）   // hhFail：查失败的 id → 下次可重试的时间
  // 当前正在看的行优先（v3.37）：以前先进先出，前面浏览过的条件排了几千个，新搜到的 UP 要排到最后、一直「查询中」。
  // 现在每次重画都把当前列表里还不知道的、按显示顺序插到队首；屏幕前 HH_PRI_N 个即使别的设备在补查、本小时已到上限，本机也直接查（不等它）
  // v3.52：优先名单只在换条件/换排序（priKey 变了）时，从屏幕上已显示的行里取一次；查过的移出、不再补位。
  // 以前每次重画都重新取「前 20 个还不知道的」，查一个补一个，整张表都绕过了每小时上限和多设备协作
  const HH_PRI_N = 20; let hhPri = new Set(), hhPriKey = null;
  function hhEnqueue(rows, priKey, shown) {
    const now = Date.now(); if (!hhQueue.length) hhTotal = 0; const n0 = hhQueue.length;
    if (SITE === 'hh' && typeof ROBOT !== 'undefined' && !ROBOT) return;   // v3.69：花火以电脑后台为准，手机/其他电脑一个都不补查，也不显示自己的补查进度
    if (!hhOrdLoaded) return;   // 商单数还没从 IndexedDB 读完：这时全是「查询中」，排进去就会重查已查过的
    const want = []; for (const a of rows) if (a.orders < 0 && !(hhFail[a.id] > now)) want.push(a.id);
    for (const id of want) if (!hhQueued.has(id)) { hhQueued.add(id); hhQueue.push(id); }
    hhTotal += hhQueue.length - n0;
    if (priKey !== hhPriKey) {
      hhPriKey = priKey; hhPri = new Set();
      for (const a of shown || []) { if (hhPri.size >= HH_PRI_N) break; if (a.orders < 0 && !(hhFail[a.id] > now)) hhPri.add(a.id); }
      if (hhBC && hhPri.size && document.visibilityState === 'visible') try { hhBC.postMessage({ pri: [...hhPri] }); } catch (e) {}
    }
    const pri = [...hhPri].filter(id => hhQueued.has(id));   // 优先的排最前（合并矩阵号后屏幕顺序和 want 不完全一样）
    if (want.length || pri.length) { const ws = new Set(pri.concat(want)), rest = hhQueue.filter(id => !ws.has(id)); hhQueue.length = 0; hhQueue.push(...pri, ...want.filter(id => !hhPri.has(id)), ...rest); }
    hhPump();
  }
  // 同一台电脑开了多个花火标签页时只有抢到锁的那个在补查：正在看的标签页把要优先查的 UP 发给它，它插到自己队首（结果经 localStorage 回来）
  const hhBC = SITE === 'hh' && typeof BroadcastChannel === 'function' ? new BroadcastChannel('xtc-hh-pri') : null;
  if (hhBC) hhBC.onmessage = e => {
    const ids = (e.data && Array.isArray(e.data.pri) ? e.data.pri : []).map(String).filter(id => /^\d{1,20}$/.test(id) && hhOrdOf(id) < 0).slice(0, HH_PRI_N);
    if (!ids.length) return;
    if (!hhQueue.length) hhTotal = 0;
    const ws = new Set(ids), rest = hhQueue.filter(id => !ws.has(String(id)));
    for (const id of ids) if (!hhQueued.has(id)) { hhQueued.add(id); hhTotal++; }   // 新排进来的才算进总数（进度条分母），已在队里的只是挪到前面
    hhQueue.length = 0; hhQueue.push(...ids, ...rest); hhPri = new Set(ids); hhPump();
  };
  let ordIdx = null, ordIdxVer = -1;   // v3.45：id → 缓存里该 UP 的所有行。以前每查一个人就把整个缓存（可达 10 万行）遍历一遍
  function hhApply(id, n) {
    if (!ordIdx || ordIdxVer !== pcVer) { ordIdx = new Map(); for (const l of pageCache.values()) for (const a of l) { const k = String(a.id); let v = ordIdx.get(k); if (!v) ordIdx.set(k, v = []); v.push(a); } ordIdxVer = pcVer; }
    for (const a of ordIdx.get(String(id)) || []) { a.orders = n; a.income = a.low && n > 0 ? a.low[1] * n : 0; }
    for (const r of responses) for (const a of r.list) if (String(a.id) === id) { a.orders = n; a.income = a.low && n > 0 ? a.low[1] * n : 0; }
  }
  // ---------- 多设备补查协作（v3.25）：同一时间只让一台设备补查近30天商单数，其他设备看它的进度、收它查到的结果 ----------
  // 干活的设备往一个单独的小 Gist（收入视角·补查进度）写心跳（2 分钟一次，实时通道通着时 10 分钟一次）：进度 + 刚查到的商单数；别的设备看到还新的心跳（jobFresh）就停下不重复查。
  // 两台同时开始时，设备编号小的那台继续，另一台让出；干活的那台关掉/锁屏后心跳过期，另一台自动接着查
  const hhJob = (() => {
    if (SITE !== 'hh') return { other: () => null, record() {}, beat() {}, poll() {}, rt: () => false, notify() {} };
    const DESC = '收入视角·补查进度（请勿删除）', KEY = 'xtcols_jobgist', FRESH = 300e3, BEAT = 120e3;   // GitHub「修改 Gist」整个账号每小时只有 100 次：心跳 2 分钟一次（≤30 次/小时），判定离线 5 分钟   // 每台设备写自己的 job_<设备编号>.json，不互相覆盖
    const dev = (() => { let d = localStorage.getItem('xtcols_devid'); if (!d) { d = Math.random().toString(36).slice(2, 10); try { localStorage.setItem('xtcols_devid', d); } catch (e) {} } return d; })();
    const label = ROBOT ? '电脑后台' : MOB ? '手机' : '电脑';
    // 心跳还算新：对方写了自己的心跳间隔 every 就按 every×1.25（实时通道通着时它 10 分钟才写一次，以前按 5 分钟判离线，一半时间两台重复查）；旧版本没写 every 按 FRESH
    const jobFresh = (j, now) => now - (+j.ts || 0) < Math.max(FRESH, +j.every > 0 ? Math.min(+j.every, 3600e3) * 1.25 : 0);
    const tok = ghTok;
    const FILE = 'job_' + dev + '.json';
    let wBack = 0;   // 写入额度用完时暂停到这个时间
    let gid = localStorage.getItem(KEY) || '', gidP = null, etag = '', remote = null, lastBeat = 0, delta = {}, busy = false, beating = false, beatT = 0;

    // ---- 实时通道（v3.32）：经这台电脑上的中转（tools/xingtu/rt_relay.js）。电脑直连 127.0.0.1:17893，手机走 relay.json 里的 HTTPS 隧道；长轮询，延迟≈1 秒 ----
    // 只显示真实数字：实时通道连不上时退回 Gist 心跳，并标注「x 分钟前的进度」，不推算
    const zz = ms => new Promise(r => setTimeout(r, ms));
    let relay = null, rtBase = '', rtSeq = 0, rtOk = false, rtFail = 0, rtRemote = null, rtRenderT = 0;
    const rtStates = {};   // 设备 → {st, ageAt: 收到时这条状态已过去多少毫秒（按中转时钟）, at: 本机收到的时间}
    const rtAge = x => (Date.now() - x.at) + x.ageAt;
    const rtPick = () => { let best = null; for (const d in rtStates) { if (d === dev) continue; const x = rtStates[d]; if (x.st.idle || rtAge(x) > 30e3) continue; const rb = x.st.label === '电脑后台', brb = best && best.st.label === '电脑后台'; if (!best || (rb && !brb) || (rb === brb && d < best.st.dev)) best = x; /* 电脑后台在线就以它为准 */ } rtRemote = best ? best.st : null; };
    const rtApply = (st, ord, now) => {
      if (!st || !st.dev) return;
      st = Object.assign({}, st, { dev: String(st.dev).slice(0, 40), label: String(st.label || '').slice(0, 10), done: +st.done || 0, tot: +st.tot || 0, ts: +st.ts || 0, stop: String(st.stop || '').slice(0, 80), idle: !!st.idle });   // 别的设备推来的数据一律清洗（数字转数字），再显示
      rtStates[st.dev] = { st, ageAt: Math.max(0, (now || Date.now()) - st.ts), at: Date.now() };
      if (st.dev !== dev && ord && typeof ord === 'object') { let got = 0; const now2 = Date.now(); for (const k in ord) { const v = ord[k]; if (!/^\d{1,20}$/.test(k) || !Array.isArray(v) || !Number.isFinite(+v[0]) || +v[0] < 0 || !Number.isFinite(+v[1]) || now2 - v[1] > HH_ORD_TTL || v[1] > now2 + 600e3) continue; if (!hhOrd[k] || hhOrd[k][1] < +v[1]) { hhOrd[k] = [+v[0], +v[1]]; got++; } }   // 和 Gist 那条路一样：过期的、格式不对的不收
        if (got) { writeHhOrd(); clearTimeout(rtRenderT); rtRenderT = setTimeout(schedule, 800); } }   // 别的设备刚查到的商单数立刻并进来
    };
    const rtPickBase = async () => {
      if (!relay) return '';
      if (!MOB) { try { const r = await gmFetch('http://127.0.0.1:17893/rt/ping', { timeout: 2000 }); if (r.ok) return 'http://127.0.0.1:17893'; } catch (e) {} }
      return relay.url || '';
    };
    const rtLoop = async () => {
      for (;;) {
        if (!relay) { await zz(5000); continue; }
        if (!rtBase) rtBase = await rtPickBase();
        if (!rtBase) { await zz(10000); continue; }
        try {
          const r = await gmFetch(`${rtBase}/rt/wait?since=${rtSeq}`, { cache: 'no-store', headers: { 'x-k': relay.key }, timeout: 35000 });   // 密钥放请求头，不进网址和代理日志
          if (!r.ok) throw new Error('relay ' + r.status);
          const j = await r.json();
          if (j.seq < rtSeq) { rtSeq = 0; continue; }   // 中转重启过：序号归零，重新取全部状态
          if (j.states) for (const d in j.states) rtApply(j.states[d], null, j.now);
          for (const e of j.events || []) rtApply(e.state, e.ord, j.now);
          rtSeq = j.seq; rtOk = true; rtFail = 0; rtPick(); putHhLoading();
          if (!other() && hhQueue.length && !hhBusy) hhPump();
        } catch (e) { rtOk = false; rtBase = ''; rtRemote = null; rtFail++; putHhLoading(); await zz(Math.min(30000, 3000 * rtFail)); }
      }
    };
    const prog = () => { let tot = Math.max(hhTotal, hhQueue.length), done = tot - hhQueue.length;
      if (ROBOT && hhRobotProg) { let g = null; try { g = hhRobotProg(); } catch (e) {}
        if (g) { try { localStorage.setItem('xtcols_hhprog', JSON.stringify(g)); } catch (e) {} return g; }
        try { const o = JSON.parse(localStorage.getItem('xtcols_hhprog') || 'null'); if (Array.isArray(o) && o.length === 2) return o; } catch (e) {} }   // v3.75：页面重开、整批还没重新扫完时报上次的整批进度（以前退回「本次页面队列」口径，手机先闪 1/49313）
      return [done, tot]; };   // 实时通道和 Gist 心跳用同一个口径   // 实时通道和 Gist 心跳用同一个口径
    const rtPush = extra => {
      if (!relay || !rtBase) return; const [done, tot] = prog();
      gmFetch(`${rtBase}/rt/push`, { method: 'POST', timeout: 15000, headers: { 'content-type': 'application/json', 'x-k': relay.key }, body: JSON.stringify(Object.assign({ dev, label, done, tot, idle: !hhQueue.length, stop: hhStop || '' }, extra || {})) }).catch(() => {});
    };
    setTimeout(rtLoop, 2000);
    setInterval(() => { if (hhBusy || (ROBOT && hhQueue.length)) rtPush(); }, 10e3);   // v3.66：电脑后台到上限暂停时也照常报状态，不然手机以为它掉线、自己接着查（同一账号等于绕过上限）   // 查得慢时也每 10 秒报一次，免得被当成离线
    const gh = async (path, opt = {}) => {
      const r = await ghFetch(path, opt);
      if (r.status === 304) return { s: 304 };
      if (r.status === 404 && /^\/gists\/\w/.test(path)) { gid = ''; etag = ''; gidChecked = false; try { localStorage.removeItem(KEY); } catch (e) {} throw new Error('进度 Gist 不存在，下次重新查找'); }   // 被删了：清掉缓存的编号，下次重新找/建（以前一直往不存在的 Gist 写，白占额度）
      if (!r.ok) { if (r.status === 403 || r.status === 429) { const rs = +r.headers.get('x-ratelimit-reset'); wBack = rs ? rs * 1000 + 5000 : Date.now() + 600e3; } throw new Error('GitHub ' + r.status); }
      return { s: r.status, etag: r.headers.get('etag') || '', d: await r.json() };
    };
    let gidChecked = false;   // 每次打开页面重新列一遍 Gist、取最早建的那个：两台设备同时首次运行各建了一个时，也会自动归到同一个
    const ensure = () => gid && gidChecked ? Promise.resolve(gid) : (gidP || (gidP = (async () => {
      const r = await gistEnsure(gh, DESC, gid, FILE, '{}', GW_RESERVE); if (!r.listed) return gid;   // 列表读不到时先用记住的那个
      gidChecked = true; if (r.changed) etag = ''; gid = r.id;
      try { localStorage.setItem(KEY, gid); } catch (e) {} return gid;
    })().finally(() => { gidP = null; })));
    const poll = async () => {
      if (!tok() || busy) return; busy = true;
      try {
        const id = await ensure(); const r = await gh('/gists/' + id, etag ? { headers: { 'If-None-Match': etag } } : {});
        if (r.s !== 304) {
          etag = r.etag; let got = 0, best = null;
          for (const [fn, f] of Object.entries(r.d.files || {})) {
            if (!/^job_.+\.json$/.test(fn) || fn === FILE) continue;
            let j = {}; try { j = JSON.parse(f.content || '{}'); } catch (e) { continue; }
            if (!j.dev || j.dev === dev) continue;
            const now3 = Date.now(); for (const k in (j.ord && typeof j.ord === 'object' ? j.ord : {})) { const v = okOrd(k, j.ord[k], now3); if (v && (!hhOrd[k] || hhOrd[k][1] < v[1])) { hhOrd[k] = v; got++; } }   // 收下别的设备刚查到的商单数
            if (!j.idle && jobFresh(j, Date.now()) && (!best || j.dev < best.dev)) best = j;   // 多台在查时取编号最小的那台
          }
          if (got) { writeHhOrd(); schedule(); }
          remote = best;
          const rf = (r.d.files || {})['relay.json']; if (rf) { try { const rc = JSON.parse(rf.content || '{}'); if (rc.url && rc.key && (!relay || relay.url !== rc.url || relay.key !== rc.key)) { relay = rc; rtBase = ''; rtSeq = 0; } } catch (e) {} }   // 中转隧道地址（中转重启后会变）
        }
      } catch (e) { etag = ''; }
      finally { busy = false; putHhLoading(); }
      if (!other() && hhQueue.length && !hhBusy) hhPump();   // 别的设备停了：本机接着查
    };
    // 别的设备正在补查（心跳还新），且按设备编号该它干：返回它的进度
    const other = () => {
      if (ROBOT) return null;   // 电脑后台只管自己查，不让给手机
      let g = remote && remote.dev && remote.dev !== dev && !remote.idle && jobFresh(remote, Date.now()) ? remote : null;
      if (relay && !rtOk && rtFail < 2) g = null;   // v3.69：实时通道还在连：先不显示 Gist 里几分钟前的旧进度（打开时会先闪一下旧数字），连两次都失败才退回它
      const c = rtOk ? (rtRemote || (g && !(g.dev in rtStates) ? g : null)) : g;   // 实时通道通着就以它为准；对方还是旧版本（不走实时）才看 Gist
      if (!c || !(c.label === '电脑后台' || !hhQueue.length || !hhBusy || c.dev < dev)) return null;   // 电脑后台在线：补查全交给它（它到上限暂停时本机也不接手）
      return Object.assign({}, c, { _src: c === rtRemote ? 'rt' : 'gist' });
    };
    const record = (id, v) => { delta[id] = v; rtPush({ ord: { [id]: v } }); };
    const beat = async (force, retry) => {
      if (force && !retry) rtPush();   // 补写那次不再重复推实时通道
      const now = Date.now(), gap = now - lastBeat, every = rtOk ? 600e3 : BEAT;   // 实时通道通着时，Gist 心跳只当兜底：10 分钟一次
      // 强制写也至少隔 60 秒，挤掉的那次稍后补上；GitHub 403/429 暂停写入时等到 wBack 再补（以前每秒重排一次、每次都推一次实时通道）
      if (!tok() || beating || now < wBack || gap < (force ? 60e3 : every)) { if (force && !beatT && tok()) beatT = setTimeout(() => { beatT = 0; beat(true, true); }, Math.max(1000, wBack - now, 60e3 - gap)); return; }
      if (!gwTake(GW_RESERVE)) return; beating = true; lastBeat = Date.now();   // 留出 GW_RESERVE 次给收藏同步
      try {
        const id = await ensure(); const [done, tot] = prog(), idle = !hhQueue.length;
        const ks = Object.keys(delta); if (ks.length > 3000) for (const k of ks.slice(0, ks.length - 3000)) delete delta[k];
        await gh('/gists/' + id, { method: 'PATCH', body: JSON.stringify({ files: { [FILE]: { content: JSON.stringify({ dev, label, ts: Date.now(), every, done, tot, idle, stop: hhStop || '', ord: delta }) } } }) });   // every：本机心跳间隔，别的设备按它判断本机是否还在查
        etag = ''; if (idle) delta = {};
      } catch (e) {} finally { beating = false; }
    };
    setTimeout(poll, 3000);
    setInterval(() => { if (document.visibilityState === 'visible' || hhQueue.length) poll(); }, 20e3);
    setInterval(() => { if (document.visibilityState === 'visible' && other()) putHhLoading(); }, 15e3);   // 兜底显示「x 分钟前」时刷新时间
    return { other, record, beat, poll, rt: () => rtOk, connecting: () => !ROBOT && !!relay && !rtOk && rtFail < 2, notify: () => rtPush(), relay: () => (relay && relay.key ? { url: relay.url, key: relay.key } : null) };   // notify：只走实时中转，不写 Gist
  })();
  // ---------- v3.63 电脑后台完整扫描 ----------
  // 手机网页切后台/锁屏会被系统冻住，几百页的完整扫描扫不完。现在手机点「完整扫描」只把筛选条件经实时中转（rt_relay.js 的 /fs/*）交给电脑，
  // 电脑上的扫描机器人（tools/xingtu/robot/robot.js，无窗口 Chrome + 本插件）照原来的完整扫描逻辑扫完、补查商单数，列表页经「扫描数据」Gist 同步回来。
  // 显示的进度都是机器人报来的真实页数，不推算；电脑离线时照实说，并允许改回本机扫
  const rScan = (() => {
    const none = { can: () => false, busy: () => false, finals: () => null, submit() {}, decorate() {}, finAll: () => ({}), mergeFin: () => ({}), finFor: () => null };
    if (SITE !== 'hh') return none;
    if (ROBOT) {
      // 机器人：花火一组条件最多只给 10000 人（500 页）。到了上限就把报价区间对半拆开分别扫，直到每段都扫得全；手机按「拼接报价区间」把各段合成完整名单
      let job = null, enqAt = 0;
      hhRobotProg = () => { if (!job || !job.done || !job.ids.size) return null; let d = 0; for (const id of job.ids) if (hhOrdOf(id) >= 0) d++; return [d, job.ids.size]; };   // v3.68：报给手机的是「整批已查到几个 / 总共几个」，以前是本次页面打开后的计数，电脑页面一重开就从 0 数
      const zz = ms => new Promise(r => setTimeout(r, ms));
      const FRESH_PG = 3 * 864e5;   // 3 天内扫过的页直接用，不重扫
      const nice = (a, b) => { const g = Math.sqrt(Math.max(a, 1) * b), p = Math.pow(10, Math.floor(Math.log10(g)) - 1); let m = Math.round(g / p) * p; if (m <= a) m = a + Math.ceil((b - a) / 2); if (m >= b) m = b - 1; return m; };
      const getPage = async (k, n) => {
        const ts = pageTs.get(k + '#' + n);
        if (pageCache.has(k + '#' + n) && ts && Date.now() - ts < FRESH_PG && (n > 1 || totals.has(k))) return pageCache.get(k + '#' + n);
        for (let i = 0; ; i++) {
          if (job.stop) throw new Error('stop');
          try { const l = await fetchPage(k, n); job.fetched++; return l; }
          catch (e) {
            if (quotaHit) { job.err = '花火今日搜索次数已达上限，1 小时后再试'; await zz(3600e3); quotaHit = false; job.err = ''; continue; }
            if (i >= 4) throw e;
            job.err = '请求失败，稍后重试：' + String(e.message || e).slice(0, 40); await zz(30e3 * (i + 1)); job.err = '';
          }
        }
      };
      const run = async (jb) => {
        const r0 = hhRange0(jb.sk); if (!r0) throw new Error('no template');
        const q = [r0];
        while (q.length) {
          if (jb.stop) return;
          const r = q.shift(), k = hhSubKey(jb.sk, r);
          if (!k) { jb.err = '拆分区间失败'; continue; }
          jb.cur = r; await getPage(k, 1);
          const t = totals.get(k) || 0, last = Math.max(1, Math.ceil(t / jb.limit));
          if (t >= HH_CAP) {   // 到上限：先拆报价，报价拆不动（比如正好 500 元的就超过 1 万人）再拆粉丝数
            if (r[0] != null && r[1] < 0) { const m = Math.max(r[0] * 4, 1000); q.unshift([r[0], m, r[2], r[3]], [m, -1, r[2], r[3]]); jb.split++; continue; }
            if (r[0] != null && r[1] - r[0] >= 2) { const m = nice(r[0], r[1]); q.unshift([r[0], m, r[2], r[3]], [m, r[1], r[2], r[3]]); jb.split++; continue; }
            if (r[3] - r[2] >= 2) { const m = nice(r[2], r[3]); q.unshift([r[0], r[1], r[2], m], [r[0], r[1], m, r[3]]); jb.split++; continue; }
          }
          jb.plan += last; jb.done1++;
          for (let n = 2; n <= last; n += CONC_FULL) {
            if (jb.stop) return;
            const ns = []; for (let x = n; x < n + CONC_FULL && x <= last; x++) ns.push(x);
            const before = jb.fetched; await Promise.all(ns.map(x => getPage(k, x)));
            jb.got += ns.length; if (jb.fetched > before) await zz(1000 + Math.random() * 1000);   // 和本机完整扫描一样：每批隔 1~2 秒防风控
          }
          jb.got += 1; jb.finals.push([r[0], r[1], r[2], r[3], t]);
          for (let x = 1; x <= last; x++) for (const a of pageCache.get(k + '#' + x) || []) { jb.ids.add(String(a.id)); jb.price.set(String(a.id), a.low ? +a.low[1] || 0 : 0); }
        }
        jb.cur = null; jb.done = true; jb.doneAt = Date.now(); hhCacheSync.now();   // 扫完立刻传一次，不等 10 分钟
      };
      PW.__xtcRobotApi = {
        ver: XTC_VER,
        start(j) {
          const m = meta(JSON.stringify(j.body || {})); if (!m.body || m.fk === 'unknown') throw new Error('bad job');
          if (job) job.stop = true;
          reqTpl.set(m.fk, { url: j.url, headers: {}, body: m.body });
          srcPage = []; view = { fk: m.fk, pk: m.pk, page: 1, limit: m.limit }; hideZero = true; lastFk = m.fk; fillGen++;   // fillGen++：页面自己的补齐任务全部作废
          job = { id: String(j.id), sk: scanKey(m.fk), limit: m.limit, req: { url: j.url, body: m.body }, at: Date.now(), fetched: 0, got: 0, plan: 0, done1: 0, split: 0, finals: [], ids: new Set(), price: new Map(), err: '', done: false, cur: null };
          const jb = job; run(jb).catch(e => { if (!jb.stop) { jb.err = '扫描中断：' + String(e.message || e).slice(0, 60); jb.dead = true; } });
          return { ok: true, same: job.sk === j.sk };
        },
        status() {
          if (!job) return { idle: true, ver: XTC_VER };
          const now = Date.now();
          if ((!job.done || now - job.doneAt < 35 * 60e3) && now - (job.pushAt || job.at) > 10 * 60e3) { job.pushAt = now; hhCacheSync.now(); }   // 无窗口页面算「后台」，插件自己的定时同步不跑：扫描中每 10 分钟主动传一次
          if (now - enqAt > 30e3) { enqAt = now; const rows = []; for (const id of job.ids) { const o = hhOrdOf(id); if (o < 0) rows.push({ id, orders: o }); } if (rows.length) hhEnqueue(rows, 'robot|' + job.sk, []);
            if (hhQueue.length > 1) { const pr = id => job.price.get(id) || 0, pri = hhQueue.filter(id => hhPri.has(id)), rest = hhQueue.filter(id => !hhPri.has(id)).sort((a, b) => pr(b) - pr(a)); hhQueue.length = 0; hhQueue.push(...pri, ...rest); } }   // v3.66：报价高的先补查（用户定的），排行榜前面先变准   // 扫完的段里商单数还不知道的，排进补查
          let good = 0; for (const id of job.ids) { const o = hhOrdOf(id); if (o !== 0) good++; }
          return { id: job.id, sk: job.sk, ver: XTC_VER, scanned: job.got, scanMax: job.plan, ranges: job.done1, split: job.split, cur: job.cur, ups: job.ids.size, good, done: job.done, dead: !!job.dead,
            finals: job.finals, err: job.err || '', hhLeft: hhQueue.length, hhStop: hhStop || '', sync: String(PW.__xtcSyncTxt || '') };
        },
        retry() { if (job && job.dead) this.start({ id: job.id, body: job.req.body, url: job.req.url }); },   // v3.77：不从页面的 view 取（扫描中会被重画清成 null）
      };
      return Object.assign({}, none, {
        finAll: () => (job && job.done && job.finals.length ? { [job.sk]: { f: job.finals, done: true, ts: job.doneAt, l: job.limit } } : {}),
        mergeFin: R => { const o = R && typeof R === 'object' ? R[job && job.sk] : null; return { push: !!(job && job.done && job.finals.length && (!o || JSON.stringify(o.f) !== JSON.stringify(job.finals))) }; },
      });
    }
    let st = null, err = '', pollT = 0, lastPull = 0, waitSk = '', lastSig = '';
    const call = async (path, body) => {
      const r = hhJob.relay(); if (!r) throw new Error('实时中转未连上');
      const res = await gmFetch(r.url + path, { method: body ? 'POST' : 'GET', cache: 'no-store', timeout: 15000, headers: Object.assign({ 'x-k': r.key }, body ? { 'content-type': 'application/json' } : {}), body: body ? JSON.stringify(body) : undefined });
      if (!res.ok) throw new Error('中转 ' + res.status); return res.json();
    };
    const fresh = () => !!(st && st.robot && st.robotFresh);
    const curOf = () => { const job = st && st.job, rb = st && st.robot; return job && rb && rb.cur && rb.cur.id === job.id ? rb.cur : null; };
    // 电脑扫完的每一段报价区间，本机都已经收齐了吗（经 Gist 同步过来）
    const synced = (sk, rs) => !!(rs && rs.done && view && (rs.finals || []).length && rs.finals.every(f => { const k = hhSubKey(sk, f); return !!k && groupComplete(k, 20, true); }));
    // 电脑扫出的分段清单存本机（中转重启、电脑换了任务也还能拼）：条件 → {f: 分段, done, ts}
    const FIN_KEY = 'xtcols_rfin_v1';
    const finStore = (() => { try { return JSON.parse(localStorage.getItem(FIN_KEY) || '{}') || {}; } catch (e) { return {}; } })();
    const saveFin = (sk, rs) => {
      const o = finStore[sk], sig = JSON.stringify(rs.finals);
      if (o && o.done === !!rs.done && JSON.stringify(o.f) === sig) return;
      finStore[sk] = { f: rs.finals, done: !!rs.done, ts: Date.now() };
      const ks = Object.keys(finStore).sort((a, b) => finStore[b].ts - finStore[a].ts); for (const k of ks.slice(10)) delete finStore[k];
      try { localStorage.setItem(FIN_KEY, JSON.stringify(finStore)); } catch (e) {}
    };
    const tick = async () => {
      clearTimeout(pollT); let next = 60e3;
      try {
        if (hhJob.relay()) {
          st = await call('/fs/status'); err = '';
          const job = st.job; if (job && waitSk && job.sk === waitSk) waitSk = '';
          const rs = job && st.robot && st.robot.cur && st.robot.cur.id === job.id ? st.robot.cur : null;
          if (rs && (rs.finals || []).length) saveFin(job.sk, rs);
          if (job && view && hhSame(job.sk, scanKey(view.fk))) {
            next = document.visibilityState === 'visible' ? 5000 : 60e3;
            if (Date.now() - lastPull > 60e3) { lastPull = Date.now(); hhCacheSync.pull(); }   // 电脑扫的页经 Gist 过来：看着时每分钟拉一次（没变化 GitHub 回 304）
            if (rs && rs.done) next = document.visibilityState === 'visible' ? 20e3 : 120e3;
          }
        } else next = 5000;
      } catch (e) { err = String(e.message || e).slice(0, 40); next = 15e3; }
      const sig = JSON.stringify([st && st.job, st && st.robot && st.robot.cur, st && st.robotFresh, st && st.robot && st.robot.login, err, waitSk]);
      if (sig !== lastSig) { lastSig = sig; schedule(); }
      pollT = setTimeout(tick, next);
    };
    setTimeout(tick, 5000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') setTimeout(tick, 300); });
    return {
      can: () => !!hhJob.relay(),   // v3.66：连得上中转就一律交给电脑（以电脑为准，本机不扫）
      finAll: () => { const o = {}; for (const k in finStore) if (finStore[k].done) o[k] = finStore[k]; return o; },
      mergeFin: R => {   // 云端带来的分段清单：格式对、比本机新的才收
        let got = 0, push = false; const now = Date.now(); if (!R || typeof R !== 'object') R = {};
        for (const k in R) { const o = R[k]; if (typeof k !== 'string' || k.length > 20000 || !o || !Array.isArray(o.f) || !o.f.length || o.f.length > 2000 || !Number.isFinite(+o.ts) || now - o.ts > 30 * 864e5) continue;
          if (!o.f.every(x => Array.isArray(x) && x.length === 5 && x.every(v => v === null || Number.isFinite(v)))) continue;
          const l = finStore[k]; if (!l || l.ts < +o.ts) { finStore[k] = { f: o.f, done: !!o.done, ts: +o.ts, l: o.l > 0 && o.l <= 100 ? +o.l : 20 }; got++; } }
        for (const k in finStore) if (finStore[k].done && (!R[k] || +R[k].ts < finStore[k].ts)) push = true;
        if (got) { const ks = Object.keys(finStore).sort((a, b) => finStore[b].ts - finStore[a].ts); for (const k of ks.slice(10)) delete finStore[k]; try { localStorage.setItem(FIN_KEY, JSON.stringify(finStore)); } catch (e) {} schedule(); }
        return { got, push };
      },
      finFor: sk => {   // 本机这组条件对应的电脑分段：先找完全一样的，再找实质相同的（最新的优先）
        const ok = k => { const o = finStore[k]; return o && o.f && o.f.length && Date.now() - o.ts < 30 * 864e5; };
        if (ok(sk)) return { sk, f: finStore[sk].f, l: finStore[sk].l || 20 };
        const ks = Object.keys(finStore).filter(k => ok(k) && hhSame(k, sk)).sort((a, b) => finStore[b].ts - finStore[a].ts);
        return ks.length ? { sk: ks[0], f: finStore[ks[0]].f, l: finStore[ks[0]].l || 20 } : null;
      },
      finals: sk => { const o = finStore[sk]; return o && o.f && Date.now() - o.ts < 30 * 864e5 ? o.f : null; },
      busy(sk) { const job = st && st.job; return !!(job && hhSame(job.sk, sk) && fresh() && !synced(job.sk, curOf())); },   // 电脑正在扫这组：本机别重复去扫   // 还没问过中转时先试着提交，电脑不在线再退回本机
      submit(sk) {
        const t = reqTpl.get(sk); if (!t || !t.body) { fullScanLocal(sk); return; }
        if (scanMoreLeft > 30 && !confirm(`交给电脑在后台完整扫描：还要扫约 ${scanMoreLeft} 页，大约消耗 ${scanMoreLeft} 次花火搜索次数。\n\n电脑扫的时候手机可以锁屏、关掉浏览器，扫到的结果会自动同步过来。确定开始吗？`)) return;
        waitSk = sk; scanMore = false; schedule();
        call('/fs/submit', { sk, url: t.url, body: Object.assign({}, t.body, { page: 1 }), by: MOB ? '手机' : '电脑' })
          .then(r => { if (!r || !r.ok) throw new Error((r && r.msg) || '提交失败'); st = null; tick(); })   // v3.66：电脑离线也不改本机扫，任务留在中转，电脑上线自动开扫
          .catch(e => { waitSk = ''; schedule(); alert('交给电脑扫描失败（' + String(e.message || e).slice(0, 30) + '），稍后再点一次「完整扫描」。'); });
      },
      decorate(bv) {
        if (!bv || !bv.sk) return;
        if (waitSk === bv.sk) { scanMore = false; rescanSk = ''; scanText = '（正在把完整扫描交给电脑…）'; return; }
        const job = st && st.job; if (!job || !hhSame(job.sk, bv.sk)) return;
        const rb = st.robot || {}, rs = curOf();
        if (synced(job.sk, rs)) return;   // 已全部同步到本机：照常显示「扫描完成」
        scanMore = false; rescanSk = '';
        const have = `本机已收到${bv.scanned}页、${bv.good}个`;
        if (!fresh()) { scanText = `（已交给电脑后台扫描，电脑扫描端暂时离线，开机后自动开始；${have}）`; return; }
        if (rb.login === false) { scanText = `（电脑扫描端的花火登录已失效，正在从「星图市场」Chrome 复制登录；${have}）`; return; }
        if (!rs) { scanText = '（已交给电脑后台扫描，等电脑开始…）'; return; }
        if (!rs.done) { scanText = `（电脑后台扫描中${rs.scanned}/${rs.scanMax || '?'}页，已找到${rs.good}个；可以锁屏、关浏览器，结果约每10分钟同步一次，${have}${rs.err ? '；' + rs.err : ''}）`; return; }
        scanText = `（电脑已扫完${rs.scanned}页、找到${rs.good}个，正在同步到本机：${have}）`;
      },
    };
  })();
  // ---------- 新版本提示（v3.27）：每 6 小时看一眼 gist 上的最新版本号，本机落后就在顶栏/卡片上提示一键更新 ----------
  const UPD_URL = 'https://raw.githubusercontent.com/2251750422/xtc-userscript/main/xingtu_market_columns.user.js';   // v3.35 起更新源在 GitHub 仓库：同步用的 Gist 令牌改不了仓库，令牌泄露也没法篡改脚本
  const verGt = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < Math.max(x.length, y.length); i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
  PW.__xtcNewVer = '';
  (async () => {
    try {
      let c = null; try { c = JSON.parse(localStorage.getItem('xtcols_latest') || 'null'); } catch (e) {}
      if (!c || Date.now() - c.ts > 6 * 3600e3) { const t = await (await F.call(PW, UPD_URL + '?t=' + Math.floor(Date.now() / 6e5), { cache: 'no-store' })).text(); const m = t.match(/@version\s+([\d.]+)/); if (m) { c = { v: m[1], ts: Date.now() }; localStorage.setItem('xtcols_latest', JSON.stringify(c)); } }
      if (c && verGt(c.v, XTC_VER)) PW.__xtcNewVer = c.v;
    } catch (e) {}
  })();
  document.addEventListener('click', e => { if (e.target && e.target.closest && e.target.closest('.xtc-upd')) { e.preventDefault(); e.stopPropagation(); localStorage.removeItem('xtcols_latest'); location.href = UPD_URL; } }, true);
  // v3.45：补查有总量上限（以前完整扫描后约 1 万人会连续请求 3 小时，被提示「频繁」也只停 60 秒）。
  // 本设备每小时最多 HH_HOUR_MAX 个、24 小时最多 HH_DAY_MAX 个（眼前正在看的前 20 个不受限）；被限流后暂停 1→5→15→30 分钟逐级拉长，连续查成功 50 个才恢复
  const HH_HOUR_MAX = 1200, HH_DAY_MAX = 20000,   /* v3.66：用户定的每天 2 万 */ HH_Q_KEY = 'xtcols_hhq_v1', HH_BACK = [1, 5, 15, 30];
  let hhBackN = 0, hhOkRun = 0;
  const hhHourKey = t => new Date(t + 8 * 3600e3).toISOString().slice(0, 13);
  const hhQ = () => { let o = {}; try { o = JSON.parse(localStorage.getItem(HH_Q_KEY) || '{}') || {}; } catch (e) {} const cut = hhHourKey(Date.now() - 24 * 3600e3); for (const k in o) if (k <= cut) delete o[k]; return o; };
  const hhQAdd = () => { const o = hhQ(), k = hhHourKey(Date.now()); o[k] = (o[k] || 0) + 1; lsSet(HH_Q_KEY, JSON.stringify(o)); };
  const hhCapWait = () => {   // 超上限：返回 [提示, 等多久]；没超返回 null
    const o = hhQ(), now = Date.now(), h = o[hhHourKey(now)] || 0, d = Object.values(o).reduce((a, b) => a + b, 0);
    const nextHour = 3600e3 - ((now + 8 * 3600e3) % 3600e3) + 5000;
    if (d >= HH_DAY_MAX) return [`近 24 小时已补查 ${d} 个，达到每天 ${HH_DAY_MAX} 个的上限（防风控），1 小时后再看`, 3600e3];
    if (h >= HH_HOUR_MAX) return [`本小时已补查 ${h} 个，达到每小时 ${HH_HOUR_MAX} 个的上限（防风控），${new Date(now + nextHour + 288e5).getUTCHours()}:00 后继续`, nextHour];
    return null;
  };
  async function hhPump() {
    const stopped = () => hhStop && !(hhCapStop && hhPri.has(hhQueue[0]));   // 到上限只挡后台补查，屏幕前的优先名单照查；花火限流/连续失败的暂停全部挡
    if (hhBusy || !hhOrdLoaded || !hhQueue.length || stopped()) return;
    // 同一台设备开了多个标签页：只让一个标签页补查（navigator.locks），其他标签页通过 storage 事件拿到结果；没抢到锁的只留一个 20 秒重试定时器（以前每调用一次就多一条，越积越多）
    if (navigator.locks && !hhPump.inLock) { hhBusy = true; navigator.locks.request('xtc-hh-pump', { ifAvailable: true }, async lock => { hhBusy = false; if (!lock) { clearTimeout(hhPump.retryT); hhPump.retryT = setTimeout(hhPump, 20000); return; } hhPump.inLock = true; try { await hhPump(); } finally { hhPump.inLock = false; } }); return; }
    hhBusy = true; let worked = false, skipN = 0;   // 队列空就直接返回：以前每次重画都会走到 finally 强制写一次 Gist，把写入额度耗光
    try {
      while (hhQueue.length && !stopped()) {
        { const o = hhJob.other(); if (o && (o.label === '电脑后台' || !hhPri.has(hhQueue[0]))) break; }   // v3.66：电脑后台在线时屏幕上这几个也交给它，本机一个都不查   // 别的设备正在补查：不重复查，等它的结果同步过来（每 20 秒复查一次）；但眼前这几个本机直接查
        if (!hhPri.has(hhQueue[0])) { const cw = hhCapWait(); if (cw) { hhStop = cw[0]; hhCapStop = true; hhJob.notify(); setTimeout(() => { hhStop = ''; hhCapStop = false; hhJob.notify(); hhPump(); schedule(); }, cw[1]); break; } }
        const id = hhQueue.shift(); hhQueued.delete(id); hhPri.delete(id);   // 出队即移出（优先名单也移出、不补位），3 天后过期能重新排队（以前留在集合里，过期后永远「查询中」）
        if (hhOrdOf(id) >= 0) { if (++skipN % 50 === 0) await new Promise(r => setTimeout(r, 0)); continue; }   // 已知的不再逐个遍历整个缓存（显示时会自动校正），批量跳过时让出主线程不卡页面
        try {
          hhQAdd(); const r = await hhJson(`${HH_API}draft/performance?upper_mid=${id}&day_range=1`);   // day_range=1 = 近30天
          const n = num(r && r.order_cnt); hhOrd[id] = [n, Date.now()]; saveHhOrd(); if (hhOrdBC) try { hhOrdBC.postMessage([id, hhOrd[id]]); } catch (e) {} hhApply(id, n); hhFailRun = 0; worked = true; hhJob.record(id, hhOrd[id]); hhJob.beat();
          if (++hhOkRun >= 50) { hhOkRun = 0; hhBackN = 0; }
        } catch (e) {
          if (/频繁|限制|上限|limit/i.test(e.message)) { const m = HH_BACK[Math.min(hhBackN++, HH_BACK.length - 1)]; hhOkRun = 0; hhCapStop = false; hhStop = `花火提示查询太频繁，近30天商单数暂停补查 ${m} 分钟`; hhJob.notify(); setTimeout(() => { hhStop = ''; hhJob.notify(); hhPump(); schedule(); }, m * 60e3); hhQueue.unshift(id); hhQueued.add(id); }   // 留在队列和集合里，暂停结束接着查
          else {   // 普通失败：这个 UP 30 分钟内不再查；连续 5 个都失败（多半是登录过期或断网）就整体暂停 5 分钟，免得一直请求
            hhQueued.delete(id); hhFail[id] = Date.now() + 30 * 6e4;
            if (++hhFailRun >= 5) { hhFailRun = 0; hhCapStop = false; hhStop = '近30天商单数连续查询失败（可能登录已过期或网络断开），5 分钟后自动重试'; setTimeout(() => { hhStop = ''; for (const k in hhFail) delete hhFail[k]; schedule(); }, 5 * 6e4); }
          }
        }
        putHhLoading();
        // 整表重画按节流来：显示的行少时 1.5 秒一次；滚到几百行后 6 秒一次（每次都要重建所有已显示的行，手机上会卡、滚动会跳）；页面在后台时不重画
        if (!hhRenderT) hhRenderT = setTimeout(() => { hhRenderT = null; if (document.visibilityState === 'visible') schedule(); else hhRenderDue = true; }, renderLimit > PAGE_ROWS ? 6000 : 1500);
        await new Promise(r => setTimeout(r, 1200 + Math.random() * 800));   // v3.45：0.8~1.2 秒 → 1.2~2 秒
      }
    } finally { hhBusy = false; putHhLoading(); if (worked && !hhQueue.length) hhJob.beat(true); }   // 只在「刚才确实在查、现在查完了」时通知其他设备
  }
  // UP 主的商业稿件列表：悬停卡片的「最新10个视频」和「个人主页」两页都要，同一个 UP 共用一个请求（失败的不留，下次重新取）
  const hhRepP = {};
  const hhRep = mid => hhRepP[mid] || (hhRepP[mid] = hhJson(`${HH_API}representative/list?type=2&upper_mid=${mid}`).catch(e => { delete hhRepP[mid]; throw e; }));
  async function hhLoadVids(id) {
    const T = { play: 3, like: 4, comment: 5, danmu: 6 }, FAIL = {};   // 花火 UP 主页「最新10个视频趋势」四个标签对应的 trend_type；FAIL：这个子请求失败了
    const res = await Promise.all([hhRep(id).catch(() => FAIL)]
      .concat(Object.values(T).map(t => hhJson(`${HH_API}portrait/draft/trend_extra?upper_mid=${id}&trend_type=${t}`).catch(() => FAIL))));
    if (res.every(x => x === FAIL)) throw new Error('花火视频数据取不到');   // 全失败不当空数据缓存 30 天
    const partial = res.some(x => x === FAIL);   // 有子请求失败（如 429）：这次照样显示，但不存 30 天缓存
    const [rep, ...trs] = res.map(x => (x === FAIL ? null : x));
    const repSet = new Set((rep || []).map(v => v.bv_id));   // is_spark_avid 不等于商单（实测对不上），只认 UP 主商业稿件列表里的
    const ts = s => Math.round(new Date(String(s).replace(/-/g, '/')).getTime() / 1000) || 0;
    const m = new Map();
    Object.keys(T).forEach((k, i) => { for (const v of ((trs[i] && trs[i].upper_draft_trend_info_vos) || [])) {
      const o = m.get(v.bv_id) || { item_id: v.bv_id, video_id: v.bv_id, create_time: ts(v.pub_date), duration: 0, item_title: v.title, play: v.play, like: null, comment: null, danmu: null, share: null, _spark: repSet.has(v.bv_id),
        cover: String(v.cover || '').replace(/^http:/, 'https:'), _flags: [v.is_history_explode && '爆款稿件', v.is_history_hot && '热门稿件', v.is_current_high_interact && '高互动稿件'].filter(Boolean) };
      o[k] = v.trend_cnt; m.set(v.bv_id, o); } });
    const star = (rep || []).map(v => ({ item_id: v.bv_id, video_id: v.bv_id, create_time: vn(v.pub_time), duration: v.duration, item_title: v.title, play: v.play_cnt, like: v.like_cnt, comment: v.comment_cnt, danmu: v.danmu_cnt, share: null, _spark: true, cover: String(v.cover || '').replace(/^http:/, 'https:') }));
    return { personal: [...m.values()], star, partial };   // star = UP 主的商业稿件（卡片「商业稿件」页）
  }
  // 稿件自己的标签（B站视频页下面那排标签），柱子小卡片里用
  const hhTagCache = {};
  const hhTagHtml = t => (Array.isArray(t) ? t : []).slice(0, 8).map(w => `<span>${esc(w)}</span>`).join('');
  function hhTags(bv) {
    if (!hhTagCache[bv]) hhTagCache[bv] = fetch(`https://api.bilibili.com/x/web-interface/view/detail/tag?bvid=${bv}`, { credentials: 'include' }).then(r => r.json())
      .then(j => (hhTagCache[bv] = ((j && j.data) || []).map(x => x.tag_name).filter(Boolean))).catch(() => { delete hhTagCache[bv]; return []; });
    return Promise.resolve(hhTagCache[bv]);
  }
  // B站个人主页：头像/横幅/签名/关注粉丝获赞 + 最新 10 条投稿（medialist 接口不用签名）
  const homeCache = {};
  // v3.78：播放高、评论弹幕却极少 → 推测投流（花火和 B站都没有公开单条视频的投流标记，只能推测）。返回理由，不像就返回 ''
  // 阈值来自 2026-12-26 抽的 57 个有商单 UP、893 条 5 万播放以上的视频，命中 39 条；点赞率这一条用来排除音乐、短片这类本来就少人评论的自然爆款
  function paidGuess(v) {
    if (!v || [v.play, v.comment, v.danmu, v.like].some(x => x == null || x === '')) return '';   // 有一项没取到就不判断，不能当 0
    const p = vn(v.play), c = vn(v.comment), n = c + vn(v.danmu), l = vn(v.like);
    if (p < 5e4 || n / p >= 5e-4 || l / p >= 0.01) return '';   // v3.110：评论为 0 也判断（以前当成关评论区跳过，漏掉了 88 万播放 0 评论 0 弹幕的），理由里写明
    return `推测投流：${SW(p)}播放，评论＋弹幕只有 ${n} 条（每万次播放 ${(n / p * 1e4).toFixed(1)} 条），点赞率 ${(l / p * 100).toFixed(2)}%${c ? '' : '；评论为 0，也可能是关了评论区'}`;
  }
  const homeVid = v => ({ aid: v.id, item_id: v.bv_id, video_id: v.bv_id, item_title: v.title, cover: String(v.cover || '').replace(/^http:/, 'https:'), play: (v.cnt_info || {}).play, danmu: (v.cnt_info || {}).danmaku, comment: (v.cnt_info || {}).reply, like: (v.cnt_info || {}).thumb_up, duration: v.duration, create_time: v.pubtime });
  // v3.52：B站风控常回 HTTP 412（HTML 拦截页）或 code -412/-352/-799，以前只把 message（如「请求被拦截」）当错误信息，biliBlocked 认不出、不会暂停
  const homeJ = u => fetch(u, { credentials: 'include' }).then(r => { if (r.status === 412 || r.status === 429) throw new Error(r.status + ' 请求被拦截'); return r.json(); })
    .then(j => { if (!j || j.code !== 0) throw new Error(j ? `${j.code} ${j.message || ''}`.trim() : 'refused'); return j.data; });
  const homeListUrl = (mid, oid) => `https://api.bilibili.com/x/v2/medialist/resource/list?type=1&biz_id=${mid}&ps=20&direction=false&desc=true&otype=2${oid ? '&oid=' + oid : ''}`;
  // ---------- 经营时间（v3.40）：最早一条公开投稿到今天；悬停看第一条爆款 ----------
  // 同一个 medialist 接口按时间正序（desc=false）取，往后翻页（oid=上一页最后一条）一路找第一条爆款。
  // 注意：正序时接口会把不可见的视频（删除/私密/充电专属）从当页剔掉，ps=1 可能拿到空列表，所以先取 20 条、空了再取 100 条
  // 爆款 = 异常值（v3.41，按用户要求）：播放 ≥ 之前最近 HIT_WIN 条视频播放中位数的 HIT_X 倍，且 ≥ HIT_MIN；前面至少 HIT_PRE 条做参照。
  // 删掉/私密的视频接口里没有，所以是「最早一条还公开的投稿」
  const ascUrl = (mid, ps, oid) => `https://api.bilibili.com/x/v2/medialist/resource/list?type=1&biz_id=${mid}&ps=${ps}&direction=false&desc=false&otype=2${oid ? '&oid=' + oid : ''}`;
  const SINCE_KEY = 'xtcols_since_v2', SINCE_TTL = 30 * 864e5, SINCE_MAX = 6000, HIT_PAGES = 10, HIT_PS = 100, HIT_WIN = 10, HIT_X = 5, HIT_MIN = 1e4, HIT_PRE = 3, HIT_RULE = 'out5w10m1e4d';   // v3.52 规则串加 d：翻页去掉重复的游标那条，旧的序号/条数偏大，作废重找
  const median = a => { const b = [...a].sort((x, y) => x - y), n = b.length; return n ? (n % 2 ? b[(n - 1) / 2] : (b[n / 2 - 1] + b[n / 2]) / 2) : 0; };
  const sinceCache = (() => { try { const o = JSON.parse(localStorage.getItem(SINCE_KEY) || '{}'); for (const k in o) if (!o[k] || Date.now() - o[k].at > (o[k].miss ? 864e5 : SINCE_TTL)) delete o[k]; return o; } catch (e) { return {}; } })();
  try { localStorage.removeItem('xtcols_since_v1'); } catch (e) {}   // v1 里有被误标成「无公开投稿」的记录，作废
  let sinceSaveT = 0;
  // 节流（最多 3 秒写一次）而不是去抖：后台一直在查时去抖会一直推迟，关掉页面就全丢了
  const saveSince = now => { if (sinceSaveT && !now) return; clearTimeout(sinceSaveT); sinceSaveT = setTimeout(() => { sinceSaveT = 0; const ks = Object.keys(sinceCache); if (ks.length > SINCE_MAX) for (const k of ks.sort((a, b) => sinceCache[a].at - sinceCache[b].at).slice(0, ks.length - SINCE_MAX)) delete sinceCache[k]; try { localStorage.setItem(SINCE_KEY, JSON.stringify(sinceCache)); } catch (e) {} }, now ? 0 : 3000); };
  PW.addEventListener('pagehide', () => { if (sinceSaveT) { clearTimeout(sinceSaveT); sinceSaveT = 0; try { localStorage.setItem(SINCE_KEY, JSON.stringify(sinceCache)); } catch (e) {} } });
  const sinceMonths = t => { const d0 = new Date(t * 1000 + 288e5), d1 = new Date(Date.now() + 288e5); let m = (d1.getUTCFullYear() - d0.getUTCFullYear()) * 12 + d1.getUTCMonth() - d0.getUTCMonth(); if (d1.getUTCDate() < d0.getUTCDate()) m--; return Math.max(0, m); };   // 北京时间
  const sinceFmt = t => { const m = sinceMonths(t); if (m < 1) return '不足1个月'; const y = Math.floor(m / 12), mo = m % 12; return y ? `${y}年${String(mo).padStart(2, '0')}个月` : `${mo}个月`; };
  const ymd = t => { const d = new Date(t * 1000 + 288e5); return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0'); };
  function sinceCell(id) {
    if (SITE !== 'hh') return '<span class="xtc-sub" title="抖音拿不到最早投稿时间">—</span>';
    const c = sinceCache[id];
    if (!c || c.tUnknown) return '<span class="xtc-sub">查询中…</span>';
    if (c.miss) return '<span class="xtc-sub" title="接口没返回这位 UP 的投稿，明天自动重查">暂未取到</span>';
    if (!c.t) return '<span class="xtc-sub">无公开投稿</span>';
    return `<b>${sinceFmt(c.t)}</b><div class="xtc-sub">${ymd(c.t)} 起</div>`;
  }
  const sinceVal = id => { const c = sinceCache[id]; return c && c.t && !c.tUnknown ? Date.now() / 1000 - c.t : 0; };
  const sinceQ = [], sinceQd = new Set(), sinceFail = {}; let sinceBusy = false, sinceStopUntil = 0;   // sinceFail：查失败的 id → 这个时间之前不再排队（以前失败后每次重画又排回来，约 1 秒一次反复请求）
  const biliBlocked = e => /412|429|-352|-412|-799|风控|频繁|request was banned/i.test(String(e && e.message));
  function sinceEnqueue(rows) {   // 当前显示的行按顺序插到队首（和商单数补查一样：眼前的先查）
    if (SITE !== 'hh') return;
    const now = Date.now(), want = []; for (const a of rows.flatMap(x => (x.isMx ? x.members : [x]))) { const id = String(a.id); if ((!sinceCache[id] || sinceCache[id].tUnknown) && !(sinceFail[id] > now)) want.push(id); }
    if (!want.length) return;
    const ws = new Set(want), rest = sinceQ.filter(id => !ws.has(id)); sinceQ.length = 0; sinceQ.push(...want, ...rest); for (const id of want) sinceQd.add(id);
    if (sinceQ.length > 2000) for (const id of sinceQ.splice(2000)) sinceQd.delete(id);
    sincePump();
  }
  async function sincePump() {
    if (sinceBusy || Date.now() < sinceStopUntil) return; sinceBusy = true;
    try {
      while (sinceQ.length) {
        if (document.visibilityState !== 'visible') { await new Promise(r => setTimeout(r, 3000)); continue; }
        const id = sinceQ.shift(); sinceQd.delete(id); if (sinceCache[id] && !sinceCache[id].tUnknown) continue;
        try {
          let d = await homeJ(ascUrl(id, 20)), v = d && d.media_list && d.media_list[0];
          if (!v && d && d.has_more) { await new Promise(r => setTimeout(r, 500)); d = await homeJ(ascUrl(id, 100)); v = d && d.media_list && d.media_list[0]; }
          const c0 = sinceCache[id] || (sinceCache[id] = {}); c0.t = v ? +v.pubtime || 0 : 0; c0.at = Date.now(); delete c0.tUnknown;   // 保留已找过的爆款
          if (!v && d && d.has_more) c0.miss = 1; else delete c0.miss;   // 还有视频却一条都没给：不能说成「无公开投稿」
          saveSince();
          const td = document.querySelector(`#xtc-table tbody tr[data-id="${id}"] > td.xtc-since`); if (td) td.innerHTML = sinceCell(id);
          if (sortKey === 'since') { clearTimeout(sincePump.rT); sincePump.rT = setTimeout(schedule, 3000); }
        } catch (e) { if (biliBlocked(e)) { sinceQ.unshift(id); sinceQd.add(id); sinceStopUntil = Date.now() + 10 * 6e4; setTimeout(sincePump, 10 * 6e4 + 1000); return; }   // B站风控：停 10 分钟
          sinceFail[id] = Date.now() + 30 * 6e4; }   // 其他失败：这个 UP 30 分钟内不再查
        await new Promise(r => setTimeout(r, 600 + Math.random() * 400));
      }
    } finally { sinceBusy = false; }
  }
  // 第一条爆款：悬停时才找（要翻页），找过的记住；翻到 HIT_PAGES 页还没找到就记下位置，下次悬停接着往后找
  const hitJobs = {};
  function findHit(id, onStep) {
    const c = sinceCache[id] || (sinceCache[id] = { t: 0, at: Date.now(), tUnknown: true });
    const th = HIT_RULE;   // 规则改了，旧结果作废重找
    if (c.hit && c.hit.th === th && (c.hit.v || c.hit.done)) return Promise.resolve(c.hit);
    if (hitJobs[id]) return hitJobs[id];
    return (hitJobs[id] = (async () => {
      const h = c.hit && c.hit.th === th ? c.hit : (c.hit = { th, n: 0, oid: '', v: null, done: false, prev: [] });
      if (!Array.isArray(h.prev)) h.prev = [];
      for (let pg = 0; pg < HIT_PAGES && !h.v && !h.done; pg++) {
        const d = await homeJ(ascUrl(id, HIT_PS, h.oid)); const l = ((d && d.media_list) || []).filter(v => !h.oid || String(v.id) !== String(h.oid));   // 正序翻页时接口会把游标那条（上一页最后一条）再返回一次
        if ((c.tUnknown || c.miss) && !h.oid && l[0]) { c.t = +l[0].pubtime || 0; delete c.tUnknown; delete c.miss; }
        for (let i = 0; i < l.length; i++) {
          const v = l[i], play = +((v.cnt_info || {}).play) || 0;
          const md = h.prev.length >= HIT_PRE ? median(h.prev) : 0;
          if (md && play >= HIT_MIN && play >= md * HIT_X) { h.v = { bv: v.bv_id, title: v.title || '', cover: String(v.cover || '').replace(/^http:/, 'https:'), play, pub: +v.pubtime || 0, idx: h.n + i + 1, md, k: h.prev.length }; break; }
          h.prev.push(play); if (h.prev.length > HIT_WIN) h.prev.shift();
        }
        h.n += l.length; if (!h.v) { if (!l.length || !(d && d.has_more)) h.done = true; else h.oid = l[l.length - 1].id; }
        c.at = Date.now(); saveSince(); onStep && onStep(h);
        if (!h.v && !h.done) await new Promise(r => setTimeout(r, 350));
      }
      return h;
    })().finally(() => { delete hitJobs[id]; }));
  }
  function hhHome(mid) {
    if (homeCache[mid]) return Promise.resolve(homeCache[mid]);
    return (homeCache[mid] = Promise.all([homeJ(`https://api.bilibili.com/x/web-interface/card?mid=${mid}&photo=true`), homeJ(homeListUrl(mid)), hhRep(mid).catch(() => null)])
      .then(([c, m, rep]) => (homeCache[mid] = { mid: String(mid), c, biz: new Set((rep || []).map(v => v.bv_id)), vids: ((m && m.media_list) || []).map(homeVid), more: !!(m && m.has_more) }))
      .catch(e => { delete homeCache[mid]; throw e; }));
  }
  // 往下翻：用最后一条的 aid 当游标取下一页（接口会把游标那条也带回来，按 aid 去重）
  async function hhHomeMore(mid) {
    const d = homeCache[mid]; if (!d || d instanceof Promise || !d.more || d.busy || !d.vids.length) return 0;
    if (Date.now() < (d.coolUntil || 0)) throw new Error('刚失败过，稍后再试');   // 失败后冷却 30 秒：B站风控时不再每次滚动都撞一次
    d.busy = true;
    try {
      const m = await homeJ(homeListUrl(mid, d.vids[d.vids.length - 1].aid)), had = new Set(d.vids.map(v => v.aid));
      const add = ((m && m.media_list) || []).map(homeVid).filter(v => !had.has(v.aid));
      d.vids.push(...add); d.more = !!(m && m.has_more) && add.length > 0; return add.length;
    } catch (e) { d.coolUntil = Date.now() + 30e3; throw e; } finally { d.busy = false; }
  }
  function homeHtml(d) {
    const c = d.c || {}, cd = c.card || {}, sp = c.space || {}, https = u => String(u || '').replace(/^http:/, 'https:');
    const st = (t, n) => `<div><i>${t}</i><b>${SW(vn(n))}</b></div>`;
    // 近30天销量 / 投稿数（同表格那一列）；30 天内投稿数 ≤ 销量 → 这些投稿基本都是商单（推算）
    const au = findRow(d.mid) || {};
    // 30 天内的投稿：B站主页按发布时间数一遍，再和花火统计的投稿数取大（花火数据晚一两天，刚过 30 天的那条它还算在内）
    const byDate = (d.vids || []).filter(v => vn(v.create_time) * 1000 >= Date.now() - 30 * 864e5).length;
    const ord = au.orders == null ? -1 : au.orders, posts = au.posts30 != null ? au.posts30 : byDate;
    const v30 = (d.vids || []).slice().sort((x, y) => vn(y.create_time) - vn(x.create_time)).slice(0, Math.max(byDate, vn(au.posts30)));
    // 先扣掉 30 天内作品案例里已确认的商单，剩下的单数再和剩下的投稿比：够 → 都是商单（推算）；不够 → 这些投稿里有一部分是（可能）
    const rest = v30.filter(v => !(d.biz && d.biz.has(v.item_id))), left = ord - (v30.length - rest.length);
    // v3.52：主页首屏只取 20 条，近 30 天的投稿可能没取全（还有更多、且取到的最早一条还在 30 天内）：这时不推算，免得把取到的这几条都标成商单
    const vl = d.vids || [], all30 = !d.more || (vl.length > 0 && Math.min(...vl.map(v => vn(v.create_time))) * 1000 < Date.now() - 30 * 864e5);
    d.inf = new Set(all30 && left > 0 && rest.length && left >= rest.length ? rest.map(v => v.item_id) : []);
    d.maybe = new Set(all30 && left > 0 && rest.length > left ? rest.map(v => v.item_id) : []); d.maybeTxt = `${left}/${rest.length}`;
    const why = d.inf.size ? `30天内 ${v30.length} 条投稿 ≤ ${ord} 单 → 推算都是商单` : d.maybe.size ? `30天内 ${rest.length} 条投稿${v30.length > rest.length ? '（已确认的除外）' : ''}，约 ${left} 条是商单（虚线圈出）` : !all30 && ord > 0 ? `主页只取到 ${vl.length} 条，无法推算` : '';
    const h30 = `<div class="h30"><i>近30天销量 / 投稿数</i><b>${ord < 0 ? '查询中' : ord + ' 单'} / ${posts} 条</b>${why ? `<span>${why}</span>` : ''}</div>`;
    return `<div class="xtc-home"><div class="hb" style="background-image:url('${esc(https(sp.l_img))}')"><img src="${esc(https(cd.face))}"><div class="hn"><b>${esc(cd.name || '')}</b><span class="lv">LV${(cd.level_info || {}).current_level || ''}</span><div class="sg">${esc(cd.sign || '')}</div></div>
        ${h30}<div class="hs">${st('关注数', cd.attention)}${st('粉丝数', c.follower)}${st('获赞数', c.like_num)}${st('视频数', c.archive_count)}<div class="s30"><i>近30天销量/投稿</i><b>${ord < 0 ? '查询中' : ord + '单'}/${posts}条</b></div></div></div>
      <div class="hg">${homeCards(d.vids || [], 0, d.biz, d.inf, d) || '<div class="xtc-pempty">还没有投稿</div>'}<div class="hmore">${d.more ? '往下滑加载更多…' : (d.vids || []).length ? '没有更多投稿了' : ''}</div></div></div>`;
  }
  function homeCards(list, from, biz, inf, dd) {
    const may = id => !!(dd && dd.maybe && dd.maybe.has(id));
    const dur = n => { n = vn(n); const h = Math.floor(n / 3600), m = Math.floor(n % 3600 / 60), x = String(n % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${String(m).padStart(2, '0')}:${x}`; };
    const when = t => { const diff = Date.now() - vn(t) * 1000; if (diff < 864e5) return Math.max(1, Math.floor(diff / 36e5)) + '小时前'; const d0 = new Date(vn(t) * 1000 + 288e5); return (d0.getUTCFullYear() === new Date(Date.now() + 288e5).getUTCFullYear() ? '' : d0.getUTCFullYear() + '年') + (d0.getUTCMonth() + 1) + '月' + d0.getUTCDate() + '日'; };   // 北京时间
    return list.slice(from).map((v, k) => `<div class="xtc-hv${biz && biz.has(v.item_id) ? ' biz' : inf && inf.has(v.item_id) ? ' biz inf' : may(v.item_id) ? ' may' : ''}" data-i="${from + k}"><div class="cv" style="background-image:url('${esc(v.cover)}@320w_200h_1c.webp')">${biz && biz.has(v.item_id) ? '<b class="bz">商单</b>' : inf && inf.has(v.item_id) ? '<b class="bz" title="近30天销量 ≥ 30天内投稿数推算出来的，作品案例里没有">商单·推算</b>' : may(v.item_id) ? `<b class="bz mb" title="近30天销量不够覆盖所有投稿：这 ${dd.maybeTxt.split('/')[1]} 条里大约有 ${dd.maybeTxt.split('/')[0]} 条是商单">可能 ${dd.maybeTxt}</b>` : ''}${(w => w ? `<b class="tl" title="${esc(w)}">投流?</b>` : '')(paidGuess(v))}<span class="m">▶ ${SW(vn(v.play))}　弹 ${SW(vn(v.danmu))}</span><span class="d">${dur(v.duration)}</span></div><div class="tt" title="${esc(v.item_title)}">${esc(v.item_title)}</div><div class="dt">${when(v.create_time)}</div></div>`).join('');
  }
  async function hhPlayUrl(bv) {
    const v = await fetch(`https://api.bilibili.com/x/web-interface/view?bvid=${bv}`, { credentials: 'include' }).then(r => r.json());
    const cid = v && v.data && v.data.cid; if (!cid) return '';
    const p = await fetch(`https://api.bilibili.com/x/player/playurl?bvid=${bv}&cid=${cid}&qn=64&fnval=1&platform=html5&high_quality=1`, { credentials: 'include' }).then(r => r.json());
    return (p && p.data && p.data.durl && p.data.durl[0] && p.data.durl[0].url) || '';
  }
  const W = n => (n < 0 ? '-' + W(-n) : n >= 1e8 ? (n / 1e8).toFixed(2) + '亿' : n >= 1e4 ? (n / 1e4).toFixed(n >= 1e5 ? 1 : 2) + 'w' : String(Math.round(n)));
  const Y = n => (n > 0 ? '¥' + Math.round(n).toLocaleString() : '-');

  // ---------- 3. MCN（逐个查达人基础信息，限速 + 本地缓存） ----------
  const H = { credentials: 'include', headers: { 'agw-js-conv': 'str', 'x-login-source': '1' } };
  const getJson = async u => { const r = await fetch(u, H); const t = await r.text(); checkViewCap(t); let j = null; try { j = JSON.parse(t); } catch (e) {} if (!j || !j.base_resp || j.base_resp.status_code !== 0) throw new Error('refused'); return j; };
  const STOP = /好物|分享|推荐|日常|教程|教学|测评|种草|安利|vlog|挑战|合集|跟练|作业|穿搭|妆容|变美|护肤|化妆|美妆|生活|搞笑|剧情|记录|热门|上热门|dou|抖音|星图|广告|赞助|合作|新品|同款|开箱|唠嗑|手作|宝妈|发疯|变装|结婚|婚纱|倒计时|陶艺|快乐|今日|人格|belike|最好的时候|全世界|粉丝|礼盒分享|必吃榜|作品|系列|第[一二三四五六七八九十\d]+/i;
  // 悬停名字出卡片时顺带查这位达人的 MCN（同一达人只查一次，结果永久存本机），查到后只更新这一格
  const mcnBusyIds = new Set(), mcnFail = new Map();
  async function loadMcnOne(id) {
    id = String(id);
    if (SITE === 'hh') {   // 花火：缓存里旧的行没带 MCN 时，悬停名字用 UP 主画像接口补（不耗搜索次数）
      if (!id || id in mcnCache || mcnBusyIds.has(id) || (mcnFail.get(id) || 0) > Date.now()) return;
      const row = findRow(id); if (row && row.mcn != null) return;
      mcnBusyIds.add(id);
      try {
        const r = await hhJson(`${HH_API}portrait?upper_mid=${id}`); mcnCache[id] = String((r && r.mcn_company_name) || ''); saveMcn();
        const td = document.querySelector(`#xtc-table tbody tr[data-id="${id}"] > td:nth-child(3)`);
        if (td) { td.innerHTML = mcnCache[id] && !/花火计划个人UP主/.test(mcnCache[id]) ? esc(mcnCache[id]) : '<span class="xtc-sub">无/独立</span>'; td.animate([{ background: '#fff3bf' }, { background: 'transparent' }], { duration: 900 }); }
      } catch (e) { mcnFail.set(id, Date.now() + 10 * 60 * 1000); } finally { mcnBusyIds.delete(id); }
      return;
    }
    if (!id || id in mcnCache || mcnBusyIds.has(id) || (mcnFail.get(id) || 0) > Date.now() || localStorage.getItem(qKey('viewcap'))) return;
    mcnBusyIds.add(id);
    try {
      const j = await getJson(`${BASE_API}?o_author_id=${id}&platform_source=1&platform_channel=1&recommend=false`);
      mcnCache[id] = j.mcn_name || ''; saveMcn(); addView(id);
      const td = document.querySelector(`#xtc-table tbody tr[data-id="${id}"] > td:nth-child(3)`);
      if (td) { td.innerHTML = mcnCache[id] ? esc(mcnCache[id]) : '<span class="xtc-sub">无/独立</span>'; td.animate([{ background: '#fff3bf' }, { background: 'transparent' }], { duration: 900 }); }
    } catch (e) { mcnFail.set(id, Date.now() + 10 * 60 * 1000); } finally { mcnBusyIds.delete(id); }
  }
  // ---------- 3.5 悬停昵称：最新15个视频表现柱状图 ----------
  const vidCache = {};   // key = id|only_assign|flow_type -> {personal, star}
  const VP = { metric: 'play', src: 'all', assign: localStorage.getItem('xtc_vassign') !== '0', noAd: localStorage.getItem('xtc_vnoad') !== '0' };
  const METRICS = SITE === 'hh' ? [['play', '播放量'], ['like', '点赞量'], ['comment', '评论量'], ['danmu', '弹幕量']] : [['play', '播放量'], ['like', '点赞量'], ['comment', '评论量'], ['share', '转发量']];   // 花火照原生「最新10个视频趋势」
  const SRCS = SITE === 'hh' ? [['home', '个人主页'], ['all', '全部']] : [['all', '全部'], ['star', '星图视频']];
  let popEl = null, popId = null, popHideT = null, popShowT = null, popAnchor = null;
  const vn = x => Number(x) || 0;
  const S = n => (n >= 1e8 ? +(n / 1e8).toFixed(1) + '亿' : n >= 1e4 ? +(n / 1e4).toFixed(1) + 'w' : String(Math.round(n)));
  const vidKey = id => `${id}|${VP.assign}|${VP.noAd}` + (SITE === 'hh' ? '|t5' : '');
  const vidFlight = {};   // 同一个 UP 正在加载时复用同一个请求，不重复发
  function loadVids(id) { const k = vidKey(id); if (vidCache[k]) return Promise.resolve(vidCache[k]); return vidFlight[k] || (vidFlight[k] = loadVids0(id, k).finally(() => { delete vidFlight[k]; })); }
  async function loadVids0(id, k) {
    const hit = await idb.get('vid:' + k);
    if (hit && Date.now() - hit.ts < CACHE_DAYS * DAY) return (vidCache[k] = hit.d);
    if (SITE !== 'hh' && localStorage.getItem(qKey('viewcap'))) throw new Error('今天查看达人资料的次数已用完，明天恢复');   // 额度用完还继续请求有风控风险
    if (SITE === 'hh') { const d = await hhLoadVids(id); vidCache[k] = d; if (!d.partial) idb.set('vid:' + k, { ts: Date.now(), d }); return d; }   // 部分子请求失败的只留在本次内存里
    const j = await getJson(`/gw/api/author/get_author_show_items_v2?o_author_id=${id}&platform_source=1&platform_channel=1&limit=15&only_assign=${VP.assign}&flow_type=${VP.noAd ? 1 : 0}`);
    addView(id);
    const slim = l => (l || []).map(v => ({ item_id: v.item_id, video_id: v.video_id, create_time: v.create_time, duration: v.duration, item_title: v.item_title || v.title, play: v.play, like: v.like, comment: v.comment, share: v.share }));
    vidCache[k] = { personal: slim(j.latest_item_info), star: slim(j.latest_star_item_info) };
    idb.set('vid:' + k, { ts: Date.now(), d: vidCache[k] });
    return vidCache[k];
  }
  function pickVids(d) {
    if (SITE === 'hh') return d.personal.map(v => Object.assign({}, v, { _star: !!v._spark })).sort((a, b) => vn(b.create_time) - vn(a.create_time)).slice(0, 10).reverse();   // 花火：最新10个视频（左旧右新）
    const starIds = new Set(d.star.map(v => v.item_id));
    let l = VP.src === 'star' ? d.star : (() => { const m = new Map(); for (const v of d.personal.concat(d.star)) m.set(v.item_id, v); return [...m.values()]; })();
    return l.map(v => Object.assign({}, v, { _star: starIds.has(v.item_id) })).sort((a, b) => vn(b.create_time) - vn(a.create_time)).slice(0, 15).reverse();   // 最新15条，左旧右新
  }
  const fmtT = t => { const d = new Date(vn(t) * 1000 + 288e5), z = n => String(n).padStart(2, '0'); return [`${String(d.getUTCFullYear()).slice(2)}/${z(d.getUTCMonth() + 1)}/${z(d.getUTCDate())}`, `${z(d.getUTCHours())}:${z(d.getUTCMinutes())}`]; };
  const esc = t => String(t || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // 星图视频估算价：取达人最低报价（植入/定制里低的那个）
  function vidPrice(v) {
    if (!v._star) return null;
    const au = authors.find(x => String(x.id) === String(popId)) || srcPage.find(x => String(x.id) === String(popId));
    return au && au.low ? { p: au.low[1], tier: au.low[0] } : null;   // 取最低报价，与「客单价（取最低价）」列一致
  }
  // 作品标签：自己给某条视频标「推广的是什么」，存本机
  const VTAG_KEY = 'xtcols_vtags_v1';
  const vtags = (() => { try { return JSON.parse(localStorage.getItem(VTAG_KEY) || '{}'); } catch (e) { return {}; } })();
  const VTAG_AU_KEY = 'xtcols_vtag_author_v1';   // item_id → 达人 id
  const vtagAu = (() => { try { return JSON.parse(localStorage.getItem(VTAG_AU_KEY) || '{}'); } catch (e) { return {}; } })();
  const saveVtags = () => { lsSet(VTAG_KEY, JSON.stringify(vtags)); lsSet(VTAG_AU_KEY, JSON.stringify(vtagAu)); };
  lsLive(VTAG_KEY, () => vtags, () => schedule()); lsLive(VTAG_AU_KEY, () => vtagAu);
  // 以前打的标签没记达人：从本地视频缓存里补上
  setTimeout(async () => {
    const miss = Object.keys(vtags).filter(k => !vtagAu[k]); if (!miss.length) return;
    const all = await idb.prefix('vid:'); let n = 0;   // v3.45：只读视频缓存，不再把整库（含几十 MB 的页缓存）读出来
    for (const [k, v] of all) { if (!String(k).startsWith('vid:') || !v || !v.d) continue; const au = String(k).slice(4).split('|')[0];
      for (const it of (v.d.personal || []).concat(v.d.star || [])) if (vtags[it.item_id] && !vtagAu[it.item_id]) { vtagAu[it.item_id] = au; n++; } }
    if (n) { saveVtags(); schedule(); }
  }, 3000);
  const tagsOfAuthor = id => { const out = []; for (const [k, t] of Object.entries(vtags)) if (String(vtagAu[k]) === String(id) && !out.includes(t)) out.push(t); return out; };
  const tagShort = t => (t ? (t.length > 5 ? t.slice(0, 5) + '…' : t) : '');
  // 从视频标题的 #话题 里自动识别推广的品类：有「品类」话题（如 #面霜）就用品类；只有具体产品话题（如 #珀莱雅红宝石面霜）就取它结尾的品类词；
  // 都没有就用第一个像品牌/产品的话题（如 #华为Mate90）
  const CATS = ['越野跑鞋', '跑鞋', '运动鞋', '板鞋', '徒步鞋', '登山鞋', '蝴蝶鞋', '冲锋衣', '羽绒服', '鹅绒服', '鹅绒', '棉服', '抓绒衣', '夹克', '卫衣', '内衣', '袜子', '帽子', '背包', '帐篷', '睡袋',
    '千元机', '旗舰手机', '折叠屏', '手机', '平板', '笔记本', '电脑', '耳机', '手表', '手环', '相机', '无人机', '扫地机', '洗地机', '吸尘器', '空气净化器', '净水器', '冰箱', '洗衣机', '空调', '电视', '投影仪', '音箱', '眼镜',
    '羊奶粉', '奶粉', '酸奶', '牛奶', '奶酪', '辅食', '米粉', '拉拉裤', '纸尿裤', '湿巾', '奶瓶', '婴儿车', '安全座椅',
    '面霜', '眼霜', '精华液', '精华', '面膜', '乳液', '爽肤水', '化妆水', '洗面奶', '卸妆膏', '卸妆油', '卸妆水', '防晒霜', '防晒', '粉底液', '粉底', '妆前乳', '隔离霜', '粉饼', '散粉', '遮瑕', '眉笔', '睫毛膏', '咖啡机', '气垫', '口红', '唇釉', '眼影', '腮红', '香水', '身体乳', '护手霜',
    '洗发水', '护发素', '发膜', '沐浴露', '沐浴油', '牙膏', '牙刷', '电动牙刷', '漱口水', '洗衣凝珠', '洗衣液', '内衣洗衣液', '洗衣粉', '柔顺剂', '洗洁精', '纸巾',
    '营养包', '维生素', '益生菌', '鱼油', '钙片', '液体钙', '蛋白粉', '花胶', '燕窝', '八珍茶', '花茶', '咖啡', '茶叶', '白酒', '啤酒', '零食', '坚果', '方便面', '螺蛳粉', '调味料',
    '小游戏', '手游', '游戏', '景区', '漂流', '酒店', '民宿', '汽车', '电动车', '新能源车', 'SUV', '保险', '课程', 'APP', 'AI眼镜'].sort((a, b) => b.length - a.length);
  const GENERIC = /品牌|商业|财经|故事|成长|知识|科普|干货|职场|创业|热点|新闻|副业|搞钱|涨知识|户外|徒步|旅行|旅游|攀登|露营|登山|雪山|装备|vlog|测评|推荐|穿搭|好物|日常|生活|记录|宝妈|有娃|带娃|新品|必买|攻略|分享|挑战|计划|扶持|在抖音|top\d+|怎么选|周边游|极限|运动|自由|保养|养生|素颜|精致|母女|妈妈|女性|宝宝|新手|高海拔|川西|秋冬|冬季|夏日|换季|叠穿|值得买|世界|人生|自然|心动|种草|安利|教程|搞笑|剧情|开箱|同款|合集/i;
  // 常见投放品牌/平台：话题里出现就优先认它
  const BRANDS = ['得物', '淘宝', '天猫', '京东', '拼多多', '美团', '饿了么', '抖音商城', '小红书', '闲鱼', '支付宝', '快手', '携程', '飞猪', '去哪儿', '滴滴', '高德', '百度', '千问', '豆包', '元宝', '夸克', '网易', '腾讯', '微信', 'QQ音乐', '酷狗', '喜马拉雅', '番茄小说', '七猫', '红果短剧', '汽水音乐', '剪映', '醒图', '即梦', '可灵', 'Tabbit',
    '华为', '荣耀', '小米', 'OPPO', 'vivo', 'iQOO', '一加', '真我', '苹果', 'iPhone', '三星', '魅族', '大疆', '影石', '追觅', '石头', '科沃斯', '戴森', '美的', '格力', '海尔', '九阳', '苏泊尔', '小熊', '飞利浦', '松下', '索尼',
    '珀莱雅', '欧莱雅', '雅诗兰黛', '兰蔻', '百雀羚', '自然堂', '薇诺娜', '可复美', '可丽金', '完美日记', '花西子', '彩棠', '毛戈平', '润百颜', '夸迪', '丸美', '韩束', '谷雨', '溪木源', '稀物集', '佰草集', '科瑞肤', '修丽可', '赫莲娜', '海蓝之谜', 'SK-II', '资生堂', '娇韵诗', '雪花秀', '后', '理肤泉', '适乐肤', '珂润', '芙丽芳丝',
    '安踏', '李宁', '特步', '361', '鸿星尔克', '匹克', '耐克', 'Nike', '阿迪达斯', 'adidas', 'NewBalance', '彪马', '亚瑟士', '斯凯奇', '迪卡侬', '优衣库', '波司登', '雪中飞', '鸭鸭', '高梵', '伯希和', '凯乐石', '拓路者', '骆驼', '蕉下', '探路者', '北面', '始祖鸟', '萨洛蒙', '比音勒芬', '坦博尔', '中乔体育', 'ECCO', '蕉内', '有棵树',
    '蔚来', '理想', '小鹏', '比亚迪', '特斯拉', '极氪', '问界', '小米汽车', '零跑', '吉利', '长安', '哈弗', '坦克', '五菱', '奇瑞', '领克', '智己', '阿维塔', '岚图', '腾势', '方程豹',
    '伊利', '蒙牛', '飞鹤', '君乐宝', '金领冠', '爱他美', '雀巢', '惠氏', '美赞臣', '能恩', '佳贝艾特', '优博', 'a2', '光明', '简爱', '认养一头牛', '康师傅', '统一', '元气森林', '农夫山泉', '东方树叶', '瑞幸', '星巴克', '库迪', '蜜雪冰城', '喜茶', '霸王茶姬', '茶百道', '古茗', '肯德基', '麦当劳', '必胜客', '三只松鼠', '良品铺子', '百草味', '卫龙', '王小卤', '白象', '五谷磨房', '汤臣倍健', '善存', 'Swisse', '官栈', '燕之屋',
    'Babycare', '帮宝适', '花王', '好奇', '巴拉巴拉', '全棉时代', '蓝月亮', '立白', '超能', '奥妙', '舒肤佳', '云南白药', '高露洁', '佳洁士', '舒克', '参半', 'usmile', '偶爱你', '蔬果园', '清风', '维达', '心相印', '名创优品', '宜家', '林氏家居', '源氏木语', '顾家', '慕思', '喜临门',
    '三国冰河时代', '王者荣耀', '和平精英', '原神', '崩坏', '蛋仔派对', '金铲铲', '第五人格', '无尽冬日', '寻道大千', '向僵尸开炮'].sort((a, b) => b.length - a.length);
  const NOISE = /约会|生日|外景|婚后|孕妇|妆教|水光肌|底妆|手工|diy|拼豆|星座|创作|浪潮|计划|挑战|大赏|扶持|流量|季|节|日记|日常|生活|记录|分享|好物|推荐|测评|穿搭|攻略|教程|vlog|热门|上热门|同款|合集|系列|活动|话题|心情|情感|恋爱|治愈|搞笑|剧情|故事|美食|旅行|旅游|探店|打卡|周末|周边|假期|假日|秋天|冬天|夏天|春天|新年|过年|圣诞|双十一|双11|618|万圣|中秋|国庆/i;
  function brandOf(tags) {
    let best = '', bs = -1e9;
    tags.forEach((t, i) => {
      let sc = 0; const tl = t.toLowerCase();
      const b = BRANDS.find(x => tl.includes(x.toLowerCase()));
      if (b) sc += tl === b.toLowerCase() ? 12 : 8;
      if (tags.some(o => o !== t && o.toLowerCase().startsWith(tl))) sc += 5;   // 同一个词在别的话题里反复出现（品牌名 + 产品）
      if (GENERIC.test(t)) sc -= 10;
      if (NOISE.test(t)) sc -= 8;
      if (STOP.test(t)) sc -= 6;
      if (t.length <= 6) sc += 1;
      sc += i * 0.1;   // 品牌话题常放在后面，同分取后面的
      if (sc > bs) { bs = sc; best = t; }
    });
    return bs > -5 ? best : '';
  }
  function suggestTag(title) {
    const tags = ((title || '').match(/#[^#\s@，,。！!？?]+/g) || []).map(t => t.slice(1).trim()).filter(t => t.length >= 2 && t.length <= 24);
    for (const t of tags) { const c = CATS.find(x => x.toLowerCase() === t.toLowerCase()); if (c) return c; }   // 1. 直接打了品类话题
    const core = t => t.replace(/(推荐|怎么选|测评|分享|种草|开箱|选购|攻略)+$/, '').toLowerCase();
    for (const t of tags) { const c = CATS.find(x => x.toLowerCase() === core(t)); if (c) return c; }
    for (const t of tags) { const c = CATS.find(x => core(t).endsWith(x.toLowerCase())); if (c) return c; }   // 2. 具体产品话题，取结尾品类词
    for (const t of tags) { if (GENERIC.test(t)) continue; const tl = core(t), c = CATS.find(x => x.length >= 2 && tl.includes(x.toLowerCase())); if (!c) continue; const rest = tl.slice(tl.indexOf(c.toLowerCase()) + c.length); if (BRANDS.some(b => tl.includes(b.toLowerCase())) || /^[a-z0-9 .+-]+$/i.test(rest)) return c; }   // 2b. 只认「品牌+品类+型号」这种   // 2b. 产品话题中间带品类词（#追觅洗地机t70ultra → 洗地机）
    const bt = brandOf(tags); if (!bt) return '';
    const b = BRANDS.find(x => bt.toLowerCase().includes(x.toLowerCase()));
    return b || bt;   // 3. 没有品类词：认出品牌就只写品牌名（#库迪火影联名 → 库迪）
  }
  // 花火：照花火 UP 主页原生「最新10个视频趋势」的样子画——蓝色渐变圆头粗柱、数值「1274.6万」、日期「01-25 / 2026」、蓝色虚线均值
  const SW = n => (n >= 1e8 ? (n / 1e8).toFixed(1) + '亿' : n >= 1e4 ? (n / 1e4).toFixed(1) + '万' : String(Math.round(n)));
  function chartSvgHH(list) {
    const m = VP.metric, vals = list.map(v => vn(v[m])), max = Math.max(...vals, 1);
    const nice = (() => { const p = Math.pow(10, Math.floor(Math.log10(max))); for (const f of [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (f * p >= max * 1.08) return f * p; return 10 * p; })();
    const Wd = 820, Ht = chartH, L = 70, R = 78, T = 34, B = 62, cw = (Wd - L - R) / Math.max(list.length, 1), ph = Ht - T - B;
    const yy = v => T + ph - (v / nice) * ph, avg = vals.reduce((a, b) => a + b, 0) / Math.max(vals.length, 1);
    let g = '<defs><linearGradient id="hhg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5cb8ff"/><stop offset="1" stop-color="#0b84f3"/></linearGradient><linearGradient id="hhg2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2f9bff"/><stop offset="1" stop-color="#0060d6"/></linearGradient><linearGradient id="hhr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff8fab"/><stop offset="1" stop-color="#f5487f"/></linearGradient><linearGradient id="hhr2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff5d86"/><stop offset="1" stop-color="#e0245e"/></linearGradient></defs>';
    for (let i = 0; i <= 6; i++) { const v = nice * i / 6, y = yy(v); g += `<line x1="${L}" x2="${Wd - R}" y1="${y}" y2="${y}" stroke="${i ? '#f2f3f5' : '#c9cdd4'}"/><text x="${L - 8}" y="${y + 4}" text-anchor="end" fill="#86909c" font-size="11">${i ? SW(v).replace(/^(\d+)(万|亿)$/, '$1.0$2') : '0'}</text>`; }
    list.forEach((v, i) => {
      const x = L + i * cw + cw / 2, bw = Math.min(26, cw * 0.36), y = yy(vals[i]), h = Math.max(T + ph - y, 1), d = new Date(vn(v.create_time) * 1000 + 288e5), z = n => String(n).padStart(2, '0');
      g += `<g class="xtc-bar hh${v._star ? ' st' : ''}" data-i="${i}"><rect x="${x - cw / 2}" y="${T}" width="${cw}" height="${ph}" fill="transparent"/><path d="M${x - bw / 2},${T + ph}V${y + Math.min(bw / 2, h)}a${bw / 2},${Math.min(bw / 2, h)} 0 0 1 ${bw},0V${T + ph}Z" fill="url(#${v._star ? 'hhr' : 'hhg'})"/>
        <text x="${x}" y="${y - 7}" text-anchor="middle" fill="#4e5969" font-size="11.5">${SW(vals[i])}</text>${paidGuess(v) ? `<text class="tl" x="${x}" y="${y - 20}" text-anchor="middle" fill="#d46b08" font-size="11" font-weight="700">投流?</text>` : ''}${(pr => pr ? `<text class="pr" x="${x}" y="16" text-anchor="middle" fill="#fe2c55" font-size="11" font-weight="700">¥${S(pr.p)}</text>` : '')(vidPrice(v))}
        <text x="${x}" y="${Ht - B + 16}" text-anchor="middle" fill="#86909c" font-size="11">${z(d.getUTCMonth() + 1)}-${z(d.getUTCDate())}</text><text x="${x}" y="${Ht - B + 30}" text-anchor="middle" fill="#86909c" font-size="11">${d.getUTCFullYear()}</text><text class="tg" data-i="${i}" x="${x}" y="${Ht - B + 47}" text-anchor="middle" fill="#3370ff" font-size="10.5" font-weight="600">${esc(tagShort(vtags[v.item_id]))}</text></g>`;
    });
    if (list.some(v => vidPrice(v))) g += `<text x="${L - 8}" y="16" text-anchor="end" fill="#fe2c55" font-size="11">估算价</text>`;
    if (list.some(v => v._star)) g += `<rect x="${Wd - R + 6}" y="7" width="10" height="10" rx="2" fill="#f5487f"/><text x="${Wd - R + 20}" y="16" fill="#86909c" font-size="11">商业稿件</text>`;
    const ay = yy(avg);
    g += `<line x1="${L}" x2="${Wd - R}" y1="${ay}" y2="${ay}" stroke="#1e88f5" stroke-dasharray="4 3"/><text x="${Wd - R + 6}" y="${ay + 4}" fill="#4e5969" font-size="12">${SW(avg)}</text>`;
    return { svg: `<svg viewBox="0 0 ${Wd} ${Ht}" width="100%" style="display:block">${g}</svg>`, vals, avg };
  }
  function chartSvg(list) {
    if (SITE === 'hh') return chartSvgHH(list);
    const m = VP.metric, vals = list.map(v => vn(v[m])), max = Math.max(...vals, 1);
    const nice = (() => { const p = Math.pow(10, Math.floor(Math.log10(max))); for (const f of [1, 2, 2.5, 4, 5, 8, 10]) if (f * p >= max) return f * p; return 10 * p; })();
    const Wd = 820, Ht = chartH, L = 58, R = 74, T = 34, B = 58, cw = (Wd - L - R) / Math.max(list.length, 1), ph = Ht - T - B;
    const yy = v => T + ph - (v / nice) * ph, avg = vals.reduce((a, b) => a + b, 0) / Math.max(vals.length, 1);
    let g = '';
    for (let i = 0; i <= 4; i++) { const v = nice * i / 4, y = yy(v); g += `<line x1="${L}" x2="${Wd - R}" y1="${y}" y2="${y}" stroke="#eef0f2"/><text x="${L - 8}" y="${y + 4}" text-anchor="end" fill="#8f959e" font-size="11">${S(v)}</text>`; }
    list.forEach((v, i) => {
      const x = L + i * cw + cw / 2, bw = Math.min(14, cw * 0.45), y = yy(vals[i]), [d1, d2] = fmtT(v.create_time);
      g += `<g class="xtc-bar${v._star ? '' : ' ns'}" data-i="${i}"><rect x="${x - cw / 2}" y="${T}" width="${cw}" height="${ph}" fill="transparent"/><rect x="${x - bw / 2}" y="${y}" width="${bw}" height="${Math.max(T + ph - y, 1)}" fill="${v._star ? '#f5487f' : '#5b8ff9'}" rx="1"/>
        <text x="${x}" y="${y - 5}" text-anchor="middle" fill="#646a73" font-size="11">${S(vals[i])}</text>${(pr => pr ? `<text class="pr" x="${x}" y="16" text-anchor="middle" fill="#fe2c55" font-size="11" font-weight="700">¥${S(pr.p)}</text>` : '')(vidPrice(v))}
        <text x="${x}" y="${Ht - B + 16}" text-anchor="middle" fill="#8f959e" font-size="10">${d1}</text><text x="${x}" y="${Ht - B + 29}" text-anchor="middle" fill="#8f959e" font-size="10">${d2}</text><text class="tg" data-i="${i}" x="${x}" y="${Ht - B + 45}" text-anchor="middle" fill="#3370ff" font-size="10.5" font-weight="600">${esc(tagShort(vtags[v.item_id]))}</text></g>`;
    });
    if (list.some(v => vidPrice(v))) g += `<text x="${L - 8}" y="16" text-anchor="end" fill="#fe2c55" font-size="11">估算价</text>`;   // 顶部一行：每条星图视频的估算价
    const ay = yy(avg);
    g += `<line x1="${L}" x2="${Wd - R}" y1="${ay}" y2="${ay}" stroke="#f5487f" stroke-dasharray="3 3"/><text x="${Wd - R + 4}" y="${ay + 4}" fill="#f5487f" font-size="11">均值${S(avg)}</text>`;
    return { svg: `<svg viewBox="0 0 ${Wd} ${Ht}" width="100%" style="display:block">${g}</svg>`, vals, avg };
  }
  let chartH = 360, lastPop = null, tipHideT = null, barSwT = null, popTagDirty = false;   // 图表高度（viewBox 单位）：屏幕放不下时压矮柱状图，文字不缩放
  function popRender(state, list) {
    lastPopState = state;
    lastPop = [state, list];
    if (!popEl) return;
    const mName = METRICS.find(x => x[0] === VP.metric)[1].replace('量', '');
    let body;
    if (state === 'home') body = homeHtml(list);
    else if (state === 'loading') body = '<div class="xtc-pempty">加载中…</div>';
    else if (state === 'err') body = '<div class="xtc-pempty">加载失败（可能达人资料查看次数已用完）</div>';
    else if (!list.length) body = '<div class="xtc-pempty">没有符合条件的视频</div>';
    else {
      const c = chartSvg(list);
      body = SITE === 'hh' ? `${c.svg}<div class="xtc-ptip hh"></div>` : `<div class="xtc-psum"><b>结果概览</b>　最新${list.length}个视频中最低${mName}量 <b>${S(Math.min(...c.vals))}</b>　最高${mName}量 <b>${S(Math.max(...c.vals))}</b>　${mName}量均值为 <b>${S(c.avg)}</b></div>
        <div class="xtc-pylab">${mName}量${VP.src !== 'star' ? '<span class="xtc-lg"><i style="background:#f5487f"></i>星图视频<i style="background:#5b8ff9"></i>非星图视频</span>' : ''}</div>${c.svg}<div class="xtc-ptip"></div>`;
    }
    vpHide(); if (vpEl) vpEl.remove(); vpEl = null;
    if (!METRICS.some(x => x[0] === VP.metric)) VP.metric = 'play';
    popEl.innerHTML = `<div class="xtc-phd"><b>${SITE === 'hh' ? (VP.src === 'home' ? 'B站个人主页 · 最新投稿' : '最新10个视频趋势') : '最新15个视频表现柱状图'}</b><span class="xtc-popt">${SITE === 'hh' && VP.src !== 'home' ? `<span class="xtc-hhseg">${METRICS.map(([k, t]) => `<span data-m="${k}" class="${VP.metric === k ? 'on' : ''}">${t}</span>`).join('')}</span>` : ''}
        <label title="悬停柱子自动播放时是否静音"><input type="checkbox" id="xtc-vmute" ${localStorage.getItem('xtc_vmute') === '1' ? 'checked' : ''}> 预览静音</label>
        ${SITE === 'hh' ? `<span class="xtc-seg" title="在卡片上点鼠标右键可切换"><i class="ind"></i>${SRCS.map(([k, t]) => `<span data-s="${k}" class="${VP.src === k ? 'on' : ''}">${t}</span>`).join('')}</span>` : `<label><input type="checkbox" data-o="assign" ${VP.assign ? 'checked' : ''}> 只看指派</label>
        <label title="勾选后播放量不含投放加热带来的流量"><input type="checkbox" data-o="noAd" ${VP.noAd ? 'checked' : ''}> 排除营销流量</label>
        <span class="xtc-seg" title="在卡片上点鼠标右键可切换"><i class="ind"></i>${SRCS.map(([k, t]) => `<span data-s="${k}" class="${VP.src === k ? 'on' : ''}">${t}</span>`).join('')}</span>`}</span></div>
      ${SITE === 'hh' ? '' : `<div class="xtc-pmet">${METRICS.map(([k, t]) => `<span data-m="${k}" class="${VP.metric === k ? 'on' : ''}">${t}</span>`).join('')}</div>`}<div class="xtc-pbody">${body}</div>`;
    popEl.querySelectorAll('[data-m]').forEach(e => e.onclick = () => { VP.metric = e.dataset.m; popRender(state, list); });
    popEl.querySelectorAll('[data-s]').forEach(e => e.onclick = () => switchSrc(e.dataset.s));
    segInd(false);
    popEl.querySelectorAll('[data-o]').forEach(e => e.onchange = () => { VP[e.dataset.o] = e.checked; localStorage.setItem(e.dataset.o === 'assign' ? 'xtc_vassign' : 'xtc_vnoad', e.checked ? '1' : '0'); popLoad(popId); });
    popEl.querySelector('#xtc-vmute').onchange = e => { localStorage.setItem('xtc_vmute', e.target.checked ? '1' : '0'); if (vpEl) vpEl.querySelector('video').muted = e.target.checked; };
    const tip = popEl.querySelector('.xtc-ptip');
    // 鼠标移进黑窗：黑窗、视频、柱子选中都保持；输入框有焦点时不收起
    const tipHideSoon = () => { clearTimeout(tipHideT); tipHideT = setTimeout(() => { if (keepOpen()) return; const inp = tip && tip.querySelector('input'); if (inp && document.activeElement === inp) return; if (tip) { tip.style.display = 'none'; tip.dataset.i = ''; } }, 450); };
    if (tip) {
      tip.onmouseenter = () => { clearTimeout(barSwT); clearTimeout(tipHideT); clearTimeout(vpHideT); clearTimeout(vpT); };
      tip.onmouseleave = () => { const inp = tip.querySelector('input'); if (!(inp && document.activeElement === inp)) vpHideSoon(); };
      tip.addEventListener('focusout', () => { if (!tip.matches(':hover')) vpHideSoon(); });
    }
    if (state === 'home') {   // 个人主页：点卡片去 B 站看（不悬停播放）；网格里往下滑自动加载更多投稿
      const hg = popEl.querySelector('.xtc-home .hg'), mid = popId;
      if (hg) {
        hg.onclick = e => { const c = e.target.closest('.xtc-hv'); if (c && MOB && !(c.classList.contains('on') && vpOpen())) { hg.querySelectorAll('.xtc-hv.on').forEach(x => x.classList.remove('on')); c.classList.add('on'); vpShow(list.vids[+c.dataset.i], c); return; } if (c) PW.open(`https://www.bilibili.com/video/${list.vids[+c.dataset.i].item_id}`, '_blank'); };
        let hovT = null, curC = null;   // 悬停久一点（0.7 秒）再出视频小窗，滚动/划过时不乱弹
        hg.onmouseover = e => {
          if (MOB) return;
          const c = e.target.closest('.xtc-hv'); if (!c || c === curC) return;
          curC = c; clearTimeout(hovT); clearTimeout(vpHideT);
          hovT = setTimeout(() => { if (curC !== c || !c.isConnected) return; hg.querySelectorAll('.xtc-hv.on').forEach(x => x.classList.remove('on')); c.classList.add('on'); vpShow(list.vids[+c.dataset.i], c); }, 700);
        };
        hg.onmouseout = e => {
          if (MOB) return;
          const c = e.target.closest('.xtc-hv'); if (!c || c.contains(e.relatedTarget)) return;
          if (curC === c) curC = null; clearTimeout(hovT); c.classList.remove('on'); if (!keepOpen()) vpHideSoon();
        };
        const more = async () => {
          if (hg.scrollTop + hg.clientHeight < hg.scrollHeight - 160) return;
          const tip = hg.querySelector('.hmore'), n0 = list.vids.length; if (!list.more || list.busy) return;
          tip.textContent = '加载中…';
          try { await hhHomeMore(mid); } catch (e) { tip.textContent = '加载失败，往下滑重试'; return; }
          if (popId !== mid || !hg.isConnected) return;
          tip.insertAdjacentHTML('beforebegin', homeCards(list.vids, n0, list.biz, list.inf, list));
          tip.textContent = list.more ? '往下滑加载更多…' : '没有更多投稿了';
        };
        hg.addEventListener('scroll', more, { passive: true });
      }
    }
    popEl.querySelectorAll('.xtc-bar').forEach(b => {
      const v = list[+b.dataset.i];
      b.onmouseenter = () => {
        clearTimeout(barSwT);
        if (tip.style.display === 'block' && tip.dataset.i !== b.dataset.i) { barSwT = setTimeout(() => b.onmouseenter2(), 220); return; }
        b.onmouseenter2();
      };
      b.onmouseenter2 = () => {
        b._selT = Date.now();
        if (!typingInPop()) markBar(b);
        if (typingInPop()) return;   // 正在打标签：鼠标划过别的柱子不切换
        clearTimeout(tipHideT); vpShow(v, b);
        if (tip.dataset.i === b.dataset.i && tip.style.display === 'block') return;
        const inp0 = tip.querySelector('input'); if (inp0 && document.activeElement === inp0) inp0.blur();
        tip.dataset.i = b.dataset.i;
        const sug = suggestTag(v.item_title || v.title);
        const ttl = (v.item_title || v.title || '').slice(0, 80);
        const hhHead = SITE === 'hh' ? `<div class="hc">${v.cover ? `<div class="cv" style="background-image:url('${esc(v.cover)}')"></div>` : ''}<div class="ci"><div class="ct" title="${esc(v.item_title || '')}">${esc(v.item_title || '（无标题）')}</div><div class="cp">播放量：<b>${SW(vn(v.play))}</b></div>${(w => w ? `<div class="cp tl">${esc(w)}</div>` : '')(paidGuess(v))}<div class="cf">${hhTagHtml(hhTagCache[v.item_id])}</div></div></div>` : '';
        tip.innerHTML = hhHead + (SITE === 'hh' ? '<div class="t" style="display:none">' : '<div class="t">') + `${ttl ? String(ttl).split(/(#[^#\s@，,。！!？?]+)/).map((x, i) => i % 2 ? `<span class="ht" data-w="${esc(x.slice(1))}">${esc(x)}</span>` : esc(x)).join('') : '（这条视频没有文字标题）'}</div>
          <div class="tgrow"><input placeholder="${esc(sug || '输入标签')}" maxlength="30" value="${esc(vtags[v.item_id] || '')}"><button>保存</button></div>
          <div class="xtc-sub ok">${sug ? '不填直接保存＝用灰色识别词 · ' : ''}回车保存 · 清空已有标签再保存＝删除</div>`;
        if (SITE === 'hh' && !Array.isArray(hhTagCache[v.item_id])) { const bi = b.dataset.i; hhTags(v.item_id).then(t => { const cf = tip.dataset.i === bi && tip.querySelector('.cf'); if (cf) cf.innerHTML = hhTagHtml(t); }); }
        const inp = tip.querySelector('input'), ok = tip.querySelector('.ok');
        const save = () => {
          let t = inp.value.trim(); if (!t && !vtags[v.item_id] && sug) { t = sug; inp.value = t; }   // 没填就用识别出的词
          if (t) { vtags[v.item_id] = t; vtagAu[v.item_id] = popId; } else { delete vtags[v.item_id]; delete vtagAu[v.item_id]; } saveVtags(); popTagDirty = true;
          const tg = popEl.querySelector(`text.tg[data-i="${b.dataset.i}"]`); if (tg) tg.textContent = tagShort(t);
          ok.textContent = t ? `已保存标签「${t}」` : '已删除标签'; ok.style.color = '#7ee2a8';
          popPinned = true; inp.blur(); const btn = tip.querySelector('button'); if (btn) btn.blur();   // 保存后退出输入状态（回车和点保存一样）
        };
        tip.querySelector('button').onclick = e => { e.stopPropagation(); save(); };
        tip.querySelectorAll('.ht').forEach(h => h.onclick = e => { e.stopPropagation(); inp.value = h.dataset.w; inp.focus(); inp.select(); });
        const cfEl = tip.querySelector('.cf'); if (cfEl) cfEl.onclick = e => { const sp = e.target.closest('span'); if (!sp) return; e.stopPropagation(); inp.value = sp.textContent; inp.focus(); inp.select(); };   // 花火：点稿件标签填进输入框（标签是异步补的，用委托）
        inp.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); save(); } };   // 输入法选词时的回车不算
        inp.onclick = e => e.stopPropagation();
        tip.style.display = 'block';
        if (MOB) { tip.style.left = tip.style.top = ''; setTimeout(() => tip.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 50); }
        // 黑窗固定在这根柱子旁：默认放在图表下方；弹窗在达人行上方或屏幕底放不下时，放到图表上方
        const r = popEl.getBoundingClientRect(), k = r.width / popEl.offsetWidth || 1, sv = popEl.querySelector('svg').getBoundingClientRect(), c = b.querySelector('rect:nth-child(2), path').getBoundingClientRect();
        const row = popAnchor && popAnchor.getBoundingClientRect(), th = tip.offsetHeight * k;
        const downOk = sv.bottom + 6 + th <= innerHeight - 8 && !(row && r.bottom <= row.top + 2);
        tip.style.left = Math.max(4, Math.min((c.left + c.width / 2 - r.left) / k - tip.offsetWidth / 2, popEl.offsetWidth - tip.offsetWidth - 4)) + 'px';
        tip.style.top = (downOk ? (sv.bottom - r.top) / k + 2 : Math.max((4 - r.top) / k, (sv.top - r.top) / k - tip.offsetHeight - 2)) + 'px';   // 统一位置：图表下方（放不下放图表上方），左右对准柱子
      };
      b.onmouseleave = () => { clearTimeout(barSwT); if (keepOpen()) return; vpHideSoon(); };
      b.onclick = () => { if (MOB && (Date.now() - (b._selT || 0) < 700 || !b.classList.contains('on') || !vpOpen())) { if (!b.classList.contains('on') || !vpOpen()) b.onmouseenter2(); return; } PW.open(SITE === 'hh' ? `https://www.bilibili.com/video/${v.item_id}` : `https://www.douyin.com/video/${v.item_id}`, '_blank'); };
    });
    popPlace();
    if (pendSw && state !== 'loading') { const x = pendSw; pendSw = null; animSw(x.prev, x.dir); }
  }
  // 弹窗放在名字右侧（盖住「· 月入」），和名字那一行垂直居中；不缩放，太高就压矮柱状图（最低 150）
  function popPlace() {
    if (!popEl || !popAnchor) return;
    if (MOB) { popEl.style.cssText += ';left:0;right:0;top:auto;bottom:0;width:auto'; if (!popEl.querySelector('.xtc-mx-close')) popEl.querySelector('.xtc-phd') && popEl.querySelector('.xtc-phd').insertAdjacentHTML('afterbegin', '<a class="xtc-mx-close">×</a>'); const c = popEl.querySelector('.xtc-mx-close'); if (c) c.onclick = mobClose;
      const hg = popEl.querySelector('.xtc-home .hg'); if (hg) { const pr = popEl.getBoundingClientRect(), top = hg.getBoundingClientRect().top - pr.top + popEl.scrollTop; hg.style.setProperty('max-height', Math.max(200, popEl.clientHeight - top - 20) + 'px', 'important'); }   // 两页同高：网格填满卡片
      return; }
    popEl.style.width = ''; popEl.style.transform = '';
    const n = popAnchor.getBoundingClientRect(), dot = popAnchor.parentElement && popAnchor.parentElement.querySelector('.xtc-dot');
    const x = (dot ? dot.getBoundingClientRect().right : n.right) + 4;   // 从「·」后面开始，盖住「月入」
    if (x + popEl.offsetWidth > innerWidth - 8) popEl.style.width = Math.max(600, innerWidth - 8 - x) + 'px';
    const h = popEl.offsetHeight, room = innerHeight - 16;
    if (h > room + 1) {
      const svg = popEl.querySelector('svg');
      if (svg && chartH > 150) {
        const per = svg.getBoundingClientRect().height / chartH;
        const nh = Math.max(150, Math.floor(chartH - (h - room) / per) - 2);
        if (nh < chartH - 1) { chartH = nh; popRender(lastPop[0], lastPop[1]); return; }
      }
    }
    const y = Math.max(8, Math.min((n.top + n.bottom) / 2 - h / 2, innerHeight - h - 8));
    popEl.style.left = x + 'px'; popEl.style.top = y + 'px';
  }
  async function popLoad(id) {
    if (SITE === 'hh' && VP.src === 'home') {
      if (homeCache[id] && !(homeCache[id] instanceof Promise)) { popRender('home', homeCache[id]); return; }
      popRender('loading', []);
      try { const d = await hhHome(id); if (popId === id && VP.src === 'home') popRender('home', d); } catch (e) { if (popId === id && VP.src === 'home') popRender('err', []); }
      return;
    }
    const k = vidKey(id);
    if (vidCache[k]) { const l = pickVids(vidCache[k]); popRender('ok', l); prefetchUrls(l); return; }
    popRender('loading', []);
    try { const d = await loadVids(id); if (popId === id) { const l = pickVids(d); popRender('ok', l); prefetchUrls(l); } }
    catch (e) { if (popId === id) popRender('err', []); }
  }
  // 分段控件的滑块：移到当前选项（anim=true 时从旧位置滑过去）
  let segPrev = null;
  function segInd(anim) {
    const seg = popEl && popEl.querySelector('.xtc-seg'); if (!seg) return;
    const on = seg.querySelector('span.on'), ind = seg.querySelector('.ind'); if (!on || !ind) return;
    const to = { left: on.offsetLeft, width: on.offsetWidth };
    ind.style.left = to.left + 'px'; ind.style.width = to.width + 'px';
    if (anim && segPrev) ind.animate([{ left: segPrev.left + 'px', width: segPrev.width + 'px' }, { left: to.left + 'px', width: to.width + 'px' }], { duration: 320, easing: 'cubic-bezier(.3,1.3,.5,1)' });
    segPrev = to;
  }
  // 切换「全部 / 星图视频」：滑块滑动 + 图表左右滑入 + 柱子从底部依次长出
  let srcBusy = 0, pendSw = null, lastPopState = '';
  function animSw(prev, dir) {
    if (!popEl) return; segPrev = prev; segInd(true);
    const body = popEl.querySelector('.xtc-pbody');
    if (body) body.animate([{ transform: `translateX(${dir * 60}px)`, opacity: 0 }, { transform: 'translateX(0)', opacity: 1 }], { duration: 360, easing: 'cubic-bezier(.2,.9,.25,1)' });
    popEl.querySelectorAll('.xtc-bar rect:nth-child(2), .xtc-bar path').forEach((r, i) => {
      r.style.transformBox = 'fill-box'; r.style.transformOrigin = '50% 100%';
      r.animate([{ transform: 'scaleY(0)' }, { transform: 'scaleY(1)' }], { duration: 420, delay: 60 + i * 18, easing: 'cubic-bezier(.2,1.2,.4,1)', fill: 'backwards' });
    });
  }
  function switchSrc(src) {
    if (!popEl || src === VP.src) return;
    const dir = SRCS.findIndex(x => x[0] === src) > SRCS.findIndex(x => x[0] === VP.src) ? 1 : -1;
    if (!MOB) popEl.style.minHeight = Math.max(popEl.offsetHeight, parseFloat(popEl.style.minHeight) || 0) + 'px';   // 切页时卡片高度不缩：不然位置重排，鼠标落到卡片外面卡片就收起了
    VP.src = src; srcBusy = Date.now();
    const prev = segPrev; pendSw = { prev, dir }; popLoad(popId);
    if (pendSw && lastPopState !== 'loading') { pendSw = null; animSw(prev, dir); }   // 数据已在缓存：立刻播动画；还在加载就等 popRender 出最终画面再播
  }

  function popShow(a) {
    if (typingInPop()) return;   // 正在打标签：鼠标划过别的达人不换卡片
    popPinned = false;
    menuClose();   // 卡片出现时收起右键菜单
    const id = a.dataset.id; clearTimeout(popHideT);
    if (popId === id && popEl) return;
    if (popEl) popEl.style.minHeight = '';
    popId = id; popAnchor = a; dimRows(a); loadMcnOne(id); VP.src = SRCS[0][0]; if (SITE === 'hh') loadVids(id).catch(() => {}); chartH = SITE === 'hh' ? (MOB ? 780 : 475) : 360; segPrev = null;   // 每个新弹窗默认「全部」，不沿用上一个的选择
    if (!popEl) { popEl = document.createElement('div'); popEl.id = 'xtc-pop'; document.body.appendChild(popEl);
      popEl.onmouseenter = () => { clearTimeout(popHideT); popPinned = false; }; popEl.onmouseleave = MOB ? null : popHide;
      if (MOB) { const bk = document.createElement('div'); bk.id = 'xtc-mbk'; bk.onclick = mobClose; document.body.appendChild(bk);
        const el = popEl; el.classList.add('xtc-off'); requestAnimationFrame(() => requestAnimationFrame(() => { el.classList.remove('xtc-off'); bk.classList.add('on'); }));   // 从底部滑上来
        mobDrag(el); }
      popEl.addEventListener('focusout', () => setTimeout(() => { if (popEl && !popEl.matches(':hover') && !keepOpen() && !(vpEl && vpEl.matches(':hover'))) popHide(); }, 0));
      if (MOB) {   // 手机：卡片上左右划切换「个人主页 / 全部」
        let x0 = null, y0 = 0;
        popEl.addEventListener('touchstart', e => { if (e.target.closest('input,textarea,.ctl')) { x0 = null; return; } x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
        popEl.addEventListener('touchend', e => { if (x0 == null) return; const t = e.changedTouches[0], dx = t.clientX - x0, dy = t.clientY - y0; x0 = null;
          if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.6) { const i = SRCS.findIndex(x => x[0] === VP.src), j = i + (dx < 0 ? 1 : -1); if (j >= 0 && j < SRCS.length) switchSrc(SRCS[j][0]); } }, { passive: true });
      }
      popEl.addEventListener('contextmenu', e => { if (e.target.closest('.xtc-ptip')) return; e.preventDefault(); if (Date.now() - srcBusy < 300) return; switchSrc(SRCS[(SRCS.findIndex(x => x[0] === VP.src) + 1) % SRCS.length][0]); }); }   // 卡片上点右键：在「全部 / 星图视频」之间切换
    popLoad(id);
  }
  // 悬停柱子自动播放：ggeneric/get_video_info 给出可直接播放的 play_url
  const playCache = {}, playTs = {};   // 播放地址带签名会过期：超过 50 分钟重新取；取不到的不缓存
  let vpEl = null, vpT = null, vpKey = null;
  async function prefetchUrls(list) { for (const v of list.slice(-3).reverse()) { if (!popEl) return; await playUrl(v); } }   // 从最新的开始，挨个取，不并发
  async function playUrl(v) {
    if (!v.video_id) return '';
    if (v.video_id in playCache && Date.now() - (playTs[v.video_id] || 0) > 50 * 6e4) delete playCache[v.video_id];
    if (!(v.video_id in playCache)) playTs[v.video_id] = Date.now();
    if (SITE === 'hh' && !(v.video_id in playCache)) playCache[v.video_id] = hhPlayUrl(v.video_id).catch(() => { delete playCache[v.video_id]; return ''; });
    if (!(v.video_id in playCache)) playCache[v.video_id] = getJson(`/gw/api/ggeneric/get_video_info?video_id=${v.video_id}`).then(j => j.play_url || '').catch(() => { delete playCache[v.video_id]; return ''; });
    const u = await playCache[v.video_id]; if (!u && playCache[v.video_id]) delete playCache[v.video_id]; return u;
  }
  // 小窗默认在弹窗右侧（放不下放左侧），竖直方向对准柱子
  let VW = 360, VH = 640;   // 按窗口高度取尽量大：最高 720，留 16px 边
  const vpSize = () => { VH = Math.max(300, Math.min(720, innerHeight - 16)); VW = Math.round(VH * 9 / 16); const vid = vpEl.querySelector('video'); vpEl.style.width = vid.style.width = VW + 'px'; vid.style.height = VH + 'px'; };
  let vpBar = null, vpAnim = null;
  function vpPlace(barEl) {
    if (MOB) {
      VW = innerWidth - 16; VH = Math.round(Math.min(innerHeight * 0.42, SITE === 'hh' ? VW * 9 / 16 + 60 : VW * 16 / 9));
      const vid = vpEl.querySelector('video'); vpEl.style.width = vid.style.width = VW + 'px'; vid.style.height = VH + 'px';
      vpEl.style.left = '8px'; vpEl.style.top = '8px';
      return { x: 8, y: 8, col: (barEl.querySelector('rect:nth-child(2), path, .cv') || barEl).getBoundingClientRect() };
    }
    vpSize();
    const pr = popEl.getBoundingClientRect(), col = (barEl.querySelector('rect:nth-child(2), path, .cv') || barEl).getBoundingClientRect();
    let x = pr.right + 12;
    if (x + VW > innerWidth - 8) { const lx = pr.left - VW - 12, nameR = popAnchor ? (popAnchor.closest('td') || popAnchor).getBoundingClientRect().right : 0; x = lx >= 8 && lx >= nameR + 4 ? lx : innerWidth - VW - 8; }
    const y = Math.min(Math.max(8, (col.top + col.bottom) / 2 - VH / 2), innerHeight - VH - 8);
    vpEl.style.left = x + 'px'; vpEl.style.top = y + 'px';
    return { x, y, col };
  }
  // 选中的柱子高亮，其余变淡
  function markBar(barEl) {
    if (!popEl) return; const svg = popEl.querySelector('svg'); if (!svg) return;
    if (!barEl) { const t = popEl.querySelector('.xtc-ptip'); if (t && !keepOpen()) { t.style.display = 'none'; t.dataset.i = ''; } }
    svg.querySelectorAll('.xtc-bar.on').forEach(g => g.classList.remove('on'));
    if (barEl) { barEl.classList.add('on'); svg.classList.add('sel'); } else svg.classList.remove('sel');
  }
  // 从柱子顶端飞出来：先缩在柱子上，再弹性放大到位（非线性，带一点回弹）
  function flyFrom(pos) {
    const c = pos.col, sx = c.width / VW, sy = Math.max(c.height, 12) / VH;
    const dx = c.left - pos.x, dy = c.top - pos.y;
    if (vpAnim) vpAnim.cancel();
    vpAnim = vpEl.animate([
      { transform: `translate(${dx}px,${dy}px) scale(${sx},${sy})`, opacity: 0.2, borderRadius: '2px' },
      { opacity: 1, offset: 0.35 },
      { transform: 'translate(0,0) scale(1,1)', opacity: 1, borderRadius: '10px' },
    ], { duration: 520, easing: 'cubic-bezier(.2,1.25,.35,1)' });
  }
  function flyBack(done) {
    const c = vpBar && popEl && popEl.contains(vpBar) ? (vpBar.querySelector('rect:nth-child(2), path, .cv') || vpBar).getBoundingClientRect() : null;
    if (!c || !vpEl) { done(); return; }
    const r = vpEl.getBoundingClientRect();
    if (vpAnim) vpAnim.cancel();
    vpAnim = vpEl.animate([
      { transform: 'translate(0,0) scale(1,1)', opacity: 1 },
      { transform: `translate(${c.left - r.left}px,${c.top - r.top}px) scale(${c.width / VW},${Math.max(c.height, 12) / VH})`, opacity: 0 },
    ], { duration: 260, easing: 'cubic-bezier(.55,0,.75,.2)' });
    vpAnim.onfinish = done;
  }
  let vpHideT = null;
  function vpShow(v, barEl) {
    clearTimeout(vpT); clearTimeout(vpHideT); const key = v.item_id;
    if (vpKey === key && vpEl && vpEl.style.display === 'block') return;
    vpT = setTimeout(async () => {
      vpKey = key; vpBar = barEl;
      if (!vpEl || !document.body.contains(vpEl)) {
        vpEl = document.createElement('div'); vpEl.id = 'xtc-vprev';
        vpEl.innerHTML = '<video playsinline loop preload="auto" disablepictureinpicture></video><div class="msg"></div><div class="ctl"><div class="row"><span class="tm">0:00 / 0:00</span><span class="vol">🔊</span></div><div class="hit"><div class="trk"><div class="bf"></div><div class="pl"></div><div class="th"></div></div></div></div>';
        vpEl.onmouseenter = () => { clearTimeout(vpHideT); clearTimeout(vpT); clearTimeout(popHideT); };
        vpEl.onmouseleave = e => { vpHideSoon(); if (!popEl || !popEl.contains(e.relatedTarget)) popHide(); };
        bindCtl(vpEl);
        if (MOB) {   // 手机：在画面上往下划（或往上划）把视频小窗缩回；底部进度条区域不算
          let y0 = null, dy = 0;
          vpEl.addEventListener('touchstart', e => { if (e.target.closest('.ctl')) { y0 = null; return; } y0 = e.touches[0].clientY; dy = 0; }, { passive: true });
          vpEl.addEventListener('touchmove', e => { if (y0 == null) return; dy = e.touches[0].clientY - y0; }, { passive: true });   // 不跟手，只记位移
          vpEl.addEventListener('touchend', () => { if (y0 == null) return; y0 = null; if (Math.abs(dy) > 60) vpHide(true); });   // 划够距离就和点别处收起一样飞回柱子/投稿
          vpEl.insertAdjacentHTML('beforeend', '<div class="mhint">↕ 上下划动缩回</div>');
        }
        vpEl.querySelector('video').addEventListener('click', e => { const v = e.currentTarget; e.preventDefault(); v.paused ? v.play() : v.pause(); });   // 点画面暂停/继续；底部控制条区域不管
        document.body.appendChild(vpEl);   // 挂在页面上：弹窗缩放时视频不跟着变形
      }
      const vid = vpEl.querySelector('video'), msg = vpEl.querySelector('.msg');
      if (!popEl || !popEl.contains(barEl)) return;   // 卡片已关或已换达人
      vpEl.style.display = 'block'; markBar(barEl); flyFrom(vpPlace(barEl));
      msg.textContent = '视频加载中…'; msg.style.display = 'flex'; vid.removeAttribute('src'); vid.load();
      const u = await playUrl(v);
      if (vpKey !== key || !vpEl) return;
      if (!u) { msg.textContent = '取不到播放地址'; return; }
      vid.src = u; vid.muted = localStorage.getItem('xtc_vmute') === '1';   // v1207 起不走本机代理转码，直接播原地址
      vid.onplaying = () => { msg.style.display = 'none'; };
      try { await vid.play(); } catch (e) { if (!e || e.name !== 'NotAllowedError') return;   /* 换成本地数据时打断的播放不算被拦 */ vid.muted = true; autoMuted = true; vid.play().catch(() => { msg.textContent = '浏览器拦截了自动播放'; }); }
    }, 120);
  }
  let autoMuted = false;   // 浏览器不允许有声自动播放时临时静音；页面上任意一次点击/按键后恢复声音
  // ---------- 自制播放控制条 ----------
  const fmtS = x => { x = Math.max(0, x || 0); const m = Math.floor(x / 60), s2 = Math.floor(x % 60); return m + ':' + String(s2).padStart(2, '0'); };
  function bindCtl(el) {
    const v = el.querySelector('video');
    const hit = el.querySelector('.hit'), trk = el.querySelector('.trk'), pl = el.querySelector('.pl'), bf = el.querySelector('.bf'), th = el.querySelector('.th'), tm = el.querySelector('.tm'), vol = el.querySelector('.vol');
    let dragging = false, dragT = 0, raf = 0, want = null, wasPlaying = false;
    const paint = t => { const d = v.duration || 0, f = d ? Math.min(1, Math.max(0, t / d)) : 0; pl.style.width = (f * 100) + '%'; th.style.left = (f * 100) + '%'; tm.textContent = fmtS(t) + ' / ' + fmtS(d); };
    const paintBuf = () => { const d = v.duration || 0; let e = 0; for (let i = 0; i < v.buffered.length; i++) if (v.buffered.start(i) <= v.currentTime + 0.5) e = Math.max(e, v.buffered.end(i)); bf.style.width = (d ? Math.min(1, e / d) * 100 : 0) + '%'; };
    const loop = () => { if (!dragging) paint(v.currentTime); raf = (!v.paused && !dragging) ? requestAnimationFrame(loop) : 0; };
    const kick = () => { if (!raf) raf = requestAnimationFrame(loop); };
    ['play', 'playing'].forEach(e => v.addEventListener(e, kick));
    ['timeupdate', 'loadedmetadata', 'durationchange', 'seeked', 'pause'].forEach(e => v.addEventListener(e, () => { if (!dragging) paint(v.currentTime); paintBuf(); }));
    v.addEventListener('progress', paintBuf);
    v.addEventListener('volumechange', () => { vol.textContent = v.muted ? '🔇' : '🔊'; });
    vol.onclick = e => { e.stopPropagation(); v.muted = !v.muted; autoMuted = false; };
    const seekTo = t => { want = t; if (!v.seeking) { v.currentTime = t; want = null; } };   // 上一次还没定位完就先记下，不排队
    v.addEventListener('seeked', () => { if (want != null) { const t = want; want = null; v.currentTime = t; } });
    const posT = e => { const r = trk.getBoundingClientRect(); return Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * (v.duration || 0); };
    hit.addEventListener('pointerdown', e => {
      if (!v.duration) return; e.preventDefault(); e.stopPropagation();
      dragging = true; el.classList.add('drag'); hit.setPointerCapture(e.pointerId); wasPlaying = !v.paused; v.pause();
      dragT = posT(e); paint(dragT); seekTo(dragT);
    });
    hit.addEventListener('pointermove', e => { if (!dragging) return; dragT = posT(e); paint(dragT); seekTo(dragT); });
    const end = () => { if (!dragging) return; dragging = false; el.classList.remove('drag'); seekTo(dragT); if (wasPlaying) v.play().catch(() => {}); };
    hit.addEventListener('pointerup', end); hit.addEventListener('pointercancel', end);
    hit.addEventListener('click', e => e.stopPropagation());
    v.addEventListener('emptied', () => { paint(0); bf.style.width = '0'; });
  }
  const unmuteOnGesture = () => { if (!autoMuted || localStorage.getItem('xtc_vmute') === '1') return; autoMuted = false; const v = vpEl && vpEl.querySelector('video'); if (v) v.muted = false; };
  document.addEventListener('pointerdown', unmuteOnGesture, true);
  document.addEventListener('keydown', unmuteOnGesture, true);
  function vpHideSoon() { clearTimeout(vpT); clearTimeout(vpHideT); vpHideT = setTimeout(() => { if (keepOpen()) return; vpHide(true); }, 450); }
  const vpOpen = () => !!(vpEl && vpEl.style.display === 'block');
  function vpHide(animate) {
    if (popEl) popEl.querySelectorAll('.xtc-hv.on').forEach(x => x.classList.remove('on'));
    clearTimeout(vpT); clearTimeout(vpHideT); vpKey = null;
    if (!vpEl) { markBar(null); return; }
    const el = vpEl, vid = el.querySelector('video');
    vid.pause();
    const fin = () => { if (vpKey) return; vid.removeAttribute('src'); vid.load(); el.style.display = 'none'; markBar(null); vpBar = null; };
    if (animate && el.style.display === 'block') flyBack(fin); else { if (vpAnim) vpAnim.cancel(); fin(); }
  }
  // 正在卡片的输入框里打字：鼠标移开也不收起卡片，等输入框失去焦点再说
  let popPinned = false;   // 刚保存完标签：卡片、黑窗、视频都保持，直到鼠标再进出一次卡片或点了卡片外面
  const keepOpen = () => popPinned || typingInPop();
  const typingInPop = () => { const a = document.activeElement; return !!(popEl && a && a.tagName === 'INPUT' && popEl.contains(a)); };
  document.addEventListener('mousedown', e => { if (!popPinned || !popEl) return; if (popEl.contains(e.target) || (vpEl && vpEl.contains(e.target))) return; popPinned = false; popHide(); }, true);
  // 卡片打开时，只有这位达人那一行正常显示，其余行半透明，一眼看出卡片是谁的
  function dimRows(a) {
    const t = document.getElementById('xtc-table'); if (!t) return;
    t.querySelectorAll('tr.xtc-cur').forEach(r => r.classList.remove('xtc-cur'));
    const tr = a && a.closest('tr'); if (tr) tr.classList.add('xtc-cur');
    t.classList.toggle('xtc-dim', !!tr);
  }
  function popHide() { clearTimeout(popShowT); clearTimeout(popHideT); clearTimeout(barSwT); clearTimeout(tipHideT); popHideT = setTimeout(() => { if (keepOpen()) return; if (popTagDirty) { popTagDirty = false; setTimeout(() => { lastFk = null; render(); }, 50); } vpHide(); if (vpEl) { vpEl.remove(); vpEl = null; } if (popEl) popEl.remove(); popEl = null; popId = null; dimRows(null); const bk = document.getElementById('xtc-mbk'); if (bk) bk.remove(); }, 450); }
  document.addEventListener('mouseover', e => {
    if (MOB) return;   // 手机上没有悬停：点名字才出面板
    const a = e.target && e.target.closest && e.target.closest('a.xtc-nick'); if (!a) return;
    clearTimeout(popHideT); clearTimeout(popShowT); popShowT = setTimeout(() => popShow(a), 350);
    a.onmouseleave = popHide;
  });

  // 经营时间格：电脑悬停 / 手机点一下，弹出第一条爆款（播放突然明显高于之前的视频）
  let hitEl = null, hitId = '', hitShowT = 0, hitHideT = 0;
  const hitHide = () => { clearTimeout(hitShowT); clearTimeout(hitHideT); hitHideT = setTimeout(() => { if (hitEl) hitEl.remove(); hitEl = null; hitId = ''; }, MOB ? 0 : 250); };
  function hitShow(td) {
    const id = td.dataset.id; if (!id || SITE !== 'hh') return;

    clearTimeout(hitHideT); if (!hitEl) { hitEl = document.createElement('div'); hitEl.id = 'xtc-hit'; document.body.appendChild(hitEl); hitEl.onmouseenter = () => clearTimeout(hitHideT); hitEl.onmouseleave = hitHide; }
    hitId = id;
    const place = () => { if (MOB || !hitEl) return; const r = td.getBoundingClientRect(), h = hitEl.offsetHeight || 300; hitEl.style.left = Math.min(innerWidth - 312, Math.max(8, r.left)) + 'px'; hitEl.style.top = (r.bottom + 6 + h > innerHeight ? Math.max(8, r.top - h - 6) : r.bottom + 6) + 'px'; };
    const rule = `爆款 = 播放突然明显高于之前：≥ 前 ${HIT_WIN} 条播放中位数的 ${HIT_X} 倍，且 ≥ ${W(HIT_MIN)}（播放量是到今天的累计数）`;
    const paint = h => {
      if (!hitEl || hitId !== id) return;
      const c = sinceCache[id] || {};
      if (h && h.v) { const v = h.v, m = c.t ? sinceMonths(c.t) - sinceMonths(v.pub) : null;
        hitEl.innerHTML = `<div class="hd">第一条爆款</div><a href="https://www.bilibili.com/video/${esc(v.bv)}" target="_blank" rel="noopener"><img src="${/^https:\/\//.test(v.cover) ? esc(v.cover) + '@320w_200h_1c.webp' : ''}" referrerpolicy="no-referrer"><div class="tt">${esc(v.title)}</div></a>`
          + `<div class="s">播放 <b style="color:#fb7299">${W(v.play)}</b>${v.md ? `，是之前 ${v.k} 条中位数 ${W(v.md)} 的 <b>${(v.play / v.md).toFixed(v.play / v.md >= 10 ? 0 : 1)} 倍</b>` : ''}</div><div class="s">${ymd(v.pub)} 发布 · 第 ${v.idx} 条公开投稿${m != null ? ` · 开始投稿后第 ${m + 1} 个月` : ''}</div><div class="s" style="margin-top:4px">${rule}</div>`; }
      else if (h && h.done) hitEl.innerHTML = `<div class="hd">还没有爆款</div><div class="s">全部 ${h.n} 条公开投稿里，没有哪条突然明显高于之前的视频</div><div class="s" style="margin-top:4px">${rule}</div>`;
      else hitEl.innerHTML = `<div class="hd">正在找第一条爆款…</div><div class="s">从最早的投稿往后翻，已看 ${h ? h.n : 0} 条${h && h.n >= HIT_PAGES * HIT_PS ? '（这次先翻到这里，再悬停一次接着往后找）' : ''}</div><div class="s" style="margin-top:4px">${rule}</div>`;
      place();
    };
    const c0 = sinceCache[id]; paint(c0 && c0.hit && c0.hit.th === HIT_RULE ? c0.hit : null);
    findHit(id, paint).then(h => { paint(h); const td2 = document.querySelector(`#xtc-table tbody tr[data-id="${id}"] > td.xtc-since`); if (td2) td2.innerHTML = sinceCell(id); })
      .catch(e => { if (hitEl && hitId === id) { hitEl.innerHTML = `<div class="hd">没查到</div><div class="s">${biliBlocked(e) ? 'B站提示请求太频繁，过几分钟再试' : esc(e.message || '网络错误')}</div>`; place(); } });
  }
  document.addEventListener('mouseover', e => {
    if (MOB) return; const td = e.target && e.target.closest && e.target.closest('#xtc-table td.xtc-since'); if (!td) return;
    if (hitId === td.dataset.id && hitEl) { clearTimeout(hitHideT); return; }
    clearTimeout(hitShowT); hitShowT = setTimeout(() => hitShow(td), 300); td.onmouseleave = hitHide;
  });
  if (MOB) document.addEventListener('click', e => {
    if (!e.target.closest) return; const td = e.target.closest('#xtc-table td.xtc-since');
    if (td) { e.preventDefault(); e.stopPropagation(); if (hitId === td.dataset.id && hitEl) hitHide(); else hitShow(td); return; }
    if (hitEl && !e.target.closest('#xtc-hit')) hitHide();
  }, true);

  if (MOB) document.addEventListener('click', e => {   // 手机：点整张名片（不只是名字）就弹卡片；按钮、标签、别的链接照旧
    if (!e.target.closest) return;
    let a = e.target.closest('a.xtc-nick');
    if (!a) { const tr = e.target.closest('#xtc-table tbody tr[data-id]'); if (!tr || tr.classList.contains('xtc-mx') || e.target.closest('button,input,select,textarea,label,a,.xtc-big,[data-act],td.xtc-since,#xtc-hit')) return; a = tr.querySelector('a.xtc-nick'); if (!a) return; }
    e.preventDefault(); e.stopPropagation(); clearTimeout(popShowT); clearTimeout(popHideT);
    if (popId === a.dataset.id && popEl) return; popShow(a);
  }, true);
  function mobClose() { clearTimeout(popHideT); vpHide(); if (vpEl) { vpEl.remove(); vpEl = null; }
    const el = popEl, bk = document.getElementById('xtc-mbk'); popEl = null; popId = null; dimRows(null);
    if (el) { el.classList.add('xtc-gone'); el.style.transition = ''; el.style.transform = ''; el.classList.add('xtc-off'); el.style.pointerEvents = 'none'; setTimeout(() => el.remove(), 320); }   // 往下滑走
    if (bk) { bk.id = 'xtc-mbk-out'; bk.classList.remove('on'); bk.style.pointerEvents = 'none'; setTimeout(() => bk.remove(), 320); } if (popTagDirty) { popTagDirty = false; setTimeout(() => { lastFk = null; render(); }, 50); } }
  // 手机：卡片在顶部（没往下翻）时按住往下拖，拖过 110px 或甩得快就关掉，否则弹回
  function mobDrag(el) {
    let y0 = 0, x0 = 0, t0 = 0, dy = 0, mode = 0;   // mode 0 待定 / 1 拖卡片 / -1 不管（横划、内部在滚动）
    const scrolled = t => { for (let x = t; x && x !== el.parentNode; x = x.parentElement) if (x.scrollTop > 0) return true; return false; };
    el.addEventListener('touchstart', e => { if (e.touches.length !== 1 || e.target.closest('input,textarea,select,.ctl') || scrolled(e.target)) { mode = -1; return; } y0 = e.touches[0].clientY; x0 = e.touches[0].clientX; t0 = Date.now(); dy = 0; mode = 0; }, { passive: true });
    el.addEventListener('touchmove', e => {
      if (mode < 0) return; const t = e.touches[0], ddy = t.clientY - y0, ddx = t.clientX - x0;
      if (mode === 0) { if (Math.abs(ddy) < 8 && Math.abs(ddx) < 8) return; mode = ddy > 0 && Math.abs(ddy) > Math.abs(ddx) * 1.3 ? 1 : -1; if (mode < 0) return; el.style.transition = 'none'; }
      dy = Math.max(0, ddy); el.style.transform = `translateY(${dy}px)`; const bk = document.getElementById('xtc-mbk'); if (bk) bk.style.opacity = String(Math.max(0, 1 - dy / 500));
      e.preventDefault();
    }, { passive: false });
    const end = () => { if (mode !== 1) { mode = 0; return; } mode = 0; const v = dy / Math.max(1, Date.now() - t0), bk = document.getElementById('xtc-mbk'); if (bk) bk.style.opacity = '';
      if (dy > 110 || (v > 0.6 && dy > 30)) { el.style.transition = ''; el.style.transform = `translateY(${dy}px)`; requestAnimationFrame(() => { if (popEl === el) mobClose(); }); }
      else { el.style.transition = ''; el.style.transform = ''; } };
    el.addEventListener('touchend', end); el.addEventListener('touchcancel', end);
  }
  // ---------- 4. 渲染 ----------
  // 手机弹出层统一规范里 57 条规则共用的选择器前缀：顶层筛选面板 + 面板里的各种小下拉（下面 css 里写成 ${PP}）
  const PP = ':is(html.xtc-mob .bd-popper.drop-select-popover,html.xtc-mob :is(.bd-popper.drop-select-popover .bd-popper:not(.is-dark),.bd-popper.bd-select-dropdown,.bd-popper.bd-select__popper,.bd-popper.bd-cascader__dropdown))';
  const css = `
  #xtc-wrap{margin:8px 0 12px;font-size:13px;color:#1f2329}
  html.xtc-mlock,html.xtc-mlock body{overflow:hidden!important}
  #xtc-m{display:none;position:fixed;inset:0;z-index:9990;background:#f4f5f7;overflow-y:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain}
  #xtc-m .mtop{position:sticky;top:0;z-index:7;display:flex;align-items:center;justify-content:space-between;padding:10px 12px;background:#fff;box-shadow:0 1px 6px rgba(0,0,0,.06);font-size:16px}
  #xtc-m .mtop .mbtns{display:flex;flex:none}#xtc-m .mtop button{white-space:nowrap;flex:none;margin-left:8px;border:1px solid #fb7299;color:#fb7299;background:#fff;border-radius:16px;padding:5px 14px;font-size:14px}
  #xtc-m .mbody{padding:0 10px 40px}
  #xtc-vprev .mhint{position:absolute;top:6px;left:50%;transform:translateX(-50%);font-size:11px;color:rgba(255,255,255,.75);background:rgba(0,0,0,.35);padding:1px 8px;border-radius:10px;pointer-events:none}
  #xtc-mver{font-size:11px;color:#9499a0;font-weight:400;margin-top:2px}
  #xtc-mfab{display:none;position:fixed;right:14px;bottom:22px;z-index:9991;background:#fb7299;color:#fff;border:0;border-radius:22px;padding:11px 18px;font-size:15px;box-shadow:0 4px 14px rgba(251,114,153,.45)}
  #xtc-mbk,#xtc-mbk-out{position:fixed;inset:0;z-index:99997;background:rgba(0,0,0,.35);opacity:0;transition:opacity .3s ease}#xtc-mbk.on{opacity:1}
  html.xtc-mob :is(#xtc-pop,#xtc-pop-out){transition:transform .32s cubic-bezier(.2,.8,.2,1);will-change:transform}html.xtc-mob :is(#xtc-pop,#xtc-pop-out).xtc-off{transform:translateY(105%)!important}
  #xtc-bar.m{display:block;margin:10px 0 8px}
  #xtc-bar.m .mc{background:#fff;border-radius:14px;padding:12px 14px;box-shadow:0 1px 4px rgba(0,0,0,.05)}
  #xtc-bar.m .mhead{display:flex;align-items:center;min-height:24px}#xtc-bar.m #xtc-found{display:contents}
  #xtc-bar.m #xtc-scan{display:flex!important;align-items:center;justify-content:space-between;gap:8px;width:100%;margin:0!important;color:#1f2329!important;font-size:15px!important;font-weight:600!important;line-height:1.4}
  #xtc-bar.m #xtc-scan button{flex:none;margin:0!important;border:0!important;background:#f2f3f5!important;color:#61666d!important;border-radius:14px!important;padding:4px 12px!important;font-size:12px!important;font-weight:400}
  #xtc-bar.m #xtc-scan #xtc-scan-more{background:#fff0f4!important;color:#fe2c55!important}
  #xtc-mhh{margin-top:10px;color:#61666d;font-size:13px;line-height:1.4}#xtc-mhh .t{display:flex;align-items:center;gap:6px}#xtc-mhh .n{margin-left:auto;color:#fe2c55;font-weight:600;font-variant-numeric:tabular-nums}
  #xtc-mhh .sp{flex:none;width:12px;height:12px;border:2px solid #ffd0dc;border-top-color:#fe2c55;border-radius:50%;animation:xtcSpin .8s linear infinite}
  #xtc-mhh .bar{margin-top:6px;min-height:4px;border-radius:2px;background:#f1f2f3;overflow:hidden}#xtc-mhh .bar i{display:block;min-height:4px;border-radius:2px;background:linear-gradient(90deg,#ff8fab,#fe2c55);transition:width .4s ease}
  #xtc-mhh .pz{color:#e6a23c}#xtc-mhh .rs{margin-top:4px;font-size:12px;color:#9499a0;display:flex;flex-wrap:wrap;gap:2px 10px;justify-content:space-between}#xtc-msy{margin-left:auto;text-align:right}
  #xtc-msy2{margin-top:4px;font-size:12px;line-height:1.4;color:#9499a0;text-align:right}#xtc-msy2:empty{display:none}
  #xtc-bar.m .mfl{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:10px;padding-top:10px;border-top:1px solid #f1f2f3}
  #xtc-bar.m .mfl .lb{color:#9499a0;font-size:12px;margin-right:2px}#xtc-bar.m .mfl .ch{background:#f6f7f8;color:#1f2329;border-radius:12px;padding:3px 10px;font-size:12px;line-height:1.5}#xtc-bar.m .mfl .ch.none{color:#9499a0}
  #xtc-bar.m .mfl .ed{margin-left:auto;color:#fb7299;font-size:12px}
  #xtc-bar.m .mnote{margin-top:8px;color:#fe2c55;font-size:12px}
  #xtc-bar.m .mctl{display:flex;align-items:center;gap:8px;margin-top:10px}
  #xtc-bar.m .mctl select{flex:1;min-width:0;min-height:34px;border:0!important;border-radius:17px!important;background:#fff;padding:0 12px!important;font-size:13px!important;color:#1f2329;box-shadow:0 1px 3px rgba(0,0,0,.05)}
  #xtc-bar.m .pill{flex:none;display:flex;align-items:center;min-height:34px;box-sizing:border-box;padding:0 12px;border-radius:17px;background:#fff;color:#61666d;font-size:13px;box-shadow:0 1px 3px rgba(0,0,0,.05);white-space:nowrap}
  #xtc-bar.m .pill input{display:none}#xtc-bar.m .pill:has(input:checked){background:#fff0f4;color:#fe2c55;font-weight:500}#xtc-bar.m .pill:has(input:checked)::before{content:'✓';margin-right:3px}
  #xtc-bar.m .mact{display:flex;gap:16px;margin:10px 4px 0}#xtc-bar.m .mact button{border:0!important;background:none!important;padding:0!important;color:#61666d;font-size:13px!important;min-height:0}#xtc-bar.m .mact #xtc-toggle{margin-left:auto;color:#9499a0}
  @keyframes xtcSpin{to{transform:rotate(360deg)}}
  #xtc-bar.m.d{display:flex;flex-wrap:wrap;align-items:center;gap:10px 12px;margin:8px 0 12px}
  #xtc-bar.m.d .mc{flex:1 1 100%;box-sizing:border-box;border:1px solid #eef0f2;box-shadow:0 1px 3px rgba(0,0,0,.04);padding:14px 18px}
  #xtc-bar.m.d .mhead{gap:16px}#xtc-bar.m.d #xtc-scan{font-size:16px!important;justify-content:flex-start!important;flex:1 1 auto;width:auto}
  #xtc-bar.m.d #xtc-scan button{cursor:pointer;margin-left:8px!important}
  #xtc-bar.m.d .mfl{margin-top:12px;padding-top:10px}#xtc-bar.m.d .mfl .ch{font-size:13px;padding:3px 12px}
  .xtc-upd{color:#fff!important;background:#fb7299;border-radius:10px;padding:1px 8px;cursor:pointer;font-weight:600;text-decoration:none;white-space:nowrap}
  #xtc-dsync{flex:none;margin-left:auto;font-size:12px;color:#9499a0;white-space:nowrap}
  #xtc-bar.m.d #xtc-mhh{max-width:720px}
  #xtc-bar.m.d .mctl{margin:0}#xtc-bar.m.d .pill{cursor:pointer;min-height:32px;border:1px solid #eef0f2;box-shadow:none}
  #xtc-bar.m.d .mact{margin:0 0 0 auto;align-items:center;gap:8px}
  #xtc-bar.m.d .mact button{border:1px solid #e3e5e8!important;background:#fff!important;border-radius:16px!important;padding:5px 14px!important;color:#61666d;cursor:pointer;font-size:13px!important}
  #xtc-bar.m.d .mact button:hover{border-color:#fb7299!important;color:#fb7299}
  #xtc-bar.m.d .mact #xtc-toggle{margin-left:0;color:#9499a0}
  html.xtc-mob #xtc-table tbody tr[data-id]:not(.xtc-mx){cursor:pointer;-webkit-tap-highlight-color:transparent}html.xtc-mob #xtc-table tbody tr[data-id]:not(.xtc-mx):active{filter:brightness(.97)}
  html.xtc-mob #xtc-wrap{font-size:14px;margin:6px 0}
  /* 系统字号调大时不切字：带文字的块一律按内容撑高（图标、勾选框、头像除外） */
  html.xtc-mob :is(#xtc-m,#xtc-pop) :is(div,span,a,b,button,label,select):not(.cv):not(.trk):not(.th):not(.mxav):not(.xtc-mx-close):not(.ind){height:auto!important}
  html.xtc-mob :is(#xtc-m,#xtc-pop) :is(button,select,input){min-height:2em}
  html.xtc-mob .square-module :is(.object-item,.order-type-checkbox,.drop-select,.bd-checkbox,.bd-checkbox__label,.sub-module-label,.module-label,.show-label){height:auto!important;max-height:999999px!important}
  html.xtc-mob .square-module .object-item,html.xtc-mob .square-module .order-type-checkbox,html.xtc-mob .square-module .drop-select{line-height:1.4!important;padding-top:3px;padding-bottom:3px}
  html.xtc-mob .bd-popper :is(li,label,.bd-cascader-node){height:auto!important;min-height:2em;line-height:1.4!important;white-space:normal!important}
  /* 手机上花火原页面（筛选条件）：去掉 1280 宽的限制，筛选项一类一行、选项换行；隐藏导航、广场标签和 AI 浮窗 */
  html.xtc-mob body{min-width:0!important;overflow-x:hidden}
  html.xtc-mob .layout-wrapper,html.xtc-mob .content-wrapper-outer,html.xtc-mob .content-cooperate-wrapper,html.xtc-mob .cooperate-inner,html.xtc-mob .cooperate-page,html.xtc-mob .new-upper-index-wrapper,html.xtc-mob .search-upper-wrapper,html.xtc-mob .search-upper-wrapper>div{min-width:0!important;width:100%!important;max-width:100vw!important;margin-left:0!important;margin-right:0!important;box-sizing:border-box}
  html.xtc-mob .cooperate-page,html.xtc-mob .search-upper-wrapper{padding:8px 10px!important}
  html.xtc-mob .nav-wrapper,html.xtc-mob .cooperate-header,html.xtc-mob .ai-chat-helper,html.xtc-mob .adx-chat-entry-icon,html.xtc-mob .upload-btn{display:none!important}
  html.xtc-mob .favorites-list-select,html.xtc-mob .search-input-wrapper{position:static!important;transform:none!important}html.xtc-mob .search-input-wrapper{margin-bottom:8px}html.xtc-mob .content-cooperate-wrapper{padding-top:0!important}html.xtc-mob .cooperate-inner{padding-top:8px!important}html.xtc-mob .favorites-new-tag{display:none!important}
  html.xtc-mob .square-module>.flex-start{flex-direction:column!important;align-items:flex-start!important;width:100%!important}html.xtc-mob .square-module .industries{width:100%!important;flex-wrap:wrap!important;gap:6px}html.xtc-mob .square-module .divider{margin:8px 0!important;height:1px!important}
  html.xtc-mob .square-module .drop-select{width:auto!important;white-space:nowrap}html.xtc-mob .square-module .drop-select *{white-space:nowrap}html.xtc-mob .search-input-drop input{min-width:70px!important;width:0!important;flex:1 1 0!important}html.xtc-mob .search-input-wrapper{flex-wrap:wrap!important;gap:8px}html.xtc-mob .search-input-drop,html.xtc-mob .search-input-drop>.bd-input,html.xtc-mob .favorites-list-select,html.xtc-mob .favorites-list-select>.bd-select{width:100%!important;flex:1 1 100%!important}html.xtc-mob .square-module>div>.flex-start-top>div>div{width:auto!important;flex:0 0 auto!important}html.xtc-mob .search-input-type-item{padding:0 7px!important}
  html.xtc-mob .search-upper-wrapper>div:not(.search-input-wrapper){display:flex;flex-wrap:wrap;gap:8px}
  html.xtc-mob .search-input-drop{width:100%!important}html.xtc-mob .favorites-list-select{width:100%!important}
  html.xtc-mob .square-module{flex-direction:column!important;padding:10px 0!important;width:100%!important;height:auto!important;max-height:999999px!important;overflow:visible!important}html.xtc-mob .square-module>div,html.xtc-mob .square-module>div>div,html.xtc-mob .square-module>div>div>div{height:auto!important;max-height:999999px!important}
  html.xtc-mob .square-module .module-label{width:auto!important;font-weight:700;font-size:15px;margin:0 0 6px!important;padding:0 4px!important;justify-content:flex-start!important}
  html.xtc-mob .square-module>div:not(.module-label){width:100%!important;padding:0 4px!important;box-sizing:border-box}
  html.xtc-mob .square-module>div>.flex-start-top,html.xtc-mob .square-module>div>.flex-center{flex-direction:column!important;align-items:flex-start!important;width:100%!important;margin-bottom:10px!important}html.xtc-mob .platform-recommand,html.xtc-mob .platform-recommand-list{width:100%!important;flex-wrap:wrap!important;gap:6px 12px}
  html.xtc-mob .square-module .sub-module-label{width:auto!important;color:#9499a0;font-size:12px;margin:0 0 4px!important;justify-content:flex-start!important}
  html.xtc-mob .square-module>div>.flex-start-top>div:not(.sub-module-label),html.xtc-mob .square-module>div>.flex-center>div:not(.sub-module-label),html.xtc-mob .multiple-select-wrapper-dropdown{width:100%!important;max-width:100%!important;flex-wrap:wrap!important;gap:6px 8px;box-sizing:border-box}
  html.xtc-mob .square-module .flex-start-top *{max-width:100%}
  /* ======== 手机弹出层统一规范（花火所有筛选下拉，v3.15 起）========
     根因：以前用「所有弹出层贴底 + 里面全部换行」一刀切去压电脑版组件，组件一多坏法各不相同（嵌套被叠盖、两栏被挤扁、输入框拆行、固定宽度把页面撑宽缩成 80%）。
     现在按花火的 6 种基础零件定样式：面板 / 复选框 / 单选列表 / 级联 / 内嵌小下拉+输入框 / 按钮。新加的下拉只要用这些零件就自动适配 */
  html.xtc-mob,html.xtc-mob body{overflow-x:hidden!important}
  html.xtc-mob .bd-popper.is-dark,html.xtc-mob .bd-popper .bd-popper__arrow{display:none!important}
  /* 1. 面板：贴底、占满屏宽、最高 80% 屏高、背后半透明遮罩、顶部标题（标题由脚本写进 data-xtt） */
  ${PP}{position:fixed!important;inset:auto 0 0 0!important;transform:none!important;width:100%!important;max-width:100%!important;min-width:0!important;max-height:80vh!important;overflow-y:auto!important;overflow-x:hidden!important;margin:0!important;padding:16px 16px 0!important;box-sizing:border-box!important;border:0!important;border-radius:16px 16px 0 0!important;background:#fff!important;font-size:15px!important;color:#18191c;z-index:99995!important;box-shadow:0 0 0 100vmax rgba(0,0,0,.4)!important}
  html.xtc-mob :is(.bd-popper.drop-select-popover .bd-popper:not(.is-dark),.bd-popper.bd-select-dropdown,.bd-popper.bd-select__popper,.bd-popper.bd-cascader__dropdown){z-index:99996!important;max-height:70vh!important;padding-bottom:calc(16px + env(safe-area-inset-bottom))!important;box-shadow:0 0 0 100vmax rgba(0,0,0,.25)!important}
  ${PP}[data-xtt]::before{content:attr(data-xtt);display:block;font-size:17px;font-weight:700;color:#18191c;margin:2px 2px 14px;line-height:1.3}
  ${PP} :is(div,ul,li,section,form,span,label,p):not([class*=icon]):not(.bd-checkbox__inner):not(.bd-checkbox__input):not(.bd-checkbox__original){max-width:100%!important;box-sizing:border-box}
  ${PP}>div,${PP} :is(.drop-select-list,.bd-scrollbar,.bd-scrollbar__wrap,.bd-scrollbar__view,.bd-select-dropdown__wrap,.select-content-wrapper,.cooperate-experience-select-wrapper,.crowd-select-content,.upper-sign-condition-list,.playdata-dropdown,.honor-performance-dropdown,.cooperate-price-content,.industry-crowd-select-content){width:100%!important;min-width:0!important;height:auto!important;max-height:none!important}
  ${PP} .bd-scrollbar__bar{display:none!important}
  /* 两栏 / 横排表单 → 上下排 */
  ${PP} :is(.cooperate-price-content,.industry-crowd-select-content,.playdata-dropdown,.honor-performance-dropdown,.crowd-select-content){display:flex!important;flex-direction:column!important;flex-wrap:nowrap!important;align-items:stretch!important;gap:4px}
  ${PP} :is(.cooperate-price-content,.industry-crowd-select-content)>:is(.left,.right){width:100%!important;height:auto!important;max-height:none!important;overflow:visible!important;padding-left:0!important;padding-right:0!important}
  ${PP} :is(.cooperate-price-content,.industry-crowd-select-content)>.right{margin-top:14px;padding-top:14px!important;border-top:1px solid #f1f2f3}
  ${PP} :is(.divider,.group-divider){display:none!important}
  /* 小标题 */
  ${PP} :is(.group-header,.select-title,.select-label,.right-header,.left-header,.indicator-label,.detail-label){width:100%!important;height:auto!important;margin:12px 2px 8px!important;padding:0!important;font-size:13px!important;line-height:1.4!important;color:#61666d!important;text-align:left!important}
  /* 2. 复选框 → 圆角标签（隐藏小方框，选中变粉） */
  ${PP} :is(.checkbox-group,.checkbox-group-box,.select-content,.first-level-content,.second-level-content,.select-content-children){display:flex!important;flex-wrap:wrap!important;gap:8px!important;width:100%!important;height:auto!important;max-height:none!important;padding:0!important}
  ${PP} .select-content-children-box{width:100%!important;height:auto!important;margin-top:8px}
  ${PP} .bd-checkbox{display:inline-flex!important;align-items:center;width:auto!important;height:auto!important;min-height:36px;margin:0!important;padding:7px 14px!important;border-radius:18px!important;background:#f6f7f8;font-size:14px!important;line-height:1.4!important;white-space:normal!important}
  ${PP} .bd-checkbox .bd-checkbox__input{display:none!important}
  ${PP} .bd-checkbox__label{padding:0!important;font-size:14px!important;color:inherit!important;white-space:normal!important}
  ${PP} .bd-checkbox:is(.is-checked,.is-indeterminate),${PP} .bd-checkbox:has(.is-checked){background:#fff0f4!important;color:#fb7299!important;box-shadow:inset 0 0 0 1px #ffc2d4}
  /* 3. 单选列表 / 合作类型 → 3 列标签格 */
  ${PP} .simple-select-list{display:grid!important;grid-template-columns:repeat(3,1fr);gap:8px;width:100%!important;height:auto!important;max-height:none!important;overflow:visible!important}
  ${PP} :is(.select-item,.cooperate-type-item){width:auto!important;height:auto!important;min-height:40px;margin:0!important;padding:9px 6px!important;border-radius:10px!important;background:#f6f7f8!important;display:flex!important;align-items:center;justify-content:center;text-align:center;font-size:14px!important;line-height:1.35!important}
  ${PP} :is(.select-item-active,.cooperate-type-item.active){background:#fff0f4!important;color:#fb7299!important;font-weight:600;box-shadow:inset 0 0 0 1px #ffc2d4}
  ${PP} .left:has(.cooperate-type-item){display:grid!important;grid-template-columns:repeat(3,1fr);gap:8px}
  ${PP} .left:has(.cooperate-type-item)>.group-header{grid-column:1/-1}
  ${PP} .cooperate-type-item svg{display:none!important}
  /* 普通列表行（签约情况、内嵌下拉的选项、级联节点）：加高到手指好点 */
  ${PP} :is(.inner-item,.bd-select-dropdown__item,.bd-cascader-node){height:auto!important;min-height:44px;display:flex!important;align-items:center;padding:10px 12px!important;font-size:15px!important;line-height:1.4!important;border-radius:8px}
  ${PP} :is(.bd-select-dropdown__item.selected,.bd-select-dropdown__item.is-selected,.bd-cascader-node.in-active-path,.bd-cascader-node.is-active,.inner-item.active){background:#fff0f4!important;color:#fb7299!important;font-weight:600}
  /* 4. 级联：一级在左、二级在右，各占一半 */
  ${PP} :is(.select-content-box,.bd-cascader-panel){display:flex!important;flex-wrap:nowrap!important;width:100%!important;height:auto!important;max-height:56vh!important}
  ${PP} :is(.select-content-box,.bd-cascader-panel)>*{flex:1 1 0!important;min-width:0!important;width:auto!important;max-height:56vh!important;overflow-y:auto!important}
  ${PP} .bd-cascader-menu{min-width:0!important;flex:1 1 0!important;height:auto!important;max-height:56vh!important}
  ${PP} .select-content-box .bd-checkbox{display:flex!important;width:100%!important;border-radius:8px!important;background:transparent;min-height:42px}
  /* 15 大特色人群卡片 */
  ${PP} .feature-pkg-card{width:100%!important;height:auto!important;padding:12px!important;margin:0 0 8px!important;border-radius:12px!important;background:#f6f7f8}
  /* 5. 内嵌小下拉 / 输入框：撑满一整行；区间输入同一行 */
  ${PP} :is(.simple-select,.drop-select,.bd-select,.bd-cascader,.bd-input,.bd-input-group,.bd-input-number){width:100%!important;max-width:100%!important;min-width:0!important}
  ${PP} :is(.bd-select__wrapper,.bd-input__wrapper){min-height:42px!important;border-radius:10px!important;font-size:15px!important}
  ${PP} :is(.honor-performance-dropdown,.playdata-dropdown,.cooperate-experience-select-wrapper,.crowd-select-content) div:not([class*=bd-]):not(:has(>.bd-button)){width:100%!important;max-width:100%!important}
  ${PP} :is(.playdata-dropdown,.honor-performance-dropdown,.cooperate-experience-select-wrapper) :is(.flex,.flex-between,[class*=flex-]):not(:has(>.bd-button)){flex-direction:column!important;flex-wrap:nowrap!important;align-items:stretch!important;gap:4px!important}
  ${PP} :is(.playdata-dropdown,.honor-performance-dropdown) :is(.ml12,.ml8,.ml16){margin-left:0!important}
  ${PP} :is(.bd-select,.bd-cascader)>:is(.bd-select__wrapper,.bd-input,.bd-input__wrapper){width:100%!important;max-width:100%!important}
  ${PP} .crowd-select-content :is(.flex-between,.flex){flex-wrap:wrap!important;gap:10px!important;align-items:center!important}
  ${PP} .crowd-select-content .bd-input-group{flex:1 1 100%!important;display:flex!important}
  ${PP} .crowd-select-content .bd-input-group__prepend{flex:0 0 38%!important;width:38%!important}
  ${PP} .crowd-select-content .bd-input-group>.bd-input__wrapper,${PP} .crowd-select-content .bd-input-group .bd-input__wrapper{flex:1 1 0!important}
  /* 嵌套弹层的祖先不能带 transform / filter / contain：否则里面的 position:fixed 会以祖先为参照，面板被关在一个小格子里（自定义人群包的「人群包ID」下拉就是这样） */
  html.xtc-mob .bd-popper.drop-select-popover :has(.bd-popper){transform:none!important;filter:none!important;contain:none!important;will-change:auto!important;backdrop-filter:none!important}
  /* 列表行 / 级联节点里的复选框：保留勾选框，不做成标签 */
  ${PP} :is(.bd-select-dropdown__item,.bd-cascader-node) .bd-checkbox{display:inline-flex!important;width:auto!important;min-height:0!important;padding:0!important;margin:0 10px 0 0!important;background:none!important;box-shadow:none!important;border-radius:0!important}
  ${PP} :is(.bd-select-dropdown__item,.bd-cascader-node) .bd-checkbox .bd-checkbox__input{display:inline-flex!important}
  ${PP} :is(.bd-select-dropdown__item,.bd-cascader-node) .bd-checkbox__inner{width:18px!important;height:18px!important;border-radius:4px!important}
  ${PP} :is(.bd-select-dropdown__item,.bd-cascader-node):has(.is-checked){color:#fb7299!important;font-weight:600}
  ${PP} .input-wrapper{display:flex!important;flex-wrap:nowrap!important;align-items:center;gap:8px;width:100%!important;height:auto!important}
  ${PP} .input-wrapper>span{flex:none;margin:0!important}
  ${PP} .input-wrapper .bd-input-number{flex:1 1 0!important;width:auto!important}
  ${PP} .slot-item{display:flex!important;flex-direction:column!important;align-items:stretch!important;gap:12px;width:100%!important;height:auto!important;margin-top:16px;padding:14px 0 0!important;border-top:1px solid #f1f2f3}
  ${PP} .slot-item::before{content:'自定义区间';font-size:13px;color:#61666d}
  /* 6. 按钮：44px 大按钮；放按钮的那一行固定在面板底部 */
  ${PP} .bd-button{min-height:44px!important;margin:0!important;padding:0 18px!important;border-radius:22px!important;font-size:15px!important}
  ${PP} .bd-button--text{background:#f2f3f5!important;color:#61666d!important}
  ${PP} :has(>.bd-button--primary):not(:has(>:not(.bd-button))){position:sticky;bottom:0;z-index:3;display:flex!important;flex-wrap:nowrap!important;gap:12px;width:auto!important;margin:14px -16px 0!important;padding:12px 16px calc(12px + env(safe-area-inset-bottom))!important;background:#fff;border-top:1px solid #f1f2f3;box-sizing:border-box}
  ${PP} :has(>.bd-button--primary):not(:has(>:not(.bd-button)))>.bd-button{flex:1 1 0!important;width:auto!important;min-width:0!important}
  ${PP} .bd-button--primary{width:100%!important;margin-top:14px!important}
  ${PP} :has(>.bd-button--primary):not(:has(>:not(.bd-button)))>.bd-button--primary{margin-top:0!important}
  html.xtc-mob :is(.bd-popper.drop-select-popover .bd-popper:not(.is-dark),.bd-popper.bd-select-dropdown,.bd-popper.bd-select__popper,.bd-popper.bd-cascader__dropdown) :has(>.bd-button--primary):not(:has(>:not(.bd-button))){position:static;margin:14px 0 0!important;padding:0!important;border:0}
  /* 搜索框：「搜UP主/搜内容」单独一行，输入框占整行 */
  html.xtc-mob .search-input-drop .bd-input{height:auto!important}html.xtc-mob .search-input-drop .bd-input__wrapper{flex-wrap:wrap!important;height:auto!important;padding:4px 6px!important}
  html.xtc-mob .search-input-drop .bd-input__prefix{flex:1 1 100%!important;position:static!important;height:auto!important;min-height:34px;border-bottom:1px solid #f0f1f3;margin-bottom:4px}
  html.xtc-mob .search-input-drop,html.xtc-mob .search-input-drop>*{height:auto!important;min-height:0!important}html.xtc-mob .search-input-drop .bd-input__suffix,html.xtc-mob .search-input-drop .bd-input__suffix-inner{position:static!important;height:auto!important;align-self:center!important}html.xtc-mob .search-input-drop .bd-input__inner{height:auto!important;min-height:34px;align-self:center}html.xtc-mob .search-input-drop .bd-input__prefix-inner{border:0!important}
  html.xtc-mob .upper-new-square-list{overflow-x:auto!important;max-width:100vw}
  html.xtc-mob .uplist-page :is(.bd-select,.bd-cascader,.bd-input,.bd-input-group){width:100%!important;max-width:100%!important}
  html.xtc-mob #xtc-bar{gap:8px}html.xtc-mob #xtc-bar button,html.xtc-mob #xtc-bar select{padding:6px 10px;font-size:13px;border-radius:8px}html.xtc-mob #xtc-bar .sum{font-size:12px;width:100%}
  html.xtc-mob #xtc-table,html.xtc-mob #xtc-table tbody{display:block;width:100%;border:0;background:none}
  html.xtc-mob #xtc-table thead{display:none}
  html.xtc-mob #xtc-table tbody tr{display:grid;grid-template-columns:1fr 1fr;gap:4px 10px;background:#fff;border-radius:12px;padding:10px 12px;margin:8px 0;box-shadow:0 1px 4px rgba(0,0,0,.06);-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}
  html.xtc-mob #xtc-table tbody tr td{display:block;padding:0;border:0!important;background:none!important;box-shadow:none!important;font-size:13px;min-width:0}
  html.xtc-mob #xtc-table tbody tr td:first-child{grid-column:1/-1;padding-left:0!important}
  html.xtc-mob #xtc-table tbody tr td:nth-child(2)::before{content:'经营时间';display:block;color:#9499a0;font-size:11px}
  html.xtc-mob #xtc-table tbody tr td:nth-child(3)::before{content:'MCN';display:block;color:#9499a0;font-size:11px}
  html.xtc-mob #xtc-table tbody tr td:nth-child(4){display:none}
  html.xtc-mob #xtc-table tbody tr td:nth-child(5)::before{content:'客单价';display:block;color:#9499a0;font-size:11px}
  html.xtc-mob #xtc-table tbody tr td:nth-child(6)::before{content:'近30天销量 / 投稿';display:block;color:#9499a0;font-size:11px}
  html.xtc-mob #xtc-table tbody tr td:nth-child(7)::before{content:'月收入估算';display:block;color:#9499a0;font-size:11px}
  html.xtc-mob #xtc-table tbody tr td:nth-child(8)::before{content:'CPM';display:block;color:#9499a0;font-size:11px}
  #xtc-table td.xtc-since{white-space:nowrap;cursor:help}#xtc-table td.xtc-since b{font-weight:600}
  #xtc-hit{position:fixed;z-index:2147483600;width:300px;background:#fff;border-radius:10px;box-shadow:0 8px 28px rgba(0,0,0,.18);padding:12px;font-size:13px;color:#18191c;line-height:1.5}
  #xtc-hit .hd{font-weight:700;margin-bottom:6px}#xtc-hit img{width:100%;aspect-ratio:16/10;object-fit:cover;border-radius:6px;display:block;background:#f1f2f3}
  #xtc-hit .tt{font-weight:600;margin:6px 0 2px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}#xtc-hit .s{color:#9499a0;font-size:12px}#xtc-hit a{color:inherit;text-decoration:none}
  html.xtc-mob #xtc-hit{left:8px!important;right:8px!important;top:auto!important;bottom:calc(12px + env(safe-area-inset-bottom))!important;width:auto}
  html.xtc-mob #xtc-table tbody tr.xtc-mx{background:#eef3ff}html.xtc-mob #xtc-table tbody tr.xtc-fav{background:#fff8d6;box-shadow:0 0 0 1px #f5d77a,0 1px 4px rgba(0,0,0,.06)}html.xtc-mob #xtc-table tbody tr[data-mem]{margin-left:14px;border-left:3px solid #b9c9ff}
  html.xtc-mob #xtc-table tbody tr.xtc-more,html.xtc-mob #xtc-table tbody tr td[colspan]{grid-column:1/-1}
  html.xtc-mob #xtc-pop{width:auto!important;max-width:none;height:86vh;max-height:86vh;box-sizing:border-box;overflow-y:auto;border-radius:16px 16px 0 0;padding:12px 12px 20px;-webkit-overflow-scrolling:touch}
  html.xtc-mob #xtc-pop .xtc-phd{flex-wrap:wrap;gap:6px}html.xtc-mob #xtc-pop .xtc-popt{flex-wrap:wrap;gap:6px}
  html.xtc-mob .xtc-mx-close{position:absolute;right:10px;top:8px;z-index:3;width:34px;height:34px;line-height:32px;text-align:center;font-size:26px;color:#9499a0;background:#f2f3f5;border-radius:50%}html.xtc-mob #xtc-pop .xtc-phd{padding-right:44px}
  html.xtc-mob #xtc-pop .xtc-home .hb{flex-wrap:wrap;height:auto;padding:10px 12px;gap:8px}html.xtc-mob #xtc-pop .xtc-home .hn{max-width:none;flex:1}
  html.xtc-mob #xtc-pop .xtc-home .h30{display:none}#xtc-pop .xtc-home .hs .s30{display:none}html.xtc-mob #xtc-pop .xtc-home .hs .s30{display:block}html.xtc-mob #xtc-pop .xtc-home .hs{gap:6px}html.xtc-mob #xtc-pop .xtc-home .hs i{font-size:11px;white-space:nowrap}html.xtc-mob #xtc-pop .xtc-home .hs{flex-basis:100%;order:4;justify-content:space-between}
  html.xtc-mob #xtc-pop .xtc-home .hg{grid-template-columns:repeat(2,1fr);max-height:56vh}
  html.xtc-mob #xtc-pop .xtc-ptip{position:static!important;width:auto!important;max-width:none!important;margin-top:8px;box-sizing:border-box}html.xtc-mob #xtc-pop .xtc-ptip.hh{width:auto;max-width:none}html.xtc-mob #xtc-pop .xtc-ptip.hh .cf{max-height:999999px}html.xtc-mob #xtc-pop .xtc-ptip.hh .hc{width:auto}html.xtc-mob #xtc-pop .xtc-ptip.hh .cv{width:120px;height:68px}
  #xtc-bar{display:flex;gap:10px;align-items:center;margin-bottom:8px;flex-wrap:wrap}
  #xtc-bar button{border:1px solid #d0d3d6;background:#fff;border-radius:6px;padding:4px 10px;cursor:pointer}
  #xtc-bar button.pri{background:#fe2c55;color:#fff;border-color:#fe2c55}
  #xtc-bar .sum{color:#646a73}
  #xtc-table{width:100%;border-collapse:collapse;background:#fff}
  #xtc-table th{position:sticky;top:var(--xtc-sticky-top,0px);background:#f5f6f7;font-weight:600;text-align:left;padding:10px 8px;border-bottom:1px solid #e5e6eb;white-space:nowrap;cursor:pointer;z-index:6}
  #xtc-table th.nosort{cursor:default}
  /* 列宽（v3.42）：以前全靠浏览器自动分，多出的空间按内容比例分，「达人信息」列分得最多，名字右边空出一大块、各列间距不一。
     现在达人信息列只占内容宽度（太长的副标题省略），其余 7 列平分剩下的宽度 */
  html:not(.xtc-mob) #xtc-table th:first-child,html:not(.xtc-mob) #xtc-table tbody td:first-child{width:1%;white-space:nowrap}
  html:not(.xtc-mob) #xtc-table th:not(:first-child){width:12.5%}
  html:not(.xtc-mob) #xtc-table .xtc-au .xtc-sub{max-width:460px;overflow:hidden;text-overflow:ellipsis}
  .xtc-dyc{color:#0e8a63;cursor:copy;white-space:nowrap}
  #xtc-table .xtc-au .xtc-sub[data-uid]{cursor:help}
  #xtc-dyp{position:fixed;z-index:99990;width:360px;max-height:80vh;overflow:auto;background:#fff;border-radius:14px;box-shadow:0 10px 36px rgba(0,0,0,.22);font-size:13px;color:#1f2329;line-height:1.55}
  #xtc-dyp .dyp-msg{padding:18px;color:#8f959e}
  #xtc-dyp .dyp-cv{position:relative;height:132px;background:#4a5568 center/cover no-repeat;border-radius:14px 14px 0 0;padding:0}
  #xtc-dyp .dyp-sh{position:absolute;inset:0;border-radius:14px 14px 0 0;background:linear-gradient(180deg,rgba(0,0,0,.05),rgba(0,0,0,.6))}
  #xtc-dyp .dyp-av{position:absolute;left:14px;bottom:-26px;width:72px;height:72px;border-radius:50%;border:3px solid #fff;object-fit:cover;background:#ddd}
  #xtc-dyp .dyp-nm{position:absolute;left:98px;right:12px;bottom:30px;color:#fff;font-size:17px;font-weight:700;text-shadow:0 1px 3px rgba(0,0,0,.6);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  #xtc-dyp .dyp-live{font-size:11px;background:#fe2c55;border-radius:4px;padding:1px 5px;vertical-align:2px}
  #xtc-dyp .dyp-id{position:absolute;left:98px;bottom:8px;color:rgba(255,255,255,.85);font-size:12px;cursor:copy}
  #xtc-dyp .dyp-st{display:flex;gap:12px;padding:34px 14px 6px;white-space:nowrap}#xtc-dyp .dyp-st span{font-size:12px}#xtc-dyp .dyp-st b{font-size:15px;margin-right:2px}#xtc-dyp .dyp-st span{color:#8f959e}#xtc-dyp .dyp-st b{color:#1f2329}
  #xtc-dyp .dyp-sg{padding:4px 14px;white-space:normal;word-break:break-all}#xtc-dyp .dyp-sg mark{background:#e6f7ef;color:#0e8a63;border-radius:3px;padding:0 2px}#xtc-dyp .dyp-none{color:#bbb}
  #xtc-dyp .dyp-tg{display:flex;flex-wrap:wrap;gap:6px;padding:6px 14px}#xtc-dyp .dyp-tg span{background:#f2f3f5;border-radius:4px;padding:1px 7px;font-size:12px;color:#646a73}
  #xtc-dyp .dyp-mx{display:flex;flex-direction:column;gap:5px;padding:6px 14px}#xtc-dyp .dyp-mx span{border:1px solid #e5e6eb;border-radius:8px;padding:4px 9px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#xtc-dyp .dyp-mx i{font-style:normal;color:#8f959e;font-size:12px}
  #xtc-dyp .dyp-ft{padding:6px 14px 12px}#xtc-dyp .dyp-ft a{color:#fe2c55;text-decoration:none;font-size:12px}.xtc-dyc i{font-style:normal;color:#8f959e}.xtc-dyc:hover{text-decoration:underline}
  html:not(.xtc-mob) #xtc-table .xtc-au .xtc-nick{display:inline-block;max-width:220px;overflow:hidden;text-overflow:ellipsis;vertical-align:bottom}
  #xtc-table td{padding:10px 8px;border-bottom:1px solid #f0f1f2;vertical-align:middle}
  #xtc-table tr:hover td{background:#fafbfc}
  .xtc-au{display:flex;gap:8px;align-items:center;min-width:200px}
  .xtc-au img{width:40px;height:40px;border-radius:50%}
  .xtc-au a{color:#1f2329;font-weight:600;text-decoration:none}.xtc-au a:hover{color:#fe2c55}
  .xtc-sub{color:#8f959e;font-size:12px;margin-top:2px}
  .xtc-mi{color:#fe2c55;font-weight:600}
  .xtc-low{color:#fe2c55;font-weight:600}
  .xtc-inc{font-weight:700;font-size:14px}
  .xtc-tag{display:inline-block;background:#fff1f3;color:#fe2c55;border-radius:4px;padding:1px 6px;font-size:12px;margin:0 4px 4px 0;max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;vertical-align:middle}
  #xtc-pop{position:fixed;z-index:99998;width:880px;max-width:calc(100vw - 16px);background:#fff;border-radius:14px;box-shadow:0 8px 32px rgba(0,0,0,.18);padding:16px 18px 12px;font-size:13px;color:#1f2329}
  #xtc-pop .xtc-phd{display:flex;justify-content:space-between;align-items:center;margin-bottom:10px}
  #xtc-pop .xtc-popt{display:flex;gap:14px;align-items:center}
  #xtc-pop .xtc-popt label{cursor:pointer;display:flex;gap:4px;align-items:center}
  #xtc-pop .xtc-seg{display:inline-flex;position:relative;border:1px solid #e5e6eb;border-radius:6px;overflow:hidden}
  #xtc-pop .xtc-seg .ind{position:absolute;top:0;bottom:0;border-radius:6px;box-shadow:inset 0 0 0 1px #fe2c55;background:#fff1f3;pointer-events:none}
  #xtc-pop .xtc-seg span{position:relative;z-index:1;transition:color .25s}
  #xtc-pop .xtc-seg span{padding:4px 14px;cursor:pointer;border-left:1px solid #e5e6eb}#xtc-pop .xtc-seg span:first-child{border-left:0}
  #xtc-pop .xtc-seg span.on{color:#fe2c55}
  #xtc-pop .xtc-pmet{display:flex;gap:8px;margin-bottom:10px}
  #xtc-pop .xtc-pmet span{background:#f2f3f5;border-radius:4px;padding:3px 10px;cursor:pointer}
  #xtc-pop .xtc-pmet span.on{background:#ffe8ee;color:#fe2c55}
  #xtc-pop .xtc-psum{background:#f5f6f7;border-radius:4px;padding:7px 10px;color:#646a73;margin-bottom:6px}#xtc-pop .xtc-psum b{color:#1f2329}
  #xtc-pop .xtc-pylab{color:#8f959e;font-size:11px;margin-left:4px}
  #xtc-pop .xtc-pempty{padding:60px 0;text-align:center;color:#8f959e}
  #xtc-pop .xtc-home .hb{position:relative;display:flex;align-items:center;gap:12px;height:74px;padding:0 16px;border-radius:6px;background:#334 no-repeat center/cover;color:#fff;overflow:hidden}
  #xtc-pop .xtc-home .hb::before{content:'';position:absolute;inset:0;background:linear-gradient(90deg,rgba(0,0,0,.55),rgba(0,0,0,.15))}
  #xtc-pop .xtc-home .hb>*{position:relative}#xtc-pop .xtc-home .hb img{width:52px;height:52px;border-radius:50%;border:2px solid rgba(255,255,255,.8)}
  #xtc-pop .xtc-home .hn{flex:0 1 auto;max-width:34%;min-width:0}#xtc-pop .xtc-home .h30,#xtc-pop .xtc-home .hs,#xtc-pop .xtc-home .hn{text-shadow:0 1px 3px rgba(0,0,0,.85),0 0 8px rgba(0,0,0,.5)}#xtc-pop .xtc-home .h30{flex:1;min-width:0;text-align:center;font-size:12px}#xtc-pop .xtc-home .h30 i{display:block;font-style:normal;opacity:.8}#xtc-pop .xtc-home .h30 b{font-size:16px}#xtc-pop .xtc-home .h30 span{display:block;font-size:11px;color:#ffd0dc}#xtc-pop .xtc-home .hn b{font-size:17px}#xtc-pop .xtc-home .lv{margin-left:6px;font-size:11px;background:#fb7299;border-radius:3px;padding:0 4px;vertical-align:2px}
  #xtc-pop .xtc-home .sg{font-size:12px;opacity:.85;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  #xtc-pop .xtc-home .hs{display:flex;gap:18px;text-align:center;font-size:12px}#xtc-pop .xtc-home .hs i{display:block;font-style:normal;opacity:.8}#xtc-pop .xtc-home .hs b{font-size:13px}
  #xtc-pop .xtc-home .hg{display:grid;grid-template-columns:repeat(5,1fr);gap:12px 10px;margin-top:10px;max-height:410px;overflow-y:auto;overscroll-behavior:contain;padding:6px 8px 4px 6px;margin-left:-6px;scrollbar-width:thin}
  #xtc-pop .xtc-home .hmore{grid-column:1/-1;text-align:center;color:#9499a0;font-size:12px;padding:4px 0 8px}
  #xtc-pop .xtc-hv{cursor:pointer;min-width:0}#xtc-pop .xtc-hv .cv{position:relative;aspect-ratio:16/10;border-radius:6px;background:#eee no-repeat center/cover;overflow:hidden;transition:transform .2s,box-shadow .2s}
  #xtc-pop .xtc-hv .cv::after{content:'';position:absolute;left:0;right:0;bottom:0;height:40%;background:linear-gradient(transparent,rgba(0,0,0,.6))}
  #xtc-pop .xtc-hv .cv span{position:absolute;bottom:4px;z-index:1;color:#fff;font-size:11px}#xtc-pop .xtc-hv .m{left:6px}#xtc-pop .xtc-hv .d{right:6px}
  #xtc-pop .xtc-hv:hover .cv,#xtc-pop .xtc-hv.on .cv{transform:translateY(-2px);box-shadow:0 4px 12px rgba(0,0,0,.18)}
  #xtc-pop .xtc-hv .tt{margin-top:5px;font-size:12px;line-height:1.4;height:auto;max-height:2.8em;color:#18191c;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}#xtc-pop .xtc-hv:hover .tt{color:#00aeec}
  #xtc-pop .xtc-hv .dt{font-size:11px;color:#9499a0;margin-top:2px}
  #xtc-pop .xtc-hv.biz .cv{outline:3px solid #f5487f;outline-offset:-3px;box-shadow:0 0 0 1px #fff inset,0 3px 10px rgba(245,72,127,.35)}
  #xtc-pop .xtc-hv .bz{position:absolute;left:0;top:0;z-index:2;background:linear-gradient(135deg,#ff5d86,#f5487f);color:#fff;font-size:12px;font-weight:700;padding:2px 9px;border-radius:6px 0 8px 0;box-shadow:0 2px 6px rgba(0,0,0,.25)}
  #xtc-pop .xtc-hv .tl{position:absolute;right:0;top:0;z-index:2;background:#d46b08;color:#fff;font-size:12px;font-weight:700;padding:2px 7px;border-radius:0 6px 0 8px}#xtc-pop .xtc-ptip.hh .cp.tl{color:#d46b08;line-height:1.4}
  #xtc-pop .xtc-hv.biz .tt{color:#e0245e;font-weight:600}
  #xtc-pop .xtc-hv.inf .cv{outline-style:dashed}#xtc-pop .xtc-hv.may .cv{outline:2px dashed rgba(245,72,127,.75);outline-offset:-2px}#xtc-pop .xtc-hv .bz.mb{background:rgba(255,255,255,.92);color:#e0245e;border:1px dashed #f5487f;border-top:0;border-left:0;font-weight:600}#xtc-pop .xtc-hv.inf .bz{background:linear-gradient(135deg,#ff8fab,#f5487f);opacity:.92}
  #xtc-pop .xtc-bar{cursor:pointer}#xtc-pop .xtc-bar:hover rect:nth-child(2){fill:#fe2c55}
  #xtc-pop svg .xtc-bar > *{transition:opacity .25s}
  #xtc-pop svg.sel .xtc-bar:not(.on) > :not(.tg){opacity:.22}   /* 标签字始终清晰 */
  #xtc-pop svg .xtc-bar.on rect:nth-child(2){fill:#fe2c55;filter:drop-shadow(0 0 4px rgba(254,44,85,.6))}
  #xtc-pop svg .xtc-bar.ns:hover rect:nth-child(2),#xtc-pop svg .xtc-bar.ns.on rect:nth-child(2){fill:#2f6fe8;filter:drop-shadow(0 0 4px rgba(47,111,232,.6))}
  #xtc-pop svg .xtc-bar.ns.on text{fill:#2f6fe8}
  #xtc-pop .xtc-lg{margin-left:14px}#xtc-pop .xtc-lg i{display:inline-block;width:10px;height:10px;border-radius:2px;margin:0 4px 0 10px;vertical-align:-1px}
  #xtc-pop svg .xtc-bar.on text{fill:#fe2c55;font-weight:700}
  #xtc-pop svg .xtc-bar.hh.on path{fill:url(#hhg2);filter:drop-shadow(0 0 5px rgba(11,132,243,.55))}#xtc-pop svg .xtc-bar.hh.st.on path{fill:url(#hhr2);filter:drop-shadow(0 0 5px rgba(245,72,127,.55))}#xtc-pop svg .xtc-bar.hh.st.on text:not(.tg){fill:#e0245e}#xtc-pop svg .xtc-bar.hh.on text:not(.tg){fill:#0b6fd8}
  #xtc-pop .xtc-hhseg{display:inline-flex;border:1px solid #e5e6eb;border-radius:6px;overflow:hidden;margin-left:4px}#xtc-pop .xtc-hhseg span{padding:6px 16px;cursor:pointer;font-size:14px;border-left:1px solid #e5e6eb;color:#1d2129}#xtc-pop .xtc-hhseg span:first-child{border-left:0}
  #xtc-pop .xtc-hhseg span.on{color:#ff6699;background:#fff0f5;box-shadow:inset 0 0 0 1px #ff6699;border-radius:6px}
  #xtc-pop .xtc-ptip{pointer-events:auto!important;display:none;position:absolute;z-index:4;box-shadow:0 6px 18px rgba(0,0,0,.25);width:260px;background:rgba(31,35,41,.92);color:#fff;border-radius:6px;padding:8px 10px;font-size:12px;line-height:1.6;}
  #xtc-pop .xtc-ptip .t{color:#ffd6e0}
  #xtc-pop .xtc-ptip.hh{width:auto;background:#fff;color:#4a4a4a;border-radius:4px;padding:15px;box-shadow:0 3px 21px rgba(146,175,191,.35);font:14px/21px "Microsoft YaHei",sans-serif}
  #xtc-pop .xtc-ptip.hh .hc{display:flex;width:397px;min-height:100px}
  #xtc-pop .xtc-ptip.hh .cv{width:178px;height:100px;flex:none;border-radius:2px;background:#f2f3f5 no-repeat center/100% 100%}
  #xtc-pop .xtc-ptip.hh .ci{flex:1;min-width:0;margin-left:10px}
  #xtc-pop .xtc-ptip.hh .ct{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:500;font-size:14px;color:#333}
  #xtc-pop .xtc-ptip.hh .cp{font-size:12px;color:#666}#xtc-pop .xtc-ptip.hh .cp b{font-weight:700;font-size:14px;color:#333}
  #xtc-pop .xtc-ptip.hh .cf{display:flex;flex-wrap:wrap;max-height:6.5em;overflow:hidden}#xtc-pop .xtc-ptip.hh .cf span:hover{background:#ffd6e2;text-decoration:underline}#xtc-pop .xtc-ptip.hh .cf span{cursor:pointer;background:#ffecf1;color:#ff6699;font-size:12px;border-radius:10px;padding:1px 8px;margin:6px 5px 0 0;line-height:1.5}
  #xtc-pop .xtc-ptip.hh .tgrow input{border-color:#e5e6eb;background:#f7f8fa;color:#333}#xtc-pop .xtc-ptip.hh .ok{color:#86909c!important}
  #xtc-pop .xtc-ptip .ht{color:#8fb8ff;cursor:pointer;border-radius:3px;padding:0 1px}#xtc-pop .xtc-ptip .ht:hover{background:rgba(143,184,255,.2);text-decoration:underline}
  #xtc-pop .xtc-ptip .tgrow{display:flex;gap:6px;margin:6px 0 2px}
  #xtc-pop .xtc-ptip .tgrow input{flex:1;min-width:0;border:1px solid #4e5969;background:#1f2329;color:#fff;border-radius:4px;padding:3px 6px;font-size:12px;outline:none}
  #xtc-pop .xtc-ptip .tgrow input:focus{border-color:#3370ff}
  #xtc-pop .xtc-ptip .tgrow button{border:0;background:#3370ff;color:#fff;border-radius:4px;padding:2px 10px;cursor:pointer;font-size:12px}
  #xtc-vprev{display:none;position:fixed;z-index:99999;width:240px;background:#000;border-radius:10px;overflow:hidden;box-shadow:0 10px 30px rgba(0,0,0,.35);transform-origin:0 0;will-change:transform}
  #xtc-vprev video{display:block;width:240px;height:427px;object-fit:contain;background:#000}
  #xtc-vprev .ctl{position:absolute;left:0;right:0;bottom:0;padding:22px 12px 8px;background:linear-gradient(transparent,rgba(0,0,0,.55));color:#fff;font-size:13px;user-select:none}
  #xtc-vprev .ctl .row{display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;text-shadow:0 1px 2px rgba(0,0,0,.6)}
  #xtc-vprev .ctl .vol{cursor:pointer;font-size:15px;padding:0 2px}
  #xtc-vprev .ctl .hit{padding:7px 0;cursor:pointer;touch-action:none}
  #xtc-vprev .ctl .trk{position:relative;height:4px;border-radius:2px;background:rgba(255,255,255,.3)}
  #xtc-vprev .ctl .bf{position:absolute;left:0;top:0;bottom:0;border-radius:2px;background:rgba(255,255,255,.5);width:0}
  #xtc-vprev .ctl .pl{position:absolute;left:0;top:0;bottom:0;border-radius:2px;background:#fff;width:0}
  #xtc-vprev .ctl .th{position:absolute;top:50%;width:14px;height:14px;margin:-7px 0 0 -7px;border-radius:50%;background:#fff;box-shadow:0 1px 4px rgba(0,0,0,.4);left:0;transition:transform .12s}
  #xtc-vprev.drag .ctl .th,#xtc-vprev .ctl .hit:hover .th{transform:scale(1.25)}
  #xtc-vprev .msg{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#fff;font-size:12px;pointer-events:none}
  #xtc-table tbody tr{transition:opacity .2s,background .2s}
  #xtc-table tr.xtc-more td{text-align:center;color:#8f959e;padding:14px 0;font-size:13px}
  #xtc-table tbody tr.xtc-mx{cursor:pointer}#xtc-table tbody tr.xtc-mx td{background:#f4f7ff}#xtc-table tbody tr.xtc-mx:hover td{background:#eaf0ff}
  #xtc-table .mxav{display:inline-flex;margin-right:6px;isolation:isolate}#xtc-table .mxav img{width:36px;height:36px;border-radius:50%;border:2px solid #fff;position:relative}
  #xtc-table .mxn{font-size:14px}#xtc-table .mxc{margin-left:6px;font-size:12px;color:#3370ff;background:#e1eaff;border-radius:4px;padding:1px 6px}#xtc-table .mxt{margin-left:6px;font-size:12px;color:#3370ff}
  #xtc-table tbody tr[data-mem] td{background:#fafbff}#xtc-table tbody tr[data-mem] td:first-child{padding-left:28px;box-shadow:inset 3px 0 0 #b9c9ff}
  #xtc-table tbody tr.xtc-fav td{background:#fff8d6}
  #xtc-table tbody tr.xtc-fav:hover td{background:#fff3bf}
  #xtc-table.xtc-dim tbody tr:not(.xtc-cur){opacity:.3}
  #xtc-menu{position:fixed;z-index:100000;min-width:150px;background:#fff;border-radius:8px;box-shadow:0 6px 24px rgba(0,0,0,.18);padding:4px 0;font-size:13px;color:#1f2329;transform-origin:0 0}
  #xtc-menu .hd{padding:6px 14px;color:#8f959e;font-size:12px;border-bottom:1px solid #f0f1f2;margin-bottom:2px;max-width:260px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  #xtc-menu .it{padding:7px 14px;cursor:pointer}#xtc-menu .it:hover{background:#f5f6f7}#xtc-menu .it.danger{color:#f54a45}
  #xtc-menu .lst{max-height:320px;overflow:auto}#xtc-menu .row{display:flex;justify-content:space-between;gap:16px;padding:6px 14px}#xtc-menu .row a{color:#3370ff;cursor:pointer}
  .xtc-au .xtc-big{margin-left:18px;flex-shrink:0;align-self:center;display:inline-flex;align-items:center;min-width:64px;min-height:30px;padding:3px 12px;box-sizing:border-box;border-radius:8px;font-size:14px;font-weight:600;cursor:pointer;border:1px dashed #d0d3d6;color:#c2c6cc;background:transparent;opacity:0;transition:opacity .15s}
  #xtc-table tbody tr:hover .xtc-big,.xtc-au .xtc-big.has,.xtc-au .xtc-big.edit{opacity:1}
  .xtc-au .xtc-big.has{border:1.5px solid #ff4d6a;color:#ff2d55;background:#fff1f3}
  .xtc-au .xtc-big.edit{border:1.5px solid #3370ff;background:#fff;padding:0 6px}
  .xtc-au .xtc-big input{border:0;outline:none;width:110px;font-size:14px;font-weight:600;color:#1f2329;background:transparent}
  .xtc-tag.mine{background:#e8f0ff;color:#3370ff}
  #xtc-toast{position:fixed;right:20px;bottom:20px;background:#1f2329;color:#fff;padding:8px 14px;border-radius:6px;z-index:99999}
  `;
  function dsyncHtml() { const nv = PW.__xtcNewVer; let rt = false; try { rt = hhJob.rt(); } catch (e) {} return (nv ? `<a class="xtc-upd">有新版 v${nv}，点此更新</a>　` : '') + 'v' + XTC_VER + (PW.__xtcSyncTxt ? ' · ' + String(PW.__xtcSyncTxt).replace(/[<>&]/g, '') : '') + (rt ? ' · 实时 ✓' : ''); }   // 电脑卡片右上角：版本 + 云同步 + 实时通道状态
  function toast(t) { const e = document.createElement('div'); e.id = 'xtc-toast'; e.textContent = t; document.body.appendChild(e); setTimeout(() => e.remove(), 3000); }

  const COLS = [
    { k: 'nick', t: '达人信息', nosort: true },
    { k: 'since', t: '经营时间' },
    { k: 'mcn', t: 'MCN', nosort: true },
    { k: 'cust', t: '客户/推广产品', nosort: true },
    { k: 'low', t: '客单价（取最低价）' },
    { k: 'orders', t: '近30天销量 / 投稿数' },
    { k: 'income', t: '月收入估算' },
    { k: 'cpm', t: 'CPM' },
  ];
  const sortVal = (a, k) => (k === 'low' ? (a.low ? a.low[1] : 0) : k === 'since' ? (a.isMx ? Math.max(...a.members.map(m => sinceVal(String(m.id)))) : sinceVal(String(a.id))) : a[k] || 0);

  function custHtml(a) {
    const mine = tagsOfAuthor(a.id).slice(0, 8).map(x => `<span class="xtc-tag mine" title="你打的标签">${esc(x)}</span>`).join(' ');
    return mine || '<span class="xtc-sub">—</span>';
  }

  // ---------- 矩阵号合并：名字开头 ≥3 个字相同且同 MCN，或开头 ≥4 个字相同且同最低报价 → 一组；同一个真头像（不算 noface/默认头像）的也归一组 ----------
  // （v3.36：以前开头 3 个字 + 同价就合并，报价多是 2000/5000/1 万这类整数，「一只小鱼」「一只小熊」都报 1 万就被并成一组）
  const mxMcn = a => { const m = a.id in mcnCache ? mcnCache[a.id] : a.mcn; return m && !/花火计划个人UP主|无\/独立/.test(m) ? m : ''; };
  const mxNick = a => String(a.nick || '').replace(/\s+/g, '');
  function lcp(ns) { let p = ns[0] || ''; for (const n of ns) while (p && !n.startsWith(p)) p = p.slice(0, -1); return p; }
  function groupMatrix(rows) {
    const par = rows.map((_, i) => i), f = i => (par[i] === i ? i : (par[i] = f(par[i]))), u = (i, j) => { par[f(i)] = f(j); };
    const byPre = new Map(), byAva = new Map();
    rows.forEach((a, i) => {
      const n = mxNick(a); if (n.length >= 4) { const k = n.slice(0, 3); (byPre.get(k) || byPre.set(k, []).get(k)).push(i); }
      if (a.avatar && !/noface|default/i.test(a.avatar)) { const k = String(a.avatar).replace(/^https?:/, '').replace(/@.*$/, ''); (byAva.get(k) || byAva.set(k, []).get(k)).push(i); }
    });
    for (const ids of byPre.values()) for (let x = 0; x < ids.length; x++) for (let y = x + 1; y < ids.length; y++) {
      const A = rows[ids[x]], B = rows[ids[y]];
      if ((mxMcn(A) && mxMcn(A) === mxMcn(B)) || (A.low && B.low && A.low[1] === B.low[1] && mxNick(A).slice(0, 4) === mxNick(B).slice(0, 4))) u(ids[x], ids[y]);
    }
    for (const ids of byAva.values()) for (let x = 1; x < ids.length; x++) u(ids[0], ids[x]);
    const g = new Map(); rows.forEach((a, i) => { const r = f(i); (g.get(r) || g.set(r, []).get(r)).push(a); });
    const out = [], done = new Set();
    rows.forEach((a, i) => {   // 组放在它排序最靠前的成员的位置
      const r = f(i), ms = g.get(r); if (ms.length < 2) { out.push(a); return; } if (done.has(r)) return; done.add(r);
      const pre = lcp(ms.map(mxNick)), sum = k => ms.reduce((t, m) => t + (m[k] > 0 ? m[k] : 0), 0);
      const lows = ms.filter(m => m.low), low = lows.length ? lows.reduce((x, y) => (y.low[1] < x.low[1] ? y : x)).low : null;
      const gid = 'mx_' + ms.map(m => m.id).sort().join('_').slice(0, 60);
      out.push({ isMx: true, id: gid, members: ms, nick: pre.length >= 2 ? pre : mxNick(ms[0]).slice(0, 4) + '…', avatar: ms[0].avatar, mcn: mxMcn(ms[0]),
        follower: sum('follower'), income: sum('income'), orders: ms.some(m => m.orders < 0) && !ms.some(m => m.orders >= 0) ? -1 : sum('orders'), pending: ms.filter(m => m.orders < 0).length, posts30: sum('posts30'), totalOrders: sum('totalOrders'),
        low, cpm: 0, tags: ms[0].tags, city: ms[0].city });
    });
    return out;
  }
  const flatRows = rows => rows.flatMap(a => (a.isMx ? a.members : [a]));
  function mxRowHtml(g) {
    const open = mxOpen.has(g.id), ms = g.members;
    const lows = [...new Set(ms.filter(m => m.low).map(m => m.low[1]))].sort((x, y) => x - y);
    const ava = ms.slice(0, 3).map((m, i) => `<img src="${/^https:\/\//.test(m.avatar || '') ? esc(m.avatar) : ''}" style="margin-left:${i ? -14 : 0}px;z-index:${3 - i}">`).join('');
    return `<tr class="xtc-mx${open ? ' open' : ''}" data-gid="${g.id}">
      <td><div class="xtc-au"><span class="mxav">${ava}</span><div><b class="mxn">${esc(g.nick)}</b><span class="mxc">矩阵 · ${ms.length} 个号</span> <a class="mxt">${open ? '收起 ▲' : '展开 ▼'}</a>
        <div class="xtc-sub">合计 ${W(g.follower)} 粉${g.tags ? ' · ' + esc(g.tags) : ''}${g.city ? ' · ' + esc(g.city) : ''}</div></div></div></td>
      <td><span class="xtc-sub">—</span></td><td>${g.mcn ? esc(g.mcn) : '<span class="xtc-sub">—</span>'}</td><td><span class="xtc-sub">—</span></td>
      <td>${g.low ? `<span class="xtc-low">${g.low[0]} ${Y(g.low[1])}</span>` : '-'}<div class="xtc-sub">${lows.length > 1 ? `各号 ${Y(lows[0])}~${Y(lows[lows.length - 1])}` : '各号同价'}</div></td>
      <td>${g.orders < 0 ? '<span class="xtc-sub">查询中…</span>' : `${g.pending ? '已知 ' : ''}<b>${g.orders}</b> 单`} / ${g.posts30} 条<div class="xtc-sub">${g.orders >= 0 && g.pending ? `另 ${g.pending} 个号查询中` : g.totalOrders ? '历史商单合计 ' + g.totalOrders + ' 个' : ''}</div></td>
      <td class="xtc-inc">${g.orders < 0 ? '<span class="xtc-sub">查询中…</span>' : Y(g.income)}<div class="xtc-sub">${g.orders >= 0 && g.pending ? `${ms.length - g.pending} 个号已知，${g.pending} 个查询中未计入` : ms.length + ' 个号合计'}</div></td><td><span class="xtc-sub">—</span></td></tr>`
      + ms.map(m => rowHtml(m).replace('<tr ', `<tr data-mem="${g.id}"${open ? '' : ' style="display:none"'} `)).join('');
  }
  // ---- 抖音主页联系方式（v3.49）：星图 core_user_id = 抖音 user_id；本机中转（tools/xingtu/dyc.js）用已登录抖音的后台浏览器查主页简介 + 合集名，
  // 挑出像联系方式的片段接在第二行后面。只在电脑上（直连 127.0.0.1:17893，星图页面没有 Gist 令牌拿不到隧道地址）；结果缓存 7 天
  const DYC_K = 'xtcols_dyc_v1', DYC_TTL = 7 * 864e5;
  let dycMap = {}; try { dycMap = JSON.parse(localStorage.getItem(DYC_K) || '{}') || {}; } catch (e) {}
  const dycNeed = new Set(); let dycT = 0, dycRounds = 0, dycBusy = false, dycDownUntil = 0, dycRvAt = 0, dycRvDue = false;   // dycDownUntil：中转连不上时，这个时间之前不再请求（重画只记下要问谁）
  // dycRvAt：上次从中转拿到规则版本 rv 的时间。眼前的达人全在本地缓存里时插件不会去问中转，也就不知道规则改了：每 30 分钟最多空问一次（uids 为空，中转只回 rv）
  function dycHtml(uid) {
    if (SITE === 'hh' || MOB || !uid) return '';
    const v = dycMap[uid];
    if (!v || Date.now() - v[1] > DYC_TTL) { dycNeed.add(String(uid)); if (Date.now() >= dycDownUntil) { clearTimeout(dycT); dycT = setTimeout(dycAsk, 400); } return ''; }
    if (Date.now() - dycRvAt > 30 * 60e3 && Date.now() >= dycDownUntil && !dycRvDue) { dycRvDue = true; clearTimeout(dycT); dycT = setTimeout(dycAsk, 400); }
    if (!v[0].length) return '';
    const full = v[0].join('\n');
    return ` · <span class="xtc-dyc" data-c="${esc(full)}" title="主页联系方式（点一下复制）：&#10;${esc(full)}">📇 ${esc(v[0][0])}${v[0].length > 1 ? ` <i>+${v[0].length - 1}</i>` : ''}</span>`;
  }
  async function dycAsk() {
    if (dycBusy || (!dycNeed.size && !dycRvDue)) return; dycBusy = true;
    const uids = [...dycNeed].slice(0, 80);
    try {
      const r = await F.call(PW, 'http://127.0.0.1:17893/dyc', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ uids }), cache: 'no-store' });
      const j = await r.json(); let got = 0; dycRvAt = Date.now(); dycRvDue = false;
      if (j.rv && dycMap.__rv !== j.rv) { dycMap = { __rv: j.rv }; got++; }   // 中转的识别规则改了（dyc.js RULE_V）：丢掉旧结果，重画时眼前的达人重新问（只问看得到的）
      for (const [u, c] of Object.entries(j.data || {})) { if (!/^\d{1,20}$/.test(u) || !Array.isArray(c)) continue; dycMap[u] = [c.map(x => String(x).slice(0, 60)).slice(0, 3), Date.now()]; dycNeed.delete(u); if (c.length) got++; }
      const ks = Object.keys(dycMap).filter(k => k !== '__rv'); if (ks.length > 3000) ks.sort((a, b) => dycMap[a][1] - dycMap[b][1]).slice(0, ks.length - 3000).forEach(k => delete dycMap[k]);
      lsSet(DYC_K, JSON.stringify(dycMap));
      if (got) schedule();
      if (j.pending > 0 && ++dycRounds < 60) { dycBusy = false; clearTimeout(dycT); dycT = setTimeout(dycAsk, 4000); return; }
    } catch (e) { /* 中转没开：不显示，过 2 分钟再试（只为问 rv 的那次不重试，30 分钟后再问） */ dycDownUntil = Date.now() + 120000; dycRvDue = false; dycRvAt = Date.now(); clearTimeout(dycT); if (dycNeed.size) dycT = setTimeout(dycAsk, 120000); }
    dycRounds = 0; dycBusy = false;
  }
  document.addEventListener('click', e => {
    const d = e.target.closest && e.target.closest('.xtc-dyc'); if (!d) return;
    e.preventDefault(); e.stopPropagation();
    navigator.clipboard.writeText(d.dataset.c || '').then(() => toast('已复制联系方式'), () => toast(d.dataset.c || ''));
  }, true);
  // ---- 抖音主页卡片（v3.50）：电脑上鼠标停在第二行，弹出像抖音 App 个人主页的卡片（背景、头像、抖音号、获赞关注粉丝、完整简介、IP/地区、合集）
  let dypEl = null, dypUid = '', dypShowT = 0, dypHideT = 0;
  const dypHide = () => { clearTimeout(dypShowT); clearTimeout(dypHideT); dypHideT = setTimeout(() => { if (dypEl) dypEl.remove(); dypEl = null; dypUid = ''; }, 250); };
  function dypHtml(uid, p, c) {
    if (!p) return '<div class="dyp-msg">没查到这个号的抖音主页</div>';
    const hl = new Set(c || []), lines = String(p.sig || '').split('\n');
    const sig = lines.map(l => (t => t.length > 1 && [...hl].some(h => h && (h.includes(t.slice(0, 20)) || t.includes(h.slice(0, 12)))))(l.replace(/\s+/g, ' ').trim()) ? `<mark>${esc(l)}</mark>` : esc(l)).join('<br>');
    const tags = [p.gender === 1 ? '♂' + (p.age ? ' ' + p.age + '岁' : '') : p.gender === 2 ? '♀' + (p.age ? ' ' + p.age + '岁' : '') : p.age ? p.age + '岁' : '', p.ip ? 'IP：' + p.ip : '', p.loc, p.verify].filter(Boolean);
    const img = u => /^https:\/\/[\w.-]+\.(douyinpic|byteimg|bytedance|pstatp)\.com\//.test(u || '') ? esc(u) : '';
    return `<div class="dyp-cv"${img(p.cover) ? ` style="background-image:url('${img(p.cover)}')"` : ''}><div class="dyp-sh"></div>
        <img class="dyp-av" src="${img(p.av)}" referrerpolicy="no-referrer"><div class="dyp-nm">${esc(p.nick)}${p.live ? ' <span class="dyp-live">直播中</span>' : ''}</div>
        ${p.dyid ? `<div class="dyp-id" data-c="${esc(p.dyid)}" title="点一下复制">抖音号：${esc(p.dyid)} ⧉</div>` : ''}</div>
      <div class="dyp-st"><span><b>${W(p.fav)}</b>获赞</span><span><b>${W(p.fol)}</b>关注</span><span><b>${W(p.fans)}</b>粉丝</span><span><b>${W(p.works)}</b>作品</span></div>
      ${sig ? `<div class="dyp-sg">${sig}</div>` : '<div class="dyp-sg dyp-none">（没写简介）</div>'}
      ${tags.length ? `<div class="dyp-tg">${tags.map(t => `<span>${esc(t)}</span>`).join('')}</div>` : ''}
      ${(p.mixes || []).length ? `<div class="dyp-mx">${p.mixes.map(m => `<span title="${esc(m.n)}">▤ ${esc(m.n)}${m.e ? ` <i>${m.e}集</i>` : ''}</span>`).join('')}</div>` : ''}
      <div class="dyp-ft"><a href="https://www.douyin.com/user/${encodeURIComponent(p.sec || '')}" target="_blank" rel="noopener">打开抖音主页 ↗</a></div>`;
  }
  const DYP_SEL = '#xtc-table .xtc-au .xtc-sub[data-uid]';
  // 卡片挂在哪一行：表格重画后第二行换成了新节点，按 uid 重新找（v3.52：以前一直用悬停时那个旧节点，重画后量出来是 0，卡片跳到左上角）
  function dypPlace(uid, sub) {
    if (!dypEl) return;
    const s = sub && sub.isConnected ? sub : [...document.querySelectorAll(DYP_SEL)].find(e => e.dataset.uid === uid);
    if (!s) return;   // 这一行已不在表格里：卡片留在原处
    const r = s.getBoundingClientRect(), h = dypEl.offsetHeight || 420; dypEl.style.left = Math.min(innerWidth - 376, Math.max(8, r.left)) + 'px'; dypEl.style.top = (r.bottom + 6 + h > innerHeight ? Math.max(8, r.top - 6 - h) : r.bottom + 6) + 'px';
  }
  async function dypShow(sub) {
    const uid = sub.dataset.uid; if (!uid) return;
    clearTimeout(dypHideT);
    if (!dypEl) { dypEl = document.createElement('div'); dypEl.id = 'xtc-dyp'; document.body.appendChild(dypEl); dypEl.onmouseenter = () => clearTimeout(dypHideT); dypEl.onmouseleave = dypHide;
      dypEl.addEventListener('click', e => { const d = e.target.closest('.dyp-id'); if (!d) return; navigator.clipboard.writeText(d.dataset.c || '').then(() => toast('已复制抖音号'), () => {}); }); }
    dypUid = uid;
    const place = () => dypPlace(uid, sub);
    dypEl.innerHTML = '<div class="dyp-msg">正在查抖音主页…</div>'; place();
    for (let i = 0; i < 20; i++) {
      let j; try { j = await (await F.call(PW, 'http://127.0.0.1:17893/dyc', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ uids: [uid], full: 1 }), cache: 'no-store' })).json(); }
      catch (e) { if (dypEl && dypUid === uid) { dypEl.innerHTML = '<div class="dyp-msg">连不上这台电脑上的收入视角中转（tools/xingtu/rt_relay.js）</div>'; place(); } return; }
      if (!dypEl || dypUid !== uid) return;
      if (j.prof && uid in j.prof) {
        const c = (j.data || {})[uid] || [];
        if (!dycMap[uid] || JSON.stringify(dycMap[uid][0]) !== JSON.stringify(c)) { dycMap[uid] = [c.slice(0, 3), Date.now()]; lsSet(DYC_K, JSON.stringify(dycMap)); schedule(); }
        dypEl.innerHTML = dypHtml(uid, j.prof[uid], c); place(); return;
      }
      await new Promise(r => setTimeout(r, 1500));
    }
    if (dypEl && dypUid === uid) { dypEl.innerHTML = '<div class="dyp-msg">查得有点慢，稍后再悬停一次</div>'; place(); }
  }
  document.addEventListener('mouseover', e => {
    if (MOB || SITE === 'hh') return; const sub = e.target && e.target.closest && e.target.closest(DYP_SEL); if (!sub) return;
    if (dypUid === sub.dataset.uid && dypEl) { clearTimeout(dypHideT); return; }
    clearTimeout(dypShowT); dypShowT = setTimeout(() => dypShow(sub), 300);
  });
  // 离开第二行就收起：委托在 document 上（v3.52：以前 onmouseleave 只绑在第一次悬停的节点上，表格重画后新节点没绑，卡片一直挂着）；移进卡片本身不收
  document.addEventListener('mouseout', e => {
    if (MOB || SITE === 'hh') return; const sub = e.target && e.target.closest && e.target.closest(DYP_SEL); if (!sub) return;
    const to = e.relatedTarget; if (to && (sub.contains(to) || (dypEl && dypEl.contains(to)))) return;
    dypHide();
  });
  function rowHtml(a) {
    if (a.isMx) return mxRowHtml(a);
    const home = SITE === 'hh' ? `https://huahuo.bilibili.com/#/upper/page/${a.id}` : `https://www.xingtu.cn/ad/creator/author-homepage/douyin-video/${a.id}`;
    const unk = a.orders < 0;   // 花火：近30天商单数还在后台补查
    const mcnV = a.id in mcnCache ? mcnCache[a.id] : SITE === 'hh' ? a.mcn : undefined;
    const mcn = mcnV === undefined || (mcnV === null && SITE !== 'hh') ? '<span class="xtc-sub">悬停名字后加载</span>' : !mcnV || /花火计划个人UP主/.test(mcnV) ? '<span class="xtc-sub">无/独立</span>' : esc(mcnV);
    const price = [a.zhi ? `植入 ${Y(a.zhi)}` : '', a.ding ? `定制 ${Y(a.ding)}` : ''].filter(Boolean).join('<br>');
    const lowTxt = a.low ? `<span class="xtc-low">${a.low[0]} ${Y(a.low[1])}</span>` : '-';
    const posts = a.posts30 + (a.postsCapped ? '+' : '');
    return `<tr data-id="${a.id}"${favs[String(a.id)] ? ' class="xtc-fav"' : ''}>
      <td><div class="xtc-au"><img src="${/^https:\/\//.test(a.avatar || '') ? esc(a.avatar) : ''}" loading="lazy"><div><a class="xtc-nick" data-id="${a.id}" href="${home}" target="_blank">${esc(a.nick)}</a><span class="xtc-mi"> <span class="xtc-dot">·</span> ${a.orders < 0 ? '月入查询中' : '月入¥' + Math.round(a.income)}</span>
        <div class="xtc-sub"${SITE !== 'hh' && a.uid ? ` data-uid="${esc(a.uid)}"` : ''}>${W(a.follower)} 粉 · ${esc(a.tags)}${a.city ? ' · ' + esc(a.city) : ''}${dycHtml(a.uid)}</div></div>${bigHtml(String(a.id))}</div></td>
      <td class="xtc-since" data-id="${a.id}">${sinceCell(String(a.id))}</td>
      <td>${mcn}</td>
      <td>${custHtml(a)}</td>
      <td>${lowTxt}<div class="xtc-sub">${price}${a.ecomAov ? '<br>带货客单价 ' + esc(a.ecomAov) : ''}${(a.otherPrices || []).map(([k, v]) => '<br>' + esc(k) + ' ' + Y(v)).join('')}</div></td>
      <td>${unk ? '<span class="xtc-sub">查询中…</span>' : `<b>${a.orders}</b> 单`} / ${posts} 条<div class="xtc-sub">${a.totalOrders ? '历史商单 ' + a.totalOrders + ' 个' : ''}${a.histPrices.length ? '近期成交价 ' + Y(Math.min(...a.histPrices)) + '~' + Y(Math.max(...a.histPrices)) : ''}</div></td>
      <td class="xtc-inc">${unk ? '<span class="xtc-sub">查询中…</span>' : Y(a.income)}<div class="xtc-sub">${a.low && !unk ? `${Y(a.low[1])} × ${a.orders} 单` : ''}</div></td>
      <td>${a.cpm ? a.cpm.toFixed(1) : '-'}<div class="xtc-sub">${a.low ? a.low[0] + '视频预期' : ''}</div></td>
    </tr>`;
  }

  // 以星图原生列表（已隐藏）里实际显示的达人为准
  function nativeNicks(list) {
    if (SITE === 'hh') {
      const names = [...list.querySelectorAll('.upper-square-basic-info__title')].map(e => e.textContent.trim());
      if (names.length) return names;
      return list.querySelector('.bd-table__empty-block, .bd-table__empty-text') ? [] : null;
    }
    const body = [...list.querySelectorAll(':scope > .section-wrapper')].find(e => !e.classList.contains('sticky-header'));
    if (!body) { const nd = list.querySelector('.no-data'); return nd && nd.offsetParent !== null ? [] : null; }
    return [...body.querySelectorAll('.author-nickname')].map(e => e.textContent.trim());
  }
  const nativeParts = list => SITE === 'hh' ? [...list.children] : [...list.querySelectorAll(':scope > .section-wrapper')];
  function syncFromDom(list) {
    const nicks = nativeNicks(list);
    if (nicks === null) return;
    if (!nicks.length) { const nd = list.querySelector(SITE === 'hh' ? '.bd-table__empty-block, .bd-table__empty-text' : '.no-data'); if (nd && (SITE === 'hh' || getComputedStyle(nd).display !== 'none')) { srcPage = []; view = null; } return; }
    // 原生列表是虚拟滚动，隐藏时只渲染出几行；这几行都在当前数据里就不动
    const has = arr => { const set = new Set(arr.map(a => a.nick)); return nicks.every(n => set.has(n)); };
    if (has(srcPage)) return;
    for (let i = responses.length - 1; i >= 0; i--) if (has(responses[i].list)) { const r = responses[i]; srcPage = r.list; view = { fk: r.fk, pk: r.pk, page: r.page, limit: r.limit }; sortKey = 'income'; sortDir = -1; return; }
  }
  // 手机：收入视角放在一层全屏面板里；点「筛选条件」露出原页面调条件，再点「看结果」回来
  let mobShell = null, mobShowNative = false;
  function mobEnsure(wrap) {
    if (!MOB) return;
    if (!mobShell) {
      mobShell = document.createElement('div'); mobShell.id = 'xtc-m';
      mobShell.innerHTML = `<div class="mtop"><div><b>${PN} · 收入视角</b><div id="xtc-mver"></div></div><span class="mbtns">${SITE === 'hh' ? '<button class="mul">UP主清单</button>' : ''}<button class="mf">筛选条件</button></span></div><div class="mbody"></div>`;
      document.body.appendChild(mobShell); setTimeout(() => PW.__xtcFixZoom && PW.__xtcFixZoom(), 300);
      const fab = document.createElement('button'); fab.id = 'xtc-mfab'; fab.textContent = '看结果'; document.body.appendChild(fab);
      mobShell.querySelector('.mf').onclick = () => { mobShowNative = true; mobSync(); };
      const ul = mobShell.querySelector('.mul'); if (ul) ul.onclick = () => { mobShowNative = true; mobSync(); location.hash = '#/uplist/index'; };
      fab.onclick = () => { if (SITE === 'hh' && !/upper\/index\/content/.test(location.hash)) location.hash = '#/upper/index/content'; if (!enabled) { enabled = true; localStorage.setItem('xtcols_off', '0'); } mobShowNative = false; mobSync(); render(); };
    }
    const body = mobShell.querySelector('.mbody'); if (wrap.parentElement !== body) body.appendChild(wrap);
    mobSync();
  }
  // 手机版花火「UP主清单」列表页、详情页：电脑版宽表格改成一张张卡片（列名写在每个字段上面，空字段不显示）
  const UL_CSS = `
  html.xtc-mob body{min-width:0!important;overflow-x:hidden}
  html.xtc-mob:is(.xtc-ul,:has(.uplist-page),:has(.uplist-detail-page)) .layout-wrapper,html.xtc-mob:is(.xtc-ul,:has(.uplist-page),:has(.uplist-detail-page)) .content-wrapper-outer,html.xtc-mob .uplist-page,html.xtc-mob .uplist-detail-page{min-width:0!important;width:100%!important;max-width:100vw!important;margin:0!important;box-sizing:border-box}
  html.xtc-mob:is(.xtc-ul,:has(.uplist-page),:has(.uplist-detail-page)),html.xtc-mob:is(.xtc-ul,:has(.uplist-page),:has(.uplist-detail-page)) body{overflow-x:hidden!important;max-width:100vw!important}
  html.xtc-mob:is(.xtc-ul,:has(.uplist-page),:has(.uplist-detail-page)) .nav-wrapper,html.xtc-mob:is(.xtc-ul,:has(.uplist-page),:has(.uplist-detail-page)) .alert-tips-content,html.xtc-mob:is(.xtc-ul,:has(.uplist-page),:has(.uplist-detail-page)) .adx-chat-entry-icon,html.xtc-mob:is(.xtc-ul,:has(.uplist-page),:has(.uplist-detail-page)) .ai-chat-helper,html.xtc-mob .uplist-page .filter-section .divider,html.xtc-mob .uplist-detail-tag{display:none!important}
  html.xtc-mob :is(.uplist-page,.uplist-detail-page) :is(.up-info,.upper-square-content-tags,.action-btns,.title-right,.bd-breadcrumb){min-width:0!important;max-width:100%!important;flex-wrap:wrap!important}
  html.xtc-mob :is(.uplist-page,.uplist-detail-page) :is(.up-info,.upper-square-content-tags,.bd-breadcrumb) *{min-width:0;overflow-wrap:anywhere}
  html.xtc-mob :is(.uplist-page,.uplist-detail-page){padding:10px 10px 90px!important}
  html.xtc-mob :is(.uplist-detail-content,.uplist-header,.upper-table-wrapper,.top-section,.header-title-area,.header-info-area,.info-text-wrapper,.meta-text,.breadcrumb-nav,.pagination-wrapper){width:auto!important;min-width:0!important;max-width:100%!important;box-sizing:border-box}
  html.xtc-mob .uplist-detail-content{padding:12px!important;border-radius:12px}
  html.xtc-mob .uplist-header{padding:0 0 8px!important}
  html.xtc-mob .header-title-area{display:flex!important;flex-wrap:wrap!important;gap:8px}
  html.xtc-mob .header-title-area .title-right{width:100%!important;display:flex!important;flex-wrap:wrap!important;gap:6px;justify-content:flex-start!important}
  html.xtc-mob .header-title-area .title-right>*{margin:0!important}
  html.xtc-mob .uplist-page .page-title{font-size:20px!important;margin-bottom:8px!important}
  html.xtc-mob .uplist-page .filter-section{display:flex!important;flex-wrap:wrap!important;gap:8px!important}
  html.xtc-mob .uplist-page .filter-section>*{width:100%!important;max-width:100%!important;margin:0!important;flex:1 1 100%!important}
  html.xtc-mob .uplist-page .filter-section>*:last-child{flex:0 0 auto!important;width:auto!important}
  html.xtc-mob :is(.uplist-page,.uplist-detail-page) .bd-table{width:100%!important;background:none!important}
  html.xtc-mob :is(.uplist-page,.uplist-detail-page) .bd-table::before,html.xtc-mob :is(.uplist-page,.uplist-detail-page) .bd-table__inner-wrapper::before{display:none!important}
  html.xtc-mob :is(.uplist-page,.uplist-detail-page) :is(.bd-table__header-wrapper,colgroup,[class*=bd-table__fixed]){display:none!important}
  html.xtc-mob :is(.uplist-page,.uplist-detail-page) :is(.bd-table__inner-wrapper,.bd-table__body-wrapper,.bd-scrollbar,.bd-scrollbar__wrap,.bd-scrollbar__view,table.bd-table__body,table.bd-table__body tbody){display:block!important;width:100%!important;height:auto!important;max-height:none!important;overflow:visible!important}
  html.xtc-mob :is(.uplist-page,.uplist-detail-page) tr.bd-table__row{display:grid!important;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:8px 12px;background:#fff!important;border-radius:12px;padding:12px!important;margin:0 0 10px;box-shadow:0 1px 4px rgba(0,0,0,.08);width:auto!important}
  html.xtc-mob .uplist-detail-page tr.bd-table__row{box-shadow:0 0 0 1px #eef0f3}
  html.xtc-mob :is(.uplist-page,.uplist-detail-page) tr.bd-table__row>td{display:block!important;width:auto!important;padding:0!important;border:0!important;position:static!important;background:none!important;min-width:0;font-size:13px}
  html.xtc-mob :is(.uplist-page,.uplist-detail-page) tr.bd-table__row>td .cell{padding:0!important;white-space:normal!important;width:auto!important;overflow:visible!important;word-break:break-all}
  html.xtc-mob :is(.uplist-page,.uplist-detail-page) tr.bd-table__row>td:first-child,html.xtc-mob :is(.uplist-page,.uplist-detail-page) tr.bd-table__row>td.xtc-ulw{grid-column:1/-1}
  html.xtc-mob :is(.uplist-page,.uplist-detail-page) tr.bd-table__row>td[data-lb]:not(:first-child):not(.xtc-ulop)::before{content:attr(data-lb);display:block;color:#9499a0;font-size:11px;margin-bottom:2px}
  html.xtc-mob :is(.uplist-page,.uplist-detail-page) tr.bd-table__row>td.xtc-ule{display:none!important}
  html.xtc-mob :is(.uplist-page,.uplist-detail-page) td.xtc-ulop{grid-column:1/-1;border-top:1px solid #f0f1f3!important;padding-top:8px!important}
  html.xtc-mob :is(.uplist-page,.uplist-detail-page) td.xtc-ulop .action-btns{display:flex!important;flex-wrap:wrap!important;gap:6px!important;justify-content:flex-start!important}
  html.xtc-mob :is(.uplist-page,.uplist-detail-page) td.xtc-ulop .bd-button{margin:0!important;padding:6px 12px!important;height:auto!important;border:1px solid #e3e5e7!important;border-radius:8px!important}
  html.xtc-mob :is(.uplist-page,.uplist-detail-page) .bd-table__empty-block{width:100%!important}
  html.xtc-mob :is(.uplist-page,.uplist-detail-page) .bd-scrollbar__bar.is-horizontal{display:none!important}
  html.xtc-mob :is(.uplist-page,.uplist-detail-page) .pagination-wrapper{position:static!important;inset:auto!important;transform:none!important;margin-top:8px!important;background:none!important}
  html.xtc-mob .pagination-wrapper .bd-pagination{flex-wrap:wrap!important;justify-content:center!important;gap:4px}
  `;
  // 手机：给弹出的筛选面板写标题（data-xtt，CSS 显示在面板顶部）。顶层面板 = 点的那个筛选项名；面板里的小下拉 = 它前面那行小标题
  if (MOB) {
    const visPops = () => [...document.querySelectorAll('.bd-popper')].filter(p => !p.classList.contains('is-dark') && getComputedStyle(p).display !== 'none' && p.getBoundingClientRect().height > 2);
    const trigName = t => t.closest('.favorites-list-select') ? '我的清单' : (t.innerText || t.textContent || '').trim().split('\n')[0].replace(/\s*[·•]\s*\d+\s*$/, '').replace(/\s+/g, ' ').trim().slice(0, 20);
    const nestedName = t => {
      for (let e = t; e && !(e.classList && e.classList.contains('drop-select-popover')); e = e.parentElement)
        for (let x = e.previousElementSibling; x; x = x.previousElementSibling) { const tx = (x.textContent || '').trim().replace(/\s+/g, ' '); if (tx && tx.length <= 16 && !x.querySelector('input,.bd-select,.bd-checkbox')) return tx; }
      return '';
    };
    document.addEventListener('click', e => {
      if (!e.target.closest || e.target.closest('#xtc-m,#xtc-pop,#xtc-menu')) return;
      const inPop = e.target.closest('.bd-popper.drop-select-popover');
      const trig = e.target.closest(inPop ? '.bd-select,.bd-cascader,.simple-select' : '.drop-select,.bd-select');
      if (!trig) return;
      const name = inPop ? nestedName(trig) : trigName(trig); if (!name) return;
      [40, 250, 700].forEach(ms => setTimeout(() => {
        const vis = visPops();
        const tg = inPop ? vis.filter(p => p !== inPop && (inPop.contains(p) || /bd-select-dropdown|bd-cascader__dropdown/.test(p.className))).pop()
          : vis.filter(p => (p.classList.contains('drop-select-popover') || p.classList.contains('bd-select__popper')) && !(p.parentElement && p.parentElement.closest('.bd-popper'))).pop();
        if (tg && tg.getAttribute('data-xtt') !== name) tg.setAttribute('data-xtt', name);
      }, ms));
    }, true);
  }
  function mobUplist() {
    const on = MOB && SITE === 'hh' && /#\/uplist\//.test(location.hash);
    document.documentElement.classList.toggle('xtc-ul', on);
    if (!document.getElementById('xtc-ulstyle') && document.head) { const s = document.createElement('style'); s.id = 'xtc-ulstyle'; s.textContent = UL_CSS; document.head.appendChild(s); }   // 一直挂着：在 SPA 里切到清单页的那一瞬间也不会先按电脑版宽度排（手机会把页面撑宽且缩不回去）
    if (!on) return;
    document.querySelectorAll('.uplist-page .bd-table, .uplist-detail-page .bd-table').forEach(t => {
      const lb = [...t.querySelectorAll('.bd-table__header th')].map(th => th.innerText.trim());
      t.querySelectorAll('.bd-table__body tr.bd-table__row').forEach(tr => [...tr.children].forEach((td, i) => {
        const l = lb[i] || ''; if (td.dataset.lb !== l) td.dataset.lb = l;
        const tx = td.innerText.trim(), op = l === '操作' || !!td.querySelector('.action-btns');
        td.classList.toggle('xtc-ulop', op);
        td.classList.toggle('xtc-ule', !op && i > 0 && (!tx || /^[-–—]+$/.test(tx)) && !td.querySelector('img'));
        td.classList.toggle('xtc-ulw', !op && i > 0 && /备注|理由|内容类型/.test(l) && tx.length > 12);
      }));
    });
  }
  if (MOB && SITE === 'hh') { let ulT = 0; const kick = () => { clearTimeout(ulT); ulT = setTimeout(mobUplist, 120); }; PW.addEventListener('hashchange', () => { mobUplist(); kick(); mobSync(); setTimeout(mobSync, 800); }); const startUl = () => { new MutationObserver(kick).observe(document.body, { childList: true, subtree: true }); kick(); }; if (document.body) startUl(); else document.addEventListener('DOMContentLoaded', startUl); }
  function mobSync() {
    if (!mobShell) return;
    const show = enabled && !mobShowNative && !!document.querySelector(LIST_SEL);   // 切到没有列表的页面（UP主清单、详情页等）时收起外壳
    mobShell.style.display = show ? 'block' : 'none'; document.documentElement.classList.toggle('xtc-mlock', show);
    const fab = document.getElementById('xtc-mfab'); if (fab) { fab.style.display = show ? 'none' : 'block'; fab.textContent = enabled ? `看结果（${authors.length} 人）` : '切换为收入视角'; }
  }
  function render() {
    if (document.querySelector('.xtc-big.edit')) { schedule(); return; }   // 正在改大标签时不重画，免得输入框被冲掉
    try { render0(); } catch (e) {
      console.error('[收入视角] 渲染出错', e);
      const list = document.querySelector(LIST_SEL); if (list) nativeParts(list).forEach(x => { x.style.display = ''; });   // 出错就把花火/星图原生列表露出来，不至于空白
      if (!render.warned) { render.warned = true; toast('收入视角列表出错了，已先显示原页面：' + e.message); }
    }
  }
  // 花火搜出 0 人时会把整个列表容器删掉，只剩「为您找到0 位UP主」那一行：插件找不到挂载点，工具栏和表头会跟着消失。
  // 这时在标题行下面放一个隐藏的占位容器（带空列表标记），插件照常渲染「没有符合条件」；花火渲染出真列表后撤掉占位
  function hhAnchor() {
    if (SITE !== 'hh') return;
    const ph = document.getElementById('xtc-hhempty');
    const real = [...document.querySelectorAll(LIST_SEL)].find(e => e.id !== 'xtc-hhempty');
    if (real) { if (ph) ph.remove(); return; }
    const box = document.getElementById('contentUpperList'), head = box && box.querySelector('.upper-list-table-define');
    const n = box && box.querySelector('.number-font-bold .number-font-regular');
    if (!head || !n || n.textContent.trim() !== '0') { if (ph) ph.remove(); return; }
    if (ph && ph.parentElement === box) return;
    if (ph) ph.remove();
    const d = document.createElement('div'); d.id = 'xtc-hhempty'; d.className = LIST_SEL.slice(1);
    d.innerHTML = '<div class="bd-table__empty-text" style="display:none"></div>';
    head.after(d);
  }
  function render0() {
    hhAnchor();
    const list = document.querySelector(LIST_SEL);
    if (!list) return;
    syncFromDom(list);
    if (!document.getElementById('xtc-style')) { const s = document.createElement('style'); s.id = 'xtc-style'; s.textContent = css; document.head.appendChild(s); }
    let wrap = document.getElementById('xtc-wrap');
    if (!wrap) { wrap = document.createElement('div'); wrap.id = 'xtc-wrap'; list.parentElement.insertBefore(wrap, list); }
    mobEnsure(wrap);
    nativeParts(list).forEach(e => { e.style.display = enabled ? 'none' : ''; });
    const hhZero = SITE === 'hh' && list.id === 'xtc-hhempty';   // 花火本身就搜到 0 人（不是插件过滤掉的）
    if (SITE === 'hh') document.querySelectorAll('.no-data-segment').forEach(e => { e.style.display = enabled && hhZero ? 'none' : ''; });
    document.querySelectorAll(SITE === 'hh' ? '.bd-pagination' : '.el-pagination').forEach(e => { if (e.closest('#xtc-pop')) return; e.style.display = enabled && hideZero ? 'none' : ''; });   // 不分页：隐藏星图自带翻页
    lastSig = sig(list);
    if (SITE === 'hh') {   // 花火在内层容器里滚动，原生表头吸顶用的是负的 top（-28px），照抄它，不然表头上面会露出一条缝
      const nh = document.querySelector('.bd-table__header-wrapper'), t = nh ? getComputedStyle(nh).top : '';
      wrap.style.setProperty('--xtc-sticky-top', /^-?\d/.test(t) ? t : '-28px');
    }
    const bv = buildView();
    const rows = bv.rows; authors = rows.slice();
    ensureFill(bv);
    fillNote = hideZero && fillErr && !bv.done ? fillErr : '';
    // 还有没扫到的页就显示「完整扫描」（总页数已知、今天额度没用完时）
    scanMoreLeft = isFinite(bv.lastPage) ? Math.max(0, bv.lastPage - bv.scanned) : 0;
    scanMore = !!(hideZero && view && bv.done && !quotaHit && scanMoreLeft > 0 && !fullScan.has(bv.sk));
    scanText = !hideZero || !view ? '' : (quotaHit && !bv.done) ? quotaText(bv) : !bv.done
      ? `（正在扫描${Math.max(bv.scanned, 1)}/${bv.scanMax}页，有${bv.good}个符合条件的达人）`
      : `（扫描完成${bv.scanned}/${bv.scanMax}页，有${bv.good}个符合条件的达人）`;
    if (scanText && bv.composite && bv.composite.robot) scanText = scanText.replace('（', `（电脑分${bv.composite.parts}段扫描、本机已收到${bv.composite.subs.length}段；`);
    else if (scanText && bv.composite) scanText = scanText.replace('（', `（已拼接${bv.composite.subs.length}个扫过的报价区间${bv.composite.gaps.length ? '，补扫缺口 ' + bv.composite.gaps.map(g => (g.lo / 1e4) + '~' + (isFinite(g.hi) ? g.hi / 1e4 + '万' : '以上')).join('、') : ''}；`);
    // 用的是以前扫的本地缓存时，标出数据日期，并给「重新扫描」按钮
    const gd = bv.composite ? bv.dataTs : bv.sk && bv.scanned ? groupDate(bv.sk, bv.scanned) : Infinity;
    rescanSk = bv.sk && bv.done && isFinite(gd) && !quotaHit && !bv.composite ? bv.sk : '';
    if (scanText && isFinite(gd)) { const d = new Date(gd + 8 * 3600e3).toISOString().slice(0, 10); if (d !== bjDay()) scanText = scanText.replace(/）$/, `，数据日期 ${d.slice(5, 7)}/${d.slice(8)}）`); }
    rScan.decorate(bv);
    putScanText();
    if (SITE === 'xt' && view && view.fk && view.fk !== 'unknown') { const lv = JSON.stringify({ fk: view.fk, limit: view.limit || 20, scan: scanText || '', total: totals.has(view.pk || view.fk) ? totals.get(view.pk || view.fk) : null }); if (lv !== render0.lv) { render0.lv = lv; lsSet('xtcols_lastview_v1', lv); } }   // v3.48：未登录时按这个条件、用同样的算法显示
    if (sortKey) rows.sort((a, b) => (sortVal(a, sortKey) - sortVal(b, sortKey)) * sortDir);
    const flat = rows.slice();
    if (mergeMx) { const gr = groupMatrix(rows); rows.length = 0; rows.push(...gr); if (sortKey) rows.sort((a, b) => (sortVal(a, sortKey) - sortVal(b, sortKey)) * sortDir); }
    shownRows = rows;
    const rk = (view ? view.fk : '') + '|' + sortKey + '|' + sortDir; if (rk !== rlKey) { rlKey = rk; renderLimit = PAGE_ROWS; }   // 换条件/排序后从头显示
    if (SITE === 'hh') hhEnqueue(flat, rk, flatRows(rows.slice(0, renderLimit)));   // 优先名单只从屏幕上显示的行里取
    if (SITE === 'hh') sinceEnqueue(rows.slice(0, renderLimit));   // 经营时间：只查显示出来的行
    // 条件标签：手机一直显示；电脑在花火原生那排标签（带「清空」）没渲染出来时补上（例如刷新后恢复了条件，原生标签栏却是空的）
    const nativeChips = !MOB && SITE === 'hh' && (() => { const box = document.getElementById('contentUpperList'); for (let e = box && box.previousElementSibling; e; e = e.previousElementSibling) if ((e.textContent || '').includes('清空') && e.offsetParent) return true; return false; })();
    const mChips = enabled && SITE === 'hh' && (MOB || !nativeChips) ? hhFilterChips() : null;
    const mSort = MOB ? `<select id="xtc-msort">${COLS.filter(c => !c.nosort).map(c => `<option value="${c.k}"${sortKey === c.k ? ' selected' : ''}>按${c.t.replace(/（.*?）/, '')}${sortKey === c.k ? (sortDir < 0 ? ' ↓' : ' ↑') : ''}</option>`).join('')}</select>` : '';
    wrap.innerHTML = ((MOB || SITE === 'hh') && enabled ? `<div id="xtc-bar" class="m${MOB ? '' : ' d'}">
        <div class="mc">
          <div class="mhead"><span id="xtc-found" class="sum"></span>${MOB ? '' : '<span id="xtc-dsync">' + dsyncHtml() + '</span>'}</div>
          <div id="xtc-mhhslot"></div>${MOB ? '<div id="xtc-msy2">' + esc(syncTxt(true)) + '</div>' : ''}
          ${mChips ? `<div class="mfl" id="xtc-mfl"><span class="lb">筛选</span>${mChips.length ? mChips.map(c => `<span class="ch">${esc(c)}</span>`).join('') : '<span class="ch none">未设条件</span>'}${MOB ? '<span class="ed">修改 ›</span>' : ''}</div>` : ''}
          ${fillNote ? `<div class="mnote">${fillNote}</div>` : ''}
        </div>
        <div class="mctl">${mSort}<label class="pill"><input type="checkbox" id="xtc-zero" ${hideZero ? 'checked' : ''}>隐藏0单</label><label class="pill" title="名字开头相同、同 MCN/同头像/同报价的账号合并成一行"><input type="checkbox" id="xtc-mx" ${mergeMx ? 'checked' : ''}>合并矩阵号</label></div>
        <div class="mact"><button id="xtc-csv">导出 CSV</button>${Object.keys(blocked).length ? `<button id="xtc-blk">已屏蔽 ${Object.keys(blocked).length} 人</button>` : ''}<button id="xtc-toggle">${MOB ? '切回原列表' : '切回花火原列表'}</button></div>
      </div>` : `<div id="xtc-bar">
        <button id="xtc-toggle">${enabled ? (SITE === 'hh' ? '切回花火原列表' : '切回星图原列表') : '切换为收入视角'}</button>
        ${enabled ? `
        <label><input type="checkbox" id="xtc-zero" ${hideZero ? 'checked' : ''}> 隐藏近30天 0 单（自动用后面的页补齐）</label>
        <button id="xtc-csv">导出 CSV</button>${SITE === 'hh' ? `<span id="xtc-found" class="sum">花火</span>` : ''}
        ${fillNote ? `<span class="sum" style="color:#fe2c55">${fillNote}</span>` : ''}${Object.keys(blocked).length ? `<button id="xtc-blk">已屏蔽 ${Object.keys(blocked).length} 人</button>` : ''}<label title="名字开头相同、同 MCN/同头像/同报价的账号合并成一行"><input type="checkbox" id="xtc-mx" ${mergeMx ? 'checked' : ''}> 合并矩阵号</label>` : ''}
      </div>`) + (enabled ? `<table id="xtc-table"><thead><tr>${COLS.map(c => `<th data-k="${c.k}" class="${c.nosort ? 'nosort' : ''}">${c.t}${sortKey === c.k ? (sortDir < 0 ? ' ↓' : ' ↑') : ''}</th>`).join('')}</tr></thead>
      <tbody>${rows.length ? rows.slice(0, renderLimit).map(rowHtml).join('') + moreRow(rows.length) : `<tr><td colspan="8" class="xtc-sub">${hhZero ? '花火按当前筛选条件一个 UP主都没搜到（是花火返回 0 人，不是插件过滤掉的），取消勾选或切回原列表也一样；请放宽报价、粉丝数等筛选条件' : !bv.done ? (fillErr || '正在查找符合条件的达人…') : srcPage.length ? (bv.capped ? `前 ${MAX_SCAN} 页（${MAX_SCAN * (view ? view.limit : 20)} 人）里没有更多近30天有单的达人，可以换个条件，或取消勾选「隐藏近30天 0 单」` : '按当前条件，已经没有近30天有单的达人了') : responses.length ? '没有符合当前条件的达人' : '等待列表数据…（翻页或改筛选后自动刷新）'}</td></tr>`}</tbody></table>` : '');
    if (popEl && popId) { const tr = wrap.querySelector(`#xtc-table tbody tr[data-id="${popId}"]`); if (tr) { tr.classList.add('xtc-cur'); wrap.querySelector('#xtc-table').classList.add('xtc-dim'); const na = tr.querySelector('a.xtc-nick'); if (na) popAnchor = na; } }   // 表格重画后保持高亮
    setupMore(wrap);
    if (SITE === 'hh') { putScanText(); putHhLoading(); }
    wrap.querySelector('#xtc-toggle').onclick = () => { enabled = !enabled; localStorage.setItem('xtcols_off', enabled ? '0' : '1'); render(); mobSync(); };
    mobSync();
    if (!enabled) return;
    wrap.querySelector('#xtc-csv').onclick = exportCsv;
    const mfl = wrap.querySelector('#xtc-mfl'); if (mfl) mfl.onclick = () => { mobShowNative = true; mobSync(); };   // 点筛选标签 = 去原页面改条件
    const bb = wrap.querySelector('#xtc-blk'); if (bb) bb.onclick = e => blockPanel(e.currentTarget);
    const ms = wrap.querySelector('#xtc-msort'); if (ms) ms.onchange = () => { sortKey = ms.value; sortDir = -1; render(); };
    wrap.querySelector('#xtc-mx').onchange = e => { mergeMx = e.target.checked; localStorage.setItem('xtcols_merge_mx', mergeMx ? '1' : '0'); lastFk = null; render(); };
    wrap.querySelector('#xtc-table tbody') && (wrap.querySelector('#xtc-table tbody').onclick = e => {   // 点矩阵组行：展开/收起
      const tr = e.target.closest('tr.xtc-mx'); if (!tr) return;
      const gid = tr.dataset.gid, open = !mxOpen.has(gid); if (open) mxOpen.add(gid); else mxOpen.delete(gid);
      tr.classList.toggle('open', open); tr.querySelector('.mxt').textContent = open ? '收起 ▲' : '展开 ▼';
      tr.parentElement.querySelectorAll(`tr[data-mem="${gid}"]`).forEach((m, i) => { m.style.display = open ? '' : 'none'; if (open) m.animate([{ opacity: 0, transform: 'translateY(-8px)' }, { opacity: 1, transform: 'none' }], { duration: 260, delay: i * 30, easing: 'ease-out', fill: 'backwards' }); });
    });
    wrap.querySelector('#xtc-zero').onchange = e => { hideZero = e.target.checked; localStorage.setItem('xtcols_show_zero', hideZero ? '0' : '1'); lastFk = null; render(); };
    wrap.querySelectorAll('th[data-k]').forEach(th => th.onclick = () => {
      const k = th.dataset.k; if (COLS.find(c => c.k === k).nosort) return;
      if (sortKey === k) sortDir = -sortDir; else { sortKey = k; sortDir = -1; } render();
    });
  }
  // 滚动加载：表格先放 60 行，滚到底部附近再接 60 行（只追加，不重画整表）；排序、计数、导出仍按全部数据
  const PAGE_ROWS = 60;
  let renderLimit = PAGE_ROWS, rlKey = '', moreObs = null;
  const moreRow = total => total > renderLimit ? `<tr class="xtc-more"><td colspan="8">已显示 ${renderLimit} / ${total} 人，继续往下滚动自动加载…</td></tr>` : '';
  function setupMore(wrap) {
    if (moreObs) moreObs.disconnect();
    const more = wrap.querySelector('tr.xtc-more'); if (!more) return;
    moreObs = new IntersectionObserver(ents => {
      if (!ents.some(e => e.isIntersecting)) return;
      const tbody = more.parentElement; if (!tbody) return;
      const start = renderLimit, next = shownRows.slice(start, start + PAGE_ROWS);
      more.insertAdjacentHTML('beforebegin', next.map(rowHtml).join('')); if (SITE === 'hh') sinceEnqueue(next);
      renderLimit = start + next.length;
      if (renderLimit >= shownRows.length) { moreObs.disconnect(); more.remove(); }
      else more.firstElementChild.textContent = `已显示 ${renderLimit} / ${shownRows.length} 人，继续往下滚动自动加载…`;
    }, { rootMargin: '800px 0px' });
    moreObs.observe(more);
  }
  function exportCsv() {
    const head = ['达人', SITE === 'hh' ? 'UID' : '星图ID', '经营时间', '最早投稿', '粉丝', 'MCN', '达人标签', '客户/推广产品（手动标签）', '30天涨粉', '播放中位数', '植入价', '定制价', '最低价类型', '最低价', `近30天${PN}单数`, '近30天投稿数', '月收入估算', 'CPM'];
    const lines = [head].concat(flatRows(shownRows.length ? shownRows : authors).map(a => [a.nick, a.id, (sinceCache[String(a.id)] || {}).t ? sinceFmt(sinceCache[String(a.id)].t) : '', (sinceCache[String(a.id)] || {}).t ? ymd(sinceCache[String(a.id)].t) : '', a.follower, (mcnCache[a.id] ?? a.mcn ?? ''), bigLabels[String(a.id)] || '', tagsOfAuthor(a.id).join('、'), a.fansInc30, a.vvMid, a.zhi, a.ding, a.low ? a.low[0] : '', a.low ? a.low[1] : '', a.orders < 0 ? '查询中' : a.orders, a.posts30 + (a.postsCapped ? '+' : ''), a.orders < 0 ? '查询中' : a.income, a.cpm.toFixed(1)]));
    const cell = v => { let t = String(v ?? ''); if (typeof v !== 'number' && /^[=+\-@\t\r]/.test(t)) t = "'" + t; return '"' + t.replace(/"/g, '""') + '"'; };   // 防 Excel 把昵称当公式
    const csv = '﻿' + lines.map(r => r.map(cell).join(',')).join('\n');
    const el = document.createElement('a'); el.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); el.download = `${SITE === 'hh' ? '花火UP主' : '星图达人'}_${new Date().toISOString().slice(0, 10)}.csv`; el.click(); setTimeout(() => URL.revokeObjectURL(el.href), 5000);
  }

  // 右键「刷新」：按昵称单独搜这一位（只花 1 次搜索），用最新数据替换本地缓存里他的那一行；MCN 和近 15 条视频也重新取
  async function refreshAuthor(id, nick) {
    id = String(id);
    if (SITE === 'hh') {
      const t = view && reqTpl.get(view.fk);
      const tr0 = document.querySelector(`#xtc-table tbody tr[data-id="${id}"]`); if (tr0) tr0.style.opacity = '.5';
      toast(`正在刷新「${nick}」…`);
      try {
        let hit = null;
        if (t && t.body) {   // 按 UID 精确搜（不带其他筛选，免得报价变了搜不到）
          const b = JSON.parse(JSON.stringify(t.body)); const keep = { page: 1, size: 20, request_id: b.request_id, marketing_target: b.marketing_target, panel_type: b.panel_type, control_group: b.control_group };
          for (const k of Object.keys(b)) { const v = b[k]; b[k] = Array.isArray(v) ? [] : typeof v === 'number' ? 0 : typeof v === 'boolean' ? false : ''; }
          Object.assign(b, keep, { nickname_or_mids: id, use_dynamic_score: true, goods_ctr_type: 1, play_median_traffic_type: 1, play_median_cycle: 3, has_condition: 1 });
          const j = await rawFetch(t.url, t.headers, JSON.stringify(b));
          const d = j && j.code === 0 && ((j.result && j.result.data) || []).find(x => String(x.upper_mid) === id);
          if (d) { delete mcnCache[id]; hit = hhParse(d); saveMcn(); }
        }
        delete hhOrd[id]; saveHhOrd(); hhQueued.delete(id);
        if (hit) {
          for (const list of pageCache.values()) { const i = list.findIndex(x => String(x.id) === id); if (i >= 0) list[i] = hit; } pcVer++;
          for (const r of responses) { const i = r.list.findIndex(x => String(x.id) === id); if (i >= 0) r.list[i] = hit; }
          savePageCache();
        } else hhApply(id, -1);
        for (const k of Object.keys(vidCache)) if (k.startsWith(id + '|')) { delete vidCache[k]; idb.del('vid:' + k); }
        delete hhRepP[id];
        hhQueue.unshift(id); hhQueued.add(id); hhPri.add(id); hhPump();   // 用户点的刷新：这一个直接查
        lastFk = null; render();
        toast(hit ? `已刷新「${nick}」的报价和粉丝，近30天商单数正在重新查询` : `没搜到「${nick}」的最新资料，只重新查询近30天商单数`);
      } catch (e) { if (tr0) tr0.style.opacity = ''; toast(`刷新失败：${e.message}`); }
      return;
    }
    const t = view && reqTpl.get(view.fk); if (!t || !t.body || !nick) { toast('这一页还没有可用的请求模板，翻一下页再试'); return; }
    if (!t.url) { toast('未登录时显示的是本机缓存，不能刷新（登录后再试）'); return; }   // 离线页造的模板没有接口地址：以前会 POST 到空地址、白扣一次搜索次数
    const tr = document.querySelector(`#xtc-table tbody tr[data-id="${id}"]`); if (tr) tr.style.opacity = '.5';
    toast(`正在刷新「${nick}」…`);
    try {
      const b = JSON.parse(JSON.stringify(t.body));
      b.page_param = { page: '1', limit: '20' }; b.attribute_filter = [];   // 不带筛选，免得价格变了搜不到
      b.search_param = { seach_type: 2, keyword: nick, is_new_nickname_query: true };
      const j = await rawFetch(t.url, t.headers, JSON.stringify(b));
      if (j && j.base_resp && /访问量已达上限|访问次数/.test(j.base_resp.status_message || '')) { quotaHit = true; trySwitchAccount(); throw new Error('今日搜索次数已用完'); }
      const hit = (Array.isArray(j && j.authors) ? j.authors : []).map(x => parse(x.attribute_datas || {})).find(x => String(x.id) === id);
      if (!hit) throw new Error('按昵称没搜到这位达人（可能改名了）');
      let n = 0;
      for (const [k, list] of pageCache) { const i = list.findIndex(x => String(x.id) === id); if (i >= 0) { list[i] = hit; n++; } } pcVer++;
      for (const r of responses) { const i = r.list.findIndex(x => String(x.id) === id); if (i >= 0) r.list[i] = hit; }
      if (n) savePageCache();
      delete mcnCache[id]; saveMcn(); loadMcnOne(id);
      for (const k of Object.keys(vidCache)) if (k.startsWith(id + '|')) { delete vidCache[k]; idb.del('vid:' + k); }
      lastFk = null; render();
      toast(`已刷新「${nick}」：近30天 ${hit.orders} 单，月收入估算 ${Y(hit.income)}`);
    } catch (e) { if (tr) tr.style.opacity = ''; toast(`刷新失败：${e.message}`); }
  }
  document.addEventListener('click', e => {
    const tag = e.target.closest && e.target.closest('.xtc-big'); if (!tag || tag.querySelector('input')) return;
    e.preventDefault(); e.stopPropagation();
    const id = tag.dataset.id, old = bigLabels[id] || '';
    tag.classList.add('edit'); tag.innerHTML = `<input maxlength="12" value="${esc(old)}" placeholder="输入标签">`;
    const inp = tag.querySelector('input'); inp.focus(); inp.select();
    let done = false;
    const finish = save => {
      if (done) return; done = true;
      if (save) { const t = inp.value.trim(); if (t) bigLabels[id] = t; else delete bigLabels[id]; saveBig(); }
      if (tag.isConnected) tag.outerHTML = bigHtml(id); else schedule();
    };
    inp.onkeydown = ev => { ev.stopPropagation(); if (ev.key === 'Enter' && !ev.isComposing && ev.keyCode !== 229) { ev.preventDefault(); finish(true); } else if (ev.key === 'Escape') finish(false); };
    inp.onblur = () => finish(true);
    inp.onclick = ev => ev.stopPropagation();
  }, true);
  function menuClose() { const m = document.getElementById('xtc-menu'); if (m) m.remove(); }
  function menuAt(x, y, html) {
    menuClose(); const m = document.createElement('div'); m.id = 'xtc-menu'; m.innerHTML = html; document.body.appendChild(m);
    m.style.left = Math.min(x, innerWidth - m.offsetWidth - 8) + 'px'; m.style.top = Math.min(y, innerHeight - m.offsetHeight - 8) + 'px';
    m.animate([{ opacity: 0, transform: 'scale(.92)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 140, easing: 'cubic-bezier(.2,.9,.3,1)' });
    return m;
  }
  document.addEventListener('mousedown', e => { if (!e.target.closest || !e.target.closest('#xtc-menu')) menuClose(); }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') menuClose(); });
  document.addEventListener('scroll', menuClose, true);
  document.addEventListener('contextmenu', e => {
    const tr = e.target.closest && e.target.closest('#xtc-table tbody tr[data-id]'); if (!tr) return;
    e.preventDefault(); clearTimeout(popShowT);
    const id = tr.dataset.id, a = authors.find(x => String(x.id) === id) || {};
    const offline = !!document.getElementById('xtc-nl');   // 星图未登录页（本机缓存）：没有「刷新」
    const m = menuAt(e.clientX, e.clientY, `<div class="hd">${esc(a.nick || '')}</div><div class="it danger" data-act="block">屏蔽该达人</div>${offline ? '' : '<div class="it" data-act="refresh">刷新</div>'}<div class="it" data-act="fav">${favs[id] ? '取消收藏' : '收藏'}</div>`);
    m.querySelector('[data-act="block"]').onclick = () => {
      menuClose(); blocked[id] = { nick: a.nick || '', ts: Date.now() }; saveBlocked();
      tr.style.transition = 'opacity .25s, transform .25s'; tr.style.opacity = '0'; tr.style.transform = 'translateX(30px)';
      // 不再整表重画（800 多行要半秒以上）：这一行淡出后把高度收起来再删掉，下面的行自然滑上来
      setTimeout(() => {
        // 只用 transform 做动画（显卡合成，不触发整表重排）：先删掉这一行，再让屏幕上它下面的行从原位置平移上来
        const h = tr.getBoundingClientRect().height, below = [];
        for (let n = tr.nextElementSibling; n && below.length < 60; n = n.nextElementSibling) { if (n.getBoundingClientRect().top > innerHeight + h) break; below.push(n); }
        // 下面的行先往上平移盖住空位（这一行还在，只是透明），动画结束后才真正删掉这一行并撤掉平移——位置一致，看不出跳动；整表重排的那一下放在动画之后
        const anims = below.map(n => n.animate([{ transform: 'none' }, { transform: `translateY(${-h}px)` }], { duration: 300, easing: 'cubic-bezier(.25,1,.4,1)', fill: 'forwards' }));
        const finish = () => {
          tr.remove(); anims.forEach(x => x.cancel());
          const si = shownRows.findIndex(x => String(x.id) === id); if (si >= 0 && si < renderLimit) renderLimit--;   // 已显示的行少了一行：不减的话滚动加载会跳过一个人
          authors = authors.filter(x => String(x.id) !== id); shownRows = shownRows.filter(x => String(x.id) !== id);
          if (tr.dataset.mem) setTimeout(() => { lastFk = null; redraw(); }, 400);   // 矩阵组里的号：重算组的合计和「N 个号」
          const sum = document.querySelector('#xtc-bar .sum:last-of-type'); if (sum) sum.textContent = sum.textContent.replace(/共 \d+ 人/, `共 ${authors.length} 人`);
          const bb = document.getElementById('xtc-blk'); if (bb) bb.textContent = `已屏蔽 ${Object.keys(blocked).length} 人`; else setTimeout(() => { lastFk = null; redraw(); }, 1500);   // 第一次屏蔽要出「已屏蔽」按钮，稍后静默重画一次
        };
        if (anims.length) anims[anims.length - 1].onfinish = finish; else finish();
        toast(`已屏蔽「${a.nick || id}」，可点上方「已屏蔽」按钮恢复`);
      }, 260);
    };
    if (!offline) m.querySelector('[data-act="refresh"]').onclick = () => { menuClose(); refreshAuthor(id, a.nick || ''); };
    m.querySelector('[data-act="fav"]').onclick = () => { menuClose(); if (favs[id]) delete favs[id]; else favs[id] = { nick: a.nick || '', ts: Date.now() }; saveFavs(); tr.classList.toggle('xtc-fav', !!favs[id]); favSync.toggle(id, !!favs[id], a.nick || ''); toast(favs[id] ? `已收藏「${a.nick || id}」` : `已取消收藏「${a.nick || id}」`); };
  });
  // 重画表格时让屏幕上看得见的行平滑移到新位置（FLIP），新补进来的行淡入。先一次性读完所有位置、再统一加动画，
  // 不能边读边写（每加一个动画再读下一行位置会让浏览器把几百行整表重排一遍，800 多行时卡十几秒）
  function flipRender() {
    const vh = innerHeight, pos = new Map();
    for (const tr of document.querySelectorAll('#xtc-table tbody tr[data-id]')) { const t = tr.getBoundingClientRect().top; if (t > -200 && t < vh + 200) pos.set(tr.dataset.id, t); }
    lastFk = null; redraw();
    const jobs = [];
    for (const tr of document.querySelectorAll('#xtc-table tbody tr[data-id]')) { const now = tr.getBoundingClientRect().top; if (now > vh + 200) break; if (now < -200) continue; jobs.push([tr, pos.get(tr.dataset.id), now]); }   // 只读
    jobs.forEach(([tr, old, now], i) => {   // 再统一写
      if (old == null) tr.animate([{ opacity: 0, transform: 'translateY(24px)' }, { opacity: 1, transform: 'none' }], { duration: 380, delay: 120, easing: 'cubic-bezier(.2,.9,.3,1)', fill: 'backwards' });
      else if (Math.abs(old - now) > 1) tr.animate([{ transform: `translateY(${old - now}px)` }, { transform: 'none' }], { duration: 420, delay: Math.min(i, 8) * 12, easing: 'cubic-bezier(.25,1,.4,1)', fill: 'backwards' });
    });
  }

  function blockPanel(btn) {
    const r = btn.getBoundingClientRect(), ids = Object.keys(blocked).sort((x, y) => blocked[y].ts - blocked[x].ts);
    const m = menuAt(r.left, r.bottom + 4, `<div class="hd">已屏蔽的达人（${ids.length}）</div><div class="lst">${ids.map(id => `<div class="row"><span>${esc(blocked[id].nick || id)}</span><a data-un="${id}">取消屏蔽</a></div>`).join('')}</div>`);
    m.querySelectorAll('[data-un]').forEach(x => x.onclick = () => { delete blocked[x.dataset.un]; saveBlocked(); menuClose(); flipRender(); if (Object.keys(blocked).length) blockPanel(document.getElementById('xtc-blk')); });
  }

  // ---------- 刷新网页后保持筛选条件：每秒把星图当前的筛选/搜索词存到本机，页面重新进来时写回去 ----------
  const FILTER_KEY = 'xtcols_filters_v1';
  let mkStore = null, filtersRestored = false, lastSavedF = '';
  function marketStore() {
    if (mkStore && mkStore.marketFiltersReturn) return mkStore;
    const list = document.querySelector('.base-author-list'); if (!list) return null;
    for (let e = list; e; e = e.parentElement) {
      for (let v = e.__vue__; v; v = v.$parent) {
        const pin = v.$pinia || (v._setupState && v._setupState.marketMutations && (v._setupState.marketMutations._p || (v._setupState.marketMutations.value || {})._p));
        if (pin && pin._s) { const st = pin._s.get('douyin-video-market'); if (st && st.marketFiltersReturn) return (mkStore = st); }
      }
    }
    return null;
  }
  // 花火：筛选条件存在页面 pinia 仓库 square 里（params=请求参数，page/newSearchParams/tags=界面勾选状态）
  let hhFilterRestored = false, hhLastF = '', hhVueHost = null;
  // 搜索关键词不保存、不恢复：刷新后花火的搜索框是空的，若把关键词写回请求参数，就成了界面上看不见的隐藏条件
  // （曾经出现：参数里留着「豆包工作」，界面只显示报价+粉丝两个条件，结果一直是 0 人）
  const HH_KW_KEYS = ['main_search', 'nickname_or_mids'];
  // 临时条件（UP主清单、标签包、指定 UP）也不保存、不恢复：曾被自动化测试点进去存下来，刷新后变成看不见的条件
  const HH_TMP_KEYS = ['folder_id', 'label_array', 'mids', 'upper_mid'];
  const hhStripKw = o => { const c = Object.assign({}, o); for (const k of HH_KW_KEYS.concat(HH_TMP_KEYS)) delete c[k]; return c; };
  // 测试开关：sessionStorage.xtcols_test = '1' 或浏览器被自动化控制时，筛选条件不保存也不恢复（回归脚本点筛选不会污染用户的条件）
  const filterFrozen = () => { try { return navigator.webdriver || sessionStorage.getItem('xtcols_test') === '1'; } catch (e) { return false; } };
  let hhSeenAt = 0;
  function hhFilterTick() {
    if (!/#\/upper\/index\/content/.test(location.hash)) { hhSeenAt = 0; return; }   // 离开再回来不再重新恢复（以前会把另一个标签页存的条件套到这个标签页上）
    if (filterFrozen()) return;
    if (!hhVueHost || !hhVueHost.isConnected) hhVueHost = [...document.querySelectorAll('body > *, body > * > *')].find(e => e.__vue_app__) || null;
    const host = hhVueHost; const pin = host && host.__vue_app__.config.globalProperties.$pinia;
    const sq = pin && pin._s.get('square'); if (!sq || !sq.$state.params) return;
    const st = sq.$state;
    if (!hhFilterRestored) {
      if (!hhSeenAt) hhSeenAt = Date.now();
      if (!(st.upperList && st.upperList.length) && Date.now() - hhSeenAt < 8000) return;   // 恢复要等第一页出来（最多等 8 秒，0 人的条件也能恢复）
      hhFilterRestored = true;
      let saved = null; try { saved = JSON.parse(localStorage.getItem(FILTER_KEY) || 'null'); } catch (e) {}
      if (saved && saved.params) {
        saved.params = hhStripKw(saved.params);   // 旧版本存进去的关键词、临时条件丢掉
        const cur = Object.assign({}, st.params); delete cur.page; delete cur.size; delete cur.request_id;
        const kwLeft = HH_KW_KEYS.some(k => cur[k]);   // 当前参数里残留着关键词（搜索框却是空的）也要重搜一次
        for (const k of HH_TMP_KEYS) delete cur[k];
        if (kwLeft || JSON.stringify(hhStripKw(cur)) !== JSON.stringify(saved.params)) {
          try {
            sq.$patch(x => { Object.assign(x.params, saved.params, { page: 1 }); for (const k of HH_KW_KEYS) if (k in x.params) x.params[k] = ''; if (saved.page) Object.assign(x.page, saved.page); if (saved.nsp) Object.assign(x.newSearchParams, saved.nsp); if (saved.tags) Object.assign(x.tags, saved.tags); });
            sq.search(); toast('已恢复上次的筛选条件');
          } catch (e) { console.warn('[星图列] 花火筛选恢复失败', e); }
        }
      }
      return;
    }
    const pr = hhStripKw(st.params); delete pr.page; delete pr.size; delete pr.request_id;   // 筛到 0 人也照样保存（以前要求列表非空，刷新后恢复成上一组条件）
    const snap = JSON.stringify({ params: pr, page: st.page, nsp: st.newSearchParams, tags: st.tags });
    if (snap !== hhLastF) { hhLastF = snap; try { localStorage.setItem(FILTER_KEY, snap); } catch (e) {} }
  }
  function filterTick() {
    if (SITE === 'hh') return hhFilterTick();
    if (filterFrozen()) return;
    if (!/\/creator\/market/.test(location.pathname)) { mkStore = null; return; }   // v3.52：离开再回来不再重新恢复（和花火一样；以前会把另一个标签页存的条件套到这个标签页上）
    const st = marketStore(); if (!st) return;
    const fr = st.marketFiltersReturn, sr = st.marketSearchReturn || {};
    if (!filtersRestored) {
      filtersRestored = true;
      let saved = null; try { saved = JSON.parse(localStorage.getItem(FILTER_KEY) || 'null'); } catch (e) {}
      if (saved && saved.filters) {
        const cur = fr.appliedMarketFilters || fr.marketFilters || {}; let changed = false;
        for (const [key, value] of Object.entries(saved.filters)) {
          if (JSON.stringify(cur[key]) === JSON.stringify(value)) continue;
          try { fr.setMarketFiltersItem({ key, value }); if (fr.setAppliedMarketFiltersItem) fr.setAppliedMarketFiltersItem({ key, value }); changed = true; } catch (e) {}
        }
        if (saved.kw && sr.setSearchKeyword && sr.searchKeyword !== saved.kw) { try { sr.setSearchKeyword(saved.kw); changed = true; } catch (e) {} }
        if (changed) { try { fr.emitFilterChange(); toast('已恢复上次的筛选条件'); } catch (e) {} }
      }
      return;   // 恢复完下一秒再开始保存，避免把默认条件存进去
    }
    const snap = JSON.stringify({ filters: fr.appliedMarketFilters || fr.marketFilters, kw: sr.searchKeyword || '' });
    if (snap !== lastSavedF) { lastSavedF = snap; try { localStorage.setItem(FILTER_KEY, snap); } catch (e) {} }
  }
  setInterval(filterTick, 1000);
  if (SITE === 'hh' && !MOB) setInterval(() => { const e = document.getElementById('xtc-dsync'); if (!e) return; const h = dsyncHtml(); if (e.dataset.h !== h) { e.dataset.h = h; e.innerHTML = h; } }, 2000);   // 电脑版卡片右上角：云同步状态

  // ---------- 本机文件备份：插件数据每 3 分钟存到本机（127.0.0.1:17892 → tools/xingtu/backup/），浏览器里的数据丢了就自动恢复 ----------
  // 数据存在「这个浏览器 + 星图网站」里，换星图账号不受影响；备份防的是清浏览器数据、换 Chrome 目录、磁盘紧张被清
  const BK_URL = 'http://127.0.0.1:17892/backup/' + (SITE === 'hh' ? 'hh-' : '');
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}   // 申请持久存储，磁盘紧张时不被自动清
  // v3.36：每个浏览器目录先写自己的那份（ls-<设备>），只有数据不比现有的少、或现有的本来就是自己写的，才更新共用的那份（ls / idb）。
  // 以前谁启动谁整份覆盖：测试用的新浏览器目录、换下来的旧目录会把主力浏览器的备份冲掉，真丢数据时恢复回来的是测试数据
  const BK_SKIP = ['xtcols_gh', 'xtcols_devid', 'xtcols_gw', 'xtcols_alive', 'xtcols_bk_idb', FILTER_KEY];
  const lsSnap = () => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith('xtcols_') && !BK_SKIP.includes(k) && !/_\d{4}-\d{2}-\d{2}$/.test(k)) o[k] = localStorage.getItem(k); } return o; };   // 按天计的额度计数、筛选条件不备份
  const bkDev = (() => { let d = localStorage.getItem('xtcols_devid'); if (!d) { d = Math.random().toString(36).slice(2, 10); try { localStorage.setItem('xtcols_devid', d); } catch (e) {} } return String(d).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12) || 'x'; })();
  const bkGet = n => F.call(PW, BK_URL + n).then(r => r.json()).catch(() => null);
  const bkPut = (n, data, meta) => F.call(PW, BK_URL + n, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(Object.assign({ ts: Date.now(), dev: bkDev }, meta || {}, { data })) }).then(r => r.ok).catch(() => false);
  // v3.52：要不要更新共用那份（ls / idb），以前看的是启动时读到的快照、比的是键个数（测试目录只有 1 个收藏也有 22 个键，能把主力的 500 个收藏冲掉）。
  // 现在每次写共用份之前现取一次最新的，按真实数据量比：收藏数 + 屏蔽数，一样多再比字节数；共用 idb 比压缩后的字节数
  const bkMeasure = data => { const c = k => { try { const o = JSON.parse((data || {})[k] || '{}'); return o && typeof o === 'object' ? Object.keys(o).length : 0; } catch (e) { return 0; } }; return { items: c(FAV_KEY) + c(BLOCK_KEY), bytes: JSON.stringify(data || {}).length }; };
  const bkMineLs = (s0, me) => { if (!s0 || !s0.dev || s0.dev === bkDev || !s0.data) return true; const o = bkMeasure(s0.data); return me.items > o.items || (me.items === o.items && me.bytes >= o.bytes); };
  let bkIdb = null;   // 本机最近一次写共用 idb：{dev, n, bytes, ts}
  const bkIdbMeta = s0 => (bkIdb && !(s0 && s0.ts > bkIdb.ts) ? bkIdb : s0 && s0.idbDev ? { dev: s0.idbDev, n: s0.idbN || 0, bytes: s0.idbBytes || 0 } : null);   // 共用 idb 是谁写的记在共用 ls 里（ls 小，读它就知道，不用下载整库）
  const bkMineIdb = (m, n, bytes) => !m || !m.dev || m.dev === bkDev || (m.bytes ? bytes >= m.bytes : n >= (m.n || 0));
  let bkNoFlush = false;
  let lastLs = '', bkBusy = false;
  let lastIdbBk = 0;
  const gz = async str => { const cs = new Blob([str]).stream().pipeThrough(new CompressionStream('gzip')); const buf = new Uint8Array(await new Response(cs).arrayBuffer()); let bin = ''; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000)); return btoa(bin); };
  const gunzip = async b64 => { const bin = atob(b64), buf = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i); return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).text(); };
  async function bkFlush(force) {
    if (MOB || bkNoFlush || bkRestoring) return;
    if (bkBusy) return; bkBusy = true;
    try { await bkReady; } catch (e) { bkBusy = false; return; }
    if (bkNoFlush || bkRestoring) { bkBusy = false; return; }   // 刚从备份恢复、正在刷新页面：内存里还是旧数据，不能写
    try {
      const ls = lsSnap(), str = JSON.stringify(ls), n = Object.keys(ls).length;
      if (str !== lastLs && n && await bkPut('ls-' + bkDev, ls, { n })) {
        lastLs = str; const me = bkMeasure(ls), s0 = await bkGet('ls'), bi = bkIdbMeta(s0) || {};
        if (bkMineLs(s0, me)) await bkPut('ls', ls, { n, items: me.items, bytes: me.bytes, idbDev: bi.dev || '', idbN: bi.n || 0, idbBytes: bi.bytes || 0 });
      }
      if (idbDirty && (force || Date.now() - lastIdbBk > 30 * 60 * 1000)) { idbDirty = false; lastIdbBk = Date.now(); const all = await idb.all(); const z = all.length ? await gz(JSON.stringify(all)) : '';   // 达人缓存压缩后最多 30 分钟备份一次
        if (all.length) { if (!(await bkPut('idb-' + bkDev, { gz: z }, { n: all.length }))) idbDirty = true; else { try { localStorage.setItem('xtcols_bk_idb', String(Date.now())); } catch (e) {} if (bkMineIdb(bkIdbMeta(await bkGet('ls')), all.length, z.length) && await bkPut('idb', { gz: z }, { n: all.length })) { bkIdb = { dev: bkDev, n: all.length, bytes: z.length, ts: Date.now() }; lastLs = ''; } } } }
    } finally { bkBusy = false; }
  }
  const bkReady = (async () => {
    if (MOB) return;   // 手机上没有本机备份服务，不去请求 127.0.0.1
    let restored = 0, reloading = false;
    try {
      const ls = await bkGet('ls');
      // 只在本机数据确实被清掉时恢复（「活着」标记没了）：以前是「本机没有这个键就补回」，会把插件主动删掉的键（失效的 Gist 编号等）复活
      const wiped = localStorage.getItem('xtcols_alive') === null;
      if (wiped && ls && ls.data) { bkRestoring = true; for (const [k, v] of Object.entries(ls.data)) if (!BK_SKIP.includes(k) && localStorage.getItem(k) === null) {   // 设备编号不恢复：两个浏览器拿到同一个编号会互相看不见
        try { localStorage.setItem(k, v); restored++; } catch (e) {} } }
      const hasPc = !!(await idb.get('pagecache'));
      if (!hasPc) {
        bkRestoring = true;   // 恢复期间页缓存、备份都不写（v3.52：以前刷新页面时 visibilitychange 把内存里的空页缓存写回去，刚恢复的被冲掉）
        const db = await bkGet('idb');
        let rows = db && db.data; if (rows && rows.gz) { try { rows = JSON.parse(await gunzip(rows.gz)); } catch (e) { rows = null; } }
        if (Array.isArray(rows)) { for (const [k, v] of rows) await idb.set(k, k === 'pagecache' ? pcMerge(v) : v); restored += rows.length; }   // 页缓存：恢复期间本机新扫的页并进去
      }
      try { localStorage.setItem('xtcols_alive', '1'); } catch (e) {}
      // 恢复了数据必须刷新：内存里还是启动时读到的空数据，不刷新的话随后任何一次保存都会把刚恢复的数据冲掉（每份备份只自动刷新一次，防止死循环）
      if (restored) { const tag = String((ls && ls.ts) || 0); if (sessionStorage.getItem('xtcols_restored') !== tag) { sessionStorage.setItem('xtcols_restored', tag); reloading = true; location.reload(); return; } bkNoFlush = true; console.warn('[收入视角] 恢复后刷新仍读不到数据，本次不写备份'); return; }
      if (wiped) setTimeout(() => toast('已从本机备份恢复插件数据'), 3000);
      idbDirty = idbDirty || !hasPc || Date.now() - (+localStorage.getItem('xtcols_bk_idb') || 0) > 864e5; lastLs = '';   // 启动时只备份 localStorage；整库只在有改动或超过 1 天没备份时才传（以前每次打开都整库压缩上传约 3MB）
      setTimeout(() => bkFlush(true), 20000);
    } finally { if (!reloading) bkRestoring = false; }   // 要刷新页面就一直挡着，直到页面卸载
  })();
  setInterval(bkFlush, 3 * 60 * 1000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { bkFlush(false); flushPageCache(); } else if (hhRenderDue) { hhRenderDue = false; schedule(); } });   // 切后台只备份 localStorage，整库最多 30 分钟一次
  setTimeout(() => idb.prune((k, v) => String(k).startsWith('vid:') && (!v || !v.d || Date.now() - v.ts > CACHE_DAYS * DAY)), 15000);   // 清掉过期/作废的视频缓存

  // 手机：筛选面板背后的灰色遮罩只是 box-shadow 画出来的，挡不住点击——点灰色区域想关面板，点击会落到下面的「清空」或别的筛选上。
  // 按下时面板开着、且按在面板外：放行按下（花火自己会关面板），吞掉随后的那次 click，等于点遮罩只关面板
  if (MOB && SITE === 'hh') {
    const POP_SEL = '.bd-popper.drop-select-popover, .bd-popper.bd-select-dropdown, .bd-popper.bd-select__popper, .bd-popper.bd-cascader__dropdown';
    const popOpen = () => [...document.querySelectorAll(POP_SEL)].some(e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden' && getComputedStyle(e).display !== 'none');
    let eatUntil = 0, synth = false;
    PW.addEventListener('pointerdown', e => { if (synth || !e.isTrusted) return; const t = e.target; eatUntil = t && t.closest && !t.closest('.bd-popper,#xtc-pop,#xtc-menu') && popOpen() ? Date.now() + 800 : 0; }, true);
    PW.addEventListener('click', e => {
      if (synth || !e.isTrusted || Date.now() > eatUntil) return; eatUntil = 0;
      e.preventDefault(); e.stopImmediatePropagation();
      setTimeout(() => { if (!popOpen()) return; synth = true; try { for (const ty of ['mousedown', 'mouseup', 'click']) document.body.dispatchEvent(new MouseEvent(ty, { bubbles: true, cancelable: true, view: PW })); } finally { synth = false; } }, 60);   // 花火没在按下时关面板的，补一次点空白处
    }, true);
  }

  // 列表区域会被星图重新渲染，用节流的观察器保持替换状态
  let timer = null;
  let offlineDraw = null;   // 星图未登录页（本机缓存）开着时 = 它的重画函数；render() 在那里不起作用
  const redraw = () => (offlineDraw ? offlineDraw() : render());
  function schedule() { clearTimeout(timer); timer = setTimeout(redraw, fetching ? 700 : 80); }   // 扫描中表格整表重画降到每 0.7 秒一次
  function sig(list) { const n = nativeNicks(list); return (n === null ? 'loading' : n.join('|')) + '#' + nativeParts(list).map(e => e.style.display).join(','); }
  const obs = new MutationObserver(muts => {
    const wrap = document.getElementById('xtc-wrap');
    const mine = n => n && n.nodeType === 1 && (n.id === 'xtc-wrap' || /^xtc-/.test(n.id || '') || (n.closest && n.closest('#xtc-wrap,#xtc-pop,#xtc-vprev,#xtc-menu,#xtc-hhempty')));
    if (muts.every(m => mine(m.target) || (m.target === document.body && [...m.addedNodes, ...m.removedNodes].every(mine)))) return;
    hhAnchor();
    const list = document.querySelector(LIST_SEL);
    if (!list) return;
    if (!wrap || sig(list) !== lastSig) schedule();   // 原生列表换人了（筛选/翻页/缓存）就重画
    else { if (scanText && !document.getElementById('xtc-scan')) putScanText(); if (SITE === 'hh' && (!!hhQueue.length !== !!document.getElementById('xtc-hhld') || !!(hhQueue.length || hhStop || hhJob.other()) !== !!document.getElementById('xtc-mhh'))) putHhLoading(); }
  });
  // ---------- 星图未登录时看之前的列表（v3.46）：星图没登录会跳回首页、搜索接口也不给数据。插件在页面上显示本机缓存的列表（和登录时同样的表格），右上角显示「未登录」 ----------
  // 不改星图的登录状态：数据全部是本机近 30 天扫过的缓存，工具栏标出抓取日期
  if (SITE === 'xt') (() => {
    const SKIP = 'xtcols_nl_skip', MARKET = '/ad/creator/market';
    const want = async () => {
      if (sessionStorage.getItem(SKIP)) return false;
      const p = location.pathname, ru = new URLSearchParams(location.search).get('redirect_uri') || '';
      if (!(p === '/' || p === '') || (ru && !ru.startsWith(MARKET))) return false;   // 只在首页（含从广场被跳回首页）接管
      try { const r = await F.call(PW, '/u/api/user/info', { credentials: 'include', cache: 'no-store' }); const j = await r.json(); return !!j && j.code === 11001; } catch (e) { return false; }   // 星图确认「用户未登录」才显示
    };
    const md = t => { const d = new Date(t + 8 * 3600e3).toISOString(); return d.slice(5, 7) + '/' + d.slice(8, 10); };
    const label = fk => {
      if (fk === '__fav') return '★ 我的收藏';
      if (fk === '__last') return '上次登录时的条件：' + label(last.fk);
      let b = {}; try { b = JSON.parse(fk.endsWith('|exp') ? fk.slice(0, -4) : fk); } catch (e) {}
      const out = [], sp = b.search_param || {}; if (sp.keyword) out.push(`搜「${sp.keyword}」`);
      const f = {}; for (const x of b.attribute_filter || []) if (x && x.field) f[x.field.field_name] = x.field_value;
      const w = n => { n = +n; return n >= 1e4 ? (n / 1e4).toFixed(n % 1e4 ? 1 : 0).replace(/\.0$/, '') + '万' : String(n); };
      const rg = (lo, hi, name) => { if (lo == null && hi == null) return; out.push(name + (lo != null && hi != null ? `${w(lo)}–${w(hi)}` : lo != null ? `${w(lo)}以上` : `${w(hi)}以下`)); };
      rg(f.follower__ge, f.follower__le, '粉丝 '); rg(f.price_by_video_type__ge, f.price_by_video_type__le, '报价 ¥');
      const known = new Set(['follower__ge', 'follower__le', 'price_by_video_type__ge', 'price_by_video_type__le', EXP_FIELD]);
      const other = Object.keys(f).filter(k => !known.has(k)).length; if (other) out.push(`其他 ${other} 项`);
      return out.length ? out.join(' · ') : '未设筛选条件';
    };
    let shell = null, groups = [], cur = '', limit = 300, last = null;
    // 「上次登录时的条件」不隐藏 0 单时：这组条件本机缓存的所有页（原生页 fk#n 和预筛页 fk|exp#n）摊开去重
    const lastRows = fk => { const seen = new Set(), out = []; for (const g of new Set([fk, scanKey(fk)])) for (let n = 1; pageCache.has(g + '#' + n); n++) for (const a of pageCache.get(g + '#' + n)) { const id = String(a.id); if (!seen.has(id) && !isBlocked(a)) { seen.add(id); out.push(a); } } return out; };
    const chipsOf = fk => {
      let b = {}; try { b = JSON.parse(fk.endsWith('|exp') ? fk.slice(0, -4) : fk); } catch (e) {}
      const f = {}; for (const x of b.attribute_filter || []) if (x && x.field) f[x.field.field_name] = x.field_value;
      const w = n => { n = +n; return n >= 1e4 ? (n / 1e4) + 'w' : String(n); };
      const rg = (lo, hi) => lo != null && hi != null ? `${w(lo)}-${w(hi)}` : lo != null ? `${w(lo)}以上` : `${w(hi)}以下`;
      const out = [], sp = b.search_param || {}; if (sp.keyword) out.push('搜索：' + sp.keyword);
      if (f.follower__ge != null || f.follower__le != null) out.push('粉丝数量：' + rg(f.follower__ge, f.follower__le));
      if (f.price_by_video_type__ge != null || f.price_by_video_type__le != null) out.push('达人报价：植入视频 ' + rg(f.price_by_video_type__ge, f.price_by_video_type__le));
      return out;
    };
    const build = () => {
      const g = new Map();
      for (const [k, l] of pageCache) { const fk = k.slice(0, k.lastIndexOf('#')); let x = g.get(fk); if (!x) g.set(fk, x = { fk, rows: new Map(), ts: 0, t0: Infinity }); const ts = pageTs.get(k) || 0; x.ts = Math.max(x.ts, ts); x.t0 = Math.min(x.t0, ts); for (const a of l) if (!x.rows.has(String(a.id))) x.rows.set(String(a.id), a); }
      groups = [...g.values()].filter(x => x.rows.size).sort((a, b) => b.ts - a.ts);
      const fav = { fk: '__fav', rows: new Map(), ts: 0, t0: Infinity };   // 收藏分散在各组里：汇总成一组放最前面
      for (const x of groups) for (const [id, r] of x.rows) if (favs[id] && !fav.rows.has(id)) { fav.rows.set(id, r); fav.ts = Math.max(fav.ts, x.ts); fav.t0 = Math.min(fav.t0, x.t0); }
      if (fav.rows.size) groups.unshift(fav);
      try { last = JSON.parse(localStorage.getItem('xtcols_lastview_v1') || 'null'); } catch (e) { last = null; }
      if (last && last.fk) { const m = expMigrate(last.fk); if (m !== last.fk) last.fk = m.slice(0, -4); }   // v3.52 以前存的是带预筛的键
      if (last && last.fk) groups.unshift({ fk: '__last', rows: new Map([[0, 0]]), ts: 0, t0: Infinity });
      if (!groups.some(x => x.fk === cur)) cur = groups[0] ? (groups[0].fk === '__fav' && groups[1] ? groups[1].fk : groups[0].fk) : '';
    };
    const draw = () => {
      const wrap = shell && shell.querySelector('#xtc-wrap'); if (!wrap) return;
      const x = groups.find(g => g.fk === cur);
      let bvL = null, lastAll = null;
      if (cur === '__last') { if (!reqTpl.has(last.fk)) { try { reqTpl.set(last.fk, { url: '', headers: {}, body: JSON.parse(last.fk) }); } catch (e) {} } view = { fk: last.fk, page: 1, limit: last.limit || 20 }; if (hideZero) bvL = buildView(); else lastAll = lastRows(last.fk); }   // 不隐藏 0 单：buildView 只会给登录时的原生当前页（离线是空的），直接摊开本机缓存的各页
      let rows = bvL ? bvL.rows.slice() : lastAll ? lastAll.slice() : x && cur !== '__last' ? [...x.rows.values()].filter(a => !isBlocked(a) && (!hideZero || a.orders > 0 || cur === '__fav')) : [];
      if (sortKey) rows.sort((a, b) => (sortVal(a, sortKey) - sortVal(b, sortKey)) * sortDir);
      if (mergeMx) { rows = groupMatrix(rows); if (sortKey) rows.sort((a, b) => (sortVal(a, sortKey) - sortVal(b, sortKey)) * sortDir); }
      shownRows = rows; authors = bvL ? bvL.rows.slice() : lastAll ? lastAll.slice() : x ? [...x.rows.values()] : [];   // 右键菜单、悬浮卡片按 authors 找达人
      const opts = groups.map((g, i) => `<option value="${i}"${g.fk === cur ? ' selected' : ''}>${esc(label(g.fk))}${g.fk === '__last' ? '' : `（${g.rows.size} 人，${md(g.t0)}${md(g.t0) !== md(g.ts) ? '~' + md(g.ts) : ''} 抓取）`}</option>`).join('');
      let scanL = '';   // 和登录时那行红字同一个公式（离线不会去扫，没扫完就写「已扫描」）
      if (bvL) { scanL = `（${bvL.done ? '扫描完成' : '已扫描'}${Math.max(bvL.scanned, bvL.done ? 0 : 1)}/${bvL.scanMax}页，有${bvL.good}个符合条件的达人）`;
        if (bvL.composite) scanL = scanL.replace('（', bvL.composite.robot ? `（电脑分${bvL.composite.parts}段扫描；` : `（已拼接${bvL.composite.subs.length}个扫过的报价区间；`);
        const gd = bvL.composite ? bvL.dataTs : bvL.sk && bvL.scanned ? groupDate(bvL.sk, bvL.scanned) : Infinity;
        if (isFinite(gd)) scanL = scanL.replace(/）$/, `，数据日期 ${md(gd)}）`); }
      const chips = cur === '__last' ? chipsOf(last.fk) : [];
      const head = cur === '__last' ? `<div class="nfh">${last.total != null ? `找到 <b>${num(last.total)}</b> 个达人` : ''}<span class="nst">${esc(scanL)}</span></div>${chips.length ? `<div class="nfc"><span class="lb">已选条件</span>${chips.map(c => `<span class="ch">${esc(c)}</span>`).join('')}</div>` : ''}` : '';
      wrap.innerHTML = head + `<div id="xtc-bar">
          ${groups.length ? `<select id="xtc-nl-g" style="max-width:560px;height:32px">${opts}</select>` : ''}
          <label><input type="checkbox" id="xtc-zero" ${hideZero ? 'checked' : ''}> 隐藏近30天 0 单</label>
          <button id="xtc-csv">导出 CSV</button>${Object.keys(blocked).length ? `<button id="xtc-blk">已屏蔽 ${Object.keys(blocked).length} 人</button>` : ''}
          <label title="名字开头相同、同 MCN/同头像/同报价的账号合并成一行"><input type="checkbox" id="xtc-mx" ${mergeMx ? 'checked' : ''}> 合并矩阵号</label>
          <span class="sum">未登录，显示的是本机缓存${x && cur !== '__last' ? `（${md(x.t0)} 抓取）` : ''}</span>
        </div><table id="xtc-table"><thead><tr>${COLS.map(c => `<th data-k="${c.k}" class="${c.nosort ? 'nosort' : ''}">${c.t}${sortKey === c.k ? (sortDir < 0 ? ' ↓' : ' ↑') : ''}</th>`).join('')}</tr></thead>
        <tbody>${rows.length ? rows.slice(0, limit).map(rowHtml).join('').replace(/悬停名字后加载/g, '—') + (rows.length > limit ? `<tr><td colspan="8" style="text-align:center"><button id="xtc-nl-more">再显示 300 位（共 ${rows.length}）</button></td></tr>` : '') : `<tr><td colspan="8" class="xtc-sub">${groups.length ? (lastAll ? '本机没有这组条件扫过的达人' : '这组条件下没有近30天有单的达人') : '本机还没有扫描过的星图数据（登录后在短视频广场搜一次，会自动保存 30 天）'}</td></tr>`}</tbody></table>`;
    };
    const show = async () => {
      await pcReady; build();
      if (!document.getElementById('xtc-style')) { const s = document.createElement('style'); s.id = 'xtc-style'; s.textContent = css; document.head.appendChild(s); }
      const st = document.createElement('style'); st.textContent = `#xtc-nl{position:fixed;inset:0;z-index:90000;background:#f6f7f9;overflow:auto;font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;color:#1d2129}
        #xtc-nl .nh{position:sticky;top:0;z-index:20;height:64px;display:flex;align-items:center;background:#fff;padding:0 24px;box-shadow:0 1px 4px rgba(0,0,0,.06)}
        #xtc-nl .lo{font-size:22px;font-weight:700;margin-right:32px;letter-spacing:1px}
        #xtc-nl .nv{display:flex;gap:30px;font-size:15px}#xtc-nl .nv span{position:relative}#xtc-nl .nv .on{color:#fe2c55;font-weight:600}#xtc-nl .nv .on:after{content:"";position:absolute;left:50%;bottom:-10px;width:20px;height:3px;margin-left:-10px;border-radius:2px;background:#fe2c55}
        #xtc-nl .sp{flex:1}#xtc-nl .nl{display:flex;align-items:center;gap:10px;font-size:14px;color:#86909c}#xtc-nl .av{width:32px;height:32px;border-radius:50%;background:#e5e6eb;display:inline-block}
        #xtc-nl .lg{margin-left:6px;padding:5px 16px;border:1px solid #fe2c55;border-radius:4px;background:#fff;color:#fe2c55;cursor:pointer;font-size:14px}
        #xtc-nl .bd{padding:16px 24px}#xtc-nl .nfh{background:#fff;padding:18px 24px 6px;border-radius:8px 8px 0 0;font-size:16px}#xtc-nl .nfh b{font-size:17px}#xtc-nl .nst{margin-left:16px;color:#fe2c55;font-size:15px}#xtc-nl .nfc{background:#fff;padding:10px 24px 18px;margin-bottom:12px;border-radius:0 0 8px 8px;display:flex;gap:12px;align-items:center;font-size:14px}#xtc-nl .nfc .lb{color:#86909c;margin-right:8px}#xtc-nl .nfc .ch{background:#f2f3f5;padding:6px 14px;border-radius:4px;color:#1d2129}#xtc-nl .tb{font-size:16px;font-weight:600;margin:4px 0 12px}`;
      document.head.appendChild(st);
      shell = document.createElement('div'); shell.id = 'xtc-nl';
      shell.innerHTML = `<div class="nh"><span class="lo">巨量星图</span><div class="nv"><span>首页</span><span>我的星图 ▾</span><span>找灵感 ▾</span><span class="on">找达人 ▾</span><span>找活动 ▾</span><span>助投放 ▾</span><span>小星AI</span></div><span class="sp"></span><span class="nl"><span class="av"></span>未登录<button class="lg">登录</button></span></div>
        <div class="bd"><div class="tb">短视频广场</div><div id="xtc-wrap"></div></div>`;
      document.body.appendChild(shell);
      draw(); offlineDraw = draw;   // 屏蔽/取消屏蔽、补查结果等触发的重画都画这一层
      shell.addEventListener('change', e => { const t = e.target;
        if (t.id === 'xtc-nl-g') { cur = (groups[+t.value] || {}).fk || ''; limit = 300; draw(); }
        else if (t.id === 'xtc-zero') { hideZero = t.checked; localStorage.setItem('xtcols_show_zero', hideZero ? '0' : '1'); draw(); }
        else if (t.id === 'xtc-mx') { mergeMx = t.checked; localStorage.setItem('xtcols_merge_mx', mergeMx ? '1' : '0'); draw(); } });
      shell.addEventListener('click', e => { const t = e.target;
        if (t.classList.contains('lg')) { sessionStorage.setItem(SKIP, '1'); shell.remove(); shell = null; offlineDraw = null; }   // 点「登录」露出星图原来的登录入口
        else if (t.id === 'xtc-csv') exportCsv();
        else if (t.id === 'xtc-blk') blockPanel(t);
        else if (t.id === 'xtc-nl-more') { limit += 300; draw(); }
        else if (t.closest && t.closest('tr.xtc-mx')) { const id = t.closest('tr.xtc-mx').dataset.gid; if (mxOpen.has(id)) mxOpen.delete(id); else mxOpen.add(id); draw(); }
        else { const th = t.closest && t.closest('#xtc-table th[data-k]'); if (th && !th.classList.contains('nosort')) { const k = th.dataset.k; if (sortKey === k) sortDir = -sortDir; else { sortKey = k; sortDir = -1; } draw(); } } });
      lsLive('xtcols_blocked_v1', () => blocked, draw);
    };
    let going = false, lastU = '';
    const go = async () => { if (shell || going) return; going = true; try { if (await want()) await show(); } finally { going = false; } };
    setInterval(() => { if (location.href !== lastU) { lastU = location.href; if (document.body) go(); } }, 1000);   // 打开广场网址时星图是加载后才跳回首页的，跟着网址变化检查
  })();
  const start = () => obs.observe(document.documentElement, { childList: true, subtree: true });
  if (document.documentElement) start(); else document.addEventListener('DOMContentLoaded', start);
})();
