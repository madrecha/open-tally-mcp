<script setup lang="ts">
import { type LogDeleteRequest, type LogEntry, type LogRetention } from "@otm/shared";
import { Trash2 } from "@lucide/vue";
import { computed, ref, watch } from "vue";

import AppIcon from "../components/AppIcon.vue";
import ConfirmDialog from "../components/ConfirmDialog.vue";
import DateField from "../components/DateField.vue";
import EntryChange from "../components/EntryChange.vue";
import MessageBox from "../components/MessageBox.vue";
import GuardedConfirm from "../components/GuardedConfirm.vue";
import PageState from "../components/PageState.vue";
import RetentionSelect from "../components/RetentionSelect.vue";
import { useEntryList } from "../composables/useEntryList.ts";
import { useLayer } from "../composables/useLayer.ts";
import { useGuardedSave } from "../composables/useGuardedSave.ts";
import type { Actions } from "../lib/commands.ts";
import { isIsoDate } from "../lib/dates.ts";
import {
  formatDate,
  formatDateTime,
  LOG_OUTCOME_LABELS,
  logDecision,
  logOutcomeLabel,
  logOutcomeTone,
  MODE_LABELS,
  OPERATION_LABELS,
  VOUCHER_TYPE_LABELS,
} from "../lib/format.ts";
import { useCompaniesStore } from "../stores/companies.ts";
import { useLogStore } from "../stores/log.ts";
import { useSettingsStore } from "../stores/settings.ts";

const store = useLogStore();
const settings = useSettingsStore();
const companies = useCompaniesStore();
void store.load();
void settings.load();
void companies.load();
const { filters } = store;
/** The store takes only real dates; a half-typed one waits. */
const dateFilter = (key: "from" | "to", value: string) => {
  if (value === "" || isIsoDate(value)) filters[key] = value;
};
watch(
  () => [filters.company, filters.operation, filters.outcome, filters.from, filters.to].join("|"),
  () => void store.load(),
);

const any = { value: "", label: "All" };
const companyOptions = computed(() => [
  any,
  ...(companies.companies ?? []).map(({ name }) => ({ value: name, label: name })),
]);
const operations = [
  any,
  ...Object.entries(OPERATION_LABELS).map(([value, label]) => ({ value, label })),
];
const outcomes = [
  any,
  ...Object.entries(LOG_OUTCOME_LABELS).map(([value, label]) => ({ value, label })),
];

const opened = ref<Record<string, boolean>>({});
const before = ref("");
const asking = ref<{ body: LogDeleteRequest; text: string } | null>(null);
const deleted = ref<number | null>(null);

function askSelected(): void {
  const ids = store.selectedIds;
  asking.value = { body: { ids }, text: `Delete the ${ids.length} chosen log records?` };
}
function askOlder(): void {
  if (!isIsoDate(before.value)) return;
  asking.value = {
    // The start of the chosen day on this computer.
    body: { before: new Date(`${before.value}T00:00:00`).toISOString() },
    text: `Delete all log records from before ${formatDate(before.value)}, in every company?`,
  };
}
function askAll(): void {
  asking.value = { body: { all: true }, text: "Delete the whole log, for every company?" };
}
const pin = ref("");
const pinNeeded = computed(() => !!settings.settings?.approvalPinEnabled);
const pinReady = computed(() => !pinNeeded.value || /^\d{4,8}$/.test(pin.value));

function cancel(): void {
  asking.value = null;
  pin.value = "";
  store.removeError = "";
}
/** The dialog stays open, showing why, if the app refuses. */
async function confirm(): Promise<void> {
  const body = asking.value?.body;
  if (!body || !pinReady.value) return;
  const count = await store.remove(pinNeeded.value ? { ...body, pin: pin.value } : body);
  if (count === null) return;
  deleted.value = count;
  cancel();
}
const guard = useGuardedSave(() => undefined);
const keep = (days: LogRetention) => void guard.apply({ logRetentionDays: days });

function title(entry: LogEntry): string {
  const side = entry.after ?? entry.before;
  const what =
    side && "lines" in side
      ? VOUCHER_TYPE_LABELS[side.type].toLowerCase()
      : entry.target.replace("_", " ");
  return `${OPERATION_LABELS[entry.operation]} ${what}`;
}

const page = ref<{ $el: HTMLElement } | null>(null);
const list = useEntryList(computed(() => page.value?.$el ?? null));
function logActions(target: HTMLElement | null): Actions {
  if (!list.onList(target)) return {};
  const actions = list.actions(target);
  const id = list.current(target)?.dataset["id"] ?? "";
  if (store.selectedIds.length) actions.remove = { hint: "Delete chosen", run: askSelected };
  if (!id) return actions;
  if (opened.value[id]) actions.back = { run: () => (opened.value[id] = false) };
  if (target?.dataset["id"] === id) {
    actions.open = { run: () => (opened.value[id] = true) };
    actions.select = { run: () => (store.selected[id] = !store.selected[id]) };
    actions.remove ??= {
      hint: "Delete record",
      run: () => (asking.value = { body: { ids: [id] }, text: "Delete this log record?" }),
    };
  }
  return actions;
}
useLayer({ actions: logActions });
</script>

