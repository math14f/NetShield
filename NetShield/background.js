// Copyright (c) 2026 Mathias Harald Andersen - All Rights Reserved
// NetShield - Proprietær kode (må frit bruges via Chrome Web Store, men ikke kopieres eller genbruges uden tilladelse)
// Filnavn: background.js
// NS-CANARY-ID: 7b8f-9a2c-7r5e-bf63-8201-THISTED-SHIELD
// Version 4.3.0 - Lokal sidescanner (kode/struktur/adfærd) + lille lokal AI-model, færre falske positiver, ingen referrer-fritagelse, ingen telemetri

import { blockedSites as localRegexBlockedSites, blockedLabels, blockedDomains, blockedUrlInPath } from './blocked_sites.js';
import { allowedSites as localAllowedSites } from './allowed_sites.js';
import { forceBlockSites, forceBlockResources, forceBlockWebsockets } from './force_block_sites.js';
import { blockedImageKeywords } from './blocked_images_keywords.js';
import './ns_model.js';          // sætter globalThis.NS_AI (lille lokal klassifikator)

let isRelaxTimeGlobal = false;
let notifiedBreakEndMins = -1;
let cachedRemoteBlocks = [];
let cachedRemoteAllows = [];
let cachedAdminSuperAllowlist = [];
let lastFetchTime = 0;
let isUpdatingRules = false;
let pendingUpdate = false;

chrome.runtime.onInstalled.addListener(async (details) => {
  console.log(`NetShield (v${chrome.runtime.getManifest().version}) er installeret/opdateret. Årsag: ${details.reason}. Opbygger regler...`);
  updateBlockingRules();

});

chrome.runtime.onStartup.addListener(() => {
  console.log("NetShield starter op. Genopbygger regler...");
  updateBlockingRules();
});


updateBlockingRules();

chrome.storage.managed.onChanged.addListener(() => {
    console.log("Admin har ændret indstillingerne. Opdaterer regler...");
    lastFetchTime = 0;
    updateBlockingRules();
});

// Alarm hvert minut for præcis start/stop af pauser
chrome.alarms.create('update-lists-alarm', { periodInMinutes: 1 });
chrome.alarms.onAlarm.addListener(() => updateBlockingRules());

// Hent fjernstyrede sort- og hvidlister (CSV / Google Sheets)

