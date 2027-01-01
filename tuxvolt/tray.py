"""The icon in the notification area: a touch opens the window, and the right button opens a short menu. It is a small
process of its own (NAME --tray), so that the window does not stay in memory. It lives while its file is in autostart.

StatusNotifierItem is what Plasma, Xfce, Cinnamon, MATE, LXQt, Budgie and waybar read, and GNOME with the AppIndicator
extension. It is only D-Bus, so there is no library to install."""
import os
import shutil
import sys

from gi.repository import Gio, GLib

from . import APP_ID

FOLDER = os.path.dirname(os.path.realpath(__file__))  # the drawing lives with the program: an update of a copy in the home folder brings only this folder
ICON = "tuxvolttray-symbolic"  # a name of its own: after io.github... the desktop would take the colorful icon of the menu
ITEM, MENU = "/StatusNotifierItem", "/StatusNotifierItem/Menu"
NAME, TITLE, AGENT = __package__, APP_ID.rpartition(".")[2], APP_ID + ".Tray"
WATCHER = "org.kde.StatusNotifierWatcher"
XML = """<node>
<interface name="org.kde.StatusNotifierItem">
  <property name="Category" type="s" access="read"/><property name="Id" type="s" access="read"/>
  <property name="Title" type="s" access="read"/><property name="Status" type="s" access="read"/>
  <property name="IconName" type="s" access="read"/><property name="IconThemePath" type="s" access="read"/>
  <property name="ToolTip" type="(sa(iiay)ss)" access="read"/>
  <property name="ItemIsMenu" type="b" access="read"/><property name="Menu" type="o" access="read"/>
  <method name="ProvideXdgActivationToken"><arg type="s" direction="in"/></method>
  <method name="Activate"><arg type="i" direction="in"/><arg type="i" direction="in"/></method>
  <method name="SecondaryActivate"><arg type="i" direction="in"/><arg type="i" direction="in"/></method>
  <method name="ContextMenu"><arg type="i" direction="in"/><arg type="i" direction="in"/></method>
  <method name="Scroll"><arg type="i" direction="in"/><arg type="s" direction="in"/></method>
</interface>
<interface name="com.canonical.dbusmenu">
  <property name="Version" type="u" access="read"/><property name="Status" type="s" access="read"/>
  <property name="TextDirection" type="s" access="read"/><property name="IconThemePath" type="as" access="read"/>
  <method name="GetLayout"><arg type="i" direction="in"/><arg type="i" direction="in"/><arg type="as" direction="in"/><arg type="u" direction="out"/><arg type="(ia{sv}av)" direction="out"/></method>
  <method name="GetGroupProperties"><arg type="ai" direction="in"/><arg type="as" direction="in"/><arg type="a(ia{sv})" direction="out"/></method>
  <method name="GetProperty"><arg type="i" direction="in"/><arg type="s" direction="in"/><arg type="v" direction="out"/></method>
  <method name="Event"><arg type="i" direction="in"/><arg type="s" direction="in"/><arg type="v" direction="in"/><arg type="u" direction="in"/></method>
  <method name="EventGroup"><arg type="a(isvu)" direction="in"/><arg type="ai" direction="out"/></method>
  <method name="AboutToShow"><arg type="i" direction="in"/><arg type="b" direction="out"/></method>
  <method name="AboutToShowGroup"><arg type="ai" direction="in"/><arg type="ai" direction="out"/><arg type="ai" direction="out"/></method>
  <signal name="LayoutUpdated"><arg type="u"/><arg type="i"/></signal>
</interface></node>"""


