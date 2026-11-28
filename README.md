# NetShield

NetShield er en Chrome-udvidelse til skolers Chromebooks og Chrome-computere. Den er lavet til at blokere proxyer, VPN-sider, spilsider og AI-tjenester i undervisningstiden, uden at skolens egne sider og læringsplatforme bliver ramt.

Tanken bag NetShield er, at almindelige blokeringslister hurtigt halter bagefter. Der dukker hele tiden nye spilsider, proxy-domæner og Google Sites-kopier op, så NetShield kombinerer faste regler med en lokal sidescanner og en lille lokal AI-model direkte i browseren.

## Hvad NetShield gør

### Proxyer, VPN og spilsider
NetShield kigger ikke kun på adressen, men også på selve siden, mens den indlæses:
- Blokerer kendte og ukendte proxy-motorer og deres WebSocket-forbindelser (bl.a. Ultraviolet, Scramjet, Bare-Mux, Epoxy, Libcurl, Wisp og Rammerhead), også når de ligger på nye domæner.
- Genkender browserspil ud fra spilmotorer (fx Unity, Godot, Construct, Phaser, GDevelop, RPG Maker, TurboWarp og Eaglercraft), sidens opførsel, slørede scripts samt skjulte iframes og `about:blank`/`srcdoc`-sider.
- Fanger Google Sites, der bliver brugt til spil og proxyer, uden at blokere almindelige skolesider på Google Sites.
- Har en lille lokal AI-model indbygget, som hjælper med at fange nye og skjulte spil- og proxysider, der ikke står på nogen liste.

### AI-tjenester og søgemaskiner
- Blokerer AI-chatbots som ChatGPT, Claude, Gemini, NotebookLM, Perplexity og Copilot ud af boksen.
- Skjuler AI-oversigter og AI-knapper i Google-søgning, så eleverne stadig beholder den normale "Alle"-fane med ordbog, lommeregner og faktabokse. Dækker også Bing Copilot og Ecosia.

### Skolesider og pausetider
- Danske skolesystemer, forlag og læringssider (bl.a. Aula, Lectio, MinUddannelse, itslearning, Gyldendal, Clio, Alinea og MatematikFessor) er undtaget, så de ikke bliver blokeret ved en fejl, heller ikke når de viser indhold i iframes.
- Administratoren kan sætte faste pausetider i Google Admin, så spil og underholdning automatisk åbner i frikvartererne, mens proxyer og NSFW forbliver blokeret.

## Styring via Google Admin

Udvidelsen er bygget til at blive rullet ud via Google Admin ved hjælp af `schema.json`. Her kan IT-afdelingen bl.a. styre:
- `remoteBlocklistUrl` og `remoteAllowlistUrl`: egne sort- og hvidlister fra fx Google Sheets eller en tekstfil.
- `adminBlockedRegex`: blokering af bestemte ord eller mønstre på tværs af domæner.
- `adminSuperAllowlist`: en overordnet hvidliste, der trumfer alt andet i udvidelsen (både lister, scanner og AI), hvis en vigtig skoleside skal åbnes med det samme.
- `allowanceWindows`: tidsrum til pauser/frikvarterer.
- `aiMode`: om den lokale AI skal stå på `on`, `assist` eller `off`.
- `schoolName`: valgfrit skolenavn på blokeringssiden.

## Privatliv

Alt i NetShield kører lokalt i browseren. Der bliver ikke logget eller sendt browserhistorik, søgninger eller elevoplysninger til nogen servere. Der er intet login, ingen statistik og ingen sporing.

## Installation

Version 5.1.0 kommer snart i Chrome Web Store:
[Installer NetShield fra Chrome Web Store](https://chromewebstore.google.com/detail/netshield/giihajigclffejnamppnoocgchebmagm)

## Kildekode og AI-modellen

Selve den lokale AI-model og træningen af den bliver ikke lagt ud på GitHub. Det skyldes, at der er lagt rigtig meget arbejde i modellen, og at den ellers bare kan kopieres direkte over i andre projekter eller bruges til at finde huller i filteret.

Resten af koden her i repoet følger licensen i `LICENSE`, hvor navn og copyright-notits skal blive stående ved videre brug. Hvis en skole eller kommune har spørgsmål eller vil høre mere om opsætning i Google Admin, er I altid velkomne til at tage kontakt.

Udviklet i Thisted.
