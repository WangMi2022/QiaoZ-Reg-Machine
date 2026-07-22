"""Camoufox runtime environment helpers."""
from __future__ import annotations

import os
from pathlib import Path


def configure_camoufox_runtime_env() -> str:
    """Prepend project-local shared libraries to ``LD_LIBRARY_PATH``.

    Some WSL/Ubuntu environments don't have Firefox's optional audio runtime
    dependency installed system-wide (``libasound.so.2``).  When sudo isn't
    available, the project can keep the extracted Debian package under:

        .local/camoufox-libs/root/usr/lib/x86_64-linux-gnu

    Camoufox/Playwright browser subprocesses inherit ``os.environ`` from the
    Python service, so updating ``LD_LIBRARY_PATH`` here makes the browser
    process load the local library without requiring a system install.
    """
    root = Path(__file__).resolve().parent.parent
    lib_dir = root / ".local" / "camoufox-libs" / "root" / "usr" / "lib" / "x86_64-linux-gnu"
    if not (lib_dir / "libasound.so.2").exists():
        return ""

    lib_dir_text = str(lib_dir)
    current = os.environ.get("LD_LIBRARY_PATH", "")
    parts = [item for item in current.split(":") if item]
    if lib_dir_text not in parts:
        os.environ["LD_LIBRARY_PATH"] = ":".join([lib_dir_text, *parts])
    return lib_dir_text
