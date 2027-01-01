<script setup lang="ts">
import { type DraftStatus, DraftStatusSchema } from "@otm/shared";
import { CheckCheck, CircleCheck } from "@lucide/vue";
import { computed, nextTick, ref, watch } from "vue";
import { useRoute } from "vue-router";

import AppIcon from "../components/AppIcon.vue";
import ApproveDialog from "../components/ApproveDialog.vue";
import ConfirmDialog from "../components/ConfirmDialog.vue";
import DraftCard from "../components/DraftCard.vue";
import DraftResult from "../components/DraftResult.vue";
import EntryChange from "../components/EntryChange.vue";
import KeyHint from "../components/KeyHint.vue";
import MessageBox from "../components/MessageBox.vue";
import PageState from "../components/PageState.vue";
import { useEntryList } from "../composables/useEntryList.ts";
import { useLayer } from "../composables/useLayer.ts";
import { usePolling } from "../composables/usePolling.ts";
import { announce } from "../lib/announce.ts";
import type { Actions } from "../lib/commands.ts";
import { afterRemoval } from "../lib/focus.ts";
import {
  describeDraft,
  draftTitle,
  formatDateTime,
  STATUS_LABELS,
  statusLabel,
  statusTone,
} from "../lib/format.ts";
import { guard, keyText } from "../lib/keys.ts";
import { useCompaniesStore } from "../stores/companies.ts";
import { useDraftsStore } from "../stores/drafts.ts";
import { useSettingsStore } from "../stores/settings.ts";
import { useStatusStore } from "../stores/status.ts";

const store = useDraftsStore();
const settings = useSettingsStore();
const companies = useCompaniesStore();
const route = useRoute();

const tab = ref("waiting");
const company = ref("");
const historyStatus = ref<DraftStatus | "">("");
const approving = ref<string[] | null>(null);

usePolling(() => store.refresh(), 5);
void settings.load();
void companies.load();
// The count in the menu follows as soon as an entry is approved or rejected.
const status = useStatusStore();
watch(
  () => [Object.keys(store.handled).length, store.unsure.length].join(),
  () => void status.refresh(),
);

const companyOptions = computed(() => {
  const names = new Set([
    ...(companies.companies ?? []).map((item) => item.name),
    ...store.items.map((draft) => draft.company),
  ]);
  return [
    { value: "", label: "All companies" },
    ...[...names].map((n) => ({ value: n, label: n })),
  ];
});
const statusOptions = [
  { value: "", label: "All results" },
  ...DraftStatusSchema.options
    .filter((value) => value !== "draft")
    .map((value) => ({ value, label: STATUS_LABELS[value] })),
];

const inCompany = (name: string) => !company.value || company.value === name;
const unsure = computed(() => store.unsure.filter((draft) => inCompany(draft.company)));
const waiting = computed(() => store.waiting.filter((draft) => inCompany(draft.company)));
/** Only what the filter shows can be approved together. */
const selected = computed(() =>
  waiting.value.filter((draft) => store.selected[draft.id]).map((draft) => draft.id),
);
const forYou = computed(
  () => store.items.filter((d) => d.status === "draft" || d.status === "unknown").length,
);
const pinNeeded = computed(() => !!settings.settings?.approvalPinEnabled);

/** The button and Ctrl+A both come here: approval is always asked once more. */
async function approve(id: string): Promise<void> {
  if (!settings.settings) await settings.load();
  approving.value = [id];
}

async function save(id: string): Promise<void> {
  if (await store.saveEdit(id)) guard.changed();
}

const page = ref<{ $el: HTMLElement } | null>(null);
const root = computed(() => page.value?.$el ?? null);
const list = useEntryList(root);
const focusEntry = async (id: string) => {
  await nextTick();
  document.getElementById(`entry-${id}`)?.focus();
};
/** Back to the entry the dialog was about, never on to another one. */
function dialogGone(): void {
  if (lastAsked) void focusEntry(lastAsked);
}
let lastAsked = "";
watch(approving, (ids) => {
  if (ids) lastAsked = ids.length === 1 ? ids[0]! : "";
});

async function dismiss(id: string): Promise<void> {
  const index = list.items().findIndex((entry) => entry.dataset["id"] === id);
  const count = list.items().length;
  store.dismiss(id);
  await nextTick();
  if (list.items().length < count) list.focusAt(afterRemoval(index, count));
  else void focusEntry(id);
}

/** A key press must not approve what has not been on screen down to its buttons. */
function seenToTheEnd(entry: HTMLElement): boolean {
  const actions = entry.querySelector("[data-actions]");
  if (!actions) return false;
  const foot = document.querySelector<HTMLElement>(".keybar")?.offsetHeight ?? 0;
  if (actions.getBoundingClientRect().bottom <= window.innerHeight - foot + 1) return true;
  actions.scrollIntoView({ block: "end" });
  announce(`Check the whole entry, then press ${keyText("accept")} again.`);
  return false;
}

