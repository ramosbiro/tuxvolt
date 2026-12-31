"""The HUD: a small panel over every window, a game in full screen too, with what the machine is doing, in the corner the
person picks, with the colors the person picks. Nobody can click it and it takes no keys: it only shows.

A window of the desktop has no frame rate that another program can read; a game has, and MangoHud draws it inside the
picture. So TuxVolt keeps its own MangoHud file (~/.config/tuxvolt/MangoHud.conf, never the person's own) with the same
level, corner and colors, and turns MangoHud on for the games of the Plasma session. While a game drawn by MangoHud is open
the panel of TuxVolt steps aside, so the two never sit on top of each other. Steam's Game Mode keeps its own meter.

Four levels, as the overlay of Steam on a handheld and ROG's Armoury Crate show it: the frame rate only, one line, a
column of numbers, and the full column with graphs, every core and everything else that is measured."""
import collections
import math
import os
import re
import time

from gi.repository import GLib

from . import APP_ID
from .i18n import _, number

LEVELS = ("fps", "line", "mid", "full")
PLACES = ("top-left", "top-center", "top-right", "middle-left", "middle-right", "bottom-left", "bottom-center", "bottom-right")
GRAPHS = ("color", "text")
HISTORY = 60
FREE = {"disk", "net", "fans"}  # no top of their own: their graph is measured against the highest of the last minute
# the colors MangoHud gives each line, so the panel and the game look alike
COLORS = {"cpu": "#2e97cb", "gpu": "#2e9762", "vram": "#ad64c1", "ram": "#c26693", "swap": "#c26693", "disk": "#a491d3", "net": "#5f7dff", "battery": "#ff9078", "fans": "#ffd23f", "screen": "#eb5b5b"}
HUD_ID = APP_ID + ".Hud"
CONTROL = "tuxvolt-hud-"
HEX = re.compile(r"#[0-9a-f]{6}")


def _config_dir():
    return GLib.get_user_config_dir()


def mango_file():
    return os.path.join(_config_dir(), "tuxvolt", "MangoHud.conf")


def env_file():
    """Read by Plasma when the session starts: the games opened in it get MangoHud. Game Mode does not read it."""
    return os.path.join(_config_dir(), "plasma-workspace", "env", "tuxvolt-hud.sh")


def autostart_file():
    return os.path.join(_config_dir(), "autostart", HUD_ID + ".desktop")


Look = collections.namedtuple("Look", "bg alpha text graphs scale border border_color border_alpha margin")


def _hex(value, plain):
    return value if HEX.fullmatch(str(value)) else plain


def _int(value, low, high, plain):
    try:
        return min(high, max(low, int(value)))
    except (TypeError, ValueError):
        return plain


def look(config):
    """The person's choices, checked. Opacities 0-1, size 0.4-2, the distance to the edges in pixels."""
    text = _hex(config.get("hud_text", "#ffffff"), "#ffffff")
    return Look(_hex(config.get("hud_bg", "#000000"), "#000000"), _int(config.get("hud_alpha", 80), 0, 100, 80) / 100, text,
                config.get("hud_graph") if config.get("hud_graph") in GRAPHS else "color", _int(config.get("hud_scale", 100), 40, 200, 100) / 100,
                bool(config.get("hud_border", True)), _hex(config.get("hud_border_color", "#ffffff"), "#ffffff"), _int(config.get("hud_border_alpha", 18), 0, 100, 18) / 100,
                _int(config.get("hud_margin", 4), 0, 64, 4))


MANGO = {  # what MangoHud shows at each level
    "fps": "fps=1\nfps_only=1\ncpu_stats=0\ngpu_stats=0\nframetime=0\n",
    "line": "horizontal=1\nhud_no_margin=1\ntable_columns=20\nfps=1\nframetime=0\nframe_timing=1\ncpu_stats=1\ncpu_temp=1\ngpu_stats=1\ngpu_temp=1\nram=1\nvram=1\nbattery=1\n",
    "mid": "fps=1\nframetime=1\nframe_timing=0\ncpu_stats=1\ncpu_temp=1\ncpu_power=1\ncpu_mhz=1\ngpu_stats=1\ngpu_temp=1\ngpu_power=1\ngpu_core_clock=1\nram=1\nvram=1\nbattery=1\nbattery_watt=1\nbattery_time=1\nfan=1\ntime=1\n",
    "full": "full=1\nframe_timing=1\nthrottling_status=1\ncore_load=1\ncore_bars=1\nfan=1\nbattery=1\nbattery_watt=1\nbattery_time=1\nswap=1\nprocmem=1\nresolution=1\nrefresh_rate=1\ntime=1\n",
}


