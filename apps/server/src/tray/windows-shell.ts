/**
 * The icon on Windows: a window that is never shown receives its clicks, and its messages are read
 * on a timer. Everything here must stay on the one thread that created the window.
 */
import { JSCallback, ptr, toArrayBuffer, type Pointer } from "bun:ffi";

import plainIcon from "../../../../assets/logo/tray.ico" with { type: "file" };
import waitingIcon from "../../../../assets/logo/tray-waiting.ico" with { type: "file" };
import type { Shell, TrayEvent } from "./controller.ts";
import { icoImage } from "./ico.ts";
import type { Choice, MenuItem, Picture, View } from "./view.ts";
import { loadWin32, wide, type Win32 } from "./win32.ts";

const CLASS_NAME = "OpenTallyMCPTray";
const ICON_ID = 1;
/** What the icon sends to the window. */
const WM_TRAY = 0x8001;
const WM_NULL = 0;
const WM_DISPLAYCHANGE = 0x7e;
const WM_CONTEXTMENU = 0x7b;
const WM_TIMER = 0x113;
const WM_DPICHANGED = 0x2e0;
const NIN_SELECT = 0x400;
const NIN_KEYSELECT = 0x401;
const NIN_BALLOONUSERCLICK = 0x405;
const NIM_ADD = 0;
const NIM_MODIFY = 1;
const NIM_DELETE = 2;
const NIM_SETVERSION = 4;
/** Message, picture, hover text, and show the hover text although the newer behaviour is on. */
const FLAGS = 0x1 | 0x2 | 0x4 | 0x80;
const NIF_INFO = 0x10;
/** A warning picture, and nothing shown during Windows' quiet hours. */
const NOTICE_LOOK = 0x2 | 0x80;
const SM_CXSMICON = 49;
const PUMP_MS = 100;
/** How often an open menu checks that it still has a reason to be there. */
const MENU_CHECK_MS = 500;
const MENU_TIMER = 1n;

const viewOfBytes = (bytes: Uint8Array): DataView => new DataView(bytes.buffer);

export interface WindowsShell extends Shell {
  /** Lets the background process bring the browser to the front after a click. */
  allowForeground(): void;
  /** How many pixels of the icon now shown differ from its file. For install tests. */
  differingPixels(): string;
}

/**
 * `false` when another copy already shows an icon for this program. One that is just closing is
 * waited for. Windows releases the mutex when the process ends, however it ends.
 */
export function onlyIcon(name: string, win32: Win32 = loadWin32()): boolean {
  const mutex = win32.kernel32.CreateMutexW(0n, 0, wide(`Local\\${name}-icon`));
  const waited = win32.kernel32.WaitForSingleObject(mutex, 15_000);
  // Acquired, or left behind by a process that was killed.
  return waited === 0 || waited === 0x80;
}

