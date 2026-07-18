/* nlp.js — fully offline extractive summarizer.
 * No network calls, no API keys. Pure statistical NLP:
 *  - regex-based section detection (Abstract / Introduction / Method / Results / ...)
 *  - word-frequency sentence scoring (Luhn-style extractive summarization)
 *  - frequency-based unigram + bigram keyword extraction
 *  - Flesch-reading-ease-based difficulty estimate
 */

const STOPWORDS = new Set(`a about above after again against all am an and any are aren't as at be
because been before being below between both but by can't cannot could couldn't did didn't do does
doesn't doing don't down during each few for from further had hadn't has hasn't have haven't having
he he'd he'll he's her here here's hers herself him himself his how how's i i'd i'll i'm i've if in
into is isn't it it's its itself let's me more most mustn't my myself no nor not of off on once only
or other ought our ours ourselves out over own same shan't she she'd she'll she's should shouldn't so
some such than that that's the their theirs them themselves then there there's these they they'd
they'll they're they've this those through to too under until up very was wasn't we we'd we'll we're
we've were weren't what what's when when's where where's which while who who's whom why why's with
won't would wouldn't you you'd you'll you're you've your yours yourself yourselves also within thus
however using used use upon may might must shall etc among across per via one two three four five
six seven eight nine ten first second third table figure fig eq equation section paper study
work approach based results result show shows shown showed showing propose proposed method
methods dataset data set model models approach approaches`.split(/\s+/).filter(Boolean));

const HEADER_RULES = [
  { key: "abstract", re: /^abstract$/i },
  { key: "introduction", re: /^(i\.?\s*)?introduction$/i },
  { key: "background", re: /^(\d+\.?\s*)?(related work|prior work|background|literature review)$/i },
  { key: "methodology", re: /^(\d+\.?\s*)?(method(ology)?|approach|methods|proposed method|system design|model architecture)$/i },
  { key: "results", re: /^(\d+\.?\s*)?(experiments?( and results)?|evaluation|results?( and discussion)?|experimental results)$/i },
  { key: "discussion", re: /^discussion$/i },
  { key: "limitations", re: /^limitations?$/i },
  { key: "conclusion", re: /^(conclusions?|summary|concluding remarks|future work)$/i },
  { key: "references", re: /^(references|bibliography|acknowledge?ments?)$/i },
];

function detectHeaderKey(line) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.length > 45) return null;
  const normalized = trimmed.replace(/^[0-9ivxIVX]+[.):]?\s*/, "").trim();
  for (const { key, re } of HEADER_RULES) {
    if (re.test(normalized)) return key;
  }
  return null;
}

function segmentSections(lines) {
  const sections = { preamble: [] };
  let current = "preamble";
  for (const line of lines) {
    const key = detectHeaderKey(line);
    if (key) {
      current = key;
      if (!sections[current]) sections[current] = [];
      continue;
    }
    if (current === "references") continue; // skip bibliography noise
    sections[current].push(line);
  }
  return sections;
}

function tokenizeWords(text) {
  return (text.toLowerCase().match(/[a-z][a-z-]{2,}/g) || []);
}

function buildFrequencies(text) {
  const freq = {};
  for (const w of tokenizeWords(text)) {
    if (STOPWORDS.has(w)) continue;
    freq[w] = (freq[w] || 0) + 1;
  }
  const max = Math.max(1, ...Object.values(freq));
  for (const k of Object.keys(freq)) freq[k] = freq[k] / max;
  return freq;
}

