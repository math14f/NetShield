// Copyright (c) 2026 Mathias Harald Andersen - All Rights Reserved
// NetShield - Proprietær kode (må frit bruges via Chrome Web Store, men ikke kopieres eller genbruges uden tilladelse)
// Filnavn: force_block_sites.js
// Mønstre på denne liste vinder ALTID (Prioritet 3) over Hvidlisten (Prioritet 2).
//
// VIGTIGT: Chrome afviser regex-regler der er for store (RE2 2KB-grænsen) UDEN fejlmeddelelse,
// og reglen bliver så bare aldrig indlæst.

// Google Sites: unblocked-spil, omgåelse og spil-hubs
// (Google Sites er på hvidlisten, så disse regler overstyrer den.)
const GSITES = '^https?:\\/\\/sites\\.google\\.com\\/(?:view|site)\\/.*';
const gsites = (...alts) => alts.map(a => GSITES + '(?:' + a + ').*');

const googleSitesBlocks = [
  // 1. Unblocked, omgåelse og exploits
  ...gsites('unbl[o0]ck', 'bypass', 'sh1mmer', 'turbowarp'),
  // 2. Kendte unblocked game hubs, UBG-netværk og Classroom-kloner
  ...gsites('ubg\\d+', 'ubg-?\\w+', 'classroom-?[567]x'),
  ...gsites('thegamecompilation', 'totallyscience', 'definitelyscience', '3kh0', 'selenite'),
  // 3. Sammensatte spiltermer (rammer ikke olympic-games eller hunger-games)
  ...gsites('(?:free|online)[-_]?games?', '(?:arcade|html5|flash)[-_]?games?'),
  ...gsites('(?:web|crazy|cool)[-_]?games?', '(?:fun|top|best)[-_]?games?'),
  ...gsites('(?:secret|school)[-_]?games?', '(?:hacked|premium)[-_]?games?'),
  ...gsites('(?:play|online)[-_]?games?'),
  ...gsites('games?[-_]?(?:unblock|hub)', 'games?[-_]?(?:portal|arcade)'),
  ...gsites('games?[-_]?(?:free|online)', 'games?[-_]?(?:zone|room)'),
  ...gsites('games?[-_]?(?:play|mirror)', 'games?[-_]?(?:compilation|collection)'),
  // 4. Populære unblocked spil-titler. 'slope' alene rammer matematik, derfor kun med tillægsord.
  ...gsites('slope-?(?:game|unblocked|io|\\d)', 'retro-?bowl'),
  ...gsites('eaglercraft', 'cookie-?clicker'),
  ...gsites('1v1', 'smash-?karts', 'krunker'),
  ...gsites('shell-?shock', 'drift-?hunters'),
  ...gsites('geometry-?dash', 'paper-?io', 'bitlife'),
  ...gsites('moto-?x3m', 'basket-?random'),
  ...gsites('soccer-?random', 'run-?3'),
  ...gsites('vex-?[3-8]', 'cluster-?rush'),
  ...gsites('friday-?night-?funkin', 'subway-?surfers'),
  ...gsites('tunnel-?rush', 'drive-?mad'),
  ...gsites('poly-?track', 'snow-?rider'),
];

// Søgninger med klar omgåelses-/porno-hensigt
// Ordgrænser (\b) gør at skolesøgninger som "sexualundervisning", "nudelsuppe" eller
// "hvad er en vpn" IKKE rammes. Kun tydelig hensigt ("free vpn", "web proxy", "unblocked ...").
const SEARCH_ENGINES = '^https?:\\/\\/[^\\/]*(?:google|bing|yahoo)\\.[^\\/]+\\/search.*';
const ALT_ENGINES = '^https?:\\/\\/[^\\/]*(?:duckduckgo|ecosia|startpage|brave)\\.[^?]*\\?.*';
const searchKeywords = [
  '\\bunblock', '\\bbypass\\b', '\\bporn', '\\bxxx\\b', '\\bhentai\\b', '\\bnsfw\\b', '\\berotic', '\\bnudes\\b',
  'free(?:\\+|%20|-)?vpn', 'web(?:\\+|%20)?proxy',
  'proxy(?:\\+|%20)?(?:site|list)', 'proxy(?:\\+|%20)?(?:online|free)',
  'vpn(?:\\+|%20)?(?:free|gratis)', 'vpn(?:\\+|%20)?download',
  '\\bsex(?:\\+|%20|-)?(?:video|film|chat)', '\\bsex(?:\\+|%20|-)?(?:cam|pics|tube)', '\\bsex(?:\\+|%20|-)?(?:movies|billeder)'
];
// De alternative søgemaskiner får de vigtigste ord (eleverne skifter ofte til dem)
const altKeywords = ['\\bunblock', '\\bporn', '\\bxxx\\b', '\\bhentai\\b', 'free(?:\\+|%20|-)?vpn', 'web(?:\\+|%20)?proxy'];
const searchBlocks = [
  ...searchKeywords.map(k => SEARCH_ENGINES + k),
  ...altKeywords.map(k => ALT_ENGINES + k),
];

