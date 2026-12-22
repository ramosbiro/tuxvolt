"""ASUS ROG mice over hidraw: what Armoury Crate sets on them, here.

The messages are the ones the mice understand on any system, as G-Helper (GPL, github.com/seerge/g-helper,
app/Peripherals/Mouse) documents them: 64-byte reports on the first interface, a request answered by a report that
starts with the same two bytes, and 0x50 0x03 to keep a change in the mouse itself.

Only models listed in MICE are spoken to. Nothing here runs as root: the udev rule in data/ lets the person at the
computer open these devices, as it does for game controllers.
"""

import glob
import os
import select

ASUS = 0x0B05

# What each mouse has, from its own G-Helper model file and the libratbag .device file.
MICE = {
    "spatha-x": {"ids": (0x1977, 0x1979), "profiles": 5, "dpi_slots": 4, "dpi": (100, 19000, 50),
                 "rates": (250, 500, 1000), "zones": ("logo", "wheel", "underglow"), "angle": True,
                 "energy": True, "dpi_colors": True},
}
RATES = {125: 0, 250: 1, 500: 2, 1000: 3, 2000: 4, 4000: 5, 8000: 6}
LIGHTS = {"static": 0x00, "breathing": 0x01, "cycle": 0x02, "rainbow": 0x03, "react": 0x04, "comet": 0x05,
          "battery": 0x06, "off": 0xF0}
SLEEP = {1: 0, 2: 1, 3: 2, 5: 3, 10: 4, 0: 0xFF}  # minutes until it sleeps on battery; 0 = never
SIZE = 64


def model(product):
    return next((name for name, m in MICE.items() if product in m["ids"]), None)


def find(root="/"):
    """The mice plugged in: [(model, product, /dev/hidrawN)], one node each, the one of interface 0."""
    found = []
    for node in sorted(glob.glob(os.path.join(root, "sys/class/hidraw/hidraw*"))):
        try:
            with open(os.path.join(node, "device/uevent"), encoding="utf-8") as file:
                hid = dict(line.strip().split("=", 1) for line in file if "=" in line).get("HID_ID", "")
            _bus, vendor, product = (int(x, 16) for x in hid.split(":"))
            with open(os.path.join(node, "device/../bInterfaceNumber"), encoding="utf-8") as file:
                interface = int(file.read().strip(), 16)
        except (OSError, ValueError):
            continue
        name = model(product) if vendor == ASUS else None
        if name and interface == 0:
            found.append((name, product, "/dev/" + os.path.basename(node)))
    return found