// Et almindeligt delings-/redigeringslink til et Google Sheet (.../edit?usp=sharing) giver en hel hjemmeside tilbage, ikke selve listen.
// Her laves sådan et link om til arkets CSV-udgave (arket skal være delt som "Alle med linket" eller publiceret på nettet). Andre adresser bruges uændret.
function normalizeRemoteUrl(raw) {
  try {
    const u = new URL(raw);
    if (u.hostname.toLowerCase() === 'docs.google.com' && /^\/spreadsheets\//.test(u.pathname)) {
      if (/\/gviz\//.test(u.pathname)) return u.href;
      const gid = u.searchParams.get('gid') || ((u.hash.match(/gid=(\d+)/) || [])[1]) || '';
      const pub = u.pathname.match(/^\/spreadsheets\/(?:u\/\d+\/)?d\/e\/([\w-]+)\/pub/);
      if (pub) return 'https://docs.google.com/spreadsheets/d/e/' + pub[1] + '/pub?' + (gid ? 'gid=' + gid + '&single=true&' : '') + 'output=csv';
      const m = u.pathname.match(/^\/spreadsheets\/(?:u\/\d+\/)?d\/([\w-]+)/);
      if (m) return 'https://docs.google.com/spreadsheets/d/' + m[1] + '/export?format=csv' + (gid ? '&gid=' + gid : '');
    }
  } catch (e) {}
  return raw;
}

const MAX_REMOTE_ENTRIES = 1500;          // pr. liste (de indbyggede regler er ca. 660, grænsen er 4999); en fejlagtig eller enorm liste må aldrig fortrænge de vigtige regler
let cachedRemoteKey = '';
let remoteRestored = false;

async function getCachedRemoteLists(blockUrl, allowUrl) {
    const now = Date.now();
    const key = (blockUrl || '') + '\n' + (allowUrl || '');
    if (!remoteRestored) {                // sidst kendte gode lister overlever en genstart af browseren (også uden net)
        remoteRestored = true;
        try {
            const { remoteListsCache } = await chrome.storage.local.get(['remoteListsCache']);
            if (remoteListsCache && remoteListsCache.key === key) {
                cachedRemoteBlocks = remoteListsCache.blocks || [];
                cachedRemoteAllows = remoteListsCache.allows || [];
                cachedRemoteKey = key;
            }
        } catch (e) {}
    }
    if (key !== cachedRemoteKey || now - lastFetchTime > 5 * 60 * 1000) {
        // Hent begge lister parallelt for hastighed. null = hentningen mislykkedes (net, Googles begrænsning, en hjemmeside i stedet for en liste)
        const [blocks, allows] = await Promise.all([fetchRemoteList(blockUrl), fetchRemoteList(allowUrl)]);
        const sameUrls = key === cachedRemoteKey;
        if (blocks !== null || !sameUrls) cachedRemoteBlocks = blocks || [];       // mislykket: behold sidste gode liste, hvis adressen er den samme
        if (allows !== null || !sameUrls) cachedRemoteAllows = allows || [];
        cachedRemoteKey = key;
        lastFetchTime = (blocks === null || allows === null) ? now - 4 * 60 * 1000 : now;   // mislykket: prøv igen om ca. 1 minut
        try { await chrome.storage.local.set({ remoteListsCache: { key, blocks: cachedRemoteBlocks, allows: cachedRemoteAllows, time: now } }); } catch (e) {}
        console.log(`NetShield CSV-Sync: Hentet ${cachedRemoteBlocks.length} blokeringer og ${cachedRemoteAllows.length} tilladelser.`);
    }
    return [cachedRemoteBlocks, cachedRemoteAllows];
}

// Returnerer en liste (evt. tom), eller null hvis hentningen mislykkedes eller svaret ikke er en liste.
async function fetchRemoteList(rawUrl) {
  if (!rawUrl || !rawUrl.startsWith('http')) return [];
  const url = normalizeRemoteUrl(rawUrl);
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000); // 8 sek timeout

    const response = await fetch(url, {
        signal: controller.signal,
        cache: 'no-cache' // Undgå gammel cache
    });
    clearTimeout(timeoutId);

    if (!response.ok) return null;
    const ctype = (response.headers.get('content-type') || '').toLowerCase();
    const text = await response.text();
    if (!text.trim()) return [];
    // En hjemmeside er ikke en liste: ignorér den i stedet for at lave tusindvis af meningsløse regler
    if (/text\/html/.test(ctype) || /^\s*<(?:!doctype|html|\?xml)/i.test(text)) {
      console.warn('NetShield: fjernlisten er en hjemmeside, ikke en liste (brug arkets CSV-link):', url.slice(0, 80));
      try { await chrome.storage.local.set({ remoteListError: { url: url.slice(0, 200), time: new Date().toISOString(), why: 'html' } }); } catch (e) {}
      return null;
    }

    // Understøt både CSV (komma-separeret) og newline-separeret
    const out = [];
    for (let s of text.split(/[\n,]/)) {
      s = s.trim().replace(/^["']+|["']+$/g, '').trim();
      if (!s || s.startsWith('#') || s.startsWith('//')) continue;       // Spring kommentarer over
      if (s.length > 120 || /[\s<>{}()\[\]"'`;|\\^$]/.test(s)) continue;  // ikke en adresse/et ord: spring over
      out.push(s);
      if (out.length >= MAX_REMOTE_ENTRIES) break;
    }
    return out;
  } catch (error) {
    if (error.name !== 'AbortError') {
        console.warn("NetShield: Fejl ved hentning af fjernliste:", error.message);
    }
    return null;
  }
}


async function getNetworkTime() {
    try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 3000);
        const response = await fetch("https://www.google.com", { 
            method: 'HEAD', 
            cache: 'no-store',
            signal: controller.signal
        });
        clearTimeout(timeoutId);
        const serverDate = response.headers.get('date');
        if (serverDate) return new Date(serverDate);
    } catch (error) {
        // Stille fallback - ingen spam i konsollen
    }
    return new Date();
}


async function updateBlockingRules() {
  if (isUpdatingRules) {
      pendingUpdate = true;
      return;
  }
  isUpdatingRules = true;
  try {
      await performUpdateBlockingRules();
  } finally {
      isUpdatingRules = false;
      if (pendingUpdate) {
          pendingUpdate = false;
          setTimeout(updateBlockingRules, 50);
      }
  }
}

// Hjælpe-funktioner til sikker indlæsning af indstillinger fra Google Admin Console
function normalizeArraySetting(val) {
  if (!val) return [];
  if (Array.isArray(val)) return val;
  if (val && Array.isArray(val.Value)) return val.Value;
  if (typeof val === 'string') return [val];
  return [];
}

function normalizeStringSetting(val) {
  if (!val) return '';
  if (typeof val === 'string') return val;
  if (val && typeof val.Value === 'string') return val.Value;
  return '';
}

function cleanDomain(pattern) {
  if (!pattern || typeof pattern !== 'string') return '';
  let clean = pattern.trim().toLowerCase();
  clean = clean.replace(/^https?:\/\//, '');
  clean = clean.replace(/\/.*$/, '');
  clean = clean.replace(/^\*\.?/, '');
  clean = clean.replace(/\*+$/, '');
  if (/[^\x00-\x7F]/.test(clean)) {
    try {
      clean = new URL('http://' + clean).hostname;
    } catch (e) {
      clean = clean.replace(/[^\x00-\x7F]/g, '');
    }
  }
  clean = clean.replace(/[^\x00-\x7F]/g, '');
  return clean;
}

function sanitizeUrlFilter(pattern) {
  if (!pattern || typeof pattern !== 'string') return '';
  let clean = pattern.trim().toLowerCase();
  clean = clean.replace(/^https?:\/\//, '');
  clean = clean.replace(/\*+/g, '');
  clean = clean.replace(/^\*\.?/, '');
  clean = clean.replace(/\/\*?$/, '');
  clean = clean.replace(/\/.*$/, '');
  clean = clean.replace(/\*+$/, '');
  clean = clean.replace(/^\|+/, '');
  clean = clean.replace(/\^+$/, '');

  // Convert non-ASCII to punycode to guarantee DNR never throws an error
  if (/[^\x00-\x7F]/.test(clean)) {
    try {
      clean = new URL('http://' + clean).hostname;
    } catch (e) {
      clean = clean.replace(/[^\x00-\x7F]/g, '');
    }
  }
  // Strip any remaining non-ASCII characters
  clean = clean.replace(/[^\x00-\x7F]/g, '');
  clean = clean.trim();
  return clean ? `||${clean}^` : '';
}

function sanitizeRegexPattern(pattern) {
  if (!pattern || typeof pattern !== 'string') return null;
  let p = pattern.trim();
  p = p.replace(/^\*\./, '.*\\.');
  p = p.replace(/^\*/, '.*');

  const hasStartAnchor = p.startsWith('^');
  const hasEndAnchor = p.endsWith('$');

  // If pattern already starts with explicit start anchor (^) or wildcard (.*), e.g. search query filters
  if (hasStartAnchor || p.startsWith('.*')) {
    // (ingen afsluttende '.*': regexFilter er alligevel ikke forankret i enden, og det koster plads i Chromes RE2-grænse)
    p = p.replace(/(\.\*)+/g, '.*');
  } else if (p.includes('(?:^|[\\.\\/])') || p.includes('(?:^|https?:\\/\\/|[\\.\\/])')) {
    // Explicit domain boundary regex already provided in pattern
  } else {
    // Standard domain block rule: enforce hostname / authority boundary so query parameters
    // on innocent websites (e.g. https://example.com/?q=bet365.dk) never trigger a domain block.
    if (p.includes('|') && !p.startsWith('(?:') && !p.startsWith('(')) {
      p = '(?:' + p + ')';
    }
    p = '^https?:\\/\\/[^\\/\\?#]*' + p + '[^\\/\\?#]*(?:[\\/\\?#]|$)';
  }

  // Strip or reject non-ASCII characters to satisfy Chrome DNR requirements
  if (/[^\x00-\x7F]/.test(p)) {
    console.warn(`NetShield: Afviser regex med non-ASCII karakterer "${pattern}"`);
    return null;
  }

  try {
    new RegExp(p);
    return p;
  } catch (e) {
    console.warn(`NetShield: Ignorerer ugyldigt regex mønster "${pattern}":`, e);
    return null;
  }
}

// Sikrer at ingen regex-alternationer overskrider Chromes 2KB RE2-grænse. Chrome afviser for store
// regler uden fejl (de bliver bare aldrig indlæst), så vi deler både efter antal OG samlet tegnlængde.
function splitTopLevelAlternations(str, maxChunk = 3, maxChars = 30) {
  if (!str || typeof str !== 'string') return [];
  const s = str.trim();
  if (s.startsWith('^') || s.startsWith('.*')) return [s];
  
  const parts = [];
  let current = '';
  let depth = 0;
  let inCharClass = false;
  
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    const prev = i > 0 ? s[i - 1] : '';
    
    if (ch === '[' && prev !== '\\') {
      inCharClass = true;
      current += ch;
    } else if (ch === ']' && prev !== '\\') {
      inCharClass = false;
      current += ch;
    } else if (ch === '(' && !inCharClass && prev !== '\\') {
      depth++;
      current += ch;
    } else if (ch === ')' && !inCharClass && prev !== '\\') {
      depth--;
      current += ch;
    } else if (ch === '|' && depth === 0 && !inCharClass) {
      parts.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  if (current) parts.push(current);

  if (parts.length <= 1) return [s];
  
  const chunks = [];
  let group = [];
  let chars = 0;
  for (const part of parts) {
    if (group.length > 0 && (group.length >= maxChunk || chars + part.length > maxChars)) {
      chunks.push(group.join('|'));
      group = [];
      chars = 0;
    }
    group.push(part);
    chars += part.length;
  }
  if (group.length) chunks.push(group.join('|'));
  return chunks;
}

// Bygger en regex der kun matcher når et ord er et helt domæne-led (evt. med bindestreg-dele
// og/eller efterfølgende tal): friv.com, www.friv5.com og play-slope.net matcher,
// men frivillig.dk, systemudvikling.dk og tekniker.dk gør ikke.
function buildLabelRegex(tokens) {
  return '^https?:\\/\\/(?:[^\\/?#]*\\.)?(?:[^\\/?#.]*-)?(?:' + tokens.join('|') + ')[0-9]{0,4}(?:-[^\\/?#.]*)?\\.';
}

function chunk(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

const ALL_RESOURCE_TYPES = [
  'main_frame', 'sub_frame', 'stylesheet', 'script', 'image',
  'font', 'object', 'xmlhttprequest', 'ping', 'media',
  'websocket', 'webtransport', 'webbundle', 'other'
];

async function performUpdateBlockingRules() {
  let rawSettings = {};
  try {
      rawSettings = await chrome.storage.managed.get({
        schoolName: '',
        remoteBlocklistUrl: '',
        remoteAllowlistUrl: '',
        adminBlockedRegex: [],
        adminSuperAllowlist: [],
        allowanceWindows: []
      });
  } catch(e) {
      rawSettings = {
          schoolName: '',
          remoteBlocklistUrl: '',
          remoteAllowlistUrl: '',
          adminBlockedRegex: [],
          adminSuperAllowlist: [],
          allowanceWindows: []
      };
  }

  const schoolName = normalizeStringSetting(rawSettings.schoolName);
  const remoteBlocklistUrl = normalizeStringSetting(rawSettings.remoteBlocklistUrl);
  const remoteAllowlistUrl = normalizeStringSetting(rawSettings.remoteAllowlistUrl);
  const adminBlockedRegex = normalizeArraySetting(rawSettings.adminBlockedRegex);
  const adminSuperAllowlist = normalizeArraySetting(rawSettings.adminSuperAllowlist);
  const allowanceWindows = normalizeArraySetting(rawSettings.allowanceWindows);
  
  
  cachedAdminSuperAllowlist = adminSuperAllowlist;
  
  const [remoteSimpleBlockedSites, remoteSimpleAllowedSites] = await getCachedRemoteLists(
      remoteBlocklistUrl, 
      remoteAllowlistUrl
  );

  // Gem hvidlister i chrome.storage.local så content script hurtigt kan slå dem op
  try {
    await chrome.storage.local.set({
      cachedSuperAllowlist: cachedAdminSuperAllowlist.map(cleanDomain).filter(Boolean),
      cachedAllowedSites: [...localAllowedSites, ...remoteSimpleAllowedSites].map(cleanDomain).filter(Boolean)
    });
  } catch (e) {
    console.warn("NetShield: Kunne ikke opdatere lokal cache:", e);
  }

  // --- TIDSSTYRING (GOLDEN HOURS) ---
  // Kun hent netværkstid hvis der faktisk er pausetider (sparer et kald til google.com hvert minut)
  const now = allowanceWindows.length > 0 ? await getNetworkTime() : new Date();
  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  
  let isRelaxTime = false;
  let currentBreakEndMins = -1;

  if (allowanceWindows.length > 0) {
      allowanceWindows.forEach(win => {
          if (!win.start || !win.end) return;
          const [sH, sM] = win.start.split(':').map(Number);
          const [eH, eM] = win.end.split(':').map(Number);
          const startMins = sH * 60 + sM;
          const endMins = eH * 60 + eM;

          if (currentMinutes >= startMins && currentMinutes <= endMins) {
              isRelaxTime = true;
              currentBreakEndMins = endMins;
          }
      });
  }
  
  isRelaxTimeGlobal = isRelaxTime;

  // 5-minutters advarsel
  if (isRelaxTime) {
      const timeLeft = currentBreakEndMins - currentMinutes;
      if (timeLeft === 5 && notifiedBreakEndMins !== currentBreakEndMins) {
          chrome.notifications.create({
              type: 'basic',
              iconUrl: 'icon128.png',
              title: 'NetShield: Pausen slutter snart!',
              message: 'Der er 5 minutter til pausen slutter. Husk at gemme dit spil og gør dig klar til undervisning.',
              priority: 2
          });
          notifiedBreakEndMins = currentBreakEndMins;
      }
  }

  // Ryd op i gamle regler
  const oldRules = await chrome.declarativeNetRequest.getDynamicRules();
  if (oldRules.length > 0) {
    const oldRuleIds = oldRules.map(rule => rule.id);
    await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds: oldRuleIds });
  }

  let nextId = 1;

  // Prioritet 1: standardblokering (sættes på pause i frikvarterer)
  const rulesStandardBlock = isRelaxTime ? [] : [
      ...localRegexBlockedSites.flatMap(site => {
        const subPatterns = splitTopLevelAlternations(site, 3);
        return subPatterns.map(pattern => {
          const regex = sanitizeRegexPattern(pattern);
          return regex ? {
            id: nextId++, priority: 1, 
            action: { type: 'redirect', redirect: { extensionPath: '/blocked.html' } },
            condition: { regexFilter: regex, resourceTypes: ['main_frame'] }
          } : null;
        });
      }).filter(Boolean),
      ...chunk(blockedLabels, 3).map(tokens => ({
        id: nextId++, priority: 1,
        action: { type: 'redirect', redirect: { extensionPath: '/blocked.html' } },
        condition: { regexFilter: buildLabelRegex(tokens), resourceTypes: ['main_frame'] }
      })),
      ...blockedDomains.map(domain => {
        const filter = sanitizeUrlFilter(domain);
        return filter ? {
          id: nextId++, priority: 1,
          action: { type: 'redirect', redirect: { extensionPath: '/blocked.html' } },
          condition: { urlFilter: filter, resourceTypes: ['main_frame'] }
        } : null;
      }).filter(Boolean),
      ...remoteSimpleBlockedSites.map(site => {
        const filter = sanitizeUrlFilter(site);
        return filter ? {
          id: nextId++, priority: 1, 
          action: { type: 'redirect', redirect: { extensionPath: '/blocked.html' } },
          condition: { urlFilter: filter, resourceTypes: ['main_frame'] }
        } : null;
      }).filter(Boolean)
  ];

  // Prioritet 2: standard-hvidliste
  const uniqueStandardAllowlist = Array.from(new Set([
    ...localAllowedSites,
    ...remoteSimpleAllowedSites
  ].map(cleanDomain).filter(Boolean)));

  const rulesStandardAllow = uniqueStandardAllowlist.map(site => {
    const filter = sanitizeUrlFilter(site);
    return filter ? {
      id: nextId++, priority: 2, action: { type: 'allow' },
      condition: { urlFilter: filter, resourceTypes: ALL_RESOURCE_TYPES }
    } : null;
  }).filter(Boolean);

  // Prioritet 3: fast blokering (altid aktiv, bl.a. proxies og søgninger)
  const rulesForceBlock = [
      ...forceBlockSites.flatMap(site => {
        const subPatterns = splitTopLevelAlternations(site, 3);
        return subPatterns.map(pattern => {
          const regex = sanitizeRegexPattern(pattern);
          return regex ? {
            id: nextId++, priority: 3, 
            action: { type: 'redirect', redirect: { extensionPath: '/blocked.html' } },
            condition: { regexFilter: regex, resourceTypes: ['main_frame'] } 
          } : null;
        });
      }).filter(Boolean),
      ...adminBlockedRegex.flatMap(pattern => {
        const subPatterns = splitTopLevelAlternations(pattern, 3);
        return subPatterns.map(p => {
          const regex = sanitizeRegexPattern(p);
          return regex ? {
            id: nextId++, priority: 3, 
            action: { type: 'redirect', redirect: { extensionPath: '/blocked.html' } },
            condition: { regexFilter: regex, resourceTypes: ['main_frame'] }
          } : null;
        });
      }).filter(Boolean)
  ];

  // Prioritet 3: Google AI-tilstand (udm=50 / amc=1 / tbm=ai / /aimode)
  // Fjerner kun AI-parametrene, så eleven lander på den normale "All / Alle"-søgning
  // (uden at miste faktabokse, ordbog, kort m.m.).
  const rulesGoogleAiMode = [
    {
      id: nextId++,
      priority: 3,
      action: {
        type: 'redirect',
        redirect: {
          transform: {
            queryTransform: {
              removeParams: ['udm', 'amc', 'tbm']
            }
          }
        }
      },
      condition: {
        regexFilter: '^https?://(?:[^/]+\\.)?google\\.[^/]+/search[?&](?:.*&)?(?:udm=50|amc=1|tbm=ai)(?:&|$)',
        resourceTypes: ['main_frame']
      }
    },
    {
      id: nextId++,
      priority: 3,
      action: {
        type: 'redirect',
        redirect: {
          transform: {
            path: '/',
            query: ''
          }
        }
      },
      condition: {
        regexFilter: '^https?://(?:[^/]+\\.)?google\\.[^/]+/aimode(?:/|\\?|$)',
        resourceTypes: ['main_frame']
      }
    }
  ];

  // Prioritet 2: adresse-i-adressen (server-side proxies, altid aktiv; tillad-regler på samme
  // prioritet vinder, så skolens hvidliste redder en skoleside, og admin-super-hvidlisten (prioritet 4) vinder altid.
  const rulesUrlInPath = blockedUrlInPath.regexes.map(({ regex, caseSensitive }) => ({
    id: nextId++, priority: 2,
    action: { type: 'redirect', redirect: { extensionPath: '/blocked.html' } },
    condition: { regexFilter: regex, isUrlFilterCaseSensitive: caseSensitive, excludedRequestDomains: blockedUrlInPath.excludedDomains, resourceTypes: ['main_frame'] }
  }));

  // Prioritet 3: proxy-filer og WebSocket-transport (altid aktiv)
  const rulesProxyResources = [
    ...forceBlockResources.map(filter => ({
      id: nextId++, priority: 3, action: { type: 'block' },
      condition: { urlFilter: filter, resourceTypes: ['script', 'xmlhttprequest', 'other', 'sub_frame'] }
    })),
    ...forceBlockWebsockets.map(filter => ({
      id: nextId++, priority: 3, action: { type: 'block' },
      condition: { urlFilter: filter, resourceTypes: ['websocket'] }
    }))
  ];

  // Prioritet 1: billedblokering (sættes på pause i frikvarterer)
  const rulesImageBlock = isRelaxTime ? [] : blockedImageKeywords.flatMap(keyword => {
    const subPatterns = splitTopLevelAlternations(keyword, 3);
    return subPatterns.map(pattern => {
      const regex = sanitizeRegexPattern(pattern);
      return regex ? {
        id: nextId++, priority: 1, action: { type: 'block' },
        condition: { regexFilter: regex, resourceTypes: ['image'] }
      } : null;
    });
  }).filter(Boolean);

  // Prioritet 4: admin super-hvidliste (trumfer alt)
  const uniqueSuperAllowlist = Array.from(new Set(adminSuperAllowlist.map(cleanDomain).filter(Boolean)));
  const rulesAdminSuperAllow = uniqueSuperAllowlist.map(site => {
    const filter = sanitizeUrlFilter(site);
    return filter ? {
      id: nextId++, priority: 4, action: { type: 'allow' },
      condition: { urlFilter: filter, resourceTypes: ALL_RESOURCE_TYPES }
    } : null;
  }).filter(Boolean);

  const allRules = [
      ...rulesStandardBlock,
      ...rulesStandardAllow,
      ...rulesForceBlock,
      ...rulesGoogleAiMode,
      ...rulesUrlInPath,
      ...rulesProxyResources,
      ...rulesImageBlock,
      ...rulesAdminSuperAllow
  ];

  // Sikkerhedscheck: Chrome har en max grænse på 5000 dynamiske regler. Skal der skæres, skæres der i de mindst vigtige:
  // højeste prioritet (admin-hvidliste, fast spærring) bevares først, og standardblokeringer (inkl. fjernlisten) skæres sidst fra.
  if (allRules.length > 4999) {
      console.warn(`NetShield: ${allRules.length} regler overskrider grænsen! Beskærer til 4999.`);
      allRules.sort((x, y) => y.priority - x.priority);
      allRules.length = 4999;
  }

  if (allRules.length > 0) {
    try {
        await chrome.declarativeNetRequest.updateDynamicRules({ addRules: allRules });
        console.log(`NetShield: ${allRules.length} DNR-regler aktive. Pausetid: ${isRelaxTime ? 'JA' : 'NEJ'}`);
        await chrome.storage.local.set({ dnrStatus: "SUCCESS", count: allRules.length });
    } catch (e) {
        console.error("NetShield Fejl: Kunne ikke opdatere alle regler samlet. Forsøger regel for regel...", e);
        const failedRules = [];
        for (const rule of allRules) {
            try {
                await chrome.declarativeNetRequest.updateDynamicRules({ addRules: [rule] });
            } catch (ruleErr) {
                failedRules.push({ id: rule.id, regex: rule.condition?.regexFilter, err: ruleErr.message });
                console.warn(`NetShield: Sprang over ugyldig DNR-regel (ID ${rule.id}):`, ruleErr.message);
            }
        }
        await chrome.storage.local.set({ dnrStatus: "FALLBACK", error: e.message, failedRules: failedRules });
    }
  }
}

// Tjek mod skolesider og hvidlister

function isSafeSchoolUrl(urlStr) {
    if (!urlStr) return false;
    const lowerUrl = urlStr.toLowerCase();
    // Google Sites med unblocked games må aldrig undtages som sikre skolesider
    if ((lowerUrl.includes('sites.google.com/view/') || lowerUrl.includes('sites.google.com/site/')) && /(?:unbl[o0]ck|bypass|sh1mmer|turbowarp|ubg\d+|ubg-?\w+|classroom-?[567]x|thegamecompilation|totallyscience|definitelyscience|3kh0|selenite|(?:free|online|arcade|html5|flash|web|crazy|cool|fun|top|best|secret|school|hacked|premium)[-_]?games?|games?[-_]?(?:unblock|hub|portal|arcade|free|online|zone|room|play|mirror|compilation|collection)|(?:play|online)[-_]?games?|slope-?(?:game|unblocked|io|\d)|retro-?bowl|eaglercraft|cookie-?clicker|1v1|smash-?karts|krunker|shell-?shock|drift-?hunters|geometry-?dash|paper-?io|bitlife|moto-?x3m|basket-?random|soccer-?random|run-?3|vex-?[3-8]|cluster-?rush|friday-?night-?funkin|subway-?surfers|tunnel-?rush|drive-?mad|poly-?track|snow-?rider)/i.test(lowerUrl)) {
        return false;
    }
    const coreSchoolSites = [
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

        // Læringsspil og -platforme (samme 25 som i scanner_signatures.js & allowed_sites.js)
        'calculalo.app', 'mathsisfun.com', 'arcademics.com', 'sheppardsoftware.com', 'mathgametime.com', 'mathchimp.com', 'multiplication.com', 'phonicsbloom.com',
        'playgeography.com', 'fuelthebrain.com', 'ducksters.com', 'duckenglish.com', 'mes-games.com', 'geographygames.app', 'classtools.net',
        'education.com', 'sumdog.com', 'rekenen.nl', 'minipret.nl', 'typingmaster.com', 'typingclub.com', 'wordwall.net', 'learningapps.org',
        'blooket.com', 'gimkit.com',

        // Offentlige medier, samfund, trivsel & rådgivning
        'dr.dk', 'www.dr.dk', 'folkeskolen.dk', 'sundhed.dk', 'sexlinien.dk', 'sexogsamfund.dk', 'ugesex.dk', 'duda.dk',
        'tv2.dk', 'tvmidtvest.dk', 'bornsvilkar.dk', 'brd.dk', 'redbarnet.dk', 'medieraadet.dk', 'cyberhus.dk', 'headspace.dk',
        'skoleidraet.dk', 'ft.dk', 'folketinget.dk', 'eu.dk', 'dlf.org'
    ];
    try {
        let hostname = '';
        try {
            const parsed = new URL(urlStr.includes('://') ? urlStr : 'http://' + urlStr);
            hostname = parsed.hostname.toLowerCase();
        } catch(e) {
            hostname = (urlStr || '').toLowerCase().trim();
        }
        if (!hostname) return false;

        // Steder hvor hvem som helst kan lægge egen kode/HTML op (elever kan hoste spil og proxies her).
        // Disse får aldrig automatisk "fredet"-status, så indholdsscanneren stadig må reagere.
        const untrustedHosting = ['sites.google.com', 'googleusercontent.com', 'script.google.com', 'storage.googleapis.com', 'media.blooket.com'];
        if (untrustedHosting.some(d => hostname === d || hostname.endsWith('.' + d))) return false;

        const isMatch = (domain) => {
            if (!domain) return false;
            const d = domain.toLowerCase().trim();
            return hostname === d || hostname.endsWith('.' + d);
        };
        
        // 1. Tjek den hårde hvidliste af skolesider
        if (coreSchoolSites.some(isMatch)) return true;
        
        // 2. Tjek den lokale tilladte liste (allowed_sites.js)
        if (localAllowedSites.some(site => isMatch(cleanDomain(site)))) return true;
        
        // 3. Tjek den fjernsynkroniserede CSV tilladte liste
        if (cachedRemoteAllows.some(site => isMatch(cleanDomain(site)))) return true;
        
        // 4. Tjek den Google Admin-styrede Super-hvidliste (TRUMFER ALT)
        if (cachedAdminSuperAllowlist.some(site => isMatch(cleanDomain(site)))) return true;
        
        return false;
    } catch(e) {
        return false;
    }
}

// Beskeder fra content script

// Gemmer de seneste 40 scanner-blokeringer med begrundelse, så en administrator kan se HVORFOR en side blev
// blokeret (chrome://extensions -> NetShield -> service worker -> Application -> Storage -> recentBlocks).
// Vises bevidst ikke for eleverne, så de ikke lærer hvad der udløser en blokering.
async function rememberBlock(tabUrl, frameUrl, message) {
  try {
    const { recentBlocks = [] } = await chrome.storage.local.get(['recentBlocks']);
    recentBlocks.unshift({
      kind: 'scanner',
      time: new Date().toISOString(),
      tab: (tabUrl || '').slice(0, 200),
      frame: (frameUrl || '').slice(0, 200),
      reason: message.reason,
      why: message.why || '',
      signals: Array.isArray(message.signals) ? message.signals.slice(0, 10) : [],
      ai: message.ai && typeof message.ai === 'object' ? { p: message.ai.p, top: Array.isArray(message.ai.top) ? message.ai.top.slice(0, 6) : [], added: !!message.ai.added } : undefined
    });
    await chrome.storage.local.set({ recentBlocks: recentBlocks.slice(0, 40) });
  } catch (e) {}
}

// TESTLOG (kun i en udpakket/udvikler-installation): onRuleMatchedDebug findes kun dér, aldrig i Chrome Web Store-udgaven.
// Her noteres også blokeringer fra listerne (regler), som scanneren ellers ikke ser, i samme liste som scanner-blokeringerne.
// På blokeringssiden vises de seneste poster med en knap, der kopierer dem, så de kan sendes videre. Elever ser aldrig noget af det.
const NS_DEV = !!(chrome.declarativeNetRequest && chrome.declarativeNetRequest.onRuleMatchedDebug);
try { chrome.storage.local.set({ ns_dev: NS_DEV }); } catch (e) {}
let devRules = new Map(), devRulesAt = 0;
async function devRuleFor(id) {
  if (!devRules.has(id) || Date.now() - devRulesAt > 20000) {
    try { devRules = new Map((await chrome.declarativeNetRequest.getDynamicRules()).map(r => [r.id, r])); devRulesAt = Date.now(); } catch (e) {}
  }
  return devRules.get(id);
}
if (NS_DEV) {
  chrome.declarativeNetRequest.onRuleMatchedDebug.addListener(async (info) => {
    try {
      const rule = await devRuleFor(info.rule.ruleId);
      if (!rule || !rule.action || (rule.action.type !== 'redirect' && rule.action.type !== 'block')) return;   // hvidlisteregler logges ikke
      const c = rule.condition || {};
      const { recentBlocks = [] } = await chrome.storage.local.get(['recentBlocks']);
      recentBlocks.unshift({
        kind: 'regel',
        time: new Date().toISOString(),
        tab: (info.request.url || '').slice(0, 200),
        frame: (info.request.url || '').slice(0, 200),
        reason: 'liste',
        why: ({ 1: 'standard-liste (spil/trends/egne lister)', 3: 'fast spærring (proxy m.m.)' })[rule.priority] || ('prioritet ' + rule.priority),
        signals: [(c.urlFilter || c.regexFilter || '?').slice(0, 120)]
      });
      await chrome.storage.local.set({ recentBlocks: recentBlocks.slice(0, 40) });
    } catch (e) {}
  });
}

// Lokal AI-model (ns_model.js + ns_model.bin)
// Sidens content script sender et "snapshot" (titel, tekst, links ...). Vi svarer med sandsynligheder for
// proxy / spil / spil-omtale / skole / andet. Alt sker her på maskinen; intet sendes ud og intet gemmes.
const codeCache = new Map();
let aiModelPromise = null;
function loadAIModel() {
  if (!aiModelPromise) {
    aiModelPromise = fetch(chrome.runtime.getURL('ns_model.bin'))
      .then(r => r.arrayBuffer())
      .then(buf => globalThis.NS_AI.parseModel(buf))
      .catch(e => { aiModelPromise = null; throw e; });
  }
  return aiModelPromise;
}
async function getAiMode() {
  let mode = 'on';
  try { const m = await chrome.storage.managed.get({ aiMode: 'on' }); mode = m && m.aiMode; } catch (e) {}
  if (mode !== 'assist') mode = (mode === 'off') ? 'off' : 'on';
  return mode;
}
async function classifySnapshot(snapshot) {
  const AI = globalThis.NS_AI;
  const mode = await getAiMode();
  if (mode === 'off') return { ok: false, off: true };
  const model = await loadAIModel();
  const t0 = Date.now();
  // Kode-læseren: content scriptet sender de første ca. 100 kB af sidens egne scripts; her tælles ordene, og teksten smides straks væk
  if (Array.isArray(snapshot.codeTexts)) {
    try {
      const texts = snapshot.codeTexts.slice(0, 12).map(t => String(t).slice(0, 120000));
      const key = texts.map(t => t.length + ':' + t.slice(0, 48) + t.slice(-24)).join('|');       // samme scripts som sidst: genbrug optællingen (spørgsmålene kommer flere gange pr. side)
      let code = codeCache.get(key);
      if (!code) { code = AI.codeTokens(texts); codeCache.set(key, code); if (codeCache.size > 8) codeCache.delete(codeCache.keys().next().value); }
      snapshot.code = code;
    } catch (e) {}
  }
  const codeInfo = snapshot.codeInfo || null;
  delete snapshot.codeTexts; delete snapshot.codeInfo;
  const feats = AI.featurize(snapshot, model.D, true, { useExtra: !!model.use_extra });
  const r = AI.predict(model, feats);
  const p = {};
  for (const k of Object.keys(r.p)) p[k] = Math.round(r.p[k] * 1000) / 1000;
  const top = AI.explain(model, feats, r.best, 6).map(([n, w]) => n + ':' + w.toFixed(2));
  // Kun til test: hvis testopsætningen har sat aiDebug, gemmes hver vurdering (værtsnavn + sandsynligheder, aldrig sidens tekst)
  try {
    const { aiDebug } = await chrome.storage.local.get(['aiDebug']);
    if (aiDebug) {
      const { aiLog = [] } = await chrome.storage.local.get(['aiLog']);
      aiLog.push({ t: Date.now(), host: snapshot.host, path: String(snapshot.path || '').slice(0, 80), p, top, code: snapshot.code ? { n: snapshot.code.n, kb: snapshot.code.kb } : null, ci: codeInfo, ms: Date.now() - t0 });
      await chrome.storage.local.set({ aiLog: aiLog.slice(-3000) });
    }
  } catch (e) {}
  // Dækkeside (familie-uafhængigt tegn, ikke modellens sandsynlighed): ren brochureside uden kode, hvor næsten alle links ikke fører nogen steder hen,
  // titlens ord ikke findes i værtsnavnet, og værtsnavnet ikke har skole-tegn. Se SCANNER.md (v4.7.2).
  // v5.1: tillader også højst 3 harmløse analyse-/UI-scripts og højst 1 tom/dummy ikke-afsendende formular (ingen url/search/password).
  const jf = new Set(feats.jf || []);
  const decoyC = snapshot.c || {};
  const decoyScripts = Array.isArray(snapshot.scripts) ? snapshot.scripts : [];
  const decoyForms = Array.isArray(snapshot.forms) ? snapshot.forms : [];
  const BENIGN_DECOY_SCRIPT_RE = /(?:gtag|googletagmanager|google-analytics|jquery|bootstrap|tailwind|fontawesome|cloudflareinsights|plausible|alpine|unpkg|jsdelivr|cdnjs|polyfill)/i;
  const BAD_DECOY_FORM_RE = /\b(?:url|website|search|password|passwd|pass)\b/i;
  const nonBenignScripts = decoyScripts.filter(u => !BENIGN_DECOY_SCRIPT_RE.test(String(u || ''))).length;
  const dummyFormsOk = decoyForms.length <= 1 && decoyForms.every(fm => {
    const act = Array.isArray(fm) ? String(fm[0] || '').trim() : '';
    const ftxt = Array.isArray(fm) ? String(fm[1] || '') : '';
    return (!act || act === '#' || /^javascript:/i.test(act)) && !BAD_DECOY_FORM_RE.test(ftxt);
  });
  const strictDecoy = jf.has('anchornav') && jf.has('static') && jf.has('thov:0') && !jf.has('eduH') && !jf.has('eduTLD');
  const relaxedDecoy = jf.has('anchornav') && jf.has('thov:0') && !jf.has('eduH') && !jf.has('eduTLD') &&
    (decoyC.textLen | 0) >= 600 && !(decoyC.iframe | 0) && !(decoyC.inputUrl | 0) &&
    (decoyC.form | 0) <= 1 && (decoyC.script | 0) <= 3 && nonBenignScripts === 0 && dummyFormsOk;
  const decoy = strictDecoy || relaxedDecoy;
  return { ok: true, mode, p, best: r.best, thr: model.thr || null, top, decoy };
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message && message.action === "aiMode") {
    getAiMode().then(mode => sendResponse({ mode }), () => sendResponse({ mode: 'on' }));
    return true;
  }
  if (message && message.action === "aiClassify") {
    const tabUrl = sender.tab?.url || '';
    if (!message.snapshot || typeof message.snapshot !== 'object' || isSafeSchoolUrl(tabUrl) || isSafeSchoolUrl(sender.url || '')) { sendResponse({ ok: false }); return; }
    classifySnapshot(message.snapshot).then(sendResponse, () => sendResponse({ ok: false }));
    return true;                                   // svaret kommer asynkront
  }
  if (message.action === "violationDetected") {
    const tabUrl = sender.tab?.url || '';
    const frameUrl = message.frameUrl || sender.url || '';

    // Kun selve siden/framen og fanens URL tæller som "fredet". Referrer bruges IKKE:
    // hver side man kommer til fra en Google-søgning har google.com som referrer, og
    // ville ellers altid blive undtaget fra scanning (spil/proxy fundet via søgning slap igennem).
    // Cross-site iframes (fx Gangetabeller.dk -> Tafeldiploma.nl) er stadig dækket via tabUrl.
    if (isSafeSchoolUrl(tabUrl) || isSafeSchoolUrl(frameUrl)) {
        console.log(`NetShield: Ignorerer overtrædelse på fredet skole-URL: ${frameUrl || tabUrl} (Årsag: ${message.reason})`);
        return;
    }

    if (message.reason === "game" && isRelaxTimeGlobal) {
        console.log(`NetShield: Tillader spil på ${sender.tab?.url} (Pausetid er aktiv)`);
        return;
    }

    if (sender.tab && sender.tab.id) {
      console.log(`NetShield: Blokerer ${sender.tab.url} (Årsag: ${message.reason}, Frame: ${frameUrl})`);
      rememberBlock(sender.tab.url, frameUrl, message);
      chrome.tabs.update(sender.tab.id, { 
        url: chrome.runtime.getURL("blocked.html") 
      });
    }
  }
});

// Blokering af lokale HTML-filer (file://)

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === 'complete' || changeInfo.url) {
    const url = (tab.url || '').toLowerCase();
    const pathNoQuery = url.split('?')[0].split('#')[0];

    // Bloker mistænkelige lokale HTML-filer (kun .html / .htm / .xhtml for ikke at ramme lektier i PDF, DOCX osv.)
    if (pathNoQuery.startsWith('file:') && (pathNoQuery.endsWith('.html') || pathNoQuery.endsWith('.htm') || pathNoQuery.endsWith('.xhtml'))) {
      const suspiciousFileKeywords = [
          'helios', 'unblock', 'proxy', 'ultraviolet',
          'incognito', 'interstellar', 'rammerhead', 'scramjet', 'holy-unblocker',
          'nebula', 'selenite', 'anura', 'offline-proxy',
          'kazwire', 'sh1mmer', 'rigtools', 'croxyproxy', 'womginx', 'corrosion',
          'bare-mux', 'baremux', 'tomphttp', 'titaniumnetwork', 'hypertabs',
          'dogeub', 'doge-unblocker', 'shadowtab', 'daydreamx', 'asteroid-proxy', 'node-unblocker',
          'eaglercraft', '3kh0', 'totallyscience', 'definitelyscience', 'classroom6x', 'classroom-6x',
          'gn-math', 'gnmath', 'retrobowl', 'retro-bowl', 'cookieclicker', 'cookie-clicker',
          'geometrydash', 'geometry-dash', 'subwaysurfers', 'subway-surfers', 'drifthunters', 'drift-hunters',
          'smashkarts', 'smash-karts', 'krunker', 'shellshock', '1v1lol', '1v1-lol',
          'bitlife', 'motox3m', 'moto-x3m', 'emulatorjs', 'retroarch', 'turbowarp'
      ];
      const fileName = pathNoQuery.split('/').pop();
      let decodedName = fileName;
      try { decodedName = decodeURIComponent(fileName).toLowerCase(); } catch (e) {}
      const hyphenatedName = decodedName.replace(/[\s_]+/g, '-');
      if (suspiciousFileKeywords.some(kw => decodedName.includes(kw) || hyphenatedName.includes(kw)) || /(?:^|[_\-\.\s])(games?|arcade|emulator|unblocked|ubg\d*|poki|crazygames|rom-?pack)(?:[_\-\.\s]|$)/i.test(decodedName)) {
        chrome.tabs.update(tabId, { url: chrome.runtime.getURL("blocked.html") });
      }
    }
  }
});