export async function windowsShell(
  title: string,
  onEvent: (event: TrayEvent) => void,
  onError: (failure: unknown) => void,
  win32: Win32 = loadWin32(),
): Promise<WindowsShell> {
  const { user32, shell32, gdi32, kernel32 } = win32;
  const files: Record<Picture, Uint8Array> = {
    plain: await Bun.file(plainIcon).bytes(),
    waiting: await Bun.file(waitingIcon).bytes(),
  };
  // Per monitor, so that Windows does not stretch a small picture on a scaled screen.
  user32.SetThreadDpiAwarenessContext(-4n);
  const taskbarCreated = user32.RegisterWindowMessageW(wide("TaskbarCreated"));

  let hwnd = 0n;
  let size = 0;
  let icons: Record<Picture, bigint> = { plain: 0n, waiting: 0n };
  let shown: View = { picture: "plain", tip: "" };
  let menuGone: (() => boolean) | null = null;

  function taskbarIconSize(): number {
    const taskbar = user32.FindWindowW(wide("Shell_TrayWnd"), null);
    const dpi = user32.GetDpiForWindow(taskbar || hwnd) || 96;
    return user32.GetSystemMetricsForDpi(SM_CXSMICON, dpi);
  }

  function load(picture: Picture): bigint {
    const { bytes } = icoImage(files[picture], size);
    return BigInt(user32.CreateIconFromResourceEx(bytes, bytes.length, 1, 0x30000, size, size, 0));
  }

  function loadIcons(): void {
    const old = icons;
    size = taskbarIconSize();
    icons = { plain: load("plain"), waiting: load("waiting") };
    if (old.plain) user32.DestroyIcon(old.plain);
    if (old.waiting) user32.DestroyIcon(old.waiting);
  }

  /** NOTIFYICONDATAW, as laid out on 64-bit Windows. */
  function iconData(): Uint8Array {
    const data = new Uint8Array(976);
    const view = viewOfBytes(data);
    view.setUint32(0, data.length, true);
    view.setBigUint64(8, hwnd, true);
    view.setUint32(16, ICON_ID, true);
    view.setUint32(20, FLAGS, true);
    view.setUint32(24, WM_TRAY, true);
    view.setBigUint64(32, icons[shown.picture], true);
    data.set(wide(shown.tip.slice(0, 127)), 40);
    view.setUint32(816, 4, true); // the newer behaviour: anchor points and NIN_ messages
    return data;
  }

  function handle(message: number, wParam: bigint, lParam: bigint): boolean {
    if (message === WM_TRAY) {
      const event = Number(lParam & 0xffffn);
      if (event === NIN_SELECT || event === NIN_KEYSELECT) onEvent({ type: "select" });
      else if (event === NIN_BALLOONUSERCLICK) onEvent({ type: "notice" });
      else if (event === WM_CONTEXTMENU) {
        const x = Number(BigInt.asIntN(16, wParam));
        const y = Number(BigInt.asIntN(16, wParam >> 16n));
        onEvent({ type: "menu", x, y });
      }
      return true;
    }
    if (message === taskbarCreated) {
      loadIcons();
      onEvent({ type: "taskbar" });
      return true;
    }
    // The size is also looked at on every tick; these only bring it forward.
    if (message === WM_DPICHANGED || message === WM_DISPLAYCHANGE) {
      if (taskbarIconSize() !== size) {
        loadIcons();
        shell32.Shell_NotifyIconW(NIM_MODIFY, iconData());
      }
      return false;
    }
    // JavaScript timers do not run while a menu is open; window timers do.
    if (message === WM_TIMER && wParam === MENU_TIMER) {
      if (menuGone?.()) user32.EndMenu();
      return true;
    }
    return false;
  }

  const proc = new JSCallback(
    (
      window: number | bigint,
      message: number,
      wParam: number | bigint,
      lParam: number | bigint,
    ) => {
      try {
        if (handle(message, BigInt(wParam), BigInt(lParam))) return 0n;
      } catch (failure) {
        onError(failure);
        return 0n;
      }
      return user32.DefWindowProcW(BigInt(window), message, BigInt(wParam), BigInt(lParam));
    },
    { args: ["u64", "u32", "u64", "i64"], returns: "i64" },
  );

  const instance = kernel32.GetModuleHandleW(0n);
  const className = wide(CLASS_NAME);
  const windowClass = new Uint8Array(80); // WNDCLASSEXW
  const fields = viewOfBytes(windowClass);
  fields.setUint32(0, windowClass.length, true);
  fields.setBigUint64(8, BigInt(proc.ptr as Pointer), true);
  fields.setBigUint64(24, BigInt(instance), true);
  fields.setBigUint64(64, BigInt(ptr(className)), true);
  if (!user32.RegisterClassExW(windowClass)) throw new Error("RegisterClassExW failed");
  // A top-level window: a message-only one would not be told that Explorer restarted.
  hwnd = BigInt(
    user32.CreateWindowExW(0, className, wide(title), 0, 0, 0, 0, 0, 0n, 0n, instance, 0n),
  );
  if (!hwnd) throw new Error("CreateWindowExW failed");
  loadIcons();

  const message = new Uint8Array(48); // MSG
  const pump = setInterval(() => {
    while (user32.PeekMessageW(message, 0n, 0, 0, 1)) {
      user32.TranslateMessage(message);
      user32.DispatchMessageW(message);
    }
  }, PUMP_MS);

  return {
    add(view) {
      shown = view;
      // Should an earlier add have timed out but worked, this clears it.
      shell32.Shell_NotifyIconW(NIM_DELETE, iconData());
      const data = iconData();
      const added = shell32.Shell_NotifyIconW(NIM_ADD, data) !== 0;
      if (added) shell32.Shell_NotifyIconW(NIM_SETVERSION, data);
      return added;
    },

    update(view) {
      shown = view;
      return shell32.Shell_NotifyIconW(NIM_MODIFY, iconData()) !== 0;
    },

    resize() {
      if (taskbarIconSize() === size) return false;
      loadIcons();
      return true;
    },

    menu(items: MenuItem[], x, y, gone): Choice | null {
      const menu = user32.CreatePopupMenu();
      const choices: Choice[] = [];
      for (const item of items) {
        if (item === "separator") user32.AppendMenuW(menu, 0x800, 0n, null);
        else {
          choices.push(item.id);
          user32.AppendMenuW(menu, 0, BigInt(choices.length), wide(item.label));
          if (item.bold) user32.SetMenuDefaultItem(menu, choices.length, 0);
        }
      }
      // Without this the menu would not close on a click elsewhere.
      user32.SetForegroundWindow(hwnd);
      menuGone = gone;
      user32.SetTimer(hwnd, MENU_TIMER, MENU_CHECK_MS, 0n);
      // Return the choice, send no command messages, either mouse button, open upwards.
      const chosen = user32.TrackPopupMenu(menu, 0x100 | 0x80 | 0x2 | 0x20, x, y, 0, hwnd, 0n);
      user32.KillTimer(hwnd, MENU_TIMER);
      menuGone = null;
      user32.PostMessageW(hwnd, WM_NULL, 0n, 0n);
      user32.DestroyMenu(menu);
      return choices[chosen - 1] ?? null;
    },

    notify({ title, text }) {
      const data = iconData();
      const view = viewOfBytes(data);
      view.setUint32(20, FLAGS | NIF_INFO, true);
      data.set(wide(text.slice(0, 255)), 304);
      data.set(wide(title.slice(0, 63)), 820);
      view.setUint32(948, NOTICE_LOOK, true);
      shell32.Shell_NotifyIconW(NIM_MODIFY, data);
    },

    remove() {
      clearInterval(pump);
      shell32.Shell_NotifyIconW(NIM_DELETE, iconData());
    },

    allowForeground() {
      user32.AllowSetForegroundWindow(0xffffffff);
    },

    differingPixels() {
      const source = icoImage(files[shown.picture], size);
      if (source.size !== size) return `${size} px is scaled from ${source.size} px`;
      const info = new Uint8Array(40); // BITMAPINFOHEADER
      const header = viewOfBytes(info);
      header.setUint32(0, info.length, true);
      header.setInt32(4, size, true);
      header.setInt32(8, size, true);
      header.setUint16(12, 1, true);
      header.setUint16(14, 32, true);
      const bits = new BigUint64Array(1);
      const dc = gdi32.CreateCompatibleDC(0n);
      const bitmap = gdi32.CreateDIBSection(dc, info, 0, bits, 0n, 0);
      const old = gdi32.SelectObject(dc, bitmap);
      user32.DrawIconEx(dc, 0, 0, icons[shown.picture], size, size, 0, 0n, 3);
      const address = Number(bits[0]) as Pointer;
      const drawn = new Uint8Array(toArrayBuffer(address, 0, size * size * 4));
      let differ = 0;
      // The file's rows follow a 40 byte header, in the same bottom-up order. Drawn on an empty
      // bitmap, a see-through pixel's colours come out scaled by its opacity, give or take one.
      for (let i = 0; i < size * size; i++) {
        const at = i * 4;
        const alpha = source.bytes[40 + at + 3] ?? 0;
        const off = (c: number): boolean => {
          const wanted = source.bytes[40 + at + c] ?? 0;
          const scaled = c === 3 ? wanted : Math.round((wanted * alpha) / 255);
          return Math.abs((drawn[at + c] ?? 0) - scaled) > 1;
        };
        if ([0, 1, 2, 3].some(off)) differ++;
      }
      gdi32.SelectObject(dc, old);
      gdi32.DeleteObject(bitmap);
      gdi32.DeleteDC(dc);
      return `${differ} of ${size * size} pixels differ at ${size} px`;
    },
  };
}
