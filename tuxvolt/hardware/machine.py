"""Which computer this is."""
import os
import platform
import re

_VOID = re.compile(r"^(to be filled.*|system (manufacturer|product name|version)|default string|not (applicable|specified|available)|o\.?e\.?m\.?|none|unknown|x+|0+|-)?$", re.I)
# What the maker writes in the board (SMBIOS, type of chassis)
PORTABLE, TABLET, HANDHELD, TOWER, ALL_IN_ONE, MINI = (8, 9, 10, 14), (30, 31, 32), (11,), (3, 4, 5, 6, 7, 15, 16, 17, 23, 24), (13,), (34, 35, 36)
SMALL = re.compile(r"\bnuc\d*|\bbrix\b|deskmini|beelink|minisforum|gmktec|geekom|\bmini ?pc\b|mac ?mini|\btiny\b|\bpn\d\d\b|\bser\d\b|steam machine", re.I)
MAKERS = {"asustek computer inc.": "ASUS", "asus": "ASUS", "lenovo": "Lenovo", "dell inc.": "Dell", "alienware": "Alienware", "hp": "HP", "hewlett-packard": "HP", "micro-star international co., ltd.": "MSI", "msi": "MSI",
          "gigabyte technology co., ltd.": "Gigabyte", "gigabyte": "Gigabyte", "acer": "Acer", "razer": "Razer", "samsung electronics co., ltd.": "Samsung", "framework": "Framework", "valve": "Valve", "asrock": "ASRock",
          "microsoft corporation": "Microsoft", "apple inc.": "Apple", "system76": "System76", "tuxedo": "TUXEDO", "huawei": "Huawei", "lg electronics": "LG", "positivo": "Positivo", "qemu": "QEMU", "raspberry pi foundation": "Raspberry Pi"}
# Machines the 3D draws as they really are (web/scene.js PRODUCTS): what identifies each one in the board
PRODUCTS = {"legion-go": ("Lenovo", r"\b83E1\b|Legion Go 8APU1"), "flow-z13-2022": ("ASUS", r"\bGZ301Z"), "thinkcentre-m75q-gen5": ("Lenovo", r"ThinkCentre M75q Gen 5\b")}


