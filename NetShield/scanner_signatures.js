// Copyright (c) 2026 Mathias Harald Andersen - All Rights Reserved
// NetShield - Proprietær kode (må frit bruges via Chrome Web Store, men ikke kopieres eller genbruges uden tilladelse)
// Filnavn: 
// Version 4.2
// NS-CANARY-ID: 7b8f-9a2c-7r5e-bf63-8201-THISTED-SHIELD
//
// Rene DATA til den lokale sidescanner (content_analyzer.js). Ingen logik her.
// Alle tokens er små bogstaver og søges som tekststykker i kode / URL'er / globale navne.
//
// Tre slags signaler:
//   DEFINITIVT  - så specifikt at en enkelt forekomst er nok (fx '__uv$config', 'poki-sdk')
//   STÆRKT/SVAGT - tæller med en vægt; flere skal ramme sammen før der blokeres
//   SKOLE       - modvægt der trækker fra spil-score (aldrig fra definitive fund)

const NS_SIG = {

  // Proxy-signaturer (scripts, service workers, inline, globale navne og netværk)
  proxyCode: [
    { id: 'ultraviolet', tokens: ['__uv$config', '__uv$', 'ultraviolet.codec', 'uvserviceworker', 'new ultraviolet(', 'uv.bundle.js', 'uv.sw.js', 'uv.handler.js', 'uv.client.js', '/uv/uv.config'] },
    { id: 'scramjet', tokens: ['$scramjet', '__scramjet', 'scramjetcontroller', 'scramjet.all.js', 'scramjet.wasm', 'scramjet.bundle.js', 'scramjet.config.js', 'scramjet.codecs.js', 'scramjetserviceworker'] },
    { id: 'rammerhead', tokens: ['rammerhead'] },
    { id: 'dynamic-proxy', tokens: ['__dynamic$config', 'dynamic.config.js', 'dynamicserviceworker', 'dynamic.client.js'] },
    { id: 'aero', tokens: ['__aero$config', 'aeroproxy', 'aero.sw.js'] },
    { id: 'womginx', tokens: ['__womginx', 'womginx'] },
    { id: 'stomp', tokens: ['stompboot', 'stomp.sw.js', 'stompserviceworker', 'stompproxy', 'stomp-proxy', '/stomp/stomp.', 'stomp/bootstrapper', '__stomp$'] },
    { id: 'dip', tokens: ['__dip$', 'dip.sw.js', 'dip.config.js', 'dip.worker.js', 'dip.client.js', 'dip.handler.js', 'dip.page.js', 'dipserviceworker', '/dip/dip.'] },
    { id: 'rhodium', tokens: ['__rhodium$', 'rhodium.config.js', 'rhodium.sw.js', 'rhodium.worker.js', 'rhodiumproxy', 'rhodium-proxy'] },
    { id: 'alloy', tokens: ['alloyproxy', 'alloy-proxy', '__alloy$', 'alloy.config.js', 'alloy.sw.js', 'alloy.worker.js'] },
    { id: 'incognito-proxy', tokens: ['incognito-proxy', '/incognito/sw.js', 'incognito.sw.js'] },
    { id: 'bare', tokens: ['x-bare-url', 'x-bare-headers', 'bare-mux', 'baremux', 'baremuxinit', 'baremuxconnection', '@mercuryworkshop/bare-mux', '@tomphttp/bare-client', '/baremux/worker.js', '/baremux/index', '/bare/v1/', '/bare/v2/', '/bare/v3/', '/bare/v4/', 'bare-client', 'bare-server-node', 'baretransport', 'bare-as-module3'] },
    { id: 'wisp', tokens: ['wisp-server', 'wisp-client', 'wisptransport', 'wisp-js', 'wisp.worker.js', '@mercuryworkshop/wisp', 'wispconnection', 'epoxytransport', 'epoxy-transport', 'epoxy.wasm', 'epoxy-tls', 'epoxy_tls', '@mercuryworkshop/epoxy', '/epoxy/index.', 'libcurl-transport', 'libcurl.js', 'libcurl.mjs', 'libcurl.wasm', 'libcurltransport', 'curltransport', '@mercuryworkshop/libcurl', '/wisp/', 'wisp.js'] },
    { id: 'tn-proxies', tokens: ['titaniumnetwork', 'titanium-network', 'tomphttp', 'holyunblocker', 'holy-unblocker', 'nebulaproxy', 'kazwire', 'anuraos', 'node-unblocker'] },
    { id: 'corrosion', tokens: ['get$m(', 'call$m(', 'set$m(', 'corrosion.window', 'corrosion._url', 'corrosion.prefix'] },
    { id: 'hammerhead', tokens: ['hammerhead.utils', 'hammerheadstartonce', 'hammerhead.settings'] },
    { id: 'cloud-browser', tokens: ['//now.gg/', '//parsec.app/', '//boosteroid.com/', '//browser.lol/', '//hyperbeam.com/', '//browserling.com/', '//kasmweb.com/', '@hyperbeam/', 'kasmvnc', 'neverinstall'] }
  ],

  // GENERELLE IDIOMER: rewriting-proxies skal fjerne sikkerhedsheadere og omskrive adresser. Det kan de ikke undgå
  // uanset hvad de hedder, fordi HTTP-headernes navne ikke kan omdøbes. Målt på rigtige proxies (UV, Scramjet, Corrosion,
  // node-unblocker, Rammerhead) mod 30 almindelige biblioteker: proxies har 4-11 af disse headere i samme fil, biblioteker 0-1.
  proxySecurityHeaders: ['x-frame-options', 'content-security-policy', 'set-cookie', 'cross-origin-opener-policy', 'cross-origin-embedder-policy',
    'cross-origin-resource-policy', 'x-content-type-options', 'strict-transport-security', 'permissions-policy', 'x-xss-protection'],
  proxyRewriteIdioms: ['rewriteurl', 'rewritehtml', 'rewritecss', 'rewritejs', 'rewritesrcset', 'rewriteheaders', 'unrewrite', 'proxyurl', 'proxiedurl',
    'realurl', 'real_url', 'encodeurl', 'decodeurl'],
  // "__navn$ord" (fx __uv$config, __dynamic$location): proxy-motorer navngiver deres globale felter sådan
  // Kun felt-ord rigtige proxies bruger (målt på UV: config, cookies, referrer, location, setSource, top, parent, eval, type, storageObj, source, dispatched).
  // Generelle "__ms$mod"/"__dynproto$gbl" (Microsofts analyse) rammer derfor ikke.
  proxyDunderRe: /__[a-z0-9_]{1,16}\$(?:config|cookies?|referrer|location|setsource|top|parent|eval|type|storageobj|source|dispatched|window|document|href|origin|host|wrap|unwrap|call|get|set)\b/g,

  // Globale navne (fundet af proben i sidens egen JS-verden) der kun findes i proxy-motorer
  proxyGlobals: [
    '__uv$config', '__uv', 'Ultraviolet', '__dynamic$config', '__dynamic', '__aero$config', '__aero',
    '__scramjet$config', '$scramjet', '__scramjet', '__womginx', 'BareMux', 'Rammerhead', 'rammerhead',
    'EpoxyTransport', 'CurlTransport', 'BareTransport',
    'StompBoot', '__stomp$config', '__stomp$', '__dip$config', '__rhodium$', '__alloy$', 'LibcurlTransport'
  ],
  proxyStorageKeys: ['bare-mux-path', 'bare-mux-transport', 'rammerhead_session', 'uv-version', 'uv-client-config', '__sv', 'scramjet-config', 'scramjet-wasm', 'interstellar-config', 'wisp-server', 'epoxy-url'],

  // Netværkskald/stier der ser ud som proxy-trafik
  proxyRequestRes: [/\/service\/[^\/?#]{20,}/i, /\/~\/scramjet\//i, /\/scramjet\/[^\/?#]{12,}/i, /\/bare\/v\d/i, /\/wisp\/?(?:$|[?#])/i],
  wsProxyRes: [/\/wisp\/?(?:$|[?#])/i, /\/wisp[-_]server/i, /\/bare\//i, /\/bare-?server/i, /bare-?mux/i, /epoxy/i, /libcurl[-_]?transport/i],
  // Service workers med proxy-navne
  swProxyNameRes: [/(?:^|[\/._-])uv[._-]?(?:sw|worker)/i, /scramjet/i, /dynamic\.(?:sw|worker)/i, /aero\.sw/i, /womginx/i, /rammerhead/i, /bare-?mux/i, /(?:stomp|dip|rhodium|alloy)\.(?:sw|worker)/i, /epoxy[-_]?(?:sw|worker|transport)/i, /libcurl[-_]?(?:sw|worker|transport)/i, /wisp[-_]?(?:sw|worker|client)/i, /incognito[-_.]sw/i],

  // Tekst på siden (svage, tæller 2 point hver)
  proxyKeywordsText: ['web proxy', 'anonymous browsing', 'unblock websites', 'unblock any website', 'unblock sites', 'browse freely', 'proxy browser', 'proxy service', 'unblocked proxy', 'web unblocker', 'school proxy', 'hide your ip', 'internet freedom', 'censorship circumvention', 'access blocked sites', 'bare server', 'wisp server'],
  proxyTitleStrong: ['unblock', 'anuraos', 'selenite', 'rammerhead', 'holy unblocker', 'hypertabs', 'gust proxy', 'kazwire', 'scramjet', 'ultraviolet proxy', 'incognito proxy', 'alloy proxy', 'rhodium proxy', 'croxyproxy', 'blockaway'],
  // Hverdagsord (astronomi/rumfart) giver kun 1 point
  proxyTitleWeak: ['nebula', 'meteor', 'shuttle', 'interstellar', 'wisp', 'surfshark'],
  corsProxyTokens: ['corsproxy', 'allorigins', 'cors-anywhere', 'thingproxy', 'codetabs.com/v1/proxy'],

  // Cloud-browser / remote desktop
  cloudCode: ['novnc_canvas', 'novnc/core/rfb', '@novnc/novnc', 'guacamole-common-js', 'guacamole.client', 'guacamole.websockettunnel', 'guacamole.httptunnel'],
  cloudStrong: ['virtual browser', 'cloud browser', 'browser in browser', 'disposable browser', 'isolated browser'],
  cloudWeak: ['browser session', 'isolated environment', 'remote desktop', 'cloud gaming', 'vnc client', 'guacamole client'],

  // Chat-sider (omegle-lignende)
  chatTitle: ['uhmegle', 'umingle', 'omoggle', 'omegle', 'chat with strangers', 'random video chat', 'chat random'],
  chatText: ['chat with strangers', 'random video', 'interest matching', 'start chatting on umingle', 'omoggle does not sell, store, or use your face', 'mediapipe face landmarker', 'anti-abuse and age acknowledgment', 'omoggle session gate'],

  // Forklædning: faneblad der udgiver sig for at være skolens systemer (cloaking)
  cloakTitleRe: /^(?:google classroom|classroom|google docs|google slides|google drive|google sites|google forms|mine klasser|aula|lectio|unilogin|microsoft teams|schoology)(?:\s*[-|–]\s*.*)?$/i,
  cloakFaviconRe: /(?:gstatic\.com\/classroom|ssl\.gstatic\.com\/docs|classroom\.google|docs\.google\.com\/favicon|drive\.google\.com\/favicon|lectio\.dk|aula\.dk)/i,

  // Sidens egen adresse indeholder en anden webadresse (server-side proxies som node-unblocker og Rammerhead)
  urlInPathRe: /\/(?:https?:\/\/|https?%3a%2f%2f)[^\/]+/i,
  urlInPathB64Re: /\/(?:aHR0cHM6Ly|aHR0cDovL)[A-Za-z0-9+\/=_-]{6,}/,
  // Legitime tjenester der bruger adresse-i-adressen (arkiver, AMP, læse-tjenester)
  urlInPathOkHostRe: /(?:^|\.)(?:archive\.org|archive\.ph|archive\.is|archive\.today|ampproject\.org|jina\.ai|webcache\.googleusercontent\.com)$/,

  // VPN-leverandørers salgssider: titlen siger VPN OG siden bruger salgssprog. Kræver mindst 4 forskellige udtryk og mindst ét købs-/prøve-udtryk,
  // så en it-lærers artikel om VPN-teknik (ingen priser/prøver) ikke rammes.
  vpnVendorTerms: ['money-back', 'money back', 'no-logs', 'no logs', 'zero-logs', 'kill switch', 'servers in', 'server locations', 'countries', 'simultaneous', 'free trial', '30-day',
    '7-day', 'get started', 'download for', 'download the app', 'buy now', 'per month', '/mo', 'wireguard', 'openvpn', 'split tunneling', 'streaming', 'netflix', 'unblock', 'bypass',
    'encrypt', 'lifetime', 'subscription', 'sign up'],
  vpnCommerceTerms: ['money-back', 'money back', 'free trial', '30-day', '7-day', 'buy now', 'per month', '/mo', 'get started', 'download for', 'download the app', 'subscription', 'sign up'],

  // Felter hvor man taster en webadresse
  urlInputRe: /\b(?:url|website|web address|webadresse|hjemmeside|address|adresse|link)\b|search (?:google )?or (?:type|enter)|enter (?:a )?(?:url|website|address)|search the web|^\s*(?:https?:\/\/|www\.)/i,
  urlButtonRe: /^(?:go|browse|surf|start|connect|unblock|visit|besøg|gå|åbn|open)$/i,
  proxyInputIdRe: /(?:^|[-_])uv[-_]|proxy|url-input/i,

  // Spil-signaturer
  // DEFINITIVT: spilportaler og -SDK'er. Ligger aldrig på en skoleside.
  gamePortalTokens: [
    'poki-sdk', 'pokisdk', 'game-cdn.poki.com', 'sdk.crazygames.com', 'crazygames-sdk', 'gdsdk',
    'sdk.gamemonetize', 'gamepix.js', 'bridge.playgama', 'yandex.ru/games/sdk', 'kongregate.com/javascripts',
    'kongregateapi', 'play.famobi.com', 'html5.gamedistribution'
  ],
  // v4.6.3: RENE domænenavne er kun svage tegn, når de står i sidens kode: samtykke- og annoncescripts (fx Mediavine) har lister over annoncepartnere, der nævner gamedistribution.com
  // (neurosciencenews.com blev blokeret). Definitivt kun når domænet står i adresserne på det der faktisk indlæses (filnavne/ressourcer) eller i en iframes srcdoc; iframe-værten tjekkes desuden af gamePortalHostRe.
  gamePortalDomainTokens: ['gamedistribution.com', 'gamemonetize.com', 'gamepix.com', 'playgama.com', 'newgrounds.io', 'famobi.com', 'gamezop.com'],
  // DEFINITIVT: emulatorer (retro-spil/ROMs)
  emulatorTokens: [
    'emulatorjs', 'ejs_player', 'ejs_core', 'ejs_gamename', 'nostalgist', 'jsnes', 'gbajs', 'snes9x', 'retroarch', 'vba-next',
    'mame.js', 'dosbox', 'js-dos', 'em-dosbox'
  ],
  romExtRe: /\.(?:nes|snes|smc|sfc|gba|gbc|gb|n64|z64|v64|nds|gen|sms|gg|a26|iso)(?:[?#]|$)/i,   // uden 'md': det er også Markdown-filer (README.md)

  // STÆRKE spilmotorer (fuldt spil bygget i motoren): 5 point
  engineStrong: [
    { id: 'unity', tokens: ['createunityinstance', 'unityloader', 'unityframework', 'unityprogress', '.unityweb', 'unity.loader.js', 'unity-canvas', '.framework.js.br', '.framework.js.gz', '.data.br', '.wasm.br', '.data.gz', '.wasm.gz', 'build.loader.js', 'build.framework.js'] },
    { id: 'godot', tokens: ['godot.js', 'engine.startgame', '.pck', 'godotaudio'] },
    { id: 'construct', tokens: ['c3runtime', 'c2runtime', 'cr_getc2runtime'] },
    { id: 'gamemaker', tokens: ['gamemaker_init', 'html5game'] },
    { id: 'ruffle', tokens: ['ruffle.js', 'ruffle-core', 'rufflepla'] },
    { id: 'gdevelop', tokens: ['gdjs.runtimegame', 'gdjs.runtimescene', 'gdjs.evttools', 'gdjs.evtsext__', 'gd-splash-image', 'gdevelop-game'] },
    { id: 'rpgmaker', tokens: ['rpg_core.js', 'rpg_managers.js', 'rpg_scenes.js', 'rmmz_core.js', 'rmmz_managers.js', 'rmmz_scenes.js', '$gameplayer', '$gamemap', '$dataactors'] },
    { id: 'defold', tokens: ['dmloader.js', 'dmengine.wasm', 'dmengine_release', 'game.arcd', 'game.dmanifest', 'game.projectc', 'archive_location_webgl'] },
    { id: 'renpy', tokens: ['renpy-pre.js', 'renpy.js', 'renpy.wasm', 'renpy.data', 'renpy_exec', 'web-presplash'] },
    { id: 'pico8', tokens: ['pico8_buttons', 'pico8_gpio', 'pico8_state', 'p8_create_audio_context', 'p8_run_cart', '.p8.png'] },
    { id: 'turbowarp', tokens: ['turbowarp', '@turbowarp/', 'tw-cloud-host', 'scaffolding.scaffolding'] },
    { id: 'eaglercraft', tokens: ['eaglercraft', 'eaglercraftxopts', 'eaglercraftopts', 'assets.epk', 'eaglerx'] }
  ],
  // Spilbiblioteker (bruges også til faglige simulationer): 2 point
  engineLib: [
    { id: 'phaser', tokens: ['phaser.min.js', 'phaser.js', 'phaser.game'] },
    { id: 'pixi', tokens: ['pixi.min.js', 'pixi.js', 'pixi.application'] },
    { id: 'babylon', tokens: ['babylon.js', 'babylonjs'] },
    { id: 'playcanvas', tokens: ['playcanvas', 'pc.application'] },
    { id: 'cocos', tokens: ['cocos2d', 'cc.game'] },
    { id: 'kaplay', tokens: ['kaplay.js', 'kaplay.mjs', 'kaplay.min.js', '/kaplay@', '/kaplay/'] },
    { id: 'littlejs', tokens: ['littlejs', 'littlejs.min.js', 'littlejs.js', 'littlejsengine'] },
    { id: 'physics-lib', tokens: ['matter-js', '/matter.js', '/matter.min.js', 'cannon-es', '/cannon.js', 'cannon.min.js', 'ammo.js', 'ammo.wasm', '@dimforge/rapier', 'rapier2d', 'rapier3d', 'rapier_wasm'] },
    { id: 'misc-engines', tokens: ['melonjs', 'kaboom', 'easeljs', 'createjs', 'box2d', 'excalibur', 'impact.js', 'enchant.js'] }
  ],
  // Three.js bruges også til faglige 3D-visninger (fx molekyler): vurderes kun med 3D/pointerlock-kontekst i detectGame()
  threeTokens: ['three.min.js', 'three.module.js', 'three.core.js'],
  // Globale navne -> signal. kind: portal/emu = definitivt, strong = 5, lib = 2, weak = 1
  gameGlobals: {
    PokiSDK: { id: 'poki', kind: 'portal' }, GameDistribution: { id: 'gamedistribution', kind: 'portal' }, gdsdk: { id: 'gamedistribution', kind: 'portal' },
    CrazyGames: { id: 'crazygames', kind: 'portal' }, GameMonetize: { id: 'gamemonetize', kind: 'portal' }, FBInstant: { id: 'fbinstant', kind: 'portal' },
    YaGames: { id: 'yandex-games', kind: 'portal' }, GamePix: { id: 'gamepix', kind: 'portal' }, kongregateAPI: { id: 'kongregate', kind: 'portal' },
    EJS_player: { id: 'emulatorjs', kind: 'emu' }, EJS_core: { id: 'emulatorjs', kind: 'emu' }, EmulatorJS: { id: 'emulatorjs', kind: 'emu' }, Nostalgist: { id: 'nostalgist', kind: 'emu' },
    unityInstance: { id: 'unity', kind: 'strong' }, createUnityInstance: { id: 'unity', kind: 'strong' }, UnityLoader: { id: 'unity', kind: 'strong' },
    Godot: { id: 'godot', kind: 'strong' }, cr_getC2Runtime: { id: 'construct', kind: 'strong' }, c3_runtimeInterface: { id: 'construct', kind: 'strong' },
    GameMaker_Init: { id: 'gamemaker', kind: 'strong' }, RufflePlayer: { id: 'ruffle', kind: 'strong' },
    pico8_buttons: { id: 'pico8', kind: 'strong' }, pico8_gpio: { id: 'pico8', kind: 'strong' }, pico8_state: { id: 'pico8', kind: 'strong' },
    gdjs_game: { id: 'gdevelop', kind: 'strong' }, rpgmaker_game: { id: 'rpgmaker', kind: 'strong' },
    eaglercraftXOpts: { id: 'eaglercraft', kind: 'strong' }, eaglercraftOpts: { id: 'eaglercraft', kind: 'strong' },
    Phaser: { id: 'phaser', kind: 'lib' }, PIXI: { id: 'pixi', kind: 'lib' }, BABYLON: { id: 'babylon', kind: 'lib' }, createjs: { id: 'createjs', kind: 'lib' },
    Howl: { id: 'howler', kind: 'lib' }, PlayCanvas: { id: 'playcanvas', kind: 'lib' }, pc_app: { id: 'playcanvas', kind: 'lib' }, cc_game: { id: 'cocos', kind: 'lib' },
    kaboom: { id: 'kaboom', kind: 'lib' }, kaplay: { id: 'kaplay', kind: 'lib' },
    CANNON: { id: 'physics-lib', kind: 'lib' }, RAPIER: { id: 'physics-lib', kind: 'lib' }, matter_engine: { id: 'physics-lib', kind: 'lib' }, ammo_physics: { id: 'physics-lib', kind: 'lib' },
    THREE: { id: 'three', kind: 'weak' }
  },

  // Spil-KODE: ord der står i selve scriptet. Mindst 2 kerneord + 3 støtteord i samme script (0 af 29 almindelige biblioteker).
  // ('paused'/'leaderboard' er udeladt som kerne: videoafspillere og analyse bruger dem.)
  gameCodeCore: ['gameover', 'game_over', 'game over', 'highscore', 'high_score', 'high score', 'gameloop', 'game_loop', 'respawn', 'powerup', 'power-up', 'power_up',
    'levelcomplete', 'level_complete', 'startgame', 'start_game', 'newgame', 'new_game', 'restartgame', 'gamestate', 'game_state', 'spawnenemy', 'enemyspawn',
    'youwin', 'you win', 'you lose', 'isgameover', 'gamerunning', 'gamestarted',
    'nextlevel', 'next_level', 'playerdeath', 'player_death', 'healthbar', 'health_bar', 'bossfight', 'scorecounter', 'leveldata', 'level_data', 'endscreen', 'winscreen', 'losescreen'],
  gameCodeSupport: ['collision', 'sprite', 'tilemap', 'tileset', 'hitbox', 'bullet', 'enemy', 'enemies', 'player.x', 'player.y', 'gravity', 'velocity', 'spritesheet',
    'fps', 'canvas', 'keydown', 'requestanimationframe', 'lives', 'score',
    'collider', 'rigidbody', 'raycast', 'joystick', 'gamepad', 'cooldown'],
  // Spilportaler som iframe-kilde (spil indlejret på en anden side)
  gamePortalHostRe: /(?:^|\.)(?:crazygames\.com|poki\.com|poki-gdn\.com|gamedistribution\.com|gamemonetize\.com|itch\.zone|itch\.io|y8\.com|kongregate\.com|newgrounds\.com|armorgames\.com|miniclip\.com|kizi\.com|friv\.com|silvergames\.com|gamepix\.com|playgama\.com|famobi\.com|gameflare\.com|addictinggames\.com|agame\.com|pogo\.com|arkadium\.com|gamezop\.com)$/,

  // Spil-grænseflade (dansk + engelsk). Stærke ord = 2 point, svage = 0,5 (loft 7)
  gameUiStrong: [
    'game over', 'high score', 'highscore', 'play now', 'start game', 'new game', 'press start', 'press any key', 'click to start',
    'click to play', 'tap to start', 'your score', 'leaderboard', 'multiplayer', 'respawn', 'skins', 'nickname', 'players online',
    'play as guest', 'spil nu', 'start spillet', 'nyt spil', 'prøv igen', 'tryk på en tast', 'wasd', 'arrow keys', 'spacebar',
    'play again', 'try again', 'tap to play', 'insert coin', 'select level', 'choose character', 'vælg bane', 'level select',
    'jouer maintenant', 'jouez maintenant', 'nouvelle partie', 'jetzt spielen', 'neues spiel', 'spiel starten', 'jugar ahora', 'nuevo juego', 'jogar agora', 'novo jogo', 'speel nu', 'gioca ora'
  ],
  gameUiWeak: ['level', 'score', 'lives', 'pause', 'controls', 'restart', 'fullscreen', 'loading', 'point:', 'liv:', 'niveau', 'sound on', 'sound off', 'undo', 'hint', 'moves', 'difficulty', 'streak', 'daily challenge',
    'punkte', 'pontos', 'puntos', 'nivel', 'partie', 'spielen', 'jouer', 'jugar', 'jogar', 'spiele'],

  // SEO-ord for "unblocked"-portaler: DEFINITIVT (ordgrænser så "frivillig"/"radio games" ikke rammes)
  gameSeoRes: [/\bfriv\d*\b/, /unblocked games/, /unblocked spil/, /free online games/, /play now for free/, /addicting games/, /\bio games\b/, /best free games/, /\bjogos\b/, /\by9 games\b/, /\by8 games\b/, /spil gratis onlinespil/, /play game online/, /play free games/, /games? ?(?:66|77|99)\b/],
  // Står også på programmeringssider om spiludvikling: kun et svagt tegn
  gameSeoWeakRes: [/browser games/, /html5 games/],
  gameNames: ['slope game', 'slope unblocked', 'retro bowl', 'retrobowl', '1v1.lol', 'drift hunters', 'cookie clicker', 'subway surfers', 'flappy bird', 'tetris', 'snake game', 'crossy road', '2048 game', 'run 3', 'fnaf', 'geometry dash', 'moto x3m', 'happy wheels', 'basketball stars', 'shell shockers', 'krunker', 'eaglercraft', 'smash karts', 'smashkarts', 'paper.io', 'paperio', 'totally science', 'selenite'],
  // "Play X online for free"-titler (engelsk + dansk). Skolesider beskriver sig sjældent sådan; faglige portaler trækkes fra af skole-signalerne.
  casualPlayRes: [
    /\bplay\b[^.|•]{0,50}\b(?:online|for free|free|now)\b/,
    /\bfree (?:online )?[a-z0-9 -]{0,25}\bgames?\b/,
    /\bonline (?:[a-z0-9-]+ ){0,2}games?\b/,
    /\bgratis (?:online )?spil\b|\bspil (?:gratis|online|her|nu)\b|\bonline spil\b|\bspil [a-zæøå0-9 -]{0,25}(?:gratis|online)\b/,
    // andre sprog (portaler findes på alle sprog)
    /\bjeux (?:gratuits?|en ligne|flash|html5)\b|\bjou(?:er|ez)\b[^.|•]{0,40}\b(?:gratuit|gratuits|en ligne)\b/,
    /\bspiele (?:online|kostenlos|spielen)\b|\bkostenlos spielen\b|\bonline[- ]spiele\b|\bspielhalle\b|\bbrowserspiele\b/,
    /\bjuegos (?:gratis|online|en l[ií]nea|gratuitos|flash)\b|\bjugar\b[^.|•]{0,40}\b(?:gratis|online)\b/,
    /\bjogos (?:online|gr[aá]tis|gratuitos|flash)\b|\bjog(?:ar|ue)\b[^.|•]{0,40}\b(?:gr[aá]tis|online)\b/,
    /\bgiochi (?:gratis|online|gratuiti|flash)\b|\bspelletjes\b|\bgratis spel(?:en)?\b|\bspel online\b|\bgratis spill\b|\bspill online\b|\bgry (?:online|za darmo)\b/,
    // "multiplayer game", "browser game", "io game" osv. i titlen
    /\b(?:multiplayer|mmo|mmorpg|rpg|browser|flash|html5|io)\s+(?:[a-z0-9-]+\s+){0,2}games?\b/,
    // emulatorer og retrospil
    /\bemulators?\b|\bretro (?:games|gaming)\b/
  ],
  // Kendte spilgenrer/-titler som hele ord i titel, overskrift, vært eller sti (ordgrænser: 'pong' rammer ikke 'sponge')
  gameGenreRe: /\b(?:tic[- ]?tac[- ]?toe|snake|solitaire|freecell|minesweeper|sudoku|wordle|mahjong|hangman|pac[- ]?man|checkers|connect (?:four|4)|2048|bubble shooter|match[- ]?3|crossword|jigsaw|battleship|candy crush|block puzzle|tower defense|t-?rex runner|flappy|cookie clicker|slope|retro bowl|geometry dash|among us|agar|krunker|1v1|solit[aä]r|klondike|backgammon|dominos?|reversi|othello|escape (?:game|room)s?|pinball|flagle|worldle|jeux de cartes|jeu de mots)\b/g,
  // Spil i selve domænenavnet: portaler hedder xxxgames.com / spilbyen.dk / jeuxjeux.fr; spil-TLD'er (.game, .games, .arcade)
  gameTldRe: /\.(?:games?|arcade|gaming|play)$/,
  gameHostWordRe: /(?:games?|spil|jeux|spiele|jogos|juegos|giochi|spelletjes|arcade)/,
  gameHubHrefRe: /\/(?:games?|spil|play)\/[a-z0-9][a-z0-9_-]{2,}/i,
  gameMenuRe: /unbl[o0σο]cke?d?|pr[o0σο]xy|g[4𝙖]mes|gam3s|\bgmes\b/,
  gameTitleNames: ['slope', 'retro bowl', 'cookie clicker', 'subway surfers', 'geometry dash', 'drift hunters', 'run 3', 'moto x3m', '1v1.lol', 'fnaf', 'happy wheels', 'among us', 'minecraft', 'roblox', 'tetris', '2048', 'flappy bird', 'snake', 'paper.io', 'krunker'],

  bigAssetExtRe: /\.(?:wasm|unityweb|data|pck|mem)(?:\.(?:br|gz))?(?:[?#]|$)|\.arcd(?:[?#]|$)/i,
  // Reklamenetværk. 'adinplay'/'aiptag'/'cpmstar' bruges af spil-sider, men også af ordinære spil som GeoGuessr: kun et svagt tegn
  adTokens: ['googlesyndication', 'adsbygoogle', 'doubleclick', 'adnxs', 'pubmatic', 'prebid', 'ima3.js', 'gpt.js', 'adinplay', 'aiptag', 'cpmstar'],
  // Gratis hosting hvor både spil OG elevprojekter ligger
  staticHostRe: /(?:github|gitlab)\.io$|netlify\.app$|vercel\.app$|pages\.dev$|onrender\.com$|web\.app$|firebaseapp\.com$|herokuapp\.com$|glitch\.me$|repl\.co$|replit\.app$|neocities\.org$|surge\.sh$/,

  // Skole og undervisning (trækker spil-score ned)
  // Globale objekter der kun findes i undervisningsindhold: stærk (5) / middel (3)
  eduGlobalsStrong: ['H5PIntegration', 'H5P', 'pipwerks', 'TinCan', 'cpAPIInterface', 'SCORM12', 'SCORM2004'],
  eduGlobalsMedium: ['MathJax', 'katex', 'GGBApplet', 'ggbApplet', 'Desmos'],
  eduScriptRe: /h5p|scorm|tincan|xapi|storyline|captivate|mathjax|katex|geogebra|desmos/i,
  eduScriptStrongRe: /h5p|scorm|tincan|xapi|storyline|captivate/i,
  eduHostRe: /skole|gymnasi|uddannelse|laering|læring|undervisning|folkeskole|efterskole|\.edu(?:\.|$)|\.ac\.|school|kommune\.dk|\bvuc|\bhf-|\beud|moodle|itslearning|fronter|blackboard|instructure/i,
  // <meta name="generator"> der afslører et læringssystem
  eduGeneratorRe: /moodle|blackboard|itslearning|h5p|articulate|captivate|storyline|learndash|lifterlms|tutor lms/i,
  // Faglige ord. Mindst 4 forskellige før det tæller.
  eduVocab: [
    'elever', 'elev ', 'lærer', 'undervisning', 'opgave', 'øvelse', 'klasse', 'skole', 'uddannelse', 'læring', 'lektie', 'kapitel',
    'matematik', 'dansk', 'engelsk', 'regning', 'tabeller', 'gangetabel', 'stavning', 'ordforråd', 'facit', 'spørgsmål', 'quiz',
    'test dig selv', 'træn ', 'pensum', 'karakter', 'eksamen', 'læringsmål', 'elevark', 'undervisningsmateriale', 'fagligt',
    'teacher', 'students', 'worksheet', 'curriculum', 'lesson', 'exercise', 'homework', 'learning', 'education',
    'grade', 'kindergarten', 'spelling', 'phonics', 'vocabulary', 'reading', 'parents', 'læsning', 'indskoling', 'mellemtrin', 'udskoling'
  ],
  // Siden beskriver sig selv som undervisning/læringsspil (titel, beskrivelse, nøgleord)
  eduSelfDescribedRe: /\beducational\b|learning games|læringsspil|undervisningsspil|pædagogiske? spil/,
  // Svar-/tjek-mønster: faglig træning ("Tjek svar") i modsætning til spil
  answerWords: ['tjek svar', 'rigtigt svar', 'forkert svar', 'check answer', 'submit answer', 'correct answer', 'facit', 'besvar'],

  // Søgemaskiner og lignende: scannes ikke
  neutralHostRe: /(?:^|\.)(?:google\.[a-z.]+|bing\.com|duckduckgo\.com|ecosia\.org|search\.brave\.com|startpage\.com|yahoo\.com)$/,
  // Hosts der aldrig er "fredede": her kan elever lægge egen kode op
  untrustedHosting: ['sites.google.com', 'googleusercontent.com', 'script.google.com', 'storage.googleapis.com', 'media.blooket.com'],
  // Scripts der aldrig behøver kode-scanning (kendte tredjepartsbiblioteker/analyse)
  benignScriptRe: /jquery|bootstrap|react(?:\.|-dom)|vue(?:\.|@)|angular|gtag|googletagmanager|google-analytics|facebook\.net|cloudflareinsights|recaptcha|sentry|newrelic|hotjar|clarity\.ms|fontawesome|polyfill|lodash|moment|axios\.min/i
};

// Skolens kendte systemer. Sider her scannes ikke (samme liste som i background.js)
const NS_CORE_SCHOOL_SITES = [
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

  // Læringsspil og -platforme (v4.6.3): internationale læringssider, hvis spil motoren/AI'en ellers kan tage for spilsider (målt: sumdog, typingmaster, geographygames, mathgametime m.fl. blev blokeret af motoren)
  'calculalo.app', 'mathsisfun.com', 'arcademics.com', 'sheppardsoftware.com', 'mathgametime.com', 'mathchimp.com', 'multiplication.com', 'phonicsbloom.com',
  'playgeography.com', 'fuelthebrain.com', 'ducksters.com', 'duckenglish.com', 'mes-games.com', 'geographygames.app', 'classtools.net',
  'education.com', 'sumdog.com', 'rekenen.nl', 'minipret.nl', 'typingmaster.com', 'typingclub.com', 'wordwall.net', 'learningapps.org',
  'blooket.com', 'gimkit.com',

  // Offentlige medier, samfund, trivsel & rådgivning
  'dr.dk', 'www.dr.dk', 'folkeskolen.dk', 'sundhed.dk', 'sexlinien.dk', 'sexogsamfund.dk', 'ugesex.dk', 'duda.dk',
  'tv2.dk', 'tvmidtvest.dk', 'bornsvilkar.dk', 'brd.dk', 'redbarnet.dk', 'medieraadet.dk', 'cyberhus.dk', 'headspace.dk',
  'skoleidraet.dk', 'ft.dk', 'folketinget.dk', 'eu.dk', 'dlf.org'
];
