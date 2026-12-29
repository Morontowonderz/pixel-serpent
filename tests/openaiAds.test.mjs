import test from 'node:test';
import assert from 'node:assert/strict';
import { ADS_CONSENT_KEY, createAdsMeasurement } from '../src/platform/openaiAds.ts';

function harness({ stored, online = true, hash = '', blockedStorage = false, existingQueue, appendThrows = false } = {}) {
  const storage = new Map(stored ? [[ADS_CONSENT_KEY, stored]] : []);
  const listeners = new Map();
  const scripts = [];
  const browser = {
    location: { hash },
    navigator: { onLine: online },
    oaiq: existingQueue,
    localStorage: {
      getItem(key) {
        if (blockedStorage) throw new Error('storage blocked');
        return storage.get(key) ?? null;
      },
      setItem(key, value) {
        if (blockedStorage) throw new Error('storage blocked');
        storage.set(key, value);
      },
    },
    addEventListener(name, callback) { listeners.set(name, callback); },
  };
  const doc = {
    createElement(tag) { return { tag }; },
    head: {
      appendChild(script) {
        if (appendThrows) throw new Error('script blocked');
        scripts.push(script);
      },
    },
  };
  const commands = () => (browser.oaiq?.q ?? []).map(args => Array.from(args));
  return { browser, doc, storage, scripts, commands, emit: (name, event = {}) => listeners.get(name)?.(event) };
}

test('blank Pixel ID disables all measurement even with prior consent', () => {
  const h = harness({ stored: 'granted' });
  const ads = createAdsMeasurement('  ', h.browser, h.doc);
  assert.equal(ads.configured, false);
  assert.equal(ads.setConsent(true), false);
  assert.equal(h.scripts.length, 0);
});

test('default-off: opt-in initializes one Pixel and sends one privacy-limited page view', () => {
  const h = harness();
  const ads = createAdsMeasurement('test-pixel', h.browser, h.doc);
  assert.equal(ads.configured, true);
  assert.equal(ads.isAllowed(), false);
  assert.equal(h.scripts.length, 0);
  assert.equal(ads.setConsent(true), true);
  assert.equal(h.storage.get(ADS_CONSENT_KEY), 'granted');
  assert.deepEqual(h.scripts, [{ tag: 'script', async: true, src: 'https://bzrcdn.openai.com/sdk/oaiq.min.js' }]);
  assert.deepEqual(h.commands(), [
    ['consent', false],
    ['init', { pixelId: 'test-pixel' }],
    ['consent', true],
    ['measure', 'page_viewed', { type: 'contents' }, { opt_out: true }],
  ]);
  ads.setConsent(true);
  h.emit('online');
  assert.equal(h.scripts.length, 1);
  assert.equal(h.commands().filter(([command]) => command === 'measure').length, 1);
});

test('stored denial prevents initialization', () => {
  const h = harness({ stored: 'denied' });
  const ads = createAdsMeasurement('test-pixel', h.browser, h.doc);
  assert.equal(ads.isAllowed(), false);
  assert.equal(h.scripts.length, 0);
});

test('revocation suppresses measurement; re-consent does not duplicate page views', () => {
  const h = harness({ stored: 'granted' });
  const ads = createAdsMeasurement('test-pixel', h.browser, h.doc);
  assert.equal(ads.setConsent(false), false);
  assert.equal(h.storage.get(ADS_CONSENT_KEY), 'denied');
  assert.deepEqual(h.commands().at(-1), ['consent', false]);
  ads.setConsent(true);
  assert.deepEqual(h.commands().at(-1), ['consent', true]);
  assert.equal(h.commands().filter(([command]) => command === 'measure').length, 1);
});

test('consent revoked in another tab switches off SDK', () => {
  const h = harness({ stored: 'granted' });
  createAdsMeasurement('test-pixel', h.browser, h.doc);
  h.storage.delete(ADS_CONSENT_KEY);
  h.emit('storage', { key: null });
  assert.deepEqual(h.commands().at(-1), ['consent', false]);
});

test('offline game remains uninstrumented until current document is online', () => {
  const h = harness({ stored: 'granted', online: false });
  createAdsMeasurement('test-pixel', h.browser, h.doc);
  assert.equal(h.scripts.length, 0);
  h.browser.navigator.onLine = true;
  h.emit('online');
  assert.equal(h.scripts.length, 1);
  h.browser.navigator.onLine = false;
  h.emit('offline');
  assert.deepEqual(h.commands().at(-1), ['consent', false]);
});

test('replay and other hash-bearing URLs are excluded', () => {
  const h = harness({ stored: 'granted', hash: '#replay=gameplay-state' });
  createAdsMeasurement('test-pixel', h.browser, h.doc);
  assert.equal(h.scripts.length, 0);
  h.browser.location.hash = '';
  h.emit('hashchange');
  assert.equal(h.scripts.length, 1);
  h.browser.location.hash = '#replay=other-gameplay-state';
  h.emit('hashchange');
  assert.deepEqual(h.commands().at(-1), ['consent', false]);
});

test('blocked consent storage fails closed', () => {
  const h = harness({ blockedStorage: true });
  const ads = createAdsMeasurement('test-pixel', h.browser, h.doc);
  assert.equal(ads.setConsent(true), false);
  assert.equal(h.scripts.length, 0);
});

test('an existing SDK global is not taken over', () => {
  const h = harness({ stored: 'granted', existingQueue: () => { throw new Error('unexpected access'); } });
  assert.doesNotThrow(() => createAdsMeasurement('test-pixel', h.browser, h.doc));
  assert.equal(h.scripts.length, 0);
});

test('script load insertion and SDK exceptions do not interrupt the app', () => {
  const h = harness({ stored: 'granted', appendThrows: true });
  assert.doesNotThrow(() => createAdsMeasurement('test-pixel', h.browser, h.doc));
  assert.equal(h.scripts.length, 0);
  const another = harness({ stored: 'granted' });
  const ads = createAdsMeasurement('test-pixel', another.browser, another.doc);
  another.browser.oaiq = () => { throw new Error('SDK unavailable'); };
  assert.doesNotThrow(() => ads.setConsent(false));
});
