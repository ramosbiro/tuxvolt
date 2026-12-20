"""Everything there is to know about the computer, in groups: the machine, its BIOS, the system and each part. Only reading."""
import glob
import json
import os
import platform
import re
import subprocess

from .facts import disk_size, size
from .i18n import _, number

# who made a memory card, by the number it carries
CARDS = {0x01: "Panasonic", 0x02: "Kioxia / Toshiba", 0x03: "SanDisk", 0x1B: "Samsung", 0x1D: "ADATA", 0x27: "Phison", 0x28: "Lexar", 0x31: "Silicon Power", 0x41: "Kingston", 0x74: "Transcend", 0x76: "Patriot", 0x82: "Sony", 0x9C: "Angelbird / Hoodman", 0x9F: "Kingston / TeamGroup", 0xAD: "Longsys / Lexar"}
# what the maker prints in the specifications and the system has no way to know
SPECS = {"legion-go": {"memory": "LPDDR5X-7500", "soldered": True, "drive": "M.2 2242"}}


def _ask(*command):
    try:
        return subprocess.run(command, capture_output=True, text=True, timeout=4, check=False).stdout
    except (OSError, subprocess.SubprocessError):
        return ""


def _date(text):
    """09/04/2025, as the BIOS writes it, month first -> 2025-09-04."""
    found = re.fullmatch(r"(\d\d)/(\d\d)/(\d{4})", text.strip())
    return f"{found[3]}-{found[1]}-{found[2]}" if found else text


def _secure(files):
    for path in glob.glob("/sys/firmware/efi/efivars/SecureBoot-*"):
        try:
            with open(path, "rb") as file:
                return _("i_on" if file.read()[-1:] == b"\x01" else "i_off")
        except OSError:
            pass
    return ""


def partitions(name):
    """{table, parts: [{name, size, system, label, where, used, room}]}: how a disk is divided and how full each piece is."""
    try:
        disk = json.loads(_ask("lsblk", "-Jb", "-o", "NAME,SIZE,TYPE,FSTYPE,LABEL,PARTLABEL,PARTTYPENAME,FSUSED,FSSIZE,MOUNTPOINTS,PTTYPE", f"/dev/{name}"))["blockdevices"][0]
    except (ValueError, KeyError, IndexError):
        return None
    rows = []
    for one in disk.get("children") or ([disk] if disk.get("fstype") else []):
        inner = one
        while not inner.get("fsused") and inner.get("children"):
            inner = inner["children"][0]  # an encrypted one opens into another
        where = sorted((x for x in inner.get("mountpoints") or [] if x), key=lambda x: (x not in ("/var/home", "/home"), not x.startswith(("/run/media", "/media", "/mnt")), len(x)))
        rows.append({"name": one["name"], "size": one["size"], "system": inner.get("fstype") or one.get("fstype") or "", "label": inner.get("label") or one.get("partlabel") or one.get("parttypename") or "", "where": where[0] if where else "",
                     "used": int(inner["fsused"]) if inner.get("fsused") else None, "room": int(inner["fssize"]) if inner.get("fssize") else None})
    return {"table": (disk.get("pttype") or "").upper().replace("DOS", "MBR"), "parts": rows}


def _card(files, device, name):
    """What a memory card says of itself."""
    number_of = files.text(f"{device}/manfid")
    maker = CARDS.get(int(number_of, 16), number_of) if re.fullmatch(r"0x[0-9a-fA-F]+", number_of) else ""
    when = files.text(f"{device}/date")  # 03/2024
    mounts = [line.split() for line in files.text("/proc/mounts").splitlines() if line.startswith(f"/dev/{name}")]
    amount = files.number(f"/sys/block/{name}/size")
    grade = "" if not amount else "SDHC" if amount * 512 <= 32 << 30 else "SDXC" if amount * 512 <= 2 << 40 else "SDUC"
    return [(_("i_maker"), maker), (_("i_made"), when), (_("i_type"), f"micro{grade}" if grade else ""), (_("i_files"), mounts[0][2] if mounts else ""), (_("i_place"), mounts[0][1].replace("\\040", " ") if mounts else "")]


