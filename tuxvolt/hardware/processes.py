"""What is running. Only processes of the same user can be stopped from here."""
import os
import pwd
import signal

TICKS, PAGE = os.sysconf("SC_CLK_TCK"), os.sysconf("SC_PAGE_SIZE")


class Processes:
    def __init__(self, files):
        self.files, self._before, self._names, self._total = files, {}, {}, 0
        self._threads = os.cpu_count() or 1

    def _user(self, number):
        if number not in self._names:
            try:
                self._names[number] = pwd.getpwuid(number).pw_name
            except KeyError:
                self._names[number] = str(number)
        return self._names[number]

    def read(self):
        """Processor in % of the whole computer, as the total shows it."""
        words = self.files.text("/proc/stat").split("\n", 1)[0].split()[1:9]
        total = sum(int(one) for one in words)
        passed, self._total = total - self._total, total
        found, before = [], {}
        for pid in self.files.list("/proc"):
            if not pid.isdigit():
                continue
            stat = self.files.text(f"/proc/{pid}/stat")
            start, end = stat.find("("), stat.rfind(")")
            rest = stat[end + 2:].split()
            if end < 0 or len(rest) < 22:
                continue
            try:
                owner = os.stat(self.files.path(f"/proc/{pid}")).st_uid
            except OSError:
                continue
            ticks, born = int(rest[11]) + int(rest[12]), rest[19]
            had = self._before.get(pid)
            before[pid] = ticks, born
            resident = int(rest[21]) * PAGE
            if not resident:
                continue  # threads of the kernel
            name = stat[start + 1:end]
            command = self.files.text(f"/proc/{pid}/cmdline").replace("\0", " ").strip()
            if len(name) >= 15 and command:  # the kernel cuts the name at 15 letters
                whole = os.path.basename(command.split(" ")[0])
                name = whole if whole.startswith(name) else name
            found.append({"pid": int(pid), "name": name, "command": command or name, "user": self._user(owner), "mine": owner == os.getuid(), "memory": resident, "nice": int(rest[16]), "state": rest[0], "threads": int(rest[17]),
                          "load": max(0.0, 100 * (ticks - had[0]) / passed) if had and had[1] == born and passed > 0 else 0.0, "born": born})
        self._before = before
        return found

    def stop(self, process, force=False):
        """The number of a process is used again after it ends: the moment it was born tells whether it is the same."""
        stat = self.files.text(f"/proc/{process['pid']}/stat")
        rest = stat[stat.rfind(")") + 2:].split()
        if len(rest) < 22 or rest[19] != process["born"]:
            return False
        try:
            os.kill(process["pid"], signal.SIGKILL if force else signal.SIGTERM)
            return True
        except OSError:
            return False
