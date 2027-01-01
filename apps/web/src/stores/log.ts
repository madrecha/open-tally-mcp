import {
  type LogDeleteRequest,
  LogDeleteResponseSchema,
  type LogEntry,
  LogListResponseSchema,
  type Operation,
} from "@otm/shared";
import { defineStore } from "pinia";
import { computed, reactive, ref } from "vue";

import { messageOf, query, request } from "../api/client.ts";

const PAGE = 200;

export interface LogFilters {
  company: string;
  operation: Operation | "";
  outcome: LogEntry["outcome"] | "";
  from: string;
  to: string;
  search: string;
}

function searchable(entry: LogEntry): (string | null | undefined)[] {
  const texts: (string | null | undefined)[] = [
    entry.originClient,
    entry.message,
    entry.approvedBy,
    entry.company,
  ];
  for (const side of [entry.before, entry.after]) {
    if (!side) continue;
    if ("lines" in side) {
      texts.push(side.narration, side.voucherNumber, ...side.lines.map((line) => line.ledger));
      for (const item of side.items ?? []) texts.push(item.item, item.ledger);
      texts.push(side.reference, side.party?.gstin);
    } else texts.push(side.name);
  }
  return texts;
}

/** The text search is done here; the other filters are done by the app. */
export function matches(entry: LogEntry, search: string): boolean {
  const needle = search.trim().toLowerCase();
  return !needle || searchable(entry).some((text) => text?.toLowerCase().includes(needle));
}

export const useLogStore = defineStore("log", () => {
  const entries = ref<LogEntry[] | null>(null);
  const total = ref(0);
  const error = ref("");
  const loading = ref(false);
  const selected = ref<Record<string, boolean>>({});
  const filters = reactive<LogFilters>({
    company: "",
    operation: "",
    outcome: "",
    from: "",
    to: "",
    search: "",
  });

  async function load(more = false): Promise<void> {
    loading.value = true;
    const offset = more ? (entries.value?.length ?? 0) : 0;
    try {
      const { company, from, to, operation, outcome } = filters;
      const params = { company, from, to, operation, outcome, limit: PAGE, offset };
      const path = `/api/log${query(params)}`;
      const answer = await request("GET", path, LogListResponseSchema);
      entries.value = more ? [...(entries.value ?? []), ...answer.entries] : answer.entries;
      total.value = answer.total;
      if (!more) selected.value = {};
      error.value = "";
    } catch (failure) {
      error.value = messageOf(failure);
    } finally {
      loading.value = false;
    }
  }

  const visible = computed(() =>
    (entries.value ?? []).filter((entry) => matches(entry, filters.search)),
  );
  const hasMore = computed(() => (entries.value?.length ?? 0) < total.value);
  /** Only entries the user can see on screen can be deleted as "chosen". */
  const selectedIds = computed(() =>
    visible.value.filter((entry) => selected.value[entry.id]).map((entry) => entry.id),
  );

  const removeError = ref("");
  /** What could not be removed, when the app says so. */
  const removeNote = ref("");

  /** Returns how many were deleted, or `null` if it did not work. */
  async function remove(body: LogDeleteRequest): Promise<number | null> {
    if (loading.value) return null;
    removeError.value = "";
    removeNote.value = "";
    try {
      const answer = await request("POST", "/api/log/delete", LogDeleteResponseSchema, body);
      await load();
      removeNote.value = answer.message ?? "";
      return answer.deleted;
    } catch (failure) {
      removeError.value = messageOf(failure);
      return null;
    }
  }

  return {
    removeError,
    removeNote,
    entries,
    total,
    error,
    loading,
    filters,
    selected,
    selectedIds,
    visible,
    hasMore,
    load,
    remove,
  };
});
