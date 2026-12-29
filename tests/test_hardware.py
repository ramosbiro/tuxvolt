import os
import shutil
import tempfile
import unittest

from tests.fake import GIGA, Fake
from tuxvolt.hardware import Files, ranges
from tuxvolt.hardware.battery import Battery
from tuxvolt.hardware.cpu import Cpu, short_name
from tuxvolt.hardware.disks import Disks
from tuxvolt.hardware.graphics import CALM, Graphics
from tuxvolt.hardware.machine import Machine
from tuxvolt.hardware.memory import Memory
from tuxvolt.hardware.network import Network
from tuxvolt.hardware.processes import Processes
from tuxvolt.hardware.sensors import Sensors, fans


class OnFakes(unittest.TestCase):
    def setUp(self):
        self.laptop, self.desktop = Fake("laptop"), Fake("desktop")
        self.addCleanup(shutil.rmtree, self.laptop.root)
        self.addCleanup(shutil.rmtree, self.desktop.root)

    def test_lists_of_the_kernel(self):
        self.assertEqual(ranges("0-3,8"), [0, 1, 2, 3, 8])
        self.assertEqual(ranges(""), [])

    def test_names(self):
        for given, wanted in (("12th Gen Intel(R) Core(TM) i9-12900H", "Intel Core i9-12900H"), ("AMD Ryzen 9 7900X 12-Core Processor", "AMD Ryzen 9 7900X"), ("Intel(R) Core(TM) i5-8250U CPU @ 1.60GHz", "Intel Core i5-8250U"), ("AMD Ryzen 7 5800H with Radeon Graphics", "AMD Ryzen 7 5800H")):
            self.assertEqual(short_name(given), wanted)
        laptop, desktop = Machine(Files(self.laptop.root)), Machine(Files(self.desktop.root))
        self.assertEqual((laptop.name, laptop.maker, laptop.kind), ("ASUS ROG Flow Z13 GZ301ZE", "ASUS", "tablet"))
        self.assertEqual((desktop.name, desktop.kind), ("MSI MAG X670E TOMAHAWK WIFI", "desktop"))

    def test_thinkcentre(self):
        for name, text in (("sys_vendor", "LENOVO"), ("product_name", "13E1S00R00"), ("product_version", "ThinkCentre M75q Gen 5"), ("product_family", "ThinkCentre M75q Gen 5"), ("chassis_type", "35")):
            self.desktop.put(f"/sys/class/dmi/id/{name}", text)
        tiny = Machine(Files(self.desktop.root))
        self.assertEqual((tiny.name, tiny.kind, tiny.product), ("Lenovo ThinkCentre M75q Gen 5", "mini", "thinkcentre-m75q-gen5"))

    def test_processor(self):
        cpu = Cpu(Files(self.laptop.root))
        self.assertEqual((cpu.cores, cpu.threads, len(cpu.efficient)), (14, 20, 8))
        cpu.read()
        self.laptop.step(1.0)
        busy = cpu.read()
        self.assertGreater(busy["load"], 60)
        self.assertEqual(len(busy["threads"]), 20)
        self.assertTrue(40 < busy["temperature"] < 95)
        for _one in range(3):
            self.laptop.step(0.0)
        self.assertLess(cpu.read()["load"], 20)

    def test_memory(self):
        now = Memory(Files(self.laptop.root)).read()
        self.assertEqual(now["total"], 16 * GIGA)
        self.assertTrue(30 < now["load"] < 70)

    def test_disks(self):
        disks = Disks(Files(self.desktop.root))
        disks.read()
        found = {one["name"]: one for one in disks.read()}
        self.assertEqual({name: one["kind"] for name, one in found.items()}, {"nvme0n1": "nvme", "sda": "hdd"})
        self.assertEqual(found["nvme0n1"]["temperature"], 41)
        self.assertGreater(found["sda"]["room"], 0)

    def test_network_leaves_the_virtual_ones_out(self):
        self.laptop.put("/proc/net/dev", "a\nb\n  lo: 5 0 0 0 0 0 0 0 5 0\n docker0: 5 0 0 0 0 0 0 0 5 0\n wlan0: 900 0 0 0 0 0 0 0 100 0")
        self.assertEqual([(one["name"], one["kind"]) for one in Network(Files(self.laptop.root)).read()], [("wlan0", "wifi")])

    def test_battery(self):
        now = Battery(Files(self.laptop.root)).read()
        self.assertEqual((now["level"], now["state"], now["limit"], now["cycles"]), (78, "discharging", 80, 214))
        self.assertAlmostEqual(now["health"], 92.6, 1)
        self.assertIsNone(Battery(Files(self.desktop.root)).read())

    def test_battery_of_a_mouse_is_not_ours(self):
        self.desktop.put("/sys/class/power_supply/hidpp_battery_0/type", "Battery")
        self.desktop.put("/sys/class/power_supply/hidpp_battery_0/scope", "Device")
        self.assertIsNone(Battery(Files(self.desktop.root)).read())

    def test_sensors(self):
        sensors = Sensors(Files(self.laptop.root))
        chips = sensors.read()
        self.assertEqual([label for label, _speed in fans(chips)], ["cpu_fan", "gpu_fan"])
        self.laptop.step(1.0)
        one = next(chip for chip in sensors.read() if chip["chip"] == "coretemp")["sensors"][0]
        self.assertGreater(one["high"], one["low"])

    def test_every_chip_says_what_it_is(self):
        for path, text in {"hwmon20/name": "lenovo_wmi_other", "hwmon20/fan1_input": 9136, "hwmon20/fan2_input": 0, "hwmon21/name": "ucsi_source_psy_USBC000:002", "hwmon21/curr1_input": 3250, "hwmon21/in0_input": 0, "hwmon22/name": "BATT", "hwmon22/in0_input": 8756}.items():
            self.desktop.put("/sys/class/hwmon/" + path, text)
        found = {chip["chip"]: (chip["part"], len(chip["sensors"])) for chip in Sensors(Files(self.desktop.root)).read()}
        self.assertEqual([found[name] for name in ("lenovo_wmi_other", "ucsi_source_psy_USBC000:002", "BATT")], [("fans", 1), ("usb", 1), ("battery", 1)])

    def test_full_on_the_charger_is_not_on_battery(self):
        self.laptop.put("/sys/class/power_supply/AC0/online", 1)
        self.laptop.put("/sys/class/power_supply/BAT0/power_now", 105000)
        self.assertEqual(Battery(Files(self.laptop.root)).read()["state"], "not charging")

    def test_a_loose_sensor_says_nothing(self):
        self.desktop.put("/sys/class/hwmon/hwmon3/temp9_input", -128000 * 2)
        chip = next(chip for chip in Sensors(Files(self.desktop.root)).read() if chip["chip"] == "nct6799")
        self.assertEqual({one["kind"] for one in chip["sensors"]}, {"fan"})

    def test_graphics(self):
        laptop, desktop = Graphics(Files(self.laptop.root), self.laptop.nvidia).read(), Graphics(Files(self.desktop.root), self.desktop.nvidia).read()
        self.assertEqual([one["name"] for one in laptop], ["NVIDIA GeForce RTX 3050 Ti", "Intel Iris Xe Graphics"])
        self.assertTrue(desktop[0]["name"].startswith("AMD Radeon RX 6800"))
        self.assertEqual(desktop[0]["memory"], 16 * GIGA)

    def test_graphics_inside_the_processor(self):
        def inside(machine):
            return [one["inside"] for one in Graphics(Files(machine.root), machine.nvidia).read()]
        self.assertEqual((inside(self.laptop), inside(self.desktop)[0]), ([False, False], False))
        name = next(one["card"] for one in Graphics(Files(self.desktop.root), self.desktop.nvidia).read())
        self.desktop.put(f"/sys/class/drm/{name}/device/hwmon/hwmon4/in1_label", "vddnb")
        self.assertTrue(inside(self.desktop)[0])
        intel = Graphics(Files(self.laptop.root), self.laptop.nvidia).read()[1]["card"]
        self.laptop.put(f"/sys/class/drm/{intel}/device/uevent", "DRIVER=i915\nPCI_SLOT_NAME=0000:00:02.0")
        self.assertEqual(inside(self.laptop), [False, True])  # beside a card of its own, the drawing keeps two

    def test_a_card_that_sleeps_is_not_woken(self):
        asked = []

        class Library:
            def __bool__(self):
                return True

            def read(self):
                asked.append("read")
                return [{"name": "NVIDIA X", "load": 0.0}]

            def close(self):
                asked.append("close")
        base = "/sys/class/drm/card1/device/power/"
        self.laptop.put(base + "runtime_status", "suspended")
        graphics = Graphics(Files(self.laptop.root), Library)
        self.assertEqual(graphics.read()[0]["state"], "asleep")
        self.assertNotIn("read", asked)
        self.laptop.put(base + "runtime_status", "active")
        self.laptop.put(base + "control", "auto")
        states = [graphics.read()[0]["state"] for _one in range(CALM + 1)]
        self.assertEqual(states, ["awake"] * CALM + ["resting"])  # idle: it is left alone, so that it can sleep
        self.assertEqual(asked[-1], "close")

    def test_processes(self):
        processes = Processes(Files(self.laptop.root))
        processes.read()
        self.laptop.step(.8)
        found = processes.read()
        self.assertEqual(max(found, key=lambda one: one["load"])["name"], "blender")
        self.assertFalse(processes.stop({"pid": os.getpid(), "born": "0"}))  # the number is of somebody else now

    def test_a_computer_that_tells_nothing(self):
        with tempfile.TemporaryDirectory() as empty:
            files = Files(empty)
            self.assertEqual(Cpu(files).read()["load"], 0)
            self.assertEqual(Memory(files).read()["load"], 0)
            for reader in (Disks, Network, Sensors, Processes):
                self.assertEqual(reader(files).read(), [])
            self.assertEqual(Graphics(files, lambda: None).read(), [])
            self.assertEqual(Machine(files).name, "")