def base(release, image):
    """What the distribution is made from: Bazzite -> Fedora 45 (Kinoite)."""
    if image.get("fedora-version"):
        return f"Fedora {image['fedora-version']}" + (f" ({image['base-image-name'].capitalize()})" if image.get("base-image-name") else "")
    return " ".join(one.capitalize() for one in release.get("ID_LIKE", "").split())


def read(sampler):
    """[(title, [(what, value)], part)], part being its name in the drawing; what has no answer is left out."""
    files, machine, cpu, now = sampler.files, sampler.machine, sampler.cpu, sampler.now
    text, dmi = files.text, lambda name: machine._clean(files.text(f"/sys/class/dmi/id/{name}"))
    spec, system = SPECS.get(machine.product, {}), machine.system()
    release = {key: value.strip("\"'") for key, value in re.findall(r"^(\w+)=(.*)$", text("/etc/os-release"), re.M)}
    image = dict(re.findall(r'"([\w-]+)":\s*"([^"]*)"', text("/usr/share/ublue-os/image-info.json")))
    up = int(system["up"])
    found = [(_("computer"), [(_("i_maker"), machine.maker or dmi("sys_vendor")), (_("i_model"), dmi("product_version") or dmi("product_name")), (_("i_type"), dmi("product_name")), (_("motherboard"), " ".join(one for one in (dmi("board_name"), dmi("board_version")) if one))])]
    tpm = text("/sys/class/tpm/tpm0/tpm_version_major")
    found.append(("BIOS", [(_("i_maker"), dmi("bios_vendor")), (_("i_version"), dmi("bios_version")), (_("i_date"), _date(dmi("bios_date"))), (_("i_revision"), dmi("bios_release")), (_("i_ec"), dmi("ec_firmware_release")),
                           (_("i_boot"), "UEFI" if files.exists("/sys/firmware/efi") else "BIOS"), ("Secure Boot", _secure(files)), ("TPM", f"{tpm}.0" if tpm else "")]))
    desktop = system["desktop"]
    plasma = re.search(r"[\d.]+", _ask("plasmashell", "--version")) if re.search("KDE|gamescope", desktop, re.I) or files.exists("/usr/bin/plasmashell") else None
    root = next((line.split()[2] for line in text("/proc/mounts").splitlines() if line.split()[1:2] in (["/var"], ["/home"], ["/var/home"])), "") or next((line.split()[2] for line in text("/proc/mounts").splitlines() if line.split()[1:2] == ["/"]), "")
    found.append((_("i_os"), [(_("i_distro"), release.get("NAME", system["system"])), (_("i_version"), release.get("VERSION", release.get("VERSION_ID", ""))), (_("i_edition"), "  ".join(one for one in (release.get("VARIANT", ""), image.get("image-name", "")) if one)), (_("i_base"), base(release, image)), (_("i_channel"), image.get("image-tag", "")), (_("i_support"), release.get("SUPPORT_END", "")),
                              (_("kernel"), system["kernel"]), (_("i_arch"), system["architecture"]), (_("environment"), "  ".join(one for one in (f"KDE Plasma {plasma[0]}" if plasma else desktop, system["session"]) if one)), ("systemd", (re.search(r"systemd (\S+)", _ask("systemctl", "--version")) or ["", ""])[1]), ("glibc", platform.libc_ver()[1]), (_("i_files"), root),
                              (_("running_for"), _("days_hours").format(up // 86400, up % 86400 // 3600, up % 3600 // 60).removeprefix("0 d "))]))
    caches, place = [], "/sys/devices/system/cpu/cpu0/cache"
    for one in files.list(place):
        level, amount, kind = (text(f"{place}/{one}/{name}") for name in ("level", "size", "type"))
        if level and amount and kind != "Instruction" and level != "1":
            caches.append(f"L{level} {size(int(amount.rstrip('K')) * 1024, 0)}" if amount.endswith("K") and amount[:-1].isdigit() else f"L{level} {amount}")
    info = text("/proc/cpuinfo")
    found.append((_("processor"), [(_("i_model"), cpu.full_name), (_("cores"), _("cores_and_threads").format(cpu.cores, cpu.threads)), (_("top_clock"), f"{number(cpu.top_clock, 2)} GHz" if cpu.top_clock else ""), ("Cache", "  ".join(caches)), ("Microcode", (re.search(r"^microcode\s*: (\S+)", info, re.M) or ["", ""])[1])], "cpu"))
    cards = now["graphics"]
    borrowed = max((files.number(f"/sys/class/drm/{one['card']}/device/mem_info_gtt_total") or 0 for one in cards), default=0)
    own = sum(one["memory"] or 0 for one in cards if one.get("shared") is not None and (one["memory"] or 0) <= 4 << 30)
    found.append((_("ram"), [(_("total"), size(now["memory"]["total"] + own)), (_("i_type"), spec.get("memory", "")), (_("i_form"), _("i_soldered") if spec.get("soldered") else ""), (_("ram_reserved"), size(own) if own else "")], "memory"))
    mesa = (re.search(r"driverInfo\s*=\s*(Mesa \S+)", _ask("vulkaninfo", "--summary")) or ["", ""])[1] if cards else ""
    for one in cards:
        found.append((_("graphics"), [(_("i_model"), one["name"]), (_("driver"), "  ".join(x for x in (one["driver"], mesa if one["driver"] in ("amdgpu", "i915", "xe", "nouveau", "radeon") else "") if x)), (_("video_memory"), size(one["memory"]) if one["memory"] else ""), (_("i_shared"), size(borrowed) if borrowed and own else "")], f"gpu.{one['card']}"))
    for n, one in enumerate(now["disks"]):
        device = f"/sys/block/{one['name']}/device"
        link = f"{device}/device/current_link_" if one["kind"] == "nvme" else ""
        speed = re.match(r"[\d.]+", text(link + "speed")) if link else None
        pcie = {"2.5": 1, "5.0": 2, "8.0": 3, "16.0": 4, "32.0": 5, "64.0": 6}.get(speed[0]) if speed else None
        card = one["name"].startswith("mmcblk")
        found.append((_("sd_card") if card else {"nvme": "SSD NVMe", "ssd": "SSD SATA", "hdd": "HDD"}.get(one["kind"], _("disk")), [(_("i_model"), one["model"]), (_("capacity"), disk_size(one["size"])), (_("i_form"), spec.get("drive", "") if one["kind"] == "nvme" and not n else ""), (_("i_link"), f"PCIe {pcie}.0 ×{text(link + 'width')}" if pcie else ""), ("Firmware", text(f"{device}/firmware_rev")), *(_card(files, device, one["name"]) if card else [])], f"disk.{one['name']}", partitions(one["name"])))
    for path in sorted(glob.glob("/sys/class/drm/card*-*")):
        if text(f"{path}/status") == "connected":
            mode = re.match(r"(\d+)x(\d+)", text(f"{path}/modes"))
            wide = sorted(map(int, mode.groups()), reverse=True) if mode else None
            found.append((_("screen"), [(_("i_resolution"), f"{wide[0]} × {wide[1]}" if wide else ""), (_("i_link"), os.path.basename(path).partition("-")[2])]))
    battery = now["battery"]
    if battery:
        place = next((f"/sys/class/power_supply/{one}" for one in files.list("/sys/class/power_supply") if one.startswith("BAT")), "")
        found.append((_("battery"), [(_("i_maker"), text(f"{place}/manufacturer")), (_("i_model"), text(f"{place}/model_name")), (_("i_type"), text(f"{place}/technology")), (_("when_new"), f"{number(battery['design'], 1)} Wh" if battery.get("design") else ""), (_("capacity"), f"{number(battery['capacity'], 1)} Wh" if battery["capacity"] else ""), (_("health"), f"{battery['health']:.0f}%" if battery["health"] else ""), (_("cycles"), str(battery.get("cycles") or ""))], "battery"))
    cards = [(_(one["kind"]), "  ".join(x for x in (one["name"], os.path.basename(os.path.realpath(f"/sys/class/net/{one['name']}/device/driver")) if os.path.exists(f"/sys/class/net/{one['name']}/device/driver") else "") if x)) for one in now["network"]]
    if cards:
        found.append((_("network"), cards))
    kept = [(title, [(what, str(value).strip()) for what, value in rows if value and str(value).strip()], *(part or [""])) for title, rows, *part in found]
    return [one for one in kept if one[1]]
