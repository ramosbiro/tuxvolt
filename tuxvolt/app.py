"""The window, and what goes between the page in it (web/) and the hardware. The page comes from the program itself, by an
address that only exists in this window: nothing listens on the network, and nothing from outside can be opened in it."""
import json
import mimetypes
import os
import subprocess
import time
import threading
import sys

import gi

gi.require_version("Gdk", "3.0")
gi.require_version("Gtk", "3.0")
from gi.repository import Gdk, Gio, GLib, Gtk  # noqa: E402

for version in ("4.1", "4.0"):
    try:
        gi.require_version("WebKit2", version)
        break
    except ValueError:
        continue
from gi.repository import WebKit2  # noqa: E402

from . import APP_ID, __version__, buttons, controls as system_controls, display, fwupd, health, i18n, items, machine_setup, peripherals, profile, rules, tray  # noqa: E402
from .hardware import borrowers, firmware  # noqa: E402
from .history import History  # noqa: E402
from .config import Config  # noqa: E402
from .facts import facts  # noqa: E402
from .hardware.nvidia import Nvidia  # noqa: E402
from .i18n import _  # noqa: E402
from .pad import Pad  # noqa: E402
from . import gear, hud, mouse, webhid  # noqa: E402
from .touch import Touch  # noqa: E402
from .sampler import Sampler  # noqa: E402
from .update import Updater, keep  # noqa: E402

WEB = os.path.join(os.path.dirname(os.path.realpath(__file__)), "web")
LINKS = {"appindicator": "https://extensions.gnome.org/extension/615/appindicator-support/", "support": "https://ramosbiro.github.io/apoio/", "website": "https://ramosbiro.github.io/tuxvolt/", "code": "https://github.com/ramosbiro/tuxvolt", "report": "https://github.com/ramosbiro/tuxvolt/issues/new/choose"}


def in_game_mode():
    return bool(os.environ.get("GAMESCOPE_WAYLAND_DISPLAY"))


POLICY = "default-src tuxvolt:; style-src tuxvolt: 'unsafe-inline'; img-src tuxvolt: data: blob:; object-src 'none'; base-uri 'none'; form-action 'none'"


def _safe(read, empty):
    """An extra reading never keeps the window from opening: when it fails, it is just not shown."""
    try:
        return read()
    except Exception:  # noqa: BLE001 -- any failure of an optional reading
        return empty



def _gear_command():
    """For a copy in the home folder (no package, so no rule in the system): the one command that lets the kit be reached."""
    here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    rule = next((p for p in (os.path.join(here, "70-tuxvolt-gear.rules"), os.path.join(here, "data", "70-tuxvolt-gear.rules")) if os.path.exists(p)), None)
    if not rule or os.path.exists("/usr/lib/udev/rules.d/70-tuxvolt-gear.rules") or os.path.exists("/etc/udev/rules.d/70-tuxvolt-gear.rules"):
        return None
    return f"sudo install -m644 {rule} /etc/udev/rules.d/ && sudo udevadm control --reload && sudo udevadm trigger"

def fit(window, width, height):
    """The window never opens larger than the screen: what does not fit, with its title and the bar of the desktop, opens
    maximized, that is the size the desktop itself knows."""
    display = Gdk.Display.get_default()
    screens = [display.get_monitor(i).get_geometry() for i in range(display.get_n_monitors())] if display else []
    if screens:
        screen = min(screens, key=lambda one: one.width * one.height)
        most = screen.width - 24, screen.height - 110
        if width > most[0] or height > most[1]:
            window.maximize()
        width, height = min(width, most[0]), min(height, most[1])
    window.set_default_size(width, height)


