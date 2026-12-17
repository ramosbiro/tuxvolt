"""The pages beside the board: performance, processes, sensors, controls, the computer itself and the settings."""
import math
import os
import subprocess

import cairo
import gi

gi.require_version("Gdk", "3.0")
gi.require_version("Gtk", "3.0")
from gi.repository import Gdk, GLib, GObject, Gtk, Pango  # noqa: E402

from . import __version__  # noqa: E402
from .board import CONDENSED, fan_name  # noqa: E402
from .i18n import _, number  # noqa: E402
from .look import LIGHTS, MASKS, degrees, disk_size, hexed, mix, rgb, rounded, size, text  # noqa: E402

WEBSITE, CODE = "https://ramosbiro.github.io/tuxvolt/", "https://github.com/ramosbiro/tuxvolt"


def box(spacing=0, across=False, *children, style=None):
    made = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL if across else Gtk.Orientation.VERTICAL, spacing=spacing)
    for one in children:
        made.pack_start(one, False, False, 0)
    if style:
        made.get_style_context().add_class(style)
    return made


def label(words="", *styles, wrap=False, align=0.0, select=False):
    made = Gtk.Label(label=words, xalign=align, wrap=wrap, selectable=select)
    if wrap:
        made.set_max_width_chars(70)
        made.set_width_chars(16)
        made.set_line_wrap_mode(Pango.WrapMode.WORD_CHAR)
    for style in styles:
        made.get_style_context().add_class(style)
    return made


def hint():
    """A line that takes no room while it has nothing to say."""
    made = label("", "soft", "small", wrap=True)
    made.set_no_show_all(True)
    made.connect("notify::label", lambda one, _p: one.set_visible(bool(one.get_text())))
    return made


def button(words, action, style="plain", kind=Gtk.Button):
    made = kind(label=words)
    made.get_style_context().add_class("plain")
    made.get_style_context().add_class(style)
    if action:
        made.connect("clicked", lambda *_a: action())
    return made


def card(*children, spacing=10):
    return box(spacing, False, *children, style="card")


def scrolled(child):
    made = Gtk.ScrolledWindow(hscrollbar_policy=Gtk.PolicyType.NEVER, kinetic_scrolling=True)
    made.add(child)
    return made


class Page(Gtk.Box):
    """A title and what comes below it. `heard` gets each reading while the page is on the screen."""

    def __init__(self, app, title):
        super().__init__(orientation=Gtk.Orientation.VERTICAL, spacing=16, margin=26)
        self.app, self.sampler, self.look = app, app.sampler, app.look
        self.top = box(12, True)
        self.top.pack_start(label(title, "title"), False, False, 0)
        self.pack_start(self.top, False, False, 0)

    def shown(self):
        self.heard(self.sampler.now)

    def hidden(self):
        pass

    def heard(self, now):
        pass

    def restyle(self):
        self.queue_draw()


# ---- performance -------------------------------------------------------------


class Chart(Gtk.DrawingArea):
    """The last minutes of one or two readings, like on an oscilloscope. Without a fixed top it fits what it shows."""

    def __init__(self, page, series, top=100, unit=lambda value: f"{value:.0f}%", small=False):
        super().__init__()
        self.page, self.series, self.top, self.unit, self.small = page, series, top, unit, small
        self.connect("draw", self._draw)

    def _draw(self, _widget, cr):
        look, history, width, height = self.page.look, self.page.sampler.history, self.get_allocated_width(), self.get_allocated_height()
        rows = [list(history.get(name, ())) for name in self.series]
        room = 60 if self.small else 180
        rows = [row[-room:] for row in rows]
        top = self.top or max([max(row) for row in rows if row] + [1]) * 1.15
        left, bottom = (0, height) if self.small else (0, height - 4)
        if not self.small:
            rounded(cr, 0, 0, width, height, 10)
            cr.set_source_rgb(*look.chip)
            cr.fill()
            rounded(cr, 0, 0, width, height, 10)
            cr.clip()
            cr.set_line_width(1)
            for n in range(1, 4):
                cr.move_to(0, round(height * n / 4) + .5)
                cr.line_to(width, round(height * n / 4) + .5)
            for n in range(1, 6):
                cr.move_to(round(width * n / 6) + .5, 0)
                cr.line_to(round(width * n / 6) + .5, height)
            cr.set_source_rgba(1, 1, 1, .06)
            cr.stroke()
        step = (width - left) / (room - 1)
        ground = look.chip if not self.small else look.board
        for index, row in enumerate(rows):
            if len(row) < 2:
                continue
            color = look.light if index == 0 else mix(look.on_chip if not self.small else look.silk, ground, .35)
            points = [(width - (len(row) - 1 - n) * step, bottom - (bottom - 6) * min(1, max(0, value / top))) for n, value in enumerate(row)]
            cr.move_to(*points[0])
            for point in points[1:]:
                cr.line_to(*point)
            line = cr.copy_path()
            cr.line_to(width, height)
            cr.line_to(points[0][0], height)
            cr.close_path()
            fill = cairo.LinearGradient(0, 0, 0, height)
            fill.add_color_stop_rgba(0, *color, .34 if index == 0 else .10)
            fill.add_color_stop_rgba(1, *color, .02)
            cr.set_source(fill)
            cr.fill()
            cr.append_path(line)
            cr.set_source_rgb(*color)
            cr.set_line_width(1.6 if self.small else 2.2)
            cr.set_line_join(cairo.LineJoin.ROUND)
            cr.stroke()
        if not self.small:
            text(cr, self.unit(top), 14, 18, 14, look.on_chip_muted, CONDENSED)
            text(cr, _("minutes").format(number(room * self.page.sampler.every / 60, 0)), 14, height - 16, 13, look.on_chip_muted)


