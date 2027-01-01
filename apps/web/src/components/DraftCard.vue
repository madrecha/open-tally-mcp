<script setup lang="ts">
import { type Draft, DUPLICATE_FIELD, formatMoney } from "@otm/shared";
import {
  Check,
  ChevronDown,
  ChevronUp,
  FilePen,
  FilePlus2,
  Pencil,
  RefreshCw,
  Trash2,
  X,
} from "@lucide/vue";
import { computed, nextTick, ref, watch } from "vue";

import { useConfirmGuard } from "../composables/useConfirmGuard.ts";
import {
  draftTitle,
  formatDate,
  formatDateTime,
  notInTally,
  statusLabel,
  statusTone,
  voucherAmount,
  voucherSubject,
} from "../lib/format.ts";
import { ariaKeys, guard } from "../lib/keys.ts";
import { useUnsaved } from "../lib/unsaved.ts";
import { hasErrors, useDraftsStore } from "../stores/drafts.ts";
import AppIcon from "./AppIcon.vue";
import DraftResult from "./DraftResult.vue";
import DuplicateCompare from "./DuplicateCompare.vue";
import EntryChange from "./EntryChange.vue";
import KeyHint from "./KeyHint.vue";
import LedgerEditor from "./LedgerEditor.vue";
import MessageBox from "./MessageBox.vue";
import StockItemEditor from "./StockItemEditor.vue";
import VoucherEditor from "./VoucherEditor.vue";

const props = defineProps<{ draft: Draft }>();
const emit = defineEmits<{
  approve: [id: string];
  save: [id: string];
  dismiss: [id: string];
}>();
const store = useDraftsStore();

const id = computed(() => props.draft.id);
const isOpen = computed(() => !!store.open[id.value]);
const edit = computed(() => store.editing[id.value]);
const busy = computed(() => !!store.busy[id.value]);
const notice = computed(() => store.notices[id.value]);
const changed = computed(() => store.changedSinceSeen(id.value));
const waiting = computed(() => props.draft.status === "draft");
const rejecting = computed(() => !!store.rejecting[id.value]);
const icon = computed(
  () => ({ create: FilePlus2, alter: FilePen, delete: Trash2 })[props.draft.operation],
);

const reason = ref("");
const mayReject = useConfirmGuard(() => rejecting.value);
useUnsaved(() => !!reason.value.trim());
watch(waiting, (now) => {
  if (!now && props.draft.status !== "unknown") delete store.rejecting[id.value];
});

const root = ref<HTMLElement | null>(null);
async function focusOn(selector?: string): Promise<void> {
  await nextTick();
  const target = selector ? root.value?.querySelector<HTMLElement>(selector) : root.value;
  target?.focus();
}
watch(
  () => !!edit.value,
  (editing) => void focusOn(editing ? "[data-first] input, .editor input" : undefined),
);
watch(
  () => props.draft.status,
  () => {
    // Only if the focus was lost with the button that had it.
    if (store.handled[id.value] && document.activeElement === document.body) void focusOn();
  },
);
watch(rejecting, (now) => {
  if (!now) {
    reason.value = "";
    void focusOn();
  } else void focusOn(".reject input");
});

const voucher = computed(() => {
  if (props.draft.target !== "voucher") return null;
  return props.draft.after ?? props.draft.before;
});
const summary = computed(() => {
  if (voucher.value) {
    return {
      date: formatDate(voucher.value.date),
      text: voucherSubject(voucher.value),
      amount: `₹${formatMoney(voucherAmount(voucher.value))}`,
    };
  }
  const master =
    props.draft.target !== "voucher" ? (props.draft.after ?? props.draft.before) : null;
  return { date: "", text: master?.name ?? "", amount: "" };
});

/** Shown on the closed card too, so that nobody has to open an entry to learn of a warning. */
const flagged = computed(() => {
  if (!waiting.value) return null;
  const messages = props.draft.validationMessages;
  const errors = messages.filter((message) => message.level === "error").length;
  const count = errors || messages.length;
  if (!count) return null;
  const word = errors ? "problem" : "warning";
  return { tone: errors ? "failed" : "unknown", text: `${count} ${word}${count > 1 ? "s" : ""}` };
});

const comparing = ref(false);
const suspected = computed(
  () =>
    (waiting.value || props.draft.status === "unknown") &&
    !!voucher.value &&
    props.draft.validationMessages.some((message) => message.field === DUPLICATE_FIELD),
);

async function reject(): Promise<void> {
  if (!mayReject()) return;
  guard.changed();
  await store.reject(id.value, reason.value);
  guard.changed();
}
</script>

