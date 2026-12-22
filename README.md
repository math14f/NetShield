# NetShield

NetShield er en Chrome-udvidelse til skolers Chromebooks og Chrome-computere. Den blokerer proxyer, VPN-sider, spilsider, ulovlig streaming og AI-tjenester i undervisningstiden, uden at skolens egne sider og læringsplatforme bliver ramt.

Tanken bag NetShield er, at almindelige blokeringslister hurtigt halter bagefter. Der dukker hele tiden nye spilsider, proxy-domæner og kopier op, så NetShield kombinerer faste regler med en lokal sidescanner og en lille lokal AI-model direkte i browseren.

## Hvad NetShield gør

### Proxyer, VPN, spilsider og ulovlig streaming
NetShield kigger ikke kun på adressen, men også på selve siden, mens den indlæses:
- Blokerer kendte og ukendte proxy-motorer og deres WebSocket-forbindelser (bl.a. Ultraviolet, Scramjet, Bare-Mux, Epoxy, Libcurl, Wisp og Rammerhead) samt Google Oversæt-omveje (`translate.goog`) og chatrouletter (fx Omegle og Chatrandom).
- Genkender browserspil ud fra spilmotorer (fx Unity, Godot, Construct, Phaser, GDevelop, RPG Maker, TurboWarp og Eaglercraft), sidens opførsel, slørede scripts samt skjulte iframes og `about:blank`/`srcdoc`-sider.
- Fanger Google Sites, der bliver brugt til spil og proxyer, uden at blokere almindelige skolesider på Google Sites.
- Har en indbygget 6-klasses lokal AI-model (3,77 MB), der hjælper med at fange nye og skjulte proxy-, spil- og piratstreamingsider uden at ramme lovlige filmsider og undervisning.

### AI-tjenester og søgemaskiner
- Blokerer AI-chatbots som ChatGPT, Claude, Gemini, NotebookLM, Perplexity og Copilot ud af boksen.
- Styrer Google AI i Google Søgning i 3 niveauer via `googleAiMode` (`block_all` standard, `allow_overviews` eller `allow_all`), så skolen selv kan vælge mellem klassisk søgning uden AI (med ordbog og lommeregner), AI-oversigter uden AI-tilstand eller fuld adgang. Dækker også Bing Copilot og Ecosia.
- Tvinger automatisk SafeSearch på Google, Bing og DuckDuckGo som standard (`enforceSafeSearch`).

### Skolesider og pausetider
- Danske skolesystemer, forlag og læringssider (bl.a. Aula, Lectio, MinUddannelse, itslearning, Gyldendal, Clio, Alinea, Den første læsning og MatematikFessor) er undtaget direkte i udvidelsen.
- Administratoren kan sætte faste pausetider i Google Admin, så spil og underholdning automatisk åbner i frikvartererne, mens proxyer, ulovlig streaming, gambling og voksenindhold/NSFW-billedblokering altid forbliver blokeret.
- Rolig blokeringsside med automatisk lys/mørk tilstand og ekstra sikring mod omgåelse via Tilbage-knappen.

## Styring via Google Admin

Udvidelsen rulles ud via Google Admin med `schema.json`. Opsætning kan laves direkte på **[https://net.skoleos.dk/](https://net.skoleos.dk/)**, hvor du kan styre:
- `remoteBlocklistUrl` og `remoteAllowlistUrl`: egne sort- og hvidlister fra fx Google Sheets eller en tekstfil.
- `adminBlockedRegex`: blokering af bestemte ord eller mønstre på tværs af domæner.
- `adminSuperAllowlist`: en overordnet hvidliste, der trumfer alt andet i udvidelsen.
- `allowanceWindows`: tidsrum til pauser/frikvarterer.
- `aiMode`: om den lokale AI skal stå på `on`, `assist` eller `off`.
- `googleAiMode`: `block_all` (standard), `allow_overviews` eller `allow_all`.
- `enforceSafeSearch`: `true` (standard) eller `false`.
- `schoolName`: valgfrit skolenavn på blokeringssiden.

## Privatliv

Alt i NetShield kører lokalt i browseren. Der logges eller sendes ingen browserhistorik, søgninger eller elevoplysninger til nogen servere. Der er intet login, ingen statistik og ingen sporing.

## Installation

Seneste version: **5.4.0**
- [Installer NetShield fra Chrome Web Store](https://chromewebstore.google.com/detail/netshield/giihajigclffejnamppnoocgchebmagm)
- [Google Admin-konfigurator (net.skoleos.dk)](https://net.skoleos.dk/)

## Nyt i 5.4.0
- Opgraderet lokal AI-model (3,77 MB, 100 % lokal) med skarpere rangering, bedre kalibrering og færre falske blokeringer.
- `googleAiMode` til Google AI i Google Søgning (`block_all`, `allow_overviews`, `allow_all`).
- Rettet opstart-/dvale-fejl ved `allow_all` og `allow_overviews` i Chrome.
- Opdateret opsætningsværktøj på `https://net.skoleos.dk/`.

## Kildekode og AI-modellen

Selve udvidelseskoden, den lokale AI-model og træningen af den bliver ikke lagt ud på GitHub, da der er lagt rigtig meget arbejde i modellen, og fordi den ellers kan kopieres eller bruges til at finde huller i filteret.

Dokumentation og vejledning her i repoet følger licensen i `LICENSE`, hvor navn og copyright-notits skal blive stående ved videre brug. Hvis en skole eller kommune har spørgsmål eller vil høre mere om opsætning i Google Admin, er I altid velkomne til at tage kontakt.

Udviklet i Thisted.
