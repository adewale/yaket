const DEFAULT_MAX_CACHE_SIZE = 20_000;
const CACHE_KEY_SEPARATOR = "\u0000";

type Characters = string | string[];

// BMP strings already support indexing by code point. Only expand strings
// with surrogate pairs, so ordinary comparisons allocate no character arrays.
function codePoints(value: string): Characters {
  return /[\u{10000}-\u{10ffff}]/u.test(value) ? [...value] : value;
}

export interface SimilarityCacheStats {
  distance: number;
  ratio: number;
  sequence: number;
  jaro: number;
}

/**
 * Pluggable cache surface used by the similarity helpers.
 *
 * Each instance owns four bounded `Map`s — one per similarity helper.
 * Pass an instance to a similarity function (or to `KeywordExtractor` via
 * `similarityCache`) to keep cache state isolated from the module-level
 * default and bounded to a smaller `maxSize` if needed.
 */
export interface SimilarityCache {
  readonly distance: Map<string, number>;
  readonly ratio: Map<string, number>;
  readonly sequence: Map<string, number>;
  readonly jaro: Map<string, number>;
  readonly maxSize: number;
  stats(): SimilarityCacheStats;
  clear(): void;
}

/**
 * Creates an isolated LRU similarity cache bounded by `maxSize` (default 20000).
 *
 * Useful for long-running workers that want bounded per-request caches, for
 * tests that need to avoid leaking state into the module-level default, and
 * for benchmarks that need a reset between runs without disturbing other
 * callers.
 */
export function createSimilarityCache(options: { maxSize?: number } = {}): SimilarityCache {
  const maxSize = options.maxSize ?? DEFAULT_MAX_CACHE_SIZE;
  if (!Number.isInteger(maxSize) || maxSize < 1) {
    throw new RangeError(`createSimilarityCache: maxSize must be a positive integer, got ${String(options.maxSize)}`);
  }
  const cache: SimilarityCache = {
    distance: new Map<string, number>(),
    ratio: new Map<string, number>(),
    sequence: new Map<string, number>(),
    jaro: new Map<string, number>(),
    maxSize,
    stats(): SimilarityCacheStats {
      return {
        distance: cache.distance.size,
        ratio: cache.ratio.size,
        sequence: cache.sequence.size,
        jaro: cache.jaro.size,
      };
    },
    clear(): void {
      cache.distance.clear();
      cache.ratio.clear();
      cache.sequence.clear();
      cache.jaro.clear();
    },
  };

  return cache;
}

const defaultCache = createSimilarityCache();

export class Levenshtein {
  /**
   * Returns a normalized Levenshtein similarity ratio.
   */
  static ratio(seq1: string, seq2: string, cache: SimilarityCache = defaultCache): number {
    const key = cacheKey(seq1, seq2);
    const cached = getCached(cache.ratio, key);
    if (cached != null) {
      return cached;
    }

    const ratio = levenshteinSimilarity(seq1, seq2, cache);

    setBoundedCache(cache.ratio, key, ratio, cache.maxSize);
    return ratio;
  }

  /**
   * Returns the exact Levenshtein edit distance in Unicode code points.
   */
  static distance(seq1: string, seq2: string, cache: SimilarityCache = defaultCache): number {
    return cachedDistance(codePoints(seq1), codePoints(seq2), cache, cacheKey(seq1, seq2));
  }
}

/**
 * Normalized Levenshtein similarity helper for deduplication.
 */
export function levenshteinSimilarity(cand1: string, cand2: string, cache: SimilarityCache = defaultCache): number {
  const cand1Chars = codePoints(cand1);
  const cand2Chars = codePoints(cand2);
  const maxLength = Math.max(cand1Chars.length, cand2Chars.length);
  if (maxLength === 0) {
    return 1;
  }

  return 1 - cachedDistance(cand1Chars, cand2Chars, cache, cacheKey(cand1, cand2)) / maxLength;
}

/**
 * Sequence-style similarity used to approximate upstream YAKE's `seqm` dedup behavior.
 */
export function sequenceSimilarity(cand1: string, cand2: string, cache: SimilarityCache = defaultCache): number {
  const key = cacheKey(cand1, cand2);
  const cached = getCached(cache.sequence, key);
  if (cached != null) {
    return cached;
  }

  const result = cand1 === cand2 ? 1 : computeSequence(cand1, cand2);
  setBoundedCache(cache.sequence, key, result, cache.maxSize);
  return result;
}

