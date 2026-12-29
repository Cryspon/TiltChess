import { build } from 'esbuild';
import { parse } from 'parse5';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const read = (name) => readFileSync(new URL(name, root));
const png = (name) => 'data:image/png;base64,' + read(name).toString('base64');
const list = (folder, ext) =>
  readdirSync(new URL(folder, root))
    .filter((name) => name.endsWith(ext))
    .sort();
async function bundle(entry, options) {
  const result = await build({
    absWorkingDir: fileURLToPath(root),
    entryPoints: [entry],
    bundle: true,
    write: false,
    charset: 'utf8',
    ...options,
  });
  if (result.outputFiles.length !== 1) throw new Error('Unexpected extra output for ' + entry);
  return result.outputFiles[0].text;
}
const css = await bundle('style.css', { loader: { '.ttf': 'dataurl' } });
const js = await bundle('js/game.mjs', { format: 'iife', target: 'es2022' });
const licenses = list('fonts', '.txt')
  .map((name) => read('fonts/' + name).toString())
  .join('\n');
const images = Object.fromEntries(
  list('pieces', '.svg').map((name) => [
    name.slice(0, -4),
    'data:image/svg+xml;base64,' + read('pieces/' + name).toString('base64'),
  ])
);
const scripts =
  '<script type="application/json" id="embedded-pieces">' +
  JSON.stringify(images) +
  '</script>\n<script>\n' +
  js +
  '\n</script>';
const html = read('index.html').toString();
const edits = [];
const required = new Set(['style.css', 'manifest.webmanifest', 'install.js', 'js/game.mjs', 'body']);
function replace(name, location, text) {
  if (!required.delete(name)) throw new Error('Unexpected or duplicate entry in the HTML export: ' + name);
  edits.push({ start: location.startOffset, end: location.endOffset, text });
}
function visit(node) {
  const loc = node.sourceCodeLocation;
  const attrs = Object.fromEntries((node.attrs ?? []).map((a) => [a.name, a.value]));
  if (node.tagName === 'link') {
    if (['icon', 'apple-touch-icon'].includes(attrs.rel)) {
      const href = loc.attrs.href;
      edits.push({ start: href.startOffset, end: href.endOffset, text: 'href="' + png(attrs.href) + '"' });
    } else
      replace(
        attrs.href,
        loc,
        attrs.rel === 'stylesheet' ? '<style>\n/*\n' + licenses + '\n*/\n' + css + '</style>' : ''
      );
  }
  if (node.tagName === 'script' && attrs.src) replace(attrs.src, loc, '');
  if (node.tagName === 'body') replace('body', loc.endTag, scripts + '\n</body>');
  for (const child of node.childNodes ?? []) visit(child);
}
visit(parse(html, { sourceCodeLocationInfo: true }));
if (required.size) throw new Error('Missing elements: ' + [...required].join(', '));
// Apply edits in reverse order to preserve the original offsets.
let output = html;
for (const { start, end, text } of edits.sort((a, b) => b.start - a.start))
  output = output.slice(0, start) + text + output.slice(end);
writeFileSync(new URL('TiltChess.html', root), output);
