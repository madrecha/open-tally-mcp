/**
 * The icon's behaviour: keeps it in step with the background process, answers clicks, and removes
 * it when that process is gone. Windows and the network are passed in.
 */
import { clickPage, menuOf, noticeOf, viewOf } from "./view.ts";
import type { Choice, MenuItem, Notice, Page, TrayStatus, View } from "./view.ts";

export interface Shell {
  /** Puts the icon near the clock. `false` while the taskbar is not ready for it. */
  add(view: View): boolean;
  /** `false` when the icon is no longer there. */
  update(view: View): boolean;
  /** True when the taskbar's icon size has changed and the pictures were loaded again. */
  resize(): boolean;
  /**
   * Shows the menu and returns what was chosen. It blocks until the menu closes, and closes it by
   * itself once `gone` says so.
   */
  menu(items: MenuItem[], x: number, y: number, gone: () => boolean): Choice | null;
  /** Shows a Windows notification from the icon. */
  notify(notice: Notice): void;
  /** Removes the icon. */
  remove(): void;
}

export interface Server {
  status(): Promise<TrayStatus>;
  open(page: Page): Promise<void>;
  /** Asks the background process to stop. `false` when it did not accept. */
  quit(): Promise<boolean>;
  /** The background process this icon belongs to is no longer running. */
  gone(): boolean;
}

export type TrayEvent =
  /** A click, or Enter or Space on the icon. */
  | { type: "select" }
  | { type: "menu"; x: number; y: number }
  /** A click on the notification. */
  | { type: "notice" }
  /** Explorer has restarted and forgotten every icon. */
  | { type: "taskbar" };

export interface ControllerOptions {
  shell: Shell;
  server: Server;
  /** Called once, after the icon has been removed. */
  exit(): void;
  now?(): number;
  trace?(line: string): void;
}

/** Enter reports twice, and so does a double click: one page is enough. */
const REPEAT_MS = 500;
/** Replies missed in a row before the background process counts as stopped. */
const MAX_MISSES = 3;

export class TrayController {
  readonly #options: ControllerOptions;
  #status: TrayStatus | null = null;
  #shown: View | null = null;
  #misses = 0;
  #openedAt = Number.NEGATIVE_INFINITY;
  #inMenu = false;
  #closed = false;

  constructor(options: ControllerOptions) {
    this.#options = options;
  }

  get closed(): boolean {
    return this.#closed;
  }

  /** Called every couple of seconds. */
  async tick(): Promise<void> {
    if (this.#closed) return;
    const { server } = this.#options;
    if (server.gone()) return this.close();
    let status: TrayStatus;
    try {
      status = await server.status();
    } catch {
      if (++this.#misses >= MAX_MISSES) this.close();
      return;
    }
    if (this.#closed) return;
    this.#misses = 0;
    const notice = noticeOf(this.#status, status);
    this.#status = status;
    this.#draw();
    // After drawing: the notification comes from the icon, so it has to be there.
    if (notice && this.#shown) {
      this.#options.shell.notify(notice);
      this.#options.trace?.(`notified: ${notice.title}`);
    }
  }

  /** Adds the icon, or changes it when what it should show has changed. */
  #draw(): void {
    if (!this.#status) return;
    const { shell, trace } = this.#options;
    const view = viewOf(this.#status);
    const resized = shell.resize();
    const shown = this.#shown;
    if (shown && !resized && shown.picture === view.picture && shown.tip === view.tip) return;
    // A failed change means the icon is gone; a failed add is tried again at the next tick.
    const there = shown ? shell.update(view) : shell.add(view);
    this.#shown = there ? view : null;
    trace?.(
      `${shown ? "changed" : "added"} ${there ? "yes" : "no"}: ${view.picture}, ` +
        `${view.tip.replaceAll("\n", " / ")}`,
    );
  }

  handle(event: TrayEvent): void {
    if (this.#closed || !this.#status) return;
    if (event.type === "taskbar") {
      this.#shown = null;
      this.#draw();
    } else if (event.type === "notice") {
      this.#open("home");
    } else if (event.type === "select") {
      const now = (this.#options.now ?? Date.now)();
      const repeat = now - this.#openedAt < REPEAT_MS;
      this.#openedAt = now;
      if (!repeat) this.#open(clickPage(this.#status));
    } else if (!this.#inMenu) {
      this.#showMenu(event.x, event.y);
    }
  }

  #showMenu(x: number, y: number): void {
    const { shell, server, trace } = this.#options;
    if (!this.#status) return;
    const items = menuOf(this.#status);
    trace?.(`menu: ${items.map((i) => (i === "separator" ? "-" : i.label)).join(", ")}`);
    this.#inMenu = true;
    let choice: Choice | null;
    try {
      choice = shell.menu(items, x, y, () => server.gone());
    } finally {
      this.#inMenu = false;
    }
    trace?.(`chosen: ${choice ?? "nothing"}`);
    if (server.gone()) this.close();
    else if (choice === "open") this.#open("home");
    else if (choice === "waiting" || choice === "unfinished") this.#open("approvals");
    else if (choice === "updates") this.#open("updates");
    else if (choice === "quit") void this.#quit();
  }

  #open(page: Page): void {
    this.#options.server.open(page).catch(() => this.#options.trace?.("could not open the page"));
  }

  async #quit(): Promise<void> {
    const accepted = await this.#options.server.quit().catch(() => false);
    if (accepted) this.close();
    else this.#options.trace?.("quit was not accepted");
  }

  close(): void {
    if (this.#closed) return;
    this.#closed = true;
    this.#options.shell.remove();
    this.#options.trace?.("removed");
    this.#options.exit();
  }
}
