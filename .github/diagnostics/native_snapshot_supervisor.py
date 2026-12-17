"""Bounded supervisor for one explicitly authorized OWN CI renderer snapshot.

Run by existing noninteractive CI sudo only after review. No host setting,
external debug symbols, symbol network, core, locals, arguments or environment.
All files are written by the unprivileged caller; privileged output uses stdout.
"""
import argparse
import hashlib
import json
import math
import os
import pathlib
import re
import resource
import select
import selectors
import signal
import stat
import subprocess
import time

PROC = pathlib.Path('/proc')
OUTPUT_CAP = 256 * 1024
MAP_RAW_READ_CAP = 1024 * 1024
MAP_METADATA_CAP = 128 * 1024


def identity(pid):
    raw = (PROC / str(pid) / 'stat').read_text()
    end = raw.rfind(')'); fields = raw[end+2:].split()
    status = (PROC / str(pid) / 'status').read_text()
    uids = [int(v) for v in re.search(r'^Uid:\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)', status, re.M).groups()]
    tracer = int(re.search(r'^TracerPid:\s+(\d+)', status, re.M).group(1))
    executable = (PROC / str(pid) / 'exe').stat()
    return {'pid': int(pid), 'parent': int(fields[1]), 'startTicks': int(fields[19]),
            'state': fields[0], 'uids': uids, 'tracerPid': tracer,
            'exeDev': executable.st_dev, 'exeIno': executable.st_ino}


def same(a, b):
    return all(a[k] == b[k] for k in ('pid', 'startTicks', 'uids', 'exeDev', 'exeIno'))


def owned_target(expected, harness, uid, pinned):
    target = identity(expected['pid'])
    if not same(target, expected):
        raise ValueError('target-identity-changed')
    actual_harness = identity(harness['pid'])
    if not same(actual_harness, harness) or actual_harness['uids'] != [uid]*4:
        raise ValueError('harness-identity-changed')
    if target['uids'] != [uid]*4:
        raise ValueError('target-uid-not-isolated-runner')
    if (target['exeDev'], target['exeIno']) != (pinned['exeDev'], pinned['exeIno']):
        raise ValueError('target-not-verified-browser-binary')
    cursor = target; seen = set()
    for _ in range(64):
        if cursor['pid'] in seen or cursor['parent'] <= 1:
            break
        seen.add(cursor['pid'])
        if cursor['parent'] == harness['pid']:
            return target
        cursor = identity(cursor['parent'])
    raise ValueError('target-not-owned-harness-descendant')


def mapped_images(pid, pinned):
    """Read bounded metadata bytes only; no target memory contents are read."""
    with (PROC / str(pid) / 'maps').open('rb') as handle:
        raw = handle.read(MAP_RAW_READ_CAP+1)
    return summarize_map_metadata(raw, pinned)


