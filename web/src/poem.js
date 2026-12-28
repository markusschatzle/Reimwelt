// ---------------------------------------------------------------------------
// Text analysis for the poem editor: syllables, stress, meter, rhyme scheme and
// the outline of the next line. Pure functions, no React, no network. Word data
// (`info`) comes from POST /api/analyze.
// ---------------------------------------------------------------------------

// Must stay in step with _RE_POEM_WORD in api.py.
const WORD = "['’]?\\p{L}+(?:['’]\\p{L}*)*";
const TOKEN_RE = new RegExp(`_+|${WORD}`, "gu");

export function wordsOf(text) {
  return [...text.matchAll(TOKEN_RE)].map((m) => m[0]).filter((t) => t[0] !== "_");
}

// ---------------------------------------------------------------------------
// Language
// ---------------------------------------------------------------------------

/**
 * Detect the language from the first verse. Every word votes with its frequency
 * in each language, so "hat" (common in German, rare in English) counts for
 * German although it exists in both. Short first verses borrow the next ones.
 */
export function detectLang(text, words) {
  const score = { de: 0, en: 0 };
  let known = 0;
  for (const line of text.split("\n")) {
    for (const w of wordsOf(line)) {
      const entry = words[w];
      if (!entry || (!entry.de && !entry.en)) continue;
      known += 1;
      for (const lang of ["de", "en"]) {
        if (!entry[lang]) continue;
        // log scale → 0…1, same as freqNorm(); a rare word still beats no word
        score[lang] += Math.max(0.05, (Math.log10(entry[lang].freq + 1e-9) + 9) / 9);
      }
    }
    if (known >= 3) break;
  }
  if (known === 0) return null;
  return score.en > score.de ? "en" : "de";
}

/** True if the lexicon doesn't know the word in `lang` (see api.py). */
export function needsFallback(entry, lang) {
  if (!entry || entry[lang]) return false;
  return !Object.values(entry).some((i) => i.freq >= 1e-6);
}

// ---------------------------------------------------------------------------
// Syllables
// ---------------------------------------------------------------------------

const NUCLEI = {
  de: /aa|ee|oo|ie|ei|ai|ey|ay|au|äu|eu|[aeiouyäöüàáâèéêëíîïóôúû]/g,
  en: /ai|au|aw|ay|ea|ee|ei|eu|ew|ey|ie|oa|oe|oi|oo|ou|ow|oy|ue|ui|[aeiouyäöüéèê]/g,
};
const CONSONANT_UNITS = /sch[rw]?|ch|ck|ph|th|sh|qu|str|spr|[bdfgkpt]r|kn|zw|./g;
const EN_FINAL_LE = /[bcdfgkptz]le$/;
const DE_ONSET = /^(?:sch[lmnrtw]?|[bfgkp]l|[bdfgkpt]r|st?r?|sp[lr]?|pf[lr]?|kn|gn|zw|qu|tr)$/;
const PREFIX = /^(ver|zer|ent|emp|er|ge|be)/;

function findNuclei(w, lang) {
  return [...w.matchAll(NUCLEI[lang] || NUCLEI.de)]
    .map((m) => ({ at: m.index, len: m[0].length }))
    .filter(({ at }) => {
      if (w[at] === "u" && w[at - 1] === "q") return false;
      return !(w[at] === "y" && at === 0 && /[aeiou]/.test(w[1] || ""));
    });
}

function dropNucleus(w, nuclei, lang) {
  const last = nuclei[nuclei.length - 1];
  if (lang === "en" && w[last.at] === "e" && last.len === 1 && /^e[sd]?$/.test(w.slice(last.at))) {
    nuclei.pop();
    return;
  }
  // Two vowels in a row spoken as one syllable: Na-tion, Li-nie
  for (let i = nuclei.length - 2; i >= 0; i--) {
    if (nuclei[i].at + nuclei[i].len === nuclei[i + 1].at) {
      nuclei[i].len += nuclei[i + 1].len;
      nuclei.splice(i + 1, 1);
      return;
    }
  }
  const mute = nuclei.findIndex((n, i) => i > 0 && n.len === 1 && w[n.at] === "e");
  nuclei.splice(mute > 0 ? mute : nuclei.length - 1, 1);
}