class Threads(Gtk.DrawingArea):
    """One small chart for each thread of the processor."""

    def __init__(self, page):
        super().__init__()
        self.page = page
        self.connect("draw", self._draw)

    def _draw(self, _widget, cr):
        page, width, height = self.page, self.get_allocated_width(), self.get_allocated_height()
        threads = page.sampler.cpu.threads
        each = max(1, min(threads, round(math.sqrt(threads * width / max(1, height) / 1.7))))
        rows, gap = math.ceil(threads / each), 8
        wide, tall = (width - gap * (each - 1)) / each, (height - gap * (rows - 1)) / rows
        for n in range(threads):
            x, y, row = (n % each) * (wide + gap), (n // each) * (tall + gap), list(page.sampler.history.get(f"cpu.{n}", ()))[-60:]
            rounded(cr, x, y, wide, tall, 6)
            cr.set_source_rgb(*page.look.chip)
            cr.fill_preserve()
            cr.save()
            cr.clip()
            if len(row) > 1:
                step = wide / 59
                cr.move_to(x + wide - (len(row) - 1) * step, y + tall)
                for index, value in enumerate(row):
                    cr.line_to(x + wide - (len(row) - 1 - index) * step, y + tall - 2 - (tall - 6) * value / 100)
                cr.line_to(x + wide, y + tall)
                cr.close_path()
                cr.set_source_rgba(*page.look.light, .3)
                cr.fill_preserve()
                cr.set_source_rgb(*page.look.light)
                cr.set_line_width(1.2)
                cr.stroke()
            cr.restore()
            small = " E" if n in page.sampler.cpu.efficient else ""
            text(cr, f"{n}{small}", x + 8, y + 13, 12, page.look.on_chip_muted, CONDENSED)
            if row:
                text(cr, f"{row[-1]:.0f}%", x + wide - 8, y + 13, 13, page.look.on_chip, CONDENSED, 1)


class Performance(Page):
    def __init__(self, app):
        super().__init__(app, _("performance"))
        self._rows, self._chosen, self._facts, self._split = {}, "cpu", {}, False
        self._list = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=6)
        self._side = scrolled(self._list)
        self._detail, self._body = box(14), box(18, True)
        self._body.pack_start(self._side, False, False, 0)
        self._body.pack_start(self._detail, True, True, 0)
        self.pack_start(self._body, True, True, 0)
        self._across = None
        self.connect("size-allocate", lambda _w, area: self._fit(area.width))
        self._turn(False)
        self._keys = ()

    def _fit(self, width):
        if (width >= 640) != self._across:
            GLib.idle_add(lambda: self._turn(width >= 640) or False)

    def _turn(self, across):
        """In a narrow window the list goes above the chart, and slides sideways."""
        wide, tall = Gtk.Orientation.HORIZONTAL, Gtk.Orientation.VERTICAL
        self._across = across
        self._body.set_orientation(wide if across else tall)
        self._list.set_orientation(tall if across else wide)
        policy = Gtk.PolicyType
        self._side.set_policy(policy.NEVER if across else policy.AUTOMATIC, policy.AUTOMATIC if across else policy.NEVER)
        self._side.set_size_request(218 if across else -1, -1)

    def _things(self, now):
        """(key, title, series, what the chart has at the top)."""
        found = [("cpu", _("processor"), ["cpu"], 100), ("memory", _("memory"), ["memory"], 100)]
        found += [(f"gpu.{one['card']}", one["name"] or _("graphics"), [f"gpu.{one['card']}"], 100) for one in now["graphics"]]
        found += [(f"disk.{one['name']}", one["model"], [f"disk.{one['name']}"], 100) for one in now["disks"]]
        found += [(f"net.{one['name']}", one["name"], [f"net.{one['name']}.received", f"net.{one['name']}.sent"], None) for one in now["network"]]
        return found + ([("battery", _("battery"), ["battery"], None)] if now["battery"] else [])

    def open(self, key):
        self._chosen = key
        self._keys = ()
        self.heard(self.sampler.now)

    def heard(self, now):
        things = self._things(now)
        if tuple(one[0] for one in things) != self._keys:
            self._build(things)
        for key, line in self._rows.items():
            line.set_text(self._short(key, now))
        self._tell(now)
        self._list.queue_draw()
        self._detail.queue_draw()

    def _build(self, things):
        self._keys = tuple(one[0] for one in things)
        if self._chosen not in self._keys:
            self._chosen = "cpu"
        for child in self._list.get_children():
            self._list.remove(child)
        self._rows, group = {}, None
        for key, title, series, top in things:
            row = Gtk.RadioButton.new_from_widget(group)
            group = group or row
            row.set_mode(False)
            row.get_style_context().add_class("row")
            chart = Chart(self, series, top, small=True)
            chart.set_size_request(58, 36)
            name, line = label(title), label("", "small")
            name.set_ellipsize(Pango.EllipsizeMode.END)
            name.set_max_width_chars(14)
            row.add(box(11, True, chart, box(1, False, name, line)))
            row.set_active(key == self._chosen)
            row.connect("toggled", lambda one, k=key: one.get_active() and k != self._chosen and self._pick(k))
            self._list.pack_start(row, False, False, 0)
            self._rows[key] = line
        self._list.show_all()
        self._fill(next(one for one in things if one[0] == self._chosen))

    def _pick(self, key):
        self._chosen = key
        self._fill(next(one for one in self._things(self.sampler.now) if one[0] == key))
        self.heard(self.sampler.now)

    def _fill(self, thing):
        key, title, series, top = thing
        for child in self._detail.get_children():
            self._detail.remove(child)
        name = label(self.sampler.cpu.full_name or title if key == "cpu" else title, "heading")
        name.set_ellipsize(Pango.EllipsizeMode.END)
        head = box(10, True)
        head.pack_start(name, True, True, 0)
        if key == "cpu" and self.sampler.cpu.threads > 1:
            each = button(_("each_thread"), None, kind=Gtk.ToggleButton)
            each.set_active(self._split)
            each.connect("toggled", lambda one: (setattr(self, "_split", one.get_active()), self._pick("cpu")))
            head.pack_end(each, False, False, 0)
        self._detail.pack_start(head, False, False, 0)
        unit = {"net": lambda value: f"{size(value)}/s", "battery": lambda value: f"{number(value, 0)} W"}.get(key.split(".")[0], lambda value: f"{value:.0f}%")
        chart = Threads(self) if key == "cpu" and self._split else Chart(self, series, top, unit)
        chart.set_size_request(200, 190)
        self._detail.pack_start(chart, True, True, 0)
        self._grid = Gtk.FlowBox(selection_mode=Gtk.SelectionMode.NONE, column_spacing=26, row_spacing=12, max_children_per_line=6, min_children_per_line=2, homogeneous=True)
        self._facts = {}
        self._detail.pack_start(self._grid, False, False, 0)
        self._detail.show_all()

    def _short(self, key, now):
        kind, _dot, name = key.partition(".")
        one = {"gpu": ("graphics", "card"), "disk": ("disks", "name"), "net": ("network", "name")}.get(kind)
        one = next((each for each in now[one[0]] if each[one[1]] == name), None) if one else None
        warm = self.app.config["fahrenheit"]
        if kind == "cpu":
            return "  ".join(part for part in (f"{now['cpu']['load']:.0f}%", degrees(now["cpu"]["temperature"], warm)) if part)
        if kind == "memory":
            return f"{now['memory']['load']:.0f}%  {size(now['memory']['used'])}"
        if kind == "battery":
            return f"{now['battery']['level']}%" if now["battery"] else ""
        if not one:
            return ""
        if kind == "gpu":
            return _(one["state"]) if one["state"] != "awake" else "  ".join(part for part in (f"{one['load']:.0f}%" if one["load"] is not None else "", degrees(one["temperature"], warm)) if part)
        return f"{one['load']:.0f}%" if kind == "disk" else f"↓ {size(one['received'])}/s"

    def _tell(self, now):
        kind, _dot, name = self._chosen.partition(".")
        warm, cpu, facts = self.app.config["fahrenheit"], self.sampler.cpu, []
        if kind == "cpu":
            one, how = now["cpu"], cpu.governor()
            facts = [("load", f"{one['load']:.0f}%"), ("temperature", degrees(one["temperature"], warm)), ("clock", f"{number(one['clock'], 2)} GHz" if one["clock"] else ""), ("top_clock", f"{number(cpu.top_clock, 2)} GHz" if cpu.top_clock else ""),
                     ("cores", f"{cpu.cores} / {cpu.threads}"), ("average", "  ".join(number(float(part), 2) for part in one["average"])), ("governor", how["governor"]), ("preference", how["preference"].replace("_", " ")), ("driver", how["driver"])]
        elif kind == "memory":
            one = now["memory"]
            facts = [("used", size(one["used"])), ("free", size(one["total"] - one["used"])), ("total", size(one["total"])), ("cached", size(one["cached"])), ("swap", f"{size(one['swap_used'])} / {size(one['swap'], 0)}" if one["swap"] else "")]
        elif kind == "battery" and now["battery"]:
            one = now["battery"]
            hours = f"{int(one['hours'])} h {int(one['hours'] % 1 * 60):02d} min" if one["hours"] and one["hours"] < 48 else ""
            facts = [("level", f"{one['level']}%"), ("power", f"{number(one['watts'], 1)} W" if one["watts"] is not None else ""), ("time_to_empty" if one["state"] == "discharging" else "time_to_full", hours), ("health", f"{one['health']:.0f}%" if one["health"] else ""),
                     ("cycles", str(one["cycles"] or "")), ("capacity", f"{number(one['capacity'], 1)} Wh" if one["capacity"] else ""), ("when_new", f"{number(one['design'], 1)} Wh" if one["design"] else ""), ("charge_limit", f"{one['limit']}%" if one["limit"] and one["limit"] < 100 else "")]
        elif kind == "gpu":
            one = next((each for each in now["graphics"] if each["card"] == name), None)
            if one and one["state"] != "awake":
                facts = [("state", _(one["state"]))]
            elif one:
                facts = [("load", f"{one['load']:.0f}%" if one["load"] is not None else ""), ("temperature", degrees(one["temperature"], warm)), ("video_memory", f"{size(one['memory_used'])} / {size(one['memory'], 0)}" if one["memory"] else ""), ("clock", f"{number(one['clock'], 2)} GHz" if one["clock"] else ""),
                         ("power", f"{number(one['watts'], 0)} W" + (f" / {one['limit']:.0f} W" if one["limit"] else "") if one["watts"] else ""), ("fan", f"{one['fan']}%" if one["fan"] else ""), ("driver", one["driver"])]
        elif kind == "disk":
            one = next((each for each in now["disks"] if each["name"] == name), None)
            if one:
                facts = [("active", f"{one['load']:.0f}%"), ("reading", f"{size(one['read'])}/s"), ("writing", f"{size(one['write'])}/s"), ("temperature", degrees(one["temperature"], warm)), ("used", f"{size(one['used'])} / {size(one['room'])}" if one["room"] else ""), ("capacity", disk_size(one["size"])), ("kind", {"nvme": "NVMe", "hdd": "HDD", "ssd": "SSD", "usb": "USB", "flash": "Flash"}[one["kind"]])]
        elif kind == "net":
            one = next((each for each in now["network"] if each["name"] == name), None)
            if one:
                facts = [("received", f"{size(one['received'])}/s"), ("sent", f"{size(one['sent'])}/s"), ("total_received", size(one["total_down"])), ("total_sent", size(one["total_up"])), ("link", f"{one['speed']} Mb/s" if one["speed"] else "")]
        facts = [(key, value) for key, value in facts if value]
        if [key for key, _value in facts] != list(self._facts):
            for child in self._grid.get_children():
                self._grid.remove(child)
            self._facts = {}
            for key, _value in facts:
                self._facts[key] = label("", "number")
                self._facts[key].set_ellipsize(Pango.EllipsizeMode.END)
                self._grid.add(box(0, False, label(_(key), "soft", "small"), self._facts[key]))
            self._grid.show_all()
        for key, value in facts:
            self._facts[key].set_text(value)


