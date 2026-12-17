"""Colors and letters. The window is a circuit board: `mask` is the varnish that gives a board its color, `light` is the
electricity that runs in the traces. By itself, TuxVolt picks both from the maker of the computer."""
import colorsys
import ctypes
import os

import gi

gi.require_version("Pango", "1.0")
gi.require_version("PangoCairo", "1.0")
from gi.repository import Pango, PangoCairo  # noqa: E402

from .i18n import number  # noqa: E402

FONTS = os.path.join(os.path.dirname(os.path.realpath(__file__)), "fonts")
#        board      trace      silk       muted      chip       light
MASKS = {
    "teal": ("#05262b", "#0f4a52", "#eef5f1", "#9dbab7", "#10181a", "#f0a35a"),
    "green": ("#06281a", "#12502f", "#eff6ec", "#a0bda9", "#101813", "#f2c14e"),
    "blue": ("#0a1f3f", "#1b4173", "#eef3fb", "#a3b8d4", "#10151d", "#5ec8ff"),
    "red": ("#33090f", "#671c26", "#fbf0ef", "#d3a9a8", "#1a1011", "#ffb08a"),
    "violet": ("#221238", "#482b6d", "#f4effb", "#b9a9d0", "#15111b", "#d59bff"),
    "black": ("#111315", "#33383d", "#f1f3f4", "#a3a9ae", "#1c1f22", "#ff4d4d"),
    "white": ("#e9edee", "#bfc9cc", "#172024", "#56656b", "#20272b", "#d9480f"),
}
BY_MAKER = {"ASUS": ("black", "#ff4757"), "MSI": ("black", "#ff5a36"), "Gigabyte": ("black", "#ff8a1f"), "Lenovo": ("blue", "#7fd1ff"), "Dell": ("blue", ""), "HP": ("blue", "#8ab4ff"), "Alienware": ("black", "#35e0ff"), "Acer": ("green", ""),
            "Razer": ("black", "#46e05a"), "Valve": ("violet", ""), "Framework": ("white", ""), "System76": ("teal", ""), "TUXEDO": ("red", ""), "Samsung": ("blue", ""), "Apple": ("white", "#0a6cff"), "Raspberry Pi": ("green", "#ff6f91")}
BY_SERIES = (("tuf", ("black", "#f5b729")), ("zenbook", ("teal", "")), ("vivobook", ("blue", "")), ("proart", ("black", "#d9b26a")), ("thinkpad", ("black", "#ff4040")), ("legion", ("blue", "#7fd1ff")), ("omen", ("black", "#ff3d6e")), ("predator", ("black", "#2fe6d0")))
LIGHTS = ("#f0a35a", "#f5c542", "#46e05a", "#2fe6d0", "#5ec8ff", "#8aa2ff", "#d59bff", "#ff6f91", "#ff4757", "#ffffff")


def rgb(text):
    return tuple(int(text[i:i + 2], 16) / 255 for i in (1, 3, 5))


def mix(one, other, share):
    return tuple(a + (b - a) * share for a, b in zip(one, other))


def hexed(color):
    return "#" + "".join(f"{round(255 * one):02x}" for one in color[:3])