function addNucleus(w, nuclei) {
  // A vowel pair spoken separately: The-a-ter, be-en-den
  for (let i = nuclei.length - 1; i >= 0; i--) {
    if (nuclei[i].len > 1) {
      const { at, len } = nuclei[i];
      nuclei.splice(i, 1, { at, len: 1 }, { at: at + 1, len: len - 1 });
      return true;
    }
  }
  // Syllable without a written vowel: rhy-thm
  const last = nuclei[nuclei.length - 1];
  const at = w.length - 1;
  if (last && at <= last.at + last.len - 1) return false;
  nuclei.push({ at, len: 1 });
  return true;
}

/** Split a word into `count` written syllables (fewer if it is too short). */
export function splitSyllables(word, count, lang = "de", stress = "") {
  const w = word.toLowerCase();
  if (count <= 1 || w.length < 2) return [word];
  const nuclei = findNuclei(w, lang);
  while (nuclei.length > count) dropNucleus(w, nuclei, lang);
  while (nuclei.length < count && addNucleus(w, nuclei));

  const cuts = [];
  for (let i = 0; i < nuclei.length - 1; i++) {
    const from = nuclei[i].at + nuclei[i].len;
    const cluster = w.slice(from, nuclei[i + 1].at);
    const units = cluster.match(CONSONANT_UNITS) || [];
    let cut = nuclei[i + 1].at - (units.length ? units[units.length - 1].length : 0);
    if (i === 0 && lang === "de" && stress[0] !== "1") {
      const prefix = w.match(PREFIX);
      if (prefix && prefix[0].length >= from && prefix[0].length <= nuclei[1].at) {
        cut = prefix[0].length; // ge-blieben, ver-än-dern
      }
    } else if (
      lang === "de" &&
      units.length > 1 &&
      stress[i] === "0" &&
      w.slice(cuts[i - 1], from) === "ge" &&
      DE_ONSET.test(cluster)
    ) {
      cut = from; // zu-rück-ge-blieben
    } else if (lang === "en" && i === nuclei.length - 2 && EN_FINAL_LE.test(w)) {
      cut = w.length - 3; // ta-ble
    }
    cuts.push(cut);
  }
  const out = [];
  let start = 0;
  for (const cut of cuts) {
    out.push(word.slice(start, cut));
    start = cut;
  }
  out.push(word.slice(start));
  return out;
}

/**
 * Clean up a stress pattern from the lexicon. eSpeak writes "durch" as dʊɐç,
 * which counts as two syllables, so German words can't have more syllables than
 * written vowels. With several primary stresses only the last one is fixed.
 */
function cleanStress(stress, word, lang) {
  let s = stress;
  if (lang === "de") {
    const vowels = (word.toLowerCase().replace(/qu/g, "q").match(/[aeiouyäöüàáâèéêëíîïóôúû]/g) || []).length;
    while (vowels > 0 && s.length > vowels && s.includes("0")) {
      const after = s.search(/[12]0/);
      const cut = after >= 0 ? after + 1 : s.indexOf("0");
      s = s.slice(0, cut) + s.slice(cut + 1);
    }
  }
  const main = s.lastIndexOf("1");
  s = s.slice(0, Math.max(main, 0)).replace(/1/g, "2") + s.slice(Math.max(main, 0));
  return s.length === 1 ? "1" : s;
}

/** Stress guess for words the database and eSpeak don't know (yet). */
function guessStress(word, lang) {
  const w = word.toLowerCase();
  const nuclei = findNuclei(w, lang);
  if (lang === "en" && nuclei.length > 1 && /[^aeiouyl]e$/.test(w)) nuclei.pop();
  const n = nuclei.length;
  if (n === 0) return "";
  if (n > 1 && lang === "de" && PREFIX.test(w)) return "01".padEnd(n, "0");
  return "1".padEnd(n, "0");
}

// ---------------------------------------------------------------------------
// Meter
// ---------------------------------------------------------------------------

// One-syllable words that normally don't carry a beat. Everything else with one
// syllable leans towards being stressed; the meter of the line decides.
const WEAK = {
  de: new Set(
    ("der die das den dem des ein eine einen einem einer eines ich du er sie es wir ihr mich dich sich mir dir ihm ihn uns euch " +
      "mein dein sein und oder aber doch denn dass daß wenn weil als wie ob so zu in im an am auf aus bei beim mit nach von vom vor für um zum zur durch " +
      "ist bin bist sind war hat hab wird man nur auch noch schon da ja nun was wer wo nicht").split(" "),
  ),
  en: new Set(
    ("the a an i you he she it we they me him her us them my your his its our their and or but nor if as than that so to of in on at by for from with " +
      "is am are was were be been has have had do does did will would shall should can could may might must not no there").split(" "),
  ),
};

