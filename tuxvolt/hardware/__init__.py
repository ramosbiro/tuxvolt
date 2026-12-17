"""What Linux tells about the computer. Nothing here knows of windows, nothing here writes, and nothing needs root.

Every reader gets a `Files`, so that tests can give it the files of another computer."""
import os


class Files:
    def __init__(self, root="/"):
        self.root = root

    def path(self, path):
        return os.path.join(self.root, path.lstrip("/"))

    def text(self, path, default=""):
        try:
            with open(self.path(path), encoding="utf-8", errors="replace") as file:
                return file.read().strip("\n\0 ")
        except OSError:
            return default

    def number(self, path):
        """None when the file is not there, or says something else."""
        try:
            return int(self.text(path).split()[0])
        except (ValueError, IndexError):
            return None

    def list(self, path):
        try:
            return sorted(os.listdir(self.path(path)))
        except OSError:
            return []

    def exists(self, path):
        return os.path.exists(self.path(path))

    def real(self, path):
        return os.path.realpath(self.path(path))


def ranges(text):
    """The kernel writes lists as 0-3,8: here they are [0, 1, 2, 3, 8]."""
    found = []
    for part in text.split(","):
        first, _, last = part.strip().partition("-")
        if first.isdigit():
            found.extend(range(int(first), int(last or first) + 1))
    return found