function acceptOne(id: string, entry: HTMLElement): void {
  if (!store.open[id]) return announce("Open the entry first, with Enter, and check it.");
  if (!guard.settled() || !seenToTheEnd(entry)) return;
  if (store.canApprove(id) || store.canFinish(id)) void approve(id);
  else if (store.changedSinceSeen(id)) announce("This entry changed. Check the new version first.");
  else announce("This entry cannot be approved yet.");
}

const discarding = ref("");
/** One step back: the question, then the edit form, then the entry. */
function back(id: string): void {
  if (store.rejecting[id]) delete store.rejecting[id];
  else if (store.editing[id]) {
    if (store.isDirty(id)) discarding.value = id;
    else store.cancelEdit(id);
  } else {
    store.toggle(id);
    void focusEntry(id);
  }
}
function discard(): void {
  store.cancelEdit(discarding.value);
  discarding.value = "";
}

function entryActions(target: HTMLElement | null): Actions {
  if (!list.onList(target)) return {};
  const actions = list.actions(target);
  const entry = list.current(target);
  const id = entry?.dataset["id"] ?? "";
  const onEntry = !!entry && entry === target;

  if (tab.value === "history") {
    if (!entry) return actions;
    const details = entry.querySelector("details");
    if (onEntry) actions.open = { run: () => details && (details.open = true) };
    if (details?.open) actions.back = { run: () => (details.open = false) };
    return actions;
  }

  const draft = id ? store.find(id) : undefined;
  if (entry && draft && store.open[id]) actions.back = { run: () => back(id) };
  if (store.editing[id]) {
    actions.accept = { run: () => void save(id), hint: "Save" };
    return actions;
  }
  const chosen = selected.value;
  if (chosen.length) {
    actions.accept = {
      hint: `Approve ${chosen.length} selected`,
      run: () => guard.settled() && (approving.value = chosen),
    };
  }
  if (!entry || !draft) return actions;
  if (onEntry && !store.open[id]) {
    actions.open = {
      run: () => {
        store.toggle(id);
        void nextTick(() => entry.scrollIntoView({ block: "nearest" }));
      },
    };
  }
  if (draft.status !== "draft" && draft.status !== "unknown") return actions;
  if (onEntry && store.open[id] && store.changedSinceSeen(id)) {
    actions.open = {
      hint: "I have checked it",
      run: () => guard.settled() && store.markSeen(id),
    };
  }
  if (onEntry && draft.status === "draft") {
    actions.select = {
      run: () => {
        if (store.canApprove(id)) store.selected[id] = !store.selected[id];
        else announce("Open the entry and check it before selecting it.");
      },
    };
  }
  if (!chosen.length) {
    const hint = draft.status === "unknown" ? "Check and finish" : "Approve";
    actions.accept = { hint, run: () => acceptOne(id, entry) };
  }
  if (draft.status === "draft" && draft.after && store.open[id]) {
    actions.edit = { run: () => store.startEdit(id) };
  }
  actions.remove = {
    hint: "Reject",
    run: () => guard.settled() && store.askReject(id),
  };
  return actions;
}
useLayer({ actions: entryActions });

function loadHistory(more = false): void {
  const filter: { status?: DraftStatus; company?: string } = {};
  if (historyStatus.value) filter.status = historyStatus.value;
  if (company.value) filter.company = company.value;
  void store.loadHistory(filter, more);
}
watch(
  () => route.query["tab"],
  (wanted) => (tab.value = wanted === "history" ? "history" : "waiting"),
  { immediate: true },
);
// At once too: a link or a reload can open the page on History, which is then already chosen here.
watch(
  [tab, company, historyStatus],
  () => {
    if (tab.value === "history") loadHistory();
  },
  { immediate: true },
);

const whenLoaded = () =>
  new Promise<void>((done) => {
    if (store.loaded) return done();
    const stop = watch(
      () => store.loaded,
      () => {
        stop();
        done();
      },
    );
  });

// A link from an AI app names one entry: open it, or say why it cannot be.
const linkProblem = ref("");
watch(
  () => route.query["draft"],
  async (id) => {
    linkProblem.value = "";
    if (typeof id !== "string" || !id) return;
    tab.value = "waiting";
    company.value = "";
    const result = await store.openLinked(id);
    if (result === "gone") linkProblem.value = "The entry in your link no longer exists.";
    if (result === "error") linkProblem.value = "The entry in your link could not be opened.";
    if (result === "handled") {
      linkProblem.value = "The entry in your link was already handled. Its result is shown below.";
    }
    // The entry is on screen only once the list has loaded.
    await whenLoaded();
    await nextTick();
    const entry = document.getElementById(`entry-${id}`);
    entry?.focus({ preventScroll: true });
    entry?.scrollIntoView();
  },
  { immediate: true },
);
</script>