function computeSequence(cand1: string, cand2: string): number {
  const cand1Chars = codePoints(cand1);
  const cand2Chars = codePoints(cand2);
  if (!passesSequenceFilter(cand1Chars, cand2Chars)) {
    return 0;
  }

  // The filter already requires the shorter length to be at least 40% of the longer.
  const maxLength = Math.max(cand1Chars.length, cand2Chars.length);
  const lengthRatio = Math.min(cand1Chars.length, cand2Chars.length) / maxLength;
  const s1 = cand1.toLowerCase();
  const s2 = cand2.toLowerCase();
  const overlap = jaccard(new Set(s1), new Set(s2));
  if (overlap < 0.2) {
    return 0;
  }

  if (maxLength <= 4) {
    return overlap * lengthRatio;
  }

  const words1 = s1.split(/\s+/).filter(Boolean);
  const words2 = s2.split(/\s+/).filter(Boolean);
  if (words1.length > 1 || words2.length > 1) {
    const wordOverlap = jaccard(new Set(words1), new Set(words2));
    if (wordOverlap > 0.4) {
      return wordOverlap;
    }
  }

  const trigramOverlap = jaccard(trigrams([...s1]), trigrams([...s2]));
  return (0.3 * lengthRatio) + (0.2 * overlap) + (0.5 * trigramOverlap);
}

/**
 * Jaro similarity over Unicode code points, including separate combining marks.
 *
 * Memoized in the supplied `SimilarityCache`. Without an explicit cache
 * argument, the module-level default cache is used, mirroring the other
 * helpers.
 */
export function jaroSimilarity(first: string, second: string, cache: SimilarityCache = defaultCache): number {
  const key = cacheKey(first, second);
  const cached = getCached(cache.jaro, key);
  if (cached != null) {
    return cached;
  }

  const result = first === second ? 1 : computeJaro(codePoints(first), codePoints(second));
  setBoundedCache(cache.jaro, key, result, cache.maxSize);
  return result;
}

/** @internal */
export function computeJaro(first: Characters, second: Characters): number {
  const firstLength = first.length;
  const secondLength = second.length;
  if (firstLength === 0 || secondLength === 0) {
    return 0;
  }

  const matchDistance = Math.max(Math.floor(Math.max(firstLength, secondLength) / 2) - 1, 0);
  // Append matches in first-input order. Keep their original positions in
  // the second input so each position can be claimed only once.
  const firstMatches = new Array<string>(firstLength);
  const secondMatches = new Array<string | undefined>(secondLength).fill(undefined);

  let matches = 0;
  let index = 0;
  for (const char of first) {
    const start = Math.max(0, index - matchDistance);
    const end = Math.min(index + matchDistance + 1, secondLength);

    for (let candidate = start; candidate < end; candidate += 1) {
      if (secondMatches[candidate] !== undefined || char !== second[candidate]) {
        continue;
      }

      firstMatches[matches] = char;
      secondMatches[candidate] = char;
      matches += 1;
      break;
    }

    if (matches === secondLength) {
      break;
    }
    index += 1;
  }

  if (matches === 0) {
    return 0;
  }

  const transpositionCount = countJaroTranspositions(firstMatches, secondMatches, matches);
  return ((matches / firstLength) + (matches / secondLength) + ((matches - transpositionCount) / matches)) / 3;
}

/** @internal */
export function countJaroTranspositions(
  firstMatches: readonly string[],
  secondMatches: readonly (string | undefined)[],
  expectedMatches: number,
): number {
  let mismatches = 0;
  let compared = 0;
  // Stop at the last match or the end of the array, whichever comes first.
  for (const char of secondMatches) {
    if (char === undefined) {
      continue;
    }

    if (firstMatches[compared] !== char) {
      mismatches += 1;
    }
    compared += 1;
    if (compared === expectedMatches) {
      // Python YAKE's jellyfish backend counts whole transpositions.
      return Math.floor(mismatches / 2);
    }
  }

  throw new Error("Jaro match counts disagree");
}

function cacheKey(first: string, second: string): string {
  if (first > second) {
    [first, second] = [second, first];
  }
  // Ordinary keys contain exactly one NUL. With embedded NULs the length
  // identifies which separator belongs to the key, even across reversed hits.
  const prefix = first.includes(CACHE_KEY_SEPARATOR) || second.includes(CACHE_KEY_SEPARATOR) ? `${first.length}:` : "";
  return `${prefix}${first}${CACHE_KEY_SEPARATOR}${second}`;
}

