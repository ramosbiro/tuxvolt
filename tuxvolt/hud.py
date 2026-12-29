"""The HUD: a small panel over every window, a game in full screen too, with what the machine is doing, in the corner the
person picks. Nobody can click it and it takes no keys: it only shows.

A window of the desktop has no frame rate that another program can read; a game has, and MangoHud draws it inside the
picture. So TuxVolt keeps its own MangoHud file (~/.config/tuxvolt/MangoHud.conf, never the person's own) with the same
level and corner, and turns MangoHud on for the games of the Plasma session. While a game drawn by MangoHud is open the
panel of TuxVolt steps aside, so the two never sit on top of each other. Steam's Game Mode keeps its own meter."""
import math
import os
import time

from gi.repository import GLib

from . import APP_ID
from .i18n import _, number

LEVELS = ("fps", "mid", "full")
PLACES = ("top-left", "top-center", "top-right", "middle-left", "middle-right", "bottom-left", "bottom-center", "bottom-right")
PRESET = {"fps": 1, "mid": 2, "full": 4}  # MangoHud's own: 1 the frame rate only, 2 a line, 4 everything with graphs
MARGIN, HISTORY = 16, 60
FREE = {"disk", "net", "fans"}  # no top of their own: their graph is measured against the highest of the last minute
HUD_ID = APP_ID + ".Hud"
CONTROL = "tuxvolt-hud-"


def _config_dir():
    return GLib.get_user_config_dir()


def mango_file():
    return os.path.join(_config_dir(), "tuxvolt", "MangoHud.conf")


def env_file():
    """Read by Plasma when the session starts: the games opened in it get MangoHud. Game Mode does not read it."""
    return os.path.join(_config_dir(), "plasma-workspace", "env", "tuxvolt-hud.sh")


def autostart_file():
    return os.path.join(_config_dir(), "autostart", HUD_ID + ".desktop")


def mango_text(level, place):
    """TuxVolt's MangoHud file. MangoHud reads it again by itself when it changes, also in a game already open."""
    level = level if level in LEVELS else "mid"
    place = place if place in PLACES else "top-left"
    return ("# Written by TuxVolt (HUD). It is written again when the HUD changes in TuxVolt.\n"
            f"preset={PRESET[level]}\nposition={place}\noffset_x={MARGIN}\noffset_y={MARGIN}\n"
            "round_corners=12\nbackground_alpha=0.8\nfont_size=20\ntoggle_hud=Shift_R+F12\n"
            f"control={CONTROL}%p\n")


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
        _write(mango_file(), mango_text(config["hud_level"], config["hud_place"]))
        _write(env_file(), env_text())
        _write(autostart_file(), f"[Desktop Entry]\nType=Application\nName=TuxVolt HUD\nExec={' '.join(command())} --hud\nIcon={APP_ID}\nNoDisplay=true\nX-GNOME-Autostart-enabled=true\n")
        if start and not running():
            GLib.spawn_async([*command(), "--hud"], flags=GLib.SpawnFlags.SEARCH_PATH)
    else:  # the panel leaves by itself when it reads the settings again
        _remove(env_file())
        _remove(autostart_file())


# ───── what the panel says ─────

def _main_gpu(now):
    cards = now.get("graphics") or []
    if not cards:
        return None
    return max(cards, key=lambda c: ((c.get("load") or 0), bool(c.get("main"))))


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


