import { KeywordExtractor, type KeywordExtractorOptions } from "./KeywordExtractor.js";
import { parseYakeOptions, REMOVED_OPTION_KEYS } from "./config.js";
import { stopwordValues } from "./stopwords.js";
import type { KeywordResult } from "./strategies.js";

/**
 * Minimal document shape for pipeline-oriented extraction.
 */
export interface InputDocument<TMetadata = Record<string, unknown>> {
  id: string;
  body: string;
  language?: string;
  title?: string;
  metadata?: TMetadata;
}

/**
 * Extraction result paired with the original document identity and metadata.
 */
export interface DocumentKeywordResult<TMetadata = Record<string, unknown>> {
  id: string;
  language: string;
  title?: string;
  metadata?: TMetadata;
  keywords: KeywordResult[];
}

/**
 * Context passed to pre-extraction document text hooks.
 */
export interface DocumentTextHookContext<TMetadata = unknown> {
  document: InputDocument<TMetadata>;
  language: string;
  includeTitleInText: boolean;
}

/**
 * Context passed to post-extraction keyword hooks.
 */
export interface DocumentKeywordHookContext<TMetadata = unknown> {
  document: InputDocument<TMetadata>;
  language: string;
  text: string;
}

/**
 * Extraction options for document helpers.
 */
export interface DocumentExtractionOptions extends KeywordExtractorOptions {
  includeTitleInText?: boolean;
  beforeExtractText?: (text: string, context: DocumentTextHookContext) => string;
  afterExtractKeywords?: (keywords: KeywordResult[], context: DocumentKeywordHookContext) => KeywordResult[];
}

/**
 * Extracts keyword details from a single document.
 */
export function extractFromDocument<TMetadata = Record<string, unknown>>(
  document: InputDocument<TMetadata>,
  options: DocumentExtractionOptions = {},
): DocumentKeywordResult<TMetadata> {
  return processDocument(document, snapshotOptions(options));
}

/**
 * Extracts keyword details for an iterable of documents.
 *
 * Language precedence matches `extractFromDocument`: an explicit
 * `options.language` always wins, then `document.language`, then `"en"`.
 */
export function extractFromDocuments<TMetadata = Record<string, unknown>>(
  documents: Iterable<InputDocument<TMetadata>>,
  options: DocumentExtractionOptions = {},
): Array<DocumentKeywordResult<TMetadata>> {
  const snapshot = snapshotOptions(options);
  const cache = new Map<string, KeywordExtractor>();
  return Array.from(documents, (document) => processDocument(document, snapshot, cache));
}

/**
 * Extracts keyword details for an async stream of documents. Options are
 * captured when the first pull starts, before awaiting the source.
 *
 * Language precedence matches `extractFromDocument`: an explicit
 * `options.language` always wins, then `document.language`, then `"en"`.
 */
export async function* extractFromDocumentStream<TMetadata = Record<string, unknown>>(
  documents: AsyncIterable<InputDocument<TMetadata>>,
  options: DocumentExtractionOptions = {},
): AsyncGenerator<DocumentKeywordResult<TMetadata>> {
  const snapshot = snapshotOptions(options);
  const cache = new Map<string, KeywordExtractor>();
  for await (const document of documents) {
    yield processDocument(document, snapshot, cache);
  }
}

/**
 * Stable JSON serialization for a document extraction result.
 */
export function serializeDocumentKeywordResult<TMetadata = Record<string, unknown>>(result: DocumentKeywordResult<TMetadata>): string {
  return stableStringify(result);
}

/**
 * Stable JSON serialization for an ordered collection of document extraction results.
 */
export function serializeDocumentKeywordResults<TMetadata = Record<string, unknown>>(results: Iterable<DocumentKeywordResult<TMetadata>>): string {
  return stableStringify([...results]);
}

/**
 * Estimates the UTF-8 byte size of a stable serialized payload.
 */
export function estimateSerializedBytes(value: unknown): number {
  return new TextEncoder().encode(stableStringify(value)).length;
}

