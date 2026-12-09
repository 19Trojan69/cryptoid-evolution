import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

export const unwrapStaticExpression = expression => {
  while (expression && (ts.isParenthesizedExpression(expression) || ts.isAsExpression(expression)
    || ts.isSatisfiesExpression(expression) || ts.isTypeAssertionExpression(expression) || ts.isNonNullExpression(expression))) expression = expression.expression;
  return expression;
};

const keyText = node => {
  node = unwrapStaticExpression(node);
  if (!node) return undefined;
  if (ts.isIdentifier(node) || ts.isStringLiteralLike(node) || ts.isNumericLiteral(node)) return node.text;
  return undefined;
};
const isScope = node => ts.isSourceFile(node) || ts.isBlock(node) || ts.isCaseBlock(node)
  || ts.isForStatement(node) || ts.isForInStatement(node) || ts.isForOfStatement(node);

/** Exact authored field identity, including array positions; unrelated equal words do not match. */
export const staticSourceAddress = node => {
  const fields = [];
  for (let child = node, parent = node.parent; parent; child = parent, parent = parent.parent) {
    if (ts.isPropertyAssignment(parent) && parent.initializer === child) {
      const key = keyText(parent.name);
      if (key === undefined) return undefined;
      fields.unshift(key);
    }
    if (ts.isArrayLiteralExpression(parent)) fields.unshift(parent.elements.indexOf(child));
    if (ts.isVariableDeclaration(parent) && ts.isIdentifier(parent.name)) return {
      file: parent.getSourceFile().fileName, declaration: parent.name.text, fields,
    };
  }
  return undefined;
};