export const forceBlockSites = [
  ...googleSitesBlocks,
  ...searchBlocks,

  // Bloker AI-tjenester der ligger på ellers tilladte domæner (Google/Microsoft er på hvidlisten)
  "gemini\\.google\\.com",
  "aistudio\\.google\\.com",
  "bard\\.google\\.com",
  "makersuite\\.google\\.com",
  "notebooklm\\.google\\.com",
  "copilot\\.microsoft\\.com",
  "^https?:\\/\\/(?:www\\.)?bing\\.com\\/(?:chat|copilotsearch)",

  // Sikring mod oversættelses-proxies (Google Translate som proxy)
  "translate\\.google\\..*\\?.*u=.*"
];

// Proxy-filer fra kendte proxy-installationer (blokeres som delressourcer på alle sider,
// så selve proxy-motoren ikke kan indlæses (uanset hvilken side den ligger på). Kun stier/filnavne, aldrig hele sider.
export const forceBlockResources = [
  // Ultraviolet (inkl. custom prefix & npm/CDN)
  '/uv/uv.bundle.js', '/uv/uv.config.js', '/uv/uv.sw.js', '/uv/uv.handler.js', '/uv/uv.client.js', '/uv/sw.js',
  '/uv.bundle.js', '/uv.config.js', '/uv.sw.js', '/uv.handler.js', '/uv.client.js', '/uv-sw.js',
  '@titaniumnetwork-dev/ultraviolet', 'ultraviolet/dist/',
  // Scramjet
  'scramjet.all.js', 'scramjet.bundle.js', 'scramjet.sync.js', 'scramjet.wasm',
  'scramjet.controller.js', 'scramjet.worker.js', 'scramjet.codecs.js', 'scramjet.config.js',
  'scramjet.client.js', 'scramjet.shared.js', 'scramjet.sw.js', '@mercuryworkshop/scramjet',
  // Transport (bare-mux / epoxy / libcurl / wisp / bare-client)
  '/baremux/index', '/bare-mux/', '/baremux/worker.js', '@mercuryworkshop/bare-mux', 'bare-mux@', 'bare-mux/dist/',
  'libcurl.mjs', 'libcurl.js', 'libcurl-transport', 'libcurl.wasm', '@mercuryworkshop/libcurl',
  '/epoxy/index.m', '/epoxy/index.js', 'epoxy-transport', 'epoxy.wasm', 'epoxy-tls', 'epoxy_tls', '@mercuryworkshop/epoxy',
  'wisp-client', 'wisp-js', 'wisptransport', 'wisp.worker.js', '@mercuryworkshop/wisp',
  'bare-client', 'bare-as-module3', '@tomphttp/bare-client', '/bare/bare.mjs', '/bare/bare.js',
  // Stomp & DIP
  'stomp/bootstrapper', 'stomp-proxy', 'stomp.sw.js',
  'dip.worker.js', 'dip.config.js', 'dip.client.js', 'dip.handler.js', 'dip.page.js', '/dip/dip.',
  // Rammerhead / hammerhead, Dynamic, Aero, Corrosion, womginx, Rhodium, Incognito, Alloy
  '/rammerhead.js', '/hammerhead.js', 'rammerhead.min.js', '/hammerhead.min.js', 'rammerhead-worker',
  'dynamic.config.js', 'dynamic.sw.js', 'dynamic.worker.js', 'dynamic.client.js', 'dynamic.handler.js', 'dynamic.codecs.js',
  'aero.sw.js', 'aero.config.js', 'aero.worker.js', 'aeroproxy',
  'corrosion.client', 'corrosion.worker', 'corrosion.config', 'corrosion.handler', 'corrosion.rewrite', 'corrosion-proxy',
  'womginx',
  'rhodium.worker.js', 'rhodium.sw.js', 'rhodium.config.js', 'rhodium-proxy',
  '/incognito/sw.js', 'incognito-proxy', 'alloyproxy'
];
// WebSocket-transport (wisp/bare/epoxy/proxy-transports)
export const forceBlockWebsockets = [
  '/wisp/', '/wisp^', '/wisp-server', '/wisp_server',
  '/bare/v1', '/bare/v2', '/bare/v3', '/bare/v4', '/bare-server', 'bare-mux', 'baremux',
  '/epoxy/', 'epoxy-transport',
  '/scramjet', '/ultraviolet', '/rammerhead', '/corrosion', '/womginx/', '/womginx^'
];
