"""Which computer this is."""
import os
import platform
import re

_VOID = re.compile(r"^(to be filled.*|system (manufacturer|product name|version)|default string|not (applicable|specified|available)|o\.?e\.?m\.?|none|unknown|x+|0+|-)?$", re.I)
PORTABLE, TABLET, HANDHELD = (8, 9, 10, 14), (30, 31, 32), (11,)
MAKERS = {"asustek computer inc.": "ASUS", "asus": "ASUS", "lenovo": "Lenovo", "dell inc.": "Dell", "alienware": "Alienware", "hp": "HP", "hewlett-packard": "HP", "micro-star international co., ltd.": "MSI", "msi": "MSI",
          "gigabyte technology co., ltd.": "Gigabyte", "gigabyte": "Gigabyte", "acer": "Acer", "razer": "Razer", "samsung electronics co., ltd.": "Samsung", "framework": "Framework", "valve": "Valve", "asrock": "ASRock",
          "microsoft corporation": "Microsoft", "apple inc.": "Apple", "system76": "System76", "tuxedo": "TUXEDO", "huawei": "Huawei", "lg electronics": "LG", "positivo": "Positivo", "qemu": "QEMU", "raspberry pi foundation": "Raspberry Pi"}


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
            family, product = version, product
        product = re.sub(r"[ _](\w+)_\1$", r" \1", product)  # ROG Flow Z13 GZ301ZE_GZ301ZE
        if product and dmi["board_name"] and f"({product.lower()})" in dmi["board_name"].lower():  # a desktop: the name is in the board
            product = re.sub(r"\s*\([^)]*\)$", "", dmi["board_name"])
        self.model = tree or product or dmi["board_name"]
        self.series = family if family and family.lower() not in self.model.lower() and len(family) > 2 else ""
        self.board = " ".join(one for one in (MAKERS.get(dmi["board_vendor"].lower(), dmi["board_vendor"]), dmi["board_name"]) if one)
        self.bios = " ".join(one for one in (dmi["bios_version"], f"({dmi['bios_date']})" if dmi["bios_date"] else "") if one)
        self.virtual = bool(re.search(r"qemu|kvm|virtualbox|vmware|virtual machine|bochs", f"{vendor} {product}", re.I)) or "microsoft" in files.text("/proc/sys/kernel/osrelease").lower()
        chassis = int(dmi["chassis_type"]) if dmi["chassis_type"].isdigit() else 0
        if self.virtual and self.maker == "QEMU":
            self.model, self.series = "", ""  # it would be the name of a chipset of 1996
        words = f"{product} {family} {version}".lower()
        if re.search(r"steam deck|jupiter|galileo|rog ally|rc7\dx?l|legion go|83e1|83l3|83n6|83q2|claw|ayaneo|onexplayer|win (mini|max|4)", words) or chassis in HANDHELD:
            self.kind = "handheld"
        elif chassis in TABLET:
            self.kind = "tablet"
        else:
            self.kind = "laptop" if chassis in PORTABLE or not chassis and files.list("/sys/class/power_supply") else "desktop"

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
