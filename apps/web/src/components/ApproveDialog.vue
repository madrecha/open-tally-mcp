<script setup lang="ts">
/** Confirms approval of one or several entries, and asks for the PIN when one is set. */
import type { Draft } from "@otm/shared";
import { computed, nextTick, ref, watch } from "vue";

import { useConfirmGuard } from "../composables/useConfirmGuard.ts";
import { useLayer } from "../composables/useLayer.ts";
import { describeDraft, draftTitle } from "../lib/format.ts";
import { guard } from "../lib/keys.ts";
import { useUnsaved } from "../lib/unsaved.ts";
import { useDraftsStore } from "../stores/drafts.ts";
import MessageBox from "./MessageBox.vue";

const props = defineProps<{ ids: string[] | null; pinNeeded: boolean }>();
const emit = defineEmits<{ close: []; hidden: [] }>();
const store = useDraftsStore();

/** The focus goes into the dialog, unless a box in it (the PIN) already took it. */
const card = ref<{ $el: HTMLElement } | null>(null);
function takeFocus(): void {
  const element = card.value?.$el;
  if (element && !element.contains(document.activeElement)) element.focus();
}

const pin = ref("");
const working = ref(false);
const problems = ref<string[]>([]);
/** Fixed when the dialog opens, so the list does not change under the user's eyes. */
const entries = ref<Draft[]>([]);
// Someone is about to approve: no restart now.
useUnsaved(() => props.ids !== null);

watch(
  () => props.ids,
  (ids) => {
    pin.value = "";
    problems.value = [];
    entries.value = (ids ?? []).flatMap((id) => store.find(id) ?? []);
  },
  { immediate: true },
);

const show = computed({
  get: () => props.ids !== null,
  set: (value) => {
    if (!value && !working.value) emit("close");
  },
});

const deletes = computed(() => entries.value.filter((d) => d.operation === "delete").length);
const finishing = computed(() => entries.value.some((d) => d.status === "unknown"));
const confirmLabel = computed(() => {
  if (finishing.value) return "Check Tally and finish";
  if (entries.value.length > 1) return `Approve ${entries.value.length} entries`;
  return deletes.value ? "Approve deletion" : "Approve";
});

const mayConfirm = useConfirmGuard(() => props.ids !== null);
const ready = () =>
  !!entries.value.length && (!props.pinNeeded || /^\d{4,8}$/.test(pin.value)) && !working.value;

async function confirm(): Promise<void> {
  // A second, separate press: never the one that opened the dialog, nor its double.
  if (!ready() || !mayConfirm()) return;
  guard.changed();
  working.value = true;
  problems.value = [];
  const ids = entries.value.map((draft) => draft.id);
  const results = await store.approveMany(ids, props.pinNeeded ? pin.value : undefined);
  guard.changed();
  working.value = false;
  pin.value = "";
  const failed = results.flatMap(({ outcome }) => (outcome.ok ? [] : [outcome]));
  // A wrong PIN keeps the dialog open; anything about one entry is shown on that entry.
  const stopped = failed.find((outcome) => outcome.stop);
  if (stopped) {
    problems.value = [stopped.message];
    // Back to the PIN, to type it again.
    void nextTick(() => card.value?.$el.querySelector<HTMLElement>("input")?.focus());
    entries.value = entries.value.filter(
      (draft) => store.canApprove(draft.id) || store.canFinish(draft.id),
    );
  } else emit("close");
}

const action = () => ({ run: () => void confirm(), hint: confirmLabel.value });
useLayer({
  dialog: true,
  actions: () => (props.ids ? { accept: action(), open: action() } : {}),
});
</script>

<template>
  <q-dialog v-model="show" :persistent="working" @show="takeFocus" @hide="emit('hidden')">
    <q-card ref="card" class="dialog" tabindex="-1">
      <q-card-section>
        <h2 class="dialog__title">
          {{
            finishing
              ? "Check Tally and finish?"
              : entries.length === 1
                ? "Approve this entry?"
                : `Approve ${entries.length} entries?`
          }}
        </h2>
        <p v-if="finishing">
          Tally is checked first. The entry is saved only if it is not there already.
        </p>
        <p v-else>Tally is changed as soon as you approve.</p>
        <MessageBox v-if="deletes" kind="warning">
          {{ deletes === 1 ? "One entry" : `${deletes} entries` }} will be deleted from Tally.
        </MessageBox>
        <ul class="summary">
          <li v-for="draft in entries" :key="draft.id">
            <strong>{{ draftTitle(draft) }}</strong> in {{ draft.company }}
            <div>{{ describeDraft(draft) }}</div>
            <div
              v-for="(message, index) in draft.validationMessages"
              :key="index"
              class="summary__warning"
            >
              Warning: {{ message.message }}
            </div>
          </li>
        </ul>
        <MessageBox v-for="problem in problems" :key="problem" kind="error">
          {{ problem }}
        </MessageBox>
      </q-card-section>
      <form data-accept @submit.prevent="confirm">
        <q-card-section v-if="pinNeeded">
          <q-input
            v-model="pin"
            outlined
            autofocus
            type="password"
            inputmode="numeric"
            autocomplete="off"
            maxlength="8"
            label="Approval PIN"
          />
        </q-card-section>
        <p class="muted dialog__keys">
          <kbd class="key">Enter</kbd> or <kbd class="key">Ctrl+A</kbd> confirms,
          <kbd class="key">Esc</kbd> cancels.
        </p>
        <q-card-actions align="right">
          <q-btn flat no-caps label="Cancel" :disable="working" @click="show = false" />
          <q-btn
            unelevated
            no-caps
            type="submit"
            :color="deletes ? 'negative' : 'primary'"
            :label="confirmLabel"
            :loading="working"
            :disable="!entries.length || (pinNeeded && !/^\d{4,8}$/.test(pin))"
          />
        </q-card-actions>
      </form>
    </q-card>
  </q-dialog>
</template>
