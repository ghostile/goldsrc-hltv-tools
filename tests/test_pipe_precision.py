"""Regression checks for event precision and pipe boundaries under sampling."""
import sys
import unittest
import struct
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from goldsrc_demo import Demo


class PipePrecisionTests(unittest.TestCase):
    def demo(self):
        d = Demo.__new__(Demo)
        d.frames, d.cur_ents, d.times = {}, [], [1.0]
        d.max_fps, d.hltv, d.maxclients = None, True, 32
        d.models = {63: 'models/pipebomb.mdl', 64: 'models/ngrenade.mdl'}
        d._pipe_entities = set()
        d._loading_frame = False
        d.dtime = 1.005
        d.snapshot = lambda ents: d.times.append(d.dtime)
        return d

    def test_birth_and_removal_survive_animation_throttle(self):
        d = self.demo()
        d.set_frame(1, [(298, {'modelindex': 63})])
        self.assertEqual(d.times, [1.0, 1.005])
        d.dtime = 1.010
        d.set_frame(2, [])
        self.assertEqual(d.times, [1.0, 1.005, 1.010])

    def test_ordinary_motion_remains_throttled(self):
        d = self.demo()
        d._pipe_entities = {298}
        d.set_frame(1, [(298, {'modelindex': 63, 'origin[0]': 100})])
        self.assertEqual(d.times, [1.0])

    def test_nonpipe_reuse_ends_pipe_lifetime(self):
        d = self.demo()
        d._pipe_entities = {298}
        d.set_frame(1, [(298, {'modelindex': 64})])
        self.assertEqual(d.times, [1.0, 1.005])

    def test_replacement_with_same_pipe_count_is_retained(self):
        d = self.demo()
        d._pipe_entities = {298}
        d.set_frame(1, [(299, {'modelindex': 63})])
        self.assertEqual(d.times, [1.0, 1.005])

    def test_event_subtraction_does_not_round_each_endpoint(self):
        d = self.demo()
        d.event_log = []
        d.dtime = 160.44273376464844
        d.log_event(27, 3, None, 0)
        d.dtime = 161.24647521972656
        d.log_event(32, 1023, None, 0)
        self.assertAlmostEqual(d.event_log[1][0] - d.event_log[0][0], 0.803741455078125, places=12)

    def test_encoded_event_delay_is_added_once(self):
        d = self.demo()
        d.event_log = []
        d.dtime = 1.234567
        d.log_event(27, 3, None, 0.07)
        self.assertAlmostEqual(d.event_log[0][0], 1.304567, places=12)

    def test_client_loading_clock_and_separate_effect_frames(self):
        header = bytearray(544)
        header[:8] = b'HLDEMO\0\0'
        struct.pack_into('<ii', header, 8, 5, 48)
        header[276:280] = b'tfc\0'
        def frame(kind, t, payload=b''):
            return struct.pack('<Bfi', kind, t, 0) + payload
        packet = bytes(436 + 28) + struct.pack('<i', 0)
        args = struct.pack('<ii3f3f3fiffiiii', 0, 1, 10, 20, 30, 4, 5, 6, 0, 0, 0, 1, 7, 8, 9, 10, 11, 12)
        data = (header + frame(0, 21.362, packet) + frame(5, 162.024)
                + frame(2, 0) + frame(1, 0, packet)
                + frame(6, 1.25, struct.pack('<iif', 1, 27, 0.07) + args)
                + frame(1, 2.0, packet) + frame(5, 2.01))
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'clock.dem'
            path.write_bytes(data)
            d = Demo(str(path))
            # Exercise the real frame decoder/clock and sampling gate, without
            # requiring network delta structures for this minimal fixture.
            d.parse_message = lambda msg, seq: d.set_frame(seq, [])
            d.snapshot = lambda ents: d.times.append(d.dtime)
            d.parse()
        self.assertEqual(list(d.times), [0.0, 2.0])
        self.assertEqual(d.duration, 2.0)
        self.assertEqual(d.event_log, [])
        self.assertEqual(len(d.client_event_log), 1)
        row = d.client_event_log[0]
        self.assertAlmostEqual(row[0], 1.32, places=6)
        self.assertEqual(row[1:], (1, 27, 10, 20, 30, 4, 5, 6, 7, 8, 9, 10, 11, 12, 1))


if __name__ == '__main__':
    unittest.main()
