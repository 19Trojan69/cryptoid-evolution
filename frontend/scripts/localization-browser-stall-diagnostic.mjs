import fs from 'node:fs';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';

export const galaxyTraceCategories = Object.freeze([
  'devtools.timeline', 'disabled-by-default-devtools.timeline.stack',
]);

export const traceCollectorPolicies = Object.freeze({
  'legacy-stacks-8m-3s': Object.freeze({ categories: galaxyTraceCategories, bufferKiB: 8192, flushMs: 3000 }),
  'timeline-8m-3s': Object.freeze({ categories: Object.freeze(['devtools.timeline']), bufferKiB: 8192, flushMs: 3000 }),
  'timeline-32m-8s': Object.freeze({ categories: Object.freeze(['devtools.timeline']), bufferKiB: 32768, flushMs: 8000 }),
});

export function resolveTraceCollectorPolicy(name) {
  if (typeof name !== 'string' || !Object.hasOwn(traceCollectorPolicies, name))
    throw Error('Unknown fixed diagnostic trace collector profile');
  return traceCollectorPolicies[name];
}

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

/** Describe retained evidence, without treating missing stacks as caller proof. */
export function summarizeBrowserTrace(buffer) {
  const decoded = gunzipSync(buffer, { maxOutputLength: 32 * 1024 * 1024 });
  const data = JSON.parse(decoded.toString('utf8'));
  const events = Array.isArray(data) ? data : data.traceEvents;
  if (!Array.isArray(events)) throw Error('Trace does not contain an event array');
  const layouts = events.filter(event => ['Layout', 'UpdateLayoutTree'].includes(event.name));
  const hasStack = event => [event.args?.data?.stackTrace, event.args?.beginData?.stackTrace,
    event.args?.stackTrace].some(stack => Array.isArray(stack) && stack.length > 0);
  const layoutEventsWithStack = layouts.filter(hasStack).length;
  return { decodedBytes: decoded.length, events: events.length, layoutEvents: layouts.length,
    layoutEventsWithStack, allLayoutEventsHaveStacks: layouts.length > 0 && layoutEventsWithStack === layouts.length,
    exactNativeDomNodeProven: false, v8SamplingEnabled: false };
}

/**
 * Read-only observation of the existing Galaxy scan. A slow phase is a diagnostic
 * hint, never a new test verdict. The independent 180 s lifecycle remains owner
 * of failure and termination; this observer never retries or queries a stuck DOM.
 * Native CDP tracing is explicit opt-in; standard observation remains host-only.
 * One pending Testnet Galaxy frame can additionally request a viewport PNG.
 * That request can stimulate rendering. Record it even if the frame returns.
 */