def summarize_map_metadata(raw, pinned, raw_cap=MAP_RAW_READ_CAP, metadata_cap=MAP_METADATA_CAP):
    """Preserve EVERY executable mapping plus EVERY exact target-ELF segment.

    Ordinary non-executable heap/data rows need no instruction-PC association.
    Any incomplete scan, malformed row, missing pinned code, or oversized selected
    metadata FAILS before attach. A failed summary never pretends to be full maps.
    """
    complete = len(raw) <= raw_cap
    scanned = raw if complete else raw[:raw_cap]
    partial_last = not complete and not scanned.endswith(b'\n')
    lines = scanned.splitlines()
    if partial_last:
        lines = lines[:-1]
    selected = []; omitted = {}; malformed = 0; target_segments = target_exec = executable_rows = 0
    expected_device = (os.major(pinned['exeDev']), os.minor(pinned['exeDev']))
    for raw_line in lines:
        fields = raw_line.decode('utf-8', 'replace').split(None, 5)
        valid = (len(fields) >= 5 and re.fullmatch(r'[0-9a-f]+-[0-9a-f]+', fields[0])
                 and re.fullmatch(r'[r-][w-][x-][ps]', fields[1])
                 and re.fullmatch(r'[0-9a-f]+', fields[2])
                 and re.fullmatch(r'[0-9a-f]+:[0-9a-f]+', fields[3]) and re.fullmatch(r'[0-9]+', fields[4]))
        if valid:
            start, end = (int(value, 16) for value in fields[0].split('-'))
            valid = start < end
        if not valid:
            malformed += 1; continue
        device = tuple(int(part, 16) for part in fields[3].split(':'))
        inode = int(fields[4]); path = fields[5] if len(fields) == 6 else ''
        target = device == expected_device and inode == pinned['exeIno']
        executable = 'x' in fields[1]
        executable_rows += executable
        if not target and not executable:
            reason = 'anonymous-nonexecuting' if inode == 0 else 'other-file-backed-nonexecuting'
            omitted[reason] = omitted.get(reason, 0)+1
            continue
        if target:
            target_segments += 1; target_exec += executable
            kind = 'exact-pinned-target-elf-segment'
        elif inode == 0 or path.startswith(('[', 'memfd:', '/memfd:')):
            kind = 'anonymous-or-jit-executable-unknown'
        else:
            kind = 'file-backed-executable-elf-identity-unverified'
        selected.append({'range': fields[0], 'permissions': fields[1], 'offset': fields[2],
                         'device': fields[3], 'inode': fields[4],
                         'image': pathlib.Path(path).name if path else None,
                         'association': kind})
    summary = {'rawReadBytes': len(raw), 'rawReadCapBytes': raw_cap,
        'rawScanComplete': complete, 'fullRawByteCount': len(raw) if complete else None,
        'fullMapRowCount': len(lines) if complete else None, 'completeRowsScanned': len(lines),
        'partialFinalRowDiscarded': partial_last, 'malformedRows': malformed,
        'selectedRowCount': len(selected), 'executableRowsScanned': executable_rows,
        'pinnedTargetElfSegments': target_segments, 'pinnedTargetExecutableSegments': target_exec,
        'omittedRowCounts': omitted, 'fullMapsClaimed': False,
        'selectedMetadataCapBytes': metadata_cap, 'preAttachSnapshot': True,
        'mapsAndBacktraceAreNotAtomic': True, 'anonymousJitIdentityEstablished': False,
        'allRequiredCodeMappingsPreserved': False, 'mappings': []}
    reason = ('map-raw-scan-bound' if not complete else 'map-malformed-row' if malformed
              else 'map-pinned-target-code-missing' if target_exec == 0 else None)
    if reason is None:
        summary['mappings'] = selected
        summary['allRequiredCodeMappingsPreserved'] = True
        encoded = json.dumps(summary, separators=(',', ':')).encode()
        summary['selectedMetadataBytesBeforeFinalCountField'] = len(encoded)
        if len(json.dumps(summary, separators=(',', ':')).encode()) > metadata_cap:
            reason = 'map-selected-code-metadata-bound'
    if reason is not None:
        # Do not emit a silently truncated critical mapping set. No attach follows.
        summary['mappings'] = []; summary['allRequiredCodeMappingsPreserved'] = False
        summary['failureReason'] = reason
        summary['criticalMappingsNotEmittedBecauseCaptureRejected'] = True
    return summary


