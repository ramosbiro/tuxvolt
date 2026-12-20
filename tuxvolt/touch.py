"""In the game mode of Steam a finger arrives as if it were a mouse, one finger only. gamescope can also hand the fingers over as they
are: it is said in a property of its root window (STEAM_TOUCH_CLICK_MODE, 4 is "as it is"). Asked only while the window is the one in
use, and put back as it was after that."""
import ctypes
import os

from gi.repository import GLib

NAME, NATIVE = b"STEAM_TOUCH_CLICK_MODE", 4


class Root:
    """The root window that has the property, or nothing at all: `get` and `set`."""
    def __init__(self, name=NAME):
        self._x = self._display = None
        try:
            x = ctypes.CDLL("libX11.so.6")
        except OSError:
            return
        pointer, long = ctypes.c_void_p, ctypes.c_ulong
        x.XOpenDisplay.restype, x.XOpenDisplay.argtypes = pointer, [ctypes.c_char_p]
        x.XCloseDisplay.argtypes = x.XFlush.argtypes = x.XDefaultRootWindow.argtypes = [pointer]
        x.XDefaultRootWindow.restype = x.XInternAtom.restype = long
        x.XInternAtom.argtypes = [pointer, ctypes.c_char_p, ctypes.c_int]
        x.XFree.argtypes = [pointer]
        x.XGetWindowProperty.argtypes = [pointer, long, long, ctypes.c_long, ctypes.c_long, ctypes.c_int, long] + [pointer] * 5
        x.XChangeProperty.argtypes = [pointer, long, long, long, ctypes.c_int, ctypes.c_int, pointer, ctypes.c_int]
        self._x = x
        for number in range(3):
            self._display = x.XOpenDisplay(b":%d" % number)
            if self._display:
                self._atom = x.XInternAtom(self._display, name, 1)
                if self._atom and self.get() is not None:
                    return
                self.close()

    def get(self):
        if not self._display:
            return None
        kind, size, count, rest, data = ctypes.c_ulong(), ctypes.c_int(), ctypes.c_ulong(), ctypes.c_ulong(), ctypes.POINTER(ctypes.c_ulong)()
        self._x.XGetWindowProperty(self._display, self._x.XDefaultRootWindow(self._display), self._atom, 0, 1, 0, 6, *(ctypes.byref(one) for one in (kind, size, count, rest, data)))
        value = int(data[0]) if data and count.value and size.value == 32 else None
        if data:
            self._x.XFree(data)
        return value

    def set(self, value):
        if self._display:
            self._x.XChangeProperty(self._display, self._x.XDefaultRootWindow(self._display), self._atom, 6, 32, 0, ctypes.byref(ctypes.c_ulong(value)), 1)  # 6 is CARDINAL
            self._x.XFlush(self._display)

    def close(self):
        if self._display:
            self._x.XCloseDisplay(self._display)
            self._display = None


class Touch:
    def __init__(self, root=None):
        self._root, self._before, self._timer = root, None, 0
        if root is None and os.environ.get("GAMESCOPE_WAYLAND_DISPLAY"):
            self._root = Root()

    def start(self):
        if self._root and not self._timer:
            self._keep()
            self._timer = GLib.timeout_add_seconds(1, self._keep)

    def _keep(self):
        """Steam writes it again now and then."""
        value = self._root.get()
        if value is not None and value != NATIVE:
            self._before = value
            self._root.set(NATIVE)
        return True

    def rest(self):
        if self._timer:
            GLib.source_remove(self._timer)
            self._timer = 0
        if self._before is not None:
            if self._root.get() == NATIVE:
                self._root.set(self._before)
            self._before = None
