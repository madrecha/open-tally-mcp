import { beforeEach, expect, test } from "bun:test";

import { TrayController, type Server, type Shell } from "./controller.ts";
import type { Choice, MenuItem, Page, TrayStatus, View } from "./view.ts";

let calls: string[];
let status: TrayStatus;
let opened: Page[];
let ready: boolean;
let present: boolean;
let sizeChanged: boolean;
let gone: boolean;
let failing: boolean;
let quitAccepted: boolean;
let choice: Choice | null;
let items: MenuItem[];
let whileMenuOpen: () => void;
let exits: number;
let now: number;
let controller: TrayController;

const shell: Shell = {
  add(view: View) {
    calls.push(`add ${view.picture}`);
    return (present = ready);
  },
  update(view: View) {
    calls.push(`update ${view.picture}`);
    return present;
  },
  resize: () => sizeChanged,
  menu(shown, _x, _y, isGone) {
    items = shown;
    whileMenuOpen();
    return isGone() ? null : choice;
  },
  notify: ({ title }) => void calls.push(`notify ${title}`),
  remove: () => void calls.push("remove"),
};

const server: Server = {
  status: () => (failing ? Promise.reject(new Error("no reply")) : Promise.resolve(status)),
  open: (page) => {
    opened.push(page);
    return Promise.resolve();
  },
  quit: () => {
    calls.push("quit");
    return Promise.resolve(quitAccepted);
  },
  gone: () => gone,
};

beforeEach(() => {
  calls = [];
  opened = [];
  status = { waiting: 0, unfinished: 0, tally: "unknown" };
  ready = true;
  present = false;
  sizeChanged = false;
  gone = false;
  failing = false;
  quitAccepted = true;
  choice = null;
  whileMenuOpen = () => {};
  exits = 0;
  now = 10_000;
  controller = new TrayController({ shell, server, exit: () => void exits++, now: () => now });
});

const menu = () => controller.handle({ type: "menu", x: 1, y: 2 });

test("the icon is added once and changed only when it should look different", async () => {
  await controller.tick();
  await controller.tick();
  status = { ...status, waiting: 2 };
  await controller.tick();
  status = { ...status, waiting: 0 };
  await controller.tick();
  expect(calls).toEqual(["add plain", "update waiting", "update plain"]);
});

test("adding is tried again until the taskbar is ready", async () => {
  ready = false;
  await controller.tick();
  await controller.tick();
  ready = true;
  await controller.tick();
  await controller.tick();
  expect(calls).toEqual(["add plain", "add plain", "add plain"]);
});

test("an icon that has disappeared is added again", async () => {
  await controller.tick();
  present = false;
  status = { ...status, waiting: 1 };
  await controller.tick();
  await controller.tick();
  expect(calls).toEqual(["add plain", "update waiting", "add waiting"]);
});

test("Explorer restarting adds it again at once", async () => {
  await controller.tick();
  controller.handle({ type: "taskbar" });
  expect(calls).toEqual(["add plain", "add plain"]);
});

test("a new taskbar icon size redraws it", async () => {
  await controller.tick();
  sizeChanged = true;
  await controller.tick();
  expect(calls).toEqual(["add plain", "update plain"]);
});

test("a click opens the page, and Enter reporting twice opens it once", async () => {
  await controller.tick();
  controller.handle({ type: "select" });
  now += 10;
  controller.handle({ type: "select" });
  now += 1000;
  status = { ...status, waiting: 1 };
  await controller.tick();
  controller.handle({ type: "select" });
  expect(opened).toEqual(["home", "approvals"]);
});

test.each([
  ["open", "home"],
  ["waiting", "approvals"],
  ["updates", "updates"],
] as const)("menu %s opens %s", async (chosen, page) => {
  await controller.tick();
  choice = chosen;
  menu();
  expect(opened).toEqual([page]);
});

test("the menu follows the status, and a second one is not opened over it", async () => {
  status = { ...status, waiting: 3 };
  await controller.tick();
  let menus = 0;
  whileMenuOpen = () => {
    menus++;
    menu();
  };
  menu();
  expect(menus).toBe(1);
  expect(items).toContainEqual({ id: "waiting", label: "Entries waiting (3)" });
});

test("Quit asks the app to stop and removes the icon", async () => {
  await controller.tick();
  choice = "quit";
  menu();
  await Bun.sleep(0);
  expect(calls).toEqual(["add plain", "quit", "remove"]);
  expect(exits).toBe(1);
});

test("the icon stays when Quit is not accepted", async () => {
  await controller.tick();
  quitAccepted = false;
  choice = "quit";
  menu();
  await Bun.sleep(0);
  expect(controller.closed).toBe(false);
});

test("it goes as soon as the background process is gone", async () => {
  await controller.tick();
  gone = true;
  await controller.tick();
  await controller.tick();
  expect(calls).toEqual(["add plain", "remove"]);
  expect(exits).toBe(1);
});

test("it goes when the process stops while the menu is open", async () => {
  await controller.tick();
  choice = "open";
  whileMenuOpen = () => (gone = true);
  menu();
  expect(opened).toEqual([]);
  expect(calls).toEqual(["add plain", "remove"]);
});

test("it goes after three unanswered requests, not after one", async () => {
  await controller.tick();
  failing = true;
  await controller.tick();
  await controller.tick();
  failing = false;
  await controller.tick();
  failing = true;
  await controller.tick();
  await controller.tick();
  expect(controller.closed).toBe(false);
  await controller.tick();
  expect(controller.closed).toBe(true);
});

test("losing Tally notifies once, and again only after it has come back", async () => {
  const notices = () => calls.filter((c) => c.startsWith("notify")).length;
  const see = async (tally: TrayStatus["tally"], waiting = 0) => {
    status = { ...status, tally, waiting };
    await controller.tick();
    return notices();
  };
  expect(await see("unknown")).toBe(0);
  expect(await see("not_connected")).toBe(0);
  expect(await see("connected")).toBe(0);
  expect(await see("connected", 3)).toBe(0);
  expect(await see("not_connected", 3)).toBe(1);
  expect(await see("not_connected", 4)).toBe(1);
  expect(await see("connected")).toBe(1);
  expect(await see("not_connected")).toBe(2);
});

test("a click on the notification opens Home", async () => {
  status = { ...status, waiting: 2 };
  await controller.tick();
  controller.handle({ type: "notice" });
  expect(opened).toEqual(["home"]);
});
