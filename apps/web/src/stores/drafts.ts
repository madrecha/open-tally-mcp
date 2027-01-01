/**
 * Entries waiting for approval, and the history.
 *
 * `seen` holds the revision of each entry the user has had on screen in full. Approval sends that
 * number, never a newer one that arrived in the background.
 */
import {
  type Draft,
  type DraftEditRequest,
  DraftListResponseSchema,
  DraftResponseSchema,
  type DraftStatus,
} from "@otm/shared";
import { defineStore } from "pinia";
import { computed, ref } from "vue";

import { ApiFailure, messageOf, query, request } from "../api/client.ts";
import { type LedgerForm, toLedgerForm, toLedgerInput } from "../lib/ledgerForm.ts";
import { type StockItemForm, toStockItemForm, toStockItemInput } from "../lib/stockItemForm.ts";
import { toVoucherForm, toVoucherInput, type VoucherForm } from "../lib/voucherForm.ts";

export type Editing = { revision: number; errors: string[]; original: string } & (
  | { target: "voucher"; form: VoucherForm }
  | { target: "ledger"; form: LedgerForm }
  | { target: "stock_item"; form: StockItemForm }
);

export interface Notice {
  kind: "error" | "warning";
  text: string;
}

export type ApproveOutcome =
  | { ok: true; draft: Draft }
  /** `stop`: the same would happen to the next entry too, for example a wrong PIN. */
  | { ok: false; message: string; stop: boolean };

const FINISHED = "posted,failed,rejected,unknown,approved,posting";
const OPEN_STATUSES: readonly DraftStatus[] = ["draft", "unknown", "approved", "posting"];
const PAGE = 50;
const CHANGED_TEXT =
  "This entry changed while you were looking at it. Check the new version before you approve.";

export const hasErrors = (draft: Draft): boolean =>
  draft.validationMessages.some((message) => message.level === "error");