# ---- processes ---------------------------------------------------------------


class Processes(Page):
    NAME, LOAD, MEMORY, USER, PID, LOAD_TEXT, MEMORY_TEXT, COMMAND = range(8)

    def __init__(self, app):
        super().__init__(app, _("processes"))
        self._all, self._iters, self._asked = {}, {}, None
        self._find = Gtk.SearchEntry(placeholder_text=_("search"), width_chars=12)
        self._find.connect("search-changed", lambda *_a: self._rows.refilter())
        self._mine = button(_("only_mine"), None, kind=Gtk.ToggleButton)
        self._mine.connect("toggled", lambda *_a: self._rows.refilter())
        self.top.pack_end(self._find, False, False, 0)
        self.top.pack_end(self._mine, False, False, 0)
        self._store = Gtk.ListStore(str, float, GObject.TYPE_INT64, str, int, str, str, str)
        self._rows = self._store.filter_new()
        self._rows.set_visible_func(self._visible)
        self._sorted = Gtk.TreeModelSort(model=self._rows)
        self._sorted.set_sort_column_id(self.LOAD, Gtk.SortType.DESCENDING)
        self._view = Gtk.TreeView(model=self._sorted, enable_search=False, tooltip_column=self.COMMAND)
        for title, shown, order, wide, right in ((_("name"), self.NAME, self.NAME, 150, False), (_("processor"), self.LOAD_TEXT, self.LOAD, 116, True), (_("memory"), self.MEMORY_TEXT, self.MEMORY, 100, True), (_("user"), self.USER, self.USER, 120, False), ("PID", self.PID, self.PID, 84, True)):
            cell = Gtk.CellRendererText(xalign=1.0 if right else 0.0, ypad=6, xpad=8, ellipsize=Pango.EllipsizeMode.END)
            column = Gtk.TreeViewColumn(title, cell, text=shown)
            column.set_sort_column_id(order)
            column.set_sizing(Gtk.TreeViewColumnSizing.FIXED)
            column.set_fixed_width(wide)
            column.set_expand(shown == self.NAME)
            column.set_alignment(1.0 if right else 0.0)
            self._view.append_column(column)
        self._view.get_selection().connect("changed", lambda *_a: self._selected())
        around = Gtk.ScrolledWindow(kinetic_scrolling=True)
        around.add(self._view)
        self.pack_start(around, True, True, 0)
        self._count, self._end, self._force = label("", "soft"), button(_("end"), lambda: self._stop(False)), button(_("force"), lambda: self._stop(True))
        foot = box(10, True)
        foot.pack_start(self._count, True, True, 0)
        foot.pack_end(self._end, False, False, 0)
        foot.pack_end(self._force, False, False, 0)
        self.pack_start(foot, False, False, 0)
        self._selected()

    def shown(self):
        self.sampler.wanted = True

    def hidden(self):
        self.sampler.wanted = False

    def _visible(self, store, row, _data):
        wanted = self._find.get_text().lower()
        one = self._all.get(store[row][self.PID])
        return bool(one) and (not self._mine.get_active() or one["mine"]) and (wanted in one["name"].lower() or wanted in one["command"].lower() or wanted == str(one["pid"]))

    def heard(self, now):
        if "processes" not in now:
            return
        self._all = {one["pid"]: one for one in now["processes"]}
        for pid in [pid for pid in self._iters if pid not in self._all]:
            self._store.remove(self._iters.pop(pid))
        for pid, one in self._all.items():
            row = [one["name"], round(one["load"], 1), one["memory"], one["user"], pid, f"{number(one['load'], 1)}%" if one["load"] >= .05 else "", size(one["memory"]), GLib.markup_escape_text(one["command"][:300])]
            if pid not in self._iters:
                self._iters[pid] = self._store.append(row)
            elif list(self._store[self._iters[pid]]) != row:
                self._store[self._iters[pid]] = row
        self._say(_("running").format(len(self._all)))
        self._selected()

    def _say(self, words):
        if not self._asked:
            self._count.set_text(words)

    def _chosen(self):
        model, row = self._view.get_selection().get_selected()
        return self._all.get(model[row][self.PID]) if row else None

    def _selected(self):
        one = self._chosen()
        for each in (self._end, self._force):
            each.set_sensitive(bool(one and one["mine"]))

    def _stop(self, force):
        one = self._chosen()
        if one:
            worked = self.sampler.processes.stop(one, force)
            self._asked = None
            self._say(_("asked_to_end" if worked else "could_not_end").format(one["name"]))
            self._asked = GLib.timeout_add(4000, lambda: setattr(self, "_asked", None) or False)


