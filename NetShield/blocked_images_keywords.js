// Copyright (c) 2026 Mathias Harald Andersen - All Rights Reserved
// NetShield - Proprietær kode (må frit bruges via Chrome Web Store, men ikke kopieres eller genbruges uden tilladelse)
// Filnavn: blocked_images_keywords.js
// Version 1.3 - opdateret med Word Boundaries
// NS-CANARY-ID: 7b8f-9a2c-7r5e-bf63-8201-THISTED-SHIELD
export const blockedImageKeywords = [
  // Generelle NSFW-termer
  "porn",
  "xxx",
  "nsfw",
  "nude",
  "naked",
  "erotic",
  "adult",
  "hentai",
  "buttocks",
  "fetish",
  "pornhub",
  "xvideos",
  "xnxx",
  "brazzers",
  "onlyfans",

  // KORTE, AGGRESSIVE ORD - MED WORD BOUNDARIES ( \\b )
  "\\bsex\\b",
  "\\bbutt\\b",
  "\\bass\\b",
  "\\bboob\\b",
  "\\btits\\b",
  "\\bpussy\\b",
  "\\bcock\\b",
  "\\bcum\\b",

];

