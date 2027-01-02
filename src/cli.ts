#!/usr/bin/env node

import { existsSync, readFileSync, realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";

import { extractKeywords, type KeywordExtractorOptions, type KeywordScore } from "./KeywordExtractor.js";

export interface CliArgs {
  textInput?: string;
  inputFile?: string;
  language?: string;
  ngramSize?: number;
  dedupFunc?: string;
  dedupLim?: number;
  windowSize?: number;
  top?: number;
  improvements: boolean;
  verbose: boolean;
  help: boolean;
  parseErrors: string[];
}

interface CliDeps {
  readFile(path: string): string;
  extract(text: string, options: KeywordExtractorOptions): KeywordScore[];
  stdout(message: string): void;
  stderr(message: string): void;
}

const VALID_DEDUP_FUNCTIONS = new Set(["levs", "jaro", "seqm"]);

export function parseCliArgs(argv: string[]): CliArgs {
  const result: CliArgs = {
    improvements: false,
    verbose: false,
    help: false,
    parseErrors: [],
  };

  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index]!;
    const equals = token.startsWith("--") ? token.indexOf("=") : -1;
    const arg = equals < 0 ? token : token.slice(0, equals);
    const inline = equals >= 0;
    const next = inline ? token.slice(equals + 1) : argv[index + 1];

    if (inline && (arg === "--help" || arg === "--verbose" || arg === "--improvements")) {
      result.parseErrors.push(`${arg} does not accept a value`);
      continue;
    }

    switch (arg) {
      case "-ti":
      case "--text-input":
        index += assignStringArg(result, arg, next, "textInput", inline);
        break;
      case "-i":
      case "--input-file":
        index += assignStringArg(result, arg, next, "inputFile", inline);
        break;
      case "-l":
      case "--language":
        index += assignStringArg(result, arg, next, "language", inline);
        break;
      case "-n":
      case "--ngram-size":
        index += assignNumberArg(result, arg, next, "ngramSize", inline);
        break;
      case "-df":
      case "--dedup-func":
        index += assignStringArg(result, arg, next, "dedupFunc", inline);
        break;
      case "-dl":
      case "--dedup-lim":
        index += assignNumberArg(result, arg, next, "dedupLim", inline);
        break;
      case "-ws":
      case "--window-size":
        index += assignNumberArg(result, arg, next, "windowSize", inline);
        break;
      case "-t":
      case "--top":
        index += assignNumberArg(result, arg, next, "top", inline);
        break;
      case "--improvements":
        result.improvements = true;
        break;
      case "-v":
      case "--verbose":
        result.verbose = true;
        break;
      case "--help":
        result.help = true;
        break;
      default:
        result.parseErrors.push(`Unknown option or argument: ${token}`);
    }
  }

  return result;
}

export function validateCliArgs(args: CliArgs): string[] {
  const errors = [...args.parseErrors];

  if (args.help) {
    return errors;
  }

  if (!args.textInput && !args.inputFile) {
    errors.push("either --text-input or --input-file is required");
  }

  if (args.ngramSize != null && (!Number.isSafeInteger(args.ngramSize) || args.ngramSize <= 0)) {
    errors.push("--ngram-size must be a positive integer");
  }

  if (args.top != null && (!Number.isSafeInteger(args.top) || args.top <= 0)) {
    errors.push("--top must be a positive integer");
  }

  if (args.windowSize != null && (!Number.isSafeInteger(args.windowSize) || args.windowSize <= 0)) {
    errors.push("--window-size must be a positive integer");
  }

  if (args.dedupLim != null && (!Number.isFinite(args.dedupLim) || args.dedupLim < 0 || args.dedupLim > 1)) {
    errors.push("--dedup-lim must be between 0 and 1");
  }

  if (args.dedupFunc != null && !VALID_DEDUP_FUNCTIONS.has(args.dedupFunc.toLowerCase())) {
    errors.push("--dedup-func must be one of levs, jaro, seqm");
  }

  return errors;
}

