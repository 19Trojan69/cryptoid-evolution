import fs from 'node:fs';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';

export const galaxyTraceCategories = Object.freeze([
  'devtools.timeline', 'disabled-by-default-devtools.timeline.stack',
]);

const bounded = async (task, milliseconds, label) => {
  let timer;
  try {
    return await Promise.race([Promise.resolve().then(task), new Promise((_, reject) => {
      timer = setTimeout(() => reject(Error(`${label} exceeded ${milliseconds} ms`)), milliseconds);
    })]);
  } finally { clearTimeout(timer); }
};

/** Linux process observations contain no arguments, environment or page data. */
export function readBrowserProcessSamples(parentPid = process.pid) {
  if (!fs.existsSync('/proc')) return { supported: false, processes: [] };
  const rows = new Map();
  for (const name of fs.readdirSync('/proc')) {
    if (!/^\d+$/.test(name)) continue;
    try {
      const raw = fs.readFileSync(`/proc/${name}/stat`, 'utf8');
      const end = raw.lastIndexOf(')'), fields = raw.slice(end + 2).split(' ');
      rows.set(Number(name), { pid: Number(name), parent: Number(fields[1]),
        executable: raw.slice(raw.indexOf('(') + 1, end), state: fields[0],
        userCpuTicks: Number(fields[11]), systemCpuTicks: Number(fields[12]) });
    } catch { /* A process can exit between directory and stat reads. */ }
  }
  const descendants = row => {
    const visited = new Set();
    while (row && !visited.has(row.pid)) {
      if (row.parent === parentPid) return true;
      visited.add(row.pid); row = rows.get(row.parent);
    }
    return false;
  };
  const processes = [];
  for (const row of rows.values()) {
    if (!/chrome|chromium/i.test(row.executable) || !descendants(row)) continue;
    try {
      const status = fs.readFileSync(`/proc/${row.pid}/status`, 'utf8');
      const rss = status.match(/^VmRSS:\s*(\d+)\s+kB$/m);
      processes.push({ ...row, residentBytes: rss ? Number(rss[1]) * 1024 : null,
        waitChannel: fs.readFileSync(`/proc/${row.pid}/wchan`, 'utf8').trim() });
    } catch { /* Preserve only complete observations of still-present processes. */ }
  }
  return { supported: true, processes };
}

/** Describe retained evidence, without treating a native event as caller/cause proof. */
export function summarizeBrowserTrace(buffer) {
  const decoded = gunzipSync(buffer, { maxOutputLength: 32 * 1024 * 1024 });
  const data = JSON.parse(decoded.toString('utf8'));
  const events = Array.isArray(data) ? data : data.traceEvents;
  if (!Array.isArray(events)) throw Error('Trace does not contain an event array');
  const layouts = events.filter(event => ['Layout', 'UpdateLayoutTree'].includes(event.name));
  const hasStack = event => [event.args?.data?.stackTrace, event.args?.beginData?.stackTrace,
    event.args?.stackTrace].some(stack => Array.isArray(stack) && stack.length > 0);
  const layoutEventsWithStack = layouts.filter(hasStack).length;
  const threads = new Map(), processNames = new Map();
  for (const event of events) {
    if (event.ph === 'M' && event.name === 'process_name') processNames.set(event.pid, event.args?.name ?? null);
    if (!['B', 'E', 'X'].includes(event.ph) || !Number.isFinite(event.pid)
      || !Number.isFinite(event.tid) || !Number.isFinite(event.ts)) continue;
    const key = JSON.stringify([event.pid, event.tid]);
    if (!threads.has(key)) threads.set(key, []);
    threads.get(key).push(event);
  }
  const openScrolls = [];
  let completedScrolls = 0, unmatchedEnds = 0, mismatchedEnds = 0, nativeNodeIdentified = false;
  for (const thread of threads.values()) {
    // X records are complete at ts + dur, not at their start. Stable ordering
    // preserves equal-timestamp nested B/E records on the same thread.
    const completionTime = event => event.ts + (event.ph === 'X' && Number.isFinite(event.dur) && event.dur >= 0 ? event.dur : 0);
    thread.sort((a, b) => completionTime(a) - completionTime(b) || Number(b.ph === 'X') - Number(a.ph === 'X'));
    const stack = [], completedByNode = new Map();
    let matchingReliable = true;
    const scroll = event => {
      const data = event.args?.data ?? event.args?.beginData ?? {};
      const nodeId = Number.isFinite(data.nodeId) ? data.nodeId : null;
      const nodeName = typeof data.nodeName === 'string' ? data.nodeName : null;
      // A name alone can describe many nodes; never merge their histories.
      const key = nodeId === null ? null : JSON.stringify([data.frame ?? null, nodeId]);
      if (nodeId !== null && nodeName) nativeNodeIdentified = true;
      return { key, pid: event.pid, tid: event.tid, ts: event.ts,
        processName: processNames.get(event.pid) ?? null, frame: data.frame ?? null, nodeId, nodeName,
        previousCompletedCount: key === null ? null : (completedByNode.get(key) ?? 0),
        recordedStack: hasStack(event) };
    };
    const complete = record => {
      completedScrolls++;
      if (record.key !== null) completedByNode.set(record.key, (completedByNode.get(record.key) ?? 0) + 1);
    };
    for (const event of thread) {
      if (event.ph === 'X') {
        if (event.name === 'ScrollLayer' && Number.isFinite(event.dur) && event.dur >= 0) complete(scroll(event));
      } else if (event.ph === 'B') {
        stack.push({ name: event.name, scroll: event.name === 'ScrollLayer' ? scroll(event) : null });
      } else if (!stack.length) {
        // A continuously recorded trace can start inside a native scope.
        unmatchedEnds++; matchingReliable = false;
      } else if (event.name && event.name !== stack.at(-1).name) {
        // Do not close a different nested scope merely because an E has a name.
        mismatchedEnds++; matchingReliable = false;
      } else {
        const record = stack.pop().scroll;
        if (record) complete(record);
      }
    }
    for (const record of stack) if (record.scroll) {
      const { key, ...observation } = record.scroll;
      openScrolls.push({ ...observation, matchingReliable });
    }
  }
  openScrolls.sort((a, b) => a.ts - b.ts);
  return { decodedBytes: decoded.length, events: events.length, layoutEvents: layouts.length,
    layoutEventsWithStack, allLayoutEventsHaveStacks: layouts.length > 0 && layoutEventsWithStack === layouts.length,
    // Identifies the recorded native scroll target, not the JS caller, lock
    // owner or the reason an operation remained open when tracing stopped.
    exactNativeDomNodeProven: nativeNodeIdentified, v8SamplingEnabled: false,
    nativeScroll: { completedOperations: completedScrolls, openOperationCount: openScrolls.length,
      openAtTraceEnd: openScrolls.slice(-64), openOperationsTruncated: openScrolls.length > 64,
      unmatchedEnds, mismatchedEnds, observationScope: 'retained-trace-only',
      callerProven: false, blockingCauseProven: false } };
}