# ---- sensors -----------------------------------------------------------------


class Span(Gtk.DrawingArea):
    """Where a reading is, between the lowest and the highest since the program is open."""

    def __init__(self, page):
        super().__init__()
        self.page, self.one = page, None
        self.set_size_request(130, 22)
        self.connect("draw", self._draw)

    def _draw(self, _widget, cr):
        one, look, width, middle = self.one, self.page.look, self.get_allocated_width(), self.get_allocated_height() / 2
        if not one:
            return
        if one["kind"] == "temperature":
            bottom, top = 20, max(100, one["high"])
        else:
            bottom, top = 0, max(one["high"] * 1.15, .001)

        def place(value):
            return 4 + (width - 8) * min(1, max(0, (value - bottom) / (top - bottom)))
        rounded(cr, 0, middle - 2, width, 4, 2)
        cr.set_source_rgb(*mix(look.board, look.silk, .12))
        cr.fill()
        color = look.heat(one["value"]) if one["kind"] == "temperature" else look.light
        rounded(cr, place(one["low"]) - 2, middle - 2, max(4, place(one["high"]) - place(one["low"]) + 4), 4, 2)
        cr.set_source_rgba(*color, .4)
        cr.fill()
        cr.arc(place(one["value"]), middle, 5.5, 0, 7)
        cr.set_source_rgb(*color)
        cr.fill()