const FEET = [
  { meter: "iamb", foot: "01" },
  { meter: "trochee", foot: "10" },
  { meter: "dactyl", foot: "100" },
  { meter: "amphibrach", foot: "010" },
  { meter: "anapest", foot: "001" },
];

/**
 * Best regular meter for a line. `units` holds one [cost if unstressed, cost if
 * stressed] pair per syllable. Returns null for free rhythms.
 */
function fitMeter(units, preferred) {
  const n = units.length;
  if (n < 4) return null;
  let best = null;
  for (const { meter, foot } of FEET) {
    const pattern = foot.repeat(Math.ceil(n / foot.length)).slice(0, n);
    let cost = meter === preferred ? -0.6 : 0;
    for (let i = 0; i < n; i++) cost += units[i][pattern[i]];
    if (!best || cost < best.cost - 1e-9) best = { meter, pattern, cost };
  }
  return best.cost <= n * 0.2 ? best : null;
}

function unitsFor(token, lang) {
  const { stress, marks, text } = token;
  return [...stress].map((s, i) => {
    if (marks[i] !== undefined) return marks[i] ? [6, 0] : [0, 6];
    if (stress.length === 1) {
      const word = text.toLowerCase().replace(/['’]/g, "");
      return (WEAK[lang] || WEAK.de).has(word) ? [0, 0.6] : [0.7, 0];
    }
    if (s === "1") return [3, 0];
    if (s === "2") return [0.4, 0.1];
    return [0, 1.6];
  });
}

const BEATS = ["", "ein", "zwei", "drei", "vier", "fünf", "sechs", "sieben", "acht"];

export function beatsLabel(pattern) {
  const n = [...pattern].filter((c) => c === "1").length;
  return BEATS[n] ? `${BEATS[n]}hebiger` : `${n}-hebiger`;
}

// ---------------------------------------------------------------------------
// Rhyme
// ---------------------------------------------------------------------------

// Collapse transcription variants (Wiktionary vs. eSpeak) of the same sound …
function soundKey(rhyme) {
  return rhyme
    .replace(/[ˈˌ.]/g, "")
    .replace(/ər|ɜ(?!ː)/g, "ɐ")
    .replace(/ɔø|ɔɪ/g, "ɔʏ")
    .replace(/ɑ/g, "a")
    .replace(/[ʁɾʀɹ]/g, "r")
    .replace(/ː(?:r|ɐ)$/, "ːɐ");
}
// … and the vowel pairs German poets rhyme anyway: Blick/Glück, Freude/Weide
function looseKey(key) {
  return key
    .replace(/ɔʏ/g, "aɪ")
    .replace(/yː/g, "iː")
    .replace(/øː|ɛː/g, "eː")
    .replace(/[ʏy]/g, "ɪ")
    .replace(/œ/g, "ɛ");
}

export function rhymes(a, b) {
  if (!a || !b) return false;
  const keys = (x) => [x.rhyme, x.tail].filter(Boolean).map(soundKey);
  return keys(a).some((ka) =>
    keys(b).some((kb) => ka === kb || looseKey(ka) === looseKey(kb)),
  );
}

const SCHEMES = {
  aa: "Paarreim",
  aabb: "Paarreim",
  abab: "Kreuzreim",
  abba: "Umarmender Reim",
  aabccb: "Schweifreim",
  aabba: "Limerick-Schema",
};

export function schemeName(letters) {
  const map = new Map();
  const norm = letters
    .map((l) => {
      if (!l) return "-";
      if (!map.has(l)) map.set(l, String.fromCharCode(97 + map.size));
      return map.get(l);
    })
    .join("");
  return SCHEMES[norm] || null;
}

// ---------------------------------------------------------------------------
// Hand-set stress marks
// ---------------------------------------------------------------------------

/**
 * Marks are anchored to the character offset of their word. Move them along when
 * text before them changes, drop them when their own word changes.
 */
export function moveMarks(marks, before, after) {
  if (marks.length === 0 || before === after) return marks;
  const max = Math.min(before.length, after.length);
  let head = 0;
  while (head < max && before[head] === after[head]) head++;
  let tail = 0;
  while (
    tail < max - head &&
    before[before.length - 1 - tail] === after[after.length - 1 - tail]
  )
    tail++;
  const shift = after.length - before.length;
  return marks.flatMap((m) => {
    const end = m.start + m.word.length;
    const start = end <= head ? m.start : m.start >= before.length - tail ? m.start + shift : null;
    if (start === null || after.slice(start, start + m.word.length) !== m.word) return [];
    // "Tag" → "Tage": same offset, but no longer the same word
    if (/\p{L}/u.test(after[start + m.word.length] || "")) return [];
    if (/\p{L}/u.test(after[start - 1] || "")) return [];
    return [{ ...m, start }];
  });
}

// ---------------------------------------------------------------------------
// Whole poem
// ---------------------------------------------------------------------------

function parseLine(text, start, words, lang, marks) {
  const tokens = [...text.matchAll(TOKEN_RE)].map((m) => {
    const at = start + m.index;
    if (m[0][0] === "_") return { gap: true, text: m[0], start: at };
    const entry = words[m[0]] || {};
    const other = lang === "de" ? "en" : "de";
    const from = !entry[lang] && entry[other] ? other : lang;
    const info = entry[from] || null;
    const stress = info ? cleanStress(info.stress, m[0], from) : guessStress(m[0], from);
    const parts =
      info?.parts?.length === stress.length
        ? info.parts
        : splitSyllables(m[0], stress.length, from, stress);
    const own = {};
    for (const k of marks) if (k.start === at) own[k.syl] = k.stress;
    return { text: m[0], start: at, lang: from, info, stress, parts, marks: own };
  });
  const wordTokens = tokens.filter((t) => !t.gap);
  return {
    text,
    start,
    tokens,
    blank: text.trim() === "",
    words: wordTokens.length,
    count: wordTokens.reduce((n, t) => n + t.stress.length, 0),
    gap: tokens.find((t) => t.gap) || null,
  };
}

function formTemplate(line, meterOf) {
  if (line.w) return { kind: "words", size: line.w, slots: "w".repeat(line.w), rhyme: null };
  const slots = line.p || "x".repeat(line.n);
  return { kind: "syllables", size: slots.length, slots, meter: line.p ? meterOf(line.p) : null, rhyme: line.r || null };
}

const meterOfPattern = (p) =>
  FEET.find(({ foot }) => foot.repeat(Math.ceil(p.length / foot.length)).slice(0, p.length) === p)?.meter || null;

/**
 * Analyse the poem. Returns { lines, ghosts, stanzas }:
 * - lines[i].syllables carries the resolved stress per syllable
 * - lines[i].template is the outline (from the form or from earlier lines)
 * - lines[i].missing counts the syllables (or words) still to fill
 * - ghosts are the outlines of form lines that aren't written yet
 */
export function analyzePoem({ text, words, lang, marks = [], form = null }) {
  let offset = 0;
  const lines = text.split("\n").map((t) => {
    const line = parseLine(t, offset, words, lang, marks);
    offset += t.length + 1;
    return line;
  });

  const formLines = form
    ? form.stanzas.flatMap((s, si) =>
        s.map((l, i) => ({ ...formTemplate(l, meterOfPattern), opens: si > 0 && i === 0 })),
      )
    : null;

  const stanzas = [];
  let written = 0; // non-blank lines so far
  lines.forEach((line, i) => {
    const isLast = i === lines.length - 1;
    const afterBlank = i === 0 || lines[i - 1].blank;
    if (!line.blank && afterBlank) stanzas.push([]);
    const stanza = line.blank ? null : stanzas[stanzas.length - 1];

    // --- outline ---
    let template = null;
    if (!line.blank || isLast) {
      if (formLines) {
        const k = written % formLines.length;
        const finished = written > 0 && k === 0;
        // An empty line right after a finished form stays empty; one line
        // further down the form starts over.
        if (!line.blank || !(finished || formLines[k].opens) || afterBlank) template = formLines[k];
      } else {
        const prevStanza = stanzas[stanzas.length - (line.blank && afterBlank ? 1 : 2)];
        const here = line.blank && afterBlank ? [] : stanzas[stanzas.length - 1] || [];
        const j = here.length;
        const ref =
          prevStanza?.[j] !== undefined
            ? prevStanza[j]
            : j >= 2
              ? here[j - 2]
              : j === 1
                ? here[0]
                : undefined;
        if (ref !== undefined && lines[ref].count > 0) {
          const src = lines[ref];
          template = {
            kind: "syllables",
            size: src.count,
            slots: src.fit ? src.fit.pattern : src.resolved,
            meter: src.fit?.meter || null,
            rhyme: null,
          };
        }
      }
    }
    line.template = template;
    line.missing = !template ? 0 : Math.max(0, template.size - (template.kind === "words" ? line.words : line.count));
    // Verses often alternate between endings like "Himmel" and "geküsst". One
    // unstressed syllable less at the end is a choice, not a missing word.
    if (!line.gap && line.count > 0 && line.missing === 1 && template.slots.endsWith("0")) line.missing = 0;

    // --- stress ---
    const units = [];
    let gapAt = null;
    for (const t of line.tokens) {
      if (t.gap) {
        if (gapAt === null) {
          gapAt = units.length;
          if (template?.kind === "syllables") for (let g = 0; g < line.missing; g++) units.push([0, 0]);
        }
      } else units.push(...unitsFor(t, lang));
    }
    line.fit = fitMeter(units, template?.meter);
    let u = 0;
    let resolved = "";
    let gapDone = false;
    for (const t of line.tokens) {
      if (t.gap) {
        if (!gapDone && template?.kind === "syllables") u += line.missing;
        gapDone = true;
        continue;
      }
      t.resolved = [...t.stress].map((s, k) => {
        const beat = line.fit ? line.fit.pattern[u] === "1" : null;
        const [c0, c1] = units[u++];
        if (t.marks[k] !== undefined) return t.marks[k] ? 1 : 0;
        // Fixed word stress always stays; the meter only decides the open cases.
        if (t.stress.length > 1 && s !== "2") return s === "1" ? 1 : 0;
        return beat !== null ? (beat ? 1 : 0) : c1 < c0 ? 1 : 0;
      });
      resolved += t.resolved.join("");
    }
    line.resolved = resolved;

    // Slots still open: inside the gap, or after the last word
    line.open = !template || !line.missing
      ? ""
      : template.kind === "words"
        ? "w".repeat(line.missing)
        : gapAt !== null
          ? template.slots.slice(gapAt, gapAt + line.missing)
          : template.slots.slice(line.count);

    const lastWord = line.tokens[line.tokens.length - 1];
    line.end = lastWord && !lastWord.gap ? lastWord : null;
    if (stanza) {
      stanza.push(i);
      line.stanza = stanzas.length - 1;
      line.pos = stanza.length - 1;
      line.formIndex = written;
      written += 1;
    }
  });

  assignLetters(lines, stanzas, formLines);

  // --- form lines that aren't written yet ---
  const ghosts = [];
  if (formLines) {
    const last = lines[lines.length - 1];
    let k = written % formLines.length;
    const started = !(written > 0 && k === 0);
    if (last.blank && last.template) k += 1;
    if (started || (last.blank && last.template)) {
      for (; k < formLines.length; k++) {
        const prevBlank = ghosts.length === 0 && last.blank && !last.template;
        if (formLines[k].opens && !prevBlank) ghosts.push(null);
        ghosts.push(formLines[k]);
      }
    }
  }
  return { lines, ghosts, stanzas };
}

function assignLetters(lines, stanzas, formLines) {
  const all = stanzas.flat();
  // With a form, lines may only rhyme where the form wants it.
  if (formLines) {
    for (const i of all) {
      const line = lines[i];
      line.letter = line.template?.rhyme || null;
      line.rhymed = false;
      if (!line.letter || !line.end) continue;
      const round = Math.floor(line.formIndex / formLines.length);
      line.rhymed = all.some(
        (j) =>
          j !== i &&
          lines[j].end &&
          lines[j].template?.rhyme === line.letter &&
          Math.floor(lines[j].formIndex / formLines.length) === round &&
          rhymes(line.end.info, lines[j].end.info),
      );
    }
    return;
  }
  let next = 0;
  for (const stanza of stanzas) {
    for (const i of stanza) {
      const line = lines[i];
      line.letter = null;
      line.rhymed = false;
      if (!line.end) continue;
      const partner = stanza.find((j) => j < i && lines[j].end && rhymes(lines[j].end.info, line.end.info));
      if (partner === undefined) continue;
      if (!lines[partner].letter) {
        lines[partner].letter = String.fromCharCode(97 + (next++ % 26));
        lines[partner].rhymed = true;
      }
      line.letter = lines[partner].letter;
      line.rhymed = true;
    }
    // Letters should read a, b, … from top to bottom, not in order of discovery.
    const seen = new Map();
    const used = stanza.map((i) => lines[i].letter).filter(Boolean);
    const sorted = [...new Set(used)].sort();
    for (const l of used) if (!seen.has(l)) seen.set(l, sorted[seen.size]);
    for (const i of stanza) if (lines[i].letter) lines[i].letter = seen.get(lines[i].letter);
  }
}

/**
 * What the open end of line `index` could rhyme with, best guess first. Each
 * choice is { sure, end, verse, words }: `end` is the word token it aims at, `verse`
 * the number of its verse, `words` the suggestions with that word first. Two choices mean the scheme is still open:
 * after two verses that don't rhyme, the third can go on as aba or abb.
 * `sure` is false (and `end` null) when `words` is only a list to choose from.
 */
export function rhymeChoices({ lines, stanzas }, index, form) {
  const line = lines[index];
  // A half-written form line doesn't end on its rhyme word yet.
  const usable = (i) => i !== index && lines[i].end && !(form && lines[i].missing > 1);
  const wordsFrom = (ids) => {
    const seen = new Set();
    return ids.filter(usable).flatMap((i) => {
      const w = lines[i].end.text;
      if (seen.has(w.toLowerCase())) return [];
      seen.add(w.toLowerCase());
      return [w];
    });
  };
  const near = stanzas.flat().filter((i) => Math.abs(i - index) <= 8).reverse();
  const unsure = [{ sure: false, end: null, words: wordsFrom(near) }];
  const aimAt = (i, others = near) => ({ sure: true, end: lines[i].end, verse: lines[i].formIndex + 1, words: wordsFrom([i, ...others]) });

  if (form && line.template?.rhyme) {
    const size = form.stanzas.flat().length;
    const round = Math.floor(line.formIndex / size);
    const same = near.filter(
      (i) =>
        usable(i) &&
        lines[i].template?.rhyme === line.template.rhyme &&
        Math.floor(lines[i].formIndex / size) === round,
    );
    return same.length > 0 ? [aimAt(same[0], same)] : [{ ...unsure[0], words: [] }];
  }
  if (form) return unsure;

  const stanza = stanzas[line.stanza] || [];
  const before = stanza.slice(0, line.pos);

  // The gap is mid-verse and the end already rhymes: stay with that rhyme.
  if (line.end && line.gap && line.letter) {
    const partner = stanza.find((i) => usable(i) && lines[i].letter === line.letter);
    if (partner !== undefined) return [aimAt(partner)];
  }

  // The stanza before sets the scheme, as long as this one has followed it so far.
  const prev = stanzas[line.stanza - 1];
  const model = prev && lines[prev[line.pos]]?.letter;
  const follows = before.every((i, j) => {
    const wanted = lines[prev?.[j]]?.letter;
    const k = wanted ? before.findIndex((_, m) => lines[prev[m]]?.letter === wanted) : j;
    return k === j || (lines[i].letter && lines[i].letter === lines[before[k]].letter);
  });
  if (model && follows) {
    const partner = before.find((i, j) => usable(i) && lines[prev[j]]?.letter === model);
    return partner === undefined ? unsure : [aimAt(partner)];
  }

  // Otherwise verses still without a rhyme are up next. The open verse itself
  // doesn't count: its last word so far may rhyme by chance.
  const loose = before.filter(
    (i) =>
      usable(i) &&
      !stanza.some((j) => j !== i && j !== index && lines[i].letter && lines[j].letter === lines[i].letter),
  );
  if (loose.length === 0) return unsure;
  const cross = before[line.pos - 2];
  const first = loose.includes(cross) ? cross : loose[loose.length - 1];
  // Further back than in aabccb, a verse was probably never meant to rhyme.
  const second = loose.filter((i) => i !== first && line.pos - lines[i].pos <= 3).pop();
  return second === undefined ? [aimAt(first)] : [aimAt(first), aimAt(second)];
}

/** Does a word with this stress pattern fit the end of the open slots? */
export function fitsSlots(stress, slots) {
  if (!slots || !stress || stress.length === 1) return true;
  const n = Math.min(stress.length, slots.length);
  const s = stress.slice(-n);
  const t = slots.slice(-n);
  return [...s].every((c, i) => t[i] === "x" || t[i] === "w" || c === "2" || c === t[i]);
}
