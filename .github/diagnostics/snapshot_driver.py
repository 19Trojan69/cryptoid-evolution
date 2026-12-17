"""Unprivileged one-opportunity driver around the unchanged host observer.

The first saved native pending signal may produce a diagnostic snapshot; this
driver then interrupts its OWN isolated harness. It never promotes a result to
release acceptance or continues a perturbed case as acceptance evidence.
"""
import argparse
import datetime
import gzip
import json
import os
import pathlib
import resource
import select
import selectors
import signal
import subprocess
import sys
import time
import uuid

from native_snapshot_supervisor import identity, same, owned_target


def read_json(path, cap=65536):
    with pathlib.Path(path).open('rb') as handle:
        data = handle.read(cap+1)
    if len(data) > cap:
        raise ValueError('bounded-json-input')
    return json.loads(data)


def utc_seconds(value):
    return datetime.datetime.fromisoformat(value.replace('Z', '+00:00')).timestamp()


def write_json(path, value):
    path = pathlib.Path(path); temporary = path.with_name(path.name+'.tmp')
    temporary.write_text(json.dumps(value, indent=2)+'\n'); temporary.replace(path)


def fresh_pending(browser_output, started, harness, pins):
    progress = read_json(browser_output/'progress.json')
    phase = progress.get('phase', '')
    if progress.get('scope') != 'locale' or progress.get('profile') != 'portrait' or not phase.startswith('galaxy/'):
        return None
    locale = progress.get('locale')
    if locale not in ('en','de','es','fr','pt','it','pl','tr','ru','hr','cs','sk','hu','ro','sr','uk','th','zh','vi'):
        return None
    directory = browser_output/'portrait'/locale/'galaxy-stall-diagnostic'
    diagnostic = read_json(directory/'diagnostic.json', 512*1024)
    pending = diagnostic.get('pending')
    if not pending or pending.get('thresholdMs') != 5000 or pending['phase'] != phase or diagnostic.get('phase') != phase:
        return None
    if utc_seconds(pending['observedAt']) < started or utc_seconds(diagnostic['startedAt']) < started:
        return None
    report = read_json(browser_output/'results.json', 64*1024*1024)
    case = report['cases'][-1]
    if case['locale'] != locale or case['profile'] != 'portrait':
        return None
    remaining = 180-(time.time()-utc_seconds(case['startedAt']))
    if remaining < 15:
        return None
    trace = directory/'chromium-trace.json.gz'
    if not trace.is_file() or trace.stat().st_size > 16*1024*1024:
        return None
    with gzip.open(trace, 'rb') as handle:
        raw = handle.read(32*1024*1024+1)
    if len(raw) > 32*1024*1024:
        raise ValueError('native-trace-bound')
    events = json.loads(raw)['traceEvents']
    pids = {event['pid'] for event in events if event.get('name') == 'thread_name'
            and event.get('args', {}).get('name') == 'CrRendererMain' and event.get('pid') == event.get('tid')}
    targets = []
    for pid in pids:
        try:
            expected = identity(pid)
            target = owned_target(expected, harness, os.getuid(), pins)
            if target['state'] not in ('T', 't') and target['tracerPid'] == 0:
                targets.append(target)
        except (OSError, ValueError):
            pass
    if len(targets) != 1:
        return None
    return {'phase': phase, 'locale': locale, 'profile': 'portrait', 'pending': pending,
            'trace': str(trace), 'target': targets[0], 'remainingOriginalLifecycleSeconds': remaining,
            'caseStartedAt': case['startedAt'], 'progressPath': str(browser_output/'progress.json'),
            'diagnosticPath': str(directory/'diagnostic.json')}


def require_abort_coverage(pinned, harness, target):
    for expected in (harness, target):
        if not any(same(expected, row) and not select.select([fd], [], [], 0)[0] for fd, row in pinned):
            raise ValueError('required-harness-or-renderer-abort-pidfd-missing')


def pending_still_current(pending):
    progress = read_json(pending['progressPath'])
    diagnostic = read_json(pending['diagnosticPath'], 512*1024)
    return (progress.get('scope') == 'locale' and progress.get('phase') == pending['phase']
            and progress.get('locale') == pending['locale'] and progress.get('profile') == pending['profile']
            and diagnostic.get('phase') == pending['phase']
            and diagnostic.get('pending', {}).get('observedAt') == pending['pending']['observedAt']
            and 180-(time.time()-utc_seconds(pending['caseStartedAt'])) >= 15)


def owned_descendant_fds(harness):
    """Pin already verified OWN descendants before interrupting their parent."""
    rows = {}
    for path in pathlib.Path('/proc').iterdir():
        if not path.name.isdecimal():
            continue
        try:
            row = identity(int(path.name))
            if row['uids'] == [os.getuid()]*4:
                rows[row['pid']] = row
        except OSError:
            pass
    result = []
    if not same(identity(harness['pid']), harness):
        return result
    for expected in rows.values():
        cursor = expected; seen = set(); belongs = expected['pid'] == harness['pid']
        while not belongs and cursor['pid'] not in seen:
            seen.add(cursor['pid'])
            belongs = cursor['parent'] == harness['pid']
            if belongs or cursor['parent'] not in rows:
                break
            cursor = rows[cursor['parent']]
        if belongs:
            try:
                fd = os.pidfd_open(expected['pid'], 0)
                if same(expected, identity(expected['pid'])):
                    result.append((fd, expected))
                else:
                    os.close(fd)
            except OSError:
                pass
    return result