def mango_text(config):
    """TuxVolt's MangoHud file. MangoHud reads it again by itself when it changes, also in a game already open."""
    level = config.get("hud_level") if config.get("hud_level") in LEVELS else "line"
    place = config.get("hud_place") if config.get("hud_place") in PLACES else "top-left"
    mine = look(config)
    bg, alpha, text, graphs, scale = mine.bg, mine.alpha, mine.text, mine.graphs, mine.scale
    lines = ["# Written by TuxVolt (HUD). It is written again when the HUD changes in TuxVolt.", MANGO[level].strip(),
             f"position={place}", f"offset_x={mine.margin}", f"offset_y={mine.margin}", f"round_corners={round(12 * scale) if mine.margin else 0}",
             f"background_color={bg[1:].upper()}", f"background_alpha={alpha:g}", f"text_color={text[1:].upper()}", f"font_scale={scale:g}",
             "toggle_hud=Shift_R+F12", f"control={CONTROL}%p"]
    if graphs == "text":  # everything in the color of the text
        lines += [f"{name}={text[1:].upper()}" for name in ("cpu_color", "gpu_color", "vram_color", "ram_color", "engine_color", "io_color", "frametime_color", "battery_color", "wine_color", "media_player_color", "network_color")]
    return "\n".join(lines) + "\n"


def env_text():
    return ("# Written by TuxVolt (HUD): MangoHud in the games of this Plasma session. Turn the HUD off in TuxVolt to take it away.\n"
            "export MANGOHUD=1\n"
            f'export MANGOHUD_CONFIGFILE="{mango_file()}"\n')


def mangohud_found(roots=("/usr/share/vulkan/implicit_layer.d", "/etc/vulkan/implicit_layer.d", "/usr/local/share/vulkan/implicit_layer.d")):
    """MangoHud installed as a layer of Vulkan (Bazzite brings it)."""
    places = [*roots, os.path.join(GLib.get_user_data_dir(), "vulkan", "implicit_layer.d")]
    for place in places:
        try:
            if any("mangohud" in name.lower() for name in os.listdir(place)):
                return True
        except OSError:
            continue
    return False


def hooked(text=None):
    """The games MangoHud is drawing now: each one opens the control socket TuxVolt asked for, with its number."""
    if text is None:
        try:
            with open("/proc/net/unix", encoding="utf-8", errors="replace") as file:
                text = file.read()
        except OSError:
            return set()
    found = set()
    for line in text.splitlines():
        name = line.rsplit(" ", 1)[-1]
        if name.startswith("@" + CONTROL) and name[len(CONTROL) + 1:].isdigit():
            found.add(int(name[len(CONTROL) + 1:]))
    return found


def _write(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path + ".new", "w", encoding="utf-8") as file:
        file.write(text)
    os.replace(path + ".new", path)


def _remove(path):
    try:
        os.remove(path)
    except OSError:
        pass


def running():
    from gi.repository import Gio
    try:
        bus = Gio.bus_get_sync(Gio.BusType.SESSION, None)
        return bus.call_sync("org.freedesktop.DBus", "/org/freedesktop/DBus", "org.freedesktop.DBus", "NameHasOwner", GLib.Variant("(s)", (HUD_ID,)), None, 0, 1000, None).unpack()[0]
    except GLib.Error:
        return False