def rows(now, level, fahrenheit=False, clock=None):
    """[(label, value, line, share)] of what the panel shows. `line` names the history drawn under it in full; the share
    is 0 to 1, or the amount itself for the lines in FREE, or None for no graph."""
    if level not in ("mid", "full") or not now:
        return []
    found = []
    cpu = now.get("cpu") or {}
    if cpu:
        parts = [f"{round(cpu.get('load') or 0)}%", _heat(cpu.get("temperature"), fahrenheit)]
        if level == "full" and cpu.get("clock"):
            parts.append(f"{number(cpu['clock'], 1)} GHz")
        found.append(("CPU", "  ".join(p for p in parts if p), "cpu", (cpu.get("load") or 0) / 100))
    gpu = _main_gpu(now)
    if gpu:
        parts = [f"{round(gpu.get('load') or 0)}%", _heat(gpu.get("temperature"), fahrenheit), f"{round(gpu['watts'])} W" if gpu.get("watts") else None]
        found.append(("GPU", "  ".join(p for p in parts if p), "gpu", (gpu.get("load") or 0) / 100))
    memory = now.get("memory") or {}
    if memory.get("total"):
        value = f"{_gb(memory['used'])} / {_gb(memory['total'])} GB" if level == "full" else f"{_gb(memory['used'])} GB"
        found.append(("RAM", value, "ram", memory["used"] / memory["total"]))
    if level == "full" and gpu and gpu.get("memory") and gpu.get("memory_used") is not None:
        found.append(("VRAM", f"{_gb(gpu['memory_used'])} / {_gb(gpu['memory'])} GB", "vram", gpu["memory_used"] / gpu["memory"]))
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
        watts = battery.get("watts") or 0
        sign = "" if battery.get("state") == "charging" else "−"
        value = f"{battery['level']}%" + (f"  {sign}{number(abs(watts), 1)} W" if watts else "")
        found.append((_("battery"), value, "battery", battery["level"] / 100))
    if level == "full":
        fans = now.get("fans") or []
        if fans:
            found.append((_("fans"), "  ".join(f"{round(rpm)}" for _name, rpm in fans) + " rpm", "fans", max(rpm for _name, rpm in fans)))
    found.append(("", clock or time.strftime("%H:%M"), "", None))
    return found


