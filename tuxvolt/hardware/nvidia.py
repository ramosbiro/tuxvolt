"""NVIDIA cards, through the library that comes with their driver. Opening it wakes the card: graphics.py decides when."""
import ctypes

PLACES = ("libnvidia-ml.so.1", "/usr/lib/wsl/lib/libnvidia-ml.so.1")


class _Use(ctypes.Structure):
    _fields_ = [("gpu", ctypes.c_uint), ("memory", ctypes.c_uint)]


class _Memory(ctypes.Structure):
    _fields_ = [("total", ctypes.c_ulonglong), ("free", ctypes.c_ulonglong), ("used", ctypes.c_ulonglong)]


class Nvidia:
    def __init__(self):
        self._library, self._open = None, False
        for place in PLACES:
            try:
                self._library = ctypes.CDLL(place)
                return
            except OSError:
                continue

    def __bool__(self):
        return self._library is not None

    def _call(self, name, *arguments):
        try:
            return getattr(self._library, name)(*arguments) == 0
        except AttributeError:
            return False

    def close(self):
        if self._open:
            self._call("nvmlShutdown")
            self._open = False

    def read(self):
        """One dictionary for each card; empty when the driver does not answer."""
        if not self._library:
            return []
        if not self._open:
            self._open = self._call("nvmlInit_v2")
        count = ctypes.c_uint()
        if not self._open or not self._call("nvmlDeviceGetCount_v2", ctypes.byref(count)):
            return []
        return [self._card(index) for index in range(count.value)]

    def _card(self, index):
        card = ctypes.c_void_p()
        self._call("nvmlDeviceGetHandleByIndex_v2", index, ctypes.byref(card))

        def number(name, *before):
            value = ctypes.c_uint()
            return value.value if self._call(name, card, *before, ctypes.byref(value)) else None

        def text(name, size=96, of=card):
            value = ctypes.create_string_buffer(size)
            return value.value.decode("utf-8", "replace") if self._call(name, *([of] if of else []), value, size) else ""
        use, memory = _Use(), _Memory()
        used = self._call("nvmlDeviceGetUtilizationRates", card, ctypes.byref(use))
        room = self._call("nvmlDeviceGetMemoryInfo", card, ctypes.byref(memory))
        power, limit = number("nvmlDeviceGetPowerUsage"), number("nvmlDeviceGetEnforcedPowerLimit")
        return {"name": text("nvmlDeviceGetName"), "driver": text("nvmlSystemGetDriverVersion", of=None), "load": float(use.gpu) if used else None, "memory_used": memory.used if room else None, "memory": memory.total if room else None,
                "temperature": number("nvmlDeviceGetTemperature", 0), "clock": (number("nvmlDeviceGetClockInfo", 0) or 0) / 1000 or None, "watts": power / 1000 if power else None, "limit": limit / 1000 if limit else None,
                "fan": number("nvmlDeviceGetFanSpeed")}