class ShapeTest(unittest.TestCase):
    """The shape of the computer, with what real ones say and with boards that say nonsense."""

    def kind(self, chassis, battery=False, screen=False, fans=0, disks=1, product="X", vendor="Y"):
        with tempfile.TemporaryDirectory() as root:
            fake = Fake.__new__(Fake)
            fake.root = root
            for name, text in (("sys_vendor", vendor), ("product_name", product), ("chassis_type", chassis)):
                fake.put(f"/sys/class/dmi/id/{name}", text)
            if battery:
                fake.put("/sys/class/power_supply/BAT0/type", "Battery")
            if screen:
                fake.put("/sys/class/drm/card0-eDP-1/status", "connected")
            for n in range(fans):
                fake.put(f"/sys/class/hwmon/hwmon2/fan{n + 1}_input", 900)
            for n in range(disks):
                fake.put(f"/sys/block/sd{'abcdefgh'[n]}/removable", 0)
            return Machine(Files(root)).kind

    def test_shapes(self):
        for wanted, what in (("laptop", {"chassis": 10, "battery": True, "screen": True}), ("tablet", {"chassis": 32, "battery": True, "screen": True}), ("tablet", {"chassis": 31, "battery": True}), ("desktop", {"chassis": 3, "fans": 3}), ("desktop", {"chassis": 7}),
                             ("tower", {"chassis": 7, "fans": 7}), ("tower", {"chassis": 3, "disks": 6}), ("allinone", {"chassis": 13, "screen": True}), ("mini", {"chassis": 35}), ("mini", {"chassis": 3, "product": "NUC14RVH", "vendor": "Intel"}), ("handheld", {"chassis": 10, "battery": True, "screen": True, "product": "83E1", "vendor": "LENOVO"}),
                             ("laptop", {"chassis": 2, "battery": True, "screen": True}), ("laptop", {"chassis": 3, "battery": True, "screen": True}), ("desktop", {"chassis": 1})):
            self.assertEqual(self.kind(**what), wanted, what)