class Tray:
    """`touched` answers a touch. `entries()` gives the menu: (text, action, chosen), with chosen None for a plain entry, and None for a line."""

    def __init__(self, touched, entries):
        self._touched, self._entries, self._bus, self._watch, self._revision, self._shape, self._first = touched, entries, None, 0, 0, None, 0
        self.token = ""  # with it the window may come to the front

    def start(self):
        if self._bus:
            return
        try:  # a connection of its own: the panel takes the icon away only when the name behind it leaves the bus
            self._bus = Gio.DBusConnection.new_for_address_sync(Gio.dbus_address_get_for_bus_sync(Gio.BusType.SESSION, None),
                                                                Gio.DBusConnectionFlags.AUTHENTICATION_CLIENT | Gio.DBusConnectionFlags.MESSAGE_BUS_CONNECTION, None, None)
        except GLib.Error:
            return
        self._bus.set_exit_on_close(False)
        for path, interface in zip((ITEM, MENU), Gio.DBusNodeInfo.new_for_xml(XML).interfaces):
            self._bus.register_object(path, interface, self._called, self._property, None)
        # also when the panel starts later, or starts again
        self._watch = Gio.bus_watch_name_on_connection(self._bus, WATCHER, Gio.BusNameWatcherFlags.NONE, self._introduce, None)

    def stop(self):
        if self._bus:
            Gio.bus_unwatch_name(self._watch)
            self._bus.close_sync(None)
            self._bus = None

    def _introduce(self, *_arguments):
        self._bus.call(WATCHER, "/StatusNotifierWatcher", WATCHER, "RegisterStatusNotifierItem", GLib.Variant("(s)", (self._bus.get_unique_name(),)),
                       None, Gio.DBusCallFlags.NONE, -1, None, None)

    def _property(self, _bus, _sender, _path, interface, name):
        if interface == "com.canonical.dbusmenu":
            return {"Version": GLib.Variant("u", 3), "Status": GLib.Variant("s", "normal"), "TextDirection": GLib.Variant("s", "ltr"), "IconThemePath": GLib.Variant("as", [])}[name]
        return {"Category": GLib.Variant("s", "Hardware"), "Id": GLib.Variant("s", NAME), "Title": GLib.Variant("s", TITLE), "Status": GLib.Variant("s", "Active"),
                "IconName": GLib.Variant("s", ICON), "IconThemePath": GLib.Variant("s", FOLDER), "ToolTip": GLib.Variant("(sa(iiay)ss)", ("", [], TITLE, "")),
                "ItemIsMenu": GLib.Variant("b", False), "Menu": GLib.Variant("o", MENU)}[name]

    # ---- the menu ----------------------------------------------------------

    def properties(self, number):
        """Entry 0 is the menu itself; the others follow the order of `entries()`."""
        if number == 0:
            return {"children-display": GLib.Variant("s", "submenu")}
        entry = self._entries()[number - self._first - 1]
        if entry is None:
            return {"type": GLib.Variant("s", "separator")}
        text, _action, chosen = entry
        found = {"label": GLib.Variant("s", text.replace("_", "__"))}
        if chosen is not None:
            found.update({"toggle-type": GLib.Variant("s", "radio"), "toggle-state": GLib.Variant("i", int(chosen))})
        return found

    def _numbers(self):
        """New numbers when the entries are others: panels keep what they knew of a number, a line stays a line."""
        shape = [one and one[0] for one in self._entries()]
        if self._shape not in (None, shape):
            self._first += 100
        self._shape = shape
        return [0, *range(self._first + 1, self._first + len(shape) + 1)]

    def _layout(self, number):
        children = [GLib.Variant("(ia{sv}av)", (one, self.properties(one), [])) for one in self._numbers()[1:]] if number == 0 else []
        return (number, self.properties(number), children)

    def _chosen(self, number, event):
        entries = self._entries()
        place = number - self._first - 1
        if event == "clicked" and 0 <= place < len(entries) and entries[place]:
            GLib.idle_add(lambda: entries[place][1]() and False)  # after the answer: one of them quits

    def _called(self, _bus, _sender, _path, _interface, method, values, call):
        values, answer = values.unpack(), None
        if method == "ProvideXdgActivationToken":
            self.token = values[0]
        elif method == "Activate":
            GLib.idle_add(lambda: self._touched() and False)
        elif method == "GetLayout":
            self._revision += 1
            number = values[0] if values[0] in self._numbers() else 0
            answer = GLib.Variant("(u(ia{sv}av))", (self._revision, self._layout(number)))
        elif method == "GetGroupProperties":
            answer = GLib.Variant("(a(ia{sv}))", ([(one, self.properties(one)) for one in values[0] or self._numbers() if one in self._numbers()],))
        elif method == "GetProperty":
            found = self.properties(values[0]).get(values[1]) if values[0] in self._numbers() else None
            answer = GLib.Variant("(v)", (found or GLib.Variant("s", ""),))
        elif method == "Event":
            self._chosen(values[0], values[1])
        elif method == "EventGroup":
            for number, event, _data, _time in values[0]:
                self._chosen(number, event)
            answer = GLib.Variant("(ai)", ([],))
        elif method == "AboutToShow":
            answer = GLib.Variant("(b)", (True,))  # the marks may have changed: read it again
        elif method == "AboutToShowGroup":
            answer = GLib.Variant("(aiai)", (values[0], []))
        call.return_value(answer)