class Sensors(Page):
    def __init__(self, app):
        super().__init__(app, _("sensors"))
        self._flow = Gtk.FlowBox(selection_mode=Gtk.SelectionMode.NONE, column_spacing=16, row_spacing=16, max_children_per_line=3, valign=Gtk.Align.START, homogeneous=False)
        self._rows, self._names = [], None
        self._none = label(_("no_sensors"), "soft", wrap=True)
        self._none.set_no_show_all(True)
        self.pack_start(self._none, False, False, 0)
        self.pack_start(scrolled(self._flow), True, True, 0)
        note = label(_("since_open"), "soft", "small", align=1.0)
        note.set_ellipsize(Pango.EllipsizeMode.END)
        self.top.pack_end(note, True, True, 0)

    def heard(self, now):
        chips = now["sensors"]
        names = [(chip["chip"], len(chip["sensors"])) for chip in chips]
        if names != self._names:
            self._names = names
            for child in self._flow.get_children():
                self._flow.remove(child)
            self._rows = []
            for chip in chips:
                grid = Gtk.Grid(column_spacing=14, row_spacing=7)
                for n, one in enumerate(chip["sensors"]):
                    name, value, span = label(self._name(one)), label("", "number", align=1.0), Span(self)
                    name.set_ellipsize(Pango.EllipsizeMode.END)
                    name.set_hexpand(True)
                    name.set_width_chars(13)
                    value.set_width_chars(9)
                    for column, widget in enumerate((name, span, value)):
                        grid.attach(widget, column, n, 1, 1)
                    self._rows.append((value, span))
                part = _({"cpu": "processor", "gpu": "graphics", "disk": "disk", "board": "motherboard", "wifi": "wifi", "battery": "battery"}.get(chip["part"], "other"))
                self._flow.add(card(box(10, True, label(part, "heading"), label(chip["chip"], "soft", "small")), grid))
            self._flow.show_all()
            self._none.set_visible(not chips)
        every = [one for chip in chips for one in chip["sensors"]]
        for one, (value, span) in zip(every, self._rows):
            value.set_text(self._value(one, self.app.config["fahrenheit"]))
            span.one = one
            span.queue_draw()

    @staticmethod
    def _name(one):
        if one["kind"] == "fan":
            return fan_name(one["label"] or f"#{one['number']}")
        return one["label"] or f"{_(one['kind'])} {one['number']}"

    @staticmethod
    def _value(one, fahrenheit):
        value = one["value"]
        return {"temperature": lambda: degrees(value, fahrenheit), "fan": lambda: f"{value:.0f} rpm", "power": lambda: f"{number(value, 1)} W", "voltage": lambda: f"{number(value, 2)} V", "current": lambda: f"{number(value, 2)} A"}[one["kind"]]()


