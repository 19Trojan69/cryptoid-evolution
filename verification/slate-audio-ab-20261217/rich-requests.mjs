// Diagnostic-only: exact c47 HTTP observer setup/finalizer, rich variants only.
export function installRichRequests(page, entry) {
          const nativeRequests = [], nativeRequestTasks = [], requestObservers = [];
          let nativeRequestOverflow = false, nativeRequestsFrozen = false;
          const observeRequest = (event, listener) => {
            page.on(event, listener); requestObservers.push([event, listener]);
          };
          const mediaRequest = request => new URL(request.url()).pathname.startsWith('/story/');
          const recordRequest = value => {
            if (nativeRequestsFrozen) return;
            if (nativeRequests.length >= 256) { nativeRequestOverflow = true; return; }
            nativeRequests.push({ at: performance.now(), wallAt: Date.now(), ...value });
          };
          observeRequest('request', request => {
            if (mediaRequest(request)) recordRequest({ type: 'request', url: request.url(), method: request.method(),
              resourceType: request.resourceType(), range: request.headers().range ?? null });
          });
          observeRequest('response', response => {
            const request = response.request();
            if (mediaRequest(request)) {
              const headers = response.headers();
              recordRequest({ type: 'response', url: response.url(), status: response.status(),
                contentType: headers['content-type'] ?? null, contentLength: headers['content-length'] ?? null,
                contentRange: headers['content-range'] ?? null, acceptRanges: headers['accept-ranges'] ?? null });
            }
          });
          observeRequest('requestfinished', request => {
            if (!mediaRequest(request)) return;
            recordRequest({ type: 'requestfinished', url: request.url() });
            if (nativeRequestTasks.length >= 64) { nativeRequestOverflow = true; return; }
            nativeRequestTasks.push(request.sizes().then(sizes => recordRequest({ type: 'request-sizes',
              url: request.url(), sizes }), error => recordRequest({ type: 'request-sizes-error',
              url: request.url(), error: String(error).slice(0, 2048) })));
          });
          observeRequest('requestfailed', request => {
            if (mediaRequest(request)) recordRequest({ type: 'requestfailed', url: request.url(), failure: request.failure() });
          });
  return async () => {
            // Freeze the observed request window before native host teardown.
            // Detaching first makes the pending-task list stable; every already
            // observed size result settles before the final overflow decision.
            for (const [event, listener] of requestObservers) page.off(event, listener);
            await Promise.allSettled(nativeRequestTasks);
            nativeRequestsFrozen = true;
            entry.nativeRequestCapture = { observersDetached: true, frozen: true,
              endedBeforeHostTeardown: true, at: performance.now(), wallAt: Date.now() };
            entry.nativeRequests = nativeRequests;
            entry.nativeRequestOverflow = nativeRequestOverflow;
            if (nativeRequestOverflow) {
              entry.passed = false;
              entry.failure ??= 'Bounded native request diagnostics overflowed after pending observations settled';
            }
  };
}
