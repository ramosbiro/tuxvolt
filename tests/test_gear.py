import os
import tempfile
import unittest

from tuxvolt import gear, webhid


def put(root, path, text):
    os.makedirs(os.path.dirname(os.path.join(root, path)), exist_ok=True)
    with open(os.path.join(root, path), "w", encoding="utf-8") as file:
        file.write(text)


class Gear(unittest.TestCase):
    def test_the_kit_on_usb_and_the_machine_left_out(self):
        root = tempfile.mkdtemp()
        for name, product in (("1-1", "1c7d"), ("1-2", "1979"), ("1-3", "1977"), ("1-4", "1a30"), ("1-5", "abcd")):
            put(root, f"sys/bus/usb/devices/{name}/idVendor", "0b05")
            put(root, f"sys/bus/usb/devices/{name}/idProduct", product)
        put(root, "sys/bus/usb/devices/1-5/product", "ROG Something")
        found = {one["model"] or one["name"]: one for one in gear.usb(root)}
        self.assertEqual(found["falchion-ace-75-he"]["kind"], "keyboard")
        self.assertEqual(sorted(found["spatha-x"]["links"]), ["2.4 GHz", "USB"])  # one mouse, two links
        self.assertEqual(found["ROG Something"]["kind"], "other")
        self.assertNotIn(None, [one["kind"] for one in found.values()])
        self.assertEqual(len(found), 3)  # the Z13 keyboard cover is the machine's own


class WebHID(unittest.TestCase):
    def test_collections_of_a_vendor_interface(self):
        # usage page 0xFF31, usage 0x76, collection application, report id 0x5A, input and feature
        descriptor = bytes([0x06, 0x31, 0xFF, 0x09, 0x76, 0xA1, 0x01, 0x85, 0x5A, 0x19, 0x00, 0x2A, 0xFF, 0x00, 0x15, 0x00, 0x26, 0xFF, 0x00,
                            0x75, 0x08, 0x95, 0x05, 0x81, 0x00, 0xB1, 0x00, 0xC0])
        c = webhid.collections(descriptor)
        self.assertEqual((c[0]["usagePage"], c[0]["usage"], c[0]["type"]), (0xFF31, 0x76, 1))
        self.assertEqual([r["reportId"] for r in c[0]["inputReports"]], [0x5A])
        self.assertEqual([r["reportId"] for r in c[0]["featureReports"]], [0x5A])

    def test_only_the_asus_pages(self):
        self.assertTrue(webhid.allowed("https://gearlink.asus.com/en/device/7293"))
        self.assertFalse(webhid.allowed("https://example.com/"))
        self.assertFalse(webhid.allowed("http://gearlink.asus.com/"))
        self.assertFalse(webhid.allowed("https://gearlink.asus.com.evil.com/"))


if __name__ == "__main__":
    unittest.main()
