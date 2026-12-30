/**
 * Framework Resolver Registry
 *
 * Manages framework-specific resolvers.
 *
 * Fork note: only resolvers for the languages this build indexes (Go,
 * JavaScript/JSX) are kept. Server-side framework resolvers for PHP, Python,
 * Ruby, Java, Rust, C#, Swift, COBOL, Terraform, Vue, Svelte, Angular, Astro
 * and React Native codegen were removed.
 */

import { FrameworkResolver, ResolutionContext } from '../types';
import type { Language } from '../../types';
import { expressResolver } from './express';
import { elysiaResolver } from './elysia';
import { nestjsResolver } from './nestjs';
import { reactResolver } from './react';
import { nextjsResolver } from './nextjs';
import { reactRouterResolver } from './react-router';
import { tanstackRouterResolver } from './tanstack-router';
import { vueRouterResolver } from './vue-router';
import { goResolver } from './go';
import { goframeResolver } from './goframe';
import { reactNativeBridgeResolver } from './react-native';
import { expoRouterResolver } from './expo-router';

/**
 * All registered framework resolvers
 */
const FRAMEWORK_RESOLVERS: FrameworkResolver[] = [
  // JavaScript/JSX
  expressResolver,
  // Elysia (Bun) — chained `.get('/x', …)` on `new Elysia({ prefix })`, `.group()`, `.use(plugin)` → route nodes
  elysiaResolver,
  nestjsResolver,
  reactResolver,
  // React Router — `<Route path>` routes are `reactResolver`'s; `history.push('/x')` / `navigate('/x')` → navigates edges
  reactRouterResolver,
  // TanStack Router — `createFileRoute('/x')` / `createRoute({ path })` → route nodes; `navigate({ to })` → navigates edges
  tanstackRouterResolver,
  // Next.js — `app/**/page.tsx` + `pages/**` → route nodes; `route.ts` exports → endpoints; `router.push('/x')` / `redirect('/x')` → navigates edges
  nextjsResolver,
  // Vue Router — `createRouter({ routes })` → route nodes; `router.push({ name })` / `router.push('/x')` → navigates edges
  vueRouterResolver,
  // Go
  goResolver,
  goframeResolver,
  // React Native JS ↔ native bridge (legacy + TurboModules)
  reactNativeBridgeResolver,
  // Expo Router — `app/` screen files → route nodes; `router.push('/x')` → navigates edges
  expoRouterResolver,
];

/**
 * Get all framework resolvers
 */
export function getAllFrameworkResolvers(): FrameworkResolver[] {
  return FRAMEWORK_RESOLVERS;
}

/**
 * Get a resolver by name
 */
export function getFrameworkResolver(name: string): FrameworkResolver | undefined {
  return FRAMEWORK_RESOLVERS.find((r) => r.name === name);
}

/**
 * Detect which frameworks are used in a project
 */
export function detectFrameworks(context: ResolutionContext): FrameworkResolver[] {
  return FRAMEWORK_RESOLVERS.filter((resolver) => {
    try {
      return resolver.detect(context);
    } catch {
      return false;
    }
  });
}

/**
 * Filter a list of detected frameworks down to ones that apply to a given language.
 * Frameworks without an explicit `languages` list are treated as universal.
 */
export function getApplicableFrameworks(
  detected: FrameworkResolver[],
  language: Language
): FrameworkResolver[] {
  return detected.filter(
    (fw) => !fw.languages || fw.languages.includes(language)
  );
}

/**
 * Filter a list of detected frameworks down to ones whose `resolve()` reads a
 * reference written in `language`: its `resolveLanguages`, else its
 * `languages`. Frameworks that declare neither are treated as universal.
 *
 * A framework's conventions are its languages': Express's `logger` middleware
 * rule took a Go method's `*zap.Logger` result type for the method itself.
 * Bridges list the language their references are written in — the React
 * Native bridge JS, the Swift ↔ Objective-C bridge both, Drupal the
 * `routing.yml` it reads controllers from.
 */
export function getResolvingFrameworks(
  detected: FrameworkResolver[],
  language: Language
): FrameworkResolver[] {
  return detected.filter((fw) => {
    const languages = fw.resolveLanguages ?? fw.languages;
    return !languages || languages.includes(language);
  });
}

/**
 * Register a custom framework resolver
 */
export function registerFrameworkResolver(resolver: FrameworkResolver): void {
  // Remove existing resolver with same name
  const index = FRAMEWORK_RESOLVERS.findIndex((r) => r.name === resolver.name);
  if (index !== -1) {
    FRAMEWORK_RESOLVERS.splice(index, 1);
  }
  FRAMEWORK_RESOLVERS.push(resolver);
}

// Re-export framework resolvers
export { expressResolver } from './express';
export { elysiaResolver } from './elysia';
export { nestjsResolver } from './nestjs';
export { reactResolver } from './react';
export { reactNativeBridgeResolver } from './react-native';
export { expoRouterResolver } from './expo-router';