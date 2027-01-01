<script setup lang="ts">
/** Choose a ledger, item, unit or group by typing part of its name. Any text can still be typed. */
import { computed, ref, watch } from "vue";

import type { QSelect } from "quasar";

import { type Choice, type MasterKind, searchMasters } from "../lib/masters.ts";

const props = defineProps<{
  modelValue: string;
  label: string;
  kind: MasterKind;
  company: string;
}>();
const emit = defineEmits<{
  "update:modelValue": [value: string];
  /** A name from the list was taken. */
  choose: [choice: Choice];
}>();

const options = ref<Choice[]>([]);
const closed = ref(false);
let asked = 0;

/** The group of the chosen name, once it is known to be one of Tally's. */
const chosen = ref<Choice | null>(null);
watch([() => props.modelValue, options], () => {
  const exact = options.value.find((option) => option.name === props.modelValue);
  if (exact) chosen.value = exact;
});
const hint = computed(() => {
  if (closed.value) return "Tally is not answering. Type the name exactly as it is in Tally.";
  const found = chosen.value?.name === props.modelValue ? chosen.value : null;
  return found?.under ? `Under ${found.under}` : "";
});

type Done = (change: () => void, after?: (select: QSelect) => void) => void;

async function find(text: string, done: Done): Promise<void> {
  const round = ++asked;
  const found = await searchMasters(props.kind, props.company, text);
  if (round !== asked) return;
  done(
    () => {
      closed.value = found === null;
      options.value = found ?? [];
    },
    // As in Tally, the first match is marked while typing, so that Enter takes it.
    (select) => {
      if (!text.trim() || !found?.length) return;
      const same = found.findIndex((item) => item.name.toLowerCase() === text.trim().toLowerCase());
      select.setOptionIndex(Math.max(same, 0));
    },
  );
}

function pick(value: unknown): void {
  if (typeof value !== "object" || value === null) return;
  emit("update:modelValue", (value as Choice).name);
  emit("choose", value as Choice);
}
</script>

<template>
  <q-select
    :model-value="modelValue"
    outlined
    dense
    use-input
    fill-input
    hide-selected
    disable-tab-selection
    :input-debounce="250"
    :label="label"
    :hint="hint"
    :options="options"
    option-label="name"
    option-value="name"
    :virtual-scroll-slice-size="30"
    @filter="find"
    @input-value="emit('update:modelValue', $event)"
    @update:model-value="pick"
  >
    <template #option="scope">
      <q-item v-bind="scope.itemProps">
        <q-item-section>
          <q-item-label>{{ scope.opt.name }}</q-item-label>
          <q-item-label v-if="scope.opt.under" caption>{{ scope.opt.under }}</q-item-label>
        </q-item-section>
      </q-item>
    </template>
    <template #no-option>
      <q-item>
        <q-item-section>
          {{
            closed
              ? "Tally is not answering. Your typed name is kept."
              : `No ${kind} like this in Tally.`
          }}
        </q-item-section>
      </q-item>
    </template>
  </q-select>
</template>
