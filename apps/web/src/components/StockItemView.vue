<script setup lang="ts">
import { formatMoney, type StockItem } from "@otm/shared";
import { computed } from "vue";

import { formatDate, SUPPLY_TYPE_LABELS, TAXABILITY_LABELS } from "../lib/format.ts";

const props = defineProps<{ item: StockItem; changed?: (keyof StockItem)[] }>();

const rows = computed(() => {
  const item = props.item;
  const opening = item.opening;
  const unit = item.unit ? ` ${item.unit}` : "";
  const all: [keyof StockItem, string, string][] = [
    ["name", "Name", item.name],
    ["group", "Stock group", item.group ?? ""],
    ["unit", "Unit", item.unit ?? ""],
    ["supplyType", "Supply type", item.supplyType ? SUPPLY_TYPE_LABELS[item.supplyType] : ""],
    ["hsn", "HSN or SAC", item.hsn ?? ""],
    ["hsnDescription", "HSN description", item.hsnDescription ?? ""],
    ["taxability", "GST taxability", item.taxability ? TAXABILITY_LABELS[item.taxability] : ""],
    ["gstRate", "GST rate", item.gstRate === undefined ? "" : `${item.gstRate}%`],
    ["gstFrom", "GST details apply from", item.gstFrom ? formatDate(item.gstFrom) : ""],
    [
      "opening",
      "Opening stock",
      opening
        ? `${opening.quantity}${unit}` +
          (opening.rate ? ` at ₹${opening.rate}` : "") +
          `, value ₹${formatMoney(opening.valuePaise)}`
        : "",
    ],
  ];
  return all.filter(([key, , value]) => value || props.changed?.includes(key));
});
</script>

<template>
  <dl class="facts">
    <template v-for="[key, label, value] in rows" :key="key">
      <dt>{{ label }}</dt>
      <dd :class="{ marked: changed?.includes(key) }">
        {{ value || "(empty)" }}
        <span v-if="changed?.includes(key)" class="tag">Changed</span>
      </dd>
    </template>
  </dl>
</template>