class Look:
    """The colors in use, as numbers from 0 to 1."""

    def __init__(self, config, machine):
        self.config, self.machine = config, machine
        self.refresh()

    def picked(self):
        """What suits this computer: (mask, light)."""
        words = f"{self.machine.name} {self.machine.series}".lower()
        mask, light = next((both for word, both in BY_SERIES if word in words), BY_MAKER.get(self.machine.maker, ("teal", "")))
        return mask, light or MASKS[mask][5]

    def refresh(self):
        mask, light = self.picked()
        if self.config["mask"] in MASKS:
            mask = self.config["mask"]
            light = MASKS[mask][5]
        self.mask = mask
        self.board, self.trace, self.silk, self.muted, self.chip, _light = (rgb(one) for one in MASKS[mask])
        try:
            self.light = rgb(self.config["light"] or light)
        except ValueError:
            self.light = rgb(light)
        self.pale = mask == "white"
        self.hot = rgb("#ff3b2f") if colorsys.rgb_to_hls(*self.light)[0] > .04 or self.pale else rgb("#ffd166")
        self.on_chip, self.on_chip_muted = rgb("#eef3f3"), rgb("#97a3a6")
        bright = sum(a * b for a, b in zip(self.light, (.299, .587, .114))) > .5
        self.on_light = rgb("#14100a") if bright else (1, 1, 1)

    def heat(self, degrees, from_=60, to=95):
        """The light turns into the color of danger as it gets hot."""
        return self.light if degrees is None else mix(self.light, self.hot, min(1, max(0, (degrees - from_) / (to - from_))))

    def warm(self, degrees, from_=65, to=95):
        """For a temperature in letters on a chip: white until there is something to worry about."""
        return mix(self.on_chip, self.hot, min(1, max(0, ((degrees or 0) - from_) / (to - from_))))

    def css(self):
        board, silk, muted, light, trace = self.board, self.silk, self.muted, self.light, self.trace
        panel = mix(board, (0, 0, 0), .28) if not self.pale else (1, 1, 1)
        raised = mix(board, silk, .09)
        return f"""
        window, .page, viewport, scrolledwindow, stack {{ background: {hexed(board)}; color: {hexed(silk)}; }}
        * {{ font-family: Saira, sans-serif; }}
        label {{ color: {hexed(silk)}; }}
        .row {{ background: {hexed(panel)}; border: none; border-left: 3px solid {hexed(panel)}; border-radius: 7px; box-shadow: none; padding: 7px 11px; }}
        .row:hover {{ background: {hexed(raised)}; }}
        .row:checked {{ background: {hexed(mix(board, light, .17))}; border-left-color: {hexed(light)}; }}
        .swatch {{ background: transparent; border: none; box-shadow: none; padding: 2px; }}
        .rail {{ background: {hexed(panel)}; padding: 10px; }}
        .rail button {{ background: transparent; border: none; border-radius: 8px; box-shadow: none; padding: 9px 12px; color: {hexed(muted)}; }}
        .rail button label {{ color: {hexed(muted)}; font-size: 15px; }}
        .rail button:hover {{ background: {hexed(raised)}; }}
        .rail button:checked {{ background: {hexed(mix(panel, light, .16))}; }}
        .rail button:checked label {{ color: {hexed(silk)}; font-weight: bold; }}
        button:focus {{ outline: 2px solid {hexed(light)}; outline-offset: -3px; }}
        .title {{ font-family: "Saira Expanded", Saira; font-size: 25px; }}
        .heading {{ font-family: "Saira Expanded", Saira; font-size: 16px; }}
        .value {{ font-family: "Saira Condensed", Saira; font-size: 30px; }}
        .number {{ font-family: "Saira Condensed", Saira; font-size: 17px; }}
        .soft {{ color: {hexed(muted)}; }}
        .small {{ font-size: 13px; }}
        .card {{ background: {hexed(panel)}; border-radius: 10px; padding: 18px 20px; }}
        .plain {{ background: {hexed(raised)}; color: {hexed(silk)}; border: 1px solid transparent; border-radius: 7px; box-shadow: none; text-shadow: none; padding: 8px 16px; min-height: 26px; }}
        .plain:hover {{ border-color: {hexed(light)}; }}
        .plain:disabled, .plain:disabled label {{ color: {hexed(mix(muted, board, .4))}; }}
        .plain:checked, .main {{ background: {hexed(light)}; }}
        .plain:checked label, .main label {{ color: {hexed(self.on_light)}; font-weight: bold; }}
        .entry, entry {{ background: {hexed(panel)}; color: {hexed(silk)}; border: 1px solid {hexed(trace)}; border-radius: 7px; padding: 6px 10px; box-shadow: none; caret-color: {hexed(light)}; }}
        entry:focus {{ border-color: {hexed(light)}; }}
        entry image {{ color: {hexed(muted)}; }}
        selection {{ background: {hexed(light)}; color: {hexed(self.on_light)}; }}
        switch {{ background: {hexed(raised)}; border: none; border-radius: 99px; }}
        switch:checked {{ background: {hexed(light)}; }}
        switch slider {{ background: {hexed(silk)}; border: none; border-radius: 99px; box-shadow: none; min-width: 24px; min-height: 24px; margin: 2px; }}
        scale trough {{ background: {hexed(raised)}; border: none; min-height: 6px; border-radius: 9px; }}
        scale highlight {{ background: {hexed(light)}; border: none; border-radius: 9px; }}
        scale slider {{ background: {hexed(silk)}; border: none; box-shadow: none; min-width: 22px; min-height: 22px; margin: -9px; border-radius: 99px; }}
        treeview {{ background: {hexed(board)}; color: {hexed(silk)}; font-size: 14px; }}
        treeview:hover {{ background: {hexed(mix(board, silk, .05))}; }}
        treeview:selected {{ background: {hexed(mix(board, light, .28))}; color: {hexed(silk)}; }}
        treeview header button {{ background: {hexed(board)}; border: none; border-bottom: 1px solid {hexed(trace)}; box-shadow: none; padding: 7px 6px; }}
        treeview header button label {{ color: {hexed(muted)}; font-size: 13px; }}
        scrollbar {{ background: transparent; border: none; }}
        scrollbar slider {{ background: {hexed(trace)}; border-radius: 9px; min-width: 7px; min-height: 40px; border: none; }}
        progressbar trough {{ background: {hexed(raised)}; border: none; min-height: 6px; border-radius: 9px; }}
        progressbar progress {{ background: {hexed(light)}; border: none; min-height: 6px; border-radius: 9px; }}
        separator {{ background: {hexed(trace)}; }}
        tooltip {{ background: {hexed(self.chip)}; border-radius: 6px; }} tooltip label {{ color: {hexed(self.on_chip)}; }}
        """


