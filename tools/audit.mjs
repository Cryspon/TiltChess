// Use the syntax tree to distinguish methods, exports and local helpers.
// Line counts include comments and blank lines inside each declaration.
import ts from 'typescript';
import { readFileSync, readdirSync } from 'node:fs';

const directory = new URL('../js/', import.meta.url);
const lengths = { Modules: [], Classes: [], Functions: [] };
const missing = [];
let checked = 0;

function measure(file, node, group, name) {
  const line = (pos) => file.getLineAndCharacterOfPosition(pos).line;
  lengths[group].push({ name, lines: line(node.end - 1) - line(node.getStart(file)) + 1 });
}

function checkDoc(declaration, fn, name) {
  checked++;
  const doc = declaration.jsDoc?.at(-1);
  if (!doc) {
    missing.push(name + ' missing JSDoc');
    return;
  }
  const tags = doc.tags ?? [];
  const typed = (tag) =>
    tag?.typeExpression &&
    ![ts.SyntaxKind.AnyKeyword, ts.SyntaxKind.JSDocAllType].includes(tag.typeExpression.type.kind);
  checkParameters(fn, name, tags, typed);
  const returns = tags.filter(ts.isJSDocReturnTag);
  if (!ts.isConstructorDeclaration(fn) && (returns.length !== 1 || !typed(returns[0])))
    missing.push(name + ' missing or invalid return type');
}

function checkParameters(fn, name, tags, typed) {
  // Nested tags such as options.color belong to the parent parameter.
  const params = tags.filter(ts.isJSDocParameterTag).filter((tag) => !tag.name.getText().includes('.'));
  if (params.length !== fn.parameters.length) missing.push(name + ' incorrect parameter count');
  for (const [index, param] of fn.parameters.entries()) {
    const tag = params[index];
    if (!typed(tag) || (ts.isIdentifier(param.name) && tag.name.getText() !== param.name.text))
      missing.push(name + ' Parameter ' + param.name.getText());
  }
  for (const tag of params) {
    if (!tag.comment) missing.push(name + ' missing description for ' + tag.name.getText());
  }
}

function inspectCallable(file, node, exported) {
  const name = node.name?.getText() ?? 'constructor';
  measure(file, node, 'Functions', name);
  if (exported || (ts.isClassDeclaration(node.parent) && !name.startsWith('#'))) checkDoc(node, node, name);
}

function inspectVariables(file, node, exported) {
  for (const decl of node.declarationList.declarations) {
    const fn = decl.initializer;
    if (!fn || !(ts.isArrowFunction(fn) || ts.isFunctionExpression(fn))) continue;
    measure(file, fn, 'Functions', decl.name.getText());
    if (exported) checkDoc(node, fn, decl.name.getText());
  }
}

const callable = [
  ts.isFunctionDeclaration,
  ts.isMethodDeclaration,
  ts.isGetAccessorDeclaration,
  ts.isConstructorDeclaration,
];
function inspectClass(file, node, exported) {
  const name = node.name?.text ?? 'default';
  measure(file, node, 'Classes', name);
  if (exported && !node.jsDoc?.at(-1)?.comment) missing.push(name + ' missing class description');
}

function inspect(file, node) {
  const exported = node.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
  if (ts.isClassDeclaration(node)) inspectClass(file, node, exported);
  if (callable.some((test) => test(node))) inspectCallable(file, node, exported);
  if (ts.isVariableStatement(node)) inspectVariables(file, node, exported);
  ts.forEachChild(node, (child) => inspect(file, child));
}

for (const name of readdirSync(directory).filter((name) => name.endsWith('.mjs'))) {
  const source = readFileSync(new URL(name, directory), 'utf8');
  const file = ts.createSourceFile(name, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  lengths.Modules.push({ name, lines: source.trimEnd().split('\n').length });
  inspect(file, file);
}
for (const [group, rows] of Object.entries(lengths)) {
  console.log(group, rows.sort((a, b) => b.lines - a.lines).slice(0, 5));
}
console.log(checked + ' public functions and class members checked.');
if (missing.length) {
  console.error(missing);
  process.exitCode = 1;
}
