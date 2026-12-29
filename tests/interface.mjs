import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const read = (file) => readFileSync(new URL('../' + file, import.meta.url), 'utf8');

test('Static interface references resolve to unique HTML elements', () => {
  const ids = [...read('index.html').matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
  const unique = new Set(ids);
  assert.equal(unique.size, ids.length, 'Duplicate HTML ID.');
  for (const file of readdirSync(new URL('../js/', import.meta.url))
    .filter((name) => name.endsWith('.mjs'))
    .map((name) => 'js/' + name)) {
    for (const [, id] of read(file).matchAll(/\b(?:el|show|getButton)\('([^']+)'/g)) {
      assert.ok(unique.has(id), file + ' references a missing element #' + id);
    }
  }
});

test('Static relative module imports resolve without cycles', () => {
  const files = readdirSync(new URL('../js/', import.meta.url)).filter((name) => name.endsWith('.mjs'));
  // The application uses static, same-directory ES module imports.
  const graph = new Map(
    files.map((name) => {
      const imports = read('js/' + name).matchAll(
        /^(?:import|export)\s+(?:[^;'"]*?\sfrom\s*)?['"]\.\/([^'"]+)['"]/gm
      );
      return [name, [...imports].map((match) => match[1])];
    })
  );
  const visited = new Set();
  function visit(name, path) {
    assert.ok(graph.has(name), 'Missing module: ' + [...path, name].join(' -> '));
    assert.ok(!path.includes(name), 'Cyclic imports: ' + [...path, name].join(' -> '));
    if (visited.has(name)) return;
    for (const dependency of graph.get(name)) visit(dependency, [...path, name]);
    visited.add(name);
  }
  for (const name of files) visit(name, []);
});