<template>
  <article
    :id="`entry-${draft.id}`"
    ref="root"
    data-entry
    :data-id="draft.id"
    tabindex="0"
    class="card entry-card"
    :class="[`entry-card--${draft.operation}`, { 'entry-card--open': isOpen }]"
    :aria-label="`${draftTitle(draft)} ${summary.amount} ${summary.date} ${summary.text} ${flagged?.text ?? ''}`"
  >
    <header class="row-head">
      <div class="row-head__pick">
        <q-checkbox
          v-if="waiting"
          dense
          :model-value="!!store.selected[draft.id]"
          :disable="!store.canApprove(draft.id)"
          :aria-label="`Select ${draftTitle(draft)} ${summary.amount} for approval together`"
          @update:model-value="store.selected[draft.id] = $event"
        >
          <q-tooltip v-if="!store.canApprove(draft.id)">Open and check the entry first</q-tooltip>
        </q-checkbox>
      </div>
      <div class="row-head__kind">
        <span class="chip" :class="`chip--${draft.operation}`">
          <AppIcon :icon="icon" :size="14" />{{ draftTitle(draft) }}
        </span>
        <span v-if="flagged" class="chip" :class="`chip--${flagged.tone}`">{{ flagged.text }}</span>
        <span v-if="!waiting" class="chip" :class="`chip--${statusTone(draft)}`">
          {{ statusLabel(draft) }}
        </span>
      </div>
      <div class="row-head__main">
        <h3 class="row-head__title">{{ summary.text }}</h3>
        <div class="meta">
          {{ draft.company }} · Asked by {{ draft.originClient }} ·
          {{ formatDateTime(draft.createdAt) }}
        </div>
      </div>
      <div class="row-head__date">{{ summary.date }}</div>
      <div class="row-head__amount">{{ summary.amount }}</div>
      <q-btn
        flat
        no-caps
        class="row-head__toggle"
        :aria-expanded="isOpen"
        :disable="!!edit"
        @click="store.toggle(draft.id)"
      >
        <AppIcon :icon="isOpen ? ChevronUp : ChevronDown" />
        <span>{{ isOpen ? "Close" : waiting ? "Open to check" : "Details" }}</span>
      </q-btn>
    </header>

    <DraftResult :draft="draft" />
    <MessageBox v-if="notice" :kind="notice.kind" class="q-mt-sm">{{ notice.text }}</MessageBox>

    <div v-if="isOpen" class="card__body">
      <MessageBox
        v-for="(message, index) in draft.validationMessages"
        :key="index"
        :kind="message.level === 'error' ? 'error' : 'warning'"
        class="q-mb-sm"
      >
        {{ message.message }}
      </MessageBox>

      <template v-if="edit">
        <MessageBox v-if="edit.revision !== draft.revision" kind="warning" class="q-mb-md">
          Someone else changed this entry while you were editing. This is the new version:
          <EntryChange
            :target="draft.target"
            :operation="draft.operation"
            :before="draft.before"
            :after="draft.after"
          />
          <div class="actions">
            <q-btn
              outline
              no-caps
              label="Use the new version"
              @click="store.useNewVersion(draft.id)"
            />
            <q-btn
              v-if="waiting"
              outline
              no-caps
              label="Keep my changes"
              @click="store.keepMine(draft.id)"
            />
          </div>
        </MessageBox>
        <h4>Edit the entry</h4>
        <VoucherEditor
          v-if="edit.target === 'voucher'"
          :form="edit.form"
          :company="draft.company"
          :fixed-type="draft.operation === 'alter'"
          :before="draft.target === 'voucher' ? draft.before : null"
          :locked="draft.lockedLedgers"
        />
        <LedgerEditor
          v-else-if="edit.target === 'ledger'"
          :form="edit.form"
          :company="draft.company"
        />
        <StockItemEditor v-else :form="edit.form" :company="draft.company" />
        <MessageBox v-if="edit.errors.length" kind="error" class="q-mt-md">
          <ul class="plain">
            <li v-for="error in edit.errors" :key="error">{{ error }}</li>
          </ul>
        </MessageBox>
        <div class="actions" data-actions>
          <q-btn
            data-save
            unelevated
            no-caps
            color="primary"
            :loading="busy"
            :disable="edit.revision !== draft.revision || !waiting"
            :aria-keyshortcuts="ariaKeys('accept')"
            @click="emit('save', draft.id)"
          >
            <AppIcon :icon="Check" /><span>Save changes</span><KeyHint id="accept" />
          </q-btn>
          <q-btn flat no-caps @click="store.cancelEdit(draft.id)">
            <span>Discard my changes</span><KeyHint id="back" />
          </q-btn>
          <span class="muted">Saving does not post anything. You still approve it afterwards.</span>
        </div>
      </template>

      <template v-else>
        <MessageBox v-if="changed && waiting" kind="warning" class="q-mb-md">
          This entry has changed since you opened it. Check the version below.
          <div>
            <q-btn outline no-caps label="I have checked it" @click="store.markSeen(draft.id)" />
          </div>
        </MessageBox>
        <div v-if="suspected" class="q-mb-md">
          <q-btn outline no-caps :aria-expanded="comparing" @click="comparing = !comparing">
            <span>{{ comparing ? "Close the comparison" : "Compare with the other entry" }}</span>
          </q-btn>
          <DuplicateCompare v-if="comparing" :draft="draft" class="q-mt-sm" />
        </div>
        <!-- The comparison of a new entry already shows it, beside the other one. -->
        <EntryChange
          v-if="!(suspected && comparing && draft.operation === 'create')"
          :target="draft.target"
          :operation="draft.operation"
          :before="draft.before"
          :after="draft.after"
        />

        <form
          v-if="rejecting && (waiting || draft.status === 'unknown')"
          class="reject"
          data-actions
          data-accept
          @submit.prevent="reject"
        >
          <p class="reject__ask">
            {{
              waiting || notInTally(draft)
                ? "Reject this entry? Nothing is changed in Tally."
                : "Give up on this entry? Look in Tally first: it may be saved there."
            }}
          </p>
          <q-input
            v-model="reason"
            outlined
            dense
            maxlength="500"
            label="Reason for rejecting (optional)"
          />
          <q-btn
            unelevated
            no-caps
            type="submit"
            color="negative"
            :label="draft.status === 'unknown' && !notInTally(draft) ? 'Give up' : 'Reject entry'"
            :loading="busy"
          />
          <q-btn flat no-caps label="Keep it" @click="delete store.rejecting[draft.id]" />
        </form>

        <template v-else-if="waiting">
          <div class="actions" data-actions>
            <q-btn
              data-approve
              unelevated
              no-caps
              :color="draft.operation === 'delete' ? 'negative' : 'primary'"
              :loading="busy"
              :disable="!store.canApprove(draft.id)"
              :aria-keyshortcuts="ariaKeys('accept')"
              @click="emit('approve', draft.id)"
            >
              <AppIcon :icon="Check" />
              <span>{{ draft.operation === "delete" ? "Approve deletion" : "Approve" }}</span>
              <KeyHint id="accept" />
            </q-btn>
            <q-btn
              v-if="draft.after"
              outline
              no-caps
              :disable="busy"
              :aria-keyshortcuts="ariaKeys('edit')"
              @click="store.startEdit(draft.id)"
            >
              <AppIcon :icon="Pencil" /><span>Edit</span><KeyHint id="edit" />
            </q-btn>
            <q-btn
              flat
              no-caps
              data-reject
              :disable="busy"
              :aria-keyshortcuts="ariaKeys('remove')"
              @click="store.askReject(draft.id)"
            >
              <AppIcon :icon="X" /><span>Reject</span><KeyHint id="remove" />
            </q-btn>
          </div>
          <p v-if="hasErrors(draft)" class="muted">
            Fix the problems above before approving.
            {{ draft.after ? "Use Edit, or reject it." : "Reject it and ask again." }}
          </p>
        </template>

        <template v-else-if="draft.status === 'unknown'">
          <div class="actions" data-actions>
            <q-btn
              unelevated
              no-caps
              color="primary"
              :loading="busy"
              :disable="!store.canFinish(draft.id)"
              @click="emit('approve', draft.id)"
            >
              <AppIcon :icon="RefreshCw" />
              <span>{{ notInTally(draft) ? "Approve again" : "Check Tally and finish" }}</span>
              <KeyHint id="accept" />
            </q-btn>
            <q-btn flat no-caps :disable="busy" @click="store.askReject(draft.id)">
              <AppIcon :icon="X" />
              <span>{{ notInTally(draft) ? "Reject" : "Give up on this entry" }}</span>
              <KeyHint id="remove" />
            </q-btn>
          </div>
          <p class="muted q-mt-sm">
            Tally is checked again first, so the entry is never saved twice.
          </p>
        </template>
      </template>
    </div>

    <div v-if="store.handled[draft.id]" class="actions">
      <q-btn flat no-caps label="Remove from this list" @click="emit('dismiss', draft.id)" />
    </div>
  </article>
</template>
