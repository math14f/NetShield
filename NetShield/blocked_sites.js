// Copyright (c) 2026 Mathias Harald Andersen - All Rights Reserved
// NetShield - Proprietær kode (må frit bruges via Chrome Web Store, men ikke kopieres eller genbruges uden tilladelse)
// Filnavn: blocked_sites.js
// Filnavn: blocked_sites.js
// Version 3.1 - Optimeret med nøgleord fra snedsted skole liste' og research fra mig

export const blockedSites = [
  // Proxy, VPN og omgåelse
  "pr[o0]xy|proxies|proxfree", // Fanger alle former for 'proxy'
  "proxysite|kproxy|croxy",
  "unbl[o0]ck(er|ing)?|blockaway|siteunblocker", // Fanger alt med 'unblock'
  "bypass|bypassi",
  "webtunnel|trycloudflare|ngrok|localtunnel|loca\\.lt",
  "hideip|hideme|hide\\.me", // Alt med 'hide'
  "hidemyass|hide\\.mn|hidester",
  "vpn|atlasvpn|cyberghost|expressvpn", // Fanger 'vpn' og store brands
  "windscribe|tunnelbear|hotspotshield|psiphon|ultrasurf|torproject|hidemy\\.name",
  "nordvpn|protonvpn|privatevpn",
  "surfshark|ipvanish",
  "browser\\.lol|webvm|cloudvm|browserling", // Cloud browsere
  "shadowpc|now\\.gg|replit", // Remote desktops & kodnings-bagdøre
  "codesandbox|glitch|geforcenow",
    "turbowarp|sh1mmer\\.me", // Kendte skole-exploits
  "rammerhead|kazwire|selenite|scramjet",
  "ultraviolet|interstellar|bare-mux|wisp-proxy",
  "holy-?unblocker|holyub",
  "nebulaproxy|nebula-network",
  "metallicproxy|metallic\\.eu",
  "asteroid-?(?:proxy|browser|unblocker)|astroid-?proxy",
  "wisp-server|bare-server|epoxy-?(?:proxy|transport)|womginx",
  "useincognito|incognitoweb",
  "shadowtab|anuraos|anura\\.pro",
  "filterbypass|megaproxy|plainproxy|turbohide",
  "whoer\\.net",
  "hyperbeam|neverinstall|kasmweb",

  // AI-værktøjer (chat og billeder)
  "chatgpt|gpt-?4|gpt-?3|gpt-3\\.5", // Alt med GPT
  "openai|gemini", // Store AI-modeller (claude/you/poe m.fl. ligger i blockedDomains)
  "copilot|perplexity|grok",
  "aistudio.google", // Google's AI-værktøj
  "huggingface", // AI-platforme
  "deepai",
  "midjourney|dall-e|stable-?diffusion", // Billed-generatorer
  "bluewillow|nightcafe",
  "writesonic|synthesia|quillbot", // Skrive- og studie-AI'er
  "character\\.ai|blackbox\\.ai|deepseek", // Chatbots & AI-værktøjer
  "janitorai\\.com|civitai\\.com",
  "kimi\\.ai|kimi\\.moonshot",
  "qwen|monica\\.im|chatgot",
  "brainly|chegg|mathway|photomath|smodin", // Lektiehjælp & opgaveløsere
  "chatpdf|studyx|questionai|coursehero|symbolab",
  "crushon|spicychat|yodayo|chub\\.ai",

  // Sociale medier, chat og fora
  "tiktok|douyin", //  den kinesiske version
  "snapchat",
  "instagram",
  "facebook",
  "discord",
  "reddit",
  "twitch",
  "twitter",
  "telegram",
  "whatsapp",
    "9gag",
  "omegle", // Random chat
  "chatrandom|emeraldchat|joingy",
    "patreon|onlyfans", // 18+ af hvad jeg siger platforme
  "quora|substack", // Forum/blog platforme
  
  // Spil og spilsider
  "spilxl|gratisspil|bgames", // Store spil-portaler (poki/kizi/friv ligger i blockedLabels)
  "miniclip",
  "coolmathgame|crazygames|addictinggames", // Flere portaler
  "newgrounds|gamejolt|gamepix|gamedistribution|playgama|silvergames|kbhgames",
  "steampowered|steamcommunity",
  "armorgames|kongregate|mousebreaker",
  "roblox|fortnite|minecraft|epicgames", // Store spil
  "slither|cookie-?clicker", // Specifikke populære spil
  "paper-?io|amogus|amongus",
  "selenite|3kh0|classroom-?6x|totallyscience",
  "eaglercraft|smashkarts|shellshock|krunker",
  "retro-?bowl|drift-?hunters|monkey-?ball",
    "csgo|dmarket", // CS:GO skin gambling
  "skinport|skinsmonkey",
  "definitelyscience.com",
    "ubg\\d+|ubg-?\\d+|ubg365|ubg98|ubg77|ubg66",
  "basket-?random|soccer-?random|volley-?random|boxing-?random",
  "bitlife",
  "motox3m|moto-?x3m",
      "monkey-?mart",
  "tiny-?fishing",
  "crossy-?road",
  "cluster-?rush",
  "drive-?mad",
  "poly-?track",
  "snow-?rider",
  "freezenova",
  "subway-?surfers",
  "bad-?ice-?cream",
  "fireboy-?and-?watergirl",
  "twoplayergames",
  "geometry-?dash",

  // Streaming og shopping
  "netflix|disneyplus|viaplay", // Streaming-tjenester
  "primevideo|hbomax",
  "putlocker|solarmovie|fmovies|123movies", // Pirat-sider
  "myflixer|cineb|soap2day|sflix",
  "1337x|piratebay|rarbg", // Torrent-sider
  "crunchyroll|pluto\\.tv|tubitv|popcornflix", // Gratis (distraherende) streaming
  "ebay|alibaba|aliexpress", // Store shopping-sider
  "zalando",
  "adidas|hummel|jackjones", // Tøj-brands
  "calvinklein|samsoe",
  "bilka|fotex|elgiganten", // Dansk butikker
  "proshop|coolshop",
  
  // Porno og NSFW
  // Generelle termer og sikre mønstre
  "porn|xxx|nsfw|adultfriendfinder|adult-?(?:cam|tube|video|movie|chat|dating|site)",
  "erotic|hentai|rule34",
  "sex-?(?:video|film|chat|cam)",
  "sex-?(?:billeder|pics|stories|tube)",
  "sex-?(?:movies|games|dating)",
  "\\bcum\\b|\\bfap\\b",

  // Aylo & WGCZ Major Adult Tubes (opdelt i små RE2 DFA-optimerede grupper)
  "xvideos|xnxx|pornhub|brazzers",
  "redtube|xhamster|spankbang|eporner",
  "tnaflix|youporn|beeg|tube8",
  "txxx|tubegalore|daftsex|heavy-r",
  "realitykings|bangbros|digitalplayground|twistys",
  "keezmovies|spankwire|naughtyamerica",
  "javlibrary|javbus|missav|jable\\.tv",

  // Hentai, Manga & Erotic Art Archives
  "nhentai|hanime\\.tv|hentaihaven",
  "e-hentai|exhentai|gelbooru",
  "danbooru|sankakucomplex|e621\\.net|furaffinity",

  // Creator Leaks, OnlyFans & Erotic Content Aggregators
  "onlyfans|fansly|loyalfans|fanvue",
  "coomer\\.(?:su|party)|kemono\\.(?:su|party)",
  "fapello|simpcity\\.su|erome\\.com|bunkr\\.(?:site|la)",

  // Live Adult Cam Portaler
  "chaturbate|stripchat|livejasmin|camsoda",
  "bongacams|myfreecams|cam4|camwhores",
  "flirt4free|streamate|jerkmate|imlive",
  "adultwork|fancentro|manyvids|babestation",
  "xlovecam|amateur\\.tv",

  // Erotiske & Ucensurede AI Chatbots
  "crushon|spicychat|janitorai|janitor\\.ai",
  "dreamgf|muah\\.ai|tavernai|sillytavern",
  "characterhub|novelai|yodayo|chub\\.ai",
  "venus\\.chub|pephop\\.ai|moemate\\.io",
  "nastia\\.ai|botify\\.ai|kindroid\\.ai|charstar\\.ai",
    "civitai\\.com|promptchan|pornpen|seduced\\.ai",

  // Chok- og ekstreme sider
  "goatse|tubgirl|lemonparty|meatspin|2girls1cup",

  // Gambling og betting
  // Generelle sikre spiltermer (med ordbegrænsning)
  "\\bgambling\\b|\\bcasino\\b|\\bcasinos\\b|\\bkasino\\b|\\bkasinoer\\b|\\bspillehal\\b",
  "\\bbetting\\b|\\bbookmaker\\b|\\bbookmakers\\b|\\boddset\\b",
  "\\bpoker\\b|\\broulette\\b|\\bblackjack\\b|\\bslotmachine\\b",
  "\\bnetbet\\b|\\bbetfair\\b|\\bbetsson\\b|\\bbetway\\b",

  // Danske Spil, Monopoler & Statsgodkendte Lotterier
  "danskespil\\.dk|klasselotteriet\\.dk|landbrugslotteriet\\.dk",
  "varelotteriet\\.dk|jackpotlotteriet\\.dk|tivolicasino\\.dk",

  // Danske Hovedlicenser (Spillemyndigheden A-Z)
  "bet365|unibet|leovegas|pokerstars",
  "888sport|888casino|888poker",
  "nordicbet|spilnu|spillehallen|mrgreen",
  "betfair|casumo|royalcasino|kapowcasino",
  "valhallacasino|campobet|expekt",
  "mariacasino|casinostuen",

  // Yderligere licenser & mærker (Punycode xn--rd25-gra for rød25.dk)
  "bet25\\.dk|derby25\\.dk|roed25\\.dk|rod25\\.dk",
  "xn--rd25-gra\\.dk|casinogo\\.dk|spilleboden|dansk777",
  "spildansknu|spilleautomaten|onecasino",
  "mrvegas|videoslots|megariches|casinoaction",
  "cashpoint\\.dk|casinohouse|tombola\\.dk|tipwin",
  "vbet\\.dk|betano\\.dk|spreadex\\.dk|marathonbet",
  "bingo\\.dk|spilhuset\\.dk",

  // Skill on Net Licens-Portefølje (40+ Danske Brands - opdelt til RE2 DFA-grænse)
  "playojo|simbagames|lunacasino|clemensspillehal",
  "slotsmagic|megacasino|eucasino|queenvegas",
  "gentingcasino|bacanaplay",
  "44aces|ahtigames|casinoandfriends|drueckglueck",
  "eurokingclub|euromania|finlandiacasino|geckoplay",
  "knightslots|lordping|luckylouis|luckymeslots",
  "luckyniki|luckyvegas|megawayscasino|metalcasino",
  "miamijackpots|parisvegasclub|playjango|playkasino",
  "playmillion|playtoro|primescratchards|primeslots",
  "royalbet|royale500|slingo\\.com|slotstars",
  "swiftcasino|turbonino|vegaswinner|winlandia",
  "zebrawins",

  // Globale Crypto, Offshore & Uregulerede Kasinoer
    "roobet|rollbit|duelbits",
  "gamdom|rainbet|bovada|1xbet",
  "betonline|mybookie|ignitioncasino",
  "wildcasino|slots\\.lv|cafecasino|22bet",
  "20bet|cloudbet|bitcasino|sportsbet\\.io",
  "betfury|betwinner|melbet",
  
  // CS:GO, CS2 & Esports Skin Gambling
  "csgoempire|csgoroll|500\\.casino|datdrop",
  "hellcase|farmskins|rustclash|clash\\.gg",
  "bandit\\.camp|csgolounge|key-drop|csgobig",
  "csgo|dmarket|skinport",
  "skinsmonkey",

  // Smart nummereret væddemålsmønster (f.eks. bet365, bet25)

  // Nyopdagede spil- og gambling-sider
  "schplay|falconlink",
  "gameforge\\.com|www\\.g5\\.com"
];


