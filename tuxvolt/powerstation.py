"""PowerStation (ShadowBlip), the performance daemon of Bazzite and ChimeraOS handhelds: power limit (TDP) and boost of
the chip, its power profile and thermal limit, turbo and SMT of the processor. Any user of the session may ask it, as
the Steam menu does through steamos-manager. TuxVolt asks the same daemon, so the two never fight."""
import glob
import os

from gi.repository import Gio, GLib

NAME, CPU, GPU = "org.shadowblip.PowerStation", "/org/shadowblip/Performance/CPU", "/org/shadowblip/Performance/GPU"
TDP, CARD = "org.shadowblip.GPU.Card.TDP", "org.shadowblip.GPU.Card"


def _bus():
    return Gio.bus_get_sync(Gio.BusType.SYSTEM, None)


def _all(path, interface):
    return _bus().call_sync(NAME, path, "org.freedesktop.DBus.Properties", "GetAll", GLib.Variant("(s)", (interface,)), None, 0, 3000, None).unpack()[0]


def firmware_top(name, root="/sys/class/firmware-attributes"):
    """The most the firmware takes: ppt_pl1_spl for the power limit, ppt_pl2_sppt for that and the boost together. On a
    Legion Go PowerStation says 35 and 5, and the chip stops at 30 and at 35 for the two; None when it does not say."""
    tops = []
    for path in glob.glob(os.path.join(root, "*/attributes", name, "max_value")):
        try:
            with open(path, encoding="utf-8") as file:
                tops.append(int(file.read()))
        except (OSError, ValueError):
            pass
    return min((one for one in tops if one > 0), default=None)


def boost_top(tdp, declared, now, top):
    """How far the boost goes. PowerStation says 5 on a Legion Go that leaves the factory with more; what is in use cannot be
    the top either, or it would shrink with each step down."""
    _seen[0] = max(_seen[0], now or 0)  # without the firmware: the highest there was since it opened
    return max(top - round(tdp or 0), now or 0, 0) if top else max(declared or 0, _seen[0])


_seen = [0]


def read():
    """{card, name, tdp, min, max, boost, max_boost, peak, profile, throttle, cpu_boost, smt, cores, count} or None."""
    try:
        cards = _bus().call_sync(NAME, GPU, "org.shadowblip.GPU", "EnumerateCards", None, None, 0, 3000, None).unpack()[0]
        found, top, most = None, firmware_top("ppt_pl2_sppt"), firmware_top("ppt_pl1_spl")
        for card in cards:
            try:
                tdp = _all(card, TDP)
            except GLib.Error:
                continue  # a card without power control (a second, dedicated one)
            info = _all(card, CARD)
            pick = lambda *names: next((tdp[n] for n in names if n in tdp), None)  # noqa: E731 -- MinTDP in the docs, MinTdp on a Legion Go
            profiles = list(pick("PowerProfilesAvailable") or PROFILES)
            found = {"card": card, "name": info.get("Device") or info.get("Name", ""), "tdp": pick("TDP"), "min": pick("MinTdp", "MinTDP"), "max": min(one for one in (pick("MaxTdp", "MaxTDP") or 30, most) if one), "boost": pick("Boost"),
                     "max_boost": boost_top(pick("TDP"), pick("MaxBoost"), pick("Boost"), top), "peak": top, "profile": pick("PowerProfile"), "profiles": profiles + (["custom"] if pick("PowerProfile") == "custom" and "custom" not in profiles else []),
                     "throttle": pick("ThermalThrottleLimitC"), "manual_clock": info.get("ManualClock"), "clock": info.get("ClockValueMhzMax"), "clock_low": info.get("ClockLimitMhzMin"), "clock_high": info.get("ClockLimitMhzMax")}
            break
        if not found:
            return None
        try:
            cpu = _all(CPU, "org.shadowblip.CPU")
            found.update(cpu_boost=cpu.get("BoostEnabled"), smt=cpu.get("SmtEnabled"), cores=cpu.get("CoresEnabled"), count=cpu.get("CoresCount"))
        except GLib.Error:
            pass
        return found
    except GLib.Error:
        return None


WHAT = {"tdp": (TDP, "TDP", "d"), "boost": (TDP, "Boost", "d"), "profile": (TDP, "PowerProfile", "s"), "throttle": (TDP, "ThermalThrottleLimitC", "d"),
        "cpu_boost": ("org.shadowblip.CPU", "BoostEnabled", "b"), "smt": ("org.shadowblip.CPU", "SmtEnabled", "b"),
        "manual_clock": (CARD, "ManualClock", "b"), "clock": (CARD, "ClockValueMhzMax", "d")}
PROFILES = ("power-saving", "max-performance")  # older PowerStation; newer ones list PowerProfilesAvailable


def change(now, what, value):
    """Checks the value against what PowerStation says it takes, then asks. Answers whether it took."""
    if what not in WHAT or not now:
        return False
    interface, prop, kind = WHAT[what]
    if kind == "d":
        if not isinstance(value, (int, float)) or isinstance(value, bool):
            return False
        low, high = {"tdp": (now.get("min") or 3, now.get("max") or 30), "boost": (0, now.get("max_boost") or 0), "throttle": (60, 100), "clock": (now.get("clock_low") or 0, now.get("clock_high") or 0)}[what]
        if not low <= value <= high:
            return False
        value = float(value)
    elif kind == "s" and value not in now.get("profiles", PROFILES) or kind == "b" and not isinstance(value, bool):
        return False
    path = now["card"] if interface in (TDP, CARD) else CPU
    try:
        _bus().call_sync(NAME, path, "org.freedesktop.DBus.Properties", "Set", GLib.Variant("(ssv)", (interface, prop, GLib.Variant(kind, value))), None, 0, 10000, None)
        got = _all(path, interface).get(prop)
    except GLib.Error:
        return False
    return abs(got - value) < .6 if kind == "d" else got == value