/** Follow only statically authored values that reach a visible sink. Never run source code. */
export function createStaticCopyResolver({ onCycle = () => {}, onModuleError = () => {}, onTranslationSource = () => {}, isValidatedLocalizationFunction = () => false, localeCodes = [] } = {}) {
  const sources = new Map(), indexes = new WeakMap();
  const localizedNodes = new WeakMap();
  const callFrames = new Map();
  const unknown = Symbol('dynamic value');
  const register = source => { sources.set(path.resolve(source.fileName), source); return source; };
  const parseFile = filename => {
    filename = path.resolve(filename);
    if (sources.has(filename)) return sources.get(filename);
    const text = fs.readFileSync(filename, 'utf8');
    const kind = /\.json$/.test(filename) ? ts.ScriptKind.JSON : /\.[jt]sx$/.test(filename) ? ts.ScriptKind.TSX
      : /\.[cm]?js$/.test(filename) ? ts.ScriptKind.JS : ts.ScriptKind.TS;
    const source = register(ts.createSourceFile(filename, text, ts.ScriptTarget.Latest, true, kind));
    for (const diagnostic of source.parseDiagnostics) onModuleError({ file: filename,
      line: source.getLineAndCharacterOfPosition(diagnostic.start ?? 0).line + 1,
      message: ts.flattenDiagnosticMessageText(diagnostic.messageText, ' ') });
    return source;
  };
  const moduleFile = (source, specifier) => {
    if (!specifier.startsWith('.')) return undefined;
    const base = path.resolve(path.dirname(source.fileName), specifier);
    const candidates = [base];
    if (/\.[cm]?jsx?$/.test(base)) candidates.push(base.replace(/\.[cm]?jsx?$/, '.ts'), base.replace(/\.[cm]?jsx?$/, '.tsx'));
    for (const extension of ['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs', '.json']) {
      candidates.push(base + extension, path.join(base, 'index' + extension));
    }
    return candidates.find(candidate => fs.existsSync(candidate) && fs.statSync(candidate).isFile());
  };
  const importedSource = (source, specifier, node) => {
    const file = moduleFile(source, specifier);
    if (file) return parseFile(file);
    if (specifier.startsWith('.')) onModuleError({ file: source.fileName,
      line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1,
      message: `Cannot resolve visible local data import ${specifier}` });
    return undefined;
  };
  const bindingPaths = (binding, fields = [], result = []) => {
    if (ts.isIdentifier(binding)) result.push({ name: binding.text, fields });
    else if (ts.isArrayBindingPattern(binding)) binding.elements.forEach((element, index) => {
      if (ts.isBindingElement(element) && !element.dotDotDotToken) bindingPaths(element.name, [...fields, String(index)], result);
    });
    else if (ts.isObjectBindingPattern(binding)) binding.elements.forEach(element => {
      const key = keyText(element.propertyName ?? element.name);
      if (!element.dotDotDotToken && key !== undefined) bindingPaths(element.name, [...fields, key], result);
    });
    return result;
  };
  const sourceIndex = source => {
    if (indexes.has(source)) return indexes.get(source);
    const scopes = new WeakMap(), imports = new Map(), exports = new Map(), stars = [];
    const translationCalls = new Map([['t', 0], ['translate', 1], ['adminText', 0], ['say', 1]]);
    const result = { scopes, imports, exports, stars, translationCalls };
    indexes.set(source, result);
    const bind = (scope, name, entry) => {
      if (!scopes.has(scope)) scopes.set(scope, new Map());
      scopes.get(scope).set(name, entry);
    };
    const walk = node => {
      if (ts.isVariableDeclaration(node) && node.initializer) {
        let scope = node.parent;
        while (scope && !isScope(scope)) scope = scope.parent;
        for (const binding of bindingPaths(node.name)) bind(scope ?? source, binding.name, { kind: 'value', node, fields: binding.fields });
        const initializer = unwrapStaticExpression(node.initializer);
        if (ts.isObjectBindingPattern(node.name) && ts.isCallExpression(initializer)
          && ts.isIdentifier(initializer.expression) && ['useLocale', 'useAdminLocale'].includes(initializer.expression.text)) {
          for (const element of node.name.elements) if (keyText(element.propertyName ?? element.name) === 't'
            && ts.isIdentifier(element.name)) translationCalls.set(element.name.text, 0);
        }
      }
      if (ts.isFunctionDeclaration(node) && node.body) {
        if (node.name) {
          let scope = node.parent;
          while (scope && !isScope(scope)) scope = scope.parent;
          bind(scope ?? source, node.name.text, { kind: 'function', node });
        }
        if (node.modifiers?.some(modifier => modifier.kind === ts.SyntaxKind.ExportKeyword)) {
          const name = node.modifiers.some(modifier => modifier.kind === ts.SyntaxKind.DefaultKeyword) ? 'default' : node.name?.text;
          if (name) exports.set(name, { expression: node, node });
        }
      }
      if (ts.isFunctionLike(node)) {
        node.parameters.forEach((parameter, index) => {
          for (const binding of bindingPaths(parameter.name)) bind(node, binding.name, { kind: 'parameter', node: parameter, fn: node, index, fields: binding.fields });
        });
      }
      if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier) && node.importClause && !node.importClause.isTypeOnly) {
        const specifier = node.moduleSpecifier.text;
        if (node.importClause.name) imports.set(node.importClause.name.text, { specifier, name: 'default', node });
        const bindings = node.importClause.namedBindings;
        if (bindings && ts.isNamespaceImport(bindings)) imports.set(bindings.name.text, { specifier, namespace: true, node });
        else if (bindings) for (const element of bindings.elements) if (!element.isTypeOnly) {
          const name = (element.propertyName ?? element.name).text;
          imports.set(element.name.text, { specifier, name, node });
          if (['translate', 'adminText', 'say'].includes(name)) translationCalls.set(element.name.text, name === 'adminText' ? 0 : 1);
        }
      }
      if (ts.isExportDeclaration(node) && !node.isTypeOnly) {
        const specifier = node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier) ? node.moduleSpecifier.text : undefined;
        if (node.exportClause && ts.isNamedExports(node.exportClause)) for (const element of node.exportClause.elements) {
          if (!element.isTypeOnly) exports.set(element.name.text, { specifier, name: (element.propertyName ?? element.name).text, node: element });
        }
        else if (specifier) stars.push({ specifier, node });
      }
      if (ts.isExportAssignment(node)) exports.set('default', { expression: node.expression, node });
      if (ts.isVariableStatement(node) && node.modifiers?.some(modifier => modifier.kind === ts.SyntaxKind.ExportKeyword)) {
        for (const declaration of node.declarationList.declarations) for (const binding of bindingPaths(declaration.name)) {
          exports.set(binding.name, { name: binding.name, node: declaration });
        }
      }
      ts.forEachChild(node, walk);
    };
    walk(source);
    return result;
  };
  const lookup = node => {
    const source = node.getSourceFile(), index = sourceIndex(source);
    for (let scope = node.parent; scope; scope = scope.parent) {
      const binding = index.scopes.get(scope)?.get(node.text);
      if (binding) return binding;
    }
    const imported = index.imports.get(node.text);
    return imported ? { kind: 'import', source, ...imported } : undefined;
  };
  const exported = (source, name, seen) => {
    const marker = `export:${source.fileName}:${name}`;
    if (seen.has(marker)) { onCycle(source); return []; }
    const next = new Set(seen).add(marker), index = sourceIndex(source), entry = index.exports.get(name);
    if (/\.json$/.test(source.fileName) && name === 'default') {
      const statement = source.statements[0];
      return statement && ts.isExpressionStatement(statement) ? resolve(statement.expression, next) : [];
    }
    if (entry) {
      if (entry.expression) return resolve(entry.expression, next);
      if (entry.specifier) {
        const imported = importedSource(source, entry.specifier, entry.node);
        return imported ? exported(imported, entry.name, next) : [];
      }
      const value = index.scopes.get(source)?.get(entry.name);
      return value ? resolveBinding(value, next) : [];
    }
    return index.stars.flatMap(star => {
      const imported = importedSource(source, star.specifier, star.node);
      return imported ? exported(imported, name, next) : [];
    });
  };
  const localizedNode = values => {
    if (!values.en) return undefined;
    const copy = ts.factory.cloneNode(values.en);
    copy.parent = values.en.parent;
    localizedNodes.set(copy, values);
    return copy;
  };
  const member = (node, key, seen) => {
    const localized = localizedNodes.get(node);
    if (localized) {
      const selected = Object.fromEntries(localeCodes.map(locale => [locale, localized[locale] ? member(localized[locale], key, seen)[0] : undefined]));
      const copy = localizedNode(selected);
      return copy ? [copy] : [];
    }
    node = unwrapStaticExpression(node);
    if (ts.isArrayLiteralExpression(node) && /^\d+$/.test(key)) return node.elements[Number(key)] ? resolve(node.elements[Number(key)], seen) : [];
    if (ts.isObjectLiteralExpression(node)) {
      for (const property of node.properties) {
        if (ts.isPropertyAssignment(property) && keyText(property.name) === key) return resolve(property.initializer, seen);
        if (ts.isShorthandPropertyAssignment(property) && property.name.text === key) return resolve(property.name, seen);
      }
      return node.properties.filter(ts.isSpreadAssignment).flatMap(property => resolve(property.expression, seen).flatMap(value => member(value, key, seen)));
    }
    return [];
  };
  const select = (values, fields, seen) => fields.reduce((current, key) => current.flatMap(value => member(value, key, seen)), values);
  const branchTests = (node, boundary) => {
    const tests = [];
    for (let child = node, parent = node.parent; parent && parent !== boundary; child = parent, parent = parent.parent) {
      if (ts.isFunctionLike(parent)) break;
      if (ts.isConditionalExpression(parent)) {
        if (child === parent.whenTrue) tests.push([parent.condition, true]);
        if (child === parent.whenFalse) tests.push([parent.condition, false]);
      }
      if (ts.isIfStatement(parent)) {
        if (child === parent.thenStatement) tests.push([parent.expression, true]);
        if (child === parent.elseStatement) tests.push([parent.expression, false]);
      }
    }
    return tests;
  };
  const allowedIndexKey = (access, key) => branchTests(access).every(([condition, branch]) => {
    condition = unwrapStaticExpression(condition);
    if (!ts.isBinaryExpression(condition)) return true;
    const equal = [ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.EqualsEqualsToken].includes(condition.operatorToken.kind);
    const unequal = [ts.SyntaxKind.ExclamationEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsToken].includes(condition.operatorToken.kind);
    if (!equal && !unequal) return true;
    const argument = access.argumentExpression.getText();
    let literal;
    if (condition.left.getText() === argument && (ts.isStringLiteralLike(condition.right) || ts.isNumericLiteral(condition.right))) literal = condition.right.text;
    else if (condition.right.getText() === argument && (ts.isStringLiteralLike(condition.left) || ts.isNumericLiteral(condition.left))) literal = condition.left.text;
    else return true;
    return (equal ? key === literal : key !== literal) === branch;
  });
  const items = (expression, seen) => resolve(expression, seen).flatMap(value => ts.isArrayLiteralExpression(value)
    ? value.elements.flatMap(element => ts.isSpreadElement(element) ? items(element.expression, seen) : [element]) : []);
  const primitive = (expression, seen = new Set(), parameters = new Map()) => {
    const node = unwrapStaticExpression(expression);
    if (!node || seen.has(node)) return unknown;
    const next = new Set(seen).add(node), value = child => primitive(child, next, parameters);
    if (ts.isStringLiteralLike(node)) return node.text;
    if (ts.isNumericLiteral(node)) return Number(node.text);
    if (node.kind === ts.SyntaxKind.TrueKeyword) return true;
    if (node.kind === ts.SyntaxKind.FalseKeyword) return false;
    if (node.kind === ts.SyntaxKind.NullKeyword) return null;
    if (ts.isIdentifier(node) || ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
      const parameterNodes = candidate => {
        candidate = unwrapStaticExpression(candidate);
        if (ts.isIdentifier(candidate)) {
          const binding = lookup(candidate);
          return binding?.kind === 'parameter' && parameters.has(binding.fn)
            ? select([parameters.get(binding.fn)], binding.fields, new Set()) : undefined;
        }
        if (ts.isPropertyAccessExpression(candidate) || ts.isElementAccessExpression(candidate)) {
          const base = parameterNodes(candidate.expression);
          const key = ts.isPropertyAccessExpression(candidate) ? candidate.name.text : keyText(candidate.argumentExpression);
          return base && key !== undefined ? base.flatMap(item => member(item, key, new Set())) : undefined;
        }
        return undefined;
      };
      const candidates = parameterNodes(node) ?? resolve(node, new Set());
      if (candidates.length === 1 && candidates[0] !== node) return value(candidates[0]);
      return unknown;
    }
    if (ts.isPrefixUnaryExpression(node)) {
      const operand = value(node.operand);
      if (operand === unknown) return unknown;
      if (node.operator === ts.SyntaxKind.ExclamationToken) return !operand;
      if (node.operator === ts.SyntaxKind.PlusToken && typeof operand === 'number') return operand;
      if (node.operator === ts.SyntaxKind.MinusToken && typeof operand === 'number') return -operand;
    }
    if (ts.isBinaryExpression(node)) {
      const left = value(node.left), right = value(node.right), op = node.operatorToken.kind;
      if (op === ts.SyntaxKind.AmpersandAmpersandToken) return left === false || right === false ? false : left === unknown || right === unknown ? unknown : Boolean(left && right);
      if (op === ts.SyntaxKind.BarBarToken) return left === true || right === true ? true : left === unknown || right === unknown ? unknown : Boolean(left || right);
      if (left === unknown || right === unknown) return unknown;
      if ([ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.EqualsEqualsToken].includes(op)) return left === right;
      if ([ts.SyntaxKind.ExclamationEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsToken].includes(op)) return left !== right;
      if (op === ts.SyntaxKind.PlusToken && ['string', 'number'].includes(typeof left) && ['string', 'number'].includes(typeof right)) return left + right;
      if (typeof left === 'number' && typeof right === 'number') {
        if (op === ts.SyntaxKind.MinusToken) return left - right;
        if (op === ts.SyntaxKind.AsteriskToken) return left * right;
        if (op === ts.SyntaxKind.SlashToken && right !== 0) return left / right;
        if (op === ts.SyntaxKind.PercentToken && right !== 0) return left % right;
        if (op === ts.SyntaxKind.LessThanToken) return left < right;
        if (op === ts.SyntaxKind.LessThanEqualsToken) return left <= right;
        if (op === ts.SyntaxKind.GreaterThanToken) return left > right;
        if (op === ts.SyntaxKind.GreaterThanEqualsToken) return left >= right;
      }
    }
    if (ts.isConditionalExpression(node)) {
      const condition = value(node.condition);
      return condition === unknown ? unknown : value(condition ? node.whenTrue : node.whenFalse);
    }
    return unknown;
  };
  const resolveBinding = (binding, seen, usage) => {
    if (binding.kind === 'function') return [binding.node];
    if (binding.kind === 'value') return select(resolve(binding.node.initializer, seen), binding.fields, seen);
    if (binding.kind === 'parameter') {
      const frame = callFrames.get(binding.fn);
      if (frame) {
        const args = binding.node.dotDotDotToken
          ? [ts.factory.createArrayLiteralExpression(frame.slice(binding.index).flat())]
          : frame[binding.index] ?? (binding.node.initializer ? resolve(binding.node.initializer, seen) : []);
        return select(args, binding.fields, seen);
      }
      if (binding.index !== 0) return [];
      let callback = binding.fn;
      while (callback.parent && callback.parent.expression === callback
        && unwrapStaticExpression(callback.parent) !== callback.parent) callback = callback.parent;
      const call = callback.parent;
      if (!call || !ts.isCallExpression(call) || !ts.isPropertyAccessExpression(call.expression)
        || !['map', 'filter', 'find', 'some', 'every', 'forEach'].includes(call.expression.name.text)) return [];
      return items(call.expression.expression, seen)
        .filter(item => !usage || branchTests(usage, binding.fn).every(([condition, branch]) => {
          const value = primitive(condition, new Set(), new Map([[binding.fn, item]]));
          return value === unknown || Boolean(value) === branch;
        }))
        .flatMap(item => select(resolve(item, seen), binding.fields, seen));
    }
    if (binding.kind === 'import' && !binding.namespace) {
      const imported = importedSource(binding.source, binding.specifier, binding.node);
      return imported ? exported(imported, binding.name, seen) : [];
    }
    return [];
  };
  // Inspect only return paths of a called function. This never evaluates source
  // code, invokes a callback or includes an unused helper's internal strings.
  const functionReturns = (fn, args, seen) => {
    if (!fn.body) return [];
    if (callFrames.has(fn)) { onCycle(fn); return []; }
    const frame = args.map(argument => resolve(argument, seen));
    callFrames.set(fn, frame);
    const returns = [];
    const statements = node => {
      if (ts.isReturnStatement(node)) {
        if (node.expression) returns.push(...resolve(node.expression, seen));
        return true;
      }
      if (ts.isThrowStatement(node)) return true;
      if (ts.isFunctionLike(node)) return false;
      if (ts.isIfStatement(node)) {
        const condition = primitive(node.expression);
        if (condition !== unknown) return statements(condition ? node.thenStatement : node.elseStatement ?? ts.factory.createEmptyStatement());
        const yes = statements(node.thenStatement), no = node.elseStatement ? statements(node.elseStatement) : false;
        return yes && no;
      }
      if (ts.isBlock(node)) {
        for (const statement of node.statements) if (statements(statement)) return true;
        return false;
      }
      ts.forEachChild(node, child => { statements(child); });
      return false;
    };
    try {
      if (ts.isBlock(fn.body)) statements(fn.body);
      else returns.push(...resolve(fn.body, seen));
      return returns;
    } finally { callFrames.delete(fn); }
  };
  const resolve = (expression, seen = new Set()) => {
    const node = unwrapStaticExpression(expression);
    if (!node) return [];
    if (seen.has(node)) { onCycle(node); return []; }
    const next = new Set(seen).add(node), values = child => resolve(child, next);
    if (ts.isIdentifier(node)) {
      const binding = lookup(node);
      return binding ? resolveBinding(binding, next, node) : [node];
    }
    if (ts.isConditionalExpression(node)) {
      const condition = primitive(node.condition);
      return condition === unknown ? [...values(node.whenTrue), ...values(node.whenFalse)] : values(condition ? node.whenTrue : node.whenFalse);
    }
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      const argument = sourceIndex(node.getSourceFile()).translationCalls.get(node.expression.text);
      if (argument !== undefined) {
        if (node.arguments[argument]) onTranslationSource(node, values(node.arguments[argument]));
        return [node];
      }
    }
    if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
      const keyValues = ts.isPropertyAccessExpression(node) ? [] : values(node.argumentExpression);
      const dynamicKey = !ts.isPropertyAccessExpression(node)
        && (keyValues.length === 0 || keyValues.some(value => !ts.isStringLiteralLike(value) && !ts.isNumericLiteral(value)));
      const requestedKeys = ts.isPropertyAccessExpression(node) ? [node.name.text]
        : keyValues.filter(value => ts.isStringLiteralLike(value) || ts.isNumericLiteral(value)).map(value => value.text);
      if (ts.isIdentifier(node.expression)) {
        const imported = lookup(node.expression);
        if (imported?.kind === 'import' && imported.namespace) {
          const target = importedSource(imported.source, imported.specifier, imported.node);
          return target ? requestedKeys.flatMap(key => exported(target, key, next)) : [];
        }
      }
      return values(node.expression).flatMap(value => {
        if (requestedKeys.length && !dynamicKey) return requestedKeys.flatMap(key => member(value, key, next));
        if (dynamicKey && localeCodes.length && ts.isObjectLiteralExpression(value)) {
          const properties = value.properties.filter(ts.isPropertyAssignment);
          const keys = properties.map(property => keyText(property.name));
          if (keys.length === localeCodes.length && localeCodes.every(locale => keys.includes(locale))) {
            const alternatives = Object.fromEntries(localeCodes.map(locale => [locale, values(properties.find(property => keyText(property.name) === locale).initializer)[0]]));
            const localized = localizedNode(alternatives);
            if (localized) return [localized];
          }
        }
        // A runtime index selects from this finite authored table, not from
        // unknown user data. Preserve each row so later tuple/member access
        // selects only the actual visible field (never its ID or color).
        if (ts.isArrayLiteralExpression(value)) return value.elements.filter((_, index) => allowedIndexKey(node, String(index))).flatMap(values);
        if (ts.isObjectLiteralExpression(value)) return value.properties.filter(property => allowedIndexKey(node, keyText(property.name))).flatMap(property => ts.isPropertyAssignment(property)
          ? values(property.initializer) : ts.isShorthandPropertyAssignment(property) ? values(property.name) : []);
        return [];
      });
    }
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const method = node.expression.name.text;
      if (ts.isIdentifier(node.expression.expression) && node.expression.expression.text === 'Object'
        && ['freeze', 'seal'].includes(method) && node.arguments[0]) return values(node.arguments[0]);
      if (ts.isIdentifier(node.expression.expression) && node.expression.expression.text === 'Object'
        && ['entries', 'keys', 'values'].includes(method) && node.arguments[0]) {
        const entries = values(node.arguments[0]).filter(ts.isObjectLiteralExpression).flatMap(object => object.properties.flatMap(property => {
          if (!ts.isPropertyAssignment(property) && !ts.isShorthandPropertyAssignment(property)) return [];
          const key = keyText(property.name);
          if (key === undefined) return [];
          const keyNode = ts.factory.createStringLiteral(key);
          keyNode.parent = property;
          const value = ts.isPropertyAssignment(property) ? property.initializer : property.name;
          return [method === 'keys' ? keyNode : method === 'values' ? value : ts.factory.createArrayLiteralExpression([keyNode, value])];
        }));
        return [ts.factory.createArrayLiteralExpression(entries)];
      }
      if (method === 'filter') {
        const fn = unwrapStaticExpression(node.arguments[0]);
        if (fn && (ts.isArrowFunction(fn) || ts.isFunctionExpression(fn)) && !ts.isBlock(fn.body)) {
          return [ts.factory.createArrayLiteralExpression(items(node.expression.expression, next)
            .filter(item => primitive(fn.body, new Set(), new Map([[fn, item]])) !== false))];
        }
        return values(node.expression.expression);
      }
      if (['slice', 'sort', 'toSorted', 'reverse', 'toReversed'].includes(method)) return values(node.expression.expression);
      if (method === 'concat') return [ts.factory.createArrayLiteralExpression([
        ...items(node.expression.expression, next), ...node.arguments.flatMap(argument => values(argument).flatMap(value =>
          ts.isArrayLiteralExpression(value) ? [...value.elements] : [value])),
      ])];
      if (method === 'find') return items(node.expression.expression, next).flatMap(values);
      if (method === 'map') {
        const fn = unwrapStaticExpression(node.arguments[0]);
        if (fn && (ts.isArrowFunction(fn) || ts.isFunctionExpression(fn))) {
          const mapped = [];
          const returns = child => {
            if (ts.isReturnStatement(child) && child.expression) mapped.push(...values(child.expression));
            else if (!ts.isFunctionLike(child)) ts.forEachChild(child, returns);
          };
          if (ts.isBlock(fn.body)) returns(fn.body); else mapped.push(...values(fn.body));
          return [ts.factory.createArrayLiteralExpression(mapped)];
        }
      }
    }
    if (ts.isCallExpression(node)) {
      const functions = values(node.expression).filter(value => (ts.isFunctionDeclaration(value)
        || ts.isFunctionExpression(value) || ts.isArrowFunction(value)) && value.body);
      if (functions.length) return functions.flatMap(fn => isValidatedLocalizationFunction(fn, node)
        ? [node] : functionReturns(fn, [...node.arguments], next));
      // A visible helper may wrap localized output in a native formatting call,
      // e.g. canonical.replace(prefix, translate(locale, prefix)). Follow only
      // explicit translation calls inside it, never arbitrary technical args.
      const translations = child => {
        if (ts.isCallExpression(child) && ts.isIdentifier(child.expression)
          && sourceIndex(child.getSourceFile()).translationCalls.has(child.expression.text)) resolve(child, next);
        else if (!ts.isFunctionLike(child)) ts.forEachChild(child, translations);
      };
      node.arguments.forEach(translations);
    }
    return [node];
  };
  const templateText = expression => {
    const node = unwrapStaticExpression(expression);
    if (!node || !ts.isTemplateExpression(node)) return undefined;
    let dynamic = 0;
    return node.head.text + node.templateSpans.map(span => {
      const value = primitive(span.expression);
      return (value === unknown ? `{value${dynamic++}}` : String(value)) + span.literal.text;
    }).join('');
  };
  const localizedValues = node => {
    const alternatives = localizedNodes.get(node);
    if (!alternatives) return undefined;
    return Object.fromEntries(localeCodes.map(locale => {
      const value = alternatives[locale] ? primitive(alternatives[locale]) : unknown;
      return [locale, value === unknown ? undefined : value];
    }));
  };
  return { register, resolve, templateText, localizedValues };
}
