<script setup lang="ts">
/** What an entry adds, changes or removes. Used for waiting entries and for the log. */
import type { Entry, Ledger, Operation, StockItem, Target } from "@otm/shared";
import { computed } from "vue";

import { diffLedger, diffVoucher } from "../lib/diff.ts";
import LedgerView from "./LedgerView.vue";
import VoucherView from "./VoucherView.vue";

const props = defineProps<{
  target: Target;
  operation: Operation;
  before: Entry | null;
  after: Entry | null;
}>();

const vouchers = computed(() => {
  const before = props.before && "lines" in props.before ? props.before : null;
  const after = props.after && "lines" in props.after ? props.after : null;
  return { before, after, diff: before && after ? diffVoucher(before, after) : null };
});
const ledgers = computed(() => {
  const ledger = props.target === "ledger";
  const before = ledger ? (props.before as Ledger | null) : null;
  const after = ledger ? (props.after as Ledger | null) : null;
  return { before, after, changed: before && after ? diffLedger(before, after) : [] };
});

/** Shown as plain fields until stock items have a view of their own. */
const stockFields = (entry: Entry | null): [string, string][] =>
  props.target !== "stock_item" || !entry
    ? []
    : Object.entries(entry as StockItem).map(([field, value]) => [
        field,
        typeof value === "string" ? value : JSON.stringify(value),
      ]);

const headings = computed(() => ({
  before: props.operation === "delete" ? "This will be deleted from Tally" : "Before",
  after: props.operation === "create" ? "New entry" : "After",
}));
</script>

<template>
  <div class="change" :class="{ 'change--two': before && after }">
    <section v-if="before" class="change__side">
      <h4>{{ headings.before }}</h4>
      <VoucherView
        v-if="vouchers.before"
        :voucher="vouchers.before"
        :caption="headings.before"
        :changed="vouchers.diff?.header"
        :marks="vouchers.diff?.before"
      />
      <LedgerView v-else-if="ledgers.before" :ledger="ledgers.before" :changed="ledgers.changed" />
      <dl v-else class="facts">
        <template v-for="[field, value] in stockFields(props.before)" :key="field">
          <dt>{{ field }}</dt>
          <dd>{{ value }}</dd>
        </template>
      </dl>
    </section>
    <section v-if="after" class="change__side">
      <h4 :class="{ 'sr-only': !before }">{{ headings.after }}</h4>
      <VoucherView
        v-if="vouchers.after"
        :voucher="vouchers.after"
        :caption="headings.after"
        :changed="vouchers.diff?.header"
        :marks="vouchers.diff?.after"
      />
      <LedgerView v-else-if="ledgers.after" :ledger="ledgers.after" :changed="ledgers.changed" />
      <dl v-else class="facts">
        <template v-for="[field, value] in stockFields(props.after)" :key="field">
          <dt>{{ field }}</dt>
          <dd>{{ value }}</dd>
        </template>
      </dl>
    </section>
  </div>
</template>
