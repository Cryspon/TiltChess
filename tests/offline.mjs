import { createHash } from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const read = (file) => readFileSync(new URL('../' + file, import.meta.url));
const manifest = JSON.parse(read('manifest.webmanifest'));

test('App icons match their declared PNG dimensions', () => {
  for (const { src, sizes } of [
    ...manifest.icons,
    { src: 'icons/apple-touch-icon.png', sizes: '180x180' },
    { src: 'icons/favicon.png', sizes: '48x48' },
  ]) {
    const bytes = read(src);
    assert.equal(bytes.toString('ascii', 1, 4), 'PNG');
    assert.equal(bytes.readUInt32BE(16) + 'x' + bytes.readUInt32BE(20), sizes);
  }
});

// Run the real event handlers against a simulated browser cache.
for (const path of ['/', '/TiltChess/']) {
  test('Offline startup and project isolation at ' + path, async () => {
    const scope = 'https://example.org' + path;
    assert.equal(new URL(manifest.start_url, scope).href, scope);
    assert.equal(new URL(manifest.scope, scope).href, scope);
    assert.equal(manifest.display, 'standalone');
    const events = {};
    const stored = new Map();
    const cache = {
      async addAll(requests) {
        for (const request of requests) {
          assert.ok(request.url.startsWith(scope));
          const bytes = read(request.url.slice(scope.length));
          assert.equal(request.integrity, 'sha256-' + createHash('sha256').update(bytes).digest('base64'));
          stored.set(request.url, bytes);
        }
      },
      match: (url) => stored.get(url),
    };
    const deleted = [];
    runInNewContext(read('sw.js').toString(), {
      URL,
      Request,
      Response,
      self: {
        registration: { scope },
        clients: { claim() {} },
        addEventListener(name, callback) {
          events[name] = callback;
        },
      },
      caches: {
        open: () => Promise.resolve(cache),
        keys: () => ['tiltchess:' + path + ':v0', 'tiltchess:/anders/:v1', 'fremd'],
        delete: (key) => deleted.push(key),
      },
      fetch: async () => {
        throw new Error('Offline');
      },
    });
    let pending;
    for (const event of ['install', 'activate']) {
      events[event]({
        waitUntil(value) {
          pending = value;
        },
      });
      await pending;
    }
    assert.deepEqual(deleted, ['tiltchess:' + path + ':v0']);
    function request(url) {
      let response;
      events.fetch({
        request: new Request(url),
        respondWith(value) {
          response = value;
        },
      });
      return response;
    }
    assert.deepEqual(await request(scope + '?start=1'), read('index.html'));
    for (const folder of ['css', 'js', 'icons', 'pieces', 'fonts']) {
      for (const file of readdirSync(new URL('../' + folder, import.meta.url))) {
        if (file.endsWith('.txt')) continue;
        const resource = folder + '/' + file;
        assert.deepEqual(await request(scope + resource), read(resource));
      }
    }
    for (const file of ['index.html', 'install.js', 'style.css', 'manifest.webmanifest']) {
      assert.deepEqual(await request(scope + file), read(file));
    }
    assert.equal(request('https://example.org/anders/index.html'), undefined);
    assert.equal(request('https://other.example/index.html'), undefined);
  });
}