def abort_owned(observer, harness, pinned=None):
    receipt = {'onlyPreviouslyVerifiedOwnedDescendants': True, 'signals': [], 'remainingPinnedPids': [],
               'cleanupScope': 'Previously identity-validated and pinned OWN descendants only',
               'absenceOfNewForkedDescendantsProven': False, 'globalCleanupGuaranteeClaimed': False}
    if pinned is None:
        try:
            pinned = owned_descendant_fds(harness) if harness else []
        except (OSError, ValueError) as error:
            pinned = []; receipt['discoveryLimitation'] = type(error).__name__
    try:
        # The unchanged observer forwards this to its owned npm/Node harness,
        # allowing interruption evidence and Playwright cleanup to be saved.
        if observer.poll() is None:
            try:
                observer.terminate(); receipt['observerTerminated'] = True
            except ProcessLookupError:
                pass
            try:
                observer.wait(timeout=1)
            except subprocess.TimeoutExpired:
                pass
        for sig in (signal.SIGTERM, signal.SIGKILL):
            for fd, expected in pinned:
                if not select.select([fd], [], [], 0)[0]:
                    try:
                        signal.pidfd_send_signal(fd, sig)
                        receipt['signals'].append({'pid': expected['pid'], 'signal': sig.name, 'viaPidfd': True})
                    except ProcessLookupError:
                        pass
            until = time.monotonic()+.3
            while time.monotonic() < until and any(not select.select([fd], [], [], 0)[0] for fd, _ in pinned):
                time.sleep(.01)
        if observer.poll() is None:
            observer.kill()  # Unreaped direct child, never an arbitrary process/group.
            try:
                observer.wait(timeout=.3)
            except subprocess.TimeoutExpired:
                pass
        receipt['remainingPinnedPids'] = [row['pid'] for fd, row in pinned if not select.select([fd], [], [], 0)[0]]
        receipt['observerReaped'] = observer.poll() is not None
    finally:
        for fd, _ in pinned:
            os.close(fd)
    receipt['cleanupConfirmed'] = not receipt['remainingPinnedPids'] and receipt['observerReaped'] and 'discoveryLimitation' not in receipt
    return receipt


