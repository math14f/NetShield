// Copyright (c) 2026 Mathias Harald Andersen - All Rights Reserved
// NetShield - Proprietær kode (må frit bruges via Chrome Web Store, men ikke kopieres eller genbruges uden tilladelse)
// Filnavn: ns_model.js
// NS-CANARY-ID: 7b8f-9a2c-7r5e-bf63-8201-THISTED-SHIELD
//
// NetShields "lille AI": en lineær model (softmax-regression) over hash'ede ord- og struktur-træk fra siden.
// Den kan kun én ting: sige om en side ligner  proxy/VPN · spil · spil-omtale · skole/læring · andet.
//
// Samme fil bruges til træning (Node) og i udvidelsen (service worker) - så træk og vægte altid passer sammen.
// Alt kører lokalt. Ingen netværk. Modellens vægte ligger i ns_model.bin.
//
// INPUT  = et "snapshot" (se ns_snapshot.js / snapshot.py): titel, beskrivelse, overskrifter, synlig tekst, links, scripts, iframes, tællere ...
// OUTPUT = sandsynligheder pr. klasse + de ord/træk der vejede tungest (så en lærer kan se HVORFOR).
(function (root) {
  'use strict';

  // aftalen mellem træning og drift 
  const GROUPS = ['host', 'path', 'title', 'desc', 'kw', 'og', 'head', 'body', 'body2', 'tail', 'anchor', 'href', 'script', 'inline', 'iframe', 'form', 'count', 'lex', 'lexc', 'code', 'codep', 'codef', 'cls', 'clsw', 'media', 'attr', 'jf', 'eng', 'btns', 'obf', 'dom2'];
  const CODE_GROUPS = new Set(['script', 'inline', 'iframe', 'count', 'lexc', 'code', 'codep', 'codef', 'jf', 'eng', 'obf', 'dom2']);
  const CAP = { jf: 60, eng: 80, host: 90, path: 24, title: 50, desc: 80, kw: 30, og: 12, head: 80, body: 300, body2: 150, tail: 50, anchor: 100, href: 80, script: 70, inline: 200, iframe: 24, form: 40, count: 40, lex: 120, lexc: 40, code: 300, codep: 200, codef: 80, cls: 200, clsw: 150, media: 120, attr: 150, btns: 40, obf: 40, dom2: 24 };
  // de nye (støjende) grupper vejer mindre, så de justerer i stedet for at overstyre det modellen ellers ved (model 5)
  const GSCALE = { cls: 0.7, clsw: 0.7, media: 0.7, attr: 0.7, eng: 1.0 };
  const MULTI = new Set(['co', 'com', 'org', 'net', 'gov', 'ac', 'edu', 'or', 'ne', 'go', 'gob', 'nom']);
  const WORD = /[\p{L}\p{N}]+/gu;
  const CJK = /[฀-໿぀-ヿ㐀-鿿가-힯]/;
  const DIGITS = /^\d+$/;
  const GAME_TLDS = new Set(['io', 'gg', 'games', 'game', 'fun', 'play', 'lol']);

  function fnv(s) {
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return h >>> 0;
  }

  // Ord der blander latinske bogstaver med kyrilliske/græske look-alikes ("gаmes" med kyrillisk a) læses som det latinske ord.
  const CONFUSABLE = { 'а': 'a', 'е': 'e', 'о': 'o', 'р': 'p', 'с': 'c', 'х': 'x', 'у': 'y', 'і': 'i', 'ј': 'j', 'ѕ': 's', 'һ': 'h', 'ԁ': 'd', 'ԛ': 'q', 'ԝ': 'w', 'к': 'k',
                       'α': 'a', 'ο': 'o', 'ν': 'v', 'ρ': 'p', 'ι': 'i', 'κ': 'k', 'υ': 'u', 'χ': 'x', 'ε': 'e' };
  const LATIN_LETTER = /[a-z]/;
  const OTHER_SCRIPT = /[\u0370-\u03ff\u0400-\u04ff]/;
  function foldMixed(w) {
    if (!LATIN_LETTER.test(w) || !OTHER_SCRIPT.test(w)) return w;
    let r = '';
    for (const ch of w) r += CONFUSABLE[ch] || ch;
    return r;
  }
  // små bogstaver, kun bogstaver/tal; CJK/thai → tegn-par; for lange/korte ord og lange tal droppes. Usynlige tegn (nul-bredde mellemrum) fjernes først.
  function words(text) {
    const out = [];
    if (!text) return out;
    const m = String(text).normalize('NFKC').replace(/[\u200b-\u200d\u2060\ufeff\u00ad]/g, '').toLowerCase().match(WORD);
    if (!m) return out;
    for (let w of m) {
      w = foldMixed(w);
      if (CJK.test(w)) {
        const cs = Array.from(w);
        if (cs.length < 2) { out.push(w); continue; }
        for (let i = 0; i + 1 < cs.length; i++) out.push(cs[i] + cs[i + 1]);
        continue;
      }
      if (w.length < 2 || w.length > 25) continue;
      if (DIGITS.test(w) && w.length > 4) continue;
      out.push(w);
    }
    return out;
  }
  function bigrams(ws) {
    const out = [];
    for (let i = 0; i + 1 < ws.length; i++) out.push(ws[i] + '_' + ws[i + 1]);
    return out;
  }
  function bucket(n) {
    n = n | 0;
    return n <= 0 ? '0' : n === 1 ? '1' : n <= 3 ? '2-3' : n <= 8 ? '4-8' : n <= 20 ? '9-20' : n <= 60 ? '21-60' : '60+';
  }
  function regName(host) {            // "poki" i "www.poki.com"; "bbc" i "bbc.co.uk"
    const p = String(host || '').toLowerCase().replace(/^www\./, '').split('.').filter(Boolean);
    if (!p.length) return '';
    if (p.length > 2 && MULTI.has(p[p.length - 2]) && p[p.length - 1].length === 2) return p[p.length - 3];
    return p.length >= 2 ? p[p.length - 2] : p[0];
  }
  const FILE_EXT = /\.(js|mjs|css|html?|json|php|asp|aspx|png|jpe?g|svg|gif|webp|ico|map|txt|xml|wasm|swf|zip|pdf)$/;
  function splitHostPath(s) {         // "cdn.x.com/lib/a.js" -> ["cdn.x.com", "/lib/a.js"];  "/lib/a.js" eller "app.js" -> ["", ...]
    s = String(s || '');
    const m = s.match(/^([a-z0-9-]+(?:\.[a-z0-9-]+)+)(\/.*)?$/);
    if (m && !FILE_EXT.test(m[1])) return [m[1], m[2] || ''];
    return ['', s];
  }
  function camelParts(tok) {
    const out = [];
    const m = tok.match(/[A-Z]?[a-z]{3,}|[A-Z]{3,}(?![a-z])/g);
    if (m && m.length > 1) for (const x of m) out.push(x.toLowerCase());
    return out;
  }


  // flersprogede nøgleord (forhåndsviden)
  // Hver kategori samler ord for "det samme" på tværs af sprog. Modellen lærer én vægt pr. kategori i stedet for én pr. sprog.
  const LEX_SRC = {
    game: 'game games gaming gamer gamers spil spill spel spiel spiele jeu jeux juego juegos jogo jogos gioco giochi gra gry hra hry igra igre igri игра игры игр игру ігри гра oyun oyunlar oyunu παιχνίδι παιχνίδια παιχνιδια 게임 ゲーム 游戏 遊戲 pelit peli spelletjes spelletje minijuegos minigames minigame arcade browsergame browsergames mmorpg mmo jocuri joc igrice igrica igrice игрице игри játék játékok pelaa permainan trò chơi game ألعاب لعبة العاب لعبه بازی بازیها משחק משחקים खेल เกม 小游戏 小遊戲 minijogos minijuegos minijeux minispiele minispil jogosonline juegosonline spelletjesplein flashgames flashspiele jeuxflash giochigratis',
    casual: 'puzzle puzzles solitaire sudoku mahjong mahjongg jigsaw crossword kakuro tetris chess schach skak echecs ajedrez xadrez scacchi szachy šachy шахматы bubble kabale pasjans пасьянс kortspil cards memory quiz trivia wordle solitär klondike freecell spider backgammon domino bingo skat rummy canasta schafkopf bridge dame checkers reversi othello gomoku mancala nonogram nonograms picross hashi futoshiki kenken slitherlink minesweeper 2048 flappy pacman snake sokoban match3 hangman wordsearch ordspil mastermind sudoku-spil cruciverba kreuzworträtsel crucigrama mots-croisés',
    play: 'play playing played plays playable jouer joue jouez jouons spielen spielt jugar juega jogar joga giocare gioca giocate spela spelar spille spiller hrát hraj hrajte hrať graj grać zagraj oyna oynayın играть играй играйте играем грати παίξε παίξτε 플레이 遊ぶ プレイ 玩 hraje pelaa pelata jucati joaca joacă igraj igrajte oyna chơi jouez-maintenant spielen-sie jogue-agora juega-ahora gioca-ora zagraj-teraz spil-nu spela-nu spill-nå 立即玩 马上玩 今すぐ遊ぶ ゲームをする 플레이하기',
    free: 'free gratis gratuit gratuite gratuits gratuites kostenlos kostenlose kostenloses gratuito gratuita zdarma darmowe darmowy ücretsiz бесплатно бесплатные безкоштовно δωρεάν 무료 無料 免费 免費 ilmainen bedava libre sinregistro sin-descargar sem-baixar kostenfrei miễn phí ฟรี مجانا مجاني رایگان חינם मुफ्त безкоштовні',
    online: 'online onlain онлайн 온라인 オンライン 在线 線上 διαδικτυακά browser navigateur navegador enligne en-ligne en-línea enlínea gioca-online online-spielen spiele-online jogue-online ligne linea',
    unblocked: 'unblocked unblock unblocker unblocking bypass bypassing unrestricted blockfree nodownload noinstall desbloqueado desbloqueados débloqué débloqués entsperrt sbloccato odblokowane engelsiz',
    proxy: 'proxy proxies proxys vpn vpns tunnel tunneling anonymous anonymously anonymizer anonymiser anonym socks socks5 shadowsocks v2ray vmess vless trojan clash wireguard openvpn tor onion прокси впн анонимайзер 代理 加速器 机场 翻墙 梯子 科学上网',
    learn: 'learn learning learner learners teach teaching teacher teachers lesson lessons homework curriculum grade grades kindergarten elementary primary secondary student students pupils classroom educational education lær lære læring undervisning elev elever lektie lektier klasse indskoling mellemtrin apprendre apprentissage élève élèves leçon leçons exercice exercices pédagogique éducatif éducatifs aprender aprendizaje alumnos alumno lección lecciones ejercicios educativo educativos lernen lernspiel lernspiele schüler unterricht übung übungen grundschule leren leerling leerlingen oefenen leerspellen onderwijs учить обучение урок уроки ученики 学习 学生 教育 学校 教学 학습 학생 교육 学習 学生 教育 uczyć nauka uczniowie öğrenci öğretmen',
    school: 'school schools skole skoler skolen schule schulen école ecole ecoles escuela escola scuola szkoła szkola škola школа okul σχολείο 학교 学校 university universitet universität universite université universidad universidade università uniwersytet college gymnasium gymnasier classroom class klasse klassen teacher teachers lærer lærere lehrer enseignant professeur profesor student students studerende elev elever schüler élève élèves alumno aluno uczeń ученик undervisning unterricht enseignement lektion lektier homework lesson lessons curriculum pensum kursus course courses education uddannelse bildung éducation educación educação eğitim образование 教育 교육 learning læring lernen apprentissage aprendizaje exam eksamen prüfung examen',
    info: 'studio studios developer developers developed publisher publishing news nyheder nachrichten actualités noticias notícias recensioni anmeldelser reviews review rezension guide guides walkthrough walkthroughs wiki forum forums community steam trailer trailers press presskit careers jobs patch patches release releases wishlist mods mod cheats cheat trainer trainers download downloads hosting server servers',
    shop: 'shop store buy cart basket checkout price prices order shipping sale discount kaufen acheter comprar comprare køb kurv pris priser',
    media: 'news nyheder avis zeitung journal magazine magasin blog article articles artikel artikler',
    login: 'login logg signin register signup password adgangskode connexion inscription'
  };
  const LEX = new Map();
  for (const cat of Object.keys(LEX_SRC)) for (const w of LEX_SRC[cat].split(' ')) { const t = w.normalize('NFKC').toLowerCase(); if (!LEX.has(t)) LEX.set(t, []); LEX.get(t).push(cat); }
  function lexHits(tokens, field, add) {
    const seen = {};
    for (const t of tokens) { const cats = LEX.get(t); if (cats) for (const c of cats) { const k = c + '@' + field; seen[k] = (seen[k] || 0) + 1; } }
    for (const k of Object.keys(seen)) { const n = Math.min(seen[k], 3); for (let i = 0; i < n; i++) add('lex', k); }
  }


  // Kode-ord: spilmotorer, spilportalers SDK'er, spil-idiomer og emulatorer. Vægtes pr. kategori (samler sjældne navne), så titlen ikke er det eneste der kan afsløre et spil.
  const LEXC_SRC = {
    engine: 'phaser pixi pixijs three threejs babylon babylonjs playcanvas createjs easeljs tweenjs preloadjs soundjs howler howlerjs buzz zzfx construct c2runtime c3runtime godot unity unityloader unityweb emscripten wasm webassembly box2d matterjs cannon ammo cocos cocos2d cocoscreator kaboom melonjs impactjs lime openfl haxe flixel defold gdevelop gamemaker rpgmaker nwjs aframe excalibur littlejs',
    sdk: 'poki pokisdk crazygames gamedistribution gdsdk gamemonetize gamepix famobi kongregate newgrounds y8 miniclip armorgames addictinggames agame friv kizi silvergames itch itchio gamejolt heyzap spilgames adinplay applixir gamezop lagged',
    api: 'requestanimationframe gameloop mainloop deltatime fps framerate spritesheet sprite sprites tilemap tileset collision hitbox raycast physics gravity velocity score highscore hiscore leaderboard lives levels powerup respawn gameover enemy enemies bullet bullets getcontext webgl webgl2 offscreencanvas audiocontext gamepad pointerlock keydown keyup keypress joystick',
    emu: 'emulator emulatorjs nostalgist jsnes retroarch libretro dosbox jsdos ruffle swf rom roms mame gba nes snes n64 psx'
  };
  const LEXC = new Map();
  for (const cat of Object.keys(LEXC_SRC)) for (const w of LEXC_SRC[cat].split(' ')) { if (!LEXC.has(w)) LEXC.set(w, []); LEXC.get(w).push(cat); }
  function lexcHits(tokens, add) {
    const seen = {};
    for (const t of tokens) { const cats = LEXC.get(t); if (cats) for (const c of cats) seen[c] = (seen[c] || 0) + 1; }
    for (const c of Object.keys(seen)) { add('lexc', c); add('lexc', c + '#' + bucket(seen[c])); }
  }

  // kode-læser (model 4)
  // Tæller identifikatorer og kendte mønstre i sidens EGNE scripts (hentet af udvidelsen), så en side der skjuler sin tekst stadig afslører sin kode.
  // SKAL give det samme som scripts/codefeat.py (scripts/code_parity.py tester det). Konstanterne nedenfor genereres af scripts/gen_code_consts.py fra model/code_consts.json.
  // BEGIN GENERATED CODE CONSTS
  const CODE_STOP = new Set(["action", "active", "add", "addeventlistener", "after", "agent", "animation", "append", "appendchild", "apply", "arguments", "array", "assign", "async", "attribute", "auto", "await", "before", "bind", "block", "body", "boolean", "border", "bottom", "bounding", "break", "button", "call", "callback", "case", "catch", "ceil", "change", "char", "charat", "check", "child", "children", "class", "classlist", "classname", "clear", "clearinterval", "cleartimeout", "click", "client", "clone", "close", "code", "complete", "component", "computed", "concat", "configurable", "console", "const", "constructor", "container", "contains", "content", "context", "continue", "cookie", "count", "create", "createelement", "css", "current", "custom", "data", "date", "decode", "default", "define", "defineproperty", "delete", "disabled", "dispatch", "display", "document", "documentelement", "dom", "done", "duration", "each", "element", "elements", "else", "empty", "encode", "encodeuricomponent", "enumerable", "error", "event", "events", "every", "exec", "export", "exports", "extends", "false", "filter", "finally", "find", "first", "float", "floor", "focus", "for", "foreach", "form", "frame", "from", "function", "get", "getattribute", "getelementbyid", "getelementsbytagname", "global", "handle", "handler", "has", "hash", "hasownproperty", "head", "header", "height", "hidden", "hide", "href", "html", "http", "https", "iframe", "image", "import", "includes", "index", "indexof", "info", "init", "inner", "innerhtml", "input", "insert", "insertbefore", "instanceof", "interval", "invalid", "isarray", "isnan", "item", "items", "javascript", "join", "json", "key", "keys", "label", "last", "left", "length", "license", "link", "list", "listener", "load", "loaded", "loading", "location", "log", "lower", "map", "margin", "match", "math", "max", "message", "method", "min", "mode", "module", "must", "name", "navigator", "next", "node", "nodes", "nodetype", "none", "null", "number", "object", "offset", "onload", "opacity", "open", "options", "origin", "overflow", "owner", "padding", "page", "params", "parent", "parentnode", "parse", "parsefloat", "parseint", "path", "pop", "position", "post", "prevent", "preventdefault", "previous", "promise", "propagation", "property", "prototype", "push", "query", "queryselector", "queryselectorall", "queue", "random", "ready", "readystate", "rect", "reduce", "regexp", "reject", "remove", "removeattribute", "removechild", "removeeventlistener", "replace", "request", "reset", "resize", "resolve", "response", "result", "results", "return", "reverse", "right", "round", "script", "scroll", "search", "select", "selector", "self", "set", "setattribute", "setinterval", "settimeout", "shift", "show", "sibling", "size", "slice", "some", "sort", "source", "span", "splice", "split", "start", "starts", "state", "static", "status", "stop", "storage", "strict", "string", "stringify", "style", "substring", "super", "switch", "symbol", "tag", "tagname", "target", "test", "text", "textcontent", "then", "this", "throw", "time", "timeout", "title", "toggle", "tolowercase", "tostring", "touppercase", "trim", "true", "type", "typeerror", "typeof", "undefined", "update", "upper", "uri", "url", "use", "user", "useragent", "value", "values", "version", "view", "visible", "void", "warn", "while", "width", "window", "with", "yield"]);
  const CODE_FLAGS = ["serviceworker.register", "addeventlistener('fetch'", ".respondwith(", "importscripts(", "skipwaiting", "clients.claim", "new proxy(", "document.write(", "new function(", "eval(", "atob(", "btoa(", "new websocket(", "new worker(", "new sharedworker(", "postmessage(", "location.replace(", "location.assign(", "location.href=", "history.pushstate(", "createelement('iframe')", "createelement('script')", "contentwindow", "srcdoc", "about:blank", "data:text/html", "javascript:", ";base64,", "window.open(", "top.location", "window.top", "x-frame-options", "content-security-policy", "set-cookie", "cross-origin-opener-policy", "cross-origin-embedder-policy", "cross-origin-resource-policy", "x-content-type-options", "strict-transport-security", "permissions-policy", "x-xss-protection", "access-control-allow-origin", "x-forwarded-for", "document.title=", "rel='icon'", "getcontext('2d')", "getcontext('webgl", "getcontext('experimental-webgl", "requestanimationframe(", ".requestpointerlock(", ".requestfullscreen(", "getgamepads(", "new audiocontext", "webkitaudiocontext", "webassembly.instantiate", "webassembly.compile", ".wasm", "localstorage.setitem(", "indexeddb.open(", "googlesyndication.com", "adsbygoogle", "googletag.cmd", "navigator.sendbeacon(", "navigator.useragent", "performance.now("];
  const CODE_KW = 400, CODE_KP = 300;
  const CODE_ENGINES = {"ultraviolet": ["__uv$config", "__uv$", "ultraviolet.codec", "uvserviceworker", "new ultraviolet(", "uv.bundle.js", "uv.sw.js", "uv.handler.js", "uv.client.js", "/uv/uv.config"], "scramjet": ["$scramjet", "__scramjet", "scramjetcontroller", "scramjet.all.js", "scramjet.wasm", "scramjet.bundle.js", "scramjet.config.js", "scramjet.codecs.js", "scramjetserviceworker"], "rammerhead": ["rammerhead"], "dynamic-proxy": ["__dynamic$config", "dynamic.config.js", "dynamicserviceworker", "dynamic.client.js"], "aero": ["__aero$config", "aeroproxy", "aero.sw.js"], "womginx": ["__womginx", "womginx"], "bare": ["x-bare-url", "x-bare-headers", "bare-mux", "baremux", "baremuxinit", "/bare/v1/", "/bare/v2/", "/bare/v3/", "bare-client", "bare-server-node"], "wisp": ["wisp-server", "wisp-client", "wisptransport", "epoxytransport", "epoxy-tls", "libcurl-transport", "libcurl.js", "/wisp/", "wisp.js"], "tn-proxies": ["titaniumnetwork", "titanium-network", "tomphttp", "holyunblocker", "holy-unblocker", "nebulaproxy", "kazwire", "anuraos", "node-unblocker"], "corrosion": ["get$m(", "call$m(", "set$m(", "corrosion.window", "corrosion._url", "corrosion.prefix"], "hammerhead": ["hammerhead.utils", "hammerheadstartonce", "hammerhead.settings"], "cloud-browser": ["hyperbeam.com", "neverinstall", "kasmweb", "browserling.com", "novnc", "novnc_canvas", "guacamole-common-js", "guacamole.client"], "stomp": ["stomp.sw.js", "stompserviceworker", "stompproxy", "stompboot", "/stomp/stomp."], "dip": ["__dip", "dip.sw.js", "dip.config.js", "dip.worker.js", "dip.client.js", "dipserviceworker"], "rhodium": ["__rhodium", "rhodium.config.js", "rhodium.sw.js", "rhodiumproxy"], "alloy": ["alloyproxy", "__alloy$", "alloy.config.js", "alloy.sw.js"]};
  const KB_BOOST = 9;                                           // viden fra reglerne: findes en kendt proxy-motor i koden, lægges 9 til proxy-logit (p ~ 1)
  const KB_SNAP_ENGINES = ["ultraviolet", "scramjet", "rammerhead", "dynamic-proxy", "aero", "womginx", "corrosion", "hammerhead", "stomp", "dip", "rhodium", "alloy"];
  // END GENERATED CODE CONSTS
  const CODE_IDENT = /[A-Za-z_$][A-Za-z0-9_$]{3,30}/g;
  const CODE_OBF = /^_0x[0-9a-fA-F]{3,}$/;
  const CODE_CAMEL = /[A-Z]?[a-z]{3,}|[A-Z]{3,}(?![a-z])/g;
  const CODE_LETTERS = /[^A-Za-z]/g;
  // texts: liste af scripttekster (de første ca. 100 kB af hver). -> { n, kb, obf, w: "ord:antal ...", p: "orddel:antal ...", f: "mønster|mønster" }
  function codeTokens(texts) {
    const exact = new Map();
    let total = 0;
    for (const t of texts) {
      total += t.length;
      const m = t.match(CODE_IDENT);
      if (m) for (const x of m) exact.set(x, (exact.get(x) || 0) + 1);
    }
    const w = new Map(), p = new Map();
    let obf = 0;
    for (const [tok, c] of exact) {
      if (CODE_OBF.test(tok)) { obf += c; continue; }
      if (tok.replace(CODE_LETTERS, '').length < 3) continue;
      const lw = tok.toLowerCase();
      if (!CODE_STOP.has(lw)) w.set(lw, (w.get(lw) || 0) + c);
      const cm = tok.match(CODE_CAMEL);
      if (cm && cm.length > 1) for (const x0 of cm) { const x = x0.toLowerCase(); if (!CODE_STOP.has(x)) p.set(x, (p.get(x) || 0) + c); }
    }
    const top = (mp, k) => Array.from(mp.entries()).sort((a, b) => b[1] - a[1]).slice(0, k).map(e => e[0] + ':' + e[1]).join(' ');
    const norm = texts.map(t => t.toLowerCase().split('"').join("'"));
    const fl = CODE_FLAGS.filter(f => norm.some(t => t.indexOf(f) >= 0));
    const eng = Object.keys(CODE_ENGINES).filter(id => CODE_ENGINES[id].some(tok => norm.some(t => t.indexOf(tok) >= 0)));
    return { n: texts.length, kb: Math.floor(total / 1024 + 0.5), obf, w: top(w, CODE_KW), p: top(p, CODE_KP), f: fl.join('|'), e: eng.join('|') };
  }


  // vurderings-træk 'jf' (v4.7-forsøg): relationer mellem det siden hævder og hvor den ligger
  const JF_FARMS = new Set(['vercel.app', 'netlify.app', 'pages.dev', 'github.io', 'gitlab.io', 'web.app', 'firebaseapp.com', 'herokuapp.com', 'onrender.com', 'glitch.me', 'repl.co', 'replit.dev', 'replit.app', 'ccwu.cc', 'local-ip.sh', 'ipv64.net', 'fwh.is', 'codehs.me', 'lovestoblog.com', '000webhostapp.com', 'wixsite.com', 'weebly.com', 'blogspot.com', 'workers.dev', 'deno.dev', 'surge.sh', 'w3spaces.com', 'neocities.org', 'infinityfreeapp.com', 'epizy.com', 'rf.gd', '42web.io', 'free.nf', 'x10.mx', 'zapier.app', 'framer.app', 'framer.website', 'webflow.io', 'carrd.co', 'mystrikingly.com', 'wordpress.com', 'amazonaws.com', 'cloudfront.net', 'azurewebsites.net', 'azurestaticapps.net', 'trycloudflare.com', 'ngrok.io', 'ngrok-free.app', 'loca.lt', 'myftp.org', 'duckdns.org', 'no-ip.org', 'ddns.net', 'serveo.net']);
  const JF_CHEAP_TLD = new Set(['sbs', 'xyz', 'top', 'click', 'site', 'online', 'store', 'shop', 'icu', 'cyou', 'buzz', 'rest', 'quest', 'cfd', 'monster', 'website', 'space', 'live', 'pw', 'tk', 'ml', 'ga', 'cf', 'gq', 'lat', 'lol', 'fun', 'cam', 'bond', 'digital']);
  const JF_CDN = ['jsdelivr.net', 'esm.sh', 'statically.io', 'githack.com', 'unpkg.com', 'jsd.onmicrosoft.cn', 'githubusercontent.com'];
  const JF_EDU_SLD = new Set(['ac', 'edu', 'k12', 'sch', 'school']);
  const JF_EDU_TLD = new Set(['edu', 'school', 'sch', 'academy']);
  // [id, regulært udtryk for titel/overskrift, [stykker der skal stå i værtsnavnet hvis siden er ægte]]
  const JF_BRANDS = [
    ['ixl', /\bixl\b/, ['ixl']], ['khan', /khan academy/, ['khanacademy']], ['prodigy', /\bprodigy\b/, ['prodigy']], ['quizlet', /\bquizlet\b/, ['quizlet']], ['kahoot', /\bkahoot\b/, ['kahoot']],
    ['blooket', /\bblooket\b/, ['blooket']], ['gimkit', /\bgimkit\b/, ['gimkit']], ['duolingo', /\bduolingo\b/, ['duolingo']], ['classlink', /\bclasslink\b/, ['classlink']],
    ['schoology', /\bschoology\b/, ['schoology']], ['gclass', /google classroom/, ['google', 'classroom']], ['desmos', /\bdesmos\b/, ['desmos']], ['edpuzzle', /\bedpuzzle\b/, ['edpuzzle']],
    ['seesaw', /\bseesaw\b/, ['seesaw']], ['nearpod', /\bnearpod\b/, ['nearpod']], ['brainly', /\bbrainly\b/, ['brainly']], ['coolmath', /cool ?math/, ['coolmath']],
    ['mathplayground', /math playground/, ['mathplayground']], ['abcya', /\babcya\b/, ['abcya']], ['typingclub', /typing ?club/, ['typingclub']], ['nitrotype', /nitro ?type/, ['nitrotype']],
    ['iready', /i-?ready/, ['iready', 'i-ready', 'curriculumassociates']], ['zearn', /\bzearn\b/, ['zearn']], ['newsela', /\bnewsela\b/, ['newsela']], ['turnitin', /\bturnitin\b/, ['turnitin']],
    ['chegg', /\bchegg\b/, ['chegg']], ['coursehero', /course ?hero/, ['coursehero']], ['wolfram', /wolfram ?alpha/, ['wolframalpha']], ['symbolab', /\bsymbolab\b/, ['symbolab']],
    ['photomath', /\bphotomath\b/, ['photomath']], ['mathway', /\bmathway\b/, ['mathway']], ['powerschool', /\bpowerschool\b/, ['powerschool']], ['infinitecampus', /infinite campus/, ['infinitecampus']],
    ['skyward', /\bskyward\b/, ['skyward']], ['naviance', /\bnaviance\b/, ['naviance']], ['mcgraw', /mcgraw[- ]hill/, ['mheducation', 'mcgraw']], ['pearson', /\bpearson\b/, ['pearson']],
    ['savvas', /\bsavvas\b/, ['savvas']], ['edgenuity', /\bedgenuity\b/, ['edgenuity']], ['apex', /apex learning/, ['apexlearning']], ['wikipedia', /\bwikipedia\b/, ['wikipedia', 'wikimedia']],
    ['youtube', /\byoutube\b/, ['youtube', 'youtu.be']], ['roblox', /\broblox\b/, ['roblox']], ['minecraft', /\bminecraft\b/, ['minecraft', 'mojang']], ['msoffice', /(office 365|microsoft 365|onedrive|sharepoint|microsoft teams)/, ['microsoft', 'office', 'live.com', 'sharepoint', 'onedrive']],
    ['gdrive', /(google drive|google docs|google slides|google sheets|gmail)/, ['google', 'gmail']], ['canvaslms', /canvas (lms|login|by instructure)|instructure/, ['instructure', 'canvas']],
    ['aula', /\baula\b/, ['aula']], ['unilogin', /uni[- ]?login/, ['unilogin', 'uni-login', 'stil']], ['meebook', /\bmeebook\b/, ['meebook']], ['minuddannelse', /min ?uddannelse/, ['minuddannelse']],
    ['matematikfessor', /matematikfessor/, ['matematikfessor']], ['gyldendal', /\bgyldendal\b/, ['gyldendal']], ['clever', /clever (portal|login|sign)/, ['clever']],
    ['coursera', /\bcoursera\b/, ['coursera']], ['edx', /\bedx\b/, ['edx']], ['udemy', /\budemy\b/, ['udemy']], ['classdojo', /class ?dojo/, ['classdojo']]
  ];
  const JF_STOP = new Set(['the', 'and', 'for', 'with', 'home', 'welcome', 'online', 'free', 'page', 'index', 'login', 'sign', 'from', 'your', 'our', 'you', 'all', 'new', 'about', 'portal', 'official', 'site', 'website', 'main']);
  function jfTokens(snap, host, labels, rn, nLab, tw) {
    const out = [];
    const c = snap.c || {};
    const hasCat = (toks, cats) => { for (const t of toks) { const cs = LEX.get(t); if (cs) for (const x of cs) if (cats.indexOf(x) >= 0) return true; } return false; };
    const EDU = ['learn', 'school'];
    const hostWords = labels.slice(0, Math.max(0, nLab)).join(' ').split(/[.\-_\d ]+/).filter(x => x.length >= 2);
    const tld = labels.length ? labels[labels.length - 1] : '', sld = labels.length > 1 ? labels[labels.length - 2] : '';
    const eduT = hasCat(tw, EDU), eduH = hasCat(hostWords, EDU), eduTLD = JF_EDU_TLD.has(tld) || (labels.length > 2 && JF_EDU_SLD.has(sld));
    const heads = [].concat(...(snap.h || []).map(words));
    const eduHd = hasCat(heads, EDU);
    const nA = c.a | 0, tl = c.textLen | 0;
    const nolinks = nA <= 3, fewlinks = nA <= 10, spa = tl <= 1200 && nA <= 6 && ((c.button | 0) >= 2 || (c.script | 0) >= 4);
    const ifr = (c.iframe | 0) >= 1, urlin = (c.inputUrl | 0) >= 1;
    const s0 = (labels.length >= 3 ? labels[0] : rn) || '';
    const nd = (s0.match(/\d/g) || []).length, nv = (s0.match(/[aeiouy]/g) || []).length;
    const odd = (s0.length >= 7 && nd >= 3) || (s0.length >= 9 && nv / s0.length < 0.2) || /^[0-9a-f]{8,}$/.test(s0);
    const deep = labels.length >= 4;
    const reg3 = labels.length > 2 && MULTI.has(sld) && tld.length === 2 ? labels.slice(-3).join('.') : labels.slice(-2).join('.');
    const farm = JF_FARMS.has(reg3);
    const cheap = JF_CHEAP_TLD.has(tld);
    const hostFull = host.replace(/\./g, '');
    // mærke i titel/overskrifter, men ikke i værtsnavnet
    const tl2 = (String(snap.title || '') + ' ' + (snap.h || []).slice(0, 3).join(' ')).toLowerCase();
    let bm = false, bo = false;
    for (const b of JF_BRANDS) {
      if (!b[1].test(tl2)) continue;
      if (b[2].some(d => hostFull.indexOf(d.replace(/\./g, '')) >= 0)) bo = true; else { bm = true; out.push('bm:' + b[0]); }
    }
    // titlens ord i overskrifter/tekst (en side der hævder noget andet end den indeholder, har lav værdi)
    const tws = new Set(tw.filter(w => w.length >= 4 && !JF_STOP.has(w) && !DIGITS.test(w)));
    let ov = 0;
    if (tws.size) {
      const body = new Set(heads.concat(words(String(snap.text || '').slice(0, 600))));
      for (const w of tws) if (body.has(w)) ov++;
    }
    const tov = !tws.size ? 'n' : ov === 0 ? '0' : (ov / Math.min(tws.size, 6) < 0.5 ? '1' : '2');
    let thov = 'n';
    if (tws.size) { thov = '0'; for (const w of tws) if (hostFull.indexOf(w.slice(0, Math.min(w.length, 6))) >= 0) { thov = '1'; break; } }
    const gen2 = /^[a-z]{3,12}-[a-z]{3,12}\d{1,3}$/.test(labels.length >= 3 ? labels[0] : '');
    const decoytool = ifr && /(converter|generator|picker|calculator|editor|formatter|countdown|timer|checker|tester|compressor|minifier|encoder|decoder|resizer|cropper)/.test(String(snap.title || '').toLowerCase()) && tl <= 1200;
    const A = (k, cond) => { if (cond) out.push(k); };
    A('gen2', gen2); A('decoytool', decoytool); A('x:gen2&ifr', gen2 && ifr); A('x:decoytool&farmish', decoytool && (gen2 || farm || odd || cheap));
    A('eduT', eduT); A('eduH', eduH); A('eduTLD', eduTLD); A('eduHd', eduHd);
    A('nolinks', nolinks); A('fewlinks', fewlinks); A('spa', spa); A('ifr', ifr); A('urlin', urlin);
    A('oddhost', odd); A('deephost', deep); A('cheaptld', cheap); A('farm', farm); if (farm) out.push('farm:' + reg3);
    A('bm', bm); A('bo', bo); out.push('tov:' + tov); out.push('thov:' + thov);
    const eduNotHost = eduT && !eduH && !eduTLD;
    A('x:eduT-notH', eduNotHost);
    if (eduNotHost) { A('x:eduT-notH&spa', spa); A('x:eduT-notH&ifr', ifr); A('x:eduT-notH&urlin', urlin); A('x:eduT-notH&bm', bm); A('x:eduT-notH&tov0', tov === '0'); A('x:eduT-notH&odd', odd); A('x:eduT-notH&farm', farm); A('x:eduT-notH&nolinks', nolinks); A('x:eduT-notH&thov0', thov === '0'); }
    A('x:bm&tov0', bm && tov === '0'); A('x:spa&ifr', spa && ifr); A('x:spa&nolinks&farm', spa && nolinks && farm); A('x:eduT&eduH&bo', eduT && (eduH || eduTLD) && bo);
    // jf2 (runde 3): dække-/lokkesider, porte og skaller
    const l0 = nLab >= 2 ? labels[0] : '';                 // kun ægte underdomæner (ikke selve det registrerede navn, fx navn-ord24.com.pl)
    const genAny = /^[a-z]{3,12}-[a-z]{3,12}\d{1,3}$/.test(l0) || /^[a-z]{3,12}-[a-z]{3,12}-\d{1,3}$/.test(l0) || /^[a-z]{3,12}-(?=[0-9a-f]*\d)[0-9a-f]{8,12}$/.test(l0);
    const gen3 = !farm && /^[a-z]{3,12}-[a-z]{3,12}-\d{1,3}$/.test(l0);
    const genhex = !farm && /^[a-z]{3,12}-(?=[0-9a-f]*\d)[0-9a-f]{8,12}$/.test(l0);
    const genn = !farm && /^(?!www\d)[a-z]{3,6}\d{1,3}$/.test(l0);
    const gen = genAny && !farm;                           // genereret navn på EGET domæne; på gratis hosting vælger brugeren selv navnet (anna-jensen12.github.io): kun 'genfarm', ingen krydsninger
    const regOf = (h) => { const p = String(h || '').toLowerCase().replace(/^www\./, '').split('.'); return p.length > 2 && MULTI.has(p[p.length - 2]) && p[p.length - 1].length === 2 ? p.slice(-3).join('.') : p.slice(-2).join('.'); };
    let canonx = false;
    for (const h of (snap.hl || [])) { const s = String(h); if (s.indexOf('canonical|') === 0) { const ch = s.slice(10).split('/')[0]; if (ch && ch.indexOf('.') > 0 && regOf(ch) !== regOf(host)) canonx = true; } }
    const txt = String(snap.text || '') + ' ' + String(snap.tail || '');
    const fake555 = /\b555[-.\s]01\d\d\b/.test(txt);
    const lk = snap.links || [];
    let dead = 0; for (const l of lk) if (!(l && l[1])) dead++;
    const anchornav = lk.length >= 5 && dead / lk.length >= 0.8;
    const stat = (c.script | 0) <= 1 && tl >= 600 && !(c.form | 0) && !(c.iframe | 0);
    const svgdoc = /\.svg$/.test(String(snap.path || '').toLowerCase());
    const cdn = JF_CDN.some(d => host === d || host.endsWith('.' + d));
    const low = txt.toLowerCase();
    const gate = tl <= 400 && /(verify to continue|i'?m not a robot|verify you are human|human verification|access code|enter (the )?(password|passcode|code)|unlock)/.test(low);
    const loader = tl <= 200 && /(loading files|connecting…|connecting\.\.\.|loading\.\.\.)/.test(low);
    A('gen3', gen3); A('genhex', genhex); A('genn', genn); A('gen', gen); A('genfarm', genAny && farm);
    A('canonx', canonx); A('fake555', fake555); A('anchornav', anchornav); A('static', stat); A('svgdoc', svgdoc); A('cdn', cdn); A('gate', gate); A('loader', loader);
    A('x:gen&static', gen && stat); A('x:gen&cheap', gen && cheap); A('x:gen&thov0', gen && thov === '0'); A('x:gen&eduT', gen && eduT); A('x:gen&nolinks', gen && nolinks);
    A('x:genn&static', genn && stat); A('x:genn&cheap', genn && cheap);
    A('x:svgdoc&ifr', svgdoc && ifr); A('x:cdn&ifr', cdn && ifr); A('x:cdn&notext', cdn && tl <= 100);
    A('x:gate&canonx', gate && canonx); A('x:gate&eduT', gate && eduT); A('x:loader&eduT', loader && eduT); A('x:loader&bm', loader && bm);
    A('x:fake555&static', fake555 && stat); A('x:fake555&anchornav', fake555 && anchornav);
    A('x:canonx&eduT', canonx && eduT); A('x:canonx&spa', canonx && spa); A('x:canonx&cheap', canonx && cheap);
    A('x:static&cheap', stat && cheap); A('x:static&farm', stat && farm); A('x:anchornav&static', anchornav && stat); A('x:static&thov0', stat && thov === '0');
    return out;
  }

  // træk
  function featurize(snap, D, wantNames, opts) {
    snap = snap || {};
    const useExtra = (opts && typeof opts.useExtra === 'boolean') ? opts.useExtra : true;
    const g = {};                                  // gruppe -> Map(token -> tf)
    for (const k of GROUPS) g[k] = new Map();
    const add = (grp, tok) => { const m = g[grp]; m.set(tok, (m.get(tok) || 0) + 1); };
    const addAll = (grp, toks) => { for (const t of toks) add(grp, t); };
    const kb = [];                                  // kendte proxy-motorer fundet i koden (viden fra reglerne; ikke et hash'et træk)
    const addCountsG = (grp, str) => {
      for (const e of String(str || '').split(' ')) {
        if (!e) continue;
        const k = e.lastIndexOf(':');
        if (k <= 0) continue;
        const mp = g[grp], tok = e.slice(0, k);
        mp.set(tok, (mp.get(tok) || 0) + (parseInt(e.slice(k + 1), 10) || 1));
      }
    };

    // vært
    const host = String(snap.host || '').toLowerCase().replace(/^www\./, '');
    const labels = host.split('.').filter(Boolean);
    // delene af navnet (ikke selve endelsen .com/.dk og ikke co/com-led i co.uk): de afspejler kun hvilke sider vi har set
    const nLab = labels.length - ((labels.length > 2 && MULTI.has(labels[labels.length - 2]) && labels[labels.length - 1].length === 2) ? 2 : 1);
    for (let i = 0; i < nLab; i++) {
      add('host', 'L:' + labels[i]);
      for (const s of labels[i].split(/[-_\d]+/)) if (s.length >= 2) add('host', 'S:' + s);
    }
    if (labels.length && GAME_TLDS.has(labels[labels.length - 1])) add('host', 'T:' + labels[labels.length - 1]);   // kun spil-agtige endelser (ikke .dk/.com: de afspejler bare hvilke sider vi har set)
    const rn = regName(host);
    if (rn) {
      const padded = '^' + rn + '$';
      for (let n = 3; n <= 5; n++) for (let i = 0; i + n <= padded.length; i++) add('host', 'G:' + padded.substr(i, n));
    }
    // sti
    const segs = String(snap.path || '').split('/').filter(Boolean);
    add('path', 'depth:' + Math.min(segs.length, 4));
    for (const sg of segs.slice(0, 6)) for (const w of words(sg.replace(/[-_.]+/g, ' '))) add('path', w);
    // titel, beskrivelse, nøgleord, og
    const tw = words(snap.title);
    addAll('title', tw); addAll('title', bigrams(tw));
    const dw = words(snap.desc);
    addAll('desc', dw); addAll('desc', bigrams(dw));
    addAll('kw', words(snap.kw));
    addAll('og', words(snap.og));
    for (const h of (snap.h || [])) { const hw = words(h); addAll('head', hw); addAll('head', bigrams(hw)); }
    // flersprogede nøgleord: titel, beskrivelse+nøgleord, overskrifter, vært, begyndelsen af teksten
    lexHits(tw, 't', add);
    lexHits(dw.concat(words(snap.kw)), 'd', add);
    lexHits([].concat(...(snap.h || []).map(words)), 'h', add);
    lexHits(host.split(/[.\-_\d]+/).filter(x => x.length >= 2), 'u', add);
    // brødtekst
    const bw = words(snap.text);
    lexHits(bw.slice(0, 120), 'b', add);
    addAll('body', bw); addAll('body2', bigrams(bw));
    addAll('tail', words(snap.tail));
    // links
    const links = snap.links || [];
    for (const l of links) {
      addAll('anchor', words(l[0]));
      const href = String(l[1] || '');
      if (!href) continue;
      const hp = splitHostPath(href);
      if (hp[0]) add('href', 'X:' + hp[0]);
      addAll('href', words(hp[1].replace(/[-_.\/]+/g, ' ')));
    }
    lexHits([].concat(...links.slice(0, 60).map(l => words(l[0]))), 'a', add);
    // scripts / inline-kode / iframes
    for (const s of (snap.scripts || [])) {
      const hp = splitHostPath(s);
      if (hp[0]) add('script', 'H:' + hp[0]);
      addAll('script', words(hp[1].replace(/[-_.\/]+/g, ' ')));
    }
    for (const t of String(snap.inl || '').split(' ')) {
      if (!t) continue;
      add('inline', t.toLowerCase());
      for (const p of camelParts(t)) add('inline', 'c:' + p);
    }
    // kode fra sidens scripts (kun hvis udvidelsen/crawleren har kunnet hente dem)
    const cd = snap.code;
    if (cd) {
      const addCounts = (grp, str) => {
        for (const e of String(str || '').split(' ')) {
          if (!e) continue;
          const k = e.lastIndexOf(':');
          if (k <= 0) continue;
          const mp = g[grp], tok = e.slice(0, k);
          mp.set(tok, (mp.get(tok) || 0) + (parseInt(e.slice(k + 1), 10) || 1));
        }
      };
      addCounts('code', cd.w); addCounts('codep', cd.p);
      if (cd.e) for (const id of String(cd.e).split('|')) if (id) kb.push(id);
      for (const f of String(cd.f || '').split('|')) if (f) add('codef', f);
      add('count', 'codeN=' + Math.min(cd.n | 0, 8));
      add('count', 'codeKB=' + ((cd.kb | 0) > 0 ? Math.min(10, Math.floor(Math.log2(cd.kb))) : 0));
      add('count', 'codeObf=' + bucket(cd.obf));
    }
    for (const s of (snap.ifr || [])) {
      const hp = splitHostPath(s);
      if (hp[0]) add('iframe', 'H:' + hp[0]); else add('iframe', 'local');
      addAll('iframe', words(hp[1].replace(/[-_.\/]+/g, ' ')));
    }
    {   // kode-leksikon over script-adresser, inline-identifikatorer, iframe-adresser og linkadresser
      const ct = [];
      for (const s of (snap.scripts || [])) { const hp = splitHostPath(s); ct.push(...words(hp[0].replace(/\./g, ' ')), ...words(hp[1].replace(/[-_.\/]+/g, ' '))); }
      for (const t of String(snap.inl || '').split(' ')) { if (!t) continue; ct.push(t.toLowerCase(), ...camelParts(t)); }
      for (const s of (snap.ifr || [])) { const hp = splitHostPath(s); ct.push(...words(hp[0].replace(/\./g, ' ')), ...words(hp[1].replace(/[-_.\/]+/g, ' '))); }
      lexcHits(ct, add);
    }
    // model 5: det der ligger i siden uden at være tekst (klassenavne, data-attributter, tekster i aria-label/alt/title, billed-/videoadresser, <link>-linjer i hovedet)
    if (snap.cls) {
      addCountsG('cls', snap.cls);
      const seenW = new Set(), cw = [];
      for (const e of String(snap.cls).split(' ')) {
        const k = e.lastIndexOf(':');
        if (k <= 0) continue;
        const c = parseInt(e.slice(k + 1), 10) || 1;
        for (const w of e.slice(0, k).split(/[-_]+/)) if (w.length >= 3) { g.clsw.set(w, (g.clsw.get(w) || 0) + c); if (!seenW.has(w)) { seenW.add(w); cw.push(w); } }
      }
      lexHits(cw.slice(0, 150), 'k', add);
    }
    if (snap.dat) {                                  // data-navne: kun som ord der kendes (kategorier), så modellen ikke lærer enkelte sider udenad
      const dw = [], seenD = new Set();
      let nd = 0;
      for (const e of String(snap.dat).split(' ')) {
        const k = e.lastIndexOf(':');
        if (k <= 0) continue;
        nd++;
        for (const w of e.slice(0, k).split(/[-_=]+/)) if (w.length >= 3 && !seenD.has(w)) { seenD.add(w); dw.push(w); }
      }
      lexHits(dw.slice(0, 120), 'q', add);
      add('count', 'dat=' + bucket(nd));
    }
    {
      const mw = [];
      for (const s of (snap.med || [])) {
        const hp = splitHostPath(s);
        add('media', hp[0] ? 'H:' + hp[0] : 'local');
        const ws = words(hp[1].replace(/[-_.\/]+/g, ' '));
        addAll('media', ws); for (const w of ws) mw.push(w);
        const mx = /\.([a-z0-9]{2,5})$/.exec(hp[1]);
        if (mx) add('media', 'ext:' + mx[1]);
      }
      lexHits(mw.slice(0, 120), 'm', add);
      add('count', 'med=' + bucket((snap.med || []).length));
    }
    {
      const aw = [];
      for (const t of (snap.att || [])) { const w = words(t); addAll('attr', w); addAll('attr', bigrams(w)); for (const x of w) aw.push(x); }
      lexHits(aw.slice(0, 120), 'x', add);
      add('count', 'att=' + bucket((snap.att || []).length));
    }
    {
      let nAlt = 0, nPre = 0;
      const hw = [];
      for (const e of (snap.hl || [])) {
        const k = e.indexOf('|'), rel = e.slice(0, k), u = e.slice(k + 1), r0 = rel.split(':')[0];
        if (r0 === 'alternate') nAlt++; else if (r0 === 'preconnect' || r0 === 'dns-prefetch') nPre++;
        const hp = splitHostPath(u);
        if (hp[0]) for (const w of hp[0].split(/[.\-]+/)) if (w.length >= 3) { hw.push(w); const w2 = w.replace(/\d+/g, ''); if (w2.length >= 3 && w2 !== w) hw.push(w2); }
      }
      lexHits(hw.slice(0, 80), 'y', add);
      add('count', 'alt=' + bucket(nAlt)); add('count', 'pre=' + bucket(nPre));
    }

    // formularer og inputfelter
    for (const f of (snap.forms || [])) {
      const act = String(f[0] || '');
      addAll('form', words(act.replace(/[-_.\/]+/g, ' ')));
      addAll('form', words(f[1]));
    }
    for (const t of (snap.inputs || [])) addAll('form', words(t));
    // tællere
    const c = snap.c || {};
    for (const k of ['canvas', 'iframe', 'form', 'inputText', 'inputUrl', 'button', 'a', 'img', 'script', 'video', 'audio', 'p', 'article', 'time', 'h1']) add('count', k + '=' + bucket(c[k]));
    const tl = c.textLen | 0;
    add('count', 'textLen=' + (tl <= 0 ? 0 : Math.min(17, Math.floor(Math.log2(tl)))));

    const jfList = jfTokens(snap, host, labels, rn, nLab, tw);
    for (const tok of jfList) add('jf', tok);          // vurderings-træk (v4.7)
    if (useExtra) {
      if (Array.isArray(snap.eng)) for (const tok of snap.eng) if (tok) add('eng', String(tok));   // live motor-/adfærdssignaler (kun hvis modellen er trænet med use_extra)
      if ((c.shadow | 0) > 0) add('dom2', 'shadow=' + bucket(c.shadow));
      const cf = Number(c.canvasFrac) || 0;
      if (cf > 0) add('dom2', 'canvasFrac=' + (cf < 100 ? 'tiny' : cf < 250 ? 'sm' : cf < 600 ? 'md' : 'lg'));
      const li = c.largeIf === true ? 1 : (c.largeIf | 0);
      if (li > 0) add('dom2', 'largeIf=' + bucket(li));
      const btns = Array.isArray(snap.btns) ? snap.btns : (typeof snap.btns === 'string' && snap.btns ? [snap.btns] : null);
      if (btns && btns.length) {
        const btw = [];
        for (const t of btns) { const w = words(t); addAll('btns', w); addAll('btns', bigrams(w)); for (const x of w) btw.push(x); }
        if (btw.length) lexHits(btw.slice(0, 80), 'n', add);
      }
      const obf = snap.obf;
      if (obf) {
        if (typeof obf === 'number') {
          if ((obf | 0) > 0) add('obf', 'obf=' + bucket(obf));
        } else if (typeof obf === 'string') {
          for (const k of obf.split(/[\s,|]+/)) if (k) add('obf', k);
        } else if (Array.isArray(obf)) {
          for (const k of obf) if (k) add('obf', String(k));
        } else if (typeof obf === 'object') {
          for (const k of Object.keys(obf)) {
            const v = obf[k];
            const cnt = Array.isArray(v) ? v.length : (v === true ? 1 : (v | 0));
            if (cnt > 0) add('obf', k + '=' + bucket(cnt));
          }
        }
      }
    }

    // vægt: 1+ln(tf), normaliseret pr. gruppe (så titel/vært/struktur vejer lige så meget som en lang tekst)
    const mask = D - 1;
    const acc = new Map(), accTxt = new Map(), accCode = new Map();
    const names = wantNames ? new Map() : null;
    for (const grp of GROUPS) {
      let ent = Array.from(g[grp].entries());
      if (!ent.length) continue;
      const cap = CAP[grp];
      if (ent.length > cap) {
        ent = ent.map((e, i) => [e[0], e[1], i]).sort((a, b) => (b[1] - a[1]) || (a[2] - b[2])).slice(0, cap);
      }
      let ss = 0;
      const vals = ent.map(e => { const v = 1 + Math.log(e[1]); ss += v * v; return v; });
      const inv = 1 / Math.sqrt(ss);
      const tgt = CODE_GROUPS.has(grp) ? accCode : accTxt;
      for (let i = 0; i < ent.length; i++) {
        const key = grp + '\u0001' + ent[i][0];
        const idx = fnv(key) & mask;
        const w = vals[i] * inv * (GSCALE[grp] || 1);
        acc.set(idx, (acc.get(idx) || 0) + w);
        tgt.set(idx, (tgt.get(idx) || 0) + w);
        if (names) names.set(idx, grp + ':' + ent[i][0]);
      }
    }
    const toTyped = mp => {
      const n = mp.size, idx = new Int32Array(n), val = new Float32Array(n);
      let j = 0;
      for (const [k, v] of mp) { idx[j] = k; val[j] = v; j++; }
      return [idx, val];
    };
    const [idx, val] = toTyped(acc);
    const [tidx, tval] = toTyped(accTxt);
    const [cidx, cval] = toTyped(accCode);
    {                                               // reglernes sikre proxy-motorer (fx uv.bundle.js, __uv$config) i sidens HTML, selv hvis scriptsene ikke kan læses
      const hay = [(snap.scripts || []).join(' '), String(snap.inl || ''), (snap.ifr || []).join(' '), String(snap.cls || '')].join(' ').toLowerCase();
      for (const id of KB_SNAP_ENGINES) if (CODE_ENGINES[id] && kb.indexOf(id) < 0 && CODE_ENGINES[id].some(t => hay.indexOf(t) >= 0)) kb.push(id);
    }
    return { idx, val, tidx, tval, cidx, cval, names, kb, jf: jfList };
  }

  const isPow2 = x => Number.isInteger(x) && x >= 2 && (x & (x - 1)) === 0;
  // model-fil:  'NSAI' + uint32 headerlængde + header-JSON + K*D int8 (+ valgfrit MLP i v2/v3)
  function parseModel(buf) {
    const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    if (u8.length < 8 || String.fromCharCode(u8[0], u8[1], u8[2], u8[3]) !== 'NSAI') throw new Error('ugyldig modelfil');
    const hl = (u8[4] | (u8[5] << 8) | (u8[6] << 16) | (u8[7] << 24)) >>> 0;
    if (8 + hl > u8.length) throw new Error('ugyldig modelfil: header afkortet');
    const head = JSON.parse(new TextDecoder().decode(u8.subarray(8, 8 + hl)));
    const D = head.D, K = head.K;
    if (!isPow2(D) || !Number.isInteger(K) || K < 1) throw new Error('ugyldig modelfil: D/K');
    if (!Array.isArray(head.classes) || head.classes.length !== K ||
        !Array.isArray(head.bias) || head.bias.length !== K ||
        !Array.isArray(head.scale) || head.scale.length !== K ||
        typeof head.T !== 'number' || !(head.T > 0)) {
      throw new Error('ugyldig modelfil: header-felter');
    }
    const ver = head.version == null ? 1 : head.version;
    if (ver !== 1 && ver !== 2 && ver !== 3) throw new Error('ugyldig modelversion: ' + ver);
    const off = u8.byteOffset + 8 + hl;
    const nW = K * D;
    const out = Object.assign({}, head, { version: ver });
    if (ver <= 2) {
      const H = head.H | 0, D2 = head.D2 | 0;
      const hasMlp = H > 0 && D2 > 0;
      if (hasMlp) {
        if (!isPow2(D2) || D2 >= D ||
            !Array.isArray(head.scale1) || head.scale1.length !== H ||
            !Array.isArray(head.b1) || head.b1.length !== H ||
            !Array.isArray(head.W2) || head.W2.length !== K * H) {
          throw new Error('ugyldig v2 MLP-header');
        }
        if (u8.length < 8 + hl + nW + H * D2) throw new Error('ugyldig modelfil: afkortet v2');
        out.W = new Int8Array(u8.buffer, off, nW);
        out.W1 = new Int8Array(u8.buffer, off + nW, H * D2);
      } else {
        if (u8.length < 8 + hl + nW) throw new Error('ugyldig modelfil: afkortet');
        out.W = new Int8Array(u8.buffer, off, nW);
      }
    } else {
      const H1 = head.H1 | 0, H2 = head.H2 | 0, D2t = head.D2_txt | 0, D2c = head.D2_code | 0;
      if (!Number.isInteger(head.H1) || H1 < 0 ||
          (head.H2 != null && (!Number.isInteger(head.H2) || head.H2 < 0)) ||
          (head.D2_txt != null && (!Number.isInteger(head.D2_txt) || head.D2_txt < 0)) ||
          (head.D2_code != null && (!Number.isInteger(head.D2_code) || head.D2_code < 0))) {
        throw new Error('ugyldig v3 MLP-config');
      }
      let need = nW;
      if (H1 > 0) {
        if (!isPow2(D2t) || D2t >= D) throw new Error('ugyldig v3 D2_txt');
        if (D2c !== 0 && (!isPow2(D2c) || D2c >= D)) throw new Error('ugyldig v3 D2_code');
        if (!Array.isArray(head.scale1_txt) || head.scale1_txt.length !== H1 ||
            !Array.isArray(head.b1) || head.b1.length !== H1) {
          throw new Error('ugyldig v3 lag 1-header');
        }
        if (D2c > 0 && (!Array.isArray(head.scale1_code) || head.scale1_code.length !== H1)) {
          throw new Error('ugyldig v3 scale1_code');
        }
        const Hlast = H2 > 0 ? H2 : H1;
        if (H2 > 0 && (!Array.isArray(head.scale2) || head.scale2.length !== H2 ||
                       !Array.isArray(head.b2_h) || head.b2_h.length !== H2)) {
          throw new Error('ugyldig v3 lag 2-header');
        }
        if (!Array.isArray(head.W_out) || head.W_out.length !== K * Hlast ||
            (head.b_out != null && (!Array.isArray(head.b_out) || head.b_out.length !== K))) {
          throw new Error('ugyldig v3 output-header');
        }
        need += H1 * D2t + H1 * D2c + (H2 > 0 ? H2 * H1 : 0);
      }
      if (u8.length < 8 + hl + need) throw new Error('ugyldig modelfil: afkortet v3');
      out.W = new Int8Array(u8.buffer, off, nW);
      let pos = off + nW;
      if (H1 > 0) {
        out.W1_txt = new Int8Array(u8.buffer, pos, H1 * D2t);
        pos += H1 * D2t;
        if (D2c > 0) {
          out.W1_code = new Int8Array(u8.buffer, pos, H1 * D2c);
          pos += H1 * D2c;
        }
        if (H2 > 0) {
          out.W2_h = new Int8Array(u8.buffer, pos, H2 * H1);
        }
      }
      out.sketchBitsTxt = D2t > 0 ? Math.round(Math.log2(D2t)) : 0;
      out.sketchBitsCode = D2c > 0 ? Math.round(Math.log2(D2c)) : 0;
    }
    return out;
  }
  function logits(model, f) {
    const K = model.K, D = model.D, z = new Float64Array(K);
    for (let c = 0; c < K; c++) {
      let t = 0; const off = c * D;
      for (let j = 0; j < f.idx.length; j++) t += model.W[off + f.idx[j]] * f.val[j];
      z[c] = model.bias[c] + t * model.scale[c];
    }
    const ver = model.version || 1;
    if (ver === 3 && (model.H1 | 0) > 0 && model.W1_txt) {
      const H1 = model.H1 | 0, H2 = model.H2 | 0;
      const D2t = model.D2_txt | 0, D2c = model.D2_code | 0;
      const sT = model.sketchBitsTxt, mT = D2t - 1;
      const useDual = D2c > 0 && !!f.tidx;
      const tidx = useDual ? f.tidx : f.idx;
      const tval = useDual ? f.tval : f.val;
      const accT = new Float64Array(H1);
      for (let j = 0; j < tidx.length; j++) {
        const id = tidx[j], v = ((id >>> sT) & 1) ? -tval[j] : tval[j], b = id & mT;
        for (let h = 0; h < H1; h++) accT[h] += model.W1_txt[h * D2t + b] * v;
      }
      const hasCode = D2c > 0 && !!model.W1_code && !!f.cidx && f.cidx.length > 0;
      let accC = null;
      if (hasCode) {
        const sC = model.sketchBitsCode, mC = D2c - 1;
        accC = new Float64Array(H1);
        for (let j = 0; j < f.cidx.length; j++) {
          const id = f.cidx[j], v = ((id >>> sC) & 1) ? -f.cval[j] : f.cval[j], b = id & mC;
          for (let h = 0; h < H1; h++) accC[h] += model.W1_code[h * D2c + b] * v;
        }
      }
      const a1 = new Float64Array(H1);
      for (let h = 0; h < H1; h++) {
        const pre = model.b1[h] + accT[h] * model.scale1_txt[h] + (hasCode ? accC[h] * model.scale1_code[h] : 0);
        if (pre > 0) a1[h] = pre;
      }
      if (H2 > 0 && model.W2_h) {
        for (let h2 = 0; h2 < H2; h2++) {
          let t = 0; const off2 = h2 * H1;
          for (let h1 = 0; h1 < H1; h1++) t += model.W2_h[off2 + h1] * a1[h1];
          const a2 = model.b2_h[h2] + model.scale2[h2] * t;
          if (a2 > 0) for (let c = 0; c < K; c++) z[c] += model.W_out[c * H2 + h2] * a2;
        }
      } else {
        for (let h1 = 0; h1 < H1; h1++) {
          const a = a1[h1];
          if (a > 0) for (let c = 0; c < K; c++) z[c] += model.W_out[c * H1 + h1] * a;
        }
      }
      if (model.b_out) {
        for (let c = 0; c < K; c++) z[c] += model.b_out[c];
      }
    } else if (ver <= 2 && model.H > 0 && model.W1) {
      // v5.0: kompakt 2-lags residual MLP på CountSketch-foldning af trækkene (D -> D2, H skjulte ReLU-neuroner)
      const H = model.H, D2 = model.D2, mask2 = D2 - 1;
      const acc = new Float64Array(H);
      for (let j = 0; j < f.idx.length; j++) {
        const id = f.idx[j], v = ((id >>> 13) & 1) ? -f.val[j] : f.val[j], b2 = id & mask2;
        for (let h = 0; h < H; h++) acc[h] += model.W1[h * D2 + b2] * v;
      }
      for (let h = 0; h < H; h++) {
        const a = model.b1[h] + acc[h] * model.scale1[h];
        if (a > 0) for (let c = 0; c < K; c++) z[c] += model.W2[c * H + h] * a;
      }
    }
    if (f.kb && f.kb.length) { const pi = model.classes.indexOf('proxy'); if (pi >= 0) z[pi] += KB_BOOST; }       // en kendt proxy-motor i koden = proxy (samme viden som reglerne)
    return z;
  }
  function softmax(z, T) {
    const K = z.length, p = new Float64Array(K);
    let mx = -Infinity; for (let i = 0; i < K; i++) if (z[i] > mx) mx = z[i];
    let s = 0; for (let i = 0; i < K; i++) { p[i] = Math.exp((z[i] - mx) / T); s += p[i]; }
    for (let i = 0; i < K; i++) p[i] /= s;
    return p;
  }
  // -> { p: {klasse: sandsynlighed}, best, z }
  function predict(model, f) {
    const z = logits(model, f), p = softmax(z, model.T || 1);
    const out = {}; let best = 0;
    for (let i = 0; i < model.K; i++) { out[model.classes[i]] = p[i]; if (p[i] > p[best]) best = i; }
    return { p: out, best: model.classes[best], z };
  }
  // de træk der trak mest i retning af klassen `cls`
  function explain(model, f, cls, n) {
    const c = model.classes.indexOf(cls); if (c < 0 || !f.names) return [];
    const D = model.D, off = c * D, sc = model.scale[c], res = [];
    for (let j = 0; j < f.idx.length; j++) {
      const w = model.W[off + f.idx[j]] * sc * f.val[j];
      if (w > 0) res.push([f.names.get(f.idx[j]) || ('#' + f.idx[j]), w]);
    }
    res.sort((a, b) => b[1] - a[1]);
    if (cls === 'proxy' && f.kb && f.kb.length) res.unshift(['kb:' + f.kb.join('+'), KB_BOOST]);
    return res.slice(0, n || 8);
  }

  const api = { VERSION: 1, GROUPS, CODE_GROUPS, CAP, featurize, parseModel, logits, softmax, predict, explain, words, fnv, codeTokens };
  root.NS_AI = api;
  if (typeof module === 'object' && module && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : self);