def apply(config, start=True):
    """Puts in place what the HUD of the settings asks for: MangoHud's file, the games of the session, the panel at login."""
    from .rules import command
    if config["hud"]:
        _write(mango_file(), mango_text(config))
        _write(env_file(), env_text())
        _write(autostart_file(), f"[Desktop Entry]\nType=Application\nName=TuxVolt HUD\nExec={' '.join(command())} --hud\nIcon={APP_ID}\nNoDisplay=true\nX-GNOME-Autostart-enabled=true\n")
        if start and not running():
            GLib.spawn_async([*command(), "--hud"], flags=GLib.SpawnFlags.SEARCH_PATH)
    else:  # the panel leaves by itself when it reads the settings again
        _remove(env_file())
        _remove(autostart_file())


# ───── what the panel says ─────

class Rapl:
    """The watts of the processor package, from the energy counter of the kernel, when it lets a person read it."""
    PATH = "/sys/class/powercap/intel-rapl:0/energy_uj"

    def __init__(self, path=PATH):
        self.path, self.before = path, None

    def read(self):
        try:
            with open(self.path, encoding="ascii") as file:
                energy = int(file.read())
        except (OSError, ValueError):
            return None
        now, before = (energy, time.monotonic()), self.before
        self.before = now
        if not before or now[1] <= before[1] or energy < before[0]:
            return None
        return (energy - before[0]) / 1e6 / (now[1] - before[1])


def _main_gpu(now):
    cards = now.get("graphics") or []
    if not cards:
        return None
    return max(cards, key=lambda c: ((c.get("load") or 0), bool(c.get("main"))))


def cpu_watts(now, rapl=None):
    """A power sensor of the processor, else the energy counter."""
    for chip in now.get("sensors") or []:
        if chip.get("part") == "cpu":
            for one in chip.get("sensors") or []:
                if one.get("kind") == "power" and one.get("value"):
                    return one["value"]
    return now.get("cpu_watts") if now.get("cpu_watts") is not None else (rapl.read() if rapl else None)


def _rate(amount):
    """Bytes a second."""
    units = ["B/s", "KB/s", "MB/s", "GB/s"]
    while amount >= 1000 and len(units) > 1:
        amount /= 1024
        units.pop(0)
    return f"{number(amount, 0 if amount >= 100 or units[0] in ('B/s', 'KB/s') else 1)} {units[0]}"


def _gb(amount):
    return number(amount / 1024 ** 3, 1)


def _heat(value, fahrenheit=False):
    if value is None:
        return None
    return f"{round(value * 9 / 5 + 32) if fahrenheit else round(value)}°"


def _ghz(value):
    return f"{number(value, 1)} GHz" if value else None


def _watts(value):
    return f"{number(value, 0 if value >= 10 else 1)} W" if value else None


def _hours(value):
    if not value or value <= 0 or value > 99:
        return None
    hours, minutes = divmod(round(value * 60), 60)
    return f"{hours} h {minutes:02d}" if hours else f"{minutes} min"


def _join(*parts):
    return "  ".join(p for p in parts if p)