# ---- controls ----------------------------------------------------------------


class Controls(Page):
    def __init__(self, app, controls):
        super().__init__(app, _("controls"))
        self.controls, self._fresh, self._quiet = controls, [], False
        column = box(16)
        for one in controls:
            column.pack_start(getattr(self, "_" + one.kind)(one), False, False, 0)
        words = [_("controls_none")] if not controls else []
        if self.sampler.machine.maker == "ASUS":
            words.append(_("controls_asus"))
        elif self.sampler.machine.virtual:
            words.append(_("controls_virtual"))
        column.pack_start(card(label(_("controls_more"), "heading"), *(label(one, "soft", wrap=True) for one in [*words, _("controls_next")])), False, False, 0)
        self.pack_start(scrolled(column), True, True, 0)

    def shown(self):
        self.refresh()

    def refresh(self):
        """Somebody may have changed it elsewhere: the desktop, a key, another program."""
        self._quiet = True
        for action in self._fresh:
            action()
        self._quiet = False

    def _set(self, one, value, said):
        if self._quiet:
            return

        def work():
            said.set_text("" if one.set(value) else _("did_not_take"))
            self.refresh()
            return False
        GLib.idle_add(work)

    def _choice(self, one):
        group, row, said, buttons = None, box(8, True), hint(), {}
        for option in one.options:
            each = Gtk.RadioButton.new_with_label_from_widget(group, _(option))
            group = group or each
            each.set_mode(False)
            each.get_style_context().add_class("plain")
            each.connect("toggled", lambda button, o=option: button.get_active() and self._set(one, o, said))
            row.pack_start(each, True, True, 0)
            buttons[option] = each
        note = label("", "soft", wrap=True)

        def fresh():
            value = one.value
            if value in buttons:
                buttons[value].set_active(True)
            note.set_text(_(value + "_note") if value in buttons else "")
            if one.note:
                said.set_text(_("holding_back").format(one.note))
        self._fresh.append(fresh)
        return card(label(_("profile"), "heading"), row, note, said, spacing=12)

    def _switch(self, one):
        switch, said = Gtk.Switch(valign=Gtk.Align.CENTER), hint()
        switch.connect("notify::active", lambda *_a: self._set(one, switch.get_active(), said))
        self._fresh.append(lambda: switch.set_active(one.value))
        head = box(12, True)
        head.pack_start(label(_("charge_limit"), "heading"), True, True, 0)
        head.pack_end(switch, False, False, 0)
        return card(head, label(_("charge_note").format(one.limit) if one.limit else _("charge_note_plain"), "soft", wrap=True), said)

    def _range(self, one):
        steps = one.top <= 10
        scale = Gtk.Scale.new_with_range(Gtk.Orientation.HORIZONTAL, 0, one.top, 1 if steps else max(1, one.top / 100))
        scale.set_draw_value(False)
        said, shown, waiting = hint(), label("", "number", align=1.0), [0]

        def moved(*_a):
            shown.set_text(f"{100 * scale.get_value() / one.top:.0f}%")
            if not self._quiet:  # once the finger rests
                if waiting[0]:
                    GLib.source_remove(waiting[0])
                waiting[0] = GLib.timeout_add(120, lambda: waiting.__setitem__(0, 0) or self._set(one, round(scale.get_value()), said) or False)
        scale.connect("value-changed", moved)
        self._fresh.append(lambda: (scale.set_value(one.value), moved()))
        head = box(12, True)
        head.pack_start(label(_(one.id + "_light"), "heading"), True, True, 0)
        head.pack_end(shown, False, False, 0)
        return card(head, scale, said)


