// Copyright (c) 2026 Mathias Harald Andersen - All Rights Reserved
// NetShield - Proprietær kode (må frit bruges via Chrome Web Store, men ikke kopieres eller genbruges uden tilladelse)
// Filnavn: ns_snapshot.js
// NS-CANARY-ID: 7b8f-9a2c-7r5e-bf63-8201-THISTED-SHIELD
//
// Bygger et lille "snapshot" af den aktuelle side (titel, beskrivelse, overskrifter, synlig tekst, links, scripts, iframes, tællere),
// som ns_model.js kan give en vurdering af. Læser kun DOM'en - ændrer ingenting, henter ingenting.
//
// Felterne og afkortningerne er en AFTALE med træningen (scripts/snapshot.py gør det samme på gemt HTML).
(function (root) {
  'use strict';
  const MULTI = new Set(['co', 'com', 'org', 'net', 'gov', 'ac', 'edu', 'or', 'ne', 'go', 'gob', 'nom']);
  const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'SVG', 'IFRAME', 'OBJECT', 'EMBED', 'SELECT', 'TEXTAREA', 'CANVAS']);
  const IDENT = /[A-Za-z_$][A-Za-z0-9_$]{3,30}/g;
  const WSRE = /[\t\n\v\f\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+/g;     // = Pythons WSCHARS
  const clean = s => String(s == null ? '' : s).replace(WSRE, ' ').trim();
  // tekst i et element uden indholdet af <noscript> (Chrome læser det som tekst; i træningen findes det ikke)
  function textOf(el) {
    if (!el.querySelector || !el.querySelector('noscript')) return el.textContent;
    let out = '';
    const w = (el.ownerDocument || document).createTreeWalker(el, 4, { acceptNode: n => (n.parentNode && n.parentNode.nodeName === 'NOSCRIPT') ? 2 : 1 });
    for (let n = w.nextNode(); n; n = w.nextNode()) out += n.nodeValue;
    return out;
  }


  // Skygge-DOM (v4.6.3)
  // querySelectorAll ser IKKE ind i web-komponenters shadowRoot: en forside kan lægge adressefelt, iframe og tekst dér. scan() finder alle rødder
  // (dokumentet først, så åbne skyggerødder og - via chrome.dom i indholdsscriptet - også lukkede) i fundet rækkefølge; deepAll() samler elementer fra alle rødder.
  // Uden skyggerødder giver begge PRÆCIS det samme som før (så træning og drift stadig passer sammen). Resultatet genbruges i 50 ms (samme opgave, DOM'en ændres ikke).
  // Lukkede rødder: på custom elements (tag med '-') tjekkes altid (billigt); på almindelige elementer kun når siden har lavet sådanne (probe.csr, setDeepClosed),
  // fordi chrome.dom.openOrClosedShadowRoot koster ca. 6 µs pr. kald.
  const SR_MAX_ROOTS = 200, SR_MAX_SCAN = 60000, SR_MAX_MS = 60, SR_KEEP = 6000;
  const CHROME_DOM = (typeof chrome !== 'undefined' && chrome && chrome.dom && typeof chrome.dom.openOrClosedShadowRoot === 'function') ? chrome.dom : null;
  let DEEP_CLOSED = false, scanCache = { doc: null, t: 0, deep: false, res: null };
  function setDeepClosed(v) { DEEP_CLOSED = !!v; }
  function shadowOf(el) {
    let r = null;
    try { r = el.shadowRoot; } catch (e) {}
    if (!r && CHROME_DOM) {
      try { if ((el.localName && el.localName.indexOf('-') > 0) || (DEEP_CLOSED && !el.firstElementChild)) r = CHROME_DOM.openOrClosedShadowRoot(el); } catch (e) {}
    }
    return r || null;
  }
  // -> { roots: [dokument, skyggerod, ...], els: de første maxEls elementer på tværs af rødderne, hosts: Map(vært -> skyggerod), n: antal gennemgåede elementer }
  function scan(doc, maxEls) {
    doc = doc || document;
    const now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : 0;
    let res = scanCache.res;
    if (!(res && scanCache.doc === doc && scanCache.deep === DEEP_CLOSED && now && now - scanCache.t < 50)) {
      const roots = [doc], els = [], hosts = new Map();
      let scanned = 0;
      for (let i = 0; i < roots.length; i++) {
        let list;
        try { list = roots[i].querySelectorAll('*'); } catch (e) { continue; }
        scanned += list.length;
        for (let k = 0; k < list.length; k++) {
          const el = list[k];
          if (els.length < SR_KEEP) els.push(el);
          if (roots.length < SR_MAX_ROOTS) { const r = shadowOf(el); if (r) { roots.push(r); hosts.set(el, r); } }
        }
        if (scanned > SR_MAX_SCAN) break;
        if (now && performance.now() - now > SR_MAX_MS) break;
      }
      res = { roots, els, hosts, n: scanned };
      scanCache = { doc, t: now, deep: DEEP_CLOSED, res };
      if (typeof setTimeout === 'function') setTimeout(() => { if (scanCache.res === res) scanCache = { doc: null, t: 0, deep: false, res: null }; }, 250);   // slip referencerne til elementerne igen
    }
    return (maxEls || 0) >= res.els.length ? res : { roots: res.roots, els: res.els.slice(0, maxEls || 0), hosts: res.hosts, n: res.n };
  }
  function deepAll(doc, sel, roots) {
    doc = doc || document;
    const rs = roots || scan(doc, 0).roots;
    if (rs.length === 1) return Array.from(doc.querySelectorAll(sel));
    const out = [];
    for (const r of rs) { try { for (const el of r.querySelectorAll(sel)) out.push(el); } catch (e) {} }
    return out;
  }

  function reg(h) {
    h = String(h || '').toLowerCase().replace(/^\.+|\.+$/g, '').split(':')[0];
    if (h.startsWith('www.')) h = h.slice(4);
    const p = h.split('.');
    return p.length > 2 && MULTI.has(p[p.length - 2]) && p[p.length - 1].length === 2 ? p.slice(-3).join('.') : p.slice(-2).join('.');
  }

  // host/path uden query - relative adresser får kun stien (som urlparse i snapshot.py)
  function normUrl(u, pageHost) {
    u = String(u || '').trim();
    if (!u) return '';
    for (const pre of ['javascript:', 'mailto:', 'tel:', 'data:', 'blob:', '#', 'about:']) if (u.startsWith(pre)) return '';
    if (u.startsWith('//')) u = 'https:' + u;
    const m = u.match(/^(?:([A-Za-z][A-Za-z0-9+.\-]*):)?(?:\/\/([^\/?#]*))?([^?#]*)/);
    if (!m) return '';
    let host = '', path = m[3] || '';
    if (m[2] !== undefined) {
      host = m[2].replace(/^[^@]*@/, '').replace(/:\d*$/, '').toLowerCase();
      if (host.startsWith('[')) host = '';
    }
    if (host.startsWith('www.')) host = host.slice(4);
    path = path.toLowerCase();
    if (host && reg(host) === reg(pageHost)) host = '';
    return (host + path).slice(0, 90);
  }

  // model 5: det der ligger i siden uden at være tekst. SKAL give det samme som snapshot.py (scripts/parity.py)
  const CLS_OK = /^[a-z][a-z0-9_-]{2,39}$/, NAME_OK = /^[a-z][a-z0-9_-]{1,39}$/, WORDVAL = /^[a-z][a-z0-9 _-]{2,29}$/, DIG3 = /\d.*\d.*\d/;
  const HL_RELS = ['alternate', 'canonical', 'preconnect', 'dns-prefetch', 'preload', 'prefetch', 'manifest'];
  const topStr = (m, k) => Array.from(m.entries()).sort((a, b) => b[1] - a[1]).slice(0, k).map(e => e[0] + ':' + e[1]).join(' ');

  function skippable(el) {
    if (SKIP.has(el.tagName.toUpperCase())) return true;
    if (el.hasAttribute('hidden') || el.getAttribute('aria-hidden') === 'true') return true;
    const st = (el.getAttribute('style') || '').replace(/ /g, '');
    return !!st && (st.indexOf('display:none') !== -1 || st.indexOf('visibility:hidden') !== -1);
  }
  function isHiddenEl(el) {
    let cur = el;
    for (let d = 0; cur && d < 64; d++) {
      if (cur.nodeType === 1) {
        if (cur.hasAttribute('hidden') || cur.getAttribute('aria-hidden') === 'true') return true;
        const st = (cur.getAttribute('style') || '').replace(/\s+/g, '').toLowerCase();
        if (st && (st.indexOf('display:none') !== -1 || st.indexOf('visibility:hidden') !== -1)) return true;
      }
      cur = cur.parentElement || (cur.parentNode && cur.parentNode.host) || null;
    }
    return false;
  }
  function parseDim(val, ref, vw, vh) {
    if (val == null) return null;
    const s = String(val).trim().toLowerCase();
    if (!s) return null;
    const m = s.match(/^(-?\d+(?:\.\d+)?)(px|%|vw|vh)?$/);
    if (!m) return null;
    const num = parseFloat(m[1]);
    if (!(num >= 0)) return null;
    const u = m[2] || 'px';
    if (u === 'px') return num;
    if (u === '%') return (num / 100) * ref;
    if (u === 'vw') return (num / 100) * vw;
    if (u === 'vh') return (num / 100) * vh;
    return null;
  }
  function elBox(el, defW, defH, vw, vh) {
    if (isHiddenEl(el)) return { w: 0, h: 0 };
    if (typeof el.getBoundingClientRect === 'function') {
      const r = el.getBoundingClientRect();
      return { w: Math.max(0, r.width || 0), h: Math.max(0, r.height || 0) };
    }
    const st = String(el.getAttribute('style') || '');
    const sw = st.match(/(?:^|;)\s*width\s*:\s*([^;]+)/i);
    const sh = st.match(/(?:^|;)\s*height\s*:\s*([^;]+)/i);
    const w = parseDim(sw && sw[1], vw, vw, vh);
    const h = parseDim(sh && sh[1], vh, vw, vh);
    const aw = w !== null ? w : parseDim(el.getAttribute('width'), vw, vw, vh);
    const ah = h !== null ? h : parseDim(el.getAttribute('height'), vh, vw, vh);
    return { w: aw !== null ? aw : defW, h: ah !== null ? ah : defH };
  }
  // synlig tekst i dokumentrækkefølge (uden script/style/skjulte dele), mellemrum samlet, højst `limit` tegn
  function visibleText(body, limit, hosts) {
    let out = '', node = body.firstChild, steps = 0;
    const parents = [], phases = [];          // phases[i] = true mens skyggerodens børn gennemgås (så fortsætter vi med værtens egne børn)
    for (;;) {
      if (++steps > 300000) break;
      if (node) {
        if (node.nodeType === 3) {
          const t = node.nodeValue;
          if (t && t.trim()) {
            const c = clean(t);
            if (c) { out += (out ? ' ' : '') + c; if (out.length >= limit) break; }
          }
          node = node.nextSibling;
        } else if (node.nodeType === 1) {
          if (skippable(node)) node = node.nextSibling;
          else {
            const sr = hosts ? hosts.get(node) : shadowOf(node);
            if (sr && sr.firstChild) { parents.push(node); phases.push(true); node = sr.firstChild; }
            else if (node.firstChild) { parents.push(node); phases.push(false); node = node.firstChild; }
            else node = node.nextSibling;
          }
        } else node = node.nextSibling;
      } else {
        if (!parents.length) break;
        const host = parents.pop(), inShadow = phases.pop();
        if (inShadow && host.firstChild) { parents.push(host); phases.push(false); node = host.firstChild; }
        else node = host.nextSibling;
      }
    }
    return out.slice(0, limit);
  }

  // doc: Document · loc (valgfri, til test): { hostname, pathname }
  function build(doc, loc) {
    doc = doc || document;
    loc = loc || doc.location || {};
    let host = String(loc.hostname || '').toLowerCase();
    if (host.startsWith('www.')) host = host.slice(4);
    const snap = { host, path: String(loc.pathname || '/').toLowerCase().slice(0, 120) };
    const de = doc.documentElement;
    snap.lang = String((de && de.getAttribute('lang')) || '').toLowerCase().slice(0, 2);
    const titleEl = doc.querySelector('title');
    snap.title = clean(titleEl ? titleEl.textContent : '').slice(0, 200);
    const SC = scan(doc, 6000), R = SC.roots;                       // skygge-DOM: alle rødder (kun dokumentet, hvis siden ikke har nogen)
    const meta = {};
    for (const m of doc.querySelectorAll('meta')) {
      const k = String(m.getAttribute('name') || m.getAttribute('property') || '').toLowerCase();
      const c = m.getAttribute('content');
      if (k && c && !(k in meta)) meta[k] = clean(c);
    }
    snap.desc = (meta['description'] || meta['og:description'] || '').slice(0, 400);
    snap.kw = (meta['keywords'] || '').slice(0, 300);
    snap.og = clean([meta['og:type'] || '', meta['og:site_name'] || '', meta['og:title'] || ''].join(' ')).slice(0, 200);
    snap.h = deepAll(doc, 'h1,h2,h3', R).slice(0, 14).map(h => clean(textOf(h)).slice(0, 140)).filter(Boolean);

    const body = doc.body || doc.documentElement;
    const full = visibleText(body, 40000, SC.hosts);
    snap.text = full.slice(0, 2500);
    snap.tail = full.length > 3000 ? full.slice(-500) : '';

    snap.links = deepAll(doc, 'a[href]', R).slice(0, 80).map(a => [clean(textOf(a)).slice(0, 40), normUrl(a.getAttribute('href'), host)]);
    const scriptSrcEls = deepAll(doc, 'script[src]', R);
    snap.scripts = scriptSrcEls.slice(0, 40).map(s => normUrl(s.getAttribute('src'), host)).filter(Boolean);
    const inl = []; let total = 0;
    for (const s of deepAll(doc, 'script:not([src])', R).slice(0, 20)) {
      const t = String(s.getAttribute('type') || '').toLowerCase();
      if (t && t.indexOf('javascript') === -1 && t.indexOf('module') === -1 && t.indexOf('ecmascript') === -1) continue;
      const code = String(s.textContent || '').slice(0, 30000 - total);
      total += code.length; inl.push(code);
      if (total >= 30000) break;
    }
    const seen = new Set(), toks = [];
    const mm = inl.join(' ').match(IDENT) || [];
    for (const t of mm) { if (!seen.has(t)) { seen.add(t); toks.push(t); if (toks.length >= 150) break; } }
    snap.inl = toks.join(' ');
    const iframeEls = deepAll(doc, 'iframe', R);
    const iframeSrcEls = iframeEls.filter(f => f.hasAttribute('src'));
    snap.ifr = iframeSrcEls.slice(0, 10).map(f => normUrl(f.getAttribute('src'), host)).filter(Boolean);

    const cls = new Map(), dat = new Map(), att = [], seenA = new Set();
    const bump = (m, k) => m.set(k, (m.get(k) || 0) + 1);
    const allEls = SC.els;                                           // de første 6000 elementer (som før), nu også fra skyggerødder
    const nEl = allEls.length;
    for (let i = 0; i < nEl; i++) {
      const el = allEls[i];
      const c = el.getAttribute('class');
      if (c) for (const t of c.toLowerCase().split(/\s+/)) if (t && CLS_OK.test(t) && !DIG3.test(t)) bump(cls, t);
      if (att.length < 80) {
        for (const a of ['aria-label', 'alt', 'title']) {
          const t = clean(el.getAttribute(a)).slice(0, 60);
          if (t && !seenA.has(t)) { seenA.add(t); att.push(t); }
        }
      }
      const names = [];
      for (const at of el.attributes) if (at.name.startsWith('data-')) names.push(at.name);
      names.sort();
      for (const k of names) {
        const name = k.slice(5);
        if (!NAME_OK.test(name) || DIG3.test(name)) continue;
        bump(dat, name);
        const v = String(el.getAttribute(k) || '').trim().toLowerCase();
        if (WORDVAL.test(v) && !DIG3.test(v)) bump(dat, name + '=' + v);
      }
    }
    snap.cls = topStr(cls, 200);
    snap.dat = topStr(dat, 100);
    snap.att = att.slice(0, 80);
    const med = [], seenM = new Set();
    for (const el of deepAll(doc, 'img,source,video,audio,track', R).slice(0, 600)) {
      for (const a of ['src', 'data-src', 'poster']) {
        const u = normUrl(el.getAttribute(a), host);
        if (u && !seenM.has(u)) { seenM.add(u); med.push(u); }
      }
      if (med.length >= 60) break;
    }
    snap.med = med.slice(0, 60);
    const hl = [], seenH = new Set();
    for (const el of Array.from(doc.querySelectorAll('link[href]')).slice(0, 200)) {
      const rels = String(el.getAttribute('rel') || '').toLowerCase().split(/\s+/).filter(Boolean);
      let rel = rels.find(r => HL_RELS.indexOf(r) >= 0);
      if (!rel) continue;
      if (rel === 'alternate') {
        const lang = String(el.getAttribute('hreflang') || '').toLowerCase().slice(0, 8);
        if (!lang) continue;
        rel = 'alternate:' + lang;
      }
      const e = rel + '|' + normUrl(el.getAttribute('href'), host);
      if (!seenH.has(e)) { seenH.add(e); hl.push(e); }
      if (hl.length >= 40) break;
    }
    snap.hl = hl;

    snap.forms = deepAll(doc, 'form', R).slice(0, 4).map(f => {
      const bits = Array.from(f.querySelectorAll('input,button,textarea')).slice(0, 12).map(i => {
        const ty = String(i.getAttribute('type') || '').toLowerCase();
        return clean([i.getAttribute('placeholder'), i.getAttribute('aria-label'), i.getAttribute('name'),
          (ty === 'submit' || ty === 'button') ? i.getAttribute('value') : '', i.tagName === 'BUTTON' ? textOf(i) : ''].filter(Boolean).join(' '));
      });
      return [normUrl(f.getAttribute('action'), host), clean(bits.join(' ')).slice(0, 160)];
    });
    const isText = i => { const ty = i.getAttribute('type'); return ty === null || ty === 'text' || ty === 'search' || ty === 'url'; };
    const textInputs = deepAll(doc, 'input', R).filter(isText);
    snap.inputs = textInputs.slice(0, 8).map(i => clean([i.getAttribute('placeholder'), i.getAttribute('aria-label'), i.getAttribute('name')].filter(Boolean).join(' ')).slice(0, 80)).filter(Boolean);

    const vw = Math.max(1, (doc.defaultView && doc.defaultView.innerWidth) || 1400);
    const vh = Math.max(1, (doc.defaultView && doc.defaultView.innerHeight) || 900);
    const canvasEls = deepAll(doc, 'canvas', R);
    let canvasFrac = 0;
    for (const el of canvasEls.slice(0, 20)) {
      const b = elBox(el, 300, 150, vw, vh);
      const f = Math.min(1000, Math.max(0, Math.round((b.w * b.h) / (vw * vh) * 1000)));
      if (f > canvasFrac) canvasFrac = f;
    }
    let largeIf = 0;
    for (const el of iframeEls.slice(0, 20)) {
      const b = elBox(el, 300, 150, vw, vh);
      if (b.w >= 300 && b.h >= 240) largeIf++;
    }
    const btnRoleEls = deepAll(doc, 'button,[role="button"]', R);
    const btns = [], seenB = new Set();
    for (const el of btnRoleEls.slice(0, 200)) {
      if (isHiddenEl(el)) continue;
      let inForm = false;
      for (let p = el, d = 0; p && d < 64; d++) {
        if (p.tagName && p.tagName.toUpperCase() === 'FORM') { inForm = true; break; }
        p = p.parentElement || (p.parentNode && p.parentNode.host) || null;
      }
      if (inForm) continue;
      const txt = clean(textOf(el)).slice(0, 40);
      if (txt && !seenB.has(txt)) {
        seenB.add(txt);
        btns.push(txt);
        if (btns.length >= 24) break;
      }
    }
    snap.btns = btns;
    const srcdocs = [];
    for (const f of iframeEls) {
      if (!f.hasAttribute('srcdoc')) continue;
      const sd = f.getAttribute('srcdoc');
      if (sd) srcdocs.push(String(sd).slice(0, 4000));
      if (srcdocs.length >= 10) break;
    }
    const obfSrc = inl.join(' ') + (srcdocs.length ? ' ' + srcdocs.join(' ') : '');
    let b64Cnt = (obfSrc.match(/;base64,[A-Za-z0-9+\/=]{16,}/g) || []).length;
    const srcEls = !iframeSrcEls.length ? scriptSrcEls.slice(0, 50)
      : !scriptSrcEls.length ? iframeSrcEls.slice(0, 50)
      : (iframeSrcEls.length + scriptSrcEls.length <= 50) ? iframeSrcEls.concat(scriptSrcEls)
      : deepAll(doc, 'iframe[src],script[src]', R).slice(0, 50);
    for (const el of srcEls) {
      const src = String(el.getAttribute('src') || '').trim().toLowerCase();
      const isIf = el.tagName && el.tagName.toUpperCase() === 'IFRAME';
      if (/^data:[^"'\s>]*;base64,/.test(src) || (isIf && src.startsWith('javascript:'))) b64Cnt++;
    }
    const obfCounts = {
      atob: (obfSrc.match(/\batob\s*\(/gi) || []).length,
      fcc: (obfSrc.match(/fromcharcode\s*\(/gi) || []).length,
      hex: (obfSrc.match(/\\x[0-9a-f]{2}|\\u00[0-9a-f]{2}/gi) || []).length,
      eval: (obfSrc.match(/\beval\s*\(/g) || []).length,
      fn: (obfSrc.match(/\bnew\s+Function\s*\(/g) || []).length,
      obfId: (obfSrc.match(/\b_0x[0-9a-f]{3,}\b/gi) || []).length,
      dw: (obfSrc.match(/document\s*\.\s*write(?:ln)?\s*\(/gi) || []).length,
      b64: b64Cnt,
    };
    const obf = {};
    for (const k of Object.keys(obfCounts)) if (obfCounts[k] > 0) obf[k] = Math.min(100, obfCounts[k]);
    snap.obf = obf;

    const q = s => deepAll(doc, s, R).length;
    snap.c = {
      canvas: canvasEls.length, iframe: iframeEls.length, form: q('form'), inputText: textInputs.length, inputUrl: q('input[type="url"]'),
      button: btnRoleEls.filter(el => el.tagName && el.tagName.toUpperCase() === 'BUTTON').length + deepAll(doc, 'input', R).filter(i => { const ty = i.getAttribute('type'); return ty === 'submit' || ty === 'button'; }).length,
      a: q('a[href]'), img: q('img'), script: q('script'), video: q('video'), audio: q('audio'), p: q('p'), article: q('article'), time: q('time'), h1: q('h1'),
      textLen: full.length,
      shadow: R.length - 1,                                          // antal skyggerødder (kun til diagnose; modellen læser ikke feltet)
      canvasFrac,
      largeIf,
    };
    return snap;
  }

  const api = { build, normUrl, visibleText, reg, scan, deepAll, shadowOf, setDeepClosed };
  root.NS_SNAP = api;
  if (typeof module === 'object' && module && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : self);
