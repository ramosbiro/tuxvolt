"""The game controller, read straight from the kernel (Documentation/input/gamepad.rst): the page in the window does not always
hear of it, as in the game mode of Steam. Only while the window is the one in use."""
import fcntl
import glob
import os
import struct

from gi.repository import GLib

EVENT = struct.Struct("llHHi")
KEY, ABS, SOUTH = 1, 3, 0x130
# from the codes of the kernel to the numbers of the standard layout of the web, which the page speaks
BUTTONS = {0x130: 0, 0x131: 1, 0x133: 2, 0x134: 3, 0x136: 4, 0x137: 5, 0x13A: 8, 0x13B: 9, 0x13D: 10, 0x13E: 11, 0x220: 12, 0x221: 13, 0x222: 14, 0x223: 15}
STICKS, TRIGGERS, HATS = {0: 0, 1: 1, 3: 2, 4: 3}, {2: 6, 5: 7}, {16: (14, 15), 17: (12, 13)}
STEAM = ("28de", "11ff")  # the controller Steam makes from the real one


def _ask(file, number, size):
    data = bytearray(size)
    fcntl.ioctl(file, 2 << 30 | size << 16 | ord("E") << 8 | number, data)
    return data


def _is_pad(file):
    keys = _ask(file, 0x20 + KEY, 96)
    return bool(keys[SOUTH // 8] >> SOUTH % 8 & 1)


class Pad:
    def __init__(self, tell, folder="/dev/input", facts="/sys/class/input"):
        self._tell, self._folder, self._facts = tell, folder, facts
        self._open, self._seen, self._timer, self._soon = {}, None, 0, 0

    def start(self):
        if not self._timer:
            self._look()
            self._timer = GLib.timeout_add_seconds(2, self._look)

    def rest(self):
        if self._timer:
            GLib.source_remove(self._timer)
            self._timer = 0
        for path in list(self._open):
            self._close(path)
        self._seen = None
        self._say()

    def _look(self):
        paths = sorted(path for path in glob.glob(os.path.join(self._folder, "event*")) if os.access(path, os.R_OK))
        if paths != self._seen:
            self._seen = paths
            for path in set(self._open) - set(paths):
                self._close(path)
            for path in set(paths) - set(self._open):
                self._try(path)
        return True

    def _try(self, path):
        try:
            file = os.open(path, os.O_RDONLY | os.O_NONBLOCK | os.O_CLOEXEC)
        except OSError:
            return
        try:
            if not _is_pad(file):
                raise OSError(path)
            spans = {}
            for axis in (*STICKS, *TRIGGERS):
                _value, low, high, *_rest = struct.unpack("6i", _ask(file, 0x40 + axis, 24))
                spans[axis] = (low, high)
        except OSError:
            os.close(file)
            return
        one = {"file": file, "spans": spans, "steam": self._kind(path) == STEAM, "buttons": [0] * 16, "axes": [0, 0, 0, 0]}
        one["watch"] = GLib.io_add_watch(file, GLib.PRIORITY_DEFAULT, GLib.IO_IN | GLib.IO_HUP | GLib.IO_ERR, self._heard, path)
        self._open[path] = one

    def _kind(self, path):
        def read(name):
            try:
                with open(os.path.join(self._facts, os.path.basename(path), "device/id", name), encoding="ascii") as file:
                    return file.read().strip()
            except OSError:
                return ""
        return read("vendor"), read("product")

    def _close(self, path, watched=True):
        one = self._open.pop(path)
        if watched:
            GLib.source_remove(one["watch"])
        os.close(one["file"])

    def _heard(self, file, _condition, path):
        one = self._open.get(path)
        if not one:
            return False
        try:
            data = os.read(file, EVENT.size * 64)
        except BlockingIOError:
            return True
        except OSError:
            data = b""
        if not data:  # it was taken away
            self._close(path, watched=False)
            self._say()
            return False
        pressed = False
        for _s, _u, kind, code, value in EVENT.iter_unpack(data[:len(data) // EVENT.size * EVENT.size]):
            pressed = self.note(one, kind, code, value) or pressed
        if pressed:
            self._say()
        elif not self._soon:
            self._soon = GLib.timeout_add(16, self._say)
        return True

    @staticmethod
    def note(one, kind, code, value):
        """True when a button changed: it is told at once, so that a quick touch is never lost."""
        if kind == KEY and code in BUTTONS:
            one["buttons"][BUTTONS[code]] = int(value > 0)
            return True
        if kind == ABS and code in HATS:
            less, more = HATS[code]
            one["buttons"][less], one["buttons"][more] = int(value < 0), int(value > 0)
            return True
        if kind == ABS and code in one["spans"]:
            low, high = one["spans"][code]
            share = (value - low) / ((high - low) or 1)
            if code in STICKS:
                one["axes"][STICKS[code]] = round(share * 2 - 1, 3)
            else:
                one["buttons"][TRIGGERS[code]] = round(share, 3)
        return False

    def _say(self):
        if self._soon:
            GLib.source_remove(self._soon)
            self._soon = 0
        steam = [one for one in self._open.values() if one["steam"]]
        self._tell([{"buttons": one["buttons"], "axes": one["axes"]} for one in steam or self._open.values()])
        return False
