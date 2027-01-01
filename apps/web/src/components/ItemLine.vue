<script setup lang="ts">
/** One stock line. The amount is worked out from quantity and rate, and can be typed over. */
import { Trash2 } from "@lucide/vue";
import { computed } from "vue";

import type { Choice } from "../lib/masters.ts";
import { amountError, amountMismatch, type ItemForm, workOutAmount } from "../lib/voucherForm.ts";
import AppIcon from "./AppIcon.vue";
import MasterPicker from "./MasterPicker.vue";
import MessageBox from "./MessageBox.vue";

// Part of the store's form, edited in place.
const props = defineProps<{ item: ItemForm; index: number; company: string }>();
const emit = defineEmits<{ remove: [] }>();

const mismatch = computed(() => amountMismatch(props.item));
const rule = (text: string) => amountError(text) ?? true;

function typed(field: "quantity" | "rate" | "discountPercent", value: unknown): void {
  // eslint-disable-next-line vue/no-mutating-props
  props.item[field] = String(value ?? "");
  workOutAmount(props.item);
}
// Each item is kept in its own unit, so a newly chosen item brings it.
function chosen(choice: Choice): void {
  // eslint-disable-next-line vue/no-mutating-props
  if (choice.unit) props.item.unit = choice.unit;
}
</script>

<template>
  <!-- eslint-disable vue/no-mutating-props -->
  <fieldset class="line item">
    <legend>Item {{ index + 1 }}</legend>
    <div class="line__main">
      <MasterPicker
        v-model="item.item"
        kind="stock item"
        :company="company"
        label="Stock item"
        @choose="chosen"
      />
      <q-btn flat round dense :aria-label="`Remove item ${index + 1}`" @click="emit('remove')">
        <AppIcon :icon="Trash2" />
        <q-tooltip>Remove this item</q-tooltip>
      </q-btn>
    </div>
    <div class="item__figures q-mt-sm">
      <q-input
        :model-value="item.quantity"
        outlined
        dense
        inputmode="decimal"
        label="Quantity"
        input-class="text-right"
        @update:model-value="typed('quantity', $event)"
      />
      <MasterPicker v-model="item.unit" kind="unit" :company="company" label="Unit" />
      <q-input
        :model-value="item.rate"
        outlined
        dense
        inputmode="decimal"
        label="Rate (₹)"
        input-class="text-right"
        @update:model-value="typed('rate', $event)"
      />
      <q-input
        :model-value="item.discountPercent"
        outlined
        dense
        inputmode="decimal"
        label="Discount (%)"
        input-class="text-right"
        @update:model-value="typed('discountPercent', $event)"
      />
      <q-input
        v-model="item.amount"
        outlined
        dense
        inputmode="decimal"
        label="Amount (₹)"
        input-class="text-right"
        :rules="[rule]"
        hide-bottom-space
      />
    </div>
    <MessageBox v-if="mismatch" kind="warning" class="q-mt-sm">
      {{ mismatch.message }} A new or changed item line is not saved until they agree.
      <div>
        <q-btn
          outline
          no-caps
          :label="`Use ${mismatch.amount}`"
          @click="item.amount = mismatch.amount"
        />
      </div>
    </MessageBox>
    <div class="fields q-mt-sm">
      <MasterPicker v-model="item.ledger" kind="ledger" :company="company" label="Ledger" />
      <q-input v-model="item.description" outlined dense label="Description (optional)" />
    </div>
  </fieldset>
</template>
