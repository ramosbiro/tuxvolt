"""Reads the hardware at each beat and remembers the last minutes."""
import os
import threading
import time
from collections import deque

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

KEEP = 300           # beats


class Sampler:
    """`heard` is called in the main loop after each reading. Away from the screen it rests; the processes are only read while somebody looks at them."""

    def __init__(self, root="/", every=1.0, nvidia=Nvidia):
        self.files, self.every = Files(root), every
        self.machine, self.cpu, self.graphics = Machine(self.files), Cpu(self.files), Graphics(self.files, nvidia)
        self._readers = {"cpu": self.cpu, "memory": Memory(self.files), "disks": Disks(self.files), "network": Network(self.files), "battery": Battery(self.files), "sensors": Sensors(self.files), "graphics": self.graphics}
        self.processes = Processes(self.files)
        self.now, self.history, self.cost, self._told = {}, {}, 0.0, 0
        self.heard, self.wanted, self._running, self._busy, self._spent = [], False, False, False, (time.monotonic(), time.process_time())
        self._read()  # the first one tells what there is; loads need two

    def start(self):
        if not self._running:
            self._running = True
            GLib.timeout_add(60, lambda: self._beat(once=True))
            GLib.timeout_add(int(self.every * 1000), self._beat)

    def rest(self):
        self._running = False
        self.graphics.close()

    def _beat(self, once=False):
        if self._running and not self._busy:
            self._busy = True
            threading.Thread(target=self._work, daemon=True).start()
        return self._running and not once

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
        now, self._told = self.now, self._told + 1
        if self._told < 2:  # loads are what passed between two readings, and these were too near
            for hear in list(self.heard):
                hear(now)
            return False
        self._keep("cpu", now["cpu"]["load"])
        self._keep("cpu.temperature", now["cpu"]["temperature"])
        for index, load in enumerate(now["cpu"]["threads"]):
            self._keep(f"cpu.{index}", load)
        self._keep("memory", now["memory"]["load"])
        for one in now["disks"]:
            self._keep(f"disk.{one['name']}", one["load"])
            self._keep(f"disk.{one['name']}.read", one["read"])
            self._keep(f"disk.{one['name']}.write", one["write"])
        for one in now["network"]:
            self._keep(f"net.{one['name']}.received", one["received"])
            self._keep(f"net.{one['name']}.sent", one["sent"])
        for one in now["graphics"]:
            self._keep(f"gpu.{one['card']}", one["load"] or 0)
            self._keep(f"gpu.{one['card']}.temperature", one["temperature"])
        if now["battery"]:
            self._keep("battery", now["battery"]["watts"])
        wall, spent = time.monotonic(), time.process_time()
        if wall - self._spent[0] > 4:  # what we cost ourselves, in % of the whole computer
            self.cost = 100 * (spent - self._spent[1]) / (wall - self._spent[0]) / (os.cpu_count() or 1)
            self._spent = wall, spent
        for hear in list(self.heard):
            hear(now)
        return False

    def _keep(self, name, value):
        if value is not None:
            self.history.setdefault(name, deque(maxlen=KEEP)).append(value)
