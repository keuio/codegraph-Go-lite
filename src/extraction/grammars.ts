/**
 * Grammar Loading and Caching
 *
 * Uses web-tree-sitter (WASM) for cross-platform support. Grammars are loaded
 * lazily — only languages actually present in the project are compiled.
 *
 * Fork note: only Go, JavaScript and JSX are indexed (jsx shares the
 * javascript grammar). Everything else is not a source file in this build.
 */

import * as path from 'path';
import * as fsp from 'fs/promises';
import { Parser, Language as WasmLanguage } from 'web-tree-sitter';
import { ExtractionError, Language } from '../types';

export type GrammarLanguage = 'go' | 'javascript' | 'jsx';

/** WASM filename map — the only grammars shipped in this build. */
const WASM_GRAMMAR_FILES: Record<GrammarLanguage, string> = {
  javascript: 'tree-sitter-javascript.wasm',
  jsx: 'tree-sitter-javascript.wasm',
  go: 'tree-sitter-go.wasm',
};

/** File extension to Language mapping — the only extensions indexed. */
export const EXTENSION_MAP: Record<string, Language> = {
  '.js': 'javascript',
  '.mjs': 'javascript',
  '.cjs': 'javascript',
  '.xsjs': 'javascript',
  '.xsjslib': 'javascript',
  '.jsx': 'jsx',
  '.go': 'go',
};

/**
 * Whether a file is one CodeGraph can parse, based purely on its extension.
 * `overrides` is the project's validated custom extension → language map (from
 * `codegraph.json`); when present its extensions count as indexable too.
 */
export function isSourceFile(filePath: string, overrides?: Record<string, Language>, _rootDir?: string): boolean {
  const dot = filePath.lastIndexOf('.');
  if (dot < 0) return false;
  const ext = filePath.slice(dot).toLowerCase();
  return ext in EXTENSION_MAP || (!!overrides && ext in overrides);
}

/**
 * Caches for loaded grammars and parsers
 */
const parserCache = new Map<Language, Parser>();
const languageCache = new Map<Language, WasmLanguage>();
const unavailableGrammarErrors = new Map<Language, string>();

let parserInitialized = false;

/**
 * Initialize the tree-sitter WASM runtime. Must be called before loading grammars.
 * Does NOT load any grammar WASM files — use loadGrammarsForLanguages() for that.
 * Idempotent — safe to call multiple times.
 */
export async function initGrammars(): Promise<void> {
  if (parserInitialized) return;

  await Parser.init();

  parserInitialized = true;
}

/** Absolute path of a language's grammar WASM. */
function resolveWasmPath(lang: GrammarLanguage): string {
  const wasmFile = WASM_GRAMMAR_FILES[lang];
  return path.join(__dirname, 'wasm', wasmFile);
}

/**
 * Pre-read the grammar WASM bytes for an index set, keyed by language. The
 * orchestrator reads each grammar ONCE and hands the bytes to every parse
 * worker via its `load-grammars` message, so worker spawns/respawns load
 * grammars from memory instead of re-reading them from disk.
 */
export async function readGrammarWasmBytes(languages: Language[]): Promise<Record<string, Uint8Array>> {
  const out: Record<string, Uint8Array> = {};
  const toRead = [...new Set(languages)].filter((lang): lang is GrammarLanguage => lang in WASM_GRAMMAR_FILES);
  for (const lang of toRead) {
    try {
      out[lang] = await fsp.readFile(resolveWasmPath(lang));
    } catch {
      // fall through — the worker's own load reports the failure
    }
  }
  return out;
}

/**
 * Load grammar WASM files for specific languages only.
 * Skips languages that are already loaded or have no WASM grammar.
 * Must be called after initGrammars().
 */
export async function loadGrammarsForLanguages(languages: Language[], wasmBytes?: Record<string, Uint8Array>): Promise<void> {
  if (!parserInitialized) {
    await initGrammars();
  }

  // Deduplicate and filter to languages that have WASM grammars and aren't already loaded
  const toLoad = [...new Set(languages)].filter(
    (lang): lang is GrammarLanguage =>
      lang in WASM_GRAMMAR_FILES &&
      !languageCache.has(lang) &&
      !unavailableGrammarErrors.has(lang)
  );

  // Load grammars sequentially to avoid web-tree-sitter WASM race condition on Node 20+
  for (const lang of toLoad) {
    try {
      // jsx shares the javascript grammar binary — reuse the loaded Language
      // instead of compiling the same WASM twice.
      if (lang === 'jsx' && languageCache.has('javascript')) {
        languageCache.set('jsx', languageCache.get('javascript')!);
        continue;
      }
      const bytes = wasmBytes?.[lang];
      const language = await WasmLanguage.load(bytes ?? resolveWasmPath(lang));
      languageCache.set(lang, language);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.warn(`[CodeGraph] Failed to load ${lang} grammar — parsing will be unavailable: ${message}`);
      unavailableGrammarErrors.set(lang, message);
    }
  }
}

