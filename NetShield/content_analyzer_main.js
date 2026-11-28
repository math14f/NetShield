// Copyright (c) 2026 Mathias Harald Andersen - All Rights Reserved
// NetShield - Proprietær kode (må frit bruges via Chrome Web Store, men ikke kopieres eller genbruges uden tilladelse)
// Filnavn: content_analyzer_main.js
// NS-CANARY-ID: 7b8f-9a2c-7r5e-bf63-8201-THISTED-SHIELD
// Version 4.2
//
// Kører i SIDENS EGEN JS-verden (world: MAIN), så den kan se hvad siden selv gør.
// Proben MÅLER kun (spil-loop, tastaturlyttere, service workers, WebSocket, globale navne ...).
// Selve vurderingen sker i content_analyzer.js (isoleret verden, som siden ikke kan pille ved).
// Alt ligger i en funktion, så vi ikke efterlader globale variabler som siden kan se.
(function () {
    'use strict';

    // Skolens kendte systemer: her installeres hverken probe eller AI-blokering
    const CORE_SCHOOL_SITES = [
        // Danske skole-, gymnasie- & uddannelsessystemer
        'aula.dk', 'lectio.dk', 'studica.dk', 'unilogin.dk', 'broker.unilogin.dk', 'idp.unilogin.dk',
        'stil.dk', 'skoleintra.dk', 'mitid.dk', 'skoleporten.dk', 'minuddannelse.dk', 'minuddannelse.net',
        'meebook.com', 'meebook.dk', 'easyiq.dk', 'kmd.dk', 'kmdnexus.dk', 'skoleportal.dk',
        'ludus.dk', 'ludusweb.dk', 'tabulex.dk', 'tabulex.net', 'tea.dk', 'viggo.dk',
        'itslearning.com', 'instructure.com',

        // Google Workspace for Education
        'google.com', 'docs.google.com', 'sheets.google.com', 'slides.google.com',
        'drive.google.com', 'classroom.google.com', 'forms.google.com', 'sites.google.com',
        'mail.google.com', 'meet.google.com', 'calendar.google.com', 'accounts.google.com',
        'keep.google.com', 'jamboard.google.com', 'fonts.googleapis.com', 'fonts.gstatic.com',
        'gstatic.com', 'googleapis.com', 'googleusercontent.com', 'ggpht.com', 'www.google.com', 'myaccount.google.com',
        'translate.google.com', 'developer.chrome.com',

        // Microsoft 365 for Education
        'microsoft.com', 'office.com', 'office365.com', 'teams.microsoft.com',
        'sharepoint.com', 'onedrive.com', 'live.com', 'learn.microsoft.com',

        // Ministerier, prøver & nationale portaler
        'emu.dk', 'uvm.dk', 'optagelse.dk', 'ug.dk', 'mitcfu.dk', 'cfu.dk',
        'testogprøver.dk', 'testogproever.dk', 'webprøver.dk', 'webproever.dk',
        'xn--testogprver-ngb.dk', 'xn--webprver-94a.dk', 'skolevalg.dk',

        // Forlag & digitale læringsportaler
        'gyldendal.dk', 'gyldendal-uddannelse.dk', 'alinea.dk', 'alineadigital.dk', 'login.alineadigital.dk',
        'clio.me', 'clioonline.dk', 'systime.dk', 'lru.dk', 'praxis.dk', 'columbus.dk', 'forlagetcolumbus.dk', 'forlagetplenum.dk',
        'skolon.com', 'restudy.dk', 'sofaskolen.dk', 'faktalink.dk', 'forfatterweb.dk',
        'historiefaget.dk', 'samfundsfaget.dk', 'biotechacademy.dk', 'filmcentralen.dk',
        'danskfaget.dk', 'dansksiderne.dk', 'danmarkshistorien.dk', 'geografifaget.dk', 'biologifaget.dk', 'fysikkemifaget.dk',
        'engelskfaget.dk', 'tyskfaget.dk', 'franskfaget.dk', 'religionsfaget.dk', 'idraetsfaget.dk',
        'dafolo.dk', 'dafolo-online.dk', 'dpf.dk', 'akademisk.dk', 'meloni.dk', 'straarupogco.dk',

        // Ordbøger & opslagsværker
        'ordbogen.com', 'grammatip.com', 'denstoredanske.lex.dk', 'lex.dk',
        'ordnet.dk', 'sproget.dk', 'dsn.dk', 'wikipedia.org',

        // Hjælpeværktøjer, læsning, skolebibliotek & ordblinde
        'nota.dk', 'intowords.com', 'adgangforalle.dk', 'mv-nordic.com',
        'lingapps.dk', 'lingapps.com', 'unoung.dk',
        'frilaesning.dk', 'frilæsning.dk', 'xn--frilsning-j3a.dk', 'denfoerstelaesning.dk',
        'bookbites.com', 'bookbites.dk', 'ereolengo.dk', 'ereolen.dk',

        // Medieproduktion, præsentation & kreativitet
        'skoletube.dk', 'skolekoder.dk', 'skoleblogs.dk', 'laerit.dk', 'canva.com', 'padlet.com', 'bookcreator.com',
        'prezi.com', 'trello.com', 'mindmeister.com', 'coggle.it', 'wevideo.com',
        'thinglink.com', 'powtoon.com', 'voicethread.com', 'dramastudio.dk', 'delightex.com',
        'findthetune.com', 'studio.flux3dp.com', 'youtube.com',

        // Matematik, kodning, STEM & undervisningsspil
        'matematikfessor.dk', 'geogebra.org', 'gangetabeller.dk', 'tafeldiploma.nl', 'bvkstatic.com',
        'mathplayground.com', 'digipuzzle.net', 'skoleskak.dk', 'skoledu.dk',
        'matematikbanken.dk', 'regneregler.dk', 'webmatematik.dk', 'matematikkensdag.dk', 'matematikfagord.dk',
        'code.org', 'scratch.mit.edu', 'tinkercad.com', 'autodesk.com',
        'desmos.com', 'phet.colorado.edu', 'colorado.edu',
        'kahoot.com', 'kahoot.it', 'assets-cdn.kahoot.it', 'quizlet.com', 'quizlet.live', 'socrative.com', 'ahaslides.eu',
        'khanacademy.org', 'wolframalpha.com', 'duolingo.com',

        // Læringsspil og -platforme
        'calculalo.app', 'mathsisfun.com', 'arcademics.com', 'sheppardsoftware.com', 'mathgametime.com', 'mathchimp.com', 'multiplication.com', 'phonicsbloom.com',
        'playgeography.com', 'fuelthebrain.com', 'ducksters.com', 'duckenglish.com', 'mes-games.com', 'geographygames.app', 'classtools.net',
        'education.com', 'sumdog.com', 'rekenen.nl', 'minipret.nl', 'typingmaster.com', 'typingclub.com', 'wordwall.net', 'learningapps.org',
        'blooket.com', 'gimkit.com',

        // Offentlige medier, samfund, trivsel & rådgivning
        'dr.dk', 'www.dr.dk', 'folkeskolen.dk', 'sundhed.dk', 'sexlinien.dk', 'sexogsamfund.dk', 'ugesex.dk', 'duda.dk',
        'tv2.dk', 'tvmidtvest.dk', 'bornsvilkar.dk', 'brd.dk', 'redbarnet.dk', 'medieraadet.dk', 'cyberhus.dk', 'headspace.dk',
        'skoleidraet.dk', 'ft.dk', 'folketinget.dk', 'eu.dk', 'dlf.org'
    ];
    // Steder hvor elever selv kan hoste kode/HTML: aldrig "fredede"
    const UNTRUSTED_HOSTING = ['sites.google.com', 'googleusercontent.com', 'script.google.com', 'storage.googleapis.com', 'media.blooket.com'];

    const hostMatches = (h, d) => !!h && (h === d || h.endsWith('.' + d));
    function isCoreSchoolHost(h) {
        if (!h || UNTRUSTED_HOSTING.some(d => hostMatches(h, d))) return false;
        return CORE_SCHOOL_SITES.some(d => hostMatches(h, d));
    }
    function isSafeSync() {
        const h = (location.hostname || '').toLowerCase();
        if (isCoreSchoolHost(h)) return true;
        // Iframe på en skoleside (kun iframes, aldrig bare på grund af referrer)
        if (window !== window.top) {
            try {
                const ao = location.ancestorOrigins;
                if (ao && ao.length && isCoreSchoolHost(new URL(ao[ao.length - 1]).hostname.toLowerCase())) return true;
            } catch (e) {}
        }
        return false;
    }

    // AI-blokering i søgemaskiner (uændret funktion)
    const NETSHIELD_CONFIG = {
        buttonTexts: ['AI-tilstand', 'AI Mode', 'AI-Modus', 'KI-Modus', 'Chat'],
        overviewTexts: ['AI-oversigt', 'AI Overview', 'AI-Übersicht', 'KI-Übersicht'],
        // Bemærk: '/chat' er fjernet herfra så skole-chat (Aula, Teams m.m.) ikke blokeres globalt
        blockedUrlPatterns: ['cpltsrchif=1', '/copilotsearch', 'FORM=DEEPSH', '/ai-search']
    };
    const blockedUrl = (u) => typeof u === 'string' && NETSHIELD_CONFIG.blockedUrlPatterns.some(p => u.includes(p));

    function initAiCleaners() {
        const hostname = window.location.hostname;
        const pathname = window.location.pathname;
        const isGoogle = /^(?:www\.)?google\.[a-z.]+$/i.test(hostname);
        const isBing = hostname.includes("bing.");
        const isEcosia = hostname.includes("ecosia.");
        const isImageSearch = window.location.search.includes("tbm=isch");

        if (isGoogle && !isImageSearch) {
            const AI_MODE_TABS = new Set(['ai mode', 'ai-tilstand', 'ai-modus', 'ki-modus']);
            const AI_CHAT_PLACEHOLDER_RE = /^(?:ask anything|ask a follow[- ]?up|spørg om hvad som helst|stil et opfølgende spørgsmål|frag irgendwas|stelle eine anschlussfrage|posez une question)$/i;

            const exitGoogleAiMode = () => {
                const p = window.location.pathname;
                if (p === '/aimode' || p.startsWith('/aimode/')) {
                    window.location.replace(window.location.origin + '/');
                    return true;
                }
                if (!p.startsWith('/search')) return false;

                // 1) URL-tjek (fanger også client-side/SPA-skift hvor DNR ikke kører igen)
                const sp = new URLSearchParams(window.location.search);
                if (sp.get('udm') === '50' || sp.get('amc') === '1' || sp.get('tbm') === 'ai') {
                    sp.delete('udm');
                    sp.delete('amc');
                    sp.delete('tbm');
                    const q = sp.get('q');
                    const next = q ? (window.location.origin + '/search?' + sp.toString()) : (window.location.origin + '/');
                    if (next !== window.location.href) {
                        window.location.replace(next);
                        return true;
                    }
                }

                // 2) Fremtidssikret DOM-tjek for unikke Google AI Mode-tegn (selv hvis Google skifter URL-parameter)
                let isAiModeDom = false;
                const activeTabs = document.querySelectorAll('[aria-current="page"], [aria-selected="true"]');
                for (const el of activeTabs) {
                    const txt = (el.textContent || '').trim().toLowerCase();
                    if (AI_MODE_TABS.has(txt)) { isAiModeDom = true; break; }
                }
                if (!isAiModeDom && !document.querySelector('#rso h3, #rso a[href^="http"]')) {
                    const inputs = document.querySelectorAll('textarea, [contenteditable="true"]');
                    for (const el of inputs) {
                        const ph = (el.getAttribute('placeholder') || el.getAttribute('aria-label') || '').trim();
                        if (AI_CHAT_PLACEHOLDER_RE.test(ph)) { isAiModeDom = true; break; }
                    }
                }
                if (!isAiModeDom) return false;

                const q = (sp.get('q') || '').trim();
                const target = q ? (window.location.origin + '/search?q=' + encodeURIComponent(q)) : (window.location.origin + '/');
                // Loop-sikring: omdiriger kun hvis URL'en faktisk ændrer sig og ikke netop er omdirigeret
                try {
                    const key = '__ns_aimode_exit';
                    const prev = sessionStorage.getItem(key) || '';
                    const [prevQ, prevTs] = prev.split('|');
                    if (target !== window.location.href && !(prevQ === q && Date.now() - Number(prevTs || 0) < 4000)) {
                        sessionStorage.setItem(key, q + '|' + Date.now());
                        window.location.replace(target);
                        return true;
                    }
                } catch (e) {}
                return false;
            };

            const hideGoogleElements = () => {
                if (exitGoogleAiMode()) return;
                const isOnSearchPage = window.location.pathname.includes('/search');
                document.querySelectorAll('a[href*="udm=50"], a[href*="amc=1"], a[href*="tbm=ai"], [data-base-url*="udm=50"], [data-async-type="aimode"]').forEach(el => {
                    const container = el.closest('div[role="listitem"], div[role="tab"], a, button') || el;
                    if (container && container.style.display !== 'none') container.style.display = 'none';
                });
                document.querySelectorAll('span').forEach(span => {
                    if (NETSHIELD_CONFIG.buttonTexts.includes(span.textContent.trim())) {
                        const btn = span.closest('button, a, div[role="button"], div[role="listitem"]');
                        if (btn) btn.style.display = 'none';
                    }
                });
                if (isOnSearchPage) {
                    document.querySelectorAll('div[jscontroller]').forEach(container => {
                        if (NETSHIELD_CONFIG.overviewTexts.some(text => container.textContent.includes(text))) {
                            container.style.display = 'none';
                        }
                    });
                }
                document.querySelectorAll('svg path').forEach(path => {
                    const dStr = path.getAttribute('d') || "";
                    if (dStr.startsWith('M17.5 12c0-3.04')) {
                        const iconContainer = path.closest('div[role="listitem"]') || path.closest('a') || path.closest('div[role="button"]') || path.closest('.gb_d') || path.closest('span') || path.closest('button');
                        if (iconContainer && iconContainer.style.display !== 'none') {
                            iconContainer.style.display = 'none';
                        }
                    }
                });
            };
            hideGoogleElements();
            new MutationObserver(hideGoogleElements).observe(document.documentElement, { childList: true, subtree: true });
        }

        if (isBing) {
            const hideBingAI = () => {
                document.querySelectorAll('a[href*="/copilotsearch"]').forEach(link => {
                    const container = link.closest('li') || link;
                    container.style.display = 'none';
                });
                document.querySelectorAll('.gs_main').forEach(el => el.style.display = 'none');
                document.querySelectorAll('iframe').forEach(iframe => {
                    if (iframe.src && iframe.src.includes('cpltsrchif=1')) iframe.remove();
                });
            };
            hideBingAI();
            new MutationObserver(hideBingAI).observe(document.documentElement, { childList: true, subtree: true });
        }

        if (isEcosia) {
            if (pathname.includes('/ai-search') || pathname.includes('/chat')) {
                window.location.replace("https://www.ecosia.org/search?q=" + (new URLSearchParams(window.location.search).get("q") || ""));
            }
            const hideEcosiaAI = () => {
                document.querySelectorAll('a[href*="/ai-search"], a[href*="/chat"]').forEach(btn => {
                    const container = btn.closest('li') || btn;
                    if (container.style.display !== 'none') container.style.display = 'none';
                });
                document.querySelectorAll('[data-test-id="tab-navigation-item"]').forEach(tab => {
                    if (tab.innerText.includes("Chat") || tab.innerText.includes("AI")) tab.style.display = 'none';
                });
            };
            hideEcosiaAI();
            new MutationObserver(hideEcosiaAI).observe(document.documentElement, { childList: true, subtree: true });
        }
    }
    initAiCleaners();

    // Skolens egne sider får hverken probe eller AI-blokering i netværkskald
    if (isSafeSync()) return;

    // Probe i sidens JS-verden (vurderingen sker i content_analyzer.js)
    const P = {
        t0: Date.now(),
        raf: 0,        // antal requestAnimationFrame-kald (spil-loop)
        kd: 0,         // tastatur-lyttere (keydown/keyup/keypress)
        gp: 0,         // getGamepads()-kald
        pl: 0,         // requestPointerLock()-kald
        fs: 0,         // requestFullscreen()-kald
        ctx: [],       // canvas-kontekster SIDEN selv har bedt om: [{t:'webgl', w, h}]
        sw: [],        // service workers: [{u, s}]
        ws: [],        // WebSocket-adresser (kun vært+sti)
        reqs: [],      // fetch/XHR-stier (uden søgestreng)
        ifr: [],       // iframe.src-tildelinger
        writes: [],    // document.write til about:blank
        workers: [],   // Worker/SharedWorker-adresser (proxies bruger workers til deres transport)
        csr: 0,        // lukkede skyggerødder lavet på ALMINDELIGE elementer (kun et tal; custom elements tjekkes billigt af indholdsscriptet)
        wasm: 0,       // WebAssembly.instantiate/compile-kald
        audio: 0,      // AudioContext-konstruktioner
        rtc: 0,        // RTCPeerConnection-konstruktioner
        offscreen: 0,  // OffscreenCanvas (>=64x64) / transferControlToOffscreen
        mouse: 0,      // pointerdown/mousedown/touchstart-lyttere på CANVAS
        clicks: 0      // faktiske pointerdown-klik på CANVAS
    };
    const fastIntervals = new Map();   // setInterval-id -> starttidspunkt, kun hurtige (<= 100 ms) som stadig kører (DOM-spils spilloop)
    const slowIntervals = new Map();   // setInterval-id -> starttidspunkt, langsommere (100 < d <= 2000 ms) som stadig kører (idle/turbaserede spil)
    const push = (arr, v, max) => { if (arr.length < max) arr.push(v); };
    const pathOnly = (u) => {
        try { const x = new URL(String(u), location.href); return x.host + x.pathname; } catch (e) { return String(u).slice(0, 120); }
    };

    // Globale navne vi leder efter (værdierne læses først når motoren spørger)
    const GLOBAL_NAMES = [
        // proxy-motorer
        '__uv$config', '__uv', 'Ultraviolet', '__dynamic$config', '__dynamic', '__aero$config', '__aero', '__scramjet$config', '$scramjet',
        '__scramjet', '__womginx', 'BareMux', 'Rammerhead', 'rammerhead', 'EpoxyTransport', 'CurlTransport', 'BareTransport',
        'StompBoot', '__stomp$config', '__stomp$', '__dip$config', '__rhodium$', '__alloy$', 'LibcurlTransport',
        // spil: portaler, emulatorer, motorer
        'PokiSDK', 'GameDistribution', 'gdsdk', 'CrazyGames', 'GameMonetize', 'FBInstant', 'YaGames', 'GamePix', 'kongregateAPI',
        'EJS_player', 'EJS_core', 'EmulatorJS', 'Nostalgist', 'unityInstance', 'createUnityInstance', 'UnityLoader', 'Godot',
        'cr_getC2Runtime', 'c3_runtimeInterface', 'GameMaker_Init', 'RufflePlayer', 'pico8_buttons', 'pico8_gpio', 'pico8_state',
        'eaglercraftXOpts', 'eaglercraftOpts',
        'Phaser', 'PIXI', 'BABYLON', 'createjs', 'Howl', 'PlayCanvas', 'kaboom', 'kaplay', 'CANNON', 'RAPIER', 'THREE',
        // skole / undervisning
        'H5PIntegration', 'H5P', 'pipwerks', 'TinCan', 'cpAPIInterface', 'MathJax', 'katex', 'GGBApplet', 'ggbApplet', 'Desmos'
    ];
    function snapshotGlobals() {
        const found = [];
        for (const n of GLOBAL_NAMES) { try { if (window[n]) found.push(n); } catch (e) {} }
        // Navne der er for generiske til at tælle alene: kræver en bestemt egenskab
        try { if (window.pc && window.pc.Application) found.push('pc_app'); } catch (e) {}
        try { if (window.cc && window.cc.game) found.push('cc_game'); } catch (e) {}
        try { if (window.gdjs && window.gdjs.RuntimeGame) found.push('gdjs_game'); } catch (e) {}
        try { if (window.$gamePlayer && window.$gameMap) found.push('rpgmaker_game'); } catch (e) {}
        try { if (window.Matter && window.Matter.Engine) found.push('matter_engine'); } catch (e) {}
        try { if (window.Ammo && window.Ammo.btDiscreteDynamicsWorld) found.push('ammo_physics'); } catch (e) {}
        try { if (window.API && typeof window.API.LMSInitialize === 'function') found.push('SCORM12'); } catch (e) {}
        try { if (window.API_1484_11 && typeof window.API_1484_11.Initialize === 'function') found.push('SCORM2004'); } catch (e) {}
        return found;
    }
    // Er browserens egne funktioner blevet udskiftet af siden? URL-omskrivende proxies (UV, Scramjet, Dynamic ...)
    // udskifter mange af dem (setAttribute, document.cookie, <a>.href, <img>.src, history ...) for at flytte alle adresser
    // gennem proxyen. Almindelige sider rører højst et par stykker (analyse/fejlrapportering ombryder fetch/XHR).
    // Vi sammenligner med de referencer vi selv så, da siden begyndte.
    const NATIVES = [];   // [{ kind: 'dom'|'url'|'net', read: () => værdi }]
    let nativeBase = null;
    function setupNatives(w) {
        const m = (kind, label, fn) => NATIVES.push({ kind, label, read: () => { try { return fn(); } catch (e) { return undefined; } } });
        const desc = (obj, prop, part) => { const d = obj && Object.getOwnPropertyDescriptor(obj, prop); return d ? d[part] : undefined; };
        // GETTERS der returnerer adresser. En URL-omskrivende proxy skal oversætte adresser TILBAGE, så siden tror den er på det
        // "rigtige" sted. Målt: UV og Corrosion udskifter alle 15 herunder (plus flere); 34 almindelige sider (Notion, TED, M365, GitHub,
        // BBC, Figma, YouTube ...) udskifter 0. Cookie-/samtykkeværktøjer udskifter SETTERS (src/href), men aldrig disse getters.
        [['HTMLAnchorElement', 'href'], ['HTMLAreaElement', 'href'], ['HTMLBaseElement', 'href'], ['HTMLLinkElement', 'href'], ['HTMLImageElement', 'src'],
         ['HTMLImageElement', 'srcset'], ['HTMLIFrameElement', 'src'], ['HTMLMediaElement', 'src'], ['HTMLSourceElement', 'src'], ['HTMLInputElement', 'src'],
         ['HTMLEmbedElement', 'src'], ['HTMLFormElement', 'action'], ['Node', 'baseURI'], ['Request', 'url'], ['Response', 'url']].forEach(([c, p]) =>
            m('get', c + '.' + p + '[get]', () => desc(w[c] && w[c].prototype, p, 'get')));
        // DOM-egenskaber (setters) - kun information
        m('dom', 'Element.setAttribute', () => w.Element.prototype.setAttribute);
        m('dom', 'Element.getAttribute', () => w.Element.prototype.getAttribute);
        m('dom', 'document.cookie', () => desc(w.Document.prototype, 'cookie', 'set'));
        m('dom', 'a.href', () => desc(w.HTMLAnchorElement.prototype, 'href', 'set'));
        m('dom', 'img.src', () => desc(w.HTMLImageElement.prototype, 'src', 'set'));
        m('dom', 'script.src', () => desc(w.HTMLScriptElement.prototype, 'src', 'set'));
        m('dom', 'link.href', () => desc(w.HTMLLinkElement.prototype, 'href', 'set'));
        m('dom', 'form.action', () => desc(w.HTMLFormElement.prototype, 'action', 'set'));
        // navigation og beskeder
        // (læst via objektet, så både en udskiftning på prototypen og direkte på history opdages)
        m('url', 'history.pushState', () => w.history.pushState);
        m('url', 'history.replaceState', () => w.history.replaceState);
        m('url', 'postMessage', () => w.postMessage);
        // Disse ombrydes også af reklame- og analyseværktøjer, så de tæller kun som information (ikke i afgørelsen)
        m('misc', 'Node.appendChild', () => w.Node.prototype.appendChild);
        m('misc', 'Node.insertBefore', () => w.Node.prototype.insertBefore);
        m('misc', 'window.open', () => w.open);
        m('misc', 'sendBeacon', () => w.navigator.sendBeacon);
        m('misc', 'eval', () => w.eval);
        m('misc', 'Function.toString', () => w.Function.prototype.toString);
        // netværk (alene ikke mistænkeligt: fejlrapportering og analyse ombryder dem)
        m('net', 'fetch', () => w.fetch);
        m('net', 'XHR.open', () => w.XMLHttpRequest.prototype.open);
        m('net', 'XHR.send', () => w.XMLHttpRequest.prototype.send);
        m('net', 'WebSocket', () => w.WebSocket);
        m('net', 'EventSource', () => w.EventSource);
        m('net', 'Worker', () => w.Worker);
    }
    function readNatives() { return NATIVES.map(n => n.read()); }
    function nativesReplaced() {
        const out = { get: 0, dom: 0, url: 0, net: 0, misc: 0, names: [] };
        if (!nativeBase) return out;
        const now = readNatives();
        NATIVES.forEach((n, i) => { if (now[i] !== nativeBase[i]) { out[n.kind]++; if (out.names.length < 12) out.names.push(n.label); } });
        return out;
    }

    function snapshot() {
        const now = Date.now();
        let fi = 0, si = 0;
        fastIntervals.forEach(t0 => { if (now - t0 >= 3000) fi++; });
        slowIntervals.forEach(t0 => { if (now - t0 >= 3000) si++; });
        return {
            t: now - P.t0, raf: P.raf, kd: P.kd, gp: P.gp, pl: P.pl, fs: P.fs,
            ctx: P.ctx, sw: P.sw, ws: P.ws, reqs: P.reqs, ifr: P.ifr, writes: P.writes, workers: P.workers,
            csr: P.csr, fi, si, wasm: P.wasm, audio: P.audio, rtc: P.rtc, offscreen: P.offscreen, mouse: P.mouse, clicks: P.clicks,
            nh: nativesReplaced(), globals: snapshotGlobals()
        };
    }

    // Sider med Prototype.js m.fl. sætter toJSON på Array.prototype/Object.prototype: JSON.stringify gør så listerne til tekststrenge, og motoren (isoleret verden) fik "sw.map is not a function" og
    // opgav HELE analysen af siden (fundet v4.7.4: playdiplomacy.com, AI 98 % spil, aldrig blokeret). Derfor slås sidens toJSON fra, mens svaret laves, og sættes tilbage bagefter.
    function safeStringify(v) {
        const prots = [Array.prototype, Object.prototype, String.prototype, Number.prototype, Boolean.prototype, Date.prototype], saved = [];
        try {
            for (const pr of prots) { const d = Object.getOwnPropertyDescriptor(pr, 'toJSON'); if (d && d.configurable && !(pr === Date.prototype)) { saved.push([pr, d]); delete pr.toJSON; } }
            return JSON.stringify(v);
        } finally { for (const [pr, d] of saved) { try { Object.defineProperty(pr, 'toJSON', d); } catch (e) {} } }
    }

    // Motoren (isoleret verden) beder om et øjebliksbillede; svaret sendes som tekst
    document.addEventListener('NetShieldProbeRequest', () => {
        try { document.dispatchEvent(new CustomEvent('NetShieldProbeData', { detail: safeStringify(snapshot()) })); } catch (e) {}
    });
    const notify = (why) => { try { document.dispatchEvent(new CustomEvent('NetShieldProbeAlert', { detail: String(why) })); } catch (e) {} };

    // Hvert vindu (også iframes oprettet af siden selv) får samme målere installeret, kun én gang
    const hooked = new WeakSet();
    function installProbe(w) {
        try {
            if (!w || hooked.has(w)) return;
            hooked.add(w);

            // Spil-loop
            const rAF = w.requestAnimationFrame;
            if (typeof rAF === 'function') {
                w.requestAnimationFrame = function () { P.raf++; return rAF.apply(this, arguments); };
            }

            // Passiv canvas-klikmåler (registreres før EventTarget.prototype.addEventListener wrappes)
            try {
                if (typeof w.addEventListener === 'function') {
                    w.addEventListener('pointerdown', (ev) => {
                        try {
                            const tgt = (ev && ev.composedPath && ev.composedPath()[0]) || (ev && ev.target);
                            if (tgt && tgt.tagName === 'CANVAS') P.clicks++;
                        } catch (e) {}
                    }, { capture: true, passive: true });
                }
            } catch (e) {}

            // Tastatur-lyttere (spil lytter på piletaster/WASD/mellemrum) og canvas-mus/touch
            const EP = w.EventTarget && w.EventTarget.prototype;
            if (EP && typeof EP.addEventListener === 'function') {
                const orig = EP.addEventListener;
                EP.addEventListener = function (type) {
                    try {
                        if (type === 'keydown' || type === 'keyup' || type === 'keypress') P.kd++;
                        else if ((type === 'pointerdown' || type === 'mousedown' || type === 'touchstart') && this && this.tagName === 'CANVAS') P.mouse++;
                    } catch (e) {}
                    return orig.apply(this, arguments);
                };
            }

            // Canvas: observér hvad SIDEN beder om. Vi kalder ALDRIG selv getContext (det kan ødelægge siden).
            const CP = w.HTMLCanvasElement && w.HTMLCanvasElement.prototype;
            if (CP && typeof CP.getContext === 'function') {
                const orig = CP.getContext;
                CP.getContext = function (type) {
                    try { push(P.ctx, { t: String(type), w: this.width, h: this.height }, 8); } catch (e) {}
                    return orig.apply(this, arguments);
                };
            }
            if (CP && typeof CP.transferControlToOffscreen === 'function') {
                const origTCO = CP.transferControlToOffscreen;
                CP.transferControlToOffscreen = function () {
                    try { if (Number(this.width) >= 64 && Number(this.height) >= 64) P.offscreen++; } catch (e) {}
                    return origTCO.apply(this, arguments);
                };
            }
            const OrigOC = w.OffscreenCanvas;
            if (typeof OrigOC === 'function') {
                const WrappedOC = function (width, height) {
                    try { if (Number(width) >= 64 && Number(height) >= 64) P.offscreen++; } catch (e) {}
                    return Reflect.construct(OrigOC, arguments, new.target || WrappedOC);
                };
                WrappedOC.prototype = OrigOC.prototype;
                try { Object.setPrototypeOf(WrappedOC, OrigOC); } catch (e) {}
                try { w.OffscreenCanvas = WrappedOC; } catch (e) {}
            }

            // Hurtige og mellemlange tidsstyrede loops (DOM-/idle-spil bruger setInterval i stedet for canvas + rAF)
            const sI = w.setInterval, cI = w.clearInterval;
            if (typeof sI === 'function' && typeof cI === 'function') {
                w.setInterval = function (fn, delay) {
                    const id = sI.apply(this, arguments);
                    try {
                        if (typeof delay === 'number') {
                            if (delay <= 100 && fastIntervals.size < 60) fastIntervals.set(id, Date.now());
                            else if (delay > 100 && delay <= 2000 && slowIntervals.size < 60) slowIntervals.set(id, Date.now());
                        }
                    } catch (e) {}
                    return id;
                };
                w.clearInterval = function (id) { try { fastIntervals.delete(id); slowIntervals.delete(id); } catch (e) {} return cI.apply(this, arguments); };
            }

            // WebAssembly / AudioContext / RTCPeerConnection
            const WA = w.WebAssembly;
            if (WA) {
                ['instantiate', 'instantiateStreaming', 'compile', 'compileStreaming'].forEach(fn => {
                    const orig = WA[fn];
                    if (typeof orig !== 'function') return;
                    try {
                        WA[fn] = function () { P.wasm++; return orig.apply(this, arguments); };
                    } catch (e) {}
                });
            }
            const OrigAC = w.AudioContext, OrigWAC = w.webkitAudioContext;
            let WrappedAC = null;
            if (typeof OrigAC === 'function') {
                WrappedAC = function () {
                    try { P.audio++; } catch (e) {}
                    return Reflect.construct(OrigAC, arguments, new.target || WrappedAC);
                };
                WrappedAC.prototype = OrigAC.prototype;
                try { Object.setPrototypeOf(WrappedAC, OrigAC); } catch (e) {}
                try { w.AudioContext = WrappedAC; } catch (e) {}
            }
            if (typeof OrigWAC === 'function') {
                if (OrigWAC === OrigAC && WrappedAC) {
                    try { w.webkitAudioContext = WrappedAC; } catch (e) {}
                } else {
                    const WrappedWAC = function () {
                        try { P.audio++; } catch (e) {}
                        return Reflect.construct(OrigWAC, arguments, new.target || WrappedWAC);
                    };
                    WrappedWAC.prototype = OrigWAC.prototype;
                    try { Object.setPrototypeOf(WrappedWAC, OrigWAC); } catch (e) {}
                    try { w.webkitAudioContext = WrappedWAC; } catch (e) {}
                }
            }
            const OrigRTC = w.RTCPeerConnection, OrigWRTC = w.webkitRTCPeerConnection;
            let WrappedRTC = null;
            if (typeof OrigRTC === 'function') {
                WrappedRTC = function () {
                    try { P.rtc++; } catch (e) {}
                    return Reflect.construct(OrigRTC, arguments, new.target || WrappedRTC);
                };
                WrappedRTC.prototype = OrigRTC.prototype;
                try { Object.setPrototypeOf(WrappedRTC, OrigRTC); } catch (e) {}
                try { w.RTCPeerConnection = WrappedRTC; } catch (e) {}
            }
            if (typeof OrigWRTC === 'function') {
                if (OrigWRTC === OrigRTC && WrappedRTC) {
                    try { w.webkitRTCPeerConnection = WrappedRTC; } catch (e) {}
                } else {
                    const WrappedWRTC = function () {
                        try { P.rtc++; } catch (e) {}
                        return Reflect.construct(OrigWRTC, arguments, new.target || WrappedWRTC);
                    };
                    WrappedWRTC.prototype = OrigWRTC.prototype;
                    try { Object.setPrototypeOf(WrappedWRTC, OrigWRTC); } catch (e) {}
                    try { w.webkitRTCPeerConnection = WrappedWRTC; } catch (e) {}
                }
            }

            // Web workers (proxy-transport som bare-mux/epoxy kører i workers)
            ['Worker', 'SharedWorker'].forEach(name => {
                const Orig = w[name];
                if (typeof Orig !== 'function') return;
                const Wrapped = function (url) {
                    try { push(P.workers, String(url).slice(0, 300), 6); } catch (e) {}
                    return Reflect.construct(Orig, arguments, new.target || Wrapped);
                };
                Wrapped.prototype = Orig.prototype;
                try { w[name] = Wrapped; } catch (e) {}
            });

            // Gamepad / pointer lock / fuldskærm
            if (w.navigator && typeof w.navigator.getGamepads === 'function') {
                const orig = w.navigator.getGamepads;
                try { w.navigator.getGamepads = function () { P.gp++; return orig.apply(this, arguments); }; } catch (e) {}
            }
            const EL = w.Element && w.Element.prototype;
            if (EL) {
                if (typeof EL.requestPointerLock === 'function') {
                    const o = EL.requestPointerLock;
                    EL.requestPointerLock = function () { P.pl++; return o.apply(this, arguments); };
                }
                if (typeof EL.attachShadow === 'function') {                         // skygge-DOM (v4.6.3): tæl lukkede skyggerødder på almindelige elementer
                    const o = EL.attachShadow;
                    EL.attachShadow = function (init) {
                        const r = o.apply(this, arguments);
                        try { if (init && init.mode === 'closed' && String(this.localName).indexOf('-') < 0) { P.csr++; notify('shadow'); } } catch (e) {}
                        return r;
                    };
                }
                if (typeof EL.requestFullscreen === 'function') {
                    const o = EL.requestFullscreen;
                    EL.requestFullscreen = function () { P.fs++; return o.apply(this, arguments); };
                }
            }

            // Service workers (proxies bygger på dem)
            try {
                const swc = w.navigator.serviceWorker;
                if (swc && typeof swc.register === 'function') {
                    const orig = swc.register;
                    swc.register = function (url, opts) {
                        try { push(P.sw, { u: String(url), s: (opts && opts.scope) ? String(opts.scope) : '' }, 5); } catch (e) {}
                        notify('sw');
                        return orig.apply(this, arguments);
                    };
                }
            } catch (e) {}

            // WebSocket (spil-multiplayer og proxy-transport som wisp/bare)
            const OrigWS = w.WebSocket;
            if (typeof OrigWS === 'function') {
                const Wrapped = function (url, protocols) {
                    try {
                        push(P.ws, pathOnly(url), 6);
                        if (/\/wisp(?:\/|[-_]server|$|[?#])|\/bare(?:\/|-?server)|bare-?mux|epoxy|libcurl[-_]?transport/i.test(String(url))) notify('ws');
                    } catch (e) {}
                    return protocols === undefined ? new OrigWS(url) : new OrigWS(url, protocols);
                };
                Wrapped.prototype = OrigWS.prototype;
                Wrapped.CONNECTING = OrigWS.CONNECTING; Wrapped.OPEN = OrigWS.OPEN; Wrapped.CLOSING = OrigWS.CLOSING; Wrapped.CLOSED = OrigWS.CLOSED;
                w.WebSocket = Wrapped;
            }

            // fetch / XHR: huskes (kun stier) + blokering af AI-søgning (som før)
            const origFetch = w.fetch;
            if (typeof origFetch === 'function') {
                w.fetch = function (resource) {
                    const url = (typeof resource === 'string') ? resource : (resource && resource.url) || '';
                    if (blockedUrl(url)) return Promise.reject(new Error("Blocked by NetShield"));
                    try { push(P.reqs, pathOnly(url), 40); } catch (e) {}
                    return origFetch.apply(this, arguments);
                };
            }
            const XP = w.XMLHttpRequest && w.XMLHttpRequest.prototype;
            if (XP && typeof XP.open === 'function') {
                const orig = XP.open;
                XP.open = function (method, url) {
                    if (blockedUrl(url)) { const a = Array.from(arguments); a[1] = 'about:blank'; return orig.apply(this, a); }
                    try { push(P.reqs, pathOnly(url), 40); } catch (e) {}
                    return orig.apply(this, arguments);
                };
            }

            // iframe.src: "adresselinje-apps" sætter src på en stor iframe
            const IP = w.HTMLIFrameElement && w.HTMLIFrameElement.prototype;
            if (IP) {
                const d = Object.getOwnPropertyDescriptor(IP, 'src');
                if (d && d.set && d.get) {
                    Object.defineProperty(IP, 'src', {
                        configurable: true, enumerable: d.enumerable, get: d.get,
                        set: function (v) { try { push(P.ifr, String(v).slice(0, 200), 10); } catch (e) {} return d.set.call(this, v); }
                    });
                }
            }

            // about:blank: opfang document.write (cloaking/proxy-sider skriver ofte HTML ind her)
            if (w.location && (w.location.href === 'about:blank' || w.location.protocol === 'about:')) {
                const D = w.Document && w.Document.prototype;
                if (D) {
                    ['write', 'writeln'].forEach(fn => {
                        const orig = D[fn];
                        if (typeof orig !== 'function') return;
                        D[fn] = function () {
                            try { push(P.writes, Array.from(arguments).join(' ').slice(0, 4000), 4); notify('write'); } catch (e) {}
                            return orig.apply(this, arguments);
                        };
                    });
                }
            }
        } catch (e) {}
    }

    installProbe(window);
    try { setupNatives(window); nativeBase = readNatives(); } catch (e) {}

    // Iframes siden selv opretter (fx about:blank): installér måleren også dér, så intet slipper forbi
    try {
        const desc = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow');
        if (desc && desc.get) {
            const get = desc.get;
            Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', {
                configurable: true, enumerable: desc.enumerable,
                get: function () { const w = get.call(this); if (w) installProbe(w); return w; }
            });
        }
    } catch (e) {}
})();
