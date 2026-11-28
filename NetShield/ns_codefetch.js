// Copyright (c) 2026 Mathias Harald Andersen - All Rights Reserved
// NetShield - Proprietær kode (må frit bruges via Chrome Web Store, men ikke kopieres eller genbruges uden tilladelse)
// Filnavn: ns_codefetch.js
// NS-CANARY-ID: 7b8f-9a2c-7r5e-bf63-8201-THISTED-SHIELD
// Version 4.4.3 - henter sidens EGNE scripts til AI'en ("kode-læseren")
//
// Kører i den isolerede verden. Henter de første ca. 100 kB af op til 8 af de scripts siden selv har indlæst - KUN fra sidens egen server
// (samme adresse som siden). Scripts fra andre servere (reklamer, statistik, CDN'er) hentes aldrig, og der sendes ingen forespørgsler dertil.
// Cache først (ingen forespørgsel). KUN hvis et script ikke ligger i cachen (fx fordi serveren sender `no-store`) hentes det fra sidens egen server, uden cookies og aldrig videre
// til en anden server; ellers kunne en side skjule sin kode ved at forbyde caching, og AI'en ville være blind.
// Teksten gives videre til AI'en (udvidelsens egen baggrundsproces), som tæller ord og straks smider den væk. Intet gemmes og intet forlader maskinen.
// Standardbiblioteker (jQuery, analytics ...) springes over. (Model 4 er trænet med kode fra egen OG fremmede servere; målt: at nøjes med sidens egen ændrer tallene med højst 2 sider.)
(function (root) {
  'use strict';
  const HEAD = 100000, MAX_OK = 8, MAX_TOTAL = 600000, MAX_SAME = 10, MAX_BLOB = 4;
  const BENIGN = /jquery|bootstrap|react(?:\.|-dom)|vue(?:\.|@)|angular|gtag|googletagmanager|google-analytics|facebook\.net|cloudflareinsights|recaptcha|sentry|newrelic|hotjar|clarity\.ms|fontawesome|polyfill|lodash|moment|axios\.min/i;
  const SW_RE = /serviceWorker\s*\.\s*register\s*\(\s*(['"`])([^'"`\s]{1,200})\1/g;
  let cpu = 0, net = 0;                                           // tid brugt på afkodning og antal forespørgsler til sidens egen server (kun til test/log)

  // De første HEAD bytes af et script som tekst, eller null (fejl, ikke-script)
  async function fetchHead(url) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 6000);
    try {
      // 1) browserens cache (der sendes ingen forespørgsel)  2) ligger scriptet ikke i cachen: ét kald til sidens egen server (same-origin: følger aldrig en omdirigering til en anden server)
      let r;
      if (/^blob:/i.test(url)) {
        r = await fetch(url, { signal: ctl.signal }).catch(() => null);
      } else {
        r = await fetch(url, { credentials: 'omit', cache: 'only-if-cached', mode: 'same-origin', signal: ctl.signal }).catch(() => null);
        if (!r || !r.ok) { net++; r = await fetch(url, { credentials: 'omit', mode: 'same-origin', signal: ctl.signal }); }
      }
      if (!r || !r.ok) return null;
      if (String(r.headers.get('content-type') || '').toLowerCase().indexOf('html') >= 0) return null;     // blød 404 / SPA-fallback er ikke et script
      let buf;
      if (r.body && r.body.getReader) {
        const rd = r.body.getReader(), chunks = [];
        let n = 0;
        while (n < HEAD) {
          const { done, value } = await rd.read();
          if (done) break;
          chunks.push(value); n += value.length;
        }
        try { rd.cancel(); } catch (e) {}
        const c0 = performance.now();
        buf = new Uint8Array(Math.min(n, HEAD));
        let o = 0;
        for (const c of chunks) { const take = Math.min(c.length, HEAD - o); if (take <= 0) break; buf.set(c.subarray(0, take), o); o += take; }
        cpu += performance.now() - c0;
      } else {
        buf = new Uint8Array(await r.arrayBuffer()).subarray(0, HEAD);
      }
      const d0 = performance.now();
      const text = new TextDecoder('utf-8').decode(buf);
      cpu += performance.now() - d0;
      return text;
    } catch (e) {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  // -> { texts, nsrc, nsame, nforeign, ok, fail, sw, ... }
  //    texts = []   : siden har slet ingen scripts
  //    texts = null : scripts findes, men ingen af sidens egne kunne hentes (fx fordi alle er fra fremmede servere)
  async function collect(opts) {
    opts = opts || {};
    const isOwn = opts.isOwn || (() => false);
    const t0 = Date.now(), deadline = t0 + 12000;
    cpu = 0; net = 0;
    const dq = (sel) => { try { if (typeof NS_SNAP !== 'undefined' && NS_SNAP.deepAll) return NS_SNAP.deepAll(document, sel); } catch (e) {} return Array.from(document.querySelectorAll(sel)); };   // skygge-DOM (v4.6.3)
    const seen = new Set(), cands = [];
    for (const el of dq('script[src]')) {
      let u = el.src || '';                                       // absolut adresse (tager højde for <base>)
      if (!u) continue;
      u = u.split('#')[0];
      if (!/^(?:https?|blob):/i.test(u) || isOwn(u) || BENIGN.test(u) || seen.has(u)) continue;
      seen.add(u); cands.push(u);
    }
    const isBlob = (u) => /^blob:/i.test(u);
    const sameOrigin = (u) => {
      try {
        const x = new URL(u);
        if (x.protocol === 'blob:') return location.origin !== 'null' && x.origin === location.origin;
        return x.origin === location.origin;
      } catch (e) { return false; }
    };
    const same = cands.filter(sameOrigin), foreign = cands.filter(u => !sameOrigin(u) && !isBlob(u));
    const sameHttp = same.filter(u => !isBlob(u)), sameBlob = same.filter(isBlob);
    const queue = sameHttp.slice(0, MAX_SAME - Math.min(sameBlob.length, MAX_BLOB)).concat(sameBlob.slice(0, MAX_BLOB));
    const hostOf = (u) => { try { return new URL(u).hostname; } catch (e) { return ''; } };
    const texts = [], fetched = new Set(), failHosts = new Set();
    let ok = 0, fail = 0, total = 0, sw = 0;
    for (const u of queue) {                                       // KUN sidens egen server / same-origin blob; fremmede servere kontaktes aldrig
      if (ok >= MAX_OK || total >= MAX_TOTAL || Date.now() > deadline) break;
      fetched.add(u);
      const t = await fetchHead(u);
      if (t === null) { fail++; failHosts.add(hostOf(u)); continue; }
      texts.push(t); ok++; total += t.length;
    }
    // service worker: registreret (fra proben) eller nævnt i et kald til serviceWorker.register('...') i siden eller i et af scriptsene (altid samme server)
    if (cands.length) {
      const swUrls = [];
      const addSw = (raw) => {
        try {
          const u = new URL(raw, document.baseURI).href.split('#')[0];
          if (sameOrigin(u) && !fetched.has(u) && swUrls.indexOf(u) < 0) swUrls.push(u);
        } catch (e) {}
      };
      (opts.swUrls || []).slice(0, 2).forEach(addSw);
      const inline = dq('script:not([src])').slice(0, 20).map(s => (s.textContent || '').slice(0, 60000));
      for (const t of texts.concat(inline)) {
        if (swUrls.length >= 2) break;
        SW_RE.lastIndex = 0;
        let m;
        while ((m = SW_RE.exec(t)) !== null) addSw(m[2]);
      }
      for (const u of swUrls.slice(0, 3)) {
        if (Date.now() > deadline) break;
        const t = await fetchHead(u);
        if (t !== null) { texts.push(t); sw++; }
      }
    }
    return {
      texts: cands.length === 0 ? [] : (texts.length ? texts : null),
      nsrc: cands.length, nsame: same.length, nforeign: foreign.length, ok, fail, sw, ms: Date.now() - t0, cpu: Math.round(cpu), net,
      failHosts: Array.from(failHosts).filter(Boolean).slice(0, 3),
      foreignHosts: Array.from(new Set(foreign.map(hostOf))).filter(Boolean).slice(0, 3),
    };
  }

  root.NS_CODEFETCH = { collect, fetchHead, HEAD };
})(typeof self !== 'undefined' ? self : this);