export function createChromiumStallDiagnostic({ browser, directory, evidence = {},
  traceRequested = false, captureOnPending = true, collectorProfile,
  stallMs = 5000, commandMs = 1000, flushMs = 3000, sampleMs = 1000,
  maxTraceBytes = 16 * 1024 * 1024, sampleProcesses = readBrowserProcessSamples } = {}) {
  if (typeof traceRequested !== 'boolean') throw Error('Native Chromium tracing requires an explicit boolean request');
  if (typeof captureOnPending !== 'boolean') throw Error('Pending trace capture policy requires an explicit boolean');
  const policy = collectorProfile === undefined ? null : resolveTraceCollectorPolicy(collectorProfile);
  const categories = policy?.categories ?? galaxyTraceCategories;
  const bufferKiB = policy?.bufferKiB ?? 8192;
  if (policy) flushMs = policy.flushMs;
  Object.assign(evidence, { kind: 'chromium-galaxy-scan-diagnostic-v1', diagnosticOnly: true,
    mode: traceRequested ? 'host-with-native-trace-requested' : 'host-only',
    changesVerdict: false, phase: null, phases: [], processSamples: [], errors: [],
    capturePolicy: captureOnPending ? 'pending-failure-or-finish' : 'failure-or-finish',
    collectorProfile: collectorProfile ?? null,
    trace: { requested: traceRequested, enabled: false, flushBudgetMs: flushMs, maxTraceBytes,
      bufferUsage: policy ? { reportingIntervalMs: 1000, samples: 0, first: null, last: null, peakPercentFull: null, peakEventCount: null } : null,
      categories: traceRequested ? [...categories] : [], bufferKiB: traceRequested ? bufferKiB : 0, started: false,
      disabledReason: traceRequested ? null : 'Native CDP tracing is opt-in; host observations remain active',
      saved: false, discarded: false, compressedBytes: 0, summary: null } });
  let client, startTask, captureTask, finishTask, stallTimer, heartbeat, stopped = false, finished = false;
  let keepTrace = false, logBytes = 0, tracingCompleteListener, bufferUsageListener;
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
  const startHeartbeat = () => {
    if (!stopped) { heartbeat = setInterval(() => { sample('heartbeat'); save(); }, sampleMs); heartbeat.unref(); }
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
    const flushStarted = performance.now();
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
      evidence.trace.completionReceipt = { dataLossOccurred: receipt.dataLossOccurred ?? null, streamProvided: Boolean(receipt.stream) };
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
      evidence.trace.flushElapsedMs = performance.now() - flushStarted;
      if (tracingCompleteListener) client.off('Tracing.tracingComplete', tracingCompleteListener);
      // The bounded task may outlive a timed-out CDP request. Never wait for it
      // during lifecycle termination; the owned browser process is closed there.
      if (handle) void bounded(() => client.send('IO.close', { handle }), commandMs, 'Trace stream close').catch(error => errorRecord('trace-stream-close', error));
      save();
    });
    return captureTask;
  };
  // This is a separate CDP session, never a Playwright screenshot or page
  // evaluation. The layout task still awaits the same native callback. Nothing
  // here races, resolves or cancels that task, or holds up lifecycle teardown.
  let frameTarget;
  const capturePendingFrame = async (target, observation) => {
    const current = () => !stopped && !evidence.failure && frameTarget === target
      && target.sample.nativeFrameAttempts[1].disposition === 'pending';
    if (!current() || evidence.pendingFrameScreenshot) return;
    keepTrace = true;
    const record = evidence.pendingFrameScreenshot = {
      phase: observation.phase, observedAt: observation.observedAt, thresholdMs: observation.thresholdMs,
      startedAt: new Date().toISOString(), status: 'attaching', diagnosticOnly: true,
      mayStimulateRendering: true, replacesNativeFrame: false,
    };
    save();
    let session;
    try {
      session = await target.page.context().newCDPSession(target.page);
      if (!current()) return;
      record.requestedAt = new Date().toISOString();
      record.status = 'requested';
      save();
      console.warn(JSON.stringify({ event: 'galaxy-pending-frame-screenshot', ...record }));
      const { data } = await session.send('Page.captureScreenshot',
        { format: 'png', fromSurface: true, captureBeyondViewport: false });
      if (stopped || evidence.failure) return;
      if (typeof data !== 'string' || data.length > 4 * 1024 * 1024) throw Error('Invalid or oversized viewport PNG');
      const png = Buffer.from(data, 'base64');
      if (png.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') throw Error('Invalid viewport PNG');
      const file = 'pending-galaxy-frame.png';
      fs.writeFileSync(path.join(directory, file), png);
      Object.assign(record, { status: 'saved', file, bytes: png.length,
        receivedAt: new Date().toISOString(), stillPendingAtReceipt: current() });
      save();
    } catch (error) {
      if (!stopped && !evidence.failure) {
        record.status = 'failed'; errorRecord('pending-frame-screenshot', error); save();
      }
    } finally {
      if (session) try { await session.detach(); } catch { /* The owning browser may already have closed. */ }
    }
  };
  const clearFrameTarget = () => {
    const record = evidence.pendingFrameScreenshot;
    if (frameTarget && record) {
      if (record.status === 'attaching') record.status = 'skipped';
      const attempt = frameTarget.sample.nativeFrameAttempts[1];
      if (attempt.frame) {
        record.originalCallbackObservedAt = new Date().toISOString();
        record.originalCallbackDisposition = attempt.disposition;
      }
    }
    frameTarget = undefined;
  };
  const api = {
    evidence,
    watchGalaxyFrame({ network, engine, profileFilter, smoke, page, view, area, sample }) {
      if (stopped || evidence.failure || evidence.pendingFrameScreenshot || captureOnPending
        || !traceRequested || !evidence.trace.started || network !== 'testnet' || engine !== 'chromium'
        || profileFilter !== 'portrait' || smoke !== false || view !== 'galaxy' || area.className !== 'galaxy-scroll'
        || area.document !== false || !/^scroll-\d+$/.test(area.id) || sample.actualTop !== sample.requestedTop
        || sample.layoutChecked !== false || sample.nativeFrames?.length !== 1 || sample.nativeFrameAttempts?.length !== 2
        || evidence.phase !== `galaxy/${area.id}/${sample.index}/layout-settle-animation-frame-2@${sample.actualTop}`) return;
      const [first, second] = sample.nativeFrameAttempts;
      if (first?.disposition === 'qualified' && second?.disposition === 'pending'
        && second.foreground?.visibilityState === 'visible' && second.foreground.hidden === false
        && second.foreground.hasFocus === true) frameTarget = { page, sample };
    },
    start() {
      if (stopped) return Promise.resolve();
      if (startTask) return startTask;
      evidence.startedAt = new Date().toISOString(); save(); sample('start');
      if (!traceRequested) {
        startHeartbeat();
        startTask = Promise.resolve();
        return startTask;
      }
      let expired = false;
      startTask = bounded(async () => {
        client = await browser.newBrowserCDPSession();
        if (expired || stopped) {
          await bounded(() => client.detach(), commandMs, 'Late trace session detach');
          return;
        }
        if (policy) {
          bufferUsageListener = receipt => {
            const row = { at: new Date().toISOString(), percentFull: receipt.percentFull ?? null,
              eventCount: receipt.eventCount ?? null, value: receipt.value ?? null };
            const usage = evidence.trace.bufferUsage;
            usage.samples++; usage.first ??= row; usage.last = row;
            if (Number.isFinite(row.percentFull)) usage.peakPercentFull = Math.max(usage.peakPercentFull ?? 0, row.percentFull);
            if (Number.isFinite(row.eventCount)) usage.peakEventCount = Math.max(usage.peakEventCount ?? 0, row.eventCount);
          };
          client.on('Tracing.bufferUsage', bufferUsageListener);
        }
        await client.send('Tracing.start', { ...(policy ? { bufferUsageReportingInterval: 1000 } : {}), transferMode: 'ReturnAsStream', streamFormat: 'json', streamCompression: 'gzip',
          traceConfig: { recordMode: 'recordContinuously', traceBufferSizeInKb: bufferKiB,
            includedCategories: [...categories] } });
        if (expired || stopped) {
          await bounded(() => client.send('Tracing.end'), commandMs, 'Late trace stop').catch(() => {});
          await bounded(() => client.detach(), commandMs, 'Late trace session detach');
          return;
        }
        evidence.trace.enabled = true;
        evidence.trace.started = true;
        evidence.trace.startedAt = new Date().toISOString();
      }, commandMs, 'Chromium trace start').catch(error => {
        expired = true; errorRecord('trace-start', error);
      }).finally(() => {
        save();
        startHeartbeat();
      });
      return startTask;
    },
    setPhase(phase) {
      if (stopped || evidence.failure) return;
      clearFrameTarget();
      clearTimeout(stallTimer);
      const observation = { kind: 'phase', phase, at: new Date().toISOString() };
      evidence.phase = phase; evidence.phases.push(observation);
      if (evidence.phases.length > 128) evidence.phases.shift();
      log(observation); save();
      stallTimer = setTimeout(() => {
        if (captureOnPending) keepTrace = true;
        const observation = { phase, observedAt: new Date().toISOString(), thresholdMs: stallMs };
        if (!evidence.pending) evidence.pending = observation;
        else {
          (evidence.laterPending ??= []).push(observation);
          if (evidence.laterPending.length > 16) evidence.laterPending.shift();
        }
        sample('phase-pending'); save();
        if (captureOnPending) void capture('phase-pending');
        else if (frameTarget) void capturePendingFrame(frameTarget, observation);
      }, stallMs);
      stallTimer.unref();
    },
    noteFailure(error) {
      if (finished) return;
      keepTrace = true;
      evidence.failure ??= { phase: evidence.phase, error: String(error), at: new Date().toISOString(),
        duringDiagnosticFinish: stopped };
      if (evidence.trace.discarded) evidence.trace.unavailableForFailure = 'discard-started-before-this-failure';
      clearFrameTarget(); clearTimeout(stallTimer); sample('scope-failure'); save();
      void capture('scope-failure');
    },
    finish() {
      if (finishTask) return finishTask;
      stopped = true; clearFrameTarget(); clearTimeout(stallTimer); clearInterval(heartbeat);
      if (evidence.pendingFrameScreenshot?.status === 'requested') evidence.pendingFrameScreenshot.status = 'incomplete';
      sample('finish'); evidence.observationStoppedAt = new Date().toISOString(); save();
      finishTask = (async () => {
        await capture(keepTrace ? 'scan-failed-or-slow' : 'scan-complete');
        if (client && bufferUsageListener) client.off('Tracing.bufferUsage', bufferUsageListener);
        if (client) await bounded(() => client.detach(), commandMs, 'Trace session detach').catch(error => errorRecord('trace-detach', error));
        finished = true; evidence.finishedAt = new Date().toISOString();
        save();
      })();
      return finishTask;
    },
  };
  return api;
}
