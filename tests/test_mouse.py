import os
import socket
import tempfile
import threading
import unittest

from tuxvolt import mouse


class FakeSpatha(threading.Thread):
    """Answers like a Spatha X would (as G-Helper reads it), and keeps what it was told."""

    def __init__(self, end):
        super().__init__(daemon=True)
        self.end, self.told = end, []
        self.dpi = [800, 1600, 3200, 19000]

    def run(self):
        while True:
            try:
                got = self.end.recv(65)
            except OSError:
                return
            if not got:
                return
            p = got[1:]
            self.told.append(p[:12])
            out = bytearray(64)
            out[0:3] = p[0:3]
            if p[:2] == b"\x12\x07":
                out[4], out[5], out[6], out[9] = 87, 3, 20, 1
            elif p[:3] == b"\x12\x00\x00":
                out[10], out[11] = 2, 1
            elif p[:3] == b"\x12\x04\x00":
                for i, d in enumerate(self.dpi):
                    raw = d // 50 - 1
                    out[4 + i * 2], out[5 + i * 2] = raw & 0xFF, raw >> 8
                out[12], out[16] = 3, 1
            elif p[:3] == b"\x12\x04\x03":
                out[4:7] = b"\xff\x00\x00"
            elif p[:2] == b"\x12\x03":
                out[4], out[5], out[6:9] = 0x01, 60, b"\x00\x80\xff"
            elif p[:3] == b"\x51\x31\x00":
                self.dpi[0] = ((p[4] | p[5] << 8) + 1) * 50
            self.end.send(bytes(out))  # no report id byte, as hidraw gives it


class MouseTest(unittest.TestCase):
    def setUp(self):
        a, b = socket.socketpair(socket.AF_UNIX, socket.SOCK_SEQPACKET)
        self.fake = FakeSpatha(b)
        self.fake.start()
        self.mouse = mouse.Mouse("spatha-x", "fake", fd=a.detach())

    def tearDown(self):
        self.mouse.close()

    def test_reads_what_armoury_crate_shows(self):
        s = self.mouse.read()
        self.assertEqual((s["battery"], s["charging"], s["sleep"], s["low_warning"]), (87, True, 5, 20))
        self.assertEqual(s["dpi"], [800, 1600, 3200, 19000])
        self.assertEqual((s["rate"], s["angle_snap"], s["profile"], s["dpi_slot"]), (1000, True, 2, 1))
        self.assertEqual(s["dpi_colors"][0], "#ff0000")
        self.assertEqual(s["lights"]["wheel"], {"mode": "breathing", "brightness": 60, "color": "#0080ff", "speed": 0})

    def test_changes_go_to_the_mouse_and_stay_there(self):
        mouse.apply(self.mouse, {"dpi": [0, 1200, "#00ff00"]})
        self.assertEqual(self.fake.dpi[0], 1200)
        self.assertEqual(self.fake.told[-1][:2], b"\x50\x03")  # kept in the mouse
        with self.assertRaises(ValueError):
            mouse.apply(self.mouse, {"rate": 125})  # the Spatha X does not do 125 Hz
        with self.assertRaises(ValueError):
            mouse.apply(self.mouse, {"dpi": [0, 25000]})

    def test_finds_only_interface_zero(self):
        root = tempfile.mkdtemp()
        for n, interface in ((3, "00"), (4, "01")):
            dev = os.path.join(root, f"sys/devices/usb/1-1:1.{n}")
            os.makedirs(os.path.join(dev, "hid"))
            with open(os.path.join(dev, "bInterfaceNumber"), "w") as f:
                f.write(interface)
            with open(os.path.join(dev, "hid/uevent"), "w") as f:
                f.write("HID_ID=0003:00000B05:00001979\n")
            os.makedirs(os.path.join(root, "sys/class/hidraw"), exist_ok=True)
            os.makedirs(os.path.join(root, f"sys/class/hidraw/hidraw{n}"))
            os.symlink(os.path.join(dev, "hid"), os.path.join(root, f"sys/class/hidraw/hidraw{n}/device"))
        self.assertEqual(mouse.find(root), [("spatha-x", 0x1979, "/dev/hidraw3")])


if __name__ == "__main__":
    unittest.main()
