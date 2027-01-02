/** Entities that HTML also accepts without a semicolon, with their code points. */
const LEGACY_ENTITIES = parse(`
AElig c6 AMP 26 Aacute c1 Acirc c2 Agrave c0 Aring c5 Atilde c3 Auml c4 COPY a9 Ccedil c7 ETH d0 Eacute c9
Ecirc ca Egrave c8 Euml cb GT 3e Iacute cd Icirc ce Igrave cc Iuml cf LT 3c Ntilde d1 Oacute d3 Ocirc d4
Ograve d2 Oslash d8 Otilde d5 Ouml d6 QUOT 22 REG ae THORN de Uacute da Ucirc db Ugrave d9 Uuml dc Yacute dd
aacute e1 acirc e2 acute b4 aelig e6 agrave e0 amp 26 aring e5 atilde e3 auml e4 brvbar a6 ccedil e7 cedil b8
cent a2 copy a9 curren a4 deg b0 divide f7 eacute e9 ecirc ea egrave e8 eth f0 euml eb frac12 bd frac14 bc
frac34 be gt 3e iacute ed icirc ee iexcl a1 igrave ec iquest bf iuml ef laquo ab lt 3c macr af micro b5
middot b7 nbsp a0 not ac ntilde f1 oacute f3 ocirc f4 ograve f2 ordf aa ordm ba oslash f8 otilde f5 ouml f6
para b6 plusmn b1 pound a3 quot 22 raquo bb reg ae sect a7 shy ad sup1 b9 sup2 b2 sup3 b3 szlig df thorn fe
times d7 uacute fa ucirc fb ugrave f9 uml a8 uuml fc yacute fd yen a5 yuml ff
`);

/** The other HTML 4 entities and `apos`. Python also knows about 2,000 rarer HTML 5 names. */
const ENTITIES = parse(`
Alpha 391 Beta 392 Chi 3a7 Dagger 2021 Delta 394 Epsilon 395 Eta 397 Gamma 393 Iota 399 Kappa 39a Lambda 39b
Mu 39c Nu 39d OElig 152 Omega 3a9 Omicron 39f Phi 3a6 Pi 3a0 Prime 2033 Psi 3a8 Rho 3a1 Scaron 160 Sigma 3a3
Tau 3a4 Theta 398 Upsilon 3a5 Xi 39e Yuml 178 Zeta 396 alefsym 2135 alpha 3b1 and 2227 ang 2220 apos 27
asymp 2248 bdquo 201e beta 3b2 bull 2022 cap 2229 chi 3c7 circ 2c6 clubs 2663 cong 2245 crarr 21b5 cup 222a
dArr 21d3 dagger 2020 darr 2193 delta 3b4 diams 2666 empty 2205 emsp 2003 ensp 2002 epsilon 3b5 equiv 2261
eta 3b7 euro 20ac exist 2203 fnof 192 forall 2200 frasl 2044 gamma 3b3 ge 2265 hArr 21d4 harr 2194 hearts 2665
hellip 2026 image 2111 infin 221e int 222b iota 3b9 isin 2208 kappa 3ba lArr 21d0 lambda 3bb lang 27e8
larr 2190 lceil 2308 ldquo 201c le 2264 lfloor 230a lowast 2217 loz 25ca lrm 200e lsaquo 2039 lsquo 2018
mdash 2014 minus 2212 mu 3bc nabla 2207 ndash 2013 ne 2260 ni 220b notin 2209 nsub 2284 nu 3bd oelig 153
oline 203e omega 3c9 omicron 3bf oplus 2295 or 2228 otimes 2297 part 2202 permil 2030 perp 22a5 phi 3c6 pi 3c0
piv 3d6 prime 2032 prod 220f prop 221d psi 3c8 rArr 21d2 radic 221a rang 27e9 rarr 2192 rceil 2309 rdquo 201d
real 211c rfloor 230b rho 3c1 rlm 200f rsaquo 203a rsquo 2019 sbquo 201a scaron 161 sdot 22c5 sigma 3c3
sigmaf 3c2 sim 223c spades 2660 sub 2282 sube 2286 sum 2211 sup 2283 supe 2287 tau 3c4 there4 2234 theta 3b8
thetasym 3d1 thinsp 2009 tilde 2dc trade 2122 uArr 21d1 uarr 2191 upsih 3d2 upsilon 3c5 weierp 2118 xi 3be
zeta 3b6 zwj 200d zwnj 200c
`);

// Browsers and Python read these C1 references as Windows-1252.
const WINDOWS_1252 = "\u20ac\x81\u201a\u0192\u201e\u2026\u2020\u2021\u02c6\u2030\u0160\u2039\u0152\x8d\u017d\x8f"
  + "\x90\u2018\u2019\u201c\u201d\u2022\u2013\u2014\u02dc\u2122\u0161\u203a\u0153\x9d\u017e\u0178";

/** Decodes character references like Python's `html.unescape`. */
export function unescapeHtml(text: string): string {
  if (!text.includes("&")) return text;
  return text.replace(/&(#[0-9]+;?|#[xX][0-9a-fA-F]+;?|[^\t\n\f <&#;]{1,32};?)/gu, (reference, body: string) => {
    if (body.startsWith("#")) return decodeNumber(body);
    const name = body.replace(/;$/u, "");
    const exact = LEGACY_ENTITIES.get(name) ?? (body.endsWith(";") ? ENTITIES.get(name) : undefined);
    if (exact != null) return exact;
    for (let length = name.length; length > 1; length -= 1) {
      const prefix = LEGACY_ENTITIES.get(name.slice(0, length));
      if (prefix != null) return prefix + body.slice(length);
    }
    return reference;
  });
}

function decodeNumber(body: string): string {
  const digits = body.replace(/^#|;$/gu, "");
  const code = /^x/iu.test(digits) ? Number.parseInt(digits.slice(1), 16) : Number.parseInt(digits, 10);
  if (code >= 0x80 && code <= 0x9f) return WINDOWS_1252[code - 0x80]!;
  if (code === 0 || (code >= 0xd800 && code <= 0xdfff) || code > 0x10ffff) return "\ufffd";
  // Other control characters and noncharacters are dropped.
  if ((code < 0x20 && ![9, 10, 12, 13].includes(code)) || code === 0x7f) return "";
  if ((code >= 0xfdd0 && code <= 0xfdef) || (code & 0xfffe) === 0xfffe) return "";
  return String.fromCodePoint(code);
}

function parse(source: string): ReadonlyMap<string, string> {
  const fields = source.trim().split(/\s+/u);
  const entities = new Map<string, string>();
  for (let index = 0; index < fields.length; index += 2) {
    entities.set(fields[index]!, String.fromCodePoint(Number.parseInt(fields[index + 1]!, 16)));
  }
  return entities;
}
