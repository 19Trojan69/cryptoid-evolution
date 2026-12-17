"""Controlled OWN child tests: process signals/PIDFD cleanup, never ptrace/browser."""
import importlib.util
import ast
import json
import os
import pathlib
import signal
import subprocess
import sys
import time
import tempfile
import unittest
from unittest import mock

PATH = pathlib.Path(__file__).with_name('native_snapshot_supervisor.py')
spec = importlib.util.spec_from_file_location('snapshot', PATH)
snapshot = importlib.util.module_from_spec(spec); spec.loader.exec_module(snapshot)


class Supervision(unittest.TestCase):
    def setUp(self):
        self.target = subprocess.Popen([sys.executable, '-c', 'import time;time.sleep(30)'])
        self.expected = snapshot.identity(self.target.pid)
        self.harness = snapshot.identity(os.getpid())
        self.pinned = {k: self.expected[k] for k in ('exeDev', 'exeIno')}

    def tearDown(self):
        if self.target.poll() is None:
            os.kill(self.target.pid, signal.SIGCONT)
            self.target.kill()
        self.target.wait(timeout=2)

    def run_command(self, body, **kwargs):
        command = [sys.executable, '-c', body]
        return snapshot.supervise(command, self.expected, self.harness, os.getuid(), self.pinned,
                                  time.monotonic()+3.0, capture_seconds=.15, **kwargs)

    def test_expired_sudo_request_cannot_start_child(self):
        result = snapshot.supervise(['/not-an-executable'], self.expected, self.harness,
            os.getuid(), self.pinned, time.monotonic()-1)
        self.assertFalse(result['attemptedAttach']); self.assertTrue(result['cleanupConfirmed'])

    def test_supervisor_clamps_oversized_deadline(self):
        started = time.monotonic()
        result = snapshot.supervise([sys.executable, '-c', 'pass'], self.expected, self.harness,
            os.getuid(), self.pinned, started+600)
        self.assertLessEqual(result['absoluteExpiryMonotonic'], started+8.01)
        self.assertTrue(result['gdbReaped'])

    def test_wrong_identity_cannot_start_child_or_resume_target(self):
        self.expected['startTicks'] += 1
        result = self.run_command('raise AssertionError("must not run")')
        self.assertFalse(result['attemptedAttach']); self.assertFalse(result['pidfdResumeSent'])

    def test_preexisting_stopped_target_is_not_attached_or_resumed(self):
        os.kill(self.target.pid, signal.SIGSTOP)
        until = time.monotonic()+1
        while snapshot.identity(self.target.pid)['state'] != 'T' and time.monotonic() < until:
            time.sleep(.005)
        result = self.run_command('raise AssertionError("must not run")')
        self.assertFalse(result['attemptedAttach']); self.assertFalse(result['pidfdResumeSent'])
        self.assertEqual(snapshot.identity(self.target.pid)['state'], 'T')

    def test_output_cap_drains_excess_and_reaps_child(self):
        result = self.run_command('import os;os.write(1,b"x"*500000)', output_cap=4096)
        self.assertTrue(result['gdbReaped']); self.assertTrue(result['outputTruncated'])
        self.assertEqual(result['retainedOutputBytes'], 4096)
        self.assertEqual(result['totalOutputBytes'], 500000)
        self.assertTrue(result['cleanupConfirmed'])

    def test_owned_stopped_child_is_resumed_after_tracer_exit(self):
        body = f'import os,signal;os.kill({self.target.pid},signal.SIGSTOP);print("NATIVE_SNAPSHOT_IDENTITY_OK")'
        result = self.run_command(body)
        self.assertTrue(result['gdbReaped']); self.assertTrue(result['pidfdResumeSent'])
        self.assertTrue(result['cleanupConfirmed']); self.assertTrue(result['mustAbortIsolatedHarness'])
        self.assertNotIn(snapshot.identity(self.target.pid)['state'], ('T', 't'))

    def test_hung_tracer_ignoring_term_is_killed_and_target_resumed(self):
        body = ('import os,signal,time;signal.signal(signal.SIGTERM,signal.SIG_IGN);'
                f'os.kill({self.target.pid},signal.SIGSTOP);time.sleep(20)')
        result = self.run_command(body)
        self.assertTrue(result['termSent']); self.assertTrue(result['killSent'])
        self.assertTrue(result['gdbReaped']); self.assertEqual(result['gdbExitCode'], -signal.SIGKILL)
        self.assertTrue(result['pidfdResumeSent']); self.assertTrue(result['cleanupConfirmed'])
        self.assertLess(result['invocationElapsedSeconds'], 2)

    def test_guard_program_has_no_target_call_write_or_external_symbols(self):
        command = snapshot.gdb_command(self.expected, self.harness, os.getuid(), self.pinned, time.monotonic()+8)
        text = ' '.join(command)
        self.assertIn('thread apply all bt', text)
        self.assertIn('set debuginfod enabled off', text)
        self.assertIn('set debug-file-directory /nonexistent', text)
        self.assertIn('NATIVE_SNAPSHOT_IDENTITY_OK', text)
        self.assertNotIn('bt full', text); self.assertNotIn('generate-core', text)
        self.assertNotIn('info locals', text); self.assertNotIn('info args', text)
        body = command[-1]
        self.assertTrue(body.startswith('python exec('))
        program = ast.literal_eval(body[len('python exec('):-1])
        ast.parse(program)
        self.assertIn('expired-immediately-before-attach', program)
        self.assertIn('postattach-inferior-or-tracer-mismatch', program)

    @unittest.skipIf(os.getuid() == 0, 'Request owner tests require an ordinary runner UID')
    def test_request_caller_future_and_mode_guards(self):
        now = time.monotonic()
        request = {'schemaVersion': 1, 'nonce': 'a'*32, 'runnerUid': os.getuid(),
                   'requestedAtMonotonic': now, 'expiresMonotonic': now+8, 'harness': self.harness}
        with tempfile.TemporaryDirectory() as directory:
            path = pathlib.Path(directory)/'request.json'
            path.write_text(json.dumps(request)); path.chmod(0o600)
            with mock.patch.dict(os.environ, {'SUDO_UID': str(os.getuid())}):
                self.assertEqual(snapshot.read_request(path)['nonce'], 'a'*32)
                request.update(requestedAtMonotonic=now+60, expiresMonotonic=now+68)
                path.write_text(json.dumps(request))
                with self.assertRaisesRegex(ValueError, 'future-or-expired'):
                    snapshot.read_request(path)
                request.update(requestedAtMonotonic=now, expiresMonotonic=now+8)
                path.write_text(json.dumps(request)); path.chmod(0o644)
                with self.assertRaisesRegex(ValueError, 'type-size-or-mode'):
                    snapshot.read_request(path)
            path.chmod(0o600)
            with mock.patch.dict(os.environ, {'SUDO_UID': str(os.getuid()+1)}):
                with self.assertRaisesRegex(ValueError, 'owner-mismatch'):
                    snapshot.read_request(path)

    def test_driver_fail_closed_kills_only_prepinned_dummy_descendants(self):
        import snapshot_driver
        child_code = 'import signal,time;signal.signal(signal.SIGTERM,signal.SIG_IGN);print("READY",flush=True);time.sleep(30)'
        parent_code = ('import subprocess,sys,signal,time;'
                       f'h=subprocess.Popen([sys.executable,"-c",{child_code!r}],stdout=subprocess.PIPE,text=True);'
                       'assert h.stdout.readline().strip()=="READY";'
                       'print(h.pid,flush=True);time.sleep(30)')
        observer = subprocess.Popen([sys.executable, '-c', parent_code], stdout=subprocess.PIPE, text=True,
                                    start_new_session=True)
        pid = int(observer.stdout.readline()); pinned_fd = os.pidfd_open(pid, 0)
        try:
            harness = snapshot.identity(pid)
            prepared = snapshot_driver.owned_descendant_fds(harness)
            result = snapshot_driver.abort_owned(observer, harness, pinned=prepared)
            self.assertTrue(result['cleanupConfirmed'])
            self.assertTrue(result['onlyPreviouslyVerifiedOwnedDescendants'])
            self.assertEqual({entry['pid'] for entry in result['signals']}, {pid})
            self.assertTrue(all(entry['viaPidfd'] for entry in result['signals']))
            self.assertTrue(any(entry['signal'] == 'SIGKILL' for entry in result['signals']))
            self.assertIsNotNone(observer.poll())
        finally:
            import select
            if not select.select([pinned_fd], [], [], 0)[0]:
                signal.pidfd_send_signal(pinned_fd, signal.SIGKILL)
            os.close(pinned_fd)
            if observer.poll() is None:
                observer.kill()
            observer.wait(timeout=2); observer.stdout.close()

    def test_preinvoke_coverage_requires_both_exact_harness_and_renderer(self):
        import snapshot_driver
        target_fd = os.pidfd_open(self.target.pid, 0)
        harness_fd = os.pidfd_open(os.getpid(), 0)
        try:
            with self.assertRaisesRegex(ValueError, 'abort-pidfd-missing'):
                snapshot_driver.require_abort_coverage([(target_fd, self.expected)], self.harness, self.expected)
            snapshot_driver.require_abort_coverage([(target_fd, self.expected), (harness_fd, self.harness)],
                                                   self.harness, self.expected)
        finally:
            os.close(target_fd); os.close(harness_fd)

    def test_malformed_incomplete_and_nonzero_supervisor_receipts_are_not_verified(self):
        import snapshot_driver
        real_popen = subprocess.Popen
        for mode in ('malformed', 'incomplete', 'nonzero'):
            with self.subTest(mode=mode), tempfile.TemporaryDirectory() as directory:
                output = pathlib.Path(directory)
                def fake_sudo(command, **kwargs):
                    self.assertEqual(command[:6], ['sudo', '-n', '--', '/usr/bin/python3', '-I',
                                                  str(PATH.with_name('native_snapshot_supervisor.py'))])
                    request = json.loads(pathlib.Path(command[-1]).read_text())
                    payload = {'nonce': request['nonce'], 'diagnosticOnly': True, 'releaseAcceptance': False,
                        'targetExpected': request['target'], 'actualBinary': request['actualBinary'],
                        'attemptedAttach': False, 'cleanupConfirmed': True}
                    text = 'not-json' if mode == 'malformed' else '{}' if mode == 'incomplete' else json.dumps(payload)
                    body = 'import sys;sys.stdout.write('+repr(text)+');sys.exit('+('1' if mode == 'nonzero' else '0')+')'
                    return real_popen([sys.executable, '-c', body], **kwargs)
                with mock.patch.object(snapshot_driver.subprocess, 'Popen', side_effect=fake_sudo):
                    result = snapshot_driver.invoke_supervisor(PATH.parent, output,
                        {'target': self.expected}, self.harness, self.pinned)
                self.assertFalse(result['supervisorReceiptVerified'])
                self.assertFalse(result['cleanupConfirmed'])

    def test_external_driver_signals_abort_only_its_own_isolated_harness(self):
        for sig in (signal.SIGTERM, signal.SIGINT):
            with self.subTest(signal=sig), tempfile.TemporaryDirectory() as directory:
                root = pathlib.Path(directory); pins = root/'pins.json'
                pins.write_text(json.dumps({'executablePath': sys.executable}))
                command = [sys.executable, str(PATH.with_name('snapshot_driver.py')),
                    '--output-dir', str(root/'out'), '--host-output', str(root/'host'),
                    '--browser-output', str(root/'browser'), '--pins', str(pins),
                    '--state-file', str(root/'opportunity.json'), '--', sys.executable, '-c',
                    'import signal,time;signal.signal(signal.SIGTERM,signal.SIG_IGN);time.sleep(30)']
                driver = subprocess.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
                driver_fd = os.pidfd_open(driver.pid, 0); harness_fd = None
                try:
                    until = time.monotonic()+3; first = None
                    while time.monotonic() < until:
                        try:
                            first = json.loads((root/'host/host-observations.jsonl').read_text().splitlines()[0]); break
                        except (FileNotFoundError, IndexError, json.JSONDecodeError):
                            time.sleep(.01)
                    self.assertIsNotNone(first)
                    harness_fd = os.pidfd_open(first['harnessPid'], 0)
                    signal.pidfd_send_signal(driver_fd, sig)
                    driver.wait(timeout=4)
                    result = json.loads((root/'out/driver-summary.json').read_text())
                    self.assertEqual(driver.returncode, 70)
                    self.assertIn(sig, result['interruptedSignals'])
                    self.assertFalse(result['releaseAcceptance'])
                    self.assertTrue(result['ownedHarnessAbort']['onlyPreviouslyVerifiedOwnedDescendants'])
                    self.assertIsNone(self.target.poll(), 'Unrelated sentinel must remain alive')
                    import select
                    self.assertTrue(select.select([harness_fd], [], [], 0)[0])
                finally:
                    if driver.poll() is None:
                        signal.pidfd_send_signal(driver_fd, signal.SIGKILL)
                    if harness_fd is not None:
                        import select
                        if not select.select([harness_fd], [], [], 0)[0]:
                            signal.pidfd_send_signal(harness_fd, signal.SIGKILL)
                        os.close(harness_fd)
                    driver.wait(timeout=2); driver.stdout.close(); driver.stderr.close(); os.close(driver_fd)

    def map_fixture(self):
        pinned = {'exeDev': os.makedev(8, 1), 'exeIno': 99}
        critical = (b'400000-401000 r--p 00000000 08:01 99 /official/chrome\n'
                    b'401000-402000 r-xp 00001000 08:01 99 /official/chrome\n'
                    b'402000-403000 rw-p 00002000 08:01 99 /official/chrome\n'
                    b'700000-701000 r-xp 00000000 08:01 120 /lib/libc.so.6\n'
                    b'800000-801000 r-xp 00000000 00:00 0 [anon:jit]\n')
        return pinned, critical

    def test_large_heap_metadata_keeps_all_code_and_exact_elf_under_original_output_cap(self):
        pinned, critical = self.map_fixture()
        heap = b''.join(f'{0x1000000+i*4096:x}-{0x1000000+(i+1)*4096:x} rw-p 00000000 00:00 0 [anon:heap]\n'.encode()
                        for i in range(4000))
        raw = heap+critical
        self.assertGreater(len(raw), 128*1024)
        summary = snapshot.summarize_map_metadata(raw, pinned)
        self.assertTrue(summary['rawScanComplete']); self.assertTrue(summary['allRequiredCodeMappingsPreserved'])
        self.assertEqual(summary['rawReadBytes'], len(raw)); self.assertEqual(summary['fullMapRowCount'], 4005)
        self.assertEqual(summary['selectedRowCount'], 5); self.assertEqual(summary['pinnedTargetElfSegments'], 3)
        self.assertEqual(summary['omittedRowCounts'], {'anonymous-nonexecuting': 4000})
        self.assertEqual(summary['mappings'][-1]['association'], 'anonymous-or-jit-executable-unknown')
        self.assertFalse(summary['fullMapsClaimed']); self.assertFalse(summary['anonymousJitIdentityEstablished'])
        self.assertLessEqual(len(json.dumps(summary,separators=(',',':')).encode()), 128*1024)

    def test_raw_one_mib_limit_fails_closed_even_when_pinned_elf_was_seen(self):
        pinned, critical = self.map_fixture()
        raw = (critical+b'900000-901000 rw-p 00000000 00:00 0 [anon:heap]\n'*30000)[:snapshot.MAP_RAW_READ_CAP+1]
        summary = snapshot.summarize_map_metadata(raw, pinned)
        self.assertEqual(summary['rawReadBytes'], 1024*1024+1)
        self.assertFalse(summary['rawScanComplete']); self.assertIsNone(summary['fullRawByteCount'])
        self.assertIsNone(summary['fullMapRowCount']); self.assertFalse(summary['allRequiredCodeMappingsPreserved'])
        self.assertEqual(summary['failureReason'], 'map-raw-scan-bound'); self.assertEqual(summary['mappings'], [])

    def test_excess_critical_metadata_is_rejected_instead_of_silently_truncated(self):
        pinned, critical = self.map_fixture()
        many = b''.join(f'{0x2000000+i*4096:x}-{0x2000000+(i+1)*4096:x} r-xp 00000000 08:01 {1000+i} /lib/code-{i}.so\n'.encode()
                        for i in range(1200))
        summary = snapshot.summarize_map_metadata(critical+many, pinned)
        self.assertTrue(summary['rawScanComplete']); self.assertEqual(summary['selectedRowCount'], 1205)
        self.assertFalse(summary['allRequiredCodeMappingsPreserved'])
        self.assertEqual(summary['failureReason'], 'map-selected-code-metadata-bound')
        self.assertEqual(summary['mappings'], []); self.assertTrue(summary['criticalMappingsNotEmittedBecauseCaptureRejected'])

    def test_malformed_or_missing_exact_target_mapping_rejects_code_association(self):
        pinned, critical = self.map_fixture()
        malformed = snapshot.summarize_map_metadata(critical+b'not a maps row\n', pinned)
        self.assertEqual(malformed['failureReason'], 'map-malformed-row')
        self.assertFalse(malformed['allRequiredCodeMappingsPreserved'])
        missing = snapshot.summarize_map_metadata(critical, {**pinned, 'exeIno': 98})
        self.assertEqual(missing['failureReason'], 'map-pinned-target-code-missing')
        self.assertFalse(missing['allRequiredCodeMappingsPreserved'])

    def test_map_rejection_retains_counts_and_does_not_start_capture_child(self):
        rejected = {'allRequiredCodeMappingsPreserved': False, 'failureReason': 'map-raw-scan-bound',
                    'rawReadBytes': 1024*1024+1, 'rawScanComplete': False, 'mappings': []}
        with mock.patch.object(snapshot, 'mapped_images', return_value=rejected):
            result = snapshot.supervise(['/not-an-executable'], self.expected, self.harness,
                os.getuid(), self.pinned, time.monotonic()+3)
        self.assertFalse(result['attemptedAttach']); self.assertTrue(result['cleanupConfirmed'])
        self.assertEqual(result['mapsSummary']['rawReadBytes'], 1024*1024+1)
        self.assertIn('map-raw-scan-bound', result['limitation'])

    def test_reversed_empty_ranges_and_non_ascii_inode_are_malformed(self):
        pinned, critical = self.map_fixture()
        for bad in ('401000-400000 r-xp 00001000 08:01 99 /official/chrome\n',
                    '401000-401000 r-xp 00001000 08:01 99 /official/chrome\n',
                    '401000-402000 r-xp 00001000 08:01 ٩٩ /official/chrome\n'):
            with self.subTest(row=bad):
                summary = snapshot.summarize_map_metadata(critical+bad.encode(), pinned)
                self.assertEqual(summary['malformedRows'], 1)
                self.assertEqual(summary['failureReason'], 'map-malformed-row')
                self.assertFalse(summary['allRequiredCodeMappingsPreserved'])
                self.assertEqual(summary['mappings'], [])


if __name__ == '__main__':
    unittest.main(verbosity=2)
