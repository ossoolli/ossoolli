// Run with node --test tools/analytics.test.cjs. No provider scripts or network.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const events = ['owner_path', 'yield_open', 'form_start', 'draft_ready',
  'draft_whatsapp_click', 'whatsapp_click', 'lead_success'];

function fixture(provider, id = 'example.test', canonical = '/') {
  const calls = [], scripts = [];
  const window = {
    plausible: (...args) => calls.push(args),
    goatcounter: {count: obj => calls.push(obj)},
    matchMedia: () => ({matches: false}), addEventListener() {}
  };
  const document = {
    readyState: 'complete', documentElement: {dataset: {}},
    querySelector: key => key.includes('canonical') ? {href: 'https://ossoolli.online' + canonical} : null,
    querySelectorAll: () => [], getElementById: () => null,
    createElement: () => ({dataset: {}}),
    head: {appendChild: script => scripts.push(script)}
  };
  const context = vm.createContext({window, document, location: {pathname: '/private-test/'}});
  vm.runInContext(read('site-config.js'), context);
  if (provider !== undefined) window.OSOOLLI_CONFIG.analytics = {provider, id};
  vm.runInContext(read('script.js'), context);
  return {window, calls, scripts, track: window.ossoolliTrack};
}

test('public settings, incomplete settings and unknown providers remain inert', () => {
  for (const f of [fixture(), fixture('plausible',''), fixture('goatcounter',''), fixture('other')]) {
    events.forEach(f.track);
    assert.deepEqual([f.calls, f.scripts], [[], []]);
  }
});

test('no tracking script on a missing page', () => {
  for (const provider of ['goatcounter', 'plausible']) {
    const f = fixture(provider, 'example.test', '/404.html');
    assert.equal(f.scripts.length, 0);
  }
});

for (const provider of ['plausible', 'goatcounter']) {
  test(provider + ' receives only fixed event labels', () => {
    const {scripts, calls, track} = fixture(provider);
    assert.equal(scripts.length, 1);
    assert.match(scripts[0].integrity, /^sha384-/);
    assert.equal(scripts[0].crossOrigin, 'anonymous');
    for (const unsafe of ['draft_ready?notes=test', 'name', '__proto__', 'test', '', null, {}]) track(unsafe);
    assert.equal(calls.length, 0);
    for (const name of events) track(name, 'ignored');
    assert.deepEqual(JSON.parse(JSON.stringify(calls)), events.map(name => provider === 'plausible'
      ? [name] : {path: '/events/' + name, title: name, event: true}));
  });

  test(provider + ' failures do not escape the tracking boundary', () => {
    const {window, track} = fixture(provider);
    for (const fail of [() => {throw Error('offline');}, () => Promise.reject(Error('offline'))]) {
      window.plausible = window.goatcounter.count = fail;
      for (const event of events) assert.doesNotThrow(() => track(event));
    }
  });
}