# ---- the computer ------------------------------------------------------------


class Computer(Page):
    def __init__(self, app):
        super().__init__(app, _("computer"))
        self._grid = Gtk.Grid(column_spacing=28, row_spacing=11)
        self._lines = []
        copy = button(_("copy"), self._copy)
        self._copied = label("", "soft")
        self.top.pack_end(copy, False, False, 0)
        self.top.pack_end(self._copied, False, False, 0)
        name = label(self.sampler.machine.name or _("computer"), "value", select=True)
        name.set_ellipsize(Pango.EllipsizeMode.END)
        self.pack_start(scrolled(card(name, self._grid, spacing=18)), True, True, 0)

    def facts(self, now):
        machine, cpu, system = self.sampler.machine, self.sampler.cpu, self.sampler.machine.system()
        up = int(system["up"])
        found = [("kind", _("virtual" if machine.virtual else machine.kind)), ("motherboard", machine.board), ("BIOS", machine.bios), ("processor", cpu.full_name), ("cores", _("cores_and_threads").format(cpu.cores, cpu.threads)), ("memory", size(now["memory"]["total"]))]
        found += [("graphics", one["name"]) for one in now["graphics"]]
        found += [("disk", f"{one['model']}  {disk_size(one['size'])}") for one in now["disks"]]
        if now["battery"]:
            one = now["battery"]
            found.append(("battery", "  ".join(part for part in (one["name"], f"{number(one['capacity'], 1)} Wh" if one["capacity"] else "", _("health_of").format(f"{one['health']:.0f}%") if one["health"] else "") if part)))
        monitors = [("" if one.get_model() in (None, "Unknown") else one.get_model(), one.get_geometry(), one.get_refresh_rate(), one.get_scale_factor()) for one in (self.get_display().get_monitor(n) for n in range(self.get_display().get_n_monitors()))]
        found += [("screen", f"{model}  {area.width * scale} × {area.height * scale}" + (f"  {rate / 1000:.0f} Hz" if rate else "")) for model, area, rate, scale in monitors]
        found += [("system", system["system"]), ("kernel", f"{system['kernel']}  {system['architecture']}"), ("environment", "  ".join(one for one in (system["desktop"], system["session"]) if one)), ("running_for", _("days_hours").format(up // 86400, up % 86400 // 3600, up % 3600 // 60).removeprefix("0 d "))]
        return [(one if one == "BIOS" else _(one), value.strip()) for one, value in found if value.strip()]

    def shown(self):
        self._copied.set_text("")
        for child in self._grid.get_children():
            self._grid.remove(child)
        self._lines = self.facts(self.sampler.now)
        for n, (name, value) in enumerate(self._lines):
            again = n and self._lines[n - 1][0] == name
            self._grid.attach(label("" if again else name, "soft"), 0, n, 1, 1)
            self._grid.attach(label(value, wrap=True, select=True), 1, n, 1, 1)
        self._grid.show_all()

    def _copy(self):
        Gtk.Clipboard.get(Gdk.SELECTION_CLIPBOARD).set_text("\n".join([self.sampler.machine.name, *(f"{name}: {value}" for name, value in self._lines)]), -1)
        self._copied.set_text(_("copied"))


# ---- settings ----------------------------------------------------------------


class Swatch(Gtk.RadioButton):
    """A round sample: a color, or a little board with its light."""

    def __init__(self, page, colors, words, group=None):
        super().__init__()
        if group:
            self.join_group(group)
        self.page, self.colors = page, colors
        self.set_mode(False)
        self.get_style_context().add_class("swatch")
        self.set_tooltip_text(words)
        self.get_accessible().set_name(words)
        area = Gtk.DrawingArea()
        area.set_size_request(40, 40)
        area.connect("draw", self._draw)
        self.add(area)

    def _draw(self, area, cr):
        middle, look = area.get_allocated_width() / 2, self.page.look
        cr.arc(middle, middle, 16, 0, 7)
        cr.set_source_rgb(*self.colors[0])
        cr.fill()
        if len(self.colors) > 1:
            cr.set_line_width(3)
            cr.set_source_rgb(*self.colors[1])
            cr.move_to(middle - 8, middle + 6)
            cr.line_to(middle - 2, middle)
            cr.line_to(middle + 9, middle)
            cr.stroke()
        if self.get_active():
            cr.arc(middle, middle, 18.5, 0, 7)
            cr.set_line_width(2)
            cr.set_source_rgb(*look.silk)
            cr.stroke()


class Settings(Page):
    def __init__(self, app):
        super().__init__(app, _("settings"))
        config, column = app.config, box(16)
        masks, group = [], None
        auto = button(_("auto_color"), None, kind=Gtk.RadioButton)
        auto.set_mode(False)
        auto.set_active(config["mask"] == "auto")
        for name, colors in MASKS.items():
            one = Swatch(self, (rgb(colors[0]), rgb(colors[5])), _("mask_" + name), group or auto)
            group = group or one
            one.set_active(config["mask"] == name)
            one.connect("toggled", lambda button, n=name: button.get_active() and app.restyle(mask=n))
            masks.append(one)
        auto.connect("toggled", lambda one: one.get_active() and app.restyle(mask="auto"))
        lights, first = [], None
        same = button(_("same_light"), None, kind=Gtk.RadioButton)
        same.set_mode(False)
        same.set_active(not config["light"])
        for color in LIGHTS:
            one = Swatch(self, (rgb(color),), color, first or same)
            first = first or one
            one.set_active(config["light"] == color)
            one.connect("toggled", lambda button, c=color: button.get_active() and app.restyle(light=c))
            lights.append(one)
        same.connect("toggled", lambda one: one.get_active() and app.restyle(light=""))
        own = Gtk.ColorButton(title=_("light"))
        own.set_rgba(Gdk.RGBA(*app.look.light, 1))
        own.connect("color-set", lambda one: app.restyle(light=hexed((one.get_rgba().red, one.get_rgba().green, one.get_rgba().blue))))
        column.pack_start(card(label(_("board_color"), "heading"), label(_("board_color_note"), "soft", wrap=True), self._colors(auto, masks), label(_("light"), "heading"), self._colors(same, lights, own), spacing=12), False, False, 0)
        paces, kind = box(8, True), None
        for pace in (.5, 1.0, 2.0, 5.0):
            one = Gtk.RadioButton.new_with_label_from_widget(kind, f"{number(pace, 1 if pace < 1 else 0)} s")
            kind = kind or one
            one.set_mode(False)
            one.get_style_context().add_class("plain")
            one.set_active(config["every"] == pace)
            one.connect("toggled", lambda button, p=pace: button.get_active() and app.pace(p))
            paces.pack_start(one, False, False, 0)
        self._cost = label("", "soft", wrap=True)
        column.pack_start(card(label(_("readings"), "heading"), self._line(_("every"), paces), self._line(_("fahrenheit"), self._switch("fahrenheit")), self._line(_("motion"), self._switch("motion")), self._cost, spacing=12), False, False, 0)
        self._news, self._bar, self._now = label("", "soft", wrap=True), Gtk.ProgressBar(), button(_("look_now"), self._update)
        self._bar.set_no_show_all(True)
        column.pack_start(card(label(_("updates"), "heading"), self._line(_("updates_on"), self._switch("updates")), box(12, True, self._now, self._news), self._bar, spacing=12), False, False, 0)
        links = Gtk.FlowBox(selection_mode=Gtk.SelectionMode.NONE, column_spacing=8, row_spacing=8, max_children_per_line=3, halign=Gtk.Align.START)
        for words, address in (("website", WEBSITE), ("code", CODE), ("report", CODE + "/issues/new/choose")):
            links.add(button(_(words), lambda a=address: app.open_link(a)))
        column.pack_start(card(label(f"TuxVolt {__version__}", "heading"), label(_("about"), wrap=True), label(_("independent"), "soft", wrap=True), label(_("no_warranty"), "soft", wrap=True), links, spacing=12), False, False, 0)
        self.pack_start(scrolled(column), True, True, 0)
        app.updater.watch = self.updating
        self.updating()

    @staticmethod
    def _colors(widget, swatches, *more):
        """The button that follows the computer, and below it the samples, in as many lines as they need."""
        flow = Gtk.FlowBox(selection_mode=Gtk.SelectionMode.NONE, min_children_per_line=5, max_children_per_line=12, halign=Gtk.Align.START)
        for one in swatches:
            flow.add(one)
        return box(8, False, box(10, True, widget, *more), flow)

    def _line(self, words, widget):
        line = box(12, True)
        line.pack_start(label(words, wrap=True), True, True, 0)
        line.pack_end(widget, False, False, 0)
        return line

    def _switch(self, key):
        switch = Gtk.Switch(active=self.app.config[key], valign=Gtk.Align.CENTER)
        switch.connect("notify::active", lambda *_a: self.app.config.change(**{key: switch.get_active()}))
        return switch

    def heard(self, now):
        if self.sampler.cost:
            self._cost.set_text(_("own_cost").format(f"{number(self.sampler.cost, 1)}%"))

    def _update(self):
        updater = self.app.updater
        updater.install() if updater.state == "ready" else updater.look(asked=True)

    def updating(self):
        updater = self.app.updater
        state, part = updater.state, updater.progress
        busy = state in ("looking", "downloading", "installing")
        self._now.set_label(_("install") if state == "ready" else _("look_now"))
        self._now.set_sensitive(not busy)
        words = {None: "", "other": _("updates_other")}.get(state, _("update_" + str(state)).format(updater.version or __version__) if state else "")
        self._news.set_text(words + (f" {100 * part:.0f}%" if part is not None and busy else ""))
        self._bar.set_visible(busy)
        if busy:
            self._bar.set_fraction(part) if part is not None else self._bar.pulse()
            if part is None:
                GLib.timeout_add(120, lambda: self.updating() or False)


def link(address):
    """Opens a page in the browser of the person."""
    try:
        subprocess.Popen(["xdg-open", address], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True, env=os.environ)
    except OSError:
        pass