function splitSentences(text) {
  const raw = text.replace(/\s+/g, " ").trim();
  if (!raw) return [];
  const parts = raw.split(/(?<=[.!?])\s+(?=[A-Z0-9"“])/);
  const sentences = [];
  for (let p of parts) {
    p = p.trim();
    if (!p) continue;
    // merge short fragments (likely abbreviation splits) into the previous sentence
    if (p.length < 25 && sentences.length) {
      sentences[sentences.length - 1] += " " + p;
    } else {
      sentences.push(p);
    }
  }
  return sentences.filter((s) => s.split(" ").length >= 4);
}

function scoreSentence(sentence, freq) {
  const words = tokenizeWords(sentence);
  if (!words.length) return 0;
  let score = 0;
  for (const w of words) score += freq[w] || 0;
  return score / Math.sqrt(words.length);
}

function topSentences(text, freq, n, cueRe) {
  const sentences = splitSentences(text);
  if (!sentences.length) return [];
  const scored = sentences.map((s, i) => ({
    s,
    i,
    score: scoreSentence(s, freq) * (cueRe && cueRe.test(s) ? 1.6 : 1),
  }));
  scored.sort((a, b) => b.score - a.score);
  return scored
    .slice(0, n)
    .sort((a, b) => a.i - b.i)
    .map((o) => o.s.length > 320 ? o.s.slice(0, 317) + "…" : o.s);
}

function extractKeywords(fullText, freq) {
  const words = tokenizeWords(fullText);
  const bigramFreq = {};
  for (let i = 0; i < words.length - 1; i++) {
    const w1 = words[i], w2 = words[i + 1];
    if (STOPWORDS.has(w1) || STOPWORDS.has(w2)) continue;
    const bg = w1 + " " + w2;
    bigramFreq[bg] = (bigramFreq[bg] || 0) + 1;
  }
  const topBigrams = Object.entries(bigramFreq)
    .filter(([, c]) => c >= 3)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([k]) => k);

  const usedWords = new Set(topBigrams.join(" ").split(" "));
  const topUnigrams = Object.entries(freq)
    .sort((a, b) => b[1] - a[1])
    .map(([k]) => k)
    .filter((w) => w.length > 3 && !usedWords.has(w));

  const combined = [...topBigrams, ...topUnigrams].slice(0, 9);
  return combined.map((k) => k.replace(/\b\w/g, (c) => c.toUpperCase()));
}

function countSyllables(word) {
  word = word.toLowerCase();
  if (word.length <= 3) return 1;
  word = word.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, "");
  word = word.replace(/^y/, "");
  const matches = word.match(/[aeiouy]{1,2}/g);
  return matches ? matches.length : 1;
}

function estimateDifficulty(text) {
  const sentences = splitSentences(text);
  const words = text.match(/[A-Za-z]+(?:'[A-Za-z]+)?/g) || [];
  if (!sentences.length || !words.length) return "Intermediate";
  const avgWordsPerSentence = words.length / sentences.length;
  const totalSyllables = words.reduce((sum, w) => sum + countSyllables(w), 0);
  const avgSyllablesPerWord = totalSyllables / words.length;
  const flesch = 206.835 - 1.015 * avgWordsPerSentence - 84.6 * avgSyllablesPerWord;
  if (flesch >= 55) return "Beginner-friendly";
  if (flesch >= 30) return "Intermediate";
  return "Advanced";
}

const CUES = {
  contributions: /\bwe (propose|present|introduce|show|demonstrate|develop|design|build)\b|\bour (main )?contribution/i,
  results: /\b\d+(\.\d+)?\s?%|\bp\s?[<=]\s?0?\.\d+|\baccuracy\b|\boutperform|\bimprove(s|d)?\b|\bstate-of-the-art\b/i,
  limitations: /\blimitation|\bhowever\b|\bfuture work\b|\bdoes not\b|\bfail(s|ed)?\b|\bwe note that\b|\bwe acknowledge\b/i,
};

/**
 * Build a structured summary from extracted PDF lines, entirely offline.
 * @param {string[]} lines - text lines in reading order
 * @returns {object} same shape as the previous LLM-based summary
 */
function computeSummary(lines) {
  const fullText = lines.join(" ").replace(/\s+/g, " ").trim();
  const freq = buildFrequencies(fullText);
  const sections = segmentSections(lines);
  const textOf = (key) => (sections[key] || []).join(" ");

  const abstractText = textOf("abstract");
  const introText = textOf("introduction");
  const preambleText = textOf("preamble");
  const backgroundText = textOf("background");
  const methodText = textOf("methodology");
  const resultsText = textOf("results");
  const discussionText = textOf("discussion");
  const limitationsText = textOf("limitations");
  const conclusionText = textOf("conclusion");

  const overviewSource = abstractText || preambleText || introText || fullText;
  const overview = topSentences(overviewSource, freq, 3).join(" ") ||
    "Not enough extractable text to generate an overview.";

  const contribSource = introText || abstractText || preambleText || fullText;
  let contributions = topSentences(contribSource, freq, 4, CUES.contributions);
  if (!contributions.length) contributions = topSentences(overviewSource, freq, 3);

  const methodSource = methodText || backgroundText;
  const methodology = methodSource
    ? topSentences(methodSource, freq, 3).join(" ")
    : "No distinct methodology section was detected in this document.";

  const resultsSource = resultsText || discussionText;
  const results = resultsSource
    ? topSentences(resultsSource, freq, 3, CUES.results).join(" ")
    : "No distinct results section was detected in this document.";

  const limSource = limitationsText || discussionText || conclusionText;
  const limitations = limSource
    ? topSentences(limSource, freq, 2, CUES.limitations).join(" ")
    : "No explicit limitations were stated in the extracted text.";

  const conclusionSource = conclusionText || discussionText || overviewSource;
  const conclusion = topSentences(conclusionSource, freq, 2).join(" ");

  const keywords = extractKeywords(fullText, freq);
  const difficulty = estimateDifficulty(fullText);

  return {
    overview,
    key_contributions: contributions,
    methodology,
    results,
    limitations,
    conclusion,
    keywords,
    difficulty,
  };
}

function guessTitle(lines, fallback) {
  for (const line of lines) {
    const l = line.trim();
    if (l.length > 8 && l.length < 200 && !/^abstract$/i.test(l)) return l;
  }
  return fallback;
}

if (typeof module !== "undefined") {
  module.exports = { computeSummary, guessTitle, splitSentences, tokenizeWords, buildFrequencies, segmentSections };
}
