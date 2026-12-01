# pact_lock.py -- keeps the PACT robots from getting in each other's way.
#
# Two kinds of lock, both Windows named mutexes. Windows frees a mutex when the
# process that holds it dies, so a crash or a killed watcher can never leave PACT
# "stuck busy" the way a leftover lock file would.
#
#   single_instance("dispatch_watcher")   -> returns False if another copy of that
#                                            watcher is already running (caller exits)
#   with pact_ui(log):                    -> waits until no other robot is driving the
#                                            PACT window, holds it while the block runs
#
# Used by pmr_watcher.py (production Job/PMR) and dispatch_watcher.py (outlet dispatch).

import ctypes, time, contextlib
from ctypes import wintypes

_k32 = ctypes.WinDLL("kernel32", use_last_error=True)
_k32.CreateMutexW.argtypes = [ctypes.c_void_p, wintypes.BOOL, wintypes.LPCWSTR]
_k32.CreateMutexW.restype = wintypes.HANDLE
_k32.WaitForSingleObject.argtypes = [wintypes.HANDLE, wintypes.DWORD]
_k32.WaitForSingleObject.restype = wintypes.DWORD
_k32.ReleaseMutex.argtypes = [wintypes.HANDLE]
_k32.CloseHandle.argtypes = [wintypes.HANDLE]

ERROR_ALREADY_EXISTS = 183
WAIT_OBJECT_0, WAIT_ABANDONED, WAIT_TIMEOUT = 0, 0x80, 0x102
UI_MUTEX = "Global\\PACT_UI_BUSY"

_held = []   # keep single-instance handles alive for the life of the process


def single_instance(name):
    h = _k32.CreateMutexW(None, True, "Global\\PACT_WATCHER_" + name)
    if not h:
        return True                      # can't tell; don't block the watcher
    if ctypes.get_last_error() == ERROR_ALREADY_EXISTS:
        _k32.CloseHandle(h)
        return False
    _held.append(h)
    return True


@contextlib.contextmanager
def pact_ui(log=print, who="robot", max_wait=3 * 60 * 60):
    h = _k32.CreateMutexW(None, False, UI_MUTEX)
    got, start, told = False, time.time(), False
    try:
        try: ensure_desktop(log)                  # robots need a live desktop even when nobody is connected
        except Exception as e: log("  ensure_desktop error:", e)
        while h and not got:
            r = _k32.WaitForSingleObject(h, 5000)
            if r in (WAIT_OBJECT_0, WAIT_ABANDONED):
                got = True
                break
            if not told:
                log("  PACT is busy with another robot -> %s waiting its turn" % who)
                told = True
            if time.time() - start > max_wait:
                log("  waited %ds for PACT; going ahead anyway" % max_wait)
                break
        if told and got:
            log("  PACT free -> %s starting (waited %ds)" % (who, int(time.time() - start)))
        yield got
    finally:
        if h:
            if got:
                _k32.ReleaseMutex(h)
            _k32.CloseHandle(h)


# ---------------------------------------------------------------- keep the desktop alive
# The robots drive PACT with real clicks and keys, which only works while the Windows session has an ACTIVE desktop.
# Closing the remote-desktop window leaves the session "Disconnected" (no desktop) and every run waits. Fix: move the
# session onto the machine's own console with tscon -- the same session, still logged in and unlocked, just with no
# remote viewer. Needs the watcher to run elevated (Task Scheduler "Run with highest privileges").
def session_state():
    """This process's Windows session state: 0 = Active (someone's screen, remote or console), 4 = Disconnected."""
    wts = ctypes.windll.wtsapi32
    buf, n = ctypes.c_void_p(), wintypes.DWORD()
    if not wts.WTSQuerySessionInformationW(None, 0xFFFFFFFF, 8, ctypes.byref(buf), ctypes.byref(n)):   # WTSConnectState
        return -1
    try:
        return ctypes.cast(buf, ctypes.POINTER(ctypes.c_int)).contents.value
    finally:
        wts.WTSFreeMemory(buf)


def desktop_active():
    # CONFIRMED on the box 2026-11-20: after the remote window was closed, OpenInputDesktop still SUCCEEDED while every
    # click / key failed ("SendInput() inserted only 0 out of 2 keyboard events"). The reliable test is the session's
    # own connect state, so check that first.
    st = session_state()
    if st not in (0, -1):
        return False
    h = ctypes.windll.user32.OpenInputDesktop(0, False, 0x0100)      # DESKTOP_SWITCHDESKTOP (locked screen -> fails)
    if not h:
        return False
    ctypes.windll.user32.CloseDesktop(h)
    return True