// Exhaustive so new public options cannot silently disappear in document APIs.
const DOCUMENT_OPTION_KEYS = {
  language: true, n: true, dedupLim: true, dedupFunc: true, windowSize: true,
  top: true, features: true, stopwords: true, textProcessor: true,
  sentenceSplitter: true, tokenizer: true, stopwordProvider: true,
  dedupStrategy: true, similarityCache: true, lemmatizer: true,
  candidateNormalizer: true, singleWordScorer: true, multiWordScorer: true,
  keywordScorer: true, candidateFilter: true, includeTitleInText: true, improvements: true,
  beforeExtractText: true, afterExtractKeywords: true,
} satisfies Record<keyof DocumentExtractionOptions, true>;

function snapshotOptions(options: DocumentExtractionOptions): DocumentExtractionOptions {
  // A new language may be encountered after a hook or stream consumer has
  // edited the caller's options. Materialize one-shot stopword iterables once.
  // Spreading must not hide a removed key inherited from a config class.
  for (const [key] of REMOVED_OPTION_KEYS) {
    if (key in options) {
      const parsed = parseYakeOptions(options);
      if (!parsed.ok) throw new TypeError(parsed.error.message);
    }
  }
  const snapshot: DocumentExtractionOptions = Object.fromEntries(
    Object.keys(DOCUMENT_OPTION_KEYS).map((key) => [key, Reflect.get(options, key)]),
  );
  // Preserve method receivers without exposing the snapshot for mutation.
  if (snapshot.beforeExtractText != null) snapshot.beforeExtractText = snapshot.beforeExtractText.bind(options);
  if (snapshot.afterExtractKeywords != null) snapshot.afterExtractKeywords = snapshot.afterExtractKeywords.bind(options);
  if (snapshot.features != null) snapshot.features = snapshot.features.slice();
  if (snapshot.stopwords != null) snapshot.stopwords = stopwordValues(snapshot.stopwords);
  return snapshot;
}

function processDocument<TMetadata>(
  document: InputDocument<TMetadata>,
  options: DocumentExtractionOptions,
  cache?: Map<string, KeywordExtractor>,
): DocumentKeywordResult<TMetadata> {
  // Hooks receive the source object. Keep its original identity and title
  // even if a hook edits them. Metadata continues to be passed by reference.
  const { id, title } = document;
  const language = options.language ?? document.language ?? "en";
  let extractor = cache?.get(language);
  if (extractor == null) {
    extractor = new KeywordExtractor({ ...options, language });
    cache?.set(language, extractor);
  }

  const text = prepareDocumentText(document, options, language);
  const keywords = finalizeDocumentKeywords(extractor.extractKeywordDetails(text), document, text, options, language);
  const result: DocumentKeywordResult<TMetadata> = { id, language, keywords };
  if (title !== undefined) result.title = title;
  if (document.metadata !== undefined) result.metadata = document.metadata;
  return result;
}

function buildDocumentText<TMetadata>(document: InputDocument<TMetadata>, includeTitleInText: boolean): string {
  // JSON and database records can lack a body despite the declared type.
  const body = document.body ?? "";
  if (!includeTitleInText || !document.title?.trim()) {
    return body;
  }

  return `${document.title.trim()}\n\n${body}`;
}

function prepareDocumentText<TMetadata>(
  document: InputDocument<TMetadata>,
  options: DocumentExtractionOptions,
  language: string,
): string {
  const includeTitleInText = options.includeTitleInText ?? true;
  const text = buildDocumentText(document, includeTitleInText);
  return options.beforeExtractText == null
    ? text
    : options.beforeExtractText(text, { document, language, includeTitleInText });
}

function finalizeDocumentKeywords<TMetadata>(
  keywords: KeywordResult[],
  document: InputDocument<TMetadata>,
  text: string,
  options: DocumentExtractionOptions,
  language: string,
): KeywordResult[] {
  return options.afterExtractKeywords == null
    ? keywords
    : options.afterExtractKeywords(keywords, { document, language, text });
}

function stableStringify(value: unknown): string {
  // Honor toJSON, boxed primitives, omission rules and cycle detection before
  // sorting the resulting JSON data. In particular, Dates must not become {}.
  const json = JSON.stringify(value);
  if (json === undefined) throw new TypeError("Value has no JSON representation.");
  return JSON.stringify(sortJsonValue(JSON.parse(json)));
}

function sortJsonValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => sortJsonValue(item));
  }

  if (value != null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0)
        .map(([key, entryValue]) => [key, sortJsonValue(entryValue)]),
    );
  }

  return value;
}
