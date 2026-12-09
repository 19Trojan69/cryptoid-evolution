import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readMarkedScroll, requireScrollReadback, scrollScanPositions, scanMarkedScrollArea } from './localization-browser-scroll.mjs';

function fixture(options = {}) {
  const calls = [], marker = 'scroll-186';
  let offset = 0;
  const node = { id: '', tagName: 'DIV', className: 'galaxy-scroll', isConnected: !options.disconnected,
    clientHeight: options.height ?? 250, scrollHeight: options.contentHeight ?? 800, clientWidth: 390, scrollWidth: 390,
    getAttribute: name => name === 'data-localization-scroll' ? marker : null,
    closest: () => options.dialog ? {} : null,
    get scrollTop() { return offset; },
    set scrollTop(value) {
      calls.push({ operation: 'write', top: value });
      offset = Math.max(0, Math.min(value, node.scrollHeight - node.clientHeight, options.clampAt ?? Infinity));
      if (options.disconnectOnWrite) node.isConnected = false;
    },
  };
  const document = { scrollingElement: options.document ? node : {}, querySelector: selector => {
    assert.equal(selector, '[data-localization-scroll="scroll-186"]');
    return options.missing ? null : node;
  } };
  const page = {
    async evaluate(fn, arg) {
      calls.push({ operation: 'evaluate', top: arg.top ?? null });
      // Serialize the actual page function. A hidden closure/import would fail
      // here just as it would when Playwright sends the function to Chromium.
      return vm.runInNewContext(`(${fn.toString()})`, { document })(arg);
    },
    locator(selector) {
      assert.equal(selector, '[data-localization-scroll="scroll-186"]');
      // Deliberately no Locator.evaluate: the scan must use direct page access.
      return { scrollIntoViewIfNeeded: async () => { calls.push({ operation: 'native-scroll-into-view' }); } };
    },
  };
  const area = { id: marker, elementId: '', tag: node.tagName, className: node.className,
    document: Boolean(options.document), height: node.clientHeight };
  return { page, node, area, calls };
}

test('position planning retains every original 80-percent interval and the exact endpoint', () => {
  assert.deepEqual(scrollScanPositions(250, 550), [0, 200, 400, 550]);
  assert.deepEqual(scrollScanPositions(50, 250), [0, 100, 200, 250]);
  assert.deepEqual(scrollScanPositions(250, 400), [0, 200, 400]);
  assert.deepEqual(scrollScanPositions(250, 0), [0]);
  assert.deepEqual(scrollScanPositions(250, 550.25), [0, 200, 400, 550.25]);
  for (const [height, maximum] of [[0, 10], [-1, 10], [NaN, 10], [250, -1], [250, Infinity]])
    assert.throws(() => scrollScanPositions(height, maximum), /Invalid scroll scan dimensions/);
});

for (const [name, options] of [['missing', { missing: true }], ['disconnected', { disconnected: true }],
  ['disconnected during the setter', { disconnectOnWrite: true }]])
  test(`direct serialized scrolling rejects a ${name} marked target`, async () => {
    const f = fixture(options);
    await assert.rejects(f.page.evaluate(readMarkedScroll, { id: f.area.id, top: 200 }), /missing or disconnected|disconnected during/);
  });

test('invalid requested offsets are rejected before writing to the DOM', async () => {
  for (const top of [-1, NaN, Infinity, '200']) {
    const f = fixture();
    await assert.rejects(f.page.evaluate(readMarkedScroll, { id: f.area.id, top }), /Invalid scroll offset/);
    assert.equal(f.calls.some(call => call.operation === 'write'), false);
  }
});

test('actual readback rejects silent clamping and malformed dimensions while allowing subpixel rounding', async () => {
  const f = fixture();
  const clamped = await f.page.evaluate(readMarkedScroll, { id: f.area.id, top: 900 });
  assert.equal(clamped.scrollTop, 550);
  assert.throws(() => requireScrollReadback(clamped, { id: f.area.id, top: 900 }), /outside the observed range/);
  const valid = await f.page.evaluate(readMarkedScroll, { id: f.area.id, top: 200 });
  assert.equal(requireScrollReadback({ ...valid, scrollTop: 199.75 }, { id: f.area.id, top: 200 }).scrollTop, 199.75);
  for (const change of [{ connected: false }, { id: 'scroll-9' }, { tag: null }, { clientHeight: 0 },
    { scrollHeight: 20 }, { clientWidth: 0 }, { scrollWidth: 20 }, { scrollTop: NaN },
    { scrollHeight: Infinity }, { clientWidth: '390' }, { scrollTop: -10 }, { scrollTop: 900 }])
    assert.throws(() => requireScrollReadback({ ...valid, ...change }, { id: f.area.id, top: 200 }));
});

test('the complete 96-step Galaxy-sized scan checks each actual viewport once before the bottom capture and reset', async () => {
  const f = fixture({ height: 643, contentHeight: 49473 });
  const evidence = {}, phases = [], inspected = [], observed = [];
  let captured = false;
  await scanMarkedScrollArea({ page: f.page, area: f.area, evidence,
    onStep: step => { phases.push(step); },
    inspect: async (index, top) => {
      assert.deepEqual(phases.at(-1), { operation: 'layout', index, top });
      assert.equal(f.node.scrollTop, top); inspected.push({ index, top });
    },
    observe: async () => { observed.push(f.node.scrollTop); },
    captureBottom: async () => {
      assert.equal(inspected.length, 96); assert.equal(f.node.scrollTop, 48830); captured = true;
    },
  });
  assert.equal(evidence.completed, true); assert.equal(captured, true);
  assert.equal(evidence.positions.length, 96); assert.equal(evidence.samples.length, 96);
  for (let index = 0; index < 96; index++) {
    assert.deepEqual(inspected[index], { index, top: index * 514 });
    assert.equal(observed[index], index * 514);
    assert.equal(evidence.samples[index].layoutChecked, true);
    assert.equal(evidence.samples[index].actualTop, evidence.samples[index].requestedTop);
  }
  assert.equal(f.node.scrollTop, 0);
  assert.equal(f.calls.filter(call => call.operation === 'native-scroll-into-view').length, 1);
  assert.equal(f.calls.filter(call => call.operation === 'evaluate').length, 99);
  assert.equal(phases.filter(step => step.operation === 'set-scroll').length, 96);
});

test('a clamped intermediate step fails before claiming its layout or subsequent coverage', async () => {
  const f = fixture({ clampAt: 100 }), evidence = {}, phases = [], inspected = [];
  await assert.rejects(scanMarkedScrollArea({ page: f.page, area: f.area, evidence,
    onStep: step => phases.push(step), inspect: async index => inspected.push(index),
    captureBottom: async () => assert.fail('A failed scan cannot claim its bottom screenshot'),
  }), /requested scroll 200, observed 100/);
  assert.deepEqual(inspected, [0]); assert.equal(evidence.completed, false);
  assert.deepEqual(phases.at(-1), { operation: 'set-scroll', index: 1, top: 200 });
});

for (const options of [{ document: true }, { dialog: true }])
  test(`the existing ${options.document ? 'document' : 'native-dialog'} scroll scope avoids an implicit scroll-into-view`, async () => {
    const f = fixture(options), evidence = {};
    await scanMarkedScrollArea({ page: f.page, area: f.area, evidence,
      onStep() {}, inspect: async () => {}, captureBottom: async () => {},
    });
    assert.equal(evidence.completed, true);
    assert.equal(f.calls.some(call => call.operation === 'native-scroll-into-view'), false);
  });
