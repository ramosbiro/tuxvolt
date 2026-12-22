import unittest

from tests.fake import Fake
from tuxvolt.hardware import Files
from tuxvolt.hardware.machine import Machine


class Cover(unittest.TestCase):
    def test_the_keyboard_of_the_z13_is_seen_on_usb(self):
        f = Fake("laptop")  # a Flow Z13 GZ301ZE
        self.assertIs(Machine(Files(f.root)).cover(), False)
        f.put("/sys/bus/usb/devices/1-3/idVendor", "0b05")
        f.put("/sys/bus/usb/devices/1-3/idProduct", "1a30")
        self.assertIs(Machine(Files(f.root)).cover(), True)

    def test_other_machines_have_no_cover(self):
        self.assertIsNone(Machine(Files(Fake("desktop").root)).cover())


if __name__ == "__main__":
    unittest.main()
