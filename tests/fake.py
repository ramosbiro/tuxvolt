"""Computers made of files: a folder with the same /proc and /sys a real one has. For the tests, and to see the program
as it looks on a machine that is not here: python3 -m tests.fake laptop"""
import math
import os
import random
import sys
import tempfile

GIGA = 1 << 30
LAPTOP = {
    "dmi": {"sys_vendor": "ASUSTeK COMPUTER INC.", "product_name": "ROG Flow Z13 GZ301ZE_GZ301ZE", "product_family": "ROG Flow Z13", "board_vendor": "ASUSTeK COMPUTER INC.", "board_name": "GZ301ZE", "bios_version": "GZ301ZE.319", "bios_date": "08/02/2024", "chassis_type": "31"},
    "cpu": "12th Gen Intel(R) Core(TM) i9-12900H", "threads": 20, "pairs": 6, "atom": "12-19", "top": 5000000, "sensor": ("coretemp", "Package id 0"), "memory": 16 * GIGA,
    "disks": [("nvme0n1", "WD_BLACK SN770M 2TB", 2000398934016, 0)], "net": [("wlan0", True)], "battery": True, "fans": [("cpu_fan", 3100), ("gpu_fan", 2800)], "fan_chip": "asus",
    "cards": [("card0", "0x8086", "0x46a6", "1"), ("card1", "0x10de", "0x25a0", "0")], "nvidia": "NVIDIA GeForce RTX 3050 Ti Laptop GPU", "asus": True}
DESKTOP = {
    "dmi": {"sys_vendor": "Micro-Star International Co., Ltd.", "product_name": "MS-7E12", "product_family": "To be filled by O.E.M.", "board_vendor": "Micro-Star International Co., Ltd.", "board_name": "MAG X670E TOMAHAWK WIFI (MS-7E12)", "bios_version": "1.I0", "bios_date": "03/18/2026", "chassis_type": "3"},
    "cpu": "AMD Ryzen 9 7900X 12-Core Processor", "threads": 24, "pairs": 12, "atom": "", "top": 5733000, "sensor": ("k10temp", "Tctl"), "memory": 64 * GIGA,
    "disks": [("nvme0n1", "Samsung SSD 990 PRO 2TB", 2000398934016, 0), ("sda", "ST8000DM004-2U9188", 8001563222016, 1)], "net": [("enp14s0", False)], "battery": False, "fans": [("", 940), ("", 1180), ("", 760)], "fan_chip": "nct6799",
    "cards": [("card1", "0x1002", "0x73bf", "1")], "nvidia": None}
MACHINES = {"laptop": LAPTOP, "desktop": DESKTOP}
IDS = "1002  Advanced Micro Devices, Inc. [AMD/ATI]\n\t73bf  Navi 21 [Radeon RX 6800/6800 XT / 6900 XT]\n10de  NVIDIA Corporation\n\t25a0  GA107M [GeForce RTX 3050 Ti Mobile]\n8086  Intel Corporation\n\t46a6  Alder Lake-P GT2 [Iris Xe Graphics]\n"
PROCESSES = [("systemd", 0, 14, .1), ("plasmashell", 1, 412, 1.2), ("kwin_wayland", 1, 236, 2.4), ("firefox", 1, 1480, 6.5), ("steam", 1, 620, 1.1), ("blender", 1, 3120, 24.0), ("pipewire", 1, 38, .6), ("code", 1, 890, 2.2), ("konsole", 1, 96, .2), ("dolphin", 1, 148, .1),
             ("NetworkManager", 0, 22, .1), ("Xwayland", 1, 118, .7), ("spotify", 1, 402, 1.4), ("bluetoothd", 0, 8, .0), ("python3", 1, 64, .4)]