def invoke_supervisor(tools, output, pending, harness, pins):
    started = time.monotonic()
    request = {'schemaVersion': 1, 'nonce': uuid.uuid4().hex, 'runnerUid': os.getuid(),
        'requestedAtMonotonic': started, 'expiresMonotonic': started+8,
        'target': pending['target'], 'harness': harness,
        'pinnedBinary': {key: pins[key] for key in ('exeDev', 'exeIno')},
        'actualBinary': pins}
    path = output/'private-snapshot-request.json'
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, 'w') as handle:
        json.dump(request, handle)
    command = ['sudo', '-n', '--', '/usr/bin/python3', '-I', str(tools/'native_snapshot_supervisor.py'), '--request', str(path)]
    child = subprocess.Popen(command, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    os.set_blocking(child.stdout.fileno(), False)
    selector = selectors.DefaultSelector(); selector.register(child.stdout, selectors.EVENT_READ)
    data = bytearray(); total = 0
    try:
        while time.monotonic() < request['expiresMonotonic']+.5:
            for key, _ in selector.select(.02):
                chunk = os.read(key.fd, 16384)
                if chunk:
                    total += len(chunk); data.extend(chunk[:max(0, 2*1024*1024-len(data))])
                else:
                    selector.unregister(key.fileobj)
            if child.poll() is not None and not selector.get_map():
                break
    finally:
        selector.close(); child.stdout.close()
        # Do not kill only sudo and orphan a privileged tracer. The supervisor
        # owns GDB and enforces the pre-sudo expiry; the caller aborts its own
        # isolated harness if the supervisor cannot be confirmed complete.
    text = data.decode('utf-8', 'replace')
    (output/'supervisor-output.txt').write_text(text)
    try:
        result = json.loads(text)
        valid = (isinstance(result, dict) and result.get('nonce') == request['nonce']
                 and result.get('diagnosticOnly') is True and result.get('releaseAcceptance') is False
                 and result.get('targetExpected') == request['target']
                 and result.get('actualBinary') == request['actualBinary']
                 and type(result.get('attemptedAttach')) is bool
                 and type(result.get('cleanupConfirmed')) is bool
                 and child.poll() == 0)
        if not valid:
            raise ValueError('incomplete-mismatched-or-nonzero-supervisor-receipt')
    except json.JSONDecodeError:
        result = {'diagnosticOnly': True, 'releaseAcceptance': False,
                  'attemptedAttach': 'unconfirmed', 'cleanupConfirmed': False,
                  'limitation': 'supervisor-result-unavailable-or-non-JSON; abort isolated harness'}
        valid = False
    except ValueError:
        result = {'diagnosticOnly': True, 'releaseAcceptance': False,
                  'attemptedAttach': 'unconfirmed', 'cleanupConfirmed': False,
                  'limitation': 'incomplete-mismatched-or-nonzero-supervisor-receipt; abort isolated harness'}
        valid = False
    result['supervisorReceiptVerified'] = valid
    result['driverSupervisorExitCode'] = child.poll()
    result['driverSupervisorReaped'] = child.poll() is not None
    result['driverTotalPipeBytes'] = total
    result['driverOutputTruncated'] = total > len(data)
    result['pendingBeforeAnyAttach'] = pending
    result['requestNonce'] = request['nonce']
    return result


def main():
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    parser = argparse.ArgumentParser()
    parser.add_argument('--output-dir', required=True, type=pathlib.Path)
    parser.add_argument('--host-output', required=True, type=pathlib.Path)
    parser.add_argument('--browser-output', required=True, type=pathlib.Path)
    parser.add_argument('--pins', required=True, type=pathlib.Path)
    parser.add_argument('--state-file', required=True, type=pathlib.Path)
    parser.add_argument('command', nargs=argparse.REMAINDER)
    args = parser.parse_args(); command = args.command[1:] if args.command[:1] == ['--'] else args.command
    if not command:
        parser.error('An unchanged harness command is required')
    args.output_dir.mkdir(parents=True, exist_ok=True)
    tools = pathlib.Path(__file__).resolve().parent
    pins = read_json(args.pins); executable = pathlib.Path(pins['executablePath']).stat()
    pins.update({'exeDev': executable.st_dev, 'exeIno': executable.st_ino})
    started = time.time(); observer = None; observer_identity = None; harness = None
    abort_fds = None; consumed = False; interrupted = []; code = 70
    result = {'diagnosticOnly': True, 'releaseAcceptance': False, 'noNativeCauseClaim': True}
    previous_handlers = {}
    def on_signal(signum, _frame):
        interrupted.append(signum)  # Cleanup remains outside the signal handler.
    for sig in (signal.SIGTERM, signal.SIGINT):
        previous_handlers[sig] = signal.signal(sig, on_signal)
    try:
        observer = subprocess.Popen([sys.executable, str(tools/'block05-host-observer.py'),
            '--output-dir', str(args.host_output), '--', *command], start_new_session=True)
        observer_identity = identity(observer.pid)
        if observer_identity['uids'] != [os.getuid()]*4:
            raise ValueError('own-direct-observer-uid-mismatch')
        while observer.poll() is None:
            if interrupted:
                result['interruptedSignals'] = interrupted
                break
            if harness is None:
                try:
                    with (args.host_output/'host-observations.jsonl').open() as handle:
                        first = json.loads(handle.readline())
                except (FileNotFoundError, json.JSONDecodeError):
                    time.sleep(.1); continue
                if first['kind'] != 'start' or first['observerPid'] != observer.pid or utc_seconds(first['at']) < started:
                    raise ValueError('stale-or-mismatched-observer-start-record')
                if not same(identity(observer.pid), observer_identity):
                    raise ValueError('own-direct-observer-identity-changed')
                harness = identity(first['harnessPid'])
                if harness['parent'] != observer.pid or harness['uids'] != [os.getuid()]*4:
                    raise ValueError('harness-not-direct-owned-observer-child')
            if not args.state_file.exists():
                try:
                    pending = fresh_pending(args.browser_output, started, harness, pins)
                except (FileNotFoundError, json.JSONDecodeError):
                    pending = None
                if pending is not None:
                    fd = os.open(args.state_file, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
                    with os.fdopen(fd, 'w') as handle:
                        json.dump({'firstPending': pending, 'oneOpportunityConsumed': True}, handle)
                    consumed = True
                    abort_fds = owned_descendant_fds(harness)
                    require_abort_coverage(abort_fds, harness, pending['target'])
                    if interrupted or not pending_still_current(pending):
                        raise ValueError('first-pending-phase-resolved-before-privileged-invoke')
                    result.update(invoke_supervisor(tools, args.output_dir, pending, harness, pins))
                    result['caseInterruptedAfterSnapshotOpportunity'] = True
                    break  # Never continue or accept a case perturbed by attach.
            time.sleep(.1)
        else:
            code = observer.wait()
    except Exception as error:
        result['limitation'] = type(error).__name__+': '+str(error)[:160]
    finally:
        if observer is not None and (observer.poll() is None or abort_fds is not None):
            anchor = harness or observer_identity
            result['ownedHarnessAbort'] = abort_owned(observer, anchor, pinned=abort_fds)
        result.update({'diagnosticOnly': True, 'releaseAcceptance': False,
                       'snapshotOpportunityConsumed': consumed, 'driverExitCode': code,
                       'interruptedSignals': interrupted})
        write_json(args.output_dir/('native-snapshot.json' if consumed else 'driver-summary.json'), result)
        if consumed:
            write_json(args.state_file, result)
        for sig, handler in previous_handlers.items():
            signal.signal(sig, handler)
    return code


if __name__ == '__main__':
    raise SystemExit(main())