class Mouse:
    def __init__(self, name, path, timeout=.3, fd=None):
        self.name, self.path, self.spec, self.timeout = name, path, MICE[name], timeout
        self.fd = os.open(path, os.O_RDWR | os.O_NONBLOCK) if fd is None else fd

    def close(self):
        os.close(self.fd)

    def __enter__(self):
        return self

    def __exit__(self, *_):
        self.close()

    def _read(self):
        ready, _, _ = select.select([self.fd], [], [], self.timeout)
        if not ready:
            return None
        data = os.read(self.fd, SIZE + 1)
        return data if len(data) > SIZE else b"\0" + data  # keep G-Helper's numbering: byte 0 is the report id

    def ask(self, *packet, match=3):
        """Sends one request and returns the answer to it (65 bytes), or None."""
        out = bytes([0, *packet]).ljust(SIZE + 1, b"\0")
        try:
            while self._read() is not None:  # what was left before
                pass
        except OSError:
            pass
        for _ in range(3):
            os.write(self.fd, out)
            for _ in range(8):
                got = self._read()
                if got is None:
                    break
                if got[1] == 0xFF and got[2] == 0xAA:  # the mouse did not understand it
                    return None
                if got[1:match] == out[1:match]:
                    return got
        return None

    def save(self):
        self.ask(0x50, 0x03)

    # ---- reading everything at once ------------------------------------------------------------

    def read(self):
        s, state = self.spec, {"model": self.name}
        if s["energy"]:
            r = self.ask(0x12, 0x07)
            if r:
                state.update(battery=r[5], charging=r[10] > 0, low_warning=r[7],
                             sleep=next((m for m, v in SLEEP.items() if v == r[6]), None))
        r = self.ask(0x12, 0x00, 0x00, match=4)
        if r:
            state.update(profile=r[11], dpi_slot=r[12])
        r = self.ask(0x12, 0x04, 0x00, match=4)
        if r:
            step = s["dpi"][2]
            state["dpi"] = [(r[5 + i * 2] | r[6 + i * 2] << 8) * step + step for i in range(s["dpi_slots"])]
            state["rate"] = next((hz for hz, v in RATES.items() if v == r[13] & 0x07), None)
            if s["angle"]:
                state["angle_snap"] = r[17] == 1
        if s["dpi_colors"]:
            r = self.ask(0x12, 0x04, 0x03, match=4)
            if r:
                state["dpi_colors"] = ["#%02x%02x%02x" % tuple(r[5 + i * 3:8 + i * 3]) for i in range(s["dpi_slots"])]
        state["lights"] = {}
        for i, zone in enumerate(s["zones"]):
            r = self.ask(0x12, 0x03, i, match=4)
            if r:
                state["lights"][zone] = {"mode": next((k for k, v in LIGHTS.items() if v == r[5]), "off"),
                                         "brightness": r[6], "color": "#%02x%02x%02x" % tuple(r[7:10]), "speed": r[13]}
        return state

    # ---- changing one thing at a time ---------------------------------------------------------

    def set_dpi(self, slot, dpi, color=None):
        low, high, step = self.spec["dpi"]
        if not (0 <= slot < self.spec["dpi_slots"]) or not low <= dpi <= high:
            raise ValueError("dpi")
        raw = (dpi - step) // step
        rgb = bytes.fromhex(color.lstrip("#")) if color and self.spec["dpi_colors"] else b"\0\0\0" if self.spec["dpi_colors"] else b""
        self.ask(0x51, 0x31, slot, 0x00, raw & 0xFF, raw >> 8, *rgb)
        self.save()

    def set_rate(self, hz):
        if hz not in self.spec["rates"]:
            raise ValueError("rate")
        self.ask(0x51, 0x31, 0x04, 0x00, RATES[hz])
        self.save()

    def set_angle_snap(self, on):
        self.ask(0x51, 0x31, 0x06, 0x00, 1 if on else 0)
        self.save()

    def set_profile(self, profile):
        if not 0 <= profile < self.spec["profiles"]:
            raise ValueError("profile")
        self.ask(0x50, 0x02, profile)
        self.save()

    def set_lights(self, zone, mode, color="#ff0000", brightness=100, speed=0):
        zones = self.spec["zones"]
        where = 0x03 if zone == "all" else zones.index(zone)
        rgb = bytes.fromhex(color.lstrip("#"))
        self.ask(0x51, 0x28, where, 0x00, LIGHTS[mode], max(0, min(100, int(brightness))), *rgb, 0, 0,
                 speed if mode == "rainbow" else 0)
        self.save()

    def set_energy(self, sleep, low_warning):
        if sleep not in SLEEP or not 0 <= low_warning <= 100:
            raise ValueError("energy")
        self.ask(0x51, 0x37, 0x00, 0x00, SLEEP[sleep], 0x00, low_warning)
        self.save()


def apply(mouse, change):
    """One change from the page: {"dpi": [slot, value, color]}, {"rate": 1000}, {"lights": {...}}, ..."""
    if "dpi" in change:
        mouse.set_dpi(*change["dpi"])
    if "rate" in change:
        mouse.set_rate(int(change["rate"]))
    if "angle_snap" in change:
        mouse.set_angle_snap(bool(change["angle_snap"]))
    if "profile" in change:
        mouse.set_profile(int(change["profile"]))
    if "lights" in change:
        mouse.set_lights(**change["lights"])
    if "energy" in change:
        mouse.set_energy(**change["energy"])