class Fake:
    """`load` from 0 to 1 says how hard it works; step() lets some time pass."""

    def __init__(self, kind="laptop", root=None, seed=4):
        self.kind, self.about, self.root, self.random = kind, MACHINES[kind], root or tempfile.mkdtemp(prefix="tuxvolt-"), random.Random(seed)
        self.threads = [[0.0, 0.0] for _one in range(self.about["threads"])]
        self.moved = {name: [0, 0, 0] for name, *_rest in self.about["disks"]}
        self.net = {name: [9 * GIGA, GIGA] for name, _wifi in self.about["net"]}
        self.ticks = {name: 0.0 for name, *_rest in PROCESSES}
        self.heat, self.turn, self.level, self.rested = 48.0, 0.0, 78.0, 0.0
        self._still()
        self.step(.35)

    def put(self, path, text):
        path = os.path.join(self.root, path.lstrip("/"))
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path + "~", "w", encoding="utf-8") as file:
            file.write(str(text))
        os.replace(path + "~", path)

    def _still(self):
        about, put = self.about, self.put
        for name, text in about["dmi"].items():
            put(f"/sys/class/dmi/id/{name}", text)
        put("/etc/os-release", 'PRETTY_NAME="Bazzite 45"\nID=bazzite\n')
        put("/proc/sys/kernel/osrelease", "7.0.9-ogc4.1.fc45.x86_64")
        put("/proc/sys/kernel/hostname", "workshop")
        put("/proc/cpuinfo", "\n\n".join(f"processor\t: {n}\nmodel name\t: {about['cpu']}" for n in range(about["threads"])))
        put("/sys/devices/cpu_atom/cpus", about["atom"]) if about["atom"] else None
        for n in range(about["threads"]):
            base = f"/sys/devices/system/cpu/cpu{n}/"
            put(base + "topology/physical_package_id", 0)
            put(base + "topology/core_id", n // 2 if n < about["pairs"] * 2 else n)
            put(base + "cpufreq/cpuinfo_max_freq", about["top"])
        put("/sys/devices/system/cpu/cpu0/cpufreq/scaling_driver", "intel_pstate" if "Intel" in about["cpu"] else "amd-pstate-epp")
        put("/sys/devices/system/cpu/cpu0/cpufreq/scaling_governor", "powersave")
        put("/sys/devices/system/cpu/cpu0/cpufreq/energy_performance_preference", "balance_performance")
        put("/sys/class/hwmon/hwmon1/name", about["sensor"][0])
        put("/sys/class/hwmon/hwmon1/temp1_label", about["sensor"][1])
        put("/sys/class/hwmon/hwmon1/temp1_crit", 100000)
        put("/sys/class/hwmon/hwmon3/name", about["fan_chip"])
        for n, (label, _speed) in enumerate(about["fans"], 1):
            put(f"/sys/class/hwmon/hwmon3/fan{n}_label", label) if label else None
        mounts = []
        for n, (name, model, size, spins) in enumerate(about["disks"]):
            put(f"/sys/block/{name}/size", size // 512)
            put(f"/sys/block/{name}/queue/rotational", spins)
            put(f"/sys/block/{name}/removable", 0)
            put(f"/sys/block/{name}/device/model", model)
            put(f"/sys/block/{name}/device/hwmon/hwmon{5 + n}/temp1_input", 41000 + 2000 * n)
            put(f"/sys/class/hwmon/hwmon{5 + n}/name", "drivetemp" if spins else "nvme")
            put(f"/sys/class/hwmon/hwmon{5 + n}/temp1_label", "" if spins else "Composite")
            put(f"/sys/class/hwmon/hwmon{5 + n}/temp1_input", 41000 + 2000 * n)
            mounts.append(f"/dev/{name}{'p3' if 'nvme' in name else '1'} / ext4 rw 0 0")
        put("/proc/mounts", "\n".join(mounts))
        put("/usr/share/hwdata/pci.ids", IDS)
        for name, vendor, device, main in about["cards"]:
            put(f"/sys/class/drm/{name}/device/vendor", vendor)
            put(f"/sys/class/drm/{name}/device/device", device)
            put(f"/sys/class/drm/{name}/device/boot_vga", main)
            put(f"/sys/class/drm/{name}/device/power/runtime_status", "active")
            if vendor == "0x1002":
                put(f"/sys/class/drm/{name}/device/mem_info_vram_total", 16 * GIGA)
                put(f"/sys/class/drm/{name}/device/hwmon/hwmon4/name", "amdgpu")
        for name, wifi in about["net"]:
            put(f"/sys/class/net/{name}/operstate", "up")
            put(f"/sys/class/net/{name}/" + ("wireless/status" if wifi else "speed"), 2500)
        if about["battery"]:
            base = "/sys/class/power_supply/BAT0/"
            for key, value in {"type": "Battery", "present": 1, "status": "Discharging", "energy_full": 51870000, "energy_full_design": 56000000, "cycle_count": 214, "voltage_now": 15800000, "manufacturer": "ASUSTeK", "model_name": "GV301", "technology": "Li-ion", "charge_control_end_threshold": 80, "charge_control_start_threshold": 70, "charge_types": "[Standard] Long_Life Fast Adaptive Custom Bypass", "charge_behaviour": "[auto] inhibit-charge force-discharge"}.items():
                put(base + key, value)
            put("/sys/class/power_supply/AC0/type", "Mains")
            put("/sys/class/power_supply/AC0/online", 0)
        if about.get("asus"):
            asus_files(self)

    def step(self, load, passed=1.0):
        about, put, chance = self.about, self.put, self.random
        self.turn += passed
        lines = []
        for n, times in enumerate(self.threads):
            own = min(1.0, max(0.0, load * (1.15 + .55 * math.sin(self.turn / 2.6 + n * 1.7)) + chance.uniform(-.08, .08)))
            if n >= about["pairs"] * 2:
                own *= .55
            times[0] += own * 100 * passed
            times[1] += (1 - own) * 100 * passed
            lines.append(f"cpu{n} {int(times[0])} 0 0 {int(times[1])} 0 0 0 0 0 0")
            put(f"/sys/devices/system/cpu/cpu{n}/cpufreq/scaling_cur_freq", int(about["top"] * (.25 + .7 * own)))
        busy, idle = (sum(int(one[i]) for one in self.threads) for i in (0, 1))
        put("/proc/stat", "\n".join([f"cpu {busy} 0 0 {idle} 0 0 0 0 0 0", *lines]))
        put("/proc/loadavg", f"{load * about['threads']:.2f} {load * about['threads'] * .8:.2f} 1.90 2/900 4242")
        put("/proc/uptime", f"{8040 + self.turn:.2f} 100.0")
        self.heat += (44 + 44 * load - self.heat) * .25 + chance.uniform(-.6, .6)
        put("/sys/class/hwmon/hwmon1/temp1_input", int(self.heat * 1000))
        for n, (_label, speed) in enumerate(about["fans"], 1):
            put(f"/sys/class/hwmon/hwmon3/fan{n}_input", int(speed * (.55 + .8 * load) + chance.uniform(-25, 25)))
        total = about["memory"] // 1024
        put("/proc/meminfo", f"MemTotal: {total} kB\nMemFree: {total // 8} kB\nMemAvailable: {int(total * (.62 - .25 * load))} kB\nCached: {total // 5} kB\nSwapTotal: 8388608 kB\nSwapFree: 8126464 kB")
        rows = []
        for n, (name, _model, _size, _spins) in enumerate(about["disks"]):
            moved, rush = self.moved[name], max(0.0, math.sin(self.turn / 3 + n * 2)) ** 3 * load
            moved[0] += int(rush * 900e6 / 512 * passed)
            moved[1] += int((rush * 260e6 + 2e6) / 512 * passed)
            moved[2] += int((rush * 700 + 12) * passed)
            rows.append(f"259 {n} {name} 100 0 {moved[0]} 0 100 0 {moved[1]} 0 0 {moved[2]} 0")
        put("/proc/diskstats", "\n".join(rows))
        rows = ["Inter-|", " face |"]
        for name, moved in self.net.items():
            moved[0] += int((2e6 + 14e6 * load * (1 + math.sin(self.turn / 4))) * passed)
            moved[1] += int((3e5 + 1e6 * load) * passed)
            rows.append(f"{name}: {moved[0]} 1 0 0 0 0 0 0 {moved[1]} 1 0 0 0 0 0 0")
        put("/proc/net/dev", "\n".join(rows))
        for name, vendor, _device, _main in about["cards"]:
            base = f"/sys/class/drm/{name}/"
            if vendor == "0x1002":
                put(base + "device/gpu_busy_percent", int(min(99, 100 * load * 1.1)))
                put(base + "device/mem_info_vram_used", int(GIGA * (2 + 7 * load)))
                for key, value in (("temp1_input", int(1000 * (42 + 34 * load))), ("power1_average", int(1e6 * (24 + 230 * load))), ("freq1_input", int(1e6 * (500 + 1900 * load)))):
                    put(f"{base}device/hwmon/hwmon4/{key}", value)
            elif vendor == "0x8086":
                self.rested += 1000 * passed * (1 - load * .3)
                put(base + "gt/gt0/rc6_residency_ms", int(self.rested))
                put(base + "gt/gt0/rps_act_freq_mhz", int(300 + 900 * load))
        if about["battery"]:
            put("/sys/class/power_supply/BAT0/capacity", int(self.level))
            put("/sys/class/power_supply/BAT0/energy_now", int(51870000 * self.level / 100))
            put("/sys/class/power_supply/BAT0/power_now", int(1e6 * (9 + 38 * load)))
        for n, (name, _mine, memory, share) in enumerate(PROCESSES):
            self.ticks[name] += share * about["threads"] * passed * load * 2 * chance.uniform(.7, 1.3)
            pid, ticks = 1000 + 137 * n if n else 1, int(self.ticks[name])
            put(f"/proc/{pid}/stat", f"{pid} ({name}) S 1 1 1 0 -1 0 0 0 0 0 {ticks} 0 0 0 20 0 {4 + n} 0 {5000 + n} 0 {memory * 256} 0")
            put(f"/proc/{pid}/cmdline", f"/usr/bin/{name}\0")

    def nvidia(self):
        """Instead of the library of NVIDIA."""
        fake = self

        class Library:
            def __bool__(self):
                return bool(fake.about["nvidia"])

            def close(self):
                pass

            def read(self):
                load = min(1, max(0, (fake.heat - 44) / 44))
                return [{"name": fake.about["nvidia"], "driver": "595.64", "load": 100 * load, "memory": 4 * GIGA, "memory_used": int(GIGA * (.6 + 2.4 * load)), "temperature": int(44 + 34 * load), "clock": .3 + 1.6 * load, "watts": 4 + 46 * load, "limit": 50.0, "fan": None}] if fake.about["nvidia"] else []
        return Library()


def asus_files(fake):
    """An ROG Flow Z13 as the kernel shows it: two settings, one only shown, two fan curves and two lights."""
    put = fake.put
    for name, value, options in (("panel_overdrive", 1, "0;1"), ("boot_sound", 0, "0;1"), ("dgpu_disable", 0, "0;1")):
        place = f"/sys/class/firmware-attributes/asus-armoury/attributes/{name}"
        put(f"{place}/current_value", value), put(f"{place}/default_value", value), put(f"{place}/possible_values", options)
    curve = "/sys/class/hwmon/hwmon12"
    put(f"{curve}/name", "asus_custom_fan_curve")
    for n, base in ((1, 0), (2, 5)):
        for p, (t, s) in enumerate(zip((39, 49, 59, 69, 79, 89, 98, 104), (0, 18, 25, 36, 48, 63, 79, 100)), 1):
            put(f"{curve}/pwm{n}_auto_point{p}_temp", t), put(f"{curve}/pwm{n}_auto_point{p}_pwm", round(min(100, s + base) * 255 / 100))
        put(f"{curve}/pwm{n}_enable", 2)
    for n, product in ((0, "1A30"), (1, "18C6")):
        put(f"/sys/class/hidraw/hidraw{n}/device/uevent", f"HID_ID=0003:00000B05:0000{product}\nHID_NAME=ASUSTeK Computer Inc. GZ301")
        with open(os.path.join(fake.root, f"sys/class/hidraw/hidraw{n}/device/report_descriptor"), "wb") as file:
            file.write(bytes([0x06, 0x31, 0xFF, 0x09, 0x76, 0xA1, 0x01, 0x85, 0x5D, 0x19, 0x00]))
        put(f"/dev/hidraw{n}", "")


class Control:
    """A control that lives in the memory, to see the page of the controls."""

    def __init__(self, name, kind, value, **more):
        self.id, self.kind, self.value, self.note = name, kind, value, ""
        self.__dict__.update(more)

    def set(self, value):
        self.value = value
        return True


def controls(kind, fake=None):
    found = [Control("profile", "choice", "balanced", options=["power-saver", "balanced", "performance"])]
    if kind == "desktop":
        return found
    found += [Control("charge", "switch", True, limit=80),  Control("keyboard", "range", 2, top=3), Control("screen", "range", 320, top=400)]
    if fake:
        from tuxvolt import asus_helper, controls as real
        from tuxvolt.hardware import Files

        class Asus(real.Asus):
            """The real control, with the helper writing in the files of the fake computer instead of asking pkexec."""
            def __init__(self):
                super().__init__(Files(fake.root), lambda: None)
                self.owner, self._daemon = "helper", None

            def _helper(self, *arguments):
                return asus_helper.main([str(x) for x in arguments], root=fake.root) == "ok"
        class Care(real.ChargeCare):
            """The real control, writing in the files of the fake computer."""
            def __init__(self):
                super().__init__(Files(fake.root), lambda: None)
                self._daemon = None

            def set(self, value):
                return asus_helper.main([value["what"], str(value["value"])], root=fake.root) == "ok"
        found.insert(2, Care())
        found.append(Asus())
    return found


def main():
    from gi.repository import GLib

    from tuxvolt import app
    kind = next((one for one in sys.argv[1:] if one in MACHINES), "laptop")
    load = float(next((one for one in sys.argv[1:] if one.replace(".", "").isdigit()), .45))
    fake = Fake(kind)
    GLib.timeout_add(1000, lambda: fake.step(load * (.8 + .35 * math.sin(fake.turn / 9))) or True)
    for _one in range(90):
        fake.step(load * (.8 + .35 * math.sin(fake.turn / 9)))
    sys.exit(app.App(root=fake.root, nvidia=fake.nvidia, controls=lambda files, changed, **_more: controls(kind, fake)).run(["tuxvolt"]))


if __name__ == "__main__":
    main()