/**
 * Read-only observation of the existing Galaxy scan. A slow phase is a diagnostic
 * hint, never a new test verdict. The independent 180 s lifecycle remains owner
 * of failure and termination; this observer never retries or queries a stuck DOM.
 */
export function createChromiumStallDiagnostic({ browser, directory, evidence = {},
  stallMs = 5000, commandMs = 1000, flushMs = 3000, sampleMs = 1000,
  maxTraceBytes = 16 * 1024 * 1024, sampleProcesses = readBrowserProcessSamples } = {}) {
  Object.assign(evidence, { kind: 'chromium-galaxy-scan-diagnostic-v1', diagnosticOnly: true,
    changesVerdict: false, phase: null, phases: [], processSamples: [], errors: [],
    trace: { categories: [...galaxyTraceCategories], bufferKiB: 8192, started: false,
      saved: false, discarded: false, compressedBytes: 0, summary: null } });
  let client, startTask, captureTask, finishTask, stallTimer, heartbeat, stopped = false, finished = false;
  let keepTrace = false, logBytes = 0, tracingCompleteListener;
  const filename = path.join(directory, 'diagnostic.json');
  const errorRecord = (stage, error) => {
    if (evidence.errors.length < 24) evidence.errors.push({ stage, error: String(error), at: new Date().toISOString() });
  };
  const save = () => {
    try {
      fs.mkdirSync(directory, { recursive: true });
      fs.writeFileSync(filename + '.tmp', JSON.stringify(evidence, null, 2) + '\n');
      fs.renameSync(filename + '.tmp', filename);
    } catch (error) { errorRecord('host-checkpoint', error); }
  };
  const log = value => {
    const line = JSON.stringify(value) + '\n';
    if (logBytes + Buffer.byteLength(line) > 2 * 1024 * 1024) { evidence.hostLogTruncated = true; return; }
    try { fs.appendFileSync(path.join(directory, 'host-observations.jsonl'), line); logBytes += Buffer.byteLength(line); }
    catch (error) { errorRecord('host-log', error); }
  };
  const sample = label => {
    try {
      const observation = { kind: 'processes', at: new Date().toISOString(), label, ...sampleProcesses() };
      evidence.processSamples.push(observation);
      if (evidence.processSamples.length > 64) evidence.processSamples.shift();
      log(observation);
    } catch (error) { errorRecord('process-sample', error); }
  };
  const capture = reason => {
    if (captureTask) return captureTask;
    evidence.trace.firstCaptureRequest ??= { reason, phase: evidence.phase, at: new Date().toISOString(),
      pending: evidence.pending ? { ...evidence.pending } : null };
    evidence.trace.stopReason = evidence.trace.firstCaptureRequest.reason;
    evidence.trace.stopRequestedAt = evidence.trace.firstCaptureRequest.at;
    save(); // Persist host evidence before making a potentially blocked CDP request.
    if (!evidence.trace.started) return Promise.resolve();
    const chunks = [];
    let handle, expired = false;
    const requireCurrent = () => { if (expired) throw Error('Trace flush already ended at its host boundary'); };
    captureTask = bounded(async () => {
      const complete = new Promise(resolve => {
        tracingCompleteListener = resolve;
        client.once('Tracing.tracingComplete', tracingCompleteListener);
      });
      await client.send('Tracing.end');
      requireCurrent();
      const receipt = await complete;
      requireCurrent();
      handle = receipt.stream;
      if (!handle) throw Error('Trace completion did not provide a stream');
      evidence.trace.dataLossOccurred = receipt.dataLossOccurred === true;
      if (keepTrace) {
        for (;;) {
          const chunk = await client.send('IO.read', { handle, size: 65536 });
          requireCurrent();
          const bytes = chunk.base64Encoded ? Buffer.from(chunk.data, 'base64') : Buffer.from(chunk.data);
          evidence.trace.compressedBytes += bytes.length;
          if (evidence.trace.compressedBytes > maxTraceBytes) throw Error('Trace stream exceeded the bounded byte limit');
          chunks.push(bytes);
          if (chunk.eof) break;
        }
        const buffer = Buffer.concat(chunks);
        fs.writeFileSync(path.join(directory, 'chromium-trace.json.gz'), buffer);
        evidence.trace.saved = true;
        try { evidence.trace.summary = summarizeBrowserTrace(buffer); }
        catch (error) { errorRecord('trace-summary', error); }
      } else evidence.trace.discarded = true;
      await client.send('IO.close', { handle }); handle = undefined;
      requireCurrent();
      evidence.trace.completedAt = new Date().toISOString();
    }, flushMs, 'Independent Chromium trace flush').catch(error => {
      expired = true; errorRecord('trace-flush', error);
    }).finally(() => {
      if (tracingCompleteListener) client.off('Tracing.tracingComplete', tracingCompleteListener);
      // The bounded task may outlive a timed-out CDP request. Never wait for it
      // during lifecycle termination; the owned browser process is closed there.
      if (handle) void bounded(() => client.send('IO.close', { handle }), commandMs, 'Trace stream close').catch(error => errorRecord('trace-stream-close', error));
      save();
    });
    return captureTask;
  };
  const api = {
    evidence,
    start() {
      if (stopped) return Promise.resolve();
      if (startTask) return startTask;
      evidence.startedAt = new Date().toISOString(); save(); sample('start');
      let expired = false;
      startTask = bounded(async () => {
        client = await browser.newBrowserCDPSession();
        if (expired || stopped) {
          await bounded(() => client.detach(), commandMs, 'Late trace session detach');
          return;
        }
        await client.send('Tracing.start', { transferMode: 'ReturnAsStream', streamFormat: 'json', streamCompression: 'gzip',
          traceConfig: { recordMode: 'recordContinuously', traceBufferSizeInKb: 8192,
            includedCategories: [...galaxyTraceCategories] } });
        if (expired || stopped) {
          await bounded(() => client.send('Tracing.end'), commandMs, 'Late trace stop').catch(() => {});
          await bounded(() => client.detach(), commandMs, 'Late trace session detach');
          return;
        }
        evidence.trace.started = true;
      }, commandMs, 'Chromium trace start').catch(error => {
        expired = true; errorRecord('trace-start', error);
      }).finally(() => {
        save();
        if (!stopped) { heartbeat = setInterval(() => { sample('heartbeat'); save(); }, sampleMs); heartbeat.unref(); }
      });
      return startTask;
    },
    setPhase(phase) {
      if (stopped || evidence.failure) return;
      clearTimeout(stallTimer);
      const observation = { kind: 'phase', phase, at: new Date().toISOString() };
      evidence.phase = phase; evidence.phases.push(observation);
      if (evidence.phases.length > 128) evidence.phases.shift();
      log(observation); save();
      stallTimer = setTimeout(() => {
        keepTrace = true;
        const observation = { phase, observedAt: new Date().toISOString(), thresholdMs: stallMs };
        if (!evidence.pending) evidence.pending = observation;
        else {
          (evidence.laterPending ??= []).push(observation);
          if (evidence.laterPending.length > 16) evidence.laterPending.shift();
        }
        sample('phase-pending'); save();
        void capture('phase-pending');
      }, stallMs);
      stallTimer.unref();
    },
    noteFailure(error) {
      if (finished) return;
      keepTrace = true;
      evidence.failure ??= { phase: evidence.phase, error: String(error), at: new Date().toISOString(),
        duringDiagnosticFinish: stopped };
      if (evidence.trace.discarded) evidence.trace.unavailableForFailure = 'discard-started-before-this-failure';
      clearTimeout(stallTimer); sample('scope-failure'); save();
      void capture('scope-failure');
    },
    finish() {
      if (finishTask) return finishTask;
      stopped = true; clearTimeout(stallTimer); clearInterval(heartbeat);
      sample('finish'); evidence.observationStoppedAt = new Date().toISOString(); save();
      finishTask = (async () => {
        await capture(keepTrace ? 'scan-failed-or-slow' : 'scan-complete');
        if (client) await bounded(() => client.detach(), commandMs, 'Trace session detach').catch(error => errorRecord('trace-detach', error));
        finished = true; evidence.finishedAt = new Date().toISOString();
        save();
      })();
      return finishTask;
    },
  };
  return api;
}
