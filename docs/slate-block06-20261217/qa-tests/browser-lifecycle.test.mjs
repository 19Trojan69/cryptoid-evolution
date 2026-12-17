import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const candidateRoot = path.resolve(here, '../../..');
const repository = path.resolve(process.env.QA_ISOLATION_REPOSITORY ||
  (existsSync(path.join(candidateRoot, 'frontend/package.json')) ? candidateRoot : path.join(candidateRoot, 'cryptoid-block06')));
const privateProposal = path.resolve(here, '../proposed');
const proposal = path.resolve(process.env.QA_ISOLATION_PROPOSAL ||
  (existsSync(privateProposal) ? privateProposal : repository));
const { runPlaybackCases } = await import(pathToFileURL(path.join(proposal,
  'docs/slate-block06-20261217/qaPlaybackHost.mjs')));
const scenes = Array.from({ length: 15 }, (_, index) => `scene-${index + 1}`);
const deferred = () => {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
};
const nextTurn = () => new Promise(resolve => setImmediate(resolve));
const entriesFor = entries => scene => {
  const entry = { scene, passed: false };
  entries.push(entry);
  return entry;
};
function checkRealStamp(stamp) {
  assert.ok(stamp && Number.isFinite(stamp.hostMs));
  assert.ok(Number.isFinite(Date.parse(stamp.wallAt)));
}

test('WebKit assigns every required scene once to a distinct native browser and awaits close before the next launch', async () => {
  const entries = [], trace = [], browsers = [];
  let live = 0;
  const receipt = await runPlaybackCases({ engine: 'webkit', scenes,
    createEntry: entriesFor(entries),
    launch: async () => {
      assert.equal(live, 0, 'Previous WebKit browser must be closed before another launches');
      live++;
      const index = browsers.length;
      const browser = { isConnected: () => false, version: () => 'pinned-native-test-version', close: async () => {
        assert.equal(live, 1); trace.push(`close-${index}`); live--;
      } };
      browsers.push(browser); trace.push(`launch-${index}`); return browser;
    },
    runCase: async (scene, browser, entry) => {
      assert.equal(browser, browsers.at(-1));
      trace.push(`case-${scene}`); entry.passed = true;
    },
  });
  assert.equal(receipt.passed, true);
  assert.equal(receipt.mode, 'fresh-browser-per-case-once');
  assert.deepEqual(receipt.assignedScenes, scenes);
  assert.equal(new Set(browsers).size, scenes.length);
  assert.equal(receipt.launchAttempts, scenes.length);
  assert.equal(receipt.launchFulfilled, scenes.length);
  assert.equal(receipt.closeAttempts, scenes.length);
  assert.equal(receipt.closeFulfilled, scenes.length);
  assert.deepEqual(entries.map(entry => entry.scene), scenes);
  for (let index = 0; index < scenes.length; index++) {
    assert.deepEqual(trace.slice(index * 3, index * 3 + 3),
      [`launch-${index}`, `case-${scenes[index]}`, `close-${index}`]);
    const lifecycle = entries[index].browserLifecycle;
    assert.equal(lifecycle.assignmentCount, 1);
    assert.equal(lifecycle.launchOrdinal, index + 1);
    assert.equal(lifecycle.connectedAfterClose, false);
    assert.equal(lifecycle.launch.attempted, 1);
    assert.equal(lifecycle.close.attempted, 1);
    assert.equal(lifecycle.launch.status, 'fulfilled');
    assert.equal(lifecycle.close.status, 'fulfilled');
    checkRealStamp(lifecycle.launch.requested);
    checkRealStamp(lifecycle.launch.fulfilled);
    checkRealStamp(lifecycle.close.requested);
    checkRealStamp(lifecycle.close.fulfilled);
  }
});

test('WebKit launch rejection is one failed attempt, never retried, and does not skip later required scenes', async () => {
  const entries = [], played = [];
  let launches = 0, closes = 0;
  const receipt = await runPlaybackCases({ engine: 'webkit', scenes,
    createEntry: entriesFor(entries),
    launch: async () => {
      launches++;
      if (launches === 4) throw Error('actual launch rejected');
      return { isConnected: () => false, version: () => 'v', close: async () => { closes++; } };
    },
    runCase: async (scene, browser, entry) => { played.push(scene); entry.passed = true; },
  });
  assert.equal(receipt.passed, false);
  assert.equal(launches, scenes.length);
  assert.equal(closes, scenes.length - 1);
  assert.deepEqual(receipt.assignedScenes, scenes);
  assert.deepEqual(played, scenes.filter(scene => scene !== scenes[3]));
  assert.equal(entries[3].passed, false);
  assert.equal(entries[3].browserLifecycle.launch.status, 'rejected');
  assert.equal(entries[3].browserLifecycle.close, undefined);
  assert.equal(receipt.failures.length, 1);
});

test('WebKit case and close failures both remain failures; no retry or swallowed cleanup rejection', async () => {
  const entries = [];
  let launches = 0, closes = 0, runs = 0;
  const receipt = await runPlaybackCases({ engine: 'webkit', scenes: scenes.slice(0, 3),
    createEntry: entriesFor(entries),
    launch: async () => {
      const index = launches++;
      return { isConnected: () => false, version: () => 'v', close: async () => {
        closes++;
        if (index === 1) throw Error('native close rejected');
      } };
    },
    runCase: async (scene, browser, entry) => {
      runs++;
      if (scene === scenes[1]) throw Error('original case failed');
      entry.passed = true;
    },
  });
  assert.equal(receipt.passed, false);
  assert.equal(launches, 3); assert.equal(runs, 3); assert.equal(closes, 3);
  assert.equal(receipt.closeFulfilled, 2);
  assert.equal(entries[1].passed, false);
  assert.match(entries[1].failure, /original case failed/);
  assert.deepEqual(entries[1].hostFailures.map(item => item.phase), ['case', 'browser-close']);
  assert.equal(entries[1].browserLifecycle.close.status, 'rejected');
  assert.equal(entries[2].passed, true);
});

