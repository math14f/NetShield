// Copyright (c) 2026 Mathias Harald Andersen - All Rights Reserved
// NetShield - Proprietær kode (må frit bruges via Chrome Web Store, men ikke kopieres eller genbruges uden tilladelse)
// Dette er HVIDLISTEN.
// Domæner og nøgleord på denne liste vil ALDRIG blive blokeret,
// selvom de indeholder et ord fra sortlisten.

export const allowedSites = [
  // === Grundlæggende Systemer & Login ===
  "aula.dk",                  // Kommunikation i folkeskolen
  "lectio.dk",                // Udbredt på gymnasier (skema, afleveringer etc.)
  "studica.dk",               // Anvendes på nogle gymnasier i stedet for Lectio
  "unilogin.dk",              // Fælles login til mange af skolernes tjenester
  "broker.unilogin.dk",       // Del af Uni-Login infrastrukturen
  "idp.unilogin.dk",          // Del af Uni-Login infrastrukturen
  "stil.dk",                  // Styrelsen for It og Læring (UniLogin SSO redirect mitunilogin.stil.dk)
  "skoleintra.dk",            // SkoleIntra kommunikationsplatform
  "mitid.dk",                 // Nødvendigt for login på mange offentlige sider
"login.alineadigital.dk", 

  // === Læringsplatforme ===
  "minuddannelse.net",        // Læringsplatform, udbredt i mange kommuner
  "meebook.com",              // Digital læringsplatform
  "easyiq.dk",                // Tilbyder bl.a. SkolePortal og Meddelelsesbog
  "kmd.dk",                   // Leverandør af bl.a. administrative systemer som KMD Nexus
"folkeskolen.dk",
"tvmidtvest.dk",
"tv2.dk",
"sundhed.dk",
"sexlinien.dk",
"ordnet.dk",
"sexogsamfund.dk",
"wikipedia.org",
  // === Google Workspace & Microsoft Office 365 ===
  "google.com",           // Google basissystemer (Prioritet 3 forceBlockSites styrer AI/søgninger)
  "docs.google.com",      // Google Docs (Dokumenter)
  "sheets.google.com",    // Google Sheets (Regneark)
  "slides.google.com",    // Google Slides (Præsentationer)
  "forms.google.com",     // Google Forms (Spørgeskemaer)
  "drive.google.com",     // Google Drive (Filer og mapper)
  "classroom.google.com", // Google Classroom (Undervisningsplatform)
  "mail.google.com",      // Gmail
  "meet.google.com",      // Google Meet (Videomøder)
  "calendar.google.com",  // Google Calendar
  "sites.google.com",     // Google Sites (Hjemmesider)
  "keep.google.com",      // Google Keep (Noter)
  "jamboard.google.com",  // Google Jamboard (Digital tavle)
  "translate.google.com", // Google Translate
  "microsoft.com",
  "office.com",
  "office365.com",
  "teams.microsoft.com",
  "sharepoint.com",
  "onedrive.com",
  "live.com",
  "learn.microsoft.com", // Adgang til Office 365 (Word, PowerPoint, Excel, Teams)

  "accounts.google.com",  // Essentiel for al login og kontostyring
  "googleapis.com",       // Henter data og funktionalitet til næsten alle Google-apps
  "gstatic.com",          // Henter "statisk" indhold som billeder, ikoner og kode
  "googleusercontent.com",// Viser bruger-uploadet indhold (f.eks. billeder i Docs/Slides)
  "ggpht.com",            // Bruges ofte til profilbilleder og andet billedindhold
  "fonts.googleapis.com", // Henter skrifttyper, så dokumenter ser rigtige ud
  "fonts.gstatic.com",    // Henter selve skrifttype-filerne

  // === Nationale & Tværgående Portaler ===
  "emu.dk",                   // Børne- og Undervisningsministeriets læringsportal
  "ug.dk",                    // UddannelsesGuiden om uddannelser i Danmark
  "optagelse.dk",             // Ansøgningsportal til ungdoms- og videregående uddannelser
  "mitcfu.dk",                // Center for Undervisningsmidlers materialer
  "faktalink.dk",             // Artikelsamling om mange emner
  "forfatterweb.dk",          // Forfatterleksikon
  "historiefaget.dk",         // Fagportal til historie
  "samfundsfaget.dk",         // Fagportal til samfundsfag
  "nota.dk",                  // Nationalbibliotek for mennesker med læsevanskeligheder

  // === Fagportaler & Digitale Læremidler (Grundskole) ===
  "gyldendal-uddannelse.dk",  // Fagportaler fra Gyldendal (fx dansk.gyldendal.dk)
  "alinea.dk",                // Udgiver af digitale læremidler
  "matematikfessor.dk",       // Digital matematikportal (under Alinea)
  "clio.me",                  // En bred vifte af fagportaler (fx dansk-, engelsk-, matematik-, historiefaget.clio.me)
  "grammatip.com",            // Træning af grammatik og sprog
  "restudy.dk",               // Videoundervisning i mange fag
  "biotechacademy.dk",        // Ressourcer til bioteknologi og naturfag

  // === Fagportaler & Digitale Læremidler (Gymnasiet) ===
  "systime.dk",               // Større udbyder af digitale undervisningsmaterialer til gymnasiet
  "lru.dk",                   // Lindhardt og Ringhof Uddannelse
  "praxis.dk",                // Online undervisningsmaterialer, især til erhvervsuddannelser, men også gymnasiet
  "columbus.dk",              // Forlag med materialer til bl.a. historie og oldtidskundskab
  "forlagetcolumbus.dk",      // Forlaget Columbus (omdirigerer til Plenum)
  "forlagetplenum.dk",        // Forlaget Plenum
  "clioonline.dk",            // Clio Online portaler
  "cfu.dk",                   // Center for Undervisningsmidler
  "duda.dk",                  // Skoleportal og materialer
  "skoleporten.dk",           // Kommunal skoleportal
  "skolon.com",               // Digital læringsplatform
  "sofaskolen.dk",            // Alinea fjernundervisning
  "testogprøver.dk",          // Nationale test og prøver (Unicode)
  "webprøver.dk",             // Webprøver (Unicode)

  // === Ordbøger & Opslagsværker ===
  "ordbogen.com",             // Udbredt online ordbog
  "denstoredanske.lex.dk",    // Den Store Danske Encyklopædi
  "lex.dk",
  "filmcentralen.dk",
  "sproget.dk",               // Ressourcer om det danske sprog
  "dsn.dk",                   // Dansk Sprognævn

  // === Værktøjer til Ordblinde ===
  "intowords.com",            // Læse- og skriveværktøj
  "adgangforalle.dk",         // Værktøjer og vejledning til læse- og skrivesvage
  "mv-nordic.com",            // Leverandør af hjælpeværktøjer som CD-ORD og AppWriter

  // === Kreativ Produktion, Præsentation & Samarbejde ===
  "youtube.com",              // Bruges til undervisningsvideoer og elevproduktioner
  "prezi.com",                // Præsentationsværktøj
  "canva.com",                // Grafisk design og præsentationer
  "padlet.com",               // Digital opslagstavle til samarbejde
  "trello.com",               // Projektstyring og samarbejde
  "mindmeister.com",          // Online mindmapping
  "coggle.it",                // Mindmapping og flowchart værktøj
  "scratch.mit.edu",          // Blokprogrammering og spiludvikling
  "bookcreator.com",          // Til at skabe digitale bøger
  "skoletube.dk",             // Platform til produktion, deling og lagring af medier
"findthetune.com", 
  // === Kodning & Teknologi ===
  "developer.chrome.com",               // Bruges i teknologifag og IT
  "code.org",                 // Introduktion til kodning
  "tinkercad.com",            // 3D-design og kodning

  // === Specifikke Fag-apps & Quiz-værktøjer ===
  "geogebra.org",             // Interaktivt matematikværktøj
  "kahoot.com",               // Spilbaseret læringsplatform
  "quizlet.com",              // Læringsværktøj med flashcards og quizzer
  "socrative.com",            // Værktøj til quiz og elevrespons
  "gangetabeller.dk",         // Matematik og gangetræning
  "tafeldiploma.nl",          // Gangetabeller/matematik-ressourcer
  "bvkstatic.com",            // CDN for Gangetabeller / Tafeldiploma
  "uvm.dk",                   // Børne- og Undervisningsministeriet
  "testogproever.dk",         // Nationale test og prøver
  "xn--testogprver-ngb.dk",
  "webproever.dk",            // Webprøver
  "xn--webprver-94a.dk",
  "gyldendal.dk",
  "laerit.dk",
  "frilaesning.dk",
  "frilæsning.dk",
  "xn--frilsning-j3a.dk",
  "lingapps.dk",              // AppWriter / ordblindeværktøj
  "lingapps.com",
  "unoung.dk",
  "meebook.dk",
  "minuddannelse.dk",
  "alineadigital.dk",
  "dramastudio.dk",
  "delightex.com",
  "ahaslides.eu",
  "wevideo.com",
  "thinglink.com",
  "powtoon.com",
  "voicethread.com",
  "denfoerstelaesning.dk",
  "digipuzzle.net",
  "mathplayground.com",
  "skoleskak.dk",
  "skoledu.dk",
  "www.google.com",
  "myaccount.google.com",
  "dr.dk",
  "www.dr.dk",
  "studio.flux3dp.com",

  // === STEM, Videnskab & Avancerede Matematikværktøjer ===
  "desmos.com",               // Desmos Graphing & 3D Calculator
  "phet.colorado.edu",        // PhET Interactive Simulations
  "colorado.edu",             // PhET University of Colorado Boulder domain
  "kahoot.it",                // Kahoot elev-deltagelse (Game PIN)
  "assets-cdn.kahoot.it",     // Kahoot CDN
  "quizlet.live",             // Quizlet Live deltagelse
  "autodesk.com",             // Autodesk SSO til Tinkercad
  "khanacademy.org",          // Khan Academy læringsplatform
  "wolframalpha.com",         // Wolfram Alpha beregningsmotor
  "duolingo.com",             // Duolingo sprogtræning

  // === Gymnasie-, VUC- & Skoleadministrative Systemer ===
  "ludus.dk",                 // Udbredt studieadministrativt system på gymnasier og VUC
  "ludusweb.dk",              // Ludus Web elev- og læreradgang
  "tabulex.dk",               // Tabulex skole- og SFO-administration
  "tabulex.net",
  "tea.dk",                   // Tabulex Elevadministration
  "viggo.dk",                 // Kommunikationsplatform til friskoler og efterskoler
  "kmdnexus.dk",              // KMD Nexus skoleløsninger
  "skoleportal.dk",           // EasyIQ SkolePortal

  // === Digitale Bøger, Læsning & Skolebiblioteker ===
  "bookbites.com",            // National læseapp til folkeskoler
  "bookbites.dk",
  "ereolengo.dk",             // Børnebibliotekernes e-bøger og lydbøger til skoler
  "ereolen.dk",
  "skolekoder.dk",            // Skoletube UniLogin adgangskoder
  "skoleblogs.dk",            // Skoletube elev-blogs

  // === Danske Matematik- & Læringsressourcer ===
  "matematikbanken.dk",       // Matematikopgaver og undervisningsforløb
  "regneregler.dk",           // Formler, regneregler og matematik-hjælp
  "webmatematik.dk",          // Gratis lektiehjælp i matematik fra Matematikcenter
  "matematikkensdag.dk",      // Danmarks Matematiklærerforening
  "matematikfagord.dk",       // Fagordbog i matematik

  // === Danske Fagportaler & Kulturressourcer ===
  "danmarkshistorien.dk",     // Aarhus Universitets historiske kildesamling
  "danskfaget.dk",            // Clio Danskfagportal
  "dansksiderne.dk",
  "geografifaget.dk",         // Clio Geografifagportal
  "biologifaget.dk",          // Clio Biologifagportal
  "fysikkemifaget.dk",        // Clio Fysik/kemi-portal
  "engelskfaget.dk",          // Clio Engelskfagportal
  "tyskfaget.dk",             // Clio Tyskfagportal
  "franskfaget.dk",           // Clio Franskfagportal
  "religionsfaget.dk",        // Clio Religionsfagportal
  "idraetsfaget.dk",          // Clio Idrætsfagportal

  // === Danske Lærebogsforlag ===
  "dafolo.dk",                // Pædagogiske læremidler og skoleudvikling
  "dafolo-online.dk",
  "dpf.dk",                   // Dansk Psykologisk Forlag
  "akademisk.dk",             // Akademisk Forlag uddannelse
  "meloni.dk",                // Forlaget Meloni læremidler
  "straarupogco.dk",          // Letlæsningsbøger og fagbøger til skolen

  // === Samfund, Rådgivning, Sundhed & Demokrati ===
  "ugesex.dk",                // Sex & Samfunds undervisningsuge
  "bornsvilkar.dk",           // Børns Vilkår og Børnetelefonen
  "brd.dk",                   // Børnerådet
  "redbarnet.dk",             // Red Barnets skolematerialer og trivselsforløb
  "medieraadet.dk",           // Medierådet for Børn og Unge (digital dannelse)
  "cyberhus.dk",              // Online rådgivning for unge
  "headspace.dk",             // Gratis rådgivning til unge
  "skoleidraet.dk",           // Dansk Skoleidræt
  "ft.dk",                    // Folketinget undervisning
  "folketinget.dk",
  "eu.dk",                    // Folketingets EU-Oplysning
  "dlf.org",                  // Danmarks Lærerforening
  "skolevalg.dk",             // Det officielle Skolevalg

  // === Læringssystemer (LMS) ===
  "itslearning.com",          // itslearning (bruges af mange kommuner)
  "instructure.com",          // Canvas LMS

  // === Læringsspil og -platforme (DNR Prioritet 2 beskyttelse mod falske blokeringer) ===
  "calculalo.app", "mathsisfun.com", "arcademics.com", "sheppardsoftware.com",
  "mathgametime.com", "mathchimp.com", "multiplication.com", "phonicsbloom.com",
  "playgeography.com", "fuelthebrain.com", "ducksters.com", "duckenglish.com",
  "mes-games.com", "geographygames.app", "classtools.net", "education.com",
  "sumdog.com", "rekenen.nl", "minipret.nl", "typingmaster.com",
  "typingclub.com", "wordwall.net", "learningapps.org", "blooket.com",
  "gimkit.com"
];