def gdb_command(expected, harness, uid, pinned, expires):
    # One explicit Python command owns attach/identity check/backtrace/detach.
    # If validation fails after a numeric-PID attach, no backtrace is collected.
    validation = pathlib.Path(__file__).read_text().split('def identity(pid):', 1)[1]
    validation = 'def identity(pid):' + validation.split('\ndef mapped_images(', 1)[0]
    program = ('import os,pathlib,re,time,gdb\nPROC=pathlib.Path("/proc")\n' + validation
               + '\nexpected=' + repr(expected) + '\nharness=' + repr(harness)
               + '\nuid=' + repr(uid) + '\npinned=' + repr(pinned) + '\nexpires=' + repr(expires) + '\n'
               + 'try:\n'
                 '    if expires-time.monotonic()<1.5: raise RuntimeError("expired-before-attach")\n'
                 '    owned_target(expected,harness,uid,pinned)\n'
                 '    if expires-time.monotonic()<1.5: raise RuntimeError("expired-immediately-before-attach")\n'
                 '    print("NATIVE_SNAPSHOT_ATTACH_START "+str(time.monotonic()))\n'
                 '    gdb.execute("attach "+str(expected["pid"]))\n'
                 '    actual=owned_target(expected,harness,uid,pinned)\n'
                 '    if gdb.selected_inferior().pid!=expected["pid"] or actual["tracerPid"]!=os.getpid(): raise RuntimeError("postattach-inferior-or-tracer-mismatch")\n'
                 '    if expires-time.monotonic()<1.5: raise RuntimeError("expired-before-backtrace")\n'
                 '    print("NATIVE_SNAPSHOT_IDENTITY_OK")\n'
                 '    threads=[t for t in gdb.selected_inferior().threads() if t.ptid[1]==expected["pid"]]\n'
                 '    if len(threads)!=1: raise RuntimeError("renderer-main-LWP-not-unique")\n'
                 '    threads[0].switch()\n'
                 '    print("NATIVE_SNAPSHOT_MAIN_BEGIN")\n'
                 '    gdb.execute("bt -no-filters -frame-arguments none -entry-values no 30")\n'
                 '    print("NATIVE_SNAPSHOT_MAIN_END")\n'
                 '    if expires-time.monotonic()<1.5: raise RuntimeError("expired-before-all-thread-backtrace")\n'
                 '    print("NATIVE_SNAPSHOT_ALL_BEGIN")\n'
                 '    gdb.execute("thread apply all bt -no-filters -frame-arguments none -entry-values no 30")\n'
                 '    print("NATIVE_SNAPSHOT_ALL_END")\n'
                 'finally:\n'
                 '    if gdb.selected_inferior().pid:\n'
                 '        gdb.execute("detach")\n')
    commands = ['set pagination off', 'set print frame-arguments none', 'set print entry-values no',
                'set debuginfod enabled off', 'set debug-file-directory /nonexistent',
                'python exec(' + repr(program) + ')']
    argv = ['/usr/bin/gdb', '--nx', '--nh', '--batch', '--quiet',
            '-iex', 'set auto-load off', '-iex', 'set debuginfod enabled off']
    for command in commands:
        argv += ['-ex', command]
    return argv