test('A native browser is still closed if version observation fails after a successful launch', async () => {
  const entries = [];
  let closes = 0, runs = 0;
  const receipt = await runPlaybackCases({ engine: 'webkit', scenes: [scenes[0]],
    createEntry: entriesFor(entries),
    launch: async () => ({ isConnected: () => false, version: () => { throw Error('native version unavailable'); },
      close: async () => { closes++; } }),
    runCase: async () => { runs++; },
  });
  assert.equal(receipt.passed, false);
  assert.equal(runs, 0);
  assert.equal(closes, 1, 'A fulfilled native launch must not leak when later metadata fails');
  assert.equal(receipt.launchFulfilled, 1);
  assert.equal(receipt.closeAttempts, 1);
  assert.equal(receipt.closeFulfilled, 1);
});

test('WebKit does not launch the next case while native close is still pending', async () => {
  const firstClose = deferred();
  let launches = 0;
  const running = runPlaybackCases({ engine: 'webkit', scenes: scenes.slice(0, 2),
    createEntry: scene => ({ scene, passed: false }),
    launch: async () => {
      const index = launches++;
      return { isConnected: () => false, version: () => 'v', close: () => index === 0 ? firstClose.promise : Promise.resolve() };
    }, runCase: async (scene, browser, entry) => { entry.passed = true; },
  });
  await nextTurn();
  assert.equal(launches, 1);
  firstClose.resolve();
  const receipt = await running;
  assert.equal(receipt.passed, true);
  assert.equal(launches, 2);
});

test('Chromium retains one browser and exactly three workers without duplicate assignments', async () => {
  const gates = scenes.map(() => deferred());
  const entries = [], active = new Set(), started = [];
  let launches = 0, closes = 0, maximum = 0;
  const browser = { isConnected: () => false, version: () => 'unchanged-pinned-chromium', close: async () => { closes++; } };
  const running = runPlaybackCases({ engine: 'chromium', scenes,
    createEntry: entriesFor(entries),
    launch: async () => { launches++; return browser; },
    runCase: async (scene, instance, entry) => {
      assert.equal(instance, browser);
      const index = scenes.indexOf(scene);
      started.push(scene); active.add(scene); maximum = Math.max(maximum, active.size);
      await gates[index].promise;
      active.delete(scene); entry.passed = true;
    },
  });
  await nextTurn();
  assert.equal(launches, 1); assert.equal(closes, 0);
  assert.equal(started.length, 3); assert.equal(maximum, 3);
  for (let index = 0; index < scenes.length; index++) {
    gates[index].resolve();
    await nextTurn();
  }
  const receipt = await running;
  assert.equal(receipt.passed, true);
  assert.equal(receipt.mode, 'shared-browser-three-workers');
  assert.equal(launches, 1); assert.equal(closes, 1); assert.equal(maximum, 3);
  assert.deepEqual(receipt.assignedScenes, scenes);
  assert.equal(new Set(started).size, scenes.length);
  assert.ok(entries.every(entry => entry.browserLifecycle.sharedBrowser && entry.browserLifecycle.assignmentCount === 1));
});

test('Chromium shared-browser cleanup failure prevents a passing host receipt', async () => {
  const receipt = await runPlaybackCases({ engine: 'chromium', scenes: scenes.slice(0, 4),
    createEntry: scene => ({ scene, passed: false }),
    launch: async () => ({ isConnected: () => false, version: () => 'v', close: async () => { throw Error('shared close rejected'); } }),
    runCase: async (scene, browser, entry) => { entry.passed = true; },
  });
  assert.equal(receipt.passed, false);
  assert.equal(receipt.assignedScenes.length, 4);
  assert.equal(receipt.launchAttempts, 1); assert.equal(receipt.closeAttempts, 1);
  assert.equal(receipt.closeFulfilled, 0);
  assert.equal(receipt.failures[0].phase, 'shared-browser-close');
});

test('Duplicate required scenes and a changed Chromium worker count fail before any launch', async () => {
  let launches = 0;
  const inputs = { engine: 'webkit', launch: async () => { launches++; },
    createEntry: scene => ({ scene }), runCase: async () => {} };
  await assert.rejects(runPlaybackCases({ ...inputs, scenes: ['same', 'same'] }));
  await assert.rejects(runPlaybackCases({ ...inputs, engine: 'chromium', scenes: ['one'], chromiumConcurrency: 1 }));
  assert.equal(launches, 0);
});

test('A resolved native close that remains connected is rejected without a second close attempt', async () => {
  const entries = [];
  let closes = 0;
  const receipt = await runPlaybackCases({ engine: 'webkit', scenes: ['one'],
    createEntry: entriesFor(entries),
    launch: async () => ({ version: () => 'v', isConnected: () => true,
      close: async () => { closes++; } }),
    runCase: async (scene, browser, entry) => { entry.passed = true; },
  });
  assert.equal(receipt.passed, false);
  assert.equal(closes, 1);
  assert.equal(receipt.closeAttempts, 1);
  assert.equal(receipt.closeFulfilled, 0);
  assert.equal(entries[0].passed, false);
  assert.equal(entries[0].browserLifecycle.connectedAfterClose, true);
  assert.equal(entries[0].browserLifecycle.close.status, 'rejected');
  assert.equal(receipt.failures[0].phase, 'browser-close');
});