class Machine:
    def __init__(self, files):
        self.files = files
        dmi = {name: self._clean(files.text(f"/sys/class/dmi/id/{name}")) for name in ("sys_vendor", "product_name", "product_family", "product_version", "board_vendor", "board_name", "bios_version", "bios_date", "chassis_type")}
        vendor = dmi["sys_vendor"] or dmi["board_vendor"]
        self.maker = MAKERS.get(vendor.lower(), vendor)
        family, product = dmi["product_family"], dmi["product_name"]
        tree = files.text("/proc/device-tree/model")
        version = dmi["product_version"]
        if self.maker == "Lenovo" and re.search(r"[A-Za-z]{3}", version):  # there the name is in the version, and the product is a code
            family, product = version, "" if re.fullmatch(r"\w{4}S\w{5}", product) else product  # 13E1S00R00 is an order code, nobody calls it that
        product = re.sub(r"[ _](\w+)_\1$", r" \1", product)  # ROG Flow Z13 GZ301ZE_GZ301ZE
        if product and dmi["board_name"] and f"({product.lower()})" in dmi["board_name"].lower():  # a desktop: the name is in the board
            product = re.sub(r"\s*\([^)]*\)$", "", dmi["board_name"])
        self.model = tree or product or (family if self.maker == "Lenovo" else "") or dmi["board_name"]
        self.series = family if family and family.lower() not in self.model.lower() and len(family) > 2 else ""
        self.board = " ".join(one for one in (MAKERS.get(dmi["board_vendor"].lower(), dmi["board_vendor"]), dmi["board_name"]) if one)
        self.bios = " ".join(one for one in (dmi["bios_version"], f"({dmi['bios_date']})" if dmi["bios_date"] else "") if one)
        self.virtual = bool(re.search(r"qemu|kvm|virtualbox|vmware|virtual machine|bochs", f"{vendor} {product}", re.I)) or "microsoft" in files.text("/proc/sys/kernel/osrelease").lower()
        chassis = int(dmi["chassis_type"]) if dmi["chassis_type"].isdigit() else 0
        if self.virtual and self.maker == "QEMU":
            self.model, self.series = "", ""  # it would be the name of a chipset of 1996
        words = f"{product} {family} {version}".lower()
        self.kind = self._kind(chassis, words, f"{vendor} {self.model}")
        self.product = next((key for key, (maker, match) in PRODUCTS.items() if self.maker == maker and re.search(match, f"{dmi['product_name']} {version} {family}", re.I)), None)

    def cover(self):
        """Whether the keyboard cover of a Flow Z13 is on it: it is a USB device of its own (0b05:1a30, used by no other ASUS
        keyboard, as the kernel names it: hid-asus Z13 folio). None where the machine has no such cover."""
        if self.product != "flow-z13-2022":
            return None
        for one in self.files.list("/sys/bus/usb/devices"):
            if self.files.text(f"/sys/bus/usb/devices/{one}/idVendor") == "0b05" and self.files.text(f"/sys/bus/usb/devices/{one}/idProduct") == "1a30":
                return True
        return False

    def _kind(self, chassis, words, name):
        """The shape of the computer. The type of chassis says it, but boards of home-made computers may say anything: a
        battery and a screen of its own weigh more. Nothing tells a full tower from a smaller one: many fans or disks do."""
        own_screen = any(re.match(r"card\d+-(eDP|LVDS|DSI)", one) for one in self.files.list("/sys/class/drm"))
        battery = any(self.files.text(f"/sys/class/power_supply/{one}/type") == "Battery" and self.files.text(f"/sys/class/power_supply/{one}/scope") != "Device" for one in self.files.list("/sys/class/power_supply"))
        if re.search(r"steam deck|jupiter|galileo|rog ally|rc7\dx?l|legion go|83e1|83l3|83n6|83q2|claw|ayaneo|onexplayer|win (mini|max|4)", words) or chassis in HANDHELD:
            return "handheld"
        if chassis in TABLET:
            return "tablet"
        if chassis in PORTABLE and (battery or own_screen or not self.virtual) or battery and (own_screen or chassis not in TOWER):
            return "laptop"
        if chassis in ALL_IN_ONE or own_screen and not battery:
            return "allinone"
        if chassis in MINI or SMALL.search(name):
            return "mini"
        fans = sum(re.fullmatch(r"fan\d+_input", name) is not None and bool(self.files.number(f"/sys/class/hwmon/{chip}/{name}")) for chip in self.files.list("/sys/class/hwmon") for name in self.files.list(f"/sys/class/hwmon/{chip}"))
        disks = sum(bool(re.match(r"sd|nvme|hd", one)) and not self.files.number(f"/sys/block/{one}/removable") for one in self.files.list("/sys/block"))
        return "tower" if fans >= 6 or disks >= 5 else "desktop"

    @staticmethod
    def _clean(text):
        return "" if _VOID.match(text.strip()) else re.sub(r"\s+", " ", text.strip())

    @property
    def name(self):
        """What a person would call it."""
        parts = [self.series, self.model] if self.series else [self.model]
        name = " ".join(one for one in parts if one)
        return name if not self.maker or name.lower().startswith(self.maker.lower()) else f"{self.maker} {name}".strip()

    def system(self):
        release = dict(re.findall(r'^(\w+)="?([^"\n]*)"?$', self.files.text("/etc/os-release"), re.M))
        up = self.files.text("/proc/uptime").split()
        return {"system": release.get("PRETTY_NAME") or release.get("NAME", "Linux"), "logo": release.get("ID", ""), "kernel": self.files.text("/proc/sys/kernel/osrelease") or platform.release(), "architecture": platform.machine(),
                "host": self.files.text("/proc/sys/kernel/hostname"), "desktop": os.environ.get("XDG_CURRENT_DESKTOP", "").replace(":", " "), "session": os.environ.get("XDG_SESSION_TYPE", ""),
                "up": float(up[0]) if up else 0.0}
