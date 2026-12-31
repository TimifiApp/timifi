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
    def test_chat_and_check_are_serial_and_expired_clients_do_not_run(self):
        entered = threading.Event()
        release = threading.Event()
        calls = []

        def run(task, _):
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