class App(Gtk.Application):
    def __init__(self, root="/", nvidia=Nvidia, controls=system_controls.find):
        super().__init__(application_id=APP_ID)
        GLib.set_prgname(APP_ID)  # by which Wayland finds the icon
        self._root, self._nvidia, self._find, self.window, self._again, self._ready = root, nvidia, controls, None, False, False

    def do_startup(self):
        Gtk.Application.do_startup(self)
        self.config = Config()
        self.sampler = Sampler(self._root, self.config["every"], self._nvidia)
        self.sampler.heard.append(self._heard)
        self.controls = self._find(self.sampler.files, lambda: GLib.idle_add(self._changed), chosen=self.config["asus_lights"])
        self._pad_seen = -99.0
        self.items, self._page, self._part, self._reader = items.find(self.sampler.files) if self._root == "/" else [], "machine", "", None
        self.controls = [*self.controls, *self.items, *(buttons.find() if self._root == "/" else [])]
        GLib.timeout_add_seconds(3, self._look_again)
        self.updater = Updater(self.config, lambda: False, self._update_ready, self._restart)
        self.updater.watch = self._updating
        install = Gio.SimpleAction.new("update", None)
        install.connect("activate", lambda *_a: (self.withdraw_notification("update"), self.updater.install()))
        self.add_action(install)
        self.updater.start()
        keep(self.config)
        self.history = History()
        self._firmware = self._profile = None
        threading.Thread(target=lambda: GLib.idle_add(self._found_firmware, fwupd.read()), daemon=True).start()
        profile = next((one for one in self.controls if one.id == "profile"), None)
        self._rules = rules.Rules(self.sampler.files, self.config, profile)
        GLib.timeout_add_seconds(rules.EVERY, lambda: rules.agent_running() or self._rules.tick())  # the background one, when on, does it
        self.config.change(version=__version__)
        GLib.unix_signal_add(GLib.PRIORITY_DEFAULT, 15, self.quit)

    def do_activate(self):
        if not self.window:
            self._open()
        self.window.present()

    def _open(self):
        context = WebKit2.WebContext.new_ephemeral()  # it keeps nothing: no cookies, no history
        context.register_uri_scheme("tuxvolt", self._serve)
        for allow in ("register_uri_scheme_as_secure", "register_uri_scheme_as_cors_enabled"):
            getattr(context.get_security_manager(), allow)("tuxvolt")
        view = self.view = WebKit2.WebView.new_with_context(context)
        view.connect("notify::zoom-level", lambda v, _p: v.get_zoom_level() != 1 and v.set_zoom_level(1))  # pinching moves the 3D, never the text
        manager = view.get_user_content_manager()
        manager.register_script_message_handler("tuxvolt")
        manager.connect("script-message-received::tuxvolt", self._asked)
        settings = view.get_settings()
        settings.set_property("enable-webgl", True)
        settings.set_property("enable-developer-extras", bool(os.environ.get("TUXVOLT_INSPECT")))
        settings.set_property("enable-write-console-messages-to-stdout", bool(os.environ.get("TUXVOLT_INSPECT")))
        view.set_background_color(Gdk.RGBA(.02, .015, .05, 1))
        view.connect("decide-policy", self._decide)
        view.connect("context-menu", lambda *_a: not os.environ.get("TUXVOLT_INSPECT"))
        view.connect("web-process-terminated", lambda *_a: self._reload())
        view.load_uri("tuxvolt:///index.html")
        self.window = Gtk.ApplicationWindow(application=self, title="TuxVolt", icon_name=APP_ID)
        fit(self.window, *self.config["size"])
        self.window.set_size_request(360, 420)
        self.stack = Gtk.Stack(transition_type=Gtk.StackTransitionType.SLIDE_LEFT_RIGHT, transition_duration=220)  # the program, and the pages of the gear makers over it
        self.stack.add_named(view, "main")
        self.window.add(self.stack)
        self.window.connect("delete-event", lambda *_a: None if self.window.is_maximized() else self.config.change(size=list(self.window.get_size())))
        self.window.connect("window-state-event", lambda _w, event: self.sampler.rest() if event.new_window_state & Gdk.WindowState.ICONIFIED else self.sampler.start())
        self.pad = Pad(lambda pads: self.tell(pads=pads))  # a controller, read from the kernel while the window is in use
        self.touch = Touch()  # and the fingers, all of them, in the game mode
        self.window.connect("notify::is-active", lambda window, _p: [one.start() if window.is_active() else one.rest() for one in (self.pad, self.touch)])
        self.window.show_all()
        self.sampler.start()
        GLib.timeout_add_seconds(3, self._gear_now)

    # ---- the pages of the gear makers (ROG Gear Link), inside the window ---------------------------

    def _gear_view(self):
        """A second page, kept apart: its own storage (so the settings of the site stay), only the ASUS pages, and WebHID
        (webhid.py) to reach the keyboard as Chrome would."""
        if getattr(self, "gear_view", None):
            return self.gear_view
        folder = os.path.join(GLib.get_user_data_dir(), "tuxvolt", "gearlink")
        data = WebKit2.WebsiteDataManager(base_data_directory=folder, base_cache_directory=os.path.join(GLib.get_user_cache_dir(), "tuxvolt", "gearlink"))
        context = WebKit2.WebContext.new_with_website_data_manager(data)
        manager = WebKit2.UserContentManager()
        manager.add_script(WebKit2.UserScript.new(webhid.HID_SHIM, WebKit2.UserContentInjectedFrames.ALL_FRAMES, WebKit2.UserScriptInjectionTime.START, None, None))
        manager.register_script_message_handler("tuxhid")
        view = WebKit2.WebView(web_context=context, user_content_manager=manager)
        say = lambda js: view.evaluate_javascript(js, -1, None, None, None, None, None) if hasattr(view, "evaluate_javascript") else view.run_javascript(js, None, None, None)
        self.hid = webhid.Bridge(say)
        manager.connect("script-message-received::tuxhid", lambda _m, message: _safe(lambda: self.hid.ask(json.loads(message.get_js_value().to_json(0))), None))
        view.get_settings().set_property("enable-developer-extras", bool(os.environ.get("TUXVOLT_INSPECT")))
        view.connect("decide-policy", self._gear_decide)
        back = Gtk.Button(label="← TuxVolt", relief=Gtk.ReliefStyle.NONE)
        back.connect("clicked", lambda _b: self._gear_close())
        title = Gtk.Label(label="ROG Gear Link", xalign=0)
        bar = Gtk.Box(spacing=12, margin=6); bar.pack_start(back, False, False, 0); bar.pack_start(title, True, True, 0)
        box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL); box.pack_start(bar, False, False, 0); box.pack_start(view, True, True, 0)
        box.show_all()
        self.stack.add_named(box, "gear")
        self.gear_view = view
        return view

    def _gear_decide(self, _view, decision, kind):
        if kind != WebKit2.PolicyDecisionType.NAVIGATION_ACTION and kind != WebKit2.PolicyDecisionType.NEW_WINDOW_ACTION:
            return False
        uri = decision.get_navigation_action().get_request().get_uri()
        if webhid.allowed(uri) and kind == WebKit2.PolicyDecisionType.NAVIGATION_ACTION:
            return False
        decision.ignore()
        if uri.startswith("https://"):
            _safe(lambda: Gtk.show_uri_on_window(self.window, uri, Gdk.CURRENT_TIME), None)  # anything else opens in the browser
        return True

    def _gear_close(self):
        if getattr(self, "hid", None):
            self.hid.close_all()
        self.stack.set_visible_child_name("main")

    def _do_gear_site(self, what):
        """Opens the maker's own page for a device (now: ROG Gear Link for the Falchion keyboards)."""
        view = self._gear_view()
        uri = what.get("uri") or webhid.HOME
        if webhid.allowed(uri):
            view.load_uri(uri)
            self.stack.set_visible_child_name("gear")

    def _do_mouse(self, what):
        """Reads the mouse (and first changes it, when the page asks): in a thread, the mouse answers in 300 ms at most."""
        def work():
            found = _safe(lambda: mouse.find(self._root), [])
            if not found:
                return GLib.idle_add(lambda: self.tell(mouse={"missing": True}))
            name, _product, path = found[0]
            try:
                with mouse.Mouse(name, path) as m:
                    if what.get("change"):
                        mouse.apply(m, what["change"])
                    state = m.read()
            except PermissionError:
                state = {"denied": True, "command": _gear_command()}
            except (OSError, ValueError) as error:
                state = {"error": str(error)}
            GLib.idle_add(lambda: self.tell(mouse=state))
        threading.Thread(target=work, daemon=True).start()

    def _gear_now(self):
        """The gear plugged in, told to the page when it changes."""
        found = _safe(lambda: gear.find(self._root), [])
        if found != getattr(self, "_gear_last", None):
            self._gear_last = found
            self.tell(gear=found)
        return True

    def _reload(self):
        """The page stopped, as when a graphics driver fails: it comes back once, lighter."""
        self._ready = False
        self.view.reload()

    # ---- the page --------------------------------------------------------

    def _serve(self, request):
        name = os.path.normpath(request.get_path().lstrip("/"))
        path = os.path.join(WEB, name)
        try:
            if name.startswith("..") or os.path.isabs(name):
                raise OSError(name)
            with open(path, "rb") as file:
                content = file.read()
        except OSError:
            request.finish_error(GLib.Error.new_literal(GLib.quark_from_string("tuxvolt"), name, 404))
            return
        kind = {".js": "text/javascript", ".woff2": "font/woff2"}.get(os.path.splitext(name)[1]) or mimetypes.guess_type(name)[0] or "application/octet-stream"
        if name == "index.html":
            content = content.replace(b"<head>", f'<head><meta http-equiv="Content-Security-Policy" content="{POLICY}">'.encode())
        request.finish(Gio.MemoryInputStream.new_from_bytes(GLib.Bytes.new(content)), len(content), kind)

    @staticmethod
    def _decide(_view, decision, kind):
        if kind == WebKit2.PolicyDecisionType.RESPONSE or kind == WebKit2.PolicyDecisionType.NAVIGATION_ACTION and decision.get_navigation_action().get_request().get_uri().startswith("tuxvolt:///"):
            return False
        decision.ignore()
        return True

    def tell(self, **what):
        if self._ready:
            words = f"tuxvolt.receive({json.dumps(what)})"
            if hasattr(self.view, "evaluate_javascript"):
                self.view.evaluate_javascript(words, -1, None, None, None, None, None)
            else:
                self.view.run_javascript(words, None, None, None)

    def _asked(self, _manager, message):
        try:
            what = json.loads(message.get_js_value().to_string())
            action = getattr(self, "_do_" + str(what.get("do")), None)
        except (ValueError, AttributeError):
            return
        if action:
            action(what)

    def _heard(self, now):
        self.history.note(now.get("battery"))
        cover = _safe(self.sampler.machine.cover, None)  # the keyboard of a Flow Z13: the drawing shows it only when it is on
        self.tell(now={**now, "governor": self.sampler.cpu.governor(), "cost": self.sampler.cost, **({"cover": cover} if cover is not None else {})})

    # ---- what it may ask for ---------------------------------------------

    def _do_hello(self, _what):
        self._ready = True
        cpu, machine = self.sampler.cpu, self.sampler.machine
        self.tell(hello={"version": __version__, "support": not in_game_mode(), "invite": self._invite(), "fingers": machine.kind == "handheld" or in_game_mode(), "language": i18n.language(), "texts": i18n.texts(), "config": self._page_config(), "tray": None if in_game_mode() else tray.enabled(), "gnome": tray.needs_extension(), "controls": [self._control(one) for one in self.controls], "system": machine.system(), "facts": facts(self.sampler, self.window.get_display()),
                         "machine": {"name": machine.name, "maker": machine.maker, "kind": machine.kind, "virtual": machine.virtual, "product": machine.product}, "cpu": {"name": cpu.name, "full": cpu.full_name, "cores": cpu.cores, "threads": cpu.threads, "efficient": sorted(cpu.efficient), "top": cpu.top_clock},
                         "bios": _safe(lambda: firmware.attributes(self.sampler.files), []), "firmware": self._firmware, "profile": self._profile, "battery_days": self.history.days, "peripherals": _safe(peripherals.read, []), "disk_health": _safe(health.disks, {}), "panel": _safe(lambda: display.Panel().rates, []), "setup": _safe(machine_setup.can, False), "mangohud": _safe(hud.mangohud_found, False)})
        if self.config["hud"]:  # after an update, or when it was closed: the panel comes back
            _safe(lambda: hud.apply(self.config), None)
        if self.sampler.now:
            self._heard(self.sampler.now)
        threading.Thread(target=self._read_profile, daemon=True).start()
        self._look_again(everything=True)
        self._gear_last = None
        self._gear_now()

    def _invite(self):
        """Asked once, after two weeks of use, and never in the game mode, where nobody came to read."""
        now = int(time.time())
        if not self.config["since"]:
            self.config.change(since=now)
        if in_game_mode() or self.config["invited"] or now - self.config["since"] < 15 * 86400:
            return False
        self.config.change(invited=True)
        return True

    def _read_profile(self):
        found = _safe(lambda: profile.read(self.sampler), [])
        GLib.idle_add(self._found_profile, found)

    def _found_profile(self, found):
        self._profile = found
        if self._heard:
            self.tell(profile=found)

    def _found_firmware(self, found):
        self._firmware = found
        if self._ready:
            self.tell(firmware=found)
        return False

    def _page_config(self):
        return {name: self.config[name] for name in ("palette", "colors", "gradients", "backdrop", "backdrop_full", "backdrop_color", "backdrop_light", "form", "fahrenheit", "every", "motion", "spin", "updates", "auto_ac", "auto_battery", "auto_game", "auto_notify", "auto_background", "auto_refresh", "accent", "test_builds", "slim", "hud", "hud_level", "hud_place", "hud_bg", "hud_alpha", "hud_text", "hud_graph", "hud_scale", "hud_border", "hud_border_color", "hud_border_alpha", "hud_margin")}

    @staticmethod
    def _control(one):
        return {"id": one.id, "kind": one.kind, "value": one.value, "note": getattr(one, "note", ""), **{name: getattr(one, name) for name in ("options", "top", "limit") if hasattr(one, name)}, **({"facts": one.facts()} if hasattr(one, "facts") else {})}

    def _do_control(self, what):
        one = next((one for one in self.controls if one.id == what.get("id")), None)
        value = what.get("value")
        if one and (one.kind == "choice" and value in one.options or one.kind == "switch" and isinstance(value, bool) or one.kind == "range" and type(value) is int or one.kind == "asus" and isinstance(value, dict) or one.kind in ("care", "hhd", "powerstation", "items", "buttons") and isinstance(value, dict)):
            def done(worked):
                if one.kind == "asus":
                    self.config.change(asus_lights=self.config["asus_lights"])
                self.tell(control={"id": one.id, "value": one.value, "worked": bool(worked), "note": getattr(one, "note", "")})
                return False
            if getattr(one, "slow", False):  # it may ask for the password: the window keeps living meanwhile
                threading.Thread(target=lambda: GLib.idle_add(done, one.set(value)), daemon=True).start()
            else:
                done(one.set(value))

    def _changed(self):
        """Somebody changed it elsewhere: the desktop, a key, another program."""
        for one in self.controls:
            self.tell(control={"id": one.id, "value": one.value, "note": getattr(one, "note", "")})
        return False

    def _do_config(self, what):
        wanted = what.get("values")
        if isinstance(wanted, dict):
            self.config.accept({name: value for name, value in wanted.items() if name in self._page_config()})
            if "auto_background" in wanted:
                rules.autostart(self.config["auto_background"])
            if "updates" in wanted:
                keep(self.config)
            if "every" in wanted:
                self.sampler.pace(self.config["every"])
            if any(name.startswith("hud") for name in wanted):
                hud.apply(self.config)
            self.tell(config=self._page_config())

    def _do_tray(self, what):
        tray.enable(what.get("on") is True)

    def _do_want(self, what):
        self.sampler.wanted = what.get("processes") is True

    def _do_stop(self, what):
        one = next((one for one in self.sampler.now.get("processes", ()) if one["pid"] == what.get("pid") and one["born"] == what.get("born") and one["mine"]), None)
        self.tell(stopped={"name": str(what.get("name", "")), "worked": bool(one) and self.sampler.processes.stop(one, what.get("force") is True)})

    def _do_copy(self, what):
        Gtk.Clipboard.get(Gdk.SELECTION_CLIPBOARD).set_text(str(what.get("text", ""))[:20000], -1)

    def _do_setup(self, what):
        if what.get("sure") is True and not machine_setup.go():
            self.tell(setup_failed=True)

    def _do_open(self, what):
        if what.get("link") in LINKS:
            subprocess.Popen(["xdg-open", LINKS[what["link"]]], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)

    # ---- the settings that belong to somebody else (items.py) -------------

    def _look_again(self, everything=False):
        """They may be changed elsewhere meanwhile: in the menu of Steam, in the settings of the desktop."""
        if self._ready and (everything or self._page in ("machine", "lights", "performance", "pad", "part") and self.window.is_active()):
            threading.Thread(target=self._look, args=(everything,), daemon=True).start()
        if self._ready and self._page in ("machine", "pad") and self.window.is_active() and not self._reader and any(one.id == "controller" for one in self.items) and time.monotonic() - self._pad_seen > 8:
            self._pad_seen = time.monotonic()
            threading.Thread(target=self._pad_state, daemon=True).start()
        if self._ready and self._page == "part" and self._part in ("cpu", "gpu", "memory") and self.window.is_active():
            threading.Thread(target=self._borrowers, daemon=True).start()
        return True

    def _pad_state(self):
        try:
            out = subprocess.run(["sudo", "-n", "/usr/bin/python3", os.path.join(os.path.dirname(os.path.abspath(__file__)), "legion_pad.py"), "--state"], capture_output=True, text=True, timeout=5).stdout
            found = json.loads(out.strip().splitlines()[-1])
        except (OSError, ValueError, IndexError, subprocess.SubprocessError):
            return
        GLib.idle_add(lambda: self.tell(pad_state=found) and False)

    def _borrowers(self):
        found = {"cpu": borrowers.programs(), "gpu": borrowers.graphics()}
        GLib.idle_add(lambda: self.tell(borrowers=found) and False)

    def _look(self, everything):
        for one in self.items:
            if one.look() or everything:
                GLib.idle_add(lambda one=one: self.tell(control={"id": one.id, "value": one.value, "note": ""}) and False)

    def _do_touch_stays_off(self, _what):
        for one in self.items:
            if one.id == "finger":
                one.keep()

    def _do_pad(self, what):
        """The test of the controllers: on, off, or the way it is held now as the new level."""
        if what.get("zero") and self._reader:
            self._reader.stdin.write(b"zero\n")
            self._reader.stdin.flush()
        elif what.get("on") and not self._reader and any(one.id == "controller" for one in self.items):
            self._reader = subprocess.Popen(["sudo", "-n", "/usr/bin/python3", os.path.join(os.path.dirname(os.path.abspath(__file__)), "legion_pad.py")], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
            threading.Thread(target=self._read_pad, args=(self._reader,), daemon=True).start()
        elif what.get("on") is False:
            self._pad_rest()

    def _pad_rest(self):
        if self._reader:
            self._reader.stdin.close()  # it ends by itself
            self._reader = None

    def _read_pad(self, reader):
        for line in reader.stdout:
            try:
                said = json.loads(line)
            except ValueError:
                continue
            if reader is not self._reader:
                break
            GLib.idle_add(lambda said=said: self.tell(raw=said) and False)
        reader.wait()

    def _do_page(self, what):
        self._page, self._part = what.get("page"), str(what.get("part") or "").split(".")[0]
        if self._page == "part" and self._part in ("cpu", "gpu", "memory"):
            threading.Thread(target=self._borrowers, daemon=True).start()
        if what.get("page") in ("part", "computer"):  # how full the disks are may have changed
            threading.Thread(target=self._read_profile, daemon=True).start()
        if what.get("page") == "settings":
            self._updating()

    def _do_update(self, _what):
        self.updater.install() if self.updater.state == "ready" else self.updater.look(asked=True)

    # ---- updates ---------------------------------------------------------

    def _updating(self):
        self.tell(update={"state": self.updater.state, "progress": self.updater.progress, "version": self.updater.version or __version__})

    def _update_ready(self, version):
        note = Gio.Notification.new(f"TuxVolt {version}")
        note.set_body(_("update_ready").format(version))
        note.add_button(_("install"), "app.update")
        self.send_notification("update", note)

    def _restart(self):
        self._again = True
        self.quit()

    def do_shutdown(self):
        if hasattr(self, "sampler"):
            self._pad_rest()
            for one in self.items:
                if one.id == "finger":
                    one.rest()
            self.sampler.rest()
            self.updater.finish()
        if hasattr(self, "pad"):
            self.pad.rest()
            self.touch.rest()
        Gtk.Application.do_shutdown(self)
        if self._again:
            os.execv(sys.executable, [sys.executable, *sys.orig_argv[1:]])