def supervise(command, expected, harness, uid, pinned, expires, capture_seconds=4.0,
              output_cap=OUTPUT_CAP):
    """Actual child/PIDFD management; injectable command permits safe dummy tests."""
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    started = time.monotonic()
    if not math.isfinite(expires):
        raise ValueError('invalid-supervisor-expiry')
    expires = min(expires, started+8)
    result = {'diagnosticOnly': True, 'releaseAcceptance': False, 'attemptedAttach': False,
              'targetExpected': expected, 'numericPidAttachNotAtomicWithPidfd': True,
              'absoluteExpiryMonotonic': expires, 'nativeCauseEstablished': False,
              'targetPauseDurationGuaranteed': False, 'externalDebugSymbolsRequested': False,
              'debugLookupDisabled': True, 'matchingCfTDwarfEstablished': False,
              'actualGdbObjfilesInspected': False, 'supervisorStartedMonotonic': started,
              'noCoreNoArgsNoLocalsNoEnv': True, 'termSent': False, 'killSent': False,
              'pidfdResumeSent': False, 'cleanupConfirmed': False}
    # The absolute deadline is inherited from before sudo starts, closing the
    # old delayed-sudo/late-attach window. An expired helper must never attach.
    if expires-started < 2.0:
        result.update({'limitation': 'request-expired-or-insufficient-cleanup-margin', 'cleanupConfirmed': True})
        return result
    target_fd = gdb_fd = None; process = None; selector = None
    kept = bytearray(); total = 0; observations = []
    try:
        before = owned_target(expected, harness, uid, pinned)
        if before['state'] in ('T', 't') or before['tracerPid'] != 0:
            raise ValueError('target-already-stopped-or-traced')
        target_fd = os.pidfd_open(expected['pid'], 0)
        if select.select([target_fd], [], [], 0)[0]:
            raise ValueError('target-exited-before-attach')
        before = owned_target(expected, harness, uid, pinned)
        if before['state'] in ('T', 't') or before['tracerPid'] != 0:
            raise ValueError('target-state-changed-before-attach')
        result['targetBefore'] = before
        maps = mapped_images(expected['pid'], pinned)
        result['mapsSummary'] = {key: value for key, value in maps.items() if key != 'mappings'}
        if not maps['allRequiredCodeMappingsPreserved']:
            raise ValueError(maps['failureReason'])
        result['mappedImages'] = maps['mappings']
        if expires-time.monotonic() < 2.0:
            raise ValueError('request-expired-before-gdb-start')
        process = subprocess.Popen(command, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                                   stderr=subprocess.STDOUT, start_new_session=True,
                                   env={'PATH': '/usr/sbin:/usr/bin:/sbin:/bin', 'LANG': 'C.UTF-8',
                                        'LC_ALL': 'C.UTF-8', 'DEBUGINFOD_URLS': ''})
        result['attemptedAttach'] = True
        result['supervisedGdbPid'] = process.pid
        gdb_fd = os.pidfd_open(process.pid, 0)
        os.set_blocking(process.stdout.fileno(), False)
        selector = selectors.DefaultSelector(); selector.register(process.stdout, selectors.EVENT_READ)
        terminate_at = min(time.monotonic()+capture_seconds, expires-1.5)
        def drain(timeout):
            nonlocal total
            for key, _ in selector.select(timeout):
                chunk = os.read(key.fd, 16384)
                if chunk:
                    total += len(chunk)
                    kept.extend(chunk[:max(0, output_cap-len(kept))])
                else:
                    selector.unregister(key.fileobj)
        while time.monotonic() < terminate_at:
            drain(.02)
            try:
                current = identity(expected['pid'])
                observations.append({'elapsedSeconds': round(time.monotonic()-started, 4),
                    'sameIdentity': same(expected, current), 'state': current['state'], 'tracerPid': current['tracerPid']})
            except OSError:
                observations.append({'elapsedSeconds': round(time.monotonic()-started, 4), 'exited': True})
            if process.poll() is not None and not selector.get_map():
                break
        if process.poll() is None:
            signal.pidfd_send_signal(gdb_fd, signal.SIGTERM); result['termSent'] = True
            until = min(time.monotonic()+.4, expires-.8)
            while process.poll() is None and time.monotonic() < until:
                drain(.02)
        if process.poll() is None:
            signal.pidfd_send_signal(gdb_fd, signal.SIGKILL); result['killSent'] = True
            until = min(time.monotonic()+.4, expires-.3)
            while process.poll() is None and time.monotonic() < until:
                drain(.02)
        # Drain/discard excess until EOF or the inherited deadline. Output cap
        # never kills only a supervisor or leaves an intentionally live tracer.
        while selector.get_map() and time.monotonic() < expires-.1:
            drain(.01)
            if process.poll() is None:
                break
        result['gdbExitCode'] = process.poll()
        result['gdbReaped'] = process.poll() is not None
        try:
            after = owned_target(expected, harness, uid, pinned)
            if result['gdbReaped'] and after['tracerPid'] == 0:
                if after['state'] in ('T', 't'):
                    signal.pidfd_send_signal(target_fd, signal.SIGCONT)
                    result['pidfdResumeSent'] = True
                    until = min(time.monotonic()+.1, expires)
                    while time.monotonic() < until:
                        after = owned_target(expected, harness, uid, pinned)
                        if after['state'] not in ('T', 't'):
                            break
                result['cleanupConfirmed'] = after['tracerPid'] == 0 and after['state'] not in ('T', 't')
            result['targetAfter'] = after
        except ProcessLookupError:
            result['targetAfter'] = {'exited': True}; result['cleanupConfirmed'] = True
    except (OSError, ValueError) as error:
        result['limitation'] = type(error).__name__+': '+str(error)[:160]
        if process is None:
            result['cleanupConfirmed'] = True
    finally:
        # Also own/reap the tracer when a pipe/proc/selector operation throws.
        # The old inactive draft could otherwise leave a privileged child alive.
        if process is not None:
            try:
                if process.poll() is None:
                    if gdb_fd is not None:
                        signal.pidfd_send_signal(gdb_fd, signal.SIGKILL)
                    else:
                        process.kill()  # This unreaped direct child cannot be a reused PID.
                    result['killSent'] = True
                    try:
                        process.wait(timeout=max(.01, min(.3, expires-time.monotonic())))
                    except subprocess.TimeoutExpired:
                        pass
                result['gdbExitCode'] = process.poll()
                result['gdbReaped'] = process.poll() is not None
            except OSError as error:
                result['tracerCleanupLimitation'] = type(error).__name__
        if result['attemptedAttach'] and not result['cleanupConfirmed'] and target_fd is not None:
            try:
                if select.select([target_fd], [], [], 0)[0]:
                    result['targetAfter'] = {'exited': True}; result['cleanupConfirmed'] = True
                elif result.get('gdbReaped'):
                    after = owned_target(expected, harness, uid, pinned)
                    if after['tracerPid'] == 0 and after['state'] in ('T', 't'):
                        signal.pidfd_send_signal(target_fd, signal.SIGCONT)
                        result['pidfdResumeSent'] = True
                        after = owned_target(expected, harness, uid, pinned)
                    result['targetAfter'] = after
                    result['cleanupConfirmed'] = after['tracerPid'] == 0 and after['state'] not in ('T', 't')
            except (OSError, ValueError) as error:
                result['targetCleanupLimitation'] = type(error).__name__
        if selector is not None:
            selector.close()
        if process is not None and process.stdout is not None:
            process.stdout.close()
        for fd in (target_fd, gdb_fd):
            if fd is not None:
                os.close(fd)
    output = bytes(kept).decode('utf-8', 'replace')
    result.update({'invocationElapsedSeconds': time.monotonic()-started,
        'observations': observations, 'retainedOutputBytes': len(kept), 'totalOutputBytes': total,
        'outputTruncated': total > len(kept), 'backtrace': output,
        'backtraceIdentityGuardPassed': bool(re.search(r'^NATIVE_SNAPSHOT_IDENTITY_OK$', output, re.M)),
        'rendererMainStackComplete': all(re.search('^'+marker+'$', output, re.M) for marker in ('NATIVE_SNAPSHOT_MAIN_BEGIN', 'NATIVE_SNAPSHOT_MAIN_END')),
        'allThreadStacksComplete': all(re.search('^'+marker+'$', output, re.M) for marker in ('NATIVE_SNAPSHOT_ALL_BEGIN', 'NATIVE_SNAPSHOT_ALL_END')),
        'attachPermissionDenied': bool(re.search('Operation not permitted|ptrace:.*permitted|permission denied', output, re.I)),
        'mustAbortIsolatedHarness': result['attemptedAttach'],
        'symbolLimitation': 'Actual executable/system exports only; unknown Chrome addresses remain unsymbolized. No matching CfT DWARF is established.'})
    return result