// Label-match: korte/tvetydige ord, som kun må matche et helt
// domæne-led (evt. adskilt med bindestreg og/eller efterfulgt af tal):
//   friv.com, www.friv5.com, play-slope.net  -> blokeret
//   frivillig.dk, systemudvikling.dk, tekniker.dk -> IKKE blokeret
export const blockedLabels = [
  // Spil-portaler og spil
  "poki", "kizi", "friv", "agame", "y8", "y9", "a10", "y100",
  "agar", "slope", "run-?3", "vex-?[3-8]", "\\d{1,2}v\\d{1,2}", "gn-?math",
  "bonk", "diep", "zombs", "surviv", "skribbl", "gartic", "deeeep",
  // AI
  // Shopping, streaming, tøj
  "amazon", "wish", "shein", "temu", "nike", "power", "ganni",
  // Social / forum
  "bereal", "boom", "pip",
  // Gambling
  "bet\\d{2,}", "betus"
];

// Domæne-match: matcher domænet og underdomæner
// (aldrig i stien eller i søgestrengen på andre sider).
export const blockedDomains = [
  // Farm-domæner (offentlige proxy-lister, 2026-11-15): domæner med mange listede proxy-/lokke-underdomæner (scripts/build_farm_rules.py)
  "voidshouldmakemelinkmaker.space", "becasuniversitarias.org", "bridgeportmath.org", "fukushimastudy.org", "lervs.ro", "myk.sh", "meowd.rest", "wikidelia.net", "sunny.lat", "medicalscience.academy", "deepee.com", "cthulhu.li", "berugy.hu", "calebx.org", "zubex.net", "casaskrater.cl", "rusticrivergear.com", "vjason.com", "ctx.cl", "gcpservicios.cl", "zdertis.net", "srivaishnavam.org.au", "383.li", "tribeoftwo.com", "bumon.ar", "reformarchive.com", "monedita.cl", "eclipsecastellon.net", "confiarriendo.cl", "glamourfreaks.com", "garoli.com.mx", "bostoncareercounselor.com", "krepche.com", "albrightscycling.com", "recreatinganew.com", "beltfrog.com", "cyberninja.ie", "bakeryos.net", "streetdirectory.sg", "nextcomm.com.ar", "notariamelipilla.cl", "it123.net", "paken.net", "flyredwing.ru", "art-motel.com", "learningatschool.website", "tozsugianto.com", "pisi.cat", "corea.is", "rinet.ai", "kwgranitecountertops.com", "hdply.com", "academinctools.pw", "gressvikbmx.no", "japan.is", "warna.ch", "justinsteiger.com", "romppais.ca", "agrointegral.cl", "viapointpos.com", "saladandgo-menu.info", "parcomunica.com", "gandhinagar.com", "dila.cl", "inmobiliariamardelplata.com", "roje.com.br", "dllontop.org", "50friends.com.mx", "pulsaudio.ro", "besmartnow.my", "duckit.site", "joyforeveryone.online", "lllogan.live", "lllogan.space", "lllogan.work", "schoolducks.site", "altimiras-chile.cl", "nis3.ro", "xcel.ch", "hosteriafutaleufu.cl", "babypos.hk", "renaca.com", "grahammurryinsuranceagency.com", "ng1.uk", "cuetara.name", "glenoriebakery.com.au", "robertschulze.name", "comaschitech.com", "orbitmc.lol", "hadtea.com",
  // Farm-domæner (offentlige lister, 2026-11-25, --min 5, nul blind-lækage):
  "sciencevictory.com", "ajh.boats", "hotelconsuladoinn.com", "imaginelearningmath.com",
  "infotechnology.com", "dinprima.ro", "graphicon.ru", "gpu74.ru", "sentinet.co.za",
  "jtlanguage.com", "eclipsecastellon.com", "klccc.co.uk", "echofx.com",
  // Farm-domæner (--min 4, nul blind-lækage):
  "vaizer.cl", "drbijaytamang.com.np", "strongson.com", "casadotricolor.com.br",
  "mantavyagajjar.com", "cascadesterling.com",
  "bamastuff.com", "sanjayparajuli.com.np",
  "arionskyclub.com", "2660010.com", "aseguratuvehiculost.com", "creographix.at",
  "karjase.ee", "tiatex.com", "recepist.fi", "polden21vek.ru", "bryankrawetz.com",
  "fppagos.com", "thongthaitextile.com", "childeducation.site", "hesgoaler.com",
  "rammerheadproxies.gq", "task4z.dpdns.org", "missiongreenway.org",
  // enkelte værter på Tranco 100k-1M domæner (--min 4):
  "class-room.baselinux.net", "dashboardd.baselinux.net", "morn4.baselinux.net",
  "xn--unup4y.baselinux.net", "admin.mobiolink.comksdf.bg.geek.nz", "autu.bg.geek.nz",
  "bdangozm.bg.geek.nz",
  // enkelte værter på ægte domæner med misbrugte underdomæner
  "boldfocus1915.govt.hu", "bravehub6998.govt.hu", "bravepage2490.govt.hu", "bulls.best.govt.hu", "crispdesk1325.govt.hu", "democrat.govt.hu", "essay-writing-test.govt.hu", "essay-writing.govt.hu", "eytik.govt.hu", "h9bd871.govt.hu", "help-me-learn.govt.hu", "igu.govt.hu", "learn-help-me.govt.hu", "lkx.govt.hu", "lsbull.govt.hu", "mwdpp.govt.hu", "national-society-of-the-natural-world.govt.hu", "neverdackdownneverwhat.govt.hu", "republican.govt.hu", "science-tungtung.govt.hu", "solidpath2667.govt.hu", "taxes.govt.hu", "usexecutivebranchinformation.govt.hu", "wep.govt.hu", "weslack.govt.hu", "whatthesigmund.govt.hu", "xn--sg4a9a4a5j3i.govt.hu", "youaresosamige.govt.hu", "zka.govt.hu", "zyfchessstudying.govt.hu", "clever.data.airlinemeals.net", "doge452238.airlinemeals.net", "frogies23445980.airlinemeals.net", "newdropsdaily.airlinemeals.net", "nthr.airlinemeals.net", "primegrammar.airlinemeals.net", "qxkct.airlinemeals.net", "rapidgrammar.airlinemeals.net", "sharpgeo.airlinemeals.net", "tasty.how-to-cook.airlinemeals.net", "ypqsc.airlinemeals.net", "bayy.dinocol.co.uk", "gujg.dinocol.co.uk", "jryy.dinocol.co.uk", "monocal.dinocol.co.uk", "rvwn.dinocol.co.uk", "snia.dinocol.co.uk", "wlakp.dinocol.co.uk", "www.youtube.com.dinocol.co.uk",
  // AI
  "claude.ai", "anthropic.com", "you.com", "poe.com", "duck.ai", "jasper.ai", "replicate.com", "mistral.ai", "meta.ai",
  // Sociale / chat
  "x.com", "t.me", "messenger.com", "ome.tv", "monkey.app", "vero.co", "medium.com", "max.com", "hbo.com",
  // Kodning-hosting der bruges til spil/proxy (github.com selv er IKKE blokeret)
  "github.io", "gitlab.io", "githack.com",
  // Spil
  "itch.io", "cs.money", "4j.com", "y10.com", "definitelyscience.com",
  // Gambling
  "bwin.dk", "bwin.com", "comeon.dk", "comeon.com", "ice36.dk", "ice36.com",
  "stake.com", "stake.dk", "stake.bet", "stake.games", "stake.us", "stake.community",
  "shuffle.com", "king.com", "bc.game", "boom.dk", "pip.dk",
  // Erotiske AI-chatbots
  "candy.ai", "kupid.ai", "chai-research.com", "chai.ml",
  // Proxy / VPN
  "hola.org", "translate.goog"
];

// ADRESSE-I-ADRESSEN: server-side proxies (node-unblocker, Rammerhead, mange web-proxies) viser den besøgte side på en
// adresse der indeholder en hel webadresse: /proxy/https://example.com/, /<session>/https://x, /p/<base64 af https://...>.
// Blokeres FØR siden indlæses. Skolens hvidliste vinder stadig (samme prioritet: tillad slår blokér).
export const blockedUrlInPath = {
  regexes: [
    { regex: "^https?:\\/\\/[^\\/?#]+\\/[^?#]*(?:https?:\\/\\/|https?%3a%2f%2f)", caseSensitive: false },
    // base64 af "https://" / "http://" som sti-led (store/små bogstaver betyder noget her)
    { regex: "^https?:\\/\\/[^\\/?#]+\\/(?:[^?#]*\\/)?(?:aHR0cHM6Ly|aHR0cDovL)", caseSensitive: true }
  ],
  // Legitime tjenester der bruger adresse-i-adressen (arkiver, AMP, læse-tjenester)
  excludedDomains: ["archive.org", "archive.ph", "archive.is", "archive.today", "ampproject.org", "jina.ai", "webcache.googleusercontent.com"]
};
