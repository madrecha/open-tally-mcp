<script setup lang="ts">
import { SupplyTypeSchema, TaxabilitySchema } from "@otm/shared";
import { ref } from "vue";

import { useFieldFlow } from "../composables/useFieldFlow.ts";
import { SUPPLY_TYPE_LABELS, TAXABILITY_LABELS } from "../lib/format.ts";
import type { StockItemForm } from "../lib/stockItemForm.ts";
import DateField from "./DateField.vue";
import MasterPicker from "./MasterPicker.vue";

// The form object belongs to the store and is edited in place, so a refresh cannot lose it.
defineProps<{ form: StockItemForm; company: string }>();

const root = ref<HTMLElement | null>(null);
const flow = useFieldFlow(root);

const unset = { value: "", label: "Not set" };
const supplyTypes = [
  unset,
  ...SupplyTypeSchema.options.map((value) => ({ value, label: SUPPLY_TYPE_LABELS[value] })),
];
const taxabilities = [
  unset,
  ...TaxabilitySchema.options.map((value) => ({ value, label: TAXABILITY_LABELS[value] })),
];
</script>

<template>
  <div ref="root" class="fields editor" @keydown.capture="flow.onKeydown">
    <!-- eslint-disable vue/no-mutating-props -->
    <q-input v-model="form.name" outlined dense label="Item name" />
    <MasterPicker
      v-model="form.group"
      kind="stock group"
      :company="company"
      label="Stock group (optional)"
    />
    <MasterPicker v-model="form.unit" kind="unit" :company="company" label="Unit" />
    <q-select
      v-model="form.supplyType"
      outlined
      dense
      emit-value
      map-options
      :options="supplyTypes"
      label="Supply type"
    />
    <q-input v-model="form.hsn" outlined dense inputmode="numeric" label="HSN or SAC" />
    <q-input v-model="form.hsnDescription" outlined dense label="HSN description" />
    <q-select
      v-model="form.taxability"
      outlined
      dense
      emit-value
      map-options
      :options="taxabilities"
      label="GST taxability"
    />
    <q-input
      v-model="form.gstRate"
      outlined
      dense
      inputmode="decimal"
      label="GST rate (%)"
      hint="The total; CGST and SGST are half each"
    />
    <DateField v-model="form.gstFrom" label="GST details apply from" />
    <q-input
      v-model="form.openingQuantity"
      outlined
      dense
      inputmode="decimal"
      label="Opening quantity"
    />
    <q-input
      v-model="form.openingRate"
      outlined
      dense
      inputmode="decimal"
      label="Opening rate (₹)"
    />
    <q-input
      v-model="form.openingValue"
      outlined
      dense
      inputmode="decimal"
      label="Opening value (₹)"
    />
  </div>
</template>
