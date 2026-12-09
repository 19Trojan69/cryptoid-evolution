import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

/** Exact API display contracts. Only these response fields/call arguments are UI copy. */
export const backendUiContracts = Object.freeze([
  { file: 'backend/src/piIntegrationHealth.ts', language: 'de', properties: ['detail', 'explanation'], calls: { integrationCheck: [1] } },
]);

export function backendUiSources(projectRoot, readSource = fs.readFileSync) {
  const entries = [], errors = [];
  for (const contract of backendUiContracts) {
    let ast;
    try {
      ast = ts.createSourceFile(contract.file, readSource(path.join(projectRoot, contract.file), 'utf8'), ts.ScriptTarget.Latest, true);
    } catch (cause) {
      errors.push({ type: 'backend-ui-source-load', file: contract.file, message: String(cause.code ?? cause.message) });
      continue;
    }
    const collect = node => {
      if (ts.isConditionalExpression(node)) { collect(node.whenTrue); collect(node.whenFalse); return; }
      let source;
      if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) source = node.text;
      else if (ts.isTemplateExpression(node) && node.templateSpans.every(span => ts.isIdentifier(span.expression)))
        source = node.head.text + node.templateSpans.map(span => `{${span.expression.text}}${span.literal.text}`).join('');
      else {
        errors.push({ type: 'backend-ui-unresolved-source', file: contract.file, line: ast.getLineAndCharacterOfPosition(node.getStart(ast)).line + 1 });
        return;
      }
      if (!source.trim()) { errors.push({ type: 'backend-ui-empty-source', file: contract.file }); return; }
      const previous = entries.find(entry => entry.source === source && entry.language === contract.language);
      const location = { file: contract.file, line: ast.getLineAndCharacterOfPosition(node.getStart(ast)).line + 1 };
      if (previous) previous.locations.push(location);
      else entries.push({ source, language: contract.language, files: [contract.file], locations: [location] });
    };
    const visit = node => {
      if (ts.isPropertyAssignment(node) && contract.properties.includes(node.name.getText(ast).replace(/^['"]|['"]$/g, ''))) collect(node.initializer);
      if (ts.isCallExpression(node)) {
        for (const index of contract.calls[node.expression.getText(ast)] ?? []) {
          if (node.arguments[index]) collect(node.arguments[index]);
          else errors.push({ type: 'backend-ui-missing-argument', file: contract.file, call: node.expression.getText(ast), index });
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(ast);
  }
  return { entries, errors };
}
