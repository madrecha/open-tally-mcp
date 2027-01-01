<script setup lang="ts">
/** What an entry adds, changes or removes. Used for waiting entries and for the log. */
import type { Entry, Ledger, Operation, StockItem, Target } from "@otm/shared";
import { computed } from "vue";

import { diffMaster, diffVoucher } from "../lib/diff.ts";
import LedgerView from "./LedgerView.vue";
import StockItemView from "./StockItemView.vue";
import VoucherView from "./VoucherView.vue";

const props = defineProps<{
  target: Target;
  operation: Operation;
  before: Entry | null;
  after: Entry | null;
}>();

const headings = computed(() => ({
  before: props.operation === "delete" ? "This will be deleted from Tally" : "Before",
  after: props.operation === "create" ? "New entry" : "After",
}));

const diff = computed(() => {
  const { before, after } = props;
  return before && after && "lines" in before && "lines" in after
    ? diffVoucher(before, after)
    : null;
});
// A ledger and a stock item can look alike, so the target says which it is.
function changedFields<T extends object>(target: Target): (keyof T)[] {
  const { before, after } = props;
  if (!before || !after || props.target !== target) return [];
  return diffMaster(before as T, after as T);
}
const ledgerChanged = computed(() => changedFields<Ledger>("ledger"));
const itemChanged = computed(() => changedFields<StockItem>("stock_item"));

const sides = computed(() =>
  (["before", "after"] as const).flatMap((side) => {
    const entry = props[side];
    if (!entry) return [];
    return [
      {
        side,
        heading: headings.value[side],
        voucher: "lines" in entry ? entry : null,
        ledger: props.target === "ledger" ? (entry as Ledger) : null,
        item: props.target === "stock_item" ? (entry as StockItem) : null,
      },
    ];
  }),
);
</script>

<template>
  <div class="change" :class="{ 'change--two': before && after }">
    <section v-for="shown in sides" :key="shown.side" class="change__side">
      <h4 :class="{ 'sr-only': shown.side === 'after' && !before }">{{ shown.heading }}</h4>
      <VoucherView
        v-if="shown.voucher"
        :voucher="shown.voucher"
        :caption="shown.heading"
        :changed="diff?.header"
        :marks="diff?.[shown.side]"
        :item-marks="diff?.items[shown.side]"
        :item-ledger-marks="diff?.itemLedgers[shown.side]"
      />
      <LedgerView v-else-if="shown.ledger" :ledger="shown.ledger" :changed="ledgerChanged" />
      <StockItemView v-else-if="shown.item" :item="shown.item" :changed="itemChanged" />
    </section>
  </div>
</template>
