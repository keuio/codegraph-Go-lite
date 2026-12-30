import { getNodeText, getChildByField, namedChildrenOf, childrenOf } from '../tree-sitter-helpers';
import type { Node as SyntaxNode } from 'web-tree-sitter';
import type { LanguageExtractor } from '../tree-sitter-types';
import { holdsJsxStandIn, renameReservedJsxNames } from './jsx-reserved-names';

/** A `static` method or field, as in TypeScript (#2761): without it every JS
 * class member read as an instance one. */
function hasStaticModifier(node: SyntaxNode): boolean {
  for (const child of childrenOf(node)) {
    if (child.type === 'static') return true;
  }
  return false;
}

/**
 * A JS/TS class field (`public_field_definition` / `field_definition`) is a
 * METHOD only when its value is callable — an arrow function, a function
 * expression, or a HOF call wrapping one (`onScroll = throttle(() => {…})`),
 * exactly mirroring what `resolveBody` below knows how to walk. Everything
 * else is a PROPERTY (#808).
 */
function classifyTsClassMember(node: SyntaxNode): 'method' | 'property' {
  if (node.type !== 'public_field_definition' && node.type !== 'field_definition') {
    return 'method';
  }
  for (const child of namedChildrenOf(node)) {
    if (!child) continue;
    if (child.type === 'arrow_function' || child.type === 'function_expression') {
      return 'method';
    }
    if (child.type === 'call_expression') {
      const args = getChildByField(child, 'arguments');
      if (args) {
        for (const arg of namedChildrenOf(args)) {
          if (arg && (arg.type === 'arrow_function' || arg.type === 'function_expression')) {
            return 'method';
          }
        }
      }
    }
  }
  return 'property';
}

export const javascriptExtractor: LanguageExtractor = {
  // A reserved word as a JSX name (`<div class="x">`, `<this.props.as />`),
  // which this grammar refuses, is parsed under a stand-in and read as the
  // file writes it (#3498).
  preParse: renameReservedJsxNames,
  readAsWritten: true,
  standInStored: holdsJsxStandIn,
  functionTypes: ['function_declaration', 'generator_function_declaration', 'arrow_function', 'function_expression', 'generator_function'],
  // A named class expression too, as in TypeScript (#2499).
  classTypes: ['class_declaration', 'class'],
  methodTypes: ['method_definition', 'field_definition'],
  // JS `field_definition` ≙ TS `public_field_definition`: plain fields are
  // properties, function-valued fields are methods (#808).
  classifyMethodNode: classifyTsClassMember,
  interfaceTypes: [],
  structTypes: [],
  enumTypes: [],
  typeAliasTypes: [],
  importTypes: ['import_statement'],
  callTypes: ['call_expression'],
  variableTypes: ['lexical_declaration', 'variable_declaration'],
  nameField: 'name',
  // JS `field_definition` names its key the `property` field (TS's
  // public_field_definition uses `name`). Without this, JS class fields —
  // including arrow-function handler fields — extracted no name and produced
  // no node at all (#808).
  resolveName: (node, source) => {
    if (node.type === 'field_definition') {
      const prop = getChildByField(node, 'property');
      if (prop) return getNodeText(prop, source);
    }
    return undefined;
  },
  bodyField: 'body',
  resolveBody: (node, bodyField) => {
    // field_definition (arrow function class fields) nest the body inside
    // an arrow_function or function_expression child:
    //   field_definition → arrow_function → body (statement_block)
    // Also handles wrapper patterns like: field = throttle((e) => { ... })
    //   field_definition → call_expression → arguments → arrow_function → body
    if (node.type === 'field_definition') {
      for (const child of namedChildrenOf(node)) {
        if (!child) continue;
        if (child.type === 'arrow_function' || child.type === 'function_expression') {
          return getChildByField(child, bodyField);
        }
        if (child.type === 'call_expression') {
          const args = getChildByField(child, 'arguments');
          if (args) {
            for (const arg of namedChildrenOf(args)) {
              if (arg && (arg.type === 'arrow_function' || arg.type === 'function_expression')) {
                return getChildByField(arg, bodyField);
              }
            }
          }
        }
      }
    }
    return null;
  },
  paramsField: 'parameters',
  getSignature: (node, source) => {
    const params = getChildByField(node, 'parameters');
    return params ? getNodeText(params, source) : undefined;
  },
  isExported: (node, _source) => {
    let current = node.parent;
    while (current) {
      if (current.type === 'export_statement') return true;
      current = current.parent;
    }
    return false;
  },
  isAsync: (node) => {
    for (const child of childrenOf(node)) {
      if (child?.type === 'async') return true;
    }
    return false;
  },
  // A `static` method or field, as in TypeScript (#2761): without it every JS
  // class member read as an instance one.
  isStatic: hasStaticModifier,
  isConst: (node) => {
    if (node.type === 'lexical_declaration') {
      for (const child of childrenOf(node)) {
        if (child?.type === 'const') return true;
      }
    }
    return false;
  },
  extractImport: (node, source) => {
    const sourceField = node.childForFieldName('source');
    if (sourceField) {
      const moduleName = source.substring(sourceField.startIndex, sourceField.endIndex).replace(/['"]/g, '');
      if (moduleName) {
        return { moduleName, signature: source.substring(node.startIndex, node.endIndex).trim() };
      }
    }
    return null;
  },
};
