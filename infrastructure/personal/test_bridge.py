"""Linux smoke tests for the shared model gate. No model account or network needed."""
import concurrent.futures
import socket
import tempfile
import threading
import time
import unittest
from unittest.mock import patch

import bridge


class Admission(unittest.TestCase):
    def test_model_and_effort_are_per_request(self):
        original = list(bridge.OPTIONS)
        for model in ('gpt-6.1-terra', 'gpt-6.2-sol', 'gpt-6.3-astra'):
            for effort in ('low', 'medium', 'high'):
                args = bridge.selected_options(dict(model=model, effort=effort))
                self.assertEqual(args[args.index('--model')+1], model)
                self.assertEqual(args[args.index('--effort')+1], effort)
                self.assertEqual(bridge.OPTIONS, original)
        for bad in [dict(model='--config', effort='low'),dict(model=model,effort='max'),{},[]]:
            with self.assertRaises(ValueError):
                bridge.selected_options(bad)

    def test_cli_receives_and_reports_selection(self):
        import json
        import subprocess
        from pathlib import Path

        for model in ('gpt-6.1-terra', 'gpt-6.2-sol', 'gpt-6.3-astra'):
            for effort in ('low', 'medium', 'high'):
                def fake_cli(args, **kwargs):
                    if 'login' in args:
                        return subprocess.CompletedProcess(args, 0, b'Logged in using ChatGPT')
                    self.assertEqual(args[args.index('--model')+1], model)
                    self.assertEqual(args[args.index('--effort')+1], effort)
                    dest = Path(args[args.index('--output-last-message')+1])
                    dest.write_text(json.dumps(dict(text='ok', action='none', target='',
                        openSettings=False, progress='', finding='', roomTitle='', memories=[dict(category='tool',text='test',evidence='test',replaceId='')], argumentsJson='{}')))
                    return subprocess.CompletedProcess(args, 0, b'', b'')

                with patch.object(bridge.subprocess, 'run', fake_cli):
                    result = bridge.reply(b'synthetic', inference=dict(model=model, effort=effort))
                    self.assertEqual(result['memories'][0]['text'], 'test')
                    self.assertEqual((result['model'], result['effort']), (model, effort))

    def test_chat_and_check_are_serial_and_expired_clients_do_not_run(self):
        entered = threading.Event()
        release = threading.Event()
        calls = []

        def run(task, _, inference):
            calls.append(task)
            if task == 'monitor':
                entered.set()
                release.wait(3)
            return task

        with tempfile.TemporaryDirectory() as temp, patch.object(bridge, 'reply', run):
            def client(task, wait=2, closed=False):
                one, two = socket.socketpair()
                with one, two:
                    if closed:
                        two.close()
                    return bridge.serial_reply(task, (), one, temp + '/gate', wait)

            with concurrent.futures.ThreadPoolExecutor(2) as pool:
                check = pool.submit(client, 'monitor')
                self.assertTrue(entered.wait(1))
                chat = pool.submit(client, 'chat')
                self.assertEqual(client('expired', 0), {'error': 'BUSY'})
                self.assertEqual(client('stopped', closed=True), {'error': 'TIMEOUT'})
                time.sleep(.1)
                self.assertEqual(calls, ['monitor'])
                release.set()
                self.assertEqual(check.result(), 'monitor')
                self.assertEqual(chat.result(), 'chat')
                self.assertEqual(calls, ['monitor', 'chat'])


if __name__ == '__main__':
    unittest.main()