function cachedDistance(first: Characters, second: Characters, cache: SimilarityCache, key: string): number {
  const cached = getCached(cache.distance, key);
  if (cached != null) {
    return cached;
  }

  const result = first.length <= second.length ? editDistance(first, second) : editDistance(second, first);
  setBoundedCache(cache.distance, key, result, cache.maxSize);
  return result;
}

function editDistance(shorter: Characters, longer: Characters): number {
  if (shorter.length === 0) {
    return longer.length;
  }

  // Update one row in place, saving its previous diagonal entry for substitution.
  const row = Array.from({ length: shorter.length + 1 }, (_, index) => index);
  for (let i = 1; i <= longer.length; i += 1) {
    let diagonal = row[0]!;
    row[0] = i;
    for (let j = 1; j <= shorter.length; j += 1) {
      const above = row[j]!;
      const substitution = diagonal + (longer[i - 1] === shorter[j - 1] ? 0 : 1);
      row[j] = Math.min(row[j - 1]! + 1, above + 1, substitution);
      diagonal = above;
    }
  }
  return row[shorter.length]!;
}

function jaccard(left: Set<string>, right: Set<string>): number {
  let common = 0;
  for (const item of left) {
    if (right.has(item)) {
      common += 1;
    }
  }
  // At least one set is nonempty in every scoring branch.
  return common / (left.size + right.size - common);
}

/** @internal */
export function trigrams(chars: string[]): Set<string> {
  const result = new Set<string>();

  for (let index = 0; index <= chars.length - 3; index += 1) {
    result.add(chars.slice(index, index + 3).join(""));
  }

  return result;
}

function passesSequenceFilter(chars1: Characters, chars2: Characters): boolean {
  const len1 = chars1.length;
  const len2 = chars2.length;
  const maxLength = Math.max(len1, len2);

  if (Math.abs(len1 - len2) > maxLength * 0.6) {
    return false;
  }

  if (maxLength > 3) {
    if (chars1[0] !== chars2[0] || chars1[len1 - 1] !== chars2[len2 - 1]) {
      return false;
    }

    if (Math.min(len1, len2) >= 3 && (chars1[0]! + chars1[1]!).toLowerCase() !== (chars2[0]! + chars2[1]!).toLowerCase()) {
      return false;
    }
  }

  return Math.abs(countSpaces(chars1) - countSpaces(chars2)) <= 1;
}

/** @internal */
export function countSpaces(value: Characters): number {
  let count = 0;
  for (const char of value) {
    if (char === " ") {
      count += 1;
    }
  }
  return count;
}

function getCached(cache: Map<string, number>, key: string): number | undefined {
  const value = cache.get(key);
  if (value !== undefined) {
    // Map iteration is insertion ordered. Move even zero-score hits to the back.
    cache.delete(key);
    cache.set(key, value);
  }
  return value;
}

const evictionCursors = new WeakMap<Map<string, number>, Iterator<string, undefined>>();

function setBoundedCache(cache: Map<string, number>, key: string, value: number, maxSize: number): void {
  // Called only after a miss.
  if (cache.size >= maxSize) {
    // A new iterator would walk over every slot deleted since the last rehash.
    // A retained one skips each slot once. It always stands just past the last
    // eviction, and refreshed keys are reinserted ahead of it.
    let oldest = evictionCursors.get(cache)?.next();
    if (oldest == null || oldest.done) {
      const cursor = cache.keys();
      evictionCursors.set(cache, cursor);
      oldest = cursor.next();
    }
    cache.delete(oldest.value!);
  }

  cache.set(key, value);
}

/**
 * Returns current sizes of the module-level bounded similarity caches.
 *
 * Custom caches created via `createSimilarityCache()` expose the same
 * information through their own `.stats()` method.
 */
export function getSimilarityCacheStats(): SimilarityCacheStats {
  return defaultCache.stats();
}

/**
 * Clears the module-level bounded similarity caches.
 *
 * Custom caches created via `createSimilarityCache()` expose `.clear()` for
 * the equivalent operation on isolated state.
 */
export function clearSimilarityCaches(): void {
  defaultCache.clear();
}
