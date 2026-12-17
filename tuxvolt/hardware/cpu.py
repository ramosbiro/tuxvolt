"""Processor: load of each thread, clock, temperature, kinds of cores."""
import re

from . import ranges

SENSORS = ("coretemp", "k10temp", "zenpower", "cpu_thermal", "cpu", "soc_thermal")
LABELS = ("package id 0", "tctl", "tdie", "cpu")
_NOISE = re.compile(r"\((?:r|tm|c)\)|\b(?:cpu|processor|with radeon.*|w/ radeon.*|\d+-core|\d+th gen|\d+rd gen|\d+nd gen)\b|@.*", re.I)


def short_name(name):
    """12th Gen Intel(R) Core(TM) i9-12900H is Intel Core i9-12900H."""
    return re.sub(r"\s+", " ", _NOISE.sub(" ", name)).strip(" ,") or name


class Cpu:
    def __init__(self, files):
        self.files, self._before = files, {}
        info = files.text("/proc/cpuinfo")
        found = re.search(r"^(?:model name|Model|Hardware|cpu model)\s*:\s*(.+)$", info, re.M)
        self.full_name = found[1].strip() if found else ""
        self.name = short_name(self.full_name)
        self.threads = len(re.findall(r"^processor\s*:", info, re.M)) or 1
        cores = set()
        for number in range(self.threads):
            base = f"/sys/devices/system/cpu/cpu{number}/topology/"
            cores.add((files.text(base + "physical_package_id"), files.text(base + "core_id") or str(number)))
        self.cores = len(cores)
        self.efficient = set(ranges(files.text("/sys/devices/cpu_atom/cpus")))  # the small cores of Intel
        self._temperature = self._find_temperature()
        top = files.number("/sys/devices/system/cpu/cpu0/cpufreq/cpuinfo_max_freq")
        self.top_clock = max([files.number(f"/sys/devices/system/cpu/cpu{n}/cpufreq/cpuinfo_max_freq") or 0 for n in range(self.threads)]) / 1e6 if top else None

    def _find_temperature(self):
        for folder in self.files.list("/sys/class/hwmon"):
            base = f"/sys/class/hwmon/{folder}/"
            if self.files.text(base + "name") in SENSORS:
                inputs = [name[:-6] for name in self.files.list(base) if re.fullmatch(r"temp\d+_input", name)]
                named = {self.files.text(base + one + "_label").lower(): one for one in inputs}
                one = next((named[label] for label in LABELS if label in named), inputs[0] if inputs else None)
                if one:
                    return base + one + "_input"
        for folder in self.files.list("/sys/class/thermal"):
            if self.files.text(f"/sys/class/thermal/{folder}/type") in ("x86_pkg_temp", "cpu-thermal", "cpu_thermal"):
                return f"/sys/class/thermal/{folder}/temp"
        return None

    def _clocks(self):
        clocks = [self.files.number(f"/sys/devices/system/cpu/cpu{n}/cpufreq/scaling_cur_freq") for n in range(self.threads)]
        if any(clocks):
            return [(one or 0) / 1e6 for one in clocks]
        return [float(one) / 1000 for one in re.findall(r"^cpu MHz\s*:\s*([\d.]+)", self.files.text("/proc/cpuinfo"), re.M)]

    def read(self):
        loads, whole = [], 0.0
        for line in self.files.text("/proc/stat").splitlines():
            words = line.split()
            if not words or not words[0].startswith("cpu"):
                continue
            times = [int(one) for one in words[1:9]]
            total, idle = sum(times), times[3] + times[4]
            had = self._before.get(words[0], (total, idle))
            self._before[words[0]] = total, idle
            load = 100 * (1 - (idle - had[1]) / (total - had[0])) if total > had[0] else 0.0
            load = min(100.0, max(0.0, load))
            if words[0] == "cpu":
                whole = load
            else:
                loads.append(load)
        clocks = self._clocks()
        heat = self.files.number(self._temperature) if self._temperature else None
        return {"load": whole, "threads": loads, "clocks": clocks, "clock": max(clocks) if clocks else None, "temperature": heat / 1000 if heat else None,
                "average": self.files.text("/proc/loadavg").split()[:3]}

    def governor(self):
        base = "/sys/devices/system/cpu/cpu0/cpufreq/"
        return {"driver": self.files.text(base + "scaling_driver"), "governor": self.files.text(base + "scaling_governor"), "preference": self.files.text(base + "energy_performance_preference")}