/** Load ALL grammar WASM files (there are only three). */
export async function loadAllGrammars(): Promise<void> {
  const allLanguages = Object.keys(WASM_GRAMMAR_FILES) as GrammarLanguage[];
  await loadGrammarsForLanguages(allLanguages);
}

/** Check if grammars have been initialized */
export function isGrammarsInitialized(): boolean {
  return parserInitialized;
}

/**
 * Get a parser for the specified language.
 * Returns synchronously from pre-loaded cache.
 */
export function getParser(language: Language): Parser | null {
  if (parserCache.has(language)) {
    return parserCache.get(language)!;
  }

  const lang = languageCache.get(language);
  if (!lang) {
    return null;
  }

  const parser = new Parser();
  parser.setLanguage(lang);
  parserCache.set(language, parser);
  return parser;
}

/**
 * Detect language from file extension.
 *
 * `overrides` is the project's validated custom extension → language map;
 * when present its mappings take precedence over the built-in `EXTENSION_MAP`.
 */
export function detectLanguage(filePath: string, _source?: string, overrides?: Record<string, Language>, _rootDir?: string): Language {
  const ext = filePath.substring(filePath.lastIndexOf('.')).toLowerCase();
  return (overrides && overrides[ext]) || EXTENSION_MAP[ext] || 'unknown';
}

/** Whether a language has a tree-sitter grammar in this build. */
export function hasTreeSitterGrammar(language: string | undefined | null): boolean {
  return !!language && language in WASM_GRAMMAR_FILES;
}

/** Check if a language is supported (has a grammar in this build). */
export function isLanguageSupported(language: Language): boolean {
  return language in WASM_GRAMMAR_FILES;
}

/** Whether a grammar has been loaded and is ready for parsing. */
export function isGrammarLoaded(language: Language): boolean {
  return languageCache.has(language);
}

/**
 * Languages tracked at the file-record level only (no symbol nodes). This fork
 * indexes only Go/JS/JSX, all of which yield symbols — so none.
 */
export function isFileLevelOnlyLanguage(_language: Language): boolean {
  return false;
}

/** Whether files of this language are expected to yield symbols. */
export function yieldsSymbols(language: Language): boolean {
  return language !== 'unknown';
}

/** Get all supported languages (those with grammar definitions). */
export function getSupportedLanguages(): Language[] {
  return Object.keys(WASM_GRAMMAR_FILES) as GrammarLanguage[];
}

/**
 * Reset the cached parser for a language to reclaim WASM heap memory.
 * Deleting and recreating the Parser instance forces the WASM heap to reset.
 */
export function resetParser(language: Language): void {
  const old = parserCache.get(language);
  if (old) {
    old.delete();
    parserCache.delete(language);
  }
}

/** Clear parser/grammar caches (useful for testing) */
export function clearParserCache(): void {
  for (const parser of parserCache.values()) {
    parser.delete();
  }
  parserCache.clear();
  unavailableGrammarErrors.clear();
}

/** Report grammars that failed to load. */
export function getUnavailableGrammarErrors(): Partial<Record<Language, string>> {
  const out: Partial<Record<Language, string>> = {};
  for (const [language, message] of unavailableGrammarErrors.entries()) {
    out[language] = message;
  }
  return out;
}

/**
 * Whether an extraction error list contains a `parser_error` — the grammar was
 * not available (`getParser` had nothing for the language). That is a fact
 * about the running process, not about the file.
 */
export function hasGrammarLoadFailure(errors: readonly ExtractionError[] | undefined): boolean {
  return !!errors && errors.some((e) => e.code === 'parser_error');
}

/** Get language display name */
export function getLanguageDisplayName(language: Language): string {
  const names: Partial<Record<Language, string>> = {
    javascript: 'JavaScript',
    jsx: 'JavaScript (JSX)',
    go: 'Go',
  };
  return names[language] || language;
}