<template>
  <q-page ref="page" class="page">
    <h1>Log</h1>
    <p>
      Every entry an AI app added, changed or deleted, with what it was before and after. Entries
      you rejected are listed too; nothing was saved in Tally for those.
    </p>

    <form class="filters" aria-label="Filter the log" @submit.prevent>
      <q-select
        v-model="store.filters.company"
        outlined
        dense
        emit-value
        map-options
        label="Company"
        :options="companyOptions"
      />
      <q-select
        v-model="store.filters.operation"
        outlined
        dense
        emit-value
        map-options
        label="Action"
        :options="operations"
      />
      <q-select
        v-model="store.filters.outcome"
        outlined
        dense
        emit-value
        map-options
        label="Result"
        :options="outcomes"
      />
      <DateField
        :model-value="store.filters.from"
        label="From"
        @update:model-value="dateFilter('from', $event)"
      />
      <DateField
        :model-value="store.filters.to"
        label="To"
        @update:model-value="dateFilter('to', $event)"
      />
      <q-input v-model="store.filters.search" outlined dense clearable label="Search" />
    </form>

    <PageState :loading="!store.entries" :error="store.error" @retry="store.load()">
      <p class="muted" role="status">
        Showing {{ store.visible.length }} of {{ store.total }} records.
        <span v-if="store.hasMore">
          Search looks only at the {{ store.entries?.length }} loaded so far.
        </span>
      </p>
      <MessageBox v-if="deleted !== null" kind="success" class="q-mb-sm">
        Deleted {{ deleted }} log {{ deleted === 1 ? "record" : "records" }}. Nothing in Tally was
        changed.
      </MessageBox>
      <MessageBox v-if="store.removeNote" kind="warning" class="q-mb-sm">
        {{ store.removeNote }}
      </MessageBox>
      <div v-if="!store.visible.length" class="empty">
        <h2>No records to show</h2>
        <p>Entries an AI app adds, changes or deletes are recorded here.</p>
      </div>

      <article
        v-for="entry in store.visible"
        :key="entry.id"
        data-entry
        :data-id="entry.id"
        tabindex="0"
        class="card entry-card"
        :class="`entry-card--${entry.operation}`"
        :aria-label="`${title(entry)} ${logOutcomeLabel(entry)} ${formatDateTime(entry.at)}`"
      >
        <header class="card__head">
          <q-checkbox
            dense
            :model-value="!!store.selected[entry.id]"
            :aria-label="`Choose ${title(entry)} of ${formatDateTime(entry.at)}`"
            @update:model-value="store.selected[entry.id] = $event"
          />
          <div class="card__summary">
            <h2 class="card__title">
              <span class="chip" :class="`chip--${entry.operation}`">{{ title(entry) }}</span>
              <span class="chip" :class="`chip--${logOutcomeTone(entry)}`">
                {{ logOutcomeLabel(entry) }}
              </span>
              <span class="meta">{{ formatDateTime(entry.at) }}</span>
            </h2>
            <div>{{ entry.message }}</div>
            <div class="meta">
              {{ entry.company }} · Asked by {{ entry.originClient }} · {{ logDecision(entry) }} ·
              {{ MODE_LABELS[entry.mode] }}
            </div>
          </div>
          <q-btn
            flat
            no-caps
            :label="opened[entry.id] ? 'Close' : 'Details'"
            :aria-expanded="!!opened[entry.id]"
            @click="opened[entry.id] = !opened[entry.id]"
          />
        </header>
        <div v-if="opened[entry.id]" class="card__body">
          <EntryChange
            :target="entry.target"
            :operation="entry.operation"
            :before="entry.before"
            :after="entry.after"
          />
        </div>
      </article>

      <q-btn
        v-if="store.hasMore"
        outline
        no-caps
        label="Load more"
        :loading="store.loading"
        @click="store.load(true)"
      />

      <section class="card q-mt-lg">
        <h2>Clean up the log</h2>
        <p class="muted">Deleting log records does not change anything in Tally.</p>
        <RetentionSelect
          v-if="settings.settings"
          :model-value="settings.settings.logRetentionDays"
          :disable="settings.saving"
          @update:model-value="keep"
        />
        <MessageBox v-if="settings.error && !guard.state.patch" kind="error">
          {{ settings.error }}
        </MessageBox>
        <div class="actions">
          <q-btn outline no-caps :disable="!store.selectedIds.length" @click="askSelected">
            <AppIcon :icon="Trash2" /><span>Delete chosen ({{ store.selectedIds.length }})</span>
          </q-btn>
          <DateField v-model="before" label="Older than" />
          <q-btn outline no-caps label="Delete older" :disable="!before" @click="askOlder" />
          <q-btn
            outline
            no-caps
            color="negative"
            label="Delete all"
            :disable="!store.entries?.length"
            @click="askAll"
          />
        </div>
      </section>
    </PageState>

    <ConfirmDialog
      :open="!!asking"
      title="Delete log records?"
      confirm-label="Delete"
      danger
      :disable="!pinReady"
      @cancel="cancel"
      @confirm="confirm"
    >
      <p>{{ asking?.text }}</p>
      <p>This cannot be undone. Nothing in Tally is changed.</p>
      <q-input
        v-if="pinNeeded"
        v-model="pin"
        outlined
        autofocus
        type="password"
        inputmode="numeric"
        autocomplete="off"
        maxlength="8"
        label="Approval PIN"
      />
      <MessageBox v-if="store.removeError" kind="error" class="q-mt-sm">
        {{ store.removeError }}
      </MessageBox>
    </ConfirmDialog>
    <GuardedConfirm :guard="guard" />
  </q-page>
</template>