class _DEVMODEW(ctypes.Structure):
    _fields_ = [("dmDeviceName", wintypes.WCHAR * 32), ("dmSpecVersion", wintypes.WORD), ("dmDriverVersion", wintypes.WORD),
                ("dmSize", wintypes.WORD), ("dmDriverExtra", wintypes.WORD), ("dmFields", wintypes.DWORD),
                ("dmPositionX", wintypes.LONG), ("dmPositionY", wintypes.LONG), ("dmDisplayOrientation", wintypes.DWORD),
                ("dmDisplayFixedOutput", wintypes.DWORD), ("dmColor", ctypes.c_short), ("dmDuplex", ctypes.c_short),
                ("dmYResolution", ctypes.c_short), ("dmTTOption", ctypes.c_short), ("dmCollate", ctypes.c_short),
                ("dmFormName", wintypes.WCHAR * 32), ("dmLogPixels", wintypes.WORD), ("dmBitsPerPel", wintypes.DWORD),
                ("dmPelsWidth", wintypes.DWORD), ("dmPelsHeight", wintypes.DWORD), ("dmDisplayFlags", wintypes.DWORD),
                ("dmDisplayFrequency", wintypes.DWORD), ("dmICMMethod", wintypes.DWORD), ("dmICMIntent", wintypes.DWORD),
                ("dmMediaType", wintypes.DWORD), ("dmDitherType", wintypes.DWORD), ("dmReserved1", wintypes.DWORD),
                ("dmReserved2", wintypes.DWORD), ("dmPanningWidth", wintypes.DWORD), ("dmPanningHeight", wintypes.DWORD)]


def _ensure_screen_size(log, min_w=1366, min_h=768):
    """The console screen of a cloud machine can come up as small as 1024x768; PACT's Output grid is clicked by
    position, tuned on 1366-wide and larger screens. Grow the console to 1366x768 (or bigger) when it is smaller."""
    u = ctypes.windll.user32
    dm = _DEVMODEW(); dm.dmSize = ctypes.sizeof(_DEVMODEW)
    if not u.EnumDisplaySettingsW(None, -1, ctypes.byref(dm)):       # ENUM_CURRENT_SETTINGS
        return
    if dm.dmPelsWidth >= min_w and dm.dmPelsHeight >= min_h:
        return
    best, i = None, 0
    m = _DEVMODEW(); m.dmSize = ctypes.sizeof(_DEVMODEW)
    while u.EnumDisplaySettingsW(None, i, ctypes.byref(m)):
        if m.dmPelsWidth >= min_w and m.dmPelsHeight >= min_h and m.dmBitsPerPel >= 24:
            area = m.dmPelsWidth * m.dmPelsHeight
            if best is None or area < best[0]:
                best = (area, m.dmPelsWidth, m.dmPelsHeight)
        i += 1
    if not best:
        log("  screen is %dx%d and no larger mode is offered" % (dm.dmPelsWidth, dm.dmPelsHeight)); return
    dm.dmPelsWidth, dm.dmPelsHeight, dm.dmFields = best[1], best[2], 0x80000 | 0x100000
    r = u.ChangeDisplaySettingsW(ctypes.byref(dm), 0)
    log("  console screen %s -> %dx%d (result %d)" % ("resized", best[1], best[2], r))


def ensure_desktop(log=print):
    """True when the desktop is usable (already, or after moving this session onto the console)."""
    if desktop_active():
        return True
    import subprocess
    sid = wintypes.DWORD()
    ctypes.windll.kernel32.ProcessIdToSessionId(ctypes.windll.kernel32.GetCurrentProcessId(), ctypes.byref(sid))
    tscon = r"C:\Windows\System32\tscon.exe"
    r = subprocess.run([tscon, str(sid.value), "/dest:console"], capture_output=True, text=True)
    if r.returncode != 0:
        # Operator-approved 2026-11-30: after a remote connection the session was LOCKED and tscon was refused (7045).
        # The SYSTEM task PACT-Console (C:\pact	o_console.ps1) moves it to the console unlocked.
        subprocess.run(['schtasks', '/run', '/tn', 'PACT-Console'], capture_output=True, text=True)
        for _ in range(20):
            time.sleep(0.5)
            if desktop_active(): break
        if desktop_active():
            log('  session was locked -> moved to the console by the PACT-Console task, desktop active: True')
            try: _ensure_screen_size(log)
            except Exception: pass
            return True
        log("  remote desktop closed; tscon to console failed (%s %s) - is the task set to run with highest privileges?"
            % (r.returncode, (r.stdout + r.stderr).strip()[:150]))
        return False
    for _ in range(20):
        time.sleep(0.5)
        if desktop_active():
            break
    ok = desktop_active()
    log("  remote desktop closed -> session %d moved to the console, desktop active: %s" % (sid.value, ok))
    if ok:
        try: _ensure_screen_size(log)
        except Exception as e: log("  screen size check failed:", e)
    return ok