export function formatCliOutput(keywords: KeywordScore[], verbose: boolean): string {
  if (verbose) {
    return `${JSON.stringify(keywords, null, 2)}\n`;
  }

  return `${keywords.map(([keyword]) => keyword).join("\n")}\n`;
}

export function helpText(): string {
  return "Usage: yaket [OPTIONS]\n\nOptions:\n  -ti, --text-input TEXT     Input text\n  -i, --input-file TEXT      Input file\n  -l, --language TEXT        Language\n  -n, --ngram-size INTEGER   Max size of the ngram\n  -df, --dedup-func TEXT     Deduplication function (levs|jaro|seqm)\n  -dl, --dedup-lim FLOAT     Deduplication limit\n  -ws, --window-size INT     Window size\n  -t, --top INTEGER          Number of keywords to extract\n  --improvements             Fix known problems of Python YAKE (docs/improvements.md)\n  -v, --verbose              Print keyword-score pairs as JSON\n  --help                     Show this message\n\nUse --text-input=TEXT for literal text starting with a dash.\n";
}

export function runCli(argv: string[], deps: Partial<CliDeps> = {}): number {
  const runtime = buildDeps(deps);
  const args = parseCliArgs(argv);

  if (args.help && args.parseErrors.length === 0) {
    runtime.stdout(helpText());
    return 0;
  }

  const validationErrors = validateCliArgs(args);
  if (validationErrors.length > 0) {
    runtime.stderr(`${validationErrors.join("\n")}\n`);
    runtime.stdout(helpText());
    return 1;
  }

  let text: string;
  try {
    text = args.textInput || runtime.readFile(args.inputFile!);
  } catch (error) {
    runtime.stderr(`failed to read input file: ${error instanceof Error ? error.message : String(error)}\n`);
    return 1;
  }

  const keywords = runtime.extract(text, cliOptions(args));

  runtime.stdout(formatCliOutput(keywords, args.verbose));
  return 0;
}

function cliOptions(args: CliArgs): KeywordExtractorOptions {
  const options: KeywordExtractorOptions = {};
  if (args.language !== undefined) {
    options.language = args.language;
  }
  if (args.ngramSize !== undefined) {
    options.n = args.ngramSize;
  }
  if (args.dedupFunc !== undefined) {
    options.dedupFunc = args.dedupFunc;
  }
  if (args.dedupLim !== undefined) {
    options.dedupLim = args.dedupLim;
  }
  if (args.windowSize !== undefined) {
    options.windowSize = args.windowSize;
  }
  if (args.top !== undefined) {
    options.top = args.top;
  }
  if (args.improvements) {
    options.improvements = true;
  }
  return options;
}

function assignStringArg(args: CliArgs, flag: string, next: string | undefined, key: "textInput" | "inputFile" | "language" | "dedupFunc", inline: boolean): number {
  if (next == null || (!inline && next.startsWith("-"))) {
    args.parseErrors.push(`${flag} requires a value`);
    return 0;
  }
  args[key] = next;
  return inline ? 0 : 1;
}

function assignNumberArg(args: CliArgs, flag: string, next: string | undefined, key: "ngramSize" | "dedupLim" | "windowSize" | "top", inline: boolean): number {
  if (next == null) {
    args.parseErrors.push(`${flag} requires a value`);
    return 0;
  }

  const value = Number(next);
  if (next.trim() === "" || !Number.isFinite(value)) {
    args.parseErrors.push(`${flag} must be numeric`);
    return inline ? 0 : 1;
  }

  args[key] = value;
  return inline ? 0 : 1;
}

function buildDeps(deps: Partial<CliDeps>): CliDeps {
  return {
    readFile: deps.readFile ?? ((path) => readFileSync(path, "utf8")),
    extract: deps.extract ?? extractKeywords,
    stdout: deps.stdout ?? ((message) => process.stdout.write(message)),
    stderr: deps.stderr ?? ((message) => process.stderr.write(message)),
  };
}

// npm's Unix bin is a symlink. Compare the resolved URL, including path escaping.
const entry = process.argv[1];
if (entry && existsSync(entry) && import.meta.url === pathToFileURL(realpathSync(entry)).href) {
  process.exitCode = runCli(process.argv.slice(2));
}