def rows(now, level, fahrenheit=False, clock=None, screen=None):
    """[(label, value, line, share)] of what the panel shows. `line` names the history drawn under it (full) and its
    color; the share is 0 to 1, or the amount itself for the lines in FREE, or None for no graph."""
    if level not in ("line", "mid", "full") or not now:
        return []
    wide, found = level in ("mid", "full"), []
    cpu = now.get("cpu") or {}
    gpu = _main_gpu(now)
    apu = bool(gpu and gpu.get("inside"))  # the graphics inside the processor: its watts are of the whole chip
    if cpu:
        watts = cpu_watts(now)
        found.append(("CPU", _join(f"{round(cpu.get('load') or 0)}%", _heat(cpu.get("temperature"), fahrenheit), wide and _ghz(cpu.get("clock")), wide and _watts(watts)), "cpu", (cpu.get("load") or 0) / 100))
    if gpu:
        found.append(("APU" if apu and level == "full" else "GPU", _join(f"{round(gpu.get('load') or 0)}%", _heat(gpu.get("temperature"), fahrenheit), wide and _ghz(gpu.get("clock")), _watts(gpu.get("watts")),
                                                                     level == "full" and gpu.get("fan") and f"{round(gpu['fan'])} rpm"), "gpu", (gpu.get("load") or 0) / 100))
    if wide and gpu and gpu.get("memory") and gpu.get("memory_used") is not None:
        found.append(("VRAM", f"{_gb(gpu['memory_used'])} / {_gb(gpu['memory'])} GB", "vram", gpu["memory_used"] / gpu["memory"]))
    memory = now.get("memory") or {}
    if memory.get("total"):
        value = f"{_gb(memory['used'])} / {_gb(memory['total'])} GB" if wide else f"{_gb(memory['used'])} GB"
        found.append(("RAM", value, "ram", memory["used"] / memory["total"]))
    if level == "full" and memory.get("swap"):
        found.append(("Swap", f"{_gb(memory.get('swap_used') or 0)} / {_gb(memory['swap'])} GB", "swap", None))
    if level == "full":
        disks = now.get("disks") or []
        if disks:
            down, up = sum(d.get("read") or 0 for d in disks), sum(d.get("write") or 0 for d in disks)
            found.append((_("disk"), f"↓ {_rate(down)}  ↑ {_rate(up)}", "disk", down + up))
        nets = [n for n in now.get("network") or [] if n.get("up")]
        if nets:
            down, up = sum(n.get("received") or 0 for n in nets), sum(n.get("sent") or 0 for n in nets)
            found.append((_("network"), f"↓ {_rate(down)}  ↑ {_rate(up)}", "net", down + up))
    battery = now.get("battery") or {}
    if battery and battery.get("level") is not None and battery.get("capacity"):
        watts, charging = battery.get("watts") or 0, battery.get("state") == "charging"
        power = f"{'+' if charging else '−'}{number(abs(watts), 1)} W" if watts else None
        found.append((_("battery"), _join(f"{battery['level']}%", power, wide and _hours(battery.get("hours"))), "battery", battery["level"] / 100))
    fans = now.get("fans") or []
    if wide and fans:
        found.append((_("fans"), "  ".join(f"{round(rpm)}" for _name, rpm in fans) + " rpm", "fans", max(rpm for _name, rpm in fans)))
    if level == "full" and screen:
        found.append((_("hud_screen"), f"{screen} Hz", "screen", None))
    found.append(("", clock or time.strftime("%H:%M"), "", None))
    return found


def anchors(place):
    """(top, bottom, left, right) the panel holds on to."""
    place = place if place in PLACES else "top-left"
    row, column = place.split("-")
    return row == "top", row == "bottom", column == "left", column == "right"


def rgb(hex_color):
    return tuple(int(hex_color[i:i + 2], 16) / 255 for i in (1, 3, 5))


# ───── the panel ─────

def run():
    """tuxvolt --hud"""
    import gi
    gi.require_version("Gdk", "3.0")
    gi.require_version("Gtk", "3.0")
    gi.require_version("PangoCairo", "1.0")
    from gi.repository import Gio, Gtk
    try:
        gi.require_version("GtkLayerShell", "0.1")
        from gi.repository import GtkLayerShell
    except (ValueError, ImportError):
        GtkLayerShell = None

    GLib.set_prgname("tuxvolt-hud")  # the name the desktop knows the panel by (also the namespace of its layer)

    class App(Gtk.Application):
        def __init__(self):
            super().__init__(application_id=HUD_ID, flags=Gio.ApplicationFlags.FLAGS_NONE)
            self.panel = None

        def do_activate(self):
            if not self.panel:
                self.panel = Panel(self, GtkLayerShell)
                self.hold()

    return App().run([])