def read_request(path):
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW)
    try:
        info = os.fstat(fd)
        if not stat.S_ISREG(info.st_mode) or info.st_size > 32768 or info.st_mode & 0o077:
            raise ValueError('request-file-type-size-or-mode')
        request = json.loads(os.read(fd, 32769))
        sudo_uid = os.environ.get('SUDO_UID', '')
        if not sudo_uid.isdecimal() or int(sudo_uid) == 0 or type(request['runnerUid']) is not int:
            raise ValueError('actual-sudo-caller-uid-required')
        if info.st_uid != request['runnerUid'] or request['runnerUid'] != int(sudo_uid):
            raise ValueError('request-owner-mismatch')
    finally:
        os.close(fd)
    if request['schemaVersion'] != 1 or not re.fullmatch(r'[a-f0-9]{32}', request['nonce']):
        raise ValueError('request-schema')
    for key in ('requestedAtMonotonic', 'expiresMonotonic'):
        if not math.isfinite(request[key]):
            raise ValueError('invalid-monotonic-bound')
    if not 0 < request['expiresMonotonic']-request['requestedAtMonotonic'] <= 8:
        raise ValueError('invalid-eight-second-expiry')
    now = time.monotonic()
    if request['requestedAtMonotonic'] > now or not 0 < request['expiresMonotonic']-now <= 8:
        raise ValueError('future-or-expired-request')
    if request['harness']['uids'] != [request['runnerUid']]*4:
        raise ValueError('harness-uid-mismatch')
    return request


def main():
    parser = argparse.ArgumentParser(); parser.add_argument('--request', required=True)
    args = parser.parse_args()
    if os.getuid() != 0:
        raise SystemExit('This reviewed helper requires the existing isolated CI sudo context')
    request = read_request(args.request)
    result = supervise(gdb_command(request['target'], request['harness'], request['runnerUid'], request['pinnedBinary'], request['expiresMonotonic']),
                       request['target'], request['harness'], request['runnerUid'], request['pinnedBinary'],
                       request['expiresMonotonic'])
    result.update({'nonce': request['nonce'], 'actualBinary': request['actualBinary'],
                   'requestedAtMonotonic': request['requestedAtMonotonic']})
    print(json.dumps(result, separators=(',', ':')))


if __name__ == '__main__':
    main()