export const useDraftsStore = defineStore("drafts", () => {
  const items = ref<Draft[]>([]);
  const loaded = ref(false);
  const error = ref("");
  const waitingTotal = ref(0);

  const open = ref<Record<string, boolean>>({});
  const seen = ref<Record<string, number>>({});
  const selected = ref<Record<string, boolean>>({});
  const editing = ref<Record<string, Editing>>({});
  const busy = ref<Record<string, boolean>>({});
  /** Entries for which "reject?" is being asked. */
  const rejecting = ref<Record<string, boolean>>({});
  const notices = ref<Record<string, Notice>>({});
  /** Approved or rejected here: stays on screen with its result until dismissed. */
  const handled = ref<Record<string, boolean>>({});

  const history = ref<Draft[]>([]);
  const historyTotal = ref(0);
  const historyFetched = ref(0);
  const historyError = ref("");
  const historyLoading = ref(false);

  const find = (id: string): Draft | undefined => items.value.find((draft) => draft.id === id);
  const address = (id: string) => `/api/drafts/${encodeURIComponent(id)}`;

  function put(draft: Draft): void {
    const index = items.value.findIndex((item) => item.id === draft.id);
    if (index < 0) items.value.push(draft);
    else items.value[index] = draft;
  }

  const fetchDraft = async (id: string): Promise<Draft> =>
    (await request("GET", address(id), DraftResponseSchema)).draft;

  let refreshRound = 0;

  async function refresh(): Promise<void> {
    const round = ++refreshRound;
    try {
      const lists = await Promise.all(
        OPEN_STATUSES.map((status) =>
          request("GET", `/api/drafts${query({ status, limit: 200 })}`, DraftListResponseSchema),
        ),
      );
      const fresh = new Map<string, Draft>();
      for (const list of lists) for (const draft of list.drafts) fresh.set(draft.id, draft);

      // Entries the user is working on stay, even after they left the waiting list.
      const kept = items.value.filter(
        (draft) =>
          !fresh.has(draft.id) &&
          (handled.value[draft.id] || editing.value[draft.id] || open.value[draft.id]),
      );
      const moved = await Promise.all(kept.map((draft) => fetchDraft(draft.id).catch(() => draft)));
      // A newer refresh has already answered.
      if (round !== refreshRound) return;
      for (const draft of moved) fresh.set(draft.id, draft);
      // An answer that is older than what we hold (an action just finished) does not win.
      for (const current of items.value) {
        const next = fresh.get(current.id);
        if (busy.value[current.id]) fresh.set(current.id, current);
        else if (next && next.updatedAt < current.updatedAt) fresh.set(current.id, current);
      }
      items.value = [...fresh.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      waitingTotal.value = lists[0]?.total ?? 0;
      for (const id of Object.keys(selected.value)) {
        if (!canApprove(id)) delete selected.value[id];
      }
      error.value = "";
      loaded.value = true;
    } catch (failure) {
      error.value = messageOf(failure);
    }
  }

  /** Call when the user has the whole, current entry on screen. */
  function markSeen(id: string): void {
    const draft = find(id);
    if (!draft) return;
    seen.value[id] = draft.revision;
    delete notices.value[id];
  }

  function toggle(id: string): void {
    if (open.value[id]) {
      delete open.value[id];
      delete rejecting.value[id];
      return;
    }
    open.value[id] = true;
    // A changed entry keeps asking until the user confirms they looked again.
    if (seen.value[id] === undefined) markSeen(id);
  }

  const changedSinceSeen = (id: string): boolean => {
    const draft = find(id);
    return draft !== undefined && seen.value[id] !== undefined && seen.value[id] !== draft.revision;
  };

  function canApprove(id: string): boolean {
    const draft = find(id);
    return (
      draft !== undefined &&
      draft.status === "draft" &&
      seen.value[id] === draft.revision &&
      !hasErrors(draft) &&
      !editing.value[id] &&
      !busy.value[id]
    );
  }

  /** For an entry whose result is not known: the app looks in Tally before it posts again. */
  function canFinish(id: string): boolean {
    const draft = find(id);
    return draft?.status === "unknown" && seen.value[id] === draft.revision && !busy.value[id];
  }

  /** Opens the entry an AI app linked to. */
  async function openLinked(id: string): Promise<"open" | "handled" | "gone" | "error"> {
    let draft: Draft;
    try {
      draft = await fetchDraft(id);
    } catch (failure) {
      return failure instanceof ApiFailure && failure.status === 404 ? "gone" : "error";
    }
    put(draft);
    open.value[id] = true;
    if (seen.value[id] === undefined) markSeen(id);
    if (OPEN_STATUSES.includes(draft.status)) return "open";
    handled.value[id] = true;
    return "handled";
  }

  async function reload(id: string): Promise<Draft | null> {
    try {
      const draft = await fetchDraft(id);
      put(draft);
      return draft;
    } catch {
      return null;
    }
  }

  async function approve(id: string, pin?: string): Promise<ApproveOutcome> {
    const revision = seen.value[id];
    if (busy.value[id] || revision === undefined) {
      return { ok: false, message: "Open the entry first.", stop: false };
    }
    busy.value[id] = true;
    delete notices.value[id];
    const shown = new Set(find(id)?.validationMessages.map((item) => item.message));
    try {
      const body = pin ? { revision, pin } : { revision };
      const answer = await request("POST", `${address(id)}/approve`, DraftResponseSchema, body);
      put(answer.draft);
      handled.value[id] = true;
      open.value[id] = true;
      delete selected.value[id];
      return { ok: true, draft: answer.draft };
    } catch (failure) {
      const status = failure instanceof ApiFailure ? failure.status : 0;
      let message = messageOf(failure);
      delete selected.value[id];
      if (status === 409) {
        await reload(id);
        open.value[id] = true;
        const now = find(id);
        const added = (now?.validationMessages ?? []).filter((item) => !shown.has(item.message));
        // A warning that appeared since, such as a likely second copy, is said outright.
        const changed = now?.revision !== revision ? CHANGED_TEXT : message;
        const text = added.length
          ? `Nothing was posted. New warning: ${added.map((item) => item.message).join(" ")} ` +
            "Check the entry again, then approve it if it is right."
          : changed;
        notices.value[id] = { kind: "warning", text };
      } else if (status === 503) {
        // Tally could not be asked, so the app did not post anything.
        await reload(id);
        message = `${message} Nothing was posted. Check that Tally is open, then try again.`;
        notices.value[id] = { kind: "warning", text: message };
      } else if (status === 0 || status >= 500) {
        // We cannot tell whether it went through. Ask before anyone presses Approve again.
        const now = await reload(id);
        message =
          now?.status === "draft"
            ? "The approval did not go through. The entry is still waiting."
            : "We could not confirm the result. Check this entry, and Tally, before doing more.";
        if (now && now.status !== "draft") handled.value[id] = true;
        notices.value[id] = { kind: "warning", text: message };
      } else {
        await reload(id);
        notices.value[id] = { kind: "error", text: message };
      }
      const stop = [0, 401, 403, 429, 503].includes(status);
      return { ok: false, message, stop };
    } finally {
      delete busy.value[id];
    }
  }

  /** One request each, in the order given. */
  async function approveMany(ids: readonly string[], pin?: string) {
    const results: { id: string; outcome: ApproveOutcome }[] = [];
    for (const id of ids) {
      if (!canApprove(id) && !canFinish(id)) {
        const message = "Skipped: it changed or is no longer waiting. Open it and check again.";
        notices.value[id] = { kind: "warning", text: `Nothing was posted. ${message}` };
        results.push({ id, outcome: { ok: false, message, stop: false } });
        continue;
      }
      const outcome = await approve(id, pin);
      results.push({ id, outcome });
      if (!outcome.ok && outcome.stop) break;
    }
    return results;
  }

  async function reject(id: string, reason: string): Promise<boolean> {
    if (busy.value[id]) return false;
    busy.value[id] = true;
    delete notices.value[id];
    try {
      const body = reason.trim() ? { reason: reason.trim() } : {};
      const answer = await request("POST", `${address(id)}/reject`, DraftResponseSchema, body);
      put(answer.draft);
      handled.value[id] = true;
      delete selected.value[id];
      delete editing.value[id];
      delete rejecting.value[id];
      return true;
    } catch (failure) {
      await reload(id);
      notices.value[id] = { kind: "error", text: messageOf(failure) };
      return false;
    } finally {
      delete busy.value[id];
    }
  }

  function startEdit(id: string): void {
    const draft = find(id);
    if (!draft || draft.status !== "draft") return;
    delete selected.value[id];
    delete rejecting.value[id];
    const base = { revision: draft.revision, errors: [] };
    if (draft.target === "voucher" && draft.after) {
      const form = toVoucherForm(draft.after);
      editing.value[id] = { ...base, original: JSON.stringify(form), target: "voucher", form };
    } else if (draft.target === "ledger" && draft.after) {
      const form = toLedgerForm(draft.after);
      editing.value[id] = { ...base, original: JSON.stringify(form), target: "ledger", form };
    } else if (draft.target === "stock_item" && draft.after) {
      const form = toStockItemForm(draft.after);
      editing.value[id] = { ...base, original: JSON.stringify(form), target: "stock_item", form };
    }
  }

  /** True when the edit form holds something the user typed. */
  const isDirty = (id: string): boolean => {
    const edit = editing.value[id];
    return !!edit && JSON.stringify(edit.form) !== edit.original;
  };

  /** Shows the question before rejecting. Nothing is sent yet. */
  function askReject(id: string): void {
    const draft = find(id);
    if (!draft || (draft.status !== "draft" && draft.status !== "unknown")) return;
    if (editing.value[id] || busy.value[id]) return;
    if (!open.value[id]) toggle(id);
    rejecting.value[id] = true;
  }

  /** A version that arrived while editing still has to be checked. */
  function cancelEdit(id: string): void {
    delete editing.value[id];
  }

  /** The user chose the version shown above their edit. */
  function useNewVersion(id: string): void {
    cancelEdit(id);
    markSeen(id);
  }

  /** After a conflict: the user has seen the new version and still wants their own. */
  function keepMine(id: string): void {
    const draft = find(id);
    const edit = editing.value[id];
    if (!draft || !edit) return;
    edit.revision = draft.revision;
    delete notices.value[id];
  }

  async function saveEdit(id: string): Promise<boolean> {
    const edit = editing.value[id];
    if (!edit || busy.value[id]) return false;
    let body: DraftEditRequest;
    if (edit.target === "voucher") {
      const result = toVoucherInput(edit.form);
      if (!result.ok) {
        edit.errors = result.errors;
        return false;
      }
      body = { target: "voucher", revision: edit.revision, after: result.input };
    } else if (edit.target === "stock_item") {
      const result = toStockItemInput(edit.form);
      if (!result.ok) {
        edit.errors = result.errors;
        return false;
      }
      body = { target: "stock_item", revision: edit.revision, after: result.input };
    } else {
      const draft = find(id);
      const original = draft?.target === "ledger" ? (draft.after ?? undefined) : undefined;
      const result = toLedgerInput(edit.form, original);
      if (!result.ok) {
        edit.errors = result.errors;
        return false;
      }
      body = { target: "ledger", revision: edit.revision, after: result.input };
    }
    edit.errors = [];
    busy.value[id] = true;
    delete notices.value[id];
    try {
      const answer = await request("PUT", address(id), DraftResponseSchema, body);
      put(answer.draft);
      delete editing.value[id];
      seen.value[id] = answer.draft.revision;
      return true;
    } catch (failure) {
      if (failure instanceof ApiFailure && failure.status === 409) {
        await reload(id);
        const text = `${failure.message} Your changes are not saved. The new version is shown below.`;
        notices.value[id] = { kind: "warning", text };
      } else {
        edit.errors = [messageOf(failure)];
      }
      return false;
    } finally {
      delete busy.value[id];
    }
  }

  function dismiss(id: string): void {
    delete handled.value[id];
    delete notices.value[id];
    delete open.value[id];
    const draft = find(id);
    if (draft && !OPEN_STATUSES.includes(draft.status)) {
      items.value = items.value.filter((item) => item.id !== id);
    }
  }

  async function loadHistory(filter: { status?: DraftStatus; company?: string }, more = false) {
    historyLoading.value = true;
    const offset = more ? historyFetched.value : 0;
    try {
      const { status, company } = filter;
      const statuses = status ?? FINISHED;
      const path = `/api/drafts${query({ statuses, company, limit: PAGE, offset })}`;
      const answer = await request("GET", path, DraftListResponseSchema);
      history.value = more ? [...history.value, ...answer.drafts] : answer.drafts;
      historyFetched.value = offset + answer.drafts.length;
      historyTotal.value = answer.total;
      historyError.value = "";
    } catch (failure) {
      historyError.value = messageOf(failure);
    } finally {
      historyLoading.value = false;
    }
  }

  const hasMoreHistory = computed(() => historyFetched.value < historyTotal.value);
  const selectedIds = computed(() =>
    items.value.filter((draft) => selected.value[draft.id]).map((draft) => draft.id),
  );
  const waiting = computed(() => items.value.filter((draft) => draft.status !== "unknown"));
  const unsure = computed(() => items.value.filter((draft) => draft.status === "unknown"));

  return {
    items,
    waiting,
    unsure,
    loaded,
    error,
    waitingTotal,
    open,
    seen,
    selected,
    selectedIds,
    editing,
    busy,
    rejecting,
    askReject,
    isDirty,
    notices,
    handled,
    history,
    historyError,
    historyLoading,
    hasMoreHistory,
    find,
    refresh,
    toggle,
    markSeen,
    changedSinceSeen,
    canApprove,
    canFinish,
    openLinked,
    approve,
    approveMany,
    reject,
    startEdit,
    cancelEdit,
    useNewVersion,
    keepMine,
    saveEdit,
    dismiss,
    loadHistory,
  };
});