<template>
  <q-page ref="page" class="page">
    <h1>Approvals</h1>
    <div class="toolbar">
      <q-tabs v-model="tab" no-caps inline-label dense align="left">
        <q-tab name="waiting" :label="`Waiting (${forYou})`" />
        <q-tab name="history" label="History" />
      </q-tabs>
      <q-space />
      <q-select
        v-model="company"
        outlined
        dense
        emit-value
        map-options
        class="filter"
        label="Company"
        :options="companyOptions"
      />
      <q-select
        v-if="tab === 'history'"
        v-model="historyStatus"
        outlined
        dense
        emit-value
        map-options
        class="filter"
        label="Result"
        :options="statusOptions"
      />
    </div>

    <MessageBox v-if="linkProblem" kind="warning" class="q-mb-md">{{ linkProblem }}</MessageBox>

    <PageState
      v-if="tab === 'waiting'"
      :loading="!store.loaded"
      :error="store.error"
      @retry="store.refresh()"
    >
      <section v-if="unsure.length" aria-labelledby="unsure">
        <h2 id="unsure">Not finished: check in Tally</h2>
        <DraftCard
          v-for="draft in unsure"
          :key="draft.id"
          :draft="draft"
          @approve="approve"
          @save="save"
          @dismiss="dismiss"
        />
      </section>

      <div v-if="!waiting.length && !unsure.length" class="empty" role="status">
        <AppIcon :icon="CircleCheck" :size="28" />
        <h2>Nothing is waiting for you</h2>
        <p>When an AI app prepares an entry, it appears here by itself.</p>
      </div>
      <template v-if="waiting.length">
        <div class="bulk">
          <span class="muted">
            {{
              selected.length
                ? `${selected.length} selected`
                : "Open entries to check them. Checked entries can be approved together."
            }}
          </span>
          <q-btn
            unelevated
            no-caps
            color="primary"
            :disable="!selected.length"
            @click="approving = selected"
          >
            <AppIcon :icon="CheckCheck" />
            <span>Approve selected ({{ selected.length }})</span>
            <KeyHint v-if="selected.length" id="accept" />
          </q-btn>
        </div>
        <DraftCard
          v-for="draft in waiting"
          :key="draft.id"
          :draft="draft"
          @approve="approve"
          @save="save"
          @dismiss="dismiss"
        />
        <p v-if="store.waitingTotal > 200" class="muted">
          Showing 200 of {{ store.waitingTotal }}. Approve or reject some to see the rest.
        </p>
      </template>
    </PageState>

    <PageState
      v-else
      :loading="store.historyLoading && !store.history.length"
      :error="store.historyError"
      @retry="loadHistory()"
    >
      <div v-if="!store.history.length" class="empty">
        <h2>Nothing here yet</h2>
        <p>Entries you approve or reject are listed here.</p>
      </div>
      <article
        v-for="draft in store.history"
        :key="draft.id"
        data-entry
        tabindex="0"
        class="card entry-card"
        :class="`entry-card--${draft.operation}`"
        :aria-label="`${draftTitle(draft)} ${describeDraft(draft)} ${statusLabel(draft)}`"
      >
        <h3 class="card__title">
          <span class="chip" :class="`chip--${draft.operation}`">{{ draftTitle(draft) }}</span>
          <span class="chip" :class="`chip--${statusTone(draft)}`">{{ statusLabel(draft) }}</span>
        </h3>
        <div class="figures">{{ describeDraft(draft) }}</div>
        <div class="meta">
          {{ draft.company }} · Asked by {{ draft.originClient }} ·
          {{ formatDateTime(draft.updatedAt) }}
        </div>
        <DraftResult :draft="draft" />
        <details>
          <summary>Show the entry</summary>
          <EntryChange
            :target="draft.target"
            :operation="draft.operation"
            :before="draft.before"
            :after="draft.after"
          />
        </details>
      </article>
      <q-btn
        v-if="store.hasMoreHistory"
        outline
        no-caps
        label="Show more"
        :loading="store.historyLoading"
        @click="loadHistory(true)"
      />
    </PageState>

    <ApproveDialog
      :ids="approving"
      :pin-needed="pinNeeded"
      @close="approving = null"
      @hidden="dialogGone"
    />
    <ConfirmDialog
      :open="!!discarding"
      title="Discard your changes?"
      confirm-label="Discard"
      @cancel="discarding = ''"
      @confirm="discard"
    >
      <p>What you typed in this entry is not saved yet.</p>
    </ConfirmDialog>
  </q-page>
</template>