def anchors(place):
    """(top, bottom, left, right) the panel holds on to."""
    place = place if place in PLACES else "top-left"
    row, column = place.split("-")
    return row == "top", row == "bottom", column == "left", column == "right"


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
    from .config import Config
    from .sampler import Sampler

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
                layer_shell.set_namespace(self, "tuxvolt-hud")
                layer_shell.set_layer(self, layer_shell.Layer.OVERLAY)
                layer_shell.set_keyboard_mode(self, layer_shell.KeyboardMode.NONE)
                layer_shell.set_exclusive_zone(self, -1)  # over the panels too, and it moves nothing
            else:
                self.set_type_hint(Gdk.WindowTypeHint.NOTIFICATION)
                self.set_keep_above(True)
                self.stick()
            self.connect("draw", self._draw)
            self.connect("realize", lambda *_a: self._through())
            self.lines, self.history, self.place, self.size = [], {}, None, (1, 1)
            self.sampler = Sampler(every=1.0)
            self.sampler.wanted = False
            self.sampler.heard.append(self._heard)
            self.sampler.start()
            GLib.timeout_add_seconds(1, self._look)
            self._look()

        def _through(self):
            """Clicks and the finger go to what is under it."""
            window = self.get_window()
            if window:
                window.input_shape_combine_region(cairo.Region(), 0, 0)

        def _look(self):
            self.config.reload()
            if not self.config["hud"]:
                self.sampler.rest()
                self.app.quit()
                return False
            place = self.config["hud_place"]
            if place != self.place:
                self.place = place
                top, bottom, left, right = anchors(place)
                if self.layered:
                    for edge, on in ((layer_shell.Edge.TOP, top), (layer_shell.Edge.BOTTOM, bottom), (layer_shell.Edge.LEFT, left), (layer_shell.Edge.RIGHT, right)):
                        layer_shell.set_anchor(self, edge, on)
                        layer_shell.set_margin(self, edge, MARGIN)
                self._show()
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
            top, bottom, left, right = anchors(self.place)
            x = area.x + MARGIN if left else area.x + area.width - w - MARGIN if right else area.x + (area.width - w) // 2
            y = area.y + MARGIN if top else area.y + area.height - h - MARGIN if bottom else area.y + (area.height - h) // 2
            self.move(x, y)

        def _heard(self, now):
            for label, _value, line, share in rows(now, "full"):
                if share is not None and line:
                    self.history.setdefault(line, []).append(share)
                    del self.history[line][:-HISTORY]
            self.lines = rows(now, self.config["hud_level"], self.config["fahrenheit"])
            self._measure()
            self._show()
            self.queue_draw()

        # sizes in pixels of the screen; Gtk scales them for the person's screen
        PAD, GAP, GRAPH = 10, 14, 16

        def _layout(self, cr, text, size, bold=False):
            layout = PangoCairo.create_layout(cr)
            font = Pango.FontDescription.from_string(f"Sans {'Bold ' if bold else ''}{size}")
            layout.set_font_description(font)
            attrs = Pango.AttrList()
            try:
                attrs.insert(Pango.attr_font_features_new("tnum"))
            except (AttributeError, TypeError):
                pass
            layout.set_attributes(attrs)
            layout.set_text(text, -1)
            return layout

        def _measure(self):
            surface = cairo.ImageSurface(cairo.FORMAT_ARGB32, 1, 1)
            cr = cairo.Context(surface)
            full = self.config["hud_level"] == "full"
            if full:
                width = max((self._layout(cr, label, 9).get_pixel_size()[0] + 16 + self._layout(cr, value, 10, True).get_pixel_size()[0] for label, value, _l, _s in self.lines), default=0)
                width = max(width, 200)
                height = sum(20 + (self.GRAPH + 4 if line in self.history else 0) for _lb, _v, line, _s in self.lines)
                size = (width + 2 * self.PAD, height + 2 * self.PAD - 4)
            else:
                width = sum(self._layout(cr, label, 9).get_pixel_size()[0] + (6 if label else 0) + self._layout(cr, value, 10, True).get_pixel_size()[0] for label, value, _l, _s in self.lines)
                width += self.GAP * max(0, len(self.lines) - 1)
                size = (width + 2 * self.PAD + 4, 30)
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
            w, h = self.get_allocated_width(), self.get_allocated_height()
            r = 12
            cr.new_sub_path()
            cr.arc(w - r - .5, r + .5, r, -math.pi / 2, 0)
            cr.arc(w - r - .5, h - r - .5, r, 0, math.pi / 2)
            cr.arc(r + .5, h - r - .5, r, math.pi / 2, math.pi)
            cr.arc(r + .5, r + .5, r, math.pi, 3 * math.pi / 2)
            cr.close_path()
            cr.set_source_rgba(0, 0, 0, .8)
            cr.fill_preserve()
            cr.set_source_rgba(1, 1, 1, .18)
            cr.set_line_width(1)
            cr.stroke()
            if self.config["hud_level"] == "full":
                self._column(cr, w)
            else:
                self._line(cr, h)
            return True

        def _text(self, cr, x, y, text, size, bold, alpha):
            layout = self._layout(cr, text, size, bold)
            cr.set_source_rgba(1, 1, 1, alpha)
            cr.move_to(x, y)
            PangoCairo.show_layout(cr, layout)
            return layout.get_pixel_size()

        def _line(self, cr, h):
            x = self.PAD + 2
            for label, value, _line, _share in self.lines:
                if label:
                    lw, lh = self._layout(cr, label, 9).get_pixel_size()
                    self._text(cr, x, (h - lh) / 2, label, 9, False, .62)
                    x += lw + 6
                vw, vh = self._layout(cr, value, 10, True).get_pixel_size()
                self._text(cr, x, (h - vh) / 2, value, 10, True, .96)
                x += vw + self.GAP

        def _column(self, cr, w):
            y = self.PAD
            for label, value, line, _share in self.lines:
                self._text(cr, self.PAD, y + 2, label, 9, False, .62)
                vw, _vh = self._layout(cr, value, 10, True).get_pixel_size()
                self._text(cr, w - self.PAD - vw, y, value, 10, True, .96)
                y += 20
                points = self.history.get(line)
                if points:
                    self._graph(cr, self.PAD, y, w - 2 * self.PAD, self.GRAPH, points, line)
                    y += self.GRAPH + 4

        def _graph(self, cr, x, y, width, height, points, line):
            cr.rectangle(x, y, width, height)  # the place of the whole minute, also before it is filled
            cr.set_source_rgba(1, 1, 1, .05)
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
            cr.set_source_rgba(1, 1, 1, .14)
            cr.fill()
            for n, share in enumerate(points):
                (cr.move_to if n == 0 else cr.line_to)(start + n * step, y + height - max(0, min(1, share)) * height)
            cr.set_source_rgba(1, 1, 1, .7)
            cr.set_line_width(1.2)
            cr.stroke()

    return _Panel()
