import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import * as fc from "fast-check";
import { describe, expect, it, vi } from "vitest";

import { formatCliOutput, helpText, parseCliArgs, runCli, validateCliArgs } from "../src/cli.js";

const argvToken = fc.string({ unit: "grapheme-ascii", minLength: 0, maxLength: 20 });

describe("cli", () => {
  it("invokes the executable entry point and sends validation errors to stderr", async () => {
    const argv = process.argv;
    const exitCode = process.exitCode;
    const stdout = vi.spyOn(process.stdout, "write").mockReturnValue(true);
    const stderr = vi.spyOn(process.stderr, "write").mockReturnValue(true);
    try {
      process.argv = [process.execPath, join(process.cwd(), "src", "cli.ts"), "--top", "0"];
      vi.resetModules();
      await import("../src/cli.js");
      expect(process.exitCode).toBe(1);
      expect(stderr).toHaveBeenCalledWith(expect.stringContaining("--top must be a positive integer"));
      expect(stdout).toHaveBeenCalledWith(helpText());
    } finally {
      process.argv = argv;
      process.exitCode = exitCode;
      stdout.mockRestore();
      stderr.mockRestore();
    }
  });

  it("forwards short options to extraction and formats verbose output", () => {
    const stdout: string[] = [];
    const result = runCli(["-ti", "quick test", "-i", "unused", "-l", "fr", "-n", "2", "-df", "jaro", "-dl", "0.7", "-ws", "2", "-t", "1", "-v"], {
      extract: (text, options) => {
        expect(text).toBe("quick test");
        expect(options).toEqual({ language: "fr", n: 2, dedupFunc: "jaro", dedupLim: 0.7, windowSize: 2, top: 1 });
        return [[text, 0.1]];
      },
      stdout: (line) => stdout.push(line),
    });
    expect(result).toBe(0);
    expect(JSON.parse(stdout.join(""))).toEqual([["quick test", 0.1]]);
  });

  it("turns improvements on only when asked", () => {
    const seen: unknown[] = [];
    for (const flags of [[], ["--improvements"]]) {
      runCli(["-ti", "text", ...flags], { extract: (_text, options) => (seen.push(options.improvements), []), stdout: () => {} });
    }
    expect(seen).toEqual([undefined, true]);
    expect(parseCliArgs(["--improvements=no"]).parseErrors).not.toEqual([]);
  });

  it.each(["-ti", "-i", "-l", "-df"])("reports a missing value for %s", (flag) => {
    expect(parseCliArgs([flag]).parseErrors).toEqual([`${flag} requires a value`]);
  });

  it.each(["-ti", "--text-input", "-i", "--input-file", "-l", "--language", "-df", "--dedup-func"])("rejects a following flag as the value for %s", (flag) => {
    for (const following of ["--verbose", "--help", "--unknown"]) {
      const extract = vi.fn(() => []);
      const readFile = vi.fn(() => "unused");
      const errors: string[] = [];
      const args = ["--text-input", "alpha beta", flag, following];
      expect(parseCliArgs(args).parseErrors).toContain(`${flag} requires a value`);
      expect(runCli(args, { extract, readFile, stdout: () => undefined, stderr: m => errors.push(m) })).toBe(1);
      expect(errors.join("")).toContain(`${flag} requires a value`);
      expect(extract).not.toHaveBeenCalled();
      expect(readFile).not.toHaveBeenCalled();
    }
  });

  it("accepts equals values without consuming the following argument", () => {
    const stdout: string[] = [];
    const extract = vi.fn(() => [["literal", 0.1]] as [string, number][]);
    expect(runCli(["--text-input=--verbose=a", "--top=1", "--verbose"], {
      extract, stdout: m => stdout.push(m),
    })).toBe(0);
    expect(extract).toHaveBeenCalledWith("--verbose=a", { top: 1 });
    expect(JSON.parse(stdout.join(""))).toEqual([["literal", 0.1]]);
    expect(parseCliArgs(["--input-file=-file", "--language=de", "--dedup-func=jaro", "--ngram-size=2", "--window-size=3", "--dedup-lim=0.8"]))
      .toMatchObject({ inputFile: "-file", language: "de", dedupFunc: "jaro", ngramSize: 2, windowSize: 3, dedupLim: 0.8, parseErrors: [] });
  });

  it.each(["--top=oops", "--ngram-size=", "--verbose=true", "--help=false", "--unknown", "positional"])("rejects invalid or unknown argument %s", (arg) => {
    const extract = vi.fn(() => []);
    expect(runCli(["--text-input=alpha beta", arg], {
      extract, stdout: () => undefined, stderr: () => undefined,
    })).toBe(1);
    expect(extract).not.toHaveBeenCalled();
  });

  it("validates window and n-gram sizes only when extraction is requested", () => {
    const args = parseCliArgs(["-ti", "text", "-ws", "0", "-n", "1.5"]);
    expect(validateCliArgs(args)).toEqual(["--ngram-size must be a positive integer", "--window-size must be a positive integer"]);
    expect(validateCliArgs({ ...args, help: true })).toEqual([]);
  });

  it("reports a non-Error read failure", () => {
    const errors: string[] = [];
    expect(runCli(["-i", "missing"], {
      readFile: () => { throw "unreadable"; },
      stderr: (message) => errors.push(message),
    })).toBe(1);
    expect(errors).toEqual(["failed to read input file: unreadable\n"]);
  });

  it("parses every supported flag", () => {
    const args = parseCliArgs([
      "--text-input", "hello world",
      "--input-file", "input.txt",
      "--language", "en",
      "--ngram-size", "3",
      "--dedup-func", "seqm",
      "--dedup-lim", "0.9",
      "--window-size", "2",
      "--top", "5",
      "--improvements",
      "--verbose",
      "--help",
    ]);

    expect(args).toEqual({
      improvements: true,
      textInput: "hello world",
      inputFile: "input.txt",
      language: "en",
      ngramSize: 3,
      dedupFunc: "seqm",
      dedupLim: 0.9,
      windowSize: 2,
      top: 5,
      verbose: true,
      help: true,
      parseErrors: [],
    });
  });

  it("captures parse errors for missing and invalid numeric values", () => {
    const args = parseCliArgs(["--ngram-size", "oops", "--top"]);
    expect(args.parseErrors).toEqual([
      "--ngram-size must be numeric",
      "--top requires a value",
    ]);
  });

  it("rejects invalid numeric flag values before extraction", async () => {
    await fc.assert(fc.property(
      fc.constantFrom("-n", "--ngram-size", "-ws", "--window-size", "-t", "--top", "-dl", "--dedup-lim"),
      fc.oneof(
        fc.constantFrom("", " ", "NaN", "Infinity", "-Infinity", "1e9999", "--verbose"),
        fc.integer({ min: -999, max: -1 }).map(String),
      ),
      (flag, value) => {
        const argv = ["-ti", "data science", flag, value];
        const args = parseCliArgs(argv);
        expect(validateCliArgs(args).length).toBeGreaterThan(0);
        for (const field of [args.ngramSize, args.windowSize, args.top, args.dedupLim]) {
          if (field !== undefined) expect(Number.isFinite(field)).toBe(true);
        }
        const extract = vi.fn(() => []);
        const errors: string[] = [];
        expect(runCli(argv, { extract, stdout: () => undefined, stderr: (line) => errors.push(line) })).toBe(1);
        expect(extract).not.toHaveBeenCalled();
        expect(errors.join("")).toMatch(/numeric|positive integer|between 0 and 1/);
      },
    ));
  });

  it("validates logical CLI constraints", () => {
    const args = parseCliArgs(["--text-input", "hello", "--top", "0", "--dedup-lim", "2", "--dedup-func", "wat"]);
    expect(validateCliArgs(args)).toEqual([
      "--top must be a positive integer",
      "--dedup-lim must be between 0 and 1",
      "--dedup-func must be one of levs, jaro, seqm",
    ]);
  });

  it("prints help and returns 0 for --help", () => {
    const stdout: string[] = [];
    const stderr: string[] = [];

    const exitCode = runCli(["--help"], {
      stdout: (message) => stdout.push(message),
      stderr: (message) => stderr.push(message),
    });

    expect(exitCode).toBe(0);
    expect(stdout.join("")).toBe(helpText());
    expect(stderr).toEqual([]);
  });

  it("returns 1 and prints help for invalid args", () => {
    const stdout: string[] = [];
    const stderr: string[] = [];

    const exitCode = runCli(["--top", "0"], {
      stdout: (message) => stdout.push(message),
      stderr: (message) => stderr.push(message),
    });

    expect(exitCode).toBe(1);
    expect(stdout.join("")).toBe(helpText());
    expect(stderr.join("")).toContain("either --text-input or --input-file is required");
    expect(stderr.join("")).toContain("--top must be a positive integer");
  });

  it("reads text input directly and formats plain output", () => {
    const stdout: string[] = [];
    const exitCode = runCli(["--text-input", "hello world"], {
      extract: () => [["hello world", 0.1], ["hello", 0.2]],
      stdout: (message) => stdout.push(message),
      stderr: () => undefined,
    });

    expect(exitCode).toBe(0);
    expect(stdout.join("")).toBe("hello world\nhello\n");
  });

  it("reads from input files and formats verbose output", () => {
    const filePath = join(tmpdir(), `yaket-cli-${Date.now()}.txt`);
    writeFileSync(filePath, "hello from file");

    const stdout: string[] = [];
    const exitCode = runCli(["--input-file", filePath, "--verbose"], {
      extract: () => [["hello from file", 0.1]],
      stdout: (message) => stdout.push(message),
      stderr: () => undefined,
    });

    expect(exitCode).toBe(0);
    expect(stdout.join("")).toContain("hello from file");
    expect(stdout.join("")).toContain("0.1");
  });

  it("uses text input precedence over input files", () => {
    const stdout: string[] = [];
    const exitCode = runCli(["--text-input", "direct text", "--input-file", "ignored.txt"], {
      readFile: () => {
        throw new Error("should not read file");
      },
      extract: (text) => [[text, 0.1]],
      stdout: (message) => stdout.push(message),
      stderr: () => undefined,
    });

    expect(exitCode).toBe(0);
    expect(stdout.join("")).toContain("direct text");
  });

  it("reads the validated file when the direct text argument is empty", () => {
    const stdout: string[] = [];
    const exitCode = runCli(["--text-input", "", "--input-file", "article.txt"], {
      readFile: (path) => `from ${path}`,
      extract: (text) => [[text, 0.1]],
      stdout: (message) => stdout.push(message),
    });
    expect(exitCode).toBe(0);
    expect(stdout.join("")).toBe("from article.txt\n");
  });

  it("returns 1 for file read failures", () => {
    const stderr: string[] = [];
    const exitCode = runCli(["--input-file", "missing.txt"], {
      readFile: () => {
        throw new Error("ENOENT");
      },
      stdout: () => undefined,
      stderr: (message) => stderr.push(message),
    });

    expect(exitCode).toBe(1);
    expect(stderr.join("")).toContain("failed to read input file");
  });

  it("formats output consistently", () => {
    expect(formatCliOutput([["hello", 0.1]], false)).toBe("hello\n");
    expect(formatCliOutput([["hello", 0.1]], true)).toContain("hello");
  });

  it("never throws while parsing arbitrary argv and always returns a well-shaped CliArgs", async () => {
    await fc.assert(
      fc.property(fc.array(argvToken, { minLength: 0, maxLength: 20 }), (argv) => {
        const args = parseCliArgs(argv);

        // Every CliArgs invariant: required keys present and well-typed.
        expect(typeof args.verbose).toBe("boolean");
        expect(typeof args.help).toBe("boolean");
        expect(Array.isArray(args.parseErrors)).toBe(true);
        // Every parse error must be a non-empty string with a recognizable
        // option/value or unknown-argument structure. Random argv must not
        // produce malformed error strings.
        for (const error of args.parseErrors) {
          expect(typeof error).toBe("string");
          expect(error.length).toBeGreaterThan(0);
          expect(error).toMatch(/^(?:-|Unknown option or argument:)/u);
        }
        // Numeric fields are either undefined or finite numbers (never NaN).
        for (const key of ["ngramSize", "dedupLim", "windowSize", "top"] as const) {
          const value = args[key];
          if (value !== undefined) {
            expect(Number.isFinite(value)).toBe(true);
          }
        }
      }),
      { numRuns: 200 },
    );
  });

  it("never throws while running arbitrary argv with stubbed dependencies, only emits exit codes 0 or 1, and always emits at least one output line", async () => {
    await fc.assert(
      fc.property(fc.array(argvToken, { minLength: 0, maxLength: 20 }), (argv) => {
        const stdout: string[] = [];
        const stderr: string[] = [];

        const exitCode = runCli(argv, {
          readFile: () => "stub",
          extract: () => [],
          stdout: (message) => stdout.push(message),
          stderr: (message) => stderr.push(message),
        });

        // The CLI is a one-shot command: exit code is 0 (success) or 1
        // (validation/IO failure). Anything else is a regression.
        expect([0, 1]).toContain(exitCode);
        // Either path must produce at least one output line — either the
        // results / help text on stdout or an error message on stderr.
        // A silent run would mean the user sees nothing and is a bug.
        expect(stdout.length + stderr.length).toBeGreaterThanOrEqual(1);
        // All outputs are strings.
        for (const line of [...stdout, ...stderr]) {
          expect(typeof line).toBe("string");
        }
      }),
      { numRuns: 200 },
    );
  });
});