def load_fonts():
    """The letters of the program, for this program only: nothing is installed."""
    try:
        library = ctypes.CDLL("libfontconfig.so.1")
        for name in os.listdir(FONTS):
            if name.endswith(".ttf"):
                library.FcConfigAppFontAddFile(None, os.path.join(FONTS, name).encode())
    except (OSError, AttributeError):
        pass  # the letters of the system


def text(cr, words, x, y, size, color, family="Saira", align=0.0, width=None, alpha=1.0, bold=False):
    """Writes with the middle of the line at y; align 0 is from x on, .5 around it, 1 up to it. Returns how wide it is."""
    layout = PangoCairo.create_layout(cr)
    font = Pango.FontDescription(f"{family}{' Bold' if bold else ''}")
    font.set_absolute_size(size * Pango.SCALE)
    layout.set_font_description(font)
    layout.set_text(words, -1)
    if width:
        layout.set_width(int(width * Pango.SCALE))
        layout.set_ellipsize(Pango.EllipsizeMode.END)
    _ink, logical = layout.get_pixel_extents()
    cr.set_source_rgba(*color, alpha)
    cr.move_to(x - logical.x - align * logical.width, y - logical.height / 2)
    PangoCairo.show_layout(cr, layout)
    cr.new_path()
    return logical.width


def rounded(cr, x, y, w, h, radius):
    radius = min(radius, w / 2, h / 2)
    cr.new_sub_path()
    cr.arc(x + w - radius, y + radius, radius, -1.5708, 0)
    cr.arc(x + w - radius, y + h - radius, radius, 0, 1.5708)
    cr.arc(x + radius, y + h - radius, radius, 1.5708, 3.1416)
    cr.arc(x + radius, y + radius, radius, 3.1416, 4.7124)
    cr.close_path()


def size(amount, digits=None):
    """Bytes, the way Linux counts them."""
    for unit in ("B", "KB", "MB", "GB"):
        if abs(amount) < 1000:
            break
        amount /= 1024
    else:
        unit = "TB"
    digits = (0 if amount >= 100 or unit in ("B", "KB") else 1) if digits is None else digits
    return f"{number(amount, digits)} {unit}"


def disk_size(amount):
    """As written on the box of the disk: in thousands."""
    return f"{number(amount / 1e12, 0 if round(amount / 1e12, 1) % 1 == 0 else 1)} TB" if amount >= 1e12 else f"{amount / 1e9:.0f} GB"


def degrees(value, fahrenheit=False):
    return "" if value is None else f"{value * 9 / 5 + 32:.0f} °F" if fahrenheit else f"{value:.0f} °C"
