"""Reads the hardware at each beat."""
import os
import threading
import time

from gi.repository import GLib

from .hardware import Files
from .hardware.battery import Battery
from .hardware.cpu import Cpu
from .hardware.disks import Disks
from .hardware.graphics import Graphics
from .hardware.machine import Machine
from .hardware.memory import Memory
from .hardware.network import Network
from .hardware.nvidia import Nvidia
from .hardware.processes import Processes
from .hardware.sensors import Sensors, fans


class Sampler:
    """`heard` is called in the main loop after each reading. Away from the screen it rests; the processes are only read while somebody looks at them."""

    def __init__(self, root="/", every=1.0, nvidia=Nvidia):
        self.files, self.every = Files(root), every
        self.machine, self.cpu, self.graphics = Machine(self.files), Cpu(self.files), Graphics(self.files, nvidia)
        self._readers = {"cpu": self.cpu, "memory": Memory(self.files), "disks": Disks(self.files), "network": Network(self.files), "battery": Battery(self.files), "sensors": Sensors(self.files), "graphics": self.graphics}
        self.processes = Processes(self.files)
        self.now, self.cost, self._clock = {}, 0.0, 0
        self.heard, self.wanted, self._running, self._busy, self._spent = [], False, False, False, (time.monotonic(), self._used())
        self._read()  # the first one tells what there is; loads need two

    def start(self):
        if not self._running:
            self._running, self._clock = True, self._clock + 1
            clock = self._clock  # an older one stops when there is a new one
            GLib.timeout_add(60, lambda: self._beat(clock) and False)
            GLib.timeout_add(int(self.every * 1000), lambda: self._beat(clock))

    def rest(self):
        self._running = False
        self.graphics.close()

    def pace(self, every):
        """Another time between readings, from now on."""
        was, self.every = self._running, every
        self.rest()
        if was:
            GLib.timeout_add(150, lambda: self.start() or False)

    def _beat(self, clock):
        if clock != self._clock or not self._running:
            return False
        if not self._busy:
            self._busy = True
            threading.Thread(target=self._work, daemon=True).start()
        return True

    def _work(self):
        """In the background: a slow disk or a card that wakes up must not hold the window."""
        try:
            self._read()
        finally:
            GLib.idle_add(self._tell)

    def _read(self):
        now = {name: reader.read() for name, reader in self._readers.items()}
        now["fans"] = fans(now["sensors"])
        if self.wanted:
            now["processes"] = self.processes.read()
        self.now = now

    def _tell(self):
        self._busy = False
        now = self.now
        wall = time.monotonic()
        if wall - self._spent[0] > 4:  # what we cost ourselves, in % of the whole computer
            spent = self._used()
            self.cost = 100 * (spent - self._spent[1]) / (wall - self._spent[0]) / (os.cpu_count() or 1)
            self._spent = wall, spent
        for hear in list(self.heard):
            hear(now)
        return False

    @staticmethod
    def _used():
        """Seconds of processor of this program and of the ones that draw its window."""
        ticks, above = {}, {}
        for pid in filter(str.isdigit, os.listdir("/proc")):
            try:
                with open(f"/proc/{pid}/stat", encoding="utf-8", errors="replace") as file:
                    rest = file.read().rpartition(")")[2].split()
            except OSError:
                continue
            ticks[int(pid)], above[int(pid)] = int(rest[11]) + int(rest[12]), int(rest[1])

        def ours(pid):
            while pid > 1:
                if pid == os.getpid():
                    return True
                pid = above.get(pid, 0)
            return False
        return sum(count for pid, count in ticks.items() if ours(pid)) / os.sysconf("SC_CLK_TCK")
