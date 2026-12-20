"""The settings of the screen in the game mode, where Steam owns it: read from Steam and changed through Steam, so what is changed
here is changed there, and the other way round. Steam lets programs of the same computer talk to its interface through a local door
(CEF remote debugging, the one Decky uses); when the door is closed nothing shows up here.

Steam speaks in protobuf messages; only the fields needed are written, by their numbers."""
import base64
import json
import os
import socket
import struct
import urllib.request

PORT = 8080
CLIENT, SYSTEM, PERF = "client", "system", "perf"  # the three places where Steam keeps settings
REPLY = "b=>[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('')"


def _varint(value):
    out = b""
    while value > 127:
        out, value = out + bytes([value & 127 | 128]), value >> 7
    return out + bytes([value])


def encode(fields):
    """[(number, value)]: bool and int go as varint, float as 32 bits, bytes as a message inside."""
    out = b""
    for number, value in fields:
        if isinstance(value, float):
            out += _varint(number << 3 | 5) + struct.pack("<f", value)
        elif isinstance(value, bytes):
            out += _varint(number << 3 | 2) + _varint(len(value)) + value
        else:
            out += _varint(number << 3) + _varint(int(value))
    return out


def decode(data):
    """{number: value}; a number that comes more than once has a list."""
    at, found = 0, {}

    def varint():
        nonlocal at
        value = shift = 0
        while True:
            one = data[at]
            at, value, shift = at + 1, value | (one & 127) << shift, shift + 7
            if one < 128:
                return value
    while at < len(data):
        tag = varint()
        kind, size = tag & 7, {1: 8, 5: 4}.get(tag & 7)
        if kind == 0:
            value = varint()
        else:
            size = varint() if kind == 2 else size
            if size is None or at + size > len(data):
                raise ValueError("not a message")
            value, at = data[at:at + size], at + size
            if kind == 5:
                value = round(struct.unpack("<f", value)[0], 4)
        number = tag >> 3
        found[number] = value if number not in found else (found[number] if isinstance(found[number], list) else [found[number]]) + [value]
    return found


def run(expression):
    """What the interface of Steam answers, or None."""
    pages = json.load(urllib.request.urlopen(f"http://127.0.0.1:{PORT}/json", timeout=1.5))
    path = next(one for one in pages if one["title"] == "SharedJSContext")["webSocketDebuggerUrl"].split(str(PORT), 1)[1]
    with socket.create_connection(("127.0.0.1", PORT), 5) as wire:
        key = base64.b64encode(os.urandom(16)).decode()
        wire.sendall(f"GET {path} HTTP/1.1\r\nHost: 127.0.0.1:{PORT}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n".encode())
        file = wire.makefile("rb")
        if b"101" not in file.readline():
            return None
        while file.readline() not in (b"\r\n", b""):
            pass
        words = json.dumps({"id": 1, "method": "Runtime.evaluate", "params": {"expression": expression, "returnByValue": True, "awaitPromise": True}}).encode()
        mask, size = os.urandom(4), len(words)
        wire.sendall(b"\x81" + (bytes([128 | size]) if size < 126 else b"\xfe" + struct.pack(">H", size)) + mask + bytes(b ^ mask[n % 4] for n, b in enumerate(words)))
        while True:
            head = file.read(2)
            if len(head) < 2:
                return None
            size = head[1] & 127
            size = struct.unpack(">H", file.read(2))[0] if size == 126 else struct.unpack(">Q", file.read(8))[0] if size == 127 else size
            body = file.read(size)
            if head[0] & 15 == 1:
                answer = json.loads(body)
                if answer.get("id") == 1:
                    return answer.get("result", {}).get("result", {}).get("value")


ASK = """(async()=>{const hex=%s,once=f=>new Promise(r=>{let h=f(b=>{r(hex(b));setTimeout(()=>h&&h.unregister&&h.unregister(),0)});setTimeout(()=>r(''),1500)}),S=SteamClient.System,c=settingsStore.clientSettings,keep={};
for(const k of ['gamescope_display_refresh_rate','gamescope_use_game_refresh_rate_in_steam','gamescope_allow_tearing','gamescope_enable_app_target_framerate','gamescope_app_target_framerate','gamescope_disable_framelimit'])keep[k]=c[k];
const [system,perf,screens]=await Promise.all([once(f=>S.RegisterForSettingsChanges(f)),once(f=>S.Perf.RegisterForStateChanges(f)),S.DisplayManager.GetState().then(e=>hex(e.reply||[]))]);
return JSON.stringify({client:keep,system,perf,screens})})()""" % REPLY


def read():
    """{client: {name: value}, system: {number: value}, limits, every, game: {number: value}, id, screen} or None outside of the game mode."""
    if not os.environ.get("GAMESCOPE_WAYLAND_DISPLAY"):
        return None
    try:
        said = json.loads(run(ASK) or "null")
        if not said:
            return None
        perf = decode(bytes.fromhex(said["perf"]))
        settings = decode(perf.get(2, b""))
        screens = decode(bytes.fromhex(said["screens"])).get(1, b"")
        return {"client": said["client"], "system": decode(bytes.fromhex(said["system"])), "limits": decode(perf.get(1, b"")), "every": decode(settings.get(1, b"")), "game": decode(settings.get(2, b"")), "id": perf.get(4, 0),
                "screen": decode(screens[0] if isinstance(screens, list) else screens)}
    except (OSError, ValueError, KeyError, StopIteration, IndexError, TypeError):
        return None


def write(place, fields, game=0, everywhere=False):
    """Sends [(number, value)] to one of the three places."""
    if place == PERF:
        inside = encode([(1 if everywhere else 2, encode(fields))])
        message, call = encode([(1, game), (3, inside)]), "SteamClient.System.Perf.UpdateSettings"
    else:
        message, call = encode(fields), {CLIENT: "SteamClient.Settings.SetSetting", SYSTEM: "SteamClient.System.UpdateSettings"}[place]
    try:
        run(f"{call}('{base64.b64encode(message).decode()}'),1")
        return True
    except (OSError, ValueError, StopIteration):
        return False
