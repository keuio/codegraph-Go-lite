/**
 * Per-language extraction configurations.
 *
 * Fork note: this build indexes Go, JavaScript and JSX only. The other
 * language extractors were removed.
 */

import { Language } from '../../types';
import type { LanguageExtractor } from '../tree-sitter-types';

import { javascriptExtractor } from './javascript';
import { goExtractor } from './go';

export const EXTRACTORS: Partial<Record<Language, LanguageExtractor>> = {
  javascript: javascriptExtractor,
  jsx: javascriptExtractor,
  go: goExtractor,
};