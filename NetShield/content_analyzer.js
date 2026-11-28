// Copyright (c) 2026 Mathias Harald Andersen - All Rights Reserved
// NetShield - Proprietær kode (må frit bruges via Chrome Web Store, men ikke kopieres eller genbruges uden tilladelse)
// Filnavn: content_analyzer.js
// Version 4.3 - Lokal sidescanner (kode, struktur og adfærd) + lille lokal AI-model som ekstra signal
// NS-CANARY-ID: 7b8f-9a2c-7r5e-bf63-8201-THISTED-SHIELD
//
// Kører i den ISOLEREDE verden (siden kan ikke se eller ændre den). Alt sker lokalt i browseren.

(function () {
    'use strict';
    const S = NS_SIG;

    // Hostnavn. __NS_TEST_HOST findes kun i testopsætningen (siden kan ikke sætte den i produktion)
    // Udvidelsens egne filer scannes aldrig (de indeholder selv alle signaturerne)
    const EXT_BASE = (() => { try { return chrome.runtime.getURL('') || ''; } catch (e) { return ''; } })();
    const isOwn = (u) => !!EXT_BASE && String(u).startsWith(EXT_BASE);

    const HOST = () => ((self.__NS_TEST_HOST || location.hostname) || '').toLowerCase();

    // Hvidliste: skolens egne sider scannes ikke
    let cachedAllowlist = [];
    function syncAllowlist() {
        try {
            chrome.storage.local.get(['cachedSuperAllowlist', 'cachedAllowedSites'], (res) => {
                cachedAllowlist = [...(res?.cachedSuperAllowlist || []), ...(res?.cachedAllowedSites || [])];
            });
        } catch (e) {}
    }
    syncAllowlist();
    try {
        chrome.storage.onChanged.addListener((changes, area) => {
            if (area === 'local' && (changes.cachedSuperAllowlist || changes.cachedAllowedSites)) syncAllowlist();
        });
    } catch (e) {}

    const hostMatches = (h, d) => !!h && !!d && (h === d || h.endsWith('.' + d));
    const isUntrusted = (h) => S.untrustedHosting.some(d => hostMatches(h, d));
    function isSchoolHost(h, list) {
        if (!h || isUntrusted(h)) return false;
        return list.some(s => hostMatches(h, (s || '').toLowerCase()));
    }
    // Google Sites-stier med kendte unblocked-spil/proxy-ord er aldrig "fredede" skolesider
    const UNBLOCKED_GSITE_RE = /(?:unbl[o0]ck|bypass|sh1mmer|turbowarp|ubg\d+|ubg-?\w+|classroom-?[567]x|thegamecompilation|totallyscience|definitelyscience|3kh0|selenite|(?:free|online|arcade|html5|flash|web|crazy|cool|fun|top|best|secret|school|hacked|premium)[-_]?games?|games?[-_]?(?:unblock|hub|portal|arcade|free|online|zone|room|play|mirror|compilation|collection)|(?:play|online)[-_]?games?|slope-?(?:game|unblocked|io|\d)|retro-?bowl|eaglercraft|cookie-?clicker|1v1|smash-?karts|krunker|shell-?shock|drift-?hunters|geometry-?dash|paper-?io|bitlife|moto-?x3m|basket-?random|soccer-?random|run-?3|vex-?[3-8]|cluster-?rush|friday-?night-?funkin|subway-?surfers|tunnel-?rush|drive-?mad|poly-?track|snow-?rider)/i;

    function isLocallySafe() {
        const urlStr = (location.href || '').toLowerCase();
        if ((urlStr.includes('sites.google.com/view/') || urlStr.includes('sites.google.com/site/')) && UNBLOCKED_GSITE_RE.test(urlStr)) return false;
        const all = [...NS_CORE_SCHOOL_SITES, ...cachedAllowlist];
        if (isSchoolHost(HOST(), all)) return true;
        // Iframe på en godkendt skoleside (fx Gangetabeller.dk -> Tafeldiploma.nl).
        // Kun iframes: en side man når via Google-søgning får IKKE fritagelse pga. referrer.
        if (window !== window.top) {
            let topHost = '';
            try {
                const ao = location.ancestorOrigins;
                if (ao && ao.length) topHost = new URL(ao[ao.length - 1]).hostname.toLowerCase();
            } catch (e) {}
            if (!topHost && document.referrer) {
                try { topHost = new URL(document.referrer).hostname.toLowerCase(); } catch (e) {}
            }
            if (isSchoolHost(topHost, all)) return true;
        }
        return false;
    }

    // Tilstand
    const state = {
        probe: null,                  // seneste øjebliksbillede fra proben
        codeSignals: new Map(),       // fund i kode (id -> signal), bevares mellem analyser
        fetched: new Set(),           // scripts vi allerede har hentet
        inlineSeen: new WeakSet(),    // inline-scripts vi allerede har scannet
        fetching: 0,
        scanned: 0,                   // antal hentede scripts (loft)
        bytes: 0,                     // samlet hentet kode
        blocked: false,
        runs: 0,
        mutationRuns: 0
    };
    const MAX_SCRIPT_FETCHES = 18;
    const MAX_SCRIPT_BYTES = 1500000;      // pr. script (Scramjet-bundlen er ca. 870 KB)
    const MAX_TOTAL_BYTES = 12000000;      // samlet pr. side

    // Proben (sidens JS-verden) svarer synkront på en forespørgsel
    function readProbe() {
        let snap = null;
        const onData = (e) => { try { snap = JSON.parse(e.detail); } catch (_) {} };
        document.addEventListener('NetShieldProbeData', onData);
        try { document.dispatchEvent(new CustomEvent('NetShieldProbeRequest')); } catch (_) {}
        document.removeEventListener('NetShieldProbeData', onData);
        if (snap) {                                                                  // forsvar (v4.7.4): lister der alligevel kom som tekst/andet, må aldrig vælte hele analysen
            for (const k of ['ctx', 'sw', 'ws', 'reqs', 'ifr', 'writes', 'globals', 'workers']) {
                let v = snap[k];
                if (typeof v === 'string') { try { v = JSON.parse(v); } catch (_) { v = []; } }
                snap[k] = Array.isArray(v) ? v : [];
            }
            for (const k of ['t', 'raf', 'kd', 'gp', 'pl', 'fs', 'csr', 'fi', 'si', 'wasm', 'audio', 'rtc', 'offscreen', 'mouse', 'clicks']) {
                const n = Number(snap[k]);
                snap[k] = Number.isFinite(n) && n >= 0 ? n : 0;
            }
            state.probe = snap;
        }
        return state.probe || {
            t: 0, raf: 0, kd: 0, gp: 0, pl: 0, fs: 0, csr: 0, fi: 0, si: 0,
            wasm: 0, audio: 0, rtc: 0, offscreen: 0, mouse: 0, clicks: 0,
            ctx: [], sw: [], ws: [], reqs: [], ifr: [], writes: [], globals: [], workers: []
        };
    }

    // Spillerens tastetryk. Tæller KUN piletaster/WASD/mellemrum udenfor tekstfelter, og kun når siden selv har taget
    // tasten over (preventDefault, som spil gør for at siden ikke scroller). Hvad der skrives gemmes aldrig.
    const keys = { buckets: {} };
    const GAME_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' ', 'w', 'a', 's', 'd', 'W', 'A', 'S', 'D']);
    const T0 = Date.now();
    function isEditable(el) {
        try { return !!el && !!el.tagName && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable); } catch (e) { return false; }
    }
    window.addEventListener('keydown', (ev) => {
        if (!GAME_KEYS.has(ev.key) || isEditable(ev.target)) return;
        // Aflæs defaultPrevented FØRST når alle sidens egne lyttere har kørt (vores lytter er registreret først)
        setTimeout(() => {
            if (!ev.defaultPrevented) return;
            const b = Math.floor((Date.now() - T0) / 15000);
            keys.buckets[b] = (keys.buckets[b] || 0) + 1;
            if (keys.buckets[b] === 12) scheduleAnalyze(200);
        }, 0);
    }, true);

    // Små hjælpere
    const firstHit = (text, tokens) => tokens.find(t => text.includes(t));
    const distinct = (text, tokens) => tokens.filter(t => text.includes(t)).length;
    const sum = (arr) => arr.reduce((a, s) => a + s.w, 0);
    // Samme (art, id) tæller kun én gang (højeste vægt vinder)
    function dedupe(list) {
        const m = new Map();
        for (const s of list) {
            const key = s.k + '|' + s.id;
            const old = m.get(key);
            if (!old || s.w > old.w || (s.def && !old.def)) m.set(key, s);
        }
        return [...m.values()];
    }

    // KODE-SCANNING: finder fingeraftryk i tekst (scripts, service workers, filnavne ...)
    // Scanningen arbejder i stykker (SLICE) og samler fund på tværs af stykkerne, så en stor fil ikke blokerer sidens hovedtråd
    // (1,4 MB på én gang tog ~260 ms; stykker på 150 KB tager under 30 ms). OVERLAP sikrer at et token på en grænse ikke mistes.
    const SLICE = 150000, OVERLAP = 160;
    const yieldMain = () => new Promise(r => setTimeout(r, 0));
    function newAcc() {
        return { proxy: new Set(), headers: new Set(), rewrites: new Set(), dunder: new Set(), core: new Set(), support: new Set(),
                 engS: new Set(), engL: new Set(), cloud: new Set(), cors: false, portal: false, portalDom: false, emu: false, ads: false };
    }
    // v4.7.5 / v5.1: Nogle proxies og spilportaler skjuler navne via String.fromCharCode(...), atob(...) eller \xHH/\u00HH.
    // Kun konstante printbare ASCII-strenge afkodes og matches KUN mod de definitive proxyCode- og gamePortalTokens-signaturer (nul risiko på skolesider).
    function decodeObfuscated(raw, t) {
        let out = '';
        if (t.includes('fromcharcode(')) {
            const re = /fromcharcode\(\s*((?:0x[0-9a-f]+|\d+)(?:\s*,\s*(?:0x[0-9a-f]+|\d+)){3,40})\s*\)/g;
            let m, n = 0;
            while ((m = re.exec(t)) !== null && ++n <= 60) {
                const nums = m[1].split(',').map(x => Number(x.trim()));
                if (nums.every(c => Number.isFinite(c) && c >= 32 && c <= 126)) out += ' ' + String.fromCharCode(...nums);
            }
        }
        if (t.includes('atob(') && typeof atob === 'function') {
            const re = /\batob\(\s*(['"`])([A-Za-z0-9+/]{6,120}={0,2})\1\s*\)/g;
            let m, n = 0;
            while ((m = re.exec(raw)) !== null && ++n <= 60) {
                try {
                    const d = atob(m[2]);
                    if (/^[\x20-\x7e]{4,}$/.test(d)) out += ' ' + d;
                } catch (e) {}
            }
        }
        if (t.includes('\\x') || t.includes('\\u00')) {
            const re = /(?:\\x[0-9a-f]{2}|\\u00[0-9a-f]{2}){4,60}/gi;
            let m, n = 0;
            while ((m = re.exec(t)) !== null && ++n <= 60) {
                const parts = m[0].match(/(?:\\x|\\u00)([0-9a-f]{2})/gi) || [];
                const nums = parts.map(h => parseInt(h.slice(-2), 16));
                if (nums.length >= 4 && nums.every(c => c >= 32 && c <= 126)) out += ' ' + String.fromCharCode(...nums);
            }
        }
        return out.toLowerCase();
    }
    const GAMEPLAY_SUPPORT_TOKS = ['enemy', 'enemies', 'bullet', 'hitbox', 'collision', 'sprite', 'spritesheet', 'tilemap', 'tileset', 'lives'];
    function scanSlice(raw, t, acc) {
        const dec = decodeObfuscated(raw, t);
        for (const g of S.proxyCode) if (!acc.proxy.has(g.id) && g.tokens.some(tok => t.includes(tok) || (dec && dec.includes(tok)))) acc.proxy.add(g.id);
        for (const h of S.proxySecurityHeaders) if (!acc.headers.has(h) && t.includes(h)) acc.headers.add(h);
        for (const h of S.proxyRewriteIdioms) if (!acc.rewrites.has(h) && t.includes(h)) acc.rewrites.add(h);
        const dm = t.match(S.proxyDunderRe); if (dm) dm.forEach(x => acc.dunder.add(x));
        for (const h of S.gameCodeCore) if (!acc.core.has(h) && t.includes(h)) acc.core.add(h);
        for (const h of S.gameCodeSupport) if (!acc.support.has(h) && t.includes(h)) acc.support.add(h);
        if (!acc.cors && firstHit(t, S.corsProxyTokens)) acc.cors = true;
        if (!acc.portal && (firstHit(t, S.gamePortalTokens) || (dec && firstHit(dec, S.gamePortalTokens)))) acc.portal = true;
        if (!acc.portalDom && firstHit(t, S.gamePortalDomainTokens || [])) acc.portalDom = true;
        if (!acc.emu && firstHit(t, S.emulatorTokens)) acc.emu = true;
        if (!acc.ads && firstHit(t, S.adTokens)) acc.ads = true;
        for (const g of S.engineStrong) if (!acc.engS.has(g.id) && g.tokens.some(tok => t.includes(tok))) acc.engS.add(g.id);
        for (const g of S.engineLib) if (!acc.engL.has(g.id) && g.tokens.some(tok => t.includes(tok))) acc.engL.add(g.id);
        for (const tok of (S.cloudCode || [])) if (!acc.cloud.has(tok) && t.includes(tok)) acc.cloud.add(tok);
    }
    function accToSignals(acc, source) {
        const found = [];
        acc.proxy.forEach(id => found.push({ k: 'proxy', id: 'code:' + id, w: 10, def: true, src: source }));
        // Generelle idiomer (uafhængige af navne): sikkerheds-headere der fjernes, omskrivning af adresser, "__navn$ord"
        if (acc.headers.size >= 4) found.push({ k: 'proxy', id: 'code:header-stripper', w: 8, src: source });
        if (acc.rewrites.size >= 3) found.push({ k: 'proxy', id: 'code:url-rewriter', w: 8, src: source });
        const dEx = [...acc.dunder].slice(0, 4).join(',');
        if (acc.dunder.size >= 3) found.push({ k: 'proxy', id: 'code:dunder-fields', w: 8, src: source, ex: dEx });
        else if (acc.dunder.size >= 1) found.push({ k: 'proxy', id: 'code:dunder-fields', w: 2, src: source, ex: dEx });
        // Spil-kode: rig spildynamik giver code:game-logic (5); enklere tegn forbliver støtte i code:game-idioms (3)
        if ((acc.core.size >= 3 && acc.support.size >= 5 && GAMEPLAY_SUPPORT_TOKS.some(tok => acc.support.has(tok))) || (acc.core.size >= 5 && acc.support.size >= 5)) {
            found.push({ k: 'game', id: 'code:game-logic', w: 5, src: source });
        } else if (acc.core.size >= 2 && acc.support.size >= 3) {
            found.push({ k: 'game', id: 'code:game-idioms', w: 3, src: source });
        }
        if (acc.cors) found.push({ k: 'proxy', id: 'code:cors-proxy', w: 2, txt: true, src: source });
        if (acc.portal) found.push({ k: 'game', id: 'code:game-portal', w: 10, def: true, src: source });
        if (acc.portalDom) {                                  // v4.6.3: rent domænenavn: kun definitivt i adresser der indlæses (filnavne) og i en iframes srcdoc, ellers svagt
            if (source === 'filenames' || source === 'srcdoc') found.push({ k: 'game', id: 'code:game-portal', w: 10, def: true, src: source });
            else found.push({ k: 'game', id: 'code:portal-domain', w: 3, src: source });
        }
        if (acc.emu) found.push({ k: 'game', id: 'code:emulator', w: 10, def: true, src: source });
        acc.engS.forEach(id => found.push({ k: 'game', id: 'engine:' + id, w: 5, src: source }));
        acc.engL.forEach(id => found.push({ k: 'game', id: 'lib:' + id, w: 2, src: source }));
        if (acc.cloud.size > 0) found.push({ k: 'cloud', id: 'code:cloud-rd', w: 4, src: source });
        if (acc.ads) found.push({ k: 'game', id: 'ads', w: 2, src: source });
        return found;
    }
    // Korte tekster (filnavne, document.write ...): scannes med det samme
    function scanCodeText(text, source) {
        const acc = newAcc();
        scanSlice(text, text.toLowerCase(), acc);
        return accToSignals(acc, source);
    }
    // Lange tekster (scripts): i stykker, og et definitivt proxy-fund stopper straks
    async function scanCodeAsync(text, source) {
        const acc = newAcc();
        for (let i = 0; i < text.length; i += SLICE) {
            const raw = text.slice(Math.max(0, i - OVERLAP), i + SLICE);
            scanSlice(raw, raw.toLowerCase(), acc);
            if (acc.proxy.size) break;
            if (i + SLICE < text.length) await yieldMain();
        }
        return accToSignals(acc, source);
    }
    function addCode(signals) {
        let changed = false;
        for (const s of signals) {
            const key = s.k + '|' + s.id;
            if (!state.codeSignals.has(key)) { state.codeSignals.set(key, s); changed = true; }
        }
        return changed;
    }

    async function fetchText(url, maxBytes) {
        const ctl = new AbortController();
        const timer = setTimeout(() => ctl.abort(), 6000);
        try {
            const r = /^blob:/i.test(url)
                ? await fetch(url, { signal: ctl.signal })
                : await fetch(url, { credentials: 'omit', cache: 'force-cache', signal: ctl.signal });
            if (!r.ok) return '';
            if (!r.body || !r.body.getReader) return (await r.text()).slice(0, maxBytes);
            const rd = r.body.getReader();
            const dec = new TextDecoder();
            let out = '', n = 0;
            while (n < maxBytes) {
                const { done, value } = await rd.read();
                if (done) break;
                n += value.length;
                out += dec.decode(value, { stream: true });
            }
            try { rd.cancel(); } catch (e) {}
            return out;
        } catch (e) {
            return '';
        } finally {
            clearTimeout(timer);
        }
    }

    async function scanRemote(url, source) {
        if (state.fetched.has(url) || state.scanned >= MAX_SCRIPT_FETCHES + 6 || state.bytes >= MAX_TOTAL_BYTES) return;
        state.fetched.add(url);
        state.scanned++;
        state.fetching++;
        try {
            const text = await fetchText(url, MAX_SCRIPT_BYTES);
            if (text) {
                state.bytes += text.length;
                const changed = addCode(await scanCodeAsync(text, source + ':' + url.split('/').pop().split('?')[0]));
                // Service workers henter ofte selve proxy-motoren med importScripts
                if (source === 'sw') {
                    const m = text.match(/importscripts\s*\(([^)]*)\)/i);
                    if (m) {
                        const urls = (m[1].match(/['"`]([^'"`]+)['"`]/g) || []).slice(0, 4).map(q => q.slice(1, -1));
                        for (const u of urls) { try { scanRemote(new URL(u, url).href, 'sw-import'); } catch (e) {} }
                    }
                }
                if (changed) { AI.last = 0; scheduleAnalyze(80); }
            }
        } finally {
            state.fetching--;
        }
    }

    // Finder det der er værd at scanne i koden og henter det (kun når siden ser interessant ud)
    function collectCode(f, probe, resNames) {
        // 1) Inline-scripts (altid, de er allerede i hukommelsen)
        const inlines = dq('script:not([src])').slice(0, 60);
        const fresh = [];
        for (const el of inlines) {
            if (state.inlineSeen.has(el)) continue;
            state.inlineSeen.add(el);
            const tp = (el.getAttribute('type') || '').trim().toLowerCase();
            if (tp && !/(?:javascript|ecmascript|^module$)/.test(tp)) continue;
            const code = (el.textContent || '').slice(0, 200000);
            if (code.length > 20) fresh.push(code);
        }
        if (fresh.length) (async () => {
            let changed = false;
            for (const code of fresh) { if (addCode(await scanCodeAsync(code, 'inline'))) changed = true; }
            if (changed) { AI.last = 0; scheduleAnalyze(80); }
        })();
        // 1b) srcdoc-iframes (HTML skrevet direkte ind i en iframe)
        f.iframes.forEach(i => { if (i.srcdoc && i.srcdoc.length > 40) scanCodeAsync(i.srcdoc.slice(0, 200000), 'srcdoc').then(s => { if (addCode(s)) { AI.last = 0; scheduleAnalyze(80); } }); });
        // 1c) Web workers (proxy-transport kører i workers)
        (probe.workers || []).forEach(u => { try { scanRemote(new URL(u, location.href).href, 'worker'); } catch (e) {} });
        // 2) Service workers: altid (proxy-motoren ligger her)
        (probe.sw || []).forEach(sw => { try { scanRemote(new URL(sw.u, location.href).href, 'sw'); } catch (e) {} });
        // 3) Eksterne scripts: kun hvis siden ligner en app (canvas, stor iframe, adressefelt, service worker, spil-loop ...)
        const interesting = f.canvases.length > 0 || (probe.ctx || []).length > 0 || f.largeIframe || f.urlInput ||
            f.proxyInputId || f.proxyFormAction || (probe.sw || []).length > 0 || (probe.ws || []).length > 0 ||
            (probe.workers || []).length > 0 || probe.raf > 60 || (probe.fi || 0) >= 1 ||
            (probe.wasm || 0) > 0 || (probe.audio || 0) > 0 || (probe.rtc || 0) > 0 || (probe.offscreen || 0) > 0 ||
            f.bigAssetBytes > 800000 || f.cloakTitle || ((probe.nh || {}).get || 0) >= 1 || f.canonicalMismatch ||
            f.hubCount >= 5 || S.gameTldRe.test(f.host) || S.gameHostWordRe.test(f.host) ||
            S.proxyTitleStrong.some(k => f.title.includes(k)) ||
            /\b(?:proxy|unblock|bypass|scramjet|ultraviolet|rammerhead)\b/i.test(f.title + ' ' + f.metaKeywords) ||
            S.gameSeoRes.some(re => re.test(f.title) || re.test(f.metaDesc) || re.test(f.metaKeywords)) ||
            S.casualPlayRes.some(re => re.test(f.titleish)) ||
            (f.metaKeywords.includes('game') && f.metaKeywords.includes('play'));
        if (!interesting) return;
        const urls = new Set();
        f.scriptSrcs.forEach(u => urls.add(u));
        resNames.forEach(n => { if (/\.m?js(?:[?#]|$)/i.test(n)) urls.add(n); });
        const sameHttp = [], sameBlob = [], other = [];
        for (const u of urls) {
            if (!/^(?:https?|blob):/i.test(u) || S.benignScriptRe.test(u)) continue;
            if (/^blob:/i.test(u)) {
                try {
                    const bu = new URL(u);
                    if (location.origin !== 'null' && bu.origin === location.origin) sameBlob.push(u);
                } catch (e) {}
                continue;
            }
            (u.startsWith(location.origin) ? sameHttp : other).push(u);
        }
        // Egne (same-origin) HTTP-scripts først (reserver pladser før blob:), derefter blob: (max 4), og fremmede hvis CORS tillader det
        const MAX_BLOB = 4;
        const queueSame = sameHttp.slice(0, MAX_SCRIPT_FETCHES - Math.min(sameBlob.length, MAX_BLOB)).concat(sameBlob.slice(0, MAX_BLOB));
        [...queueSame, ...other.slice(0, 4)].slice(0, MAX_SCRIPT_FETCHES).forEach(u => scanRemote(u, 'script'));
    }

    // STRUKTUR: aflæs siden
    // Omtrentlig "registrerbart domæne" (example.co.uk, example.com); IP-adresser og localhost bruges uændret
    function siteOf(h) {
        if (!h || /^[\d.]+$/.test(h) || h.indexOf('.') < 0) return h;
        const p = h.split('.');
        if (p.length <= 2) return h;
        return (['co', 'com', 'org', 'net', 'gov', 'ac', 'edu'].includes(p[p.length - 2]) && p[p.length - 1].length === 2) ? p.slice(-3).join('.') : p.slice(-2).join('.');
    }

    // Skygge-DOM (v4.6.3): web-komponenter med shadowRoot er usynlige for querySelectorAll/document.forms/innerText. dq() samler også elementer i
    // åbne skyggerødder (og i lukkede, når siden bruger custom elements); uden skyggerødder er resultatet det samme som før. Se NS_SNAP.scan i ns_snapshot.js.
    const dq = (sel) => { try { if (typeof NS_SNAP !== 'undefined' && NS_SNAP.deepAll) return NS_SNAP.deepAll(document, sel); } catch (e) {} return Array.from(document.querySelectorAll(sel)); };
    const SR_SKIP = new Set(['STYLE', 'SCRIPT', 'TEMPLATE', 'NOSCRIPT', 'LINK', 'META']);
    function deepInnerText(body) {
        let t = typeof body.innerText === 'string' ? body.innerText : '';
        if (typeof body.innerText !== 'string') {
            if (typeof NS_SNAP !== 'undefined' && NS_SNAP.visibleText) {
                t = NS_SNAP.visibleText(body, 25000);
            } else {
                const parts = [];
                const walk = (n) => {
                    if (!n || parts.length > 2000) return;
                    if (n.nodeType === 3) { const v = (n.nodeValue || '').trim(); if (v) parts.push(v); }
                    else if (n.nodeType === 1 && !SR_SKIP.has((n.tagName || '').toUpperCase())) {
                        for (let c = n.firstChild; c; c = c.nextSibling) walk(c);
                    }
                };
                walk(body);
                t = parts.join(' ').slice(0, 25000);
            }
        }
        try {
            if (typeof NS_SNAP !== 'undefined' && NS_SNAP.scan) {
                const rs = NS_SNAP.scan(document, 0).roots;
                if (rs.length > 1) {
                    const parts = [t]; let len = t.length;
                    for (let i = 1; i < rs.length && len < 40000; i++) {
                        for (const el of Array.from(rs[i].children || []).slice(0, 200)) {
                            if (SR_SKIP.has((el.tagName || '').toUpperCase())) continue;
                            const it = el.innerText;
                            if (it) { parts.push(it); len += it.length; }
                        }
                    }
                    t = parts.join('\n');
                }
            }
        } catch (e) {}
        return t;
    }
    let moRef = null; const observedRoots = new WeakSet();
    // Ændringer inde i skyggerødder når ikke dokumentets MutationObserver: tilmeld den samme observer til hver skyggerod vi finder
    function observeShadowRoots() {
        try {
            if (!moRef || typeof NS_SNAP === 'undefined' || !NS_SNAP.scan) return;
            for (const r of NS_SNAP.scan(document, 0).roots) if (r !== document && !observedRoots.has(r)) { observedRoots.add(r); moRef.observe(r, { childList: true, subtree: true }); }
        } catch (e) {}
    }

    function gather() {
        const f = {};
        const isSvgDoc = !!(document.documentElement && document.documentElement.localName === 'svg');
        f.isSvgDoc = isSvgDoc;
        const body = document.body || (isSvgDoc ? (document.querySelector('body') || document.documentElement) : null);
        f.titleRaw = document.title || (isSvgDoc ? ((document.querySelector('title') || {}).textContent || '').trim() : '');
        f.title = f.titleRaw.toLowerCase();
        f.url = (location.href || '').toLowerCase();
        f.host = HOST();
        const rawText = body ? deepInnerText(body) : '';
        f.textLen = rawText.length;
        f.text = rawText.slice(0, 20000).toLowerCase();
        const meta = (n) => ((document.querySelector('meta[name="' + n + '"]') || {}).content || '').toLowerCase();
        // Titel, første overskrift og delings-titel (til "Play X online"-mønstre)
        const og = ((document.querySelector('meta[property="og:title"]') || {}).content || '');
        const h1 = ((document.querySelector('h1') || {}).textContent || '').slice(0, 120);
        f.titleish = (f.titleRaw + ' | ' + h1 + ' | ' + og).toLowerCase();
        f.metaDesc = meta('description');
        f.metaKeywords = meta('keywords');
        const vw = Math.max(1, window.innerWidth || 1), vh = Math.max(1, window.innerHeight || 1);

        f.canvases = dq('canvas').slice(0, 12).map(c => {
            const r = c.getBoundingClientRect();
            return (r.width * r.height) / (vw * vh);
        });
        f.canvasMaxFrac = f.canvases.length ? Math.max(...f.canvases) : 0;

        f.iframes = dq('iframe').slice(0, 20).map(i => {
            const r = i.getBoundingClientRect();
            const src = (i.getAttribute('src') || '').toLowerCase();
            let sameOrigin = !src || src.startsWith('about:') || src.startsWith('/');
            try { sameOrigin = sameOrigin || new URL(src, location.href).origin === location.origin; } catch (e) {}
            return { src, srcdoc: (i.getAttribute('srcdoc') || '').toLowerCase(), frac: (r.width * r.height) / (vw * vh), sameOrigin };
        });
        f.largeIframe = f.iframes.some(i => i.frac >= 0.6);

        // Inputfelter og knapper
        const inputs = dq('input:not([type]),input[type="text"],input[type="url"],input[type="search"],input[type="number"]').slice(0, 40);
        f.answerInputs = inputs.filter(i => i.type === 'number' || i.type === 'text').length;
        f.urlInput = inputs.some(i => i.type === 'url' || S.urlInputRe.test([i.placeholder, i.getAttribute('aria-label'), i.name, i.id, i.title].join(' ').toLowerCase()));
        // Formular der sender en webadresse ("url", "address" ...) til en sti som /service/gateway/, /proxy/, /browse/
        f.proxyFormAction = dq('form').slice(0, 10).some(fm => {
            const act = (fm.getAttribute('action') || '').toLowerCase();
            const names = Array.from(fm.elements || []).map(x => ((x.name || '') + ' ' + (x.id || '')).toLowerCase());
            return /\/(?:gateway|proxy|browse|surf|unblock|bypass|redirect|fetch|requests?|visit|go|service)(?:\/|\?|$)/.test(act) && names.some(n => /(?:^|\s)(?:url|uri|u|site|address|website|link)(?:\s|$)/.test(n));
        });
        f.proxyInputId = inputs.some(i => S.proxyInputIdRe.test(((i.id || '') + ' ' + (i.name || '')).toLowerCase()));
        const isBtnHidden = (el) => {
            let cur = el;
            for (let d = 0; cur && d < 16; d++) {
                if (cur.nodeType === 1) {
                    if (cur.hasAttribute('hidden') || cur.getAttribute('aria-hidden') === 'true') return true;
                    const st = (cur.getAttribute('style') || '').replace(/\s+/g, '').toLowerCase();
                    if (st && (st.indexOf('display:none') !== -1 || st.indexOf('visibility:hidden') !== -1)) return true;
                }
                cur = cur.parentElement || (cur.parentNode && cur.parentNode.host) || null;
            }
            return false;
        };
        const btns = dq('button,input[type="button"],input[type="submit"],[role="button"],a.btn,a.button').slice(0, 200).filter(b => !isBtnHidden(b));
        const btnTexts = [], standaloneBtnTexts = [];
        for (const b of btns) {
            const t = ((b.value || '').trim() || (b.textContent || '').trim() || (b.getAttribute('aria-label') || '').trim() || (b.getAttribute('title') || '').trim()).toLowerCase().slice(0, 40);
            if (!t) continue;
            btnTexts.push(t);
            let inForm = false;
            for (let p = b, d = 0; p && d < 16; d++) {
                if (p.tagName && p.tagName.toUpperCase() === 'FORM') { inForm = true; break; }
                p = p.parentElement || (p.parentNode && p.parentNode.host) || null;
            }
            if (!inForm) standaloneBtnTexts.push(t);
        }
        // Forklarende tekst (afsnit/overskrift/liste med rigtig tekst). En ægte proxy-landingsside har ingen.
        f.hasProse = dq('p,h1,h2,h3,li').slice(0, 80).some(el => (el.textContent || '').trim().length > 40);
        f.urlGoButton = btnTexts.some(t => S.urlButtonRe.test(t));
        f.gameBtnStrong = standaloneBtnTexts.some(t => S.gameUiStrong.some(tok => t === tok || t.includes(tok)));
        f.uiText = f.text + ' ' + btnTexts.join(' ');

        // Indhold fra et andet websted: <link rel=canonical> peger på et andet domæne end det vi er på (en proxy beholder ofte originalens)
        let canonicalHost = '';
        try { canonicalHost = new URL(((document.querySelector('link[rel="canonical"]') || {}).href) || '').hostname.toLowerCase(); } catch (e) {}
        f.canonicalHost = canonicalHost;
        f.canonicalMismatch = !!canonicalHost && siteOf(canonicalHost) !== siteOf(f.host);
        f.generator = ((document.querySelector('meta[name="generator"]') || {}).content || '').toLowerCase();

        f.faviconHrefs = Array.from(document.querySelectorAll('link[rel~="icon"]')).map(l => (l.href || '').toLowerCase());
        f.cloakTitle = S.cloakTitleRe.test(f.titleRaw.trim());

        // Links omskrevet af en server-side proxy: samme server, men stien indeholder en hel webadresse
        let rewritten = 0;
        if (!S.urlInPathOkHostRe.test(f.host)) {
            dq('a[href]').slice(0, 300).forEach(a => {
                try {
                    const u = new URL(a.getAttribute('href'), location.href);
                    if (u.origin === location.origin && (S.urlInPathRe.test(u.pathname) || S.urlInPathB64Re.test(u.pathname))) rewritten++;
                } catch (e) {}
            });
        }
        f.rewrittenLinks = rewritten;

        // Spil-hub: mange miniaturebilleder der linker til /games/<navn>
        const hubHrefs = new Set();
        dq('a[href]').slice(0, 500).forEach(a => {
            if (a.querySelector('img') && S.gameHubHrefRe.test(a.getAttribute('href') || '')) hubHrefs.add(a.getAttribute('href'));
        });
        f.hubCount = hubHrefs.size;

        // Scripts og ressourcer
        f.scriptSrcs = dq('script[src]').filter(s => s.src && !isOwn(s.src)).map(s => s.src);
        let res = [];
        try { res = performance.getEntriesByType('resource').slice(0, 500); } catch (e) {}
        res = res.filter(r => !isOwn(r.name));
        f.resNames = res.map(r => r.name);
        f.bigAssetBytes = 0; f.wasmBytes = 0;
        for (const r of res) {
            if (S.bigAssetExtRe.test(r.name)) {
                const size = r.encodedBodySize || r.decodedBodySize || 0;
                f.bigAssetBytes += size;
                if (/\.wasm(?:\.(?:br|gz))?(?:[?#]|$)/i.test(r.name)) f.wasmBytes += size;
            }
        }
        // En ROM-fil er mindst nogle kB. Er svaret synligt for os (samme oprindelse) og lille, er det ikke en ROM, men fx et CMS-endepunkt som "proxy.gba"
        // (set på sikkerdigital.dk). Er størrelsen ukendt (anden oprindelse uden Timing-Allow-Origin giver 0), gælder navnet som før.
        f.hasRom = res.some(r => S.romExtRe.test(r.name) && !(r.responseStart > 0 && (r.decodedBodySize || r.encodedBodySize || 0) < 8192));
        f.hasSwf = f.resNames.some(n => /\.swf(?:[?#]|$)/i.test(n));

        // Strukturerede data om læringsmateriale
        f.ldEdu = dq('script[type="application/ld+json"]').slice(0, 5)
            .some(s => /learningresource|educationalalignment|educationallevel|educationalaudience/i.test(s.textContent || ''));
        observeShadowRoots();
        return f;
    }

    // LILLE AI (ns_model, kører i background.js): vurderer hele siden ud fra ord og struktur.
    // Svaret bliver KUN ét signal blandt flere. Reglerne og skolesignalerne er stadig dem der afgør.
    // Snapshotet (titel, tekst, links ...) sendes kun til udvidelsens egen baggrundsproces; intet forlader maskinen og intet gemmes.
    const AI = { res: null, resT: 0, pending: false, asked: 0, tries: 0, last: 0, sig: '', hiG: 0, hiP: 0, decoyT: 0, t0: 0, modeChecked: undefined };
    const isTopFrame = window === window.top;
    const isLargeSubframe = () => !isTopFrame && window.innerWidth >= 300 && window.innerHeight >= 240;
    const isAiFrameAllowed = () => (isTopFrame || isLargeSubframe()) && !isLocallySafe();

    // KODE TIL AI'EN (ns_codefetch.js): sidens egne scripts hentes i baggrunden, så en side der skjuler sin tekst stadig afslører sin kode.
    // Teksten går kun videre til AI'en i udvidelsens egen baggrundsproces, som tæller ord og smider den væk igen. texts: undefined = endnu ikke hentet · null = ukendt · [] = ingen scripts
    const AICODE = { texts: undefined, running: false, runs: 0, nsrc: -1, info: null, retry: false, t: 0 };
    function startAICode(probe) {
        if (!isAiFrameAllowed() || AICODE.running || AICODE.runs >= (isTopFrame ? 3 : 2) || AI.asked >= 99 || typeof NS_CODEFETCH === 'undefined') return;
        if (AI.modeChecked === undefined) {                                   // er AI'en slået fra af administratoren? så hentes der ingen kode
            AI.modeChecked = false;
            try { chrome.runtime.sendMessage({ action: 'aiMode' }, (r) => { void chrome.runtime.lastError; AI.modeChecked = true; if (r && r.mode === 'off') AI.asked = 99; scheduleAnalyze(0); }); } catch (e) { AI.modeChecked = true; }
            return;
        }
        if (!AI.modeChecked) return;
        if (document.readyState !== 'complete' && Date.now() - T0 < 8000) return;     // vent til siden er indlæst: først da ligger scriptsene i browserens cache (koden læses kun derfra)
        let nsrc = 0;
        try { nsrc = dq('script[src]').length; } catch (e) { return; }
        if (AICODE.runs > 0 && nsrc <= AICODE.nsrc && !(AICODE.retry && Date.now() - AICODE.t >= 1500)) return;     // ingen nye scripts siden sidst (undtagen nyt forsøg med scripts der ikke var færdige)
        AICODE.running = true; AICODE.runs++; AICODE.nsrc = nsrc;
        NS_CODEFETCH.collect({ isOwn, swUrls: ((probe && probe.sw) || []).map(s => s.u) }).then((r) => {
            AICODE.running = false; AICODE.t = Date.now(); AICODE.retry = !!(r && r.fail > 0);
            if (r && (r.texts !== null || AICODE.texts === undefined)) AICODE.texts = r.texts;
            if (r) AICODE.info = { nsrc: r.nsrc, ok: r.ok, fail: r.fail, sw: r.sw, ms: r.ms, cpu: r.cpu, net: r.net, run: AICODE.runs };
            AI.sig = ''; AI.last = 0;                                         // spørg AI'en igen, nu med koden
            scheduleAnalyze(0);
        }, () => { AICODE.running = false; });
    }

    const ENG_CUTS = {
        raf: [1, 6, 50], kd: [1, 3, 10], gp: [1], pl: [1], fs: [1],
        sw: [1], ws: [1, 3], reqs: [1, 3, 8, 20], ifr: [1, 2, 4], writes: [1], csr: [1, 2],
        fi: [1, 3], wk: [1, 3], wasm: [1, 3], audio: [1, 3], rtc: [1, 3],
        offscreen: [1, 3], mouse: [1, 3, 10], clicks: [1, 3, 8], si: [1, 3]
    };
    function engBucket(v, cuts) {
        const n = Number(v) || 0;
        for (let i = 0; i < cuts.length; i++) if (n < cuts[i]) return i;
        return cuts.length;
    }
    function buildEngTokens(sigs, probe) {
        const tok = new Set();
        const ePre = isTopFrame ? 'e:' : 'ef:';
        const natPre = isTopFrame ? 'nat:' : 'natf:';
        const prPre = isTopFrame ? 'pr:' : 'prf:';
        const ctxPre = isTopFrame ? 'ctx:' : 'ctxf:';
        const glPre = isTopFrame ? 'gl:' : 'glf:';
        for (const s of dedupe(sigs || [])) {
            if (!s || !s.id || s.k === 'info' || s.k === 'edu') continue;
            if (s.ai || s.id.startsWith('ai-') || s.id === 'sites:ai-game' || s.id === 'decoy-page') continue;
            tok.add(ePre + s.k + ':' + s.id);
        }
        const pr = probe || {};
        const nh = pr.nh;
        if (nh && ((nh.get | 0) + (nh.dom | 0) + (nh.url | 0) + (nh.net | 0) + (nh.misc | 0) > 0)) {
            tok.add(natPre + 'get=' + Math.min(nh.get | 0, 6));
            tok.add(natPre + 'dom=' + Math.min(nh.dom | 0, 6));
            tok.add(natPre + 'url=' + Math.min(nh.url | 0, 6));
            tok.add(natPre + 'net=' + Math.min(nh.net | 0, 6));
            for (const fn of (nh.names || [])) {
                const f = String(fn || '').trim();
                if (f) tok.add(natPre + f);
            }
        }
        const prVals = {
            raf: pr.raf, kd: pr.kd, gp: pr.gp, pl: pr.pl, fs: pr.fs,
            sw: (pr.sw || []).length, ws: (pr.ws || []).length, reqs: (pr.reqs || []).length,
            ifr: (pr.ifr || []).length, writes: (pr.writes || []).length, csr: pr.csr,
            fi: pr.fi, wk: (pr.workers || []).length, wasm: pr.wasm, audio: pr.audio,
            rtc: pr.rtc, offscreen: pr.offscreen, mouse: pr.mouse, clicks: pr.clicks, si: pr.si
        };
        for (const k of Object.keys(ENG_CUTS)) {
            const b = engBucket(prVals[k], ENG_CUTS[k]);
            if (b > 0) tok.add(prPre + k + '=' + b);
        }
        for (const c of (pr.ctx || []).slice(0, 8)) {
            if (!c || typeof c !== 'object') continue;
            const w = Number(c.w) || 0, h = Number(c.h) || 0, a = w * h;
            const sz = a <= 4096 ? 'tiny' : (w === 300 && h === 150) ? 'std' : a < 160000 ? 'small' : 'big';
            tok.add(ctxPre + String(c.t) + ':' + sz);
        }
        for (const g of (pr.globals || []).slice(0, 30)) {
            if (g) tok.add(glPre + String(g).slice(0, 30));
        }
        return Array.from(tok).sort().slice(0, 80);
    }

    function askAI(sigs, probe) {
        if (!isAiFrameAllowed() || AI.pending || AI.asked >= (isTopFrame ? 7 : 3) || AI.tries >= 40) return;
        if (typeof NS_SNAP === 'undefined' || Date.now() - AI.last < 2500) return;
        AI.last = Date.now(); AI.tries++;                                      // snapshottet bygges højst hvert 2,5. sekund og højst 40 gange pr. side
        let snap;
        try { snap = NS_SNAP.build(document, { hostname: HOST(), pathname: location.pathname }); } catch (e) { return; }
        const eng = buildEngTokens(sigs, probe);
        snap.eng = eng;
        const hasCode = Array.isArray(AICODE.texts) && AICODE.texts.length > 0;
        if (snap.c.textLen < 100 && !snap.title && !snap.c.canvas && !snap.c.iframe && !hasCode && !eng.length) return;       // helt tom side: intet at vurdere (med kode eller eng tæller en side uden tekst også)
        if (Array.isArray(AICODE.texts)) snap.codeTexts = AICODE.texts;
        if (AICODE.info) snap.codeInfo = AICODE.info;
        const engSig = eng.filter(t => !t.startsWith('pr:reqs=') && !t.startsWith('prf:reqs=')).join(',');
        const sig = snap.title + '|' + Math.floor(snap.c.textLen / 400) + '|' + snap.c.canvas + '|' + snap.c.iframe + '|' + snap.c.inputText + '|' + (AICODE.texts === undefined ? 'u' : AICODE.texts === null ? 'n' : AICODE.texts.length) + '|' + engSig;
        if (sig === AI.sig) return;
        AI.sig = sig; AI.pending = true; AI.asked++; AI.last = Date.now(); AI.t0 = AI.t0 || AI.last;
        const done = (res) => {
            AI.pending = false;
            if (res && res.off) { AI.asked = 99; return; }                       // slået fra af administratoren
            if (res && res.ok && res.p) {
                AI.res = res;
                const thr = res.thr || {}, tg = (thr.game || [0.9, 0.97])[1], tp = (thr.proxy || [0.9, 0.97])[1], t = Date.now();
                AI.resT = t;
                const firstHi = (!AI.hiG && res.p.game >= tg) || (!AI.hiP && res.p.proxy >= tp) || (!AI.decoyT && res.decoy);
                AI.hiG = res.p.game >= tg ? (AI.hiG || t) : 0;                       // sammenhængende "meget sikker" siden
                AI.hiP = res.p.proxy >= tp ? (AI.hiP || t) : 0;
                AI.decoyT = res.decoy ? (AI.decoyT || t) : 0;                         // sammenhængende "dækkeside" siden
                scheduleAnalyze(0);
                // hvis modellen er meget sikker første gang, bed om en frisk bekræftelse om 3,1 s så forbigående indlæsningstoppe ikke udløser blokering
                if (firstHi) setTimeout(() => {
                    if (AI.hiG || AI.hiP || AI.decoyT) { AI.sig = ''; AI.last = 0; scheduleAnalyze(0); }
                }, 3100);
            }
        };
        try {
            if (typeof self.__NS_TEST_AI === 'function') { Promise.resolve(self.__NS_TEST_AI(snap)).then(done, () => done(null)); return; }
            chrome.runtime.sendMessage({ action: 'aiClassify', snapshot: snap }, (res) => { void chrome.runtime.lastError; done(res); });
        } catch (e) { AI.pending = false; }
    }

    // Detektorer (tilføjer signaler: {k: art, id, w: vægt, def: definitivt})
    function detectProxy(f, probe, out) {
        // txt = signal der kun bygger på tekst/titel. Det kan aldrig blokere alene (en it-artikel om proxies er ikke en proxy).
        const add = (id, w, def, txt) => out.push({ k: 'proxy', id, w, def: !!def, txt: !!txt });

        (probe.globals || []).forEach(g => { if (S.proxyGlobals.includes(g)) add('global:' + g, 10, true); });
        try { for (const k of S.proxyStorageKeys) if (localStorage.getItem(k)) add('storage:' + k, 6); } catch (e) {}

        (probe.sw || []).forEach(sw => {
            if (S.swProxyNameRes.some(re => re.test(sw.u))) add('sw-proxy-name', 10, true); else add('sw-registered', 1);
        });
        (probe.ws || []).forEach(u => { if (S.wsProxyRes.some(re => re.test(u))) add('ws-proxy-transport', 10, true); });
        if ((probe.reqs || []).some(u => S.proxyRequestRes.some(re => re.test(u)))) add('proxy-requests', 6);
        (probe.writes || []).forEach(w => scanCodeText(w, 'document.write').forEach(s => out.push(s)));

        // Sidens EGEN adresse indeholder en anden webadresse: /proxy/https://x, /<session>/https://x, /p/<base64>.
        // Server-side proxies har ingen kode-fingeraftryk, men deres sider ender altid sådan.
        const path = location.pathname || '';
        if (!S.urlInPathOkHostRe.test(f.host) && (S.urlInPathRe.test(path) || S.urlInPathB64Re.test(path))) add('url-embeds-url', 6);
        // ...og siden er fuld af links der er omskrevet på samme måde
        if (f.rewrittenLinks >= 5) add('rewritten-links', 5);

        // Adresse-felt + stor iframe = en "browser i browseren"
        if (document.getElementById('uv-form') || dq('#uv-form,form[action*="/uv/"],form[action*="/bare/"],form[action*="/prox"]').length) add('proxy-form', 5);
        if (f.proxyInputId) add('proxy-input-id', 3);
        if (f.urlInput) {
            add('url-input', 3);
            if (f.urlGoButton) add('url-go-button', 1);
            if (f.textLen < 2500) add('sparse-page', 1);
            if (f.textLen < 600 && !f.hasProse) add('minimal-page', 1);     // næsten kun adressefeltet og en knap, uden forklarende tekst
        }
        if (f.proxyFormAction) add('proxy-form-action', 3);
        if (f.largeIframe) add('large-iframe', 2);
        if (f.largeIframe && f.urlInput) add('address-bar-app', 3);
        // v5.1: næsten tom side på gratis statisk hosting hvis hele indhold er en fuldskærms cross-origin iframe (kræver fortsat AI/tekst-støtte for at blokere)
        if (window === window.top && f.largeIframe && f.textLen < 150 && !f.hasProse && S.staticHostRe.test(f.host) && f.iframes.some(i => i.frac >= 0.6 && !i.sameOrigin)) {
            add('static-iframe-wrapper', 1);
        }

        // Iframe-kilder der ligner proxy-trafik
        const tokenRe = /\/[A-Za-z0-9_%~\-]{24,}(?:[\/?#]|$)/;
        const ifrSrcs = f.iframes.map(i => ({ src: i.src, same: i.sameOrigin })).concat((probe.ifr || []).map(u => ({ src: String(u).toLowerCase(), same: true })));
        if (ifrSrcs.some(i => /proxy|unblock|ultraviolet|rammerhead/.test(i.src))) add('iframe-src-proxy', 3);
        if (ifrSrcs.some(i => /\/service\/[^\/?#]{20,}/.test(i.src))) add('iframe-service-token', 4);
        else if (ifrSrcs.some(i => i.same && i.src && !/^about:/.test(i.src) && tokenRe.test(i.src))) add('iframe-token-path', 2);

        // Har siden udskiftet browserens egne funktioner? (se probe: URL-omskrivende proxies udskifter mange af dem)
        const nh = probe.nh || { get: 0, dom: 0, url: 0, net: 0, misc: 0, names: [] };
        if ((nh.get || 0) + nh.dom + nh.url + nh.net + (nh.misc || 0) > 0) out.push({ k: 'info', id: 'natives get=' + (nh.get || 0) + ' dom=' + nh.dom + ' url=' + nh.url + ' net=' + nh.net + ' misc=' + (nh.misc || 0) + ' [' + (nh.names || []).join(',') + ']', w: 0 });
        // Mindst 5 URL-LÆSENDE browserfunktioner er udskiftet = siden oversætter adresser (en proxy). Målt: proxies >= 14, almindelige sider 0.
        // 2-4 udskiftede getters kombineret med funktionelle proxy-partnere (adressefelt, SW, WS) fanger tidlige/delvise rewriters.
        // Arkiver (Wayback Machine m.fl.) omskriver selv adresser i klienten og er undtaget.
        const nhGet = nh.get || 0;
        if (!S.urlInPathOkHostRe.test(f.host)) {
            if (nhGet >= 5) add('client-rewriter', 8);
            else if (nhGet >= 3 && (f.urlInput || (probe.sw || []).length > 0 || (probe.ws || []).length > 0)) add('client-rewriter', 5);
            else if (nhGet >= 2 && (f.urlInput || (probe.sw || []).length > 0 || (probe.ws || []).length > 0)) add('client-rewriter-partial', 3);
        }
        // VPN-leverandørers salgssider (titlen siger VPN + salgssprog). Samme politik som at blokere "vpn" i domænenavne, men for navne uden "vpn" i.
        if (/\bvpn\b|virtual private network/.test(f.titleish) && distinct(f.text, S.vpnVendorTerms) >= 4 && distinct(f.text, S.vpnCommerceTerms) >= 1) add('vpn-vendor', 8);
        // Indhold der hører til et andet websted
        if (f.canonicalMismatch) add('canonical-mismatch', 3);

        // Forklædning: fanebladet udgiver sig for at være skolens systemer
        const favCloak = f.faviconHrefs.some(h => S.cloakFaviconRe.test(h));
        if (f.cloakTitle) {
            add('cloak-title', 2, false, true);
            if (f.largeIframe || f.urlInput || (probe.sw || []).length) add('cloak-title-app', 3);
        }
        if (favCloak) add('cloak-favicon', 3);
        // about:blank-fane med en stor iframe (klassisk cloaking)
        if (location.href === 'about:blank' && window === window.top && f.largeIframe) add('blank-cloak', 6);
        // v4.7.5: top-level SVG-dokument med stor iframe (typisk <foreignObject><iframe> på CDN/upload-tjeneste; almindelige SVG-billeder/diagrammer har aldrig en fuldskærms-iframe)
        if (window === window.top && f.isSvgDoc && f.largeIframe) add('svg-iframe-cloak', 6);
        // v5.1: fuldskærms <iframe srcdoc> der henter rå HTML fra GitHub/CDN og overskriver dokumentet (klassisk enkeltfils-cloaker)
        if (f.iframes.some(i => i.frac >= 0.6 && i.srcdoc && /fetch\s*\([^)]*(?:cdn\.jsdelivr\.net\/gh\/|raw\.githubusercontent\.com\/|cdn\.statically\.io\/gh\/)/.test(i.srcdoc) && /(?:document\.documentelement\.innerhtml|document\.write\s*\()/.test(i.srcdoc))) {
            add('srcdoc-html-cloak', 10, true);
        }

        // Tekst/titel
        const kw = distinct(f.text, S.proxyKeywordsText);
        if (kw) add('proxy-keywords', Math.min(6, kw * 2), false, true);
        S.proxyTitleStrong.forEach(k => { if (f.title.includes(k) || f.host.includes(k)) add('title:' + k, 4, false, true); });
        if (/\bproxy\b/.test(f.title) || f.host.includes('proxy')) add('proxy-word', 3, false, true);
        const weak = S.proxyTitleWeak.filter(k => f.title.includes(k) || f.host.includes(k)).length;
        if (weak) add('title-weak', Math.min(2, weak), false, true);
        if (/\bunblock|\bbypass|\bvnc\b|\brdp\b/.test(f.metaKeywords)) add('meta-unblock', 5, false, true);
    }

    function detectCloud(f, out) {
        const add = (id, w) => out.push({ k: 'cloud', id, w });
        S.cloudStrong.forEach(k => { if (f.title.includes(k) || f.text.includes(k)) add('cloud:' + k, 4); });
        S.cloudWeak.forEach(k => { if (f.title.includes(k) || f.text.includes(k)) add('cloud:' + k, 2); });
    }

    function detectChat(f, out) {
        let n = 0;
        S.chatTitle.forEach(k => { if (f.title.includes(k)) n += 4; });
        S.chatText.forEach(k => { if (f.text.includes(k)) n += 4; });
        if (n) out.push({ k: 'chat', id: 'chat-site', w: n });
    }

    function detectGame(f, probe, out) {
        const add = (id, w, def) => out.push({ k: 'game', id, w, def: !!def });

        // Globale navne: portaler/emulatorer (definitivt), motorer, biblioteker
        (probe.globals || []).forEach(g => {
            const d = S.gameGlobals[g];
            if (!d) return;
            if (d.kind === 'portal') add('code:game-portal', 10, true);
            else if (d.kind === 'emu') add('code:emulator', 10, true);
            else if (d.kind === 'strong') add('engine:' + d.id, 5);
            else if (d.kind === 'lib') add('lib:' + d.id, 2);
            else add('lib:' + d.id, 1);
        });
        // Filnavne på scripts og ressourcer (fanger også motorer vi ikke kan hente koden til)
        scanCodeText(f.scriptSrcs.concat(f.resNames).join('\n'), 'filenames').forEach(s => out.push(s));
        if (f.hasRom) add('rom-file', 10, true);
        if (f.hasSwf) add('flash-swf', 5);
        if (f.bigAssetBytes >= 2500000) add('big-game-assets', 4);
        else if (f.wasmBytes >= 1000000) add('big-wasm', 3);

        // Adfærd: kører siden en spil-loop på et stort canvas, styret med tastaturet eller mus/audio/WASM/WebRTC?
        const hasCanvas = f.canvases.length > 0 || (probe.ctx || []).length > 0 || (probe.offscreen || 0) > 0;
        const loop = (probe.raf || 0) >= 90 && (probe.t || 0) >= 2000;
        const kb = Object.values(keys.buckets);
        const uiPre = distinct(f.uiText, S.gameUiStrong) * 2 + distinct(f.uiText, S.gameUiWeak) * 0.5;
        const bigCanvas = f.canvasMaxFrac >= 0.25;
        const hasWebGL = (probe.ctx || []).some(c => /webgl/i.test(c.t) && (c.w || 0) >= 300 && (c.h || 0) >= 200);
        const hasAudio = (probe.audio || 0) > 0;
        const hasWasm = (probe.wasm || 0) > 0 || f.wasmBytes > 0;
        const hasGameWasm = ((probe.wasm || 0) > 0 && (f.wasmBytes === 0 || f.wasmBytes >= 300000)) || f.wasmBytes >= 300000;
        const hasCanvasMouse = (probe.mouse || 0) > 0;
        const hasThree = (probe.globals || []).includes('THREE') || (S.threeTokens && S.threeTokens.some(tok => f.scriptSrcs.concat(f.resNames).join('\n').toLowerCase().includes(tok)));
        if (hasThree && ((probe.pl || 0) > 0 || (hasWebGL && ((probe.gp || 0) > 0 || kb.some(n => n >= 12))))) add('engine:three-3d-game', 3);
        const playCanvas = f.canvasMaxFrac >= 0.05 || (probe.ctx || []).some(c => (c.w || 0) * (c.h || 0) >= 40000) || (probe.offscreen || 0) > 0;
        if (bigCanvas && loop) add('realtime-loop', 3);
        if (playCanvas && loop && (probe.kd || 0) >= 2) add('keyboard-game', 2);
        if ((probe.gp || 0) > 0 || (probe.pl || 0) > 0) add('gamepad-pointerlock', 2);
        if ((probe.ws || []).length && hasCanvas && loop) add('multiplayer-ws', 2);
        const eduOwn = out.filter(s => s.k === 'edu' && !s.ai).reduce((x, s) => x + s.w, 0);
        if (!loop && bigCanvas && (hasWebGL || hasAudio || hasGameWasm || (hasCanvasMouse && f.canvasMaxFrac >= 0.45 && distinct(f.uiText, S.gameUiStrong) >= 1)) && (uiPre >= 1.5 || hasAudio || hasGameWasm)) add('canvas-game', 3);
        if (bigCanvas && hasAudio) add('canvas-audio-game', 2);
        if (hasCanvas && loop && hasCanvasMouse && !hasAudio && (hasWasm || (f.canvasMaxFrac >= 0.5 && uiPre >= 2)) && eduOwn === 0) add('mouse-game', 2);
        if (hasCanvas && (probe.clicks || 0) >= 8 && (!loop || f.canvasMaxFrac >= 0.45 || hasAudio || hasWasm) && eduOwn === 0) add('active-canvas-play', loop ? 2 : 3);
        if ((probe.rtc || 0) >= 1 && hasCanvas && (loop || hasCanvasMouse)) add('multiplayer-rtc', 2);

        // Spil indlejret fra en spilportal (iframe-kilde)
        if (f.iframes.some(i => { try { return S.gamePortalHostRe.test(new URL(i.src, location.href).hostname.toLowerCase()); } catch (e) { return false; } })) add('iframe-game-portal', 10, true);
        // DOM-spil styres ofte af en hurtig setInterval i stedet for canvas + rAF
        // Spillerens tastetryk (piletaster/WASD/mellemrum som siden selv tager over med preventDefault)
        if ((probe.fi || 0) >= 1 && (probe.kd || 0) >= 2 && kb.some(n => n >= 6)) add('timer-loop', 2);
        // Vægtes højere når tasterne styrer et stort canvas med en kørende spilloop
        if (kb.some(n => n >= 12)) add('game-controls', (f.canvasMaxFrac >= 0.25 && loop) ? 4 : 3);
        if (kb.filter(n => n >= 12).length >= 3) add('sustained-play', 2);

        // .io-spil: .io-domæne med stort canvas og spil-ord (menuen kører ofte ikke en loop før man trykker Play)
        if (/\.io$/.test(f.host) && f.canvasMaxFrac >= 0.25 && uiPre >= 1) add('io-shape', 3);

        // Spil-grænseflade (stærke ord 2 point, svage 0,5; loft 7)
        const ui = Math.min(7, distinct(f.uiText, S.gameUiStrong) * 2 + distinct(f.uiText, S.gameUiWeak) * 0.5);
        if (ui > 0) add('game-ui', ui);

        // "Unblocked"-SEO: definitivt. Ordgrænser så "frivillig"/"radio games" ikke rammer.
        const seoHit = S.gameSeoRes.find(re => re.test(f.title) || re.test(f.metaDesc) || re.test(f.metaKeywords) || re.test(f.url));
        if (seoHit) {
            // Kun definitivt hvis siden også FUNGERER som spilside (canvas, stor iframe, spil-hub, spil-grænseflade).
            // En artikel OM "unblocked games" (fx rådgivning til forældre) er ren tekst og blokeres ikke af ordene alene.
            const looksLikeGamePage = f.canvases.length > 0 || f.largeIframe || f.hubCount >= 5 || distinct(f.uiText, S.gameUiStrong) >= 1 || f.gameBtnStrong;
            add('seo-unblocked', looksLikeGamePage ? 10 : 6, looksLikeGamePage);
        }
        if (S.gameSeoWeakRes.some(re => re.test(f.title) || re.test(f.metaDesc) || re.test(f.metaKeywords))) add('seo-weak', 4);
        // Spilgenre/-titel som hele ord i titel, overskrift, vært eller sti. Distinkte fund; hvert tæller 3 (loft 6).
        const genres = new Set(f.titleish.match(S.gameGenreRe) || []);
        (location.pathname || '').toLowerCase().replace(/[-_.\/]/g, ' ').replace(S.gameGenreRe, m => { genres.add(m); return m; });
        S.gameNames.forEach(n => { if (f.title.includes(n)) genres.add(n); });
        if (genres.size) add('game-title', Math.min(6, genres.size * 3));
        // Selve domænet: spilnavn (tictactoe.com), spil-TLD (sudoku.game) eller spil-ord (cafecafegames.com, spilbyen.dk)
        const hostName = f.host.replace(/^www\./, '');
        const hostGenre = (hostName.replace(/[-_.]/g, ' ').match(S.gameGenreRe) || []).length > 0;
        const hostTld = S.gameTldRe.test(hostName);
        const hostWord = S.gameHostWordRe.test(hostName.split('.').slice(0, -1).join('.'));
        if (hostGenre) add('host-genre', 3);
        if (hostTld) add('game-tld', 3);
        if (hostWord) add('host-game-word', 2);
        // Portalidentitet: titlen siger spil/genre OG selve domænet hedder noget med spil (1001jeux.fr, tictactoe.com, spilbyen.dk)
        const titleGame = genres.size > 0 || S.casualPlayRes.some(re => re.test(f.titleish));
        if (titleGame && (hostGenre || hostTld || hostWord)) add('portal-identity', 3);
        // "Play X online for free": titler på spilportaler og enkeltspil
        if (S.casualPlayRes.some(re => re.test(f.titleish))) add('casual-play-title', 4);
        if (f.metaKeywords.includes('game') && f.metaKeywords.includes('play') && f.metaKeywords.includes('online')) add('meta-game', 2);
        if (f.hubCount >= 25) add('game-hub', 9); else if (f.hubCount >= 10) add('game-hub', 5);
        // v5.1: forklædt spilkatalog uden /games/-stier (fx "Unblocked Math" med klikbare kort til kendte browser-spil).
        // Kræver 0 egne skolesignaler og ingen løbende brødtekst (så artikler om spil ikke rammes).
        if (f.hubCount < 25 && eduOwn === 0 && !f.hasProse) {
            const hubTitles = new Set();
            dq('a,button,[role="button"]').slice(0, 400).forEach(el => {
                const t = (el.textContent || '').trim().toLowerCase();
                if (t.length >= 2 && t.length <= 48) {
                    for (const n of S.gameTitleNames) if (t.includes(n)) hubTitles.add(n);
                }
            });
            if (hubTitles.size >= 5 || (hubTitles.size >= 3 && /\bunbl[o0]cke?d\b/.test(f.titleish))) add('game-hub', 9);
        }
    }

    // Skole-signaler: modvægt mod spil-score
    function detectEdu(f, probe, out) {
        const add = (id, w) => out.push({ k: 'edu', id, w });
        (probe.globals || []).forEach(g => {
            if (S.eduGlobalsStrong.includes(g)) add('edu-global:' + g, 5);
            else if (S.eduGlobalsMedium.includes(g)) add('edu-global:' + g, 3);
        });
        if (f.scriptSrcs.some(u => S.eduScriptStrongRe.test(u))) add('edu-script', 5);
        else if (f.scriptSrcs.some(u => S.eduScriptRe.test(u))) add('edu-script', 3);
        if (f.ldEdu) add('edu-structured-data', 4);
        if (S.eduGeneratorRe.test(f.generator)) add('edu-generator', 5);
        if (S.eduHostRe.test(f.host)) add('edu-host', 2);
        const vocab = distinct(f.title + ' ' + f.text, S.eduVocab);
        if (vocab >= 4) add('edu-vocab', vocab >= 10 ? 3 : vocab >= 7 ? 2 : 1);
        if (f.answerInputs > 0 && distinct(f.uiText, S.answerWords) > 0) add('edu-answer-form', 3);
        if (S.eduSelfDescribedRe.test(f.title + ' ' + f.metaDesc + ' ' + f.metaKeywords)) add('edu-self-described', 4);
    }

    const SUPPORT_IDS = new Set(['ads', 'game-ui', 'code:game-idioms', 'code:portal-domain']);
    const BEHAVIOR_IDS = new Set([
        'realtime-loop', 'keyboard-game', 'gamepad-pointerlock', 'timer-loop', 'game-controls', 'sustained-play', 'multiplayer-ws',
        'canvas-game', 'canvas-audio-game', 'mouse-game', 'active-canvas-play', 'multiplayer-rtc'
    ]);
    const PLAYABLE_GAME_IDS = new Set([
        ...BEHAVIOR_IDS,
        'code:game-logic', 'code:game-idioms', 'big-game-assets', 'big-wasm', 'flash-swf', 'io-shape', 'game-hub'
    ]);
    const isPlayableSignal = (s) => PLAYABLE_GAME_IDS.has(s.id) || s.id.startsWith('engine:');

    // AI-vurderingen (lille lokal model) omsat til signaler. Tærsklerne kommer fra modellen selv (målt ud-af-prøven mod
    // "andet" og "skole"). Kun når modellen er MEGET sikker og har været det i mindst 3 sekunder, og motoren ikke selv ser tegn på
    // undervisning, kan AI'en alene udløse en blokering. Ellers er den kun ét tegn blandt flere. Administratoren kan sætte aiMode='assist'.
    function detectAI(f, probe, out) {
        const a = AI.res;
        if (!a || !a.p) return;
        const p = a.p, assist = a.mode === 'assist', thr = a.thr || {};
        const tg = thr.game || [0.9, 0.97], tp = thr.proxy || [0.9, 0.97], te = thr.edu || [0.5, 0.8];
        const add = (k, id, w, extra) => out.push(Object.assign({ k, id, w, ai: true }, extra || {}));
        const now = Date.now();
        const cur = dedupe(out);
        const eduOwn = cur.filter(s => s.k === 'edu' && !s.ai).reduce((x, s) => x + s.w, 0);     // motorens egne skolesignaler
        const calm = eduOwn < 4 && p.edu < 0.1;
        const nonAiGameSignals = cur.filter(s => s.k === 'game' && !s.ai);
        const nonAiGameCoreSignals = nonAiGameSignals.filter(s => !SUPPORT_IDS.has(s.id));
        const nonAiGameCore = nonAiGameCoreSignals.reduce((x, s) => x + s.w, 0);
        const nonAiGameUi = nonAiGameSignals.filter(s => s.id === 'game-ui' || s.id === 'code:game-idioms').reduce((x, s) => x + s.w, 0);
        const nonAiBehaviorOnly = nonAiGameCoreSignals.length > 0 && nonAiGameCoreSignals.every(s => BEHAVIOR_IDS.has(s.id));
        const hasPlayableGameCorrob = nonAiGameSignals.some(isPlayableSignal);
        const nonAiProxyFunc = cur.filter(s => s.k === 'proxy' && !s.ai && !s.txt).reduce((x, s) => x + s.w, 0);
        // skole/læring: modvægt (tæller med i skole-summen, så den kan trække en spil-score ned)
        if (p.edu >= te[1]) add('edu', 'ai-edu', 5); else if (p.edu >= te[0]) add('edu', 'ai-edu', 3);
        // Vægtene er valgt så et ikke-definitivt AI-signal ALDRIG kan nå blokeringsgrænsen alene (spil: ent >= 9; proxy: funktionelt >= 3,
        // derfor txt:true = "tekst"): det kræver mindst ét tegn mere fra motoren. Kun 'def' (meget sikker i >= 3 s, rolig side, aiMode != assist) blokerer alene.
        // Dækkeside (v4.7.2): brochureside uden kode med døde links på en vært, som titlen ikke passer til. Tegnet er opbygningen, ikke ordene, og gælder derfor også
        // familier, modellen aldrig har set (og falske skoleportaler, som modellen ser som skole). Skal have stået uændret i 3 s; tjekkes mod den levende side.
        const BENIGN_DECOY_SCRIPT_RE = /(?:gtag|googletagmanager|google-analytics|jquery|bootstrap|tailwind|fontawesome|cloudflareinsights|plausible|alpine|unpkg|jsdelivr|cdnjs|polyfill)/i;
        const decoyScripts = Array.from(document.scripts || []);
        const strictDecoyDom = decoyScripts.length <= 1 && !document.querySelector('iframe,form');
        const decoyForms = dq('form');
        const relaxedDecoyDom = eduOwn === 0 && !f.iframes.length && !document.querySelector('iframe') && decoyScripts.length <= 3 &&
            decoyScripts.every(sc => sc.src ? BENIGN_DECOY_SCRIPT_RE.test(sc.src) : (sc.textContent || '').length <= 2000) &&
            decoyScripts.filter(sc => !sc.src).length <= 1 &&
            decoyForms.length <= 1 && (!decoyForms.length || (() => {
                const fm = decoyForms[0];
                const act = (fm.getAttribute('action') || '').trim();
                return (!act || act === '#' || /^javascript:/i.test(act)) && !f.urlInput && !f.proxyFormAction &&
                    !dq('form input[type="search"],form input[type="password"]').length;
            })());
        if (isTopFrame && a.decoy && !assist && !AI.pending && AI.decoyT > 0 && now - AI.decoyT >= 3000 && (strictDecoyDom || relaxedDecoyDom)) add('proxy', 'decoy-page', 6);
        if (p.edu >= 0.55) return;
        if (p.edu >= 0.30) {
            if (!isTopFrame || eduOwn > 0) return;
            const pGameCond = p.game / Math.max(0.01, 1 - p.edu);
            const pProxyCond = p.proxy / Math.max(0.01, 1 - p.edu);
            if (pGameCond >= tg[0] && nonAiGameCore >= 3 && hasPlayableGameCorrob && (!nonAiBehaviorOnly || nonAiGameCore >= 4 || nonAiGameUi >= 1)) {
                add('game', 'ai-game', pGameCond >= tg[1] ? 6 : 4, { def: false });
            }
            if (pProxyCond >= tp[1] && p.proxy >= tp[0] && nonAiProxyFunc >= 3) {
                add('proxy', 'ai-proxy', 6, { def: false, txt: true });
            }
            return;
        }
        const canDef = isTopFrame && !assist && calm;
        // spil
        if (p.game >= tg[1]) {
            const def = canDef && !AI.pending && !AICODE.running && AI.hiG > 0 && AI.resT - AI.hiG >= 2800;
            add('game', 'ai-game', def ? 10 : (isTopFrame ? 6 : 4), { def });
        } else if (p.game >= tg[0]) {
            add('game', 'ai-game', isTopFrame ? 5 : 2);
        } else if (isTopFrame && eduOwn === 0 && p.edu < 0.15 && p.game >= 0.20 && (p.game + (p.gameinfo || 0)) >= 0.80 && hasPlayableGameCorrob) {
            add('game', 'ai-game', p.game >= 0.45 ? 5 : 4);
        } else if (isTopFrame && eduOwn === 0 && p.edu < 0.15 && p.game >= Math.max(0.55, tg[0] - 0.10) && hasPlayableGameCorrob) {
            add('game', 'ai-game', 3);
        }
        // proxy / VPN
        if (p.proxy >= tp[1]) {
            const def = canDef && !AI.pending && !AICODE.running && AI.hiP > 0 && AI.resT - AI.hiP >= 2800;
            add('proxy', 'ai-proxy', def ? 10 : 6, { def, txt: !def });
        } else if (isTopFrame && p.proxy >= tp[0]) {
            add('proxy', 'ai-proxy', p.proxy >= (tp[0] + tp[1]) / 2 ? 5 : 4, { txt: true });
        }
    }

    // Google Sites: lærernes klassesider ligger her OG elevernes spil-hubs. Kun tydelige tegn blokerer.
    function sitesVerdict(f, out) {
        let score = 0;
        const add = (id, w) => { score += w; out.push({ k: 'game', id: 'sites:' + id, w }); };
        if (/unblock|\bproxy\b/.test(f.title)) add('title-unblocked', 5);
        if (/\bgames\b/.test(f.title)) add('title-games', 2);
        const seen = new Set();
        let menuHits = 0;
        dq('a').slice(0, 400).forEach(a => {
            const t = (a.textContent || '').toLowerCase();
            const href = (a.href || '').toLowerCase();
            if (S.gameMenuRe.test(t) || S.gameMenuRe.test(href)) menuHits++;
            S.gameTitleNames.forEach(n => { if (t.includes(n)) seen.add(n); });
        });
        if (menuHits) add('menu-unblocked', Math.min(9, menuHits * 3));
        // 3+ forskellige spiltitler i menuen = spil-hub; én enkelt nævnt titel er en lærer der taler om spil
        if (seen.size >= 3) add('game-titles-menu', 5);
        // AI-modellens vurdering af siden (kun når den er sikker og siden ikke ligner undervisning)
        if (AI.res && AI.res.p && AI.res.mode !== 'assist') {
            const p = AI.res.p, thr = AI.res.thr || {}, tg = thr.game || [0.9, 0.97], now = Date.now();
            if (p.game >= tg[1] && p.edu < 0.1 && AI.hiG > 0 && now - AI.hiG >= 3000) add('ai-game', 5);
            else if (p.game >= tg[0] && p.edu < 0.2) add('ai-game', 3);
        }
        return score >= 5 ? 'game' : null;
    }

    // Afgørelse
    function decide(all, f) {
        const sigs = dedupe(all);
        const byKind = (k) => sigs.filter(s => s.k === k);

        // Skole-modvægt (loft 12)
        const eduTotal = Math.min(12, sum(byKind('edu')));

        // CHAT
        if (sum(byKind('chat')) >= 4) return { reason: 'proxy', why: 'chat', sigs };

        // PROXY: ét definitivt fund er nok. Ellers kræves flere signaler sammen.
        const proxy = byKind('proxy');
        if (proxy.some(s => s.def)) return { reason: 'proxy', why: 'definitive', sigs };
        const functional = sum(proxy.filter(s => !s.txt));   // adressefelt, iframe, service worker, kode ... (ikke kun tekst)
        const textual = sum(proxy.filter(s => s.txt));       // titel/ord på siden
        const discount = Math.min(3, eduTotal);              // IT-lærer-side om proxies: faglig kontekst trækker kun fra TEKST-signaler
        const proxyScore = functional + Math.max(0, textual - discount);
        const tpArr = (AI.res && AI.res.thr && AI.res.thr.proxy) ? AI.res.thr.proxy : [0.9, 0.97];
        const tp70 = tpArr[0] + 0.7 * (tpArr[1] - tpArr[0]);
        if ((proxyScore >= 6 && functional >= 3) ||
            (isTopFrame && proxyScore >= 8 && functional >= 2 && eduTotal === 0 && AI.res && AI.res.p && AI.res.p.edu < 0.10 && AI.res.p.proxy >= tp70 && proxy.some(s => s.txt && !s.ai))) {
            return { reason: 'proxy', why: 'score ' + proxyScore + ' (funktionel ' + functional + ', tekst ' + textual + '-' + discount + ')', sigs };
        }
        if (sum(byKind('cloud')) >= 5) return { reason: 'proxy', why: 'cloud', sigs };

        // SPIL: definitivt fund (spilportal-SDK, emulator, "unblocked"-SEO) kan skole-signaler ikke overstyre
        const game = byKind('game');
        if (game.some(s => s.def)) return { reason: 'game', why: 'definitive', sigs };
        // Et spil-HUB (mange spil-miniaturer) tæller fuldt, medmindre siden tydeligt er undervisning
        // (fagord, "educational games for grades"). De enkelte spil vurderes stadig hver for sig på deres egen side.
        const hubSig = game.find(s => s.id === 'game-hub');
        const hubAdjust = hubSig && eduTotal >= 4 ? hubSig.w - 3 : 0;
        // KERNE = rigtige spiltegn (genre/titel, spilloop, motor, hub, spil-filer ...). Spil-ORD og reklamer er kun støtte:
        // de kan aldrig alene udløse en blokering (en tastaturkursus har både 'level', 'score' og reklamer).
        const ui = sum(game.filter(s => s.id === 'game-ui' || s.id === 'code:game-idioms'));
        const nonAiCore = sum(game.filter(s => !SUPPORT_IDS.has(s.id) && !s.ai)) - hubAdjust;
        const rawCore = sum(game.filter(s => !SUPPORT_IDS.has(s.id))) - hubAdjust;
        const core = (!isTopFrame && nonAiCore < 2) ? nonAiCore : rawCore;
        let ent = core + ui;
        if ((isTopFrame ? core : nonAiCore) >= 3 && game.some(s => s.id === 'ads')) ent += 2;                 // reklamer tæller kun sammen med et rigtigt spiltegn (i subframes kun med ikke-AI kerne)
        if (core >= 3 && S.staticHostRe.test(f.host)) ent += 2;                    // gratis hosting hvor spil og elevprojekter ligger
        // Skolesignaler kan højst trække 60% af spil-scoren fra, så en spilside ikke kan "skjule sig" bag faglige ord
        const net = ent - Math.min(eduTotal, 0.6 * ent);
        // Når KUN adfærd taler for et spil (loop, tastatur, taster, timer; ingen titel, genre, ord, motor, hub eller kode),
        // kræves en tydeligere margin til skolesignalerne, så en faglig simulation ikke rammes.
        const behaviorOnly = game.filter(s => !SUPPORT_IDS.has(s.id)).every(s => BEHAVIOR_IDS.has(s.id));
        const needNet = behaviorOnly ? 7 : 5;
        if (core >= 3 && ent >= 9 && net >= needNet) return { reason: 'game', why: 'score ' + ent.toFixed(1) + ' (kerne ' + core.toFixed(1) + ') edu ' + eduTotal, sigs };

        return null;
    }

    function report(verdict, f) {
        if (state.blocked) return;
        state.blocked = true;
        const top = verdict.sigs.filter(s => s.k === verdict.reason || s.def).sort((a, b) => b.w - a.w).slice(0, 10).map(s => s.id + ':' + s.w);
        console.log('NetShield [scanner]: blokerer (' + verdict.reason + ', ' + verdict.why + ')', top);
        try {
            chrome.runtime.sendMessage({
                action: 'violationDetected',
                reason: verdict.reason,
                why: verdict.why,
                signals: top,
                ai: AI.res ? { p: AI.res.p, top: AI.res.top, added: !!verdict.aiAdded } : undefined,
                frameUrl: location.href
            });
        } catch (e) {
            console.error('NetShield [scanner]: kunne ikke sende besked til background.js:', e && e.message);
        }
    }

    // Kørsel
    function analyze() {
        if (state.blocked || !document.documentElement) return;
        state.runs++;
        if (isLocallySafe()) return;
        // Bittesmå frames (sporingspixels, små reklamer) scannes ikke. Store frames og hele sider scannes altid.
        if (window !== window.top && window.innerWidth < 100 && window.innerHeight < 100) return;
        const host = HOST();
        if (!isUntrusted(host) && S.neutralHostRe.test(host)) return;     // søgemaskiner m.fl.

        const tStart = performance.now();
        const f = gather();
        const probe = readProbe();
        try { if (probe && probe.csr > 0 && typeof NS_SNAP !== 'undefined' && NS_SNAP.setDeepClosed) NS_SNAP.setDeepClosed(true); } catch (e) {}   // skygge-DOM: siden har lukkede skyggerødder på almindelige elementer
        const out = [];
        if (isAiFrameAllowed()) AI.t0 = AI.t0 || Date.now();
        startAICode(probe);

        detectProxy(f, probe, out);
        detectCloud(f, out);
        detectChat(f, out);
        detectEdu(f, probe, out);
        detectGame(f, probe, out);
        state.codeSignals.forEach(s => out.push(s));
        if (out.some(s => s.k === 'cloud' && s.id === 'code:cloud-rd') && ((probe.ws || []).length > 0 || f.canvasMaxFrac >= 0.35)) {
            out.push({ k: 'cloud', id: 'cloud:rd-runtime', w: 2 });
        }
        detectAI(f, probe, out);
        const eduOwn = out.filter(s => s.k === 'edu' && !s.ai).reduce((x, s) => x + s.w, 0);
        let gsVerdict = null;
        let scopedOut = out;
        if (host === 'sites.google.com') {
            gsVerdict = sitesVerdict(f, out);
            const SITES_ALLOWED_IDS = new Set([
                'code:header-stripper', 'code:url-rewriter', 'code:dunder-fields',
                'client-rewriter', 'url-embeds-url', 'rewritten-links',
                'proxy-form', 'proxy-form-action', 'proxy-input-id',
                'blank-cloak', 'svg-iframe-cloak', 'srcdoc-html-cloak', 'iframe-src-proxy', 'iframe-service-token',
                'proxy-requests', 'chat-site',
                'flash-swf', 'big-game-assets', 'big-wasm', 'game-hub',
                'realtime-loop', 'keyboard-game', 'game-controls', 'sustained-play',
                'gamepad-pointerlock', 'multiplayer-ws',
                'canvas-game', 'canvas-audio-game', 'mouse-game', 'active-canvas-play', 'multiplayer-rtc',
                'code:game-logic'
            ]);
            scopedOut = out.filter(s =>
                s.k === 'edu' ||
                s.id.startsWith('sites:') ||
                (s.def && (!s.ai || eduOwn === 0)) ||
                (eduOwn === 0 && (
                    SITES_ALLOWED_IDS.has(s.id) ||
                    s.k === 'cloud' ||
                    s.id.startsWith('engine:') ||
                    s.id.startsWith('lib:') ||
                    s.id.startsWith('storage:')
                ))
            );
        }
        // Arkiver, AMP og læsetjenester (archive.org, archive.ph, ampproject.org, jina.ai ...) omskriver selv adresser og er undtaget fra proxy-vurderingen.
        // Spil-vurderingen gælder stadig (archive.org rummer emulerede spil).
        const exemptProxy = S.urlInPathOkHostRe.test(host);
        const finalOut = exemptProxy ? scopedOut.filter(s => s.k !== 'proxy' && s.k !== 'cloud') : scopedOut;
        askAI(finalOut, probe);

        // AI'en kan kun TILFØJE blokeringer: tager motoren alene stilling, gælder dens afgørelse uændret (som i v4.2), uanset hvad AI'en mener.
        const engineVerdict = decide(finalOut.filter(x => !x.ai), f);
        // AI-VETO (v4.7.3 / v4.7.5 / v5.1): en point-baseret motorblokering holdes tilbage, når AI'en har set siden og hverken ser proxy eller spil (< 5 %).
        // Definitive fund, spil-/voksen-stærke tegn og stærke adfærdsblokeringer berøres ikke; vpn-vendor og code:header-stripper forbliver veto'bare.
        let aiVeto = false;
        const hasSig = (id) => finalOut.some(x => x.id === id);
        const vetoStrong = ['game-hub', 'seo-unblocked', 'game-tld', 'svg-iframe-cloak', 'blank-cloak', 'sustained-play', 'gamepad-pointerlock', 'client-rewriter'];
        const noVeto = finalOut.some(x => (x.ai && x.k !== 'edu') || vetoStrong.includes(x.id)) ||
            (hasSig('game-controls') && (hasSig('realtime-loop') || hasSig('timer-loop'))) ||
            (hasSig('address-bar-app') && hasSig('minimal-page') && !hasSig('ai-edu')) ||
            (finalOut.some(x => x.k === 'game' && x.id.startsWith('engine:')) &&
                (hasSig('realtime-loop') || hasSig('big-game-assets') || hasSig('keyboard-game') || hasSig('game-controls') || hasSig('canvas-audio-game') || hasSig('canvas-game')));
        if (engineVerdict && /^score /.test(engineVerdict.why) && isAiFrameAllowed() && AI.asked < 99 && !noVeto) {
            const av = AI.res;
            if (av && av.p) {
                const nonAiProxyFunc = finalOut.filter(x => x.k === 'proxy' && !x.ai && !x.txt);
                const onlyVpnVendor = engineVerdict.reason === 'proxy' && nonAiProxyFunc.length === 1 && nonAiProxyFunc[0].id === 'vpn-vendor';
                aiVeto = av.mode !== 'assist' && av.p.game < 0.05 && (av.p.proxy < 0.05 || (onlyVpnVendor && av.p.proxy < 0.12 && (av.p.other || 0) >= 0.85));
            }
            else if (Date.now() - (AI.t0 || T0) < 4000) { scheduleAnalyze(350); return; }      // vent kort på AI'ens første svar
        }
        const gsBlock = (gsVerdict && eduOwn < 4) ? { reason: gsVerdict, why: 'google-sites', sigs: dedupe(finalOut) } : null;
        const verdict = gsBlock || (aiVeto ? null : (engineVerdict || decide(finalOut, f)));
        if (verdict && !gsBlock) verdict.aiAdded = !engineVerdict;               // til administratorens log: krævede blokeringen AI'en?
        if (typeof self.__NS_TEST_HOOK === 'function') {
            try { self.__NS_TEST_HOOK({ ms: Math.round(performance.now() - tStart), run: state.runs, verdict: verdict && (verdict.reason + ' / ' + verdict.why), signals: dedupe(finalOut).map(s => s.k + ':' + s.id + ':' + s.w + (s.def ? '!' : '') + (s.ex ? '{' + s.ex + '}' : '') + (s.src && s.k !== 'edu' ? '@' + String(s.src).slice(0, 50) : '')) }); } catch (e) {}
        }
        if (verdict) { report(verdict, f); return; }

        // Hent og scan kode (async). Nye fund udløser en ny analyse.
        collectCode(f, probe, f.resNames);
    }

    let timer = null;
    function scheduleAnalyze(ms) {
        if (timer || state.blocked) return;
        timer = setTimeout(() => {
            timer = null;
            try { analyze(); } catch (e) { console.warn('NetShield [scanner]: analysefejl', e); }
        }, ms);
    }

    // Proben råber op når noget kritisk sker (service worker, wisp/bare-forbindelse, document.write)
    document.addEventListener('NetShieldProbeAlert', () => scheduleAnalyze(120));

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => scheduleAnalyze(150));
    } else {
        scheduleAnalyze(150);
    }
    window.addEventListener('load', () => scheduleAnalyze(300));
    // Spil og proxies indlæser ofte ressourcer og starter deres loop først efter et par sekunder
    [2500, 5000, 9000, 15000, 25000].forEach(ms => setTimeout(() => scheduleAnalyze(0), ms));
    // Langsomt genscan i op til 10 minutter (noget kan først starte efter et klik eller længere tid)
    let slowRuns = 0;
    const slowTimer = setInterval(() => {
        if (state.blocked || ++slowRuns > 20) { clearInterval(slowTimer); return; }
        if (document.visibilityState === 'visible') scheduleAnalyze(0);
    }, 30000);

    // Nye iframes/canvas/scripts (typisk når en proxy eller et spil først starter efter et klik)
    try {
        const mo = moRef = new MutationObserver((muts) => {
            if (state.mutationRuns >= 12 || state.blocked) return;
            for (const m of muts) {
                for (const n of m.addedNodes) {
                    const nn = (n.nodeName || '').toUpperCase();
                    if (nn === 'IFRAME' || nn === 'CANVAS' || nn === 'SCRIPT' || nn === 'FOREIGNOBJECT') {
                        state.mutationRuns++;
                        scheduleAnalyze(1500);
                        return;
                    }
                }
            }
        });
        const startObserver = () => { if (document.documentElement) mo.observe(document.documentElement, { childList: true, subtree: true }); };
        startObserver();
    } catch (e) {}
})();