# ---- the process -----------------------------------------------------------

def command():
    """How to start the program again: the launcher that was used, the installed one, or this same Python."""
    used = os.path.abspath(sys.argv[0])
    found = used if os.path.basename(used) == NAME and os.access(used, os.X_OK) else shutil.which(NAME)
    return [found] if found else ["env", f"PYTHONPATH={os.path.dirname(FOLDER)}", sys.executable, "-m", NAME]


def _file():
    return os.path.join(GLib.get_user_config_dir(), "autostart", AGENT + ".desktop")


def enabled():
    return os.path.exists(_file())


def enable(on):
    """The file says that the icon is wanted: with it the icon comes with the session, and without it the process leaves."""
    if on == enabled():
        return
    try:
        if not on:
            os.remove(_file())
            return
        os.makedirs(os.path.dirname(_file()), exist_ok=True)
        with open(_file(), "w", encoding="utf-8") as file:
            file.write(f"[Desktop Entry]\nType=Application\nName={TITLE}\nExec={' '.join(command())} --tray\nTryExec={command()[0]}\nIcon={APP_ID}\nNoDisplay=true\nX-GNOME-Autostart-enabled=true\n")
    except OSError:
        return
    GLib.spawn_async([*command(), "--tray"], flags=GLib.SpawnFlags.SEARCH_PATH)


def needs_extension():
    """GNOME is the only desktop that shows these icons through an extension."""
    return "GNOME" in os.environ.get("XDG_CURRENT_DESKTOP", "").upper()


def window_open():
    try:
        return Gio.bus_get_sync(Gio.BusType.SESSION, None).call_sync("org.freedesktop.DBus", "/", "org.freedesktop.DBus", "NameHasOwner", GLib.Variant("(s)", (APP_ID,)), None, 0, 2000, None).unpack()[0]
    except GLib.Error:
        return False


def ask_window(action, value):
    """Something for the window that is open, in place of a second program doing it behind its back."""
    Gio.bus_get_sync(Gio.BusType.SESSION, None).call(APP_ID, "/" + APP_ID.replace(".", "/"), "org.gtk.Actions", "Activate", GLib.Variant("(sava{sv})", (action, [GLib.Variant("s", value)], {})), None, 0, -1, None, None)


def run(menu):
    """`menu(start, leave)` gives the entries; start(*words) runs the program with them, and without words opens the window."""
    loop, born = GLib.MainLoop(), os.stat(__file__).st_mtime

    def start(*words):
        surroundings = GLib.get_environ()
        for name in ("XDG_ACTIVATION_TOKEN", "DESKTOP_STARTUP_ID"):
            surroundings = GLib.environ_setenv(surroundings, name, icon.token, True) if icon.token else surroundings
        icon.token = ""
        GLib.spawn_async([*command(), *words], envp=surroundings, flags=GLib.SpawnFlags.SEARCH_PATH)

    icon = Tray(start, lambda: menu(start, loop.quit))

    def look():
        if not enabled() or not os.path.exists(__file__):
            loop.quit()
        elif os.stat(__file__).st_mtime != born:  # an update: again, with the new code
            os.execvp(command()[0], [*command(), "--tray"])
        return True

    def owned(*_a):
        icon.start()
        icon.watch = Gio.File.new_for_path(_file()).monitor_file(Gio.FileMonitorFlags.NONE, None)
        icon.watch.connect("changed", lambda *_b: look())
        GLib.timeout_add_seconds(60, look)

    Gio.bus_own_name(Gio.BusType.SESSION, AGENT, Gio.BusNameOwnerFlags.DO_NOT_QUEUE, None, owned, lambda *_a: loop.quit())
    GLib.unix_signal_add(GLib.PRIORITY_DEFAULT, 15, loop.quit)
    loop.run()
    icon.stop()
    return 0