def Panel(app, layer_shell):
    from gi.repository import Gdk, Gtk, Pango, PangoCairo
    import cairo
    import threading
    from .config import Config
    from .sampler import Sampler
    from .update import keep

    class _Panel(Gtk.Window):
        def __init__(self):
            super().__init__(title="TuxVolt HUD", decorated=False, resizable=False, skip_taskbar_hint=True, skip_pager_hint=True, accept_focus=False, focus_on_map=False)
            self.app, self.config = app, Config()
            app.add_window(self)
            self.layered = bool(layer_shell and layer_shell.is_supported())
            self.set_app_paintable(True)
            visual = self.get_screen().get_rgba_visual()
            if visual:
                self.set_visual(visual)
            if self.layered:
                layer_shell.init_for_window(self)
                # KWin reads the kind of a layer from its name (scopeToType in layershellv1window.cpp): "dock" is a panel;
                # any other name makes a normal window, and effects made for windows (rounded corners) would cut its corners
                layer_shell.set_namespace(self, "dock")
                layer_shell.set_layer(self, layer_shell.Layer.OVERLAY)
                layer_shell.set_keyboard_mode(self, layer_shell.KeyboardMode.NONE)
                layer_shell.set_exclusive_zone(self, -1)  # over the panels too, and it moves nothing
            else:
                self.set_type_hint(Gdk.WindowTypeHint.NOTIFICATION)
                self.set_keep_above(True)
                self.stick()
            self.connect("draw", self._draw)
            self.connect("realize", lambda *_a: self._through())
            self.lines, self.history, self.cores, self.place, self.size, self.look, self.screen = [], {}, [], None, (1, 1), None, None
            self.rapl, self.now = Rapl(), {}
            self.born = os.stat(__file__).st_mtime
            keep(self.config)
            self.sampler = Sampler(every=1.0)
            self.sampler.wanted = False
            self.sampler.heard.append(self._heard)
            self.sampler.start()
            GLib.timeout_add_seconds(1, self._look)
            # a change in TuxVolt shows at once, not at the next second: the settings file is watched
            from gi.repository import Gio
            self.watch = Gio.File.new_for_path(os.path.dirname(self.config.path)).monitor_directory(Gio.FileMonitorFlags.WATCH_MOVES, None)
            self.watch.connect("changed", self._changed)
            GLib.timeout_add_seconds(15, self._screen)
            self._screen()
            self._look()

        def _updated(self):
            try:
                return os.stat(__file__).st_mtime != self.born
            except OSError:
                return False

        def _changed(self, _monitor, one, other, _event):
            names = {f.get_basename() for f in (one, other) if f}
            if os.path.basename(self.config.path) in names:
                GLib.idle_add(lambda: self._look() and False)

        def _screen(self):
            """The refresh rate, for the full level; asked of the desktop now and then, away from the window."""
            def ask():
                try:
                    from .display import Panel as Screen
                    self.screen = Screen().current
                except Exception:  # noqa: BLE001 -- an extra reading
                    self.screen = None
            if self.config["hud_level"] == "full":
                threading.Thread(target=ask, daemon=True).start()
            return True

        def _through(self):
            """Clicks and the finger go to what is under it."""
            window = self.get_window()
            if window:
                window.input_shape_combine_region(cairo.Region(), 0, 0)

        def _look(self):
            self.config.reload()
            if self._updated():  # TuxVolt was updated: the panel starts again with the new code
                from .rules import command
                self.sampler.rest()
                os.execvp(command()[0], [*command(), "--hud"])
            if not self.config["hud"]:
                self.sampler.rest()
                self.app.quit()
                return False
            mine = look(self.config)
            place, seen = (self.config["hud_place"], mine.margin), mine + (self.config["hud_level"],)
            if place != self.place:  # it holds on to its corner: growing or shrinking, it moves away from it, never off it
                self.place = place
                top, bottom, left, right = anchors(place[0])
                if self.layered:
                    for edge, on in ((layer_shell.Edge.TOP, top), (layer_shell.Edge.BOTTOM, bottom), (layer_shell.Edge.LEFT, left), (layer_shell.Edge.RIGHT, right)):
                        layer_shell.set_anchor(self, edge, on)
                        layer_shell.set_margin(self, edge, mine.margin)
                self._move()
            if seen != self.look:  # colors, size or level changed in TuxVolt: drawn again now
                self.look = seen
                if self.now:
                    self._heard(self.now)
            self._show()
            return True

        def _show(self):
            """Out of the way while MangoHud draws a game, and when there is nothing to say (the frame rate only lives in games)."""
            wanted = bool(self.lines) and not hooked()
            if wanted and not self.get_visible():
                self.show_all()
                self._through()
                self._move()
            elif not wanted and self.get_visible():
                self.hide()

        def _move(self):
            if self.layered:
                return
            screen = Gdk.Screen.get_default()
            monitor = screen.get_display().get_primary_monitor() or screen.get_display().get_monitor(0)
            area = monitor.get_workarea()
            w, h = self.size
            (where, margin), (top, bottom, left, right) = self.place, anchors(self.place[0])
            x = area.x + margin if left else area.x + area.width - w - margin if right else area.x + (area.width - w) // 2
            y = area.y + margin if top else area.y + area.height - h - margin if bottom else area.y + (area.height - h) // 2
            self.move(x, y)

        def _heard(self, now):
            self.now = now
            if now.get("cpu") and "cpu_watts" not in now:
                now["cpu_watts"] = self.rapl.read()
            for _label, _value, line, share in rows(now, "full", screen=self.screen):
                if share is not None and line:
                    self.history.setdefault(line, []).append(share)
                    del self.history[line][:-HISTORY]
            self.cores = list((now.get("cpu") or {}).get("threads") or [])
            self.lines = rows(now, self.config["hud_level"], self.config["fahrenheit"], screen=self.screen)
            self._measure()
            self._show()
            self.queue_draw()

        # ---- drawing; every size grows with the size the person picked ----
        def _k(self):
            return look(self.config).scale

        def _layout(self, cr, text, size, bold=False):
            layout = PangoCairo.create_layout(cr)
            layout.set_font_description(Pango.FontDescription.from_string(f"Sans {'Bold ' if bold else ''}{size * self._k():.1f}"))
            attrs = Pango.AttrList()
            try:
                attrs.insert(Pango.attr_font_features_new("tnum"))
            except (AttributeError, TypeError):
                pass
            layout.set_attributes(attrs)
            layout.set_text(text, -1)
            return layout

        def _graphs(self):
            return self.config["hud_level"] == "full"

        def _measure(self):
            k, cr = self._k(), cairo.Context(cairo.ImageSurface(cairo.FORMAT_ARGB32, 1, 1))
            pad, row, graph = 8 * k, 18 * k, 14 * k
            if self.config["hud_level"] == "line":
                width = sum(self._layout(cr, label, 9).get_pixel_size()[0] + (5 * k if label else 0) + self._layout(cr, value, 10, True).get_pixel_size()[0] for label, value, _l, _s in self.lines)
                size = (width + 12 * k * max(0, len(self.lines) - 1) + 2 * pad + 2, 26 * k)
            else:
                width = max((self._layout(cr, label, 9).get_pixel_size()[0] + 14 * k + self._layout(cr, value, 10, True).get_pixel_size()[0] for label, value, _l, _s in self.lines), default=0)
                height = 0
                for _label, _value, line, _share in self.lines:
                    height += row
                    if self._graphs() and line in self.history:
                        height += graph + 3 * k
                    if self._graphs() and line == "cpu" and self.cores:
                        height += 13 * k
                size = (max(width, 200 * k) + 2 * pad, height + 2 * pad - 3 * k)
            size = tuple(int(math.ceil(v)) for v in size)
            if size != self.size:
                self.size = size
                self.set_size_request(*size)
                self.resize(*size)
                self._move()

        def _draw(self, _widget, cr):
            cr.set_operator(cairo.OPERATOR_SOURCE)
            cr.set_source_rgba(0, 0, 0, 0)
            cr.paint()
            cr.set_operator(cairo.OPERATOR_OVER)
            mine = look(self.config)
            k, text = mine.scale, mine.text
            w, h = self.get_allocated_width(), self.get_allocated_height()
            r = min(12 * k, h / 2 - 1)
            top, bottom, left, right = (on and mine.margin == 0 for on in anchors(self.config["hud_place"]))
            # glued to an edge: that side runs past the screen, so the background reaches the last pixel and the border
            # of that side is out of sight; the lines across it go all the way, and the corners on it are square
            x0, x1, y0, y1 = (-2 if left else .5), (w + 2 if right else w - .5), (-2 if top else .5), (h + 2 if bottom else h - .5)
            tr, br, bl, tl = (0 if a or b else r for a, b in ((top, right), (bottom, right), (bottom, left), (top, left)))
            cr.new_sub_path()
            cr.arc(x1 - tr, y0 + tr, tr, -math.pi / 2, 0)
            cr.arc(x1 - br, y1 - br, br, 0, math.pi / 2)
            cr.arc(x0 + bl, y1 - bl, bl, math.pi / 2, math.pi)
            cr.arc(x0 + tl, y0 + tl, tl, math.pi, 3 * math.pi / 2)
            cr.close_path()
            cr.set_source_rgba(*rgb(mine.bg), mine.alpha)
            if mine.border and mine.border_alpha:
                cr.fill_preserve()
                cr.set_source_rgba(*rgb(mine.border_color), mine.border_alpha)
                cr.set_line_width(1)
                cr.stroke()
            else:
                cr.fill()
            if self.config["hud_level"] == "line":
                self._line(cr, h, k, text)
            else:
                self._column(cr, w, k, text)
            return True

        def _ink(self, line):
            mine = look(self.config)
            return rgb(COLORS[line] if mine.graphs == "color" and line in COLORS else mine.text)

        def _text(self, cr, x, y, text, size, bold, color, alpha):
            layout = self._layout(cr, text, size, bold)
            cr.set_source_rgba(*color, alpha)
            cr.move_to(x, y)
            PangoCairo.show_layout(cr, layout)
            return layout.get_pixel_size()

        def _line(self, cr, h, k, text):
            x = 10 * k
            for label, value, line, _share in self.lines:
                if label:
                    lw, lh = self._layout(cr, label, 9).get_pixel_size()
                    self._text(cr, x, (h - lh) / 2, label, 9, True, self._ink(line), .95)
                    x += lw + 5 * k
                vw, vh = self._layout(cr, value, 10, True).get_pixel_size()
                self._text(cr, x, (h - vh) / 2, value, 10, True, rgb(text), .96)
                x += vw + 12 * k

        def _column(self, cr, w, k, text):
            pad, y = 8 * k, 8 * k
            for label, value, line, _share in self.lines:
                self._text(cr, pad, y + 2 * k, label, 9, True, self._ink(line), .95)
                vw, _vh = self._layout(cr, value, 10, True).get_pixel_size()
                self._text(cr, w - pad - vw, y, value, 10, True, rgb(text), .96)
                y += 18 * k
                if not self._graphs():
                    continue
                points = self.history.get(line)
                if points:
                    self._graph(cr, pad, y, w - 2 * pad, 14 * k, points, line)
                    y += 17 * k
                if line == "cpu" and self.cores:
                    self._cores(cr, pad, y, w - 2 * pad, 10 * k)
                    y += 13 * k

        def _graph(self, cr, x, y, width, height, points, line):
            ink = self._ink(line)
            cr.rectangle(x, y, width, height)  # the place of the whole minute, also before it is filled
            cr.set_source_rgba(*ink, .07)
            cr.fill()
            if line in FREE:
                top = max(points) or 1
                points = [one / top for one in points]
            step = width / (HISTORY - 1)
            start = x + width - step * (len(points) - 1)
            cr.move_to(start, y + height)
            for n, share in enumerate(points):
                cr.line_to(start + n * step, y + height - max(0, min(1, share)) * height)
            cr.line_to(start + (len(points) - 1) * step, y + height)
            cr.close_path()
            cr.set_source_rgba(*ink, .22)
            cr.fill()
            for n, share in enumerate(points):
                (cr.move_to if n == 0 else cr.line_to)(start + n * step, y + height - max(0, min(1, share)) * height)
            cr.set_source_rgba(*ink, .9)
            cr.set_line_width(1.2)
            cr.stroke()

        def _cores(self, cr, x, y, width, height):
            """Every thread of the processor, as on the overlay of a handheld."""
            ink, count = self._ink("cpu"), len(self.cores)
            gap = 2 if count < 40 else 1
            each = (width - gap * (count - 1)) / count
            for n, load in enumerate(self.cores):
                left = x + n * (each + gap)
                cr.rectangle(left, y, each, height)
                cr.set_source_rgba(*ink, .12)
                cr.fill()
                filled = height * max(0, min(1, (load or 0) / 100))
                cr.rectangle(left, y + height - filled, each, filled)
                cr.set_source_rgba(*ink, .85)
                cr.fill()

    return _Panel()
