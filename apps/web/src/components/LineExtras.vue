<script setup lang="ts">
/** The bank and bill details of one line. */
import { Plus, X } from "@lucide/vue";
import { formatMoney, paiseToDecimal } from "@otm/shared";

import { BILL_TYPE_LABELS, TRANSACTION_TYPE_LABELS } from "../lib/format.ts";
import { amountError, type BankForm, type BillForm } from "../lib/voucherForm.ts";
import AppIcon from "./AppIcon.vue";
import DateField from "./DateField.vue";

// The line belongs to the store's form and is edited in place.
const props = defineProps<{
  line: { bank: BankForm | null; bills: BillForm[] };
  /** What a single bill is for, when it follows a total that is worked out. */
  billTotal?: number | undefined;
  /** "line 2", for the names of the remove buttons. */
  of: string;
}>();

const options = (labels: Record<string, string>) =>
  Object.entries(labels).map(([value, label]) => ({ value, label }));
const billTypes = options(BILL_TYPE_LABELS);
const transactionTypes = options(TRANSACTION_TYPE_LABELS);
const rule = (text: string) => amountError(text) ?? true;
const follows = () => props.billTotal !== undefined && props.line.bills.length === 1;

function addBill(): void {
  const total = props.billTotal;
  // The one bill there was keeps what it stood for, to be split with the new one.
  if (follows() && total! > 0) props.line.bills[0]!.amount = paiseToDecimal(total!);
  // eslint-disable-next-line vue/no-mutating-props
  props.line.bills.push({ type: "against", name: "", dueDate: "", amount: "" });
}
function addBank(): void {
  // eslint-disable-next-line vue/no-mutating-props
  props.line.bank = {
    transactionType: "neft",
    instrumentNumber: "",
    instrumentDate: "",
    bankName: "",
  };
}
</script>

<template>
  <!-- eslint-disable vue/no-mutating-props -->
  <div v-if="line.bank" class="fields q-mt-sm">
    <q-select
      v-model="line.bank.transactionType"
      outlined
      dense
      emit-value
      map-options
      :options="transactionTypes"
      label="Paid by"
    />
    <q-input v-model="line.bank.instrumentNumber" outlined dense label="Cheque or UTR number" />
    <DateField v-model="line.bank.instrumentDate" label="Cheque or transfer date" />
    <q-input v-model="line.bank.bankName" outlined dense label="Bank name" />
  </div>

  <div v-for="(bill, n) in line.bills" :key="n" class="bill q-mt-sm">
    <q-select
      v-model="bill.type"
      outlined
      dense
      emit-value
      map-options
      :options="billTypes"
      label="Bill type"
    />
    <q-input v-model="bill.name" outlined dense label="Bill number or name" />
    <DateField v-model="bill.dueDate" label="Due date" />
    <q-input
      v-if="follows()"
      :model-value="formatMoney(Math.max(billTotal!, 0))"
      outlined
      dense
      readonly
      label="Bill amount (₹), the total"
      input-class="text-right"
    />
    <q-input
      v-else
      v-model="bill.amount"
      outlined
      dense
      inputmode="decimal"
      label="Bill amount (₹)"
      input-class="text-right"
      :rules="[rule]"
      hide-bottom-space
    />
    <q-btn
      flat
      round
      dense
      :aria-label="`Remove bill ${n + 1} of ${of}`"
      @click="line.bills.splice(n, 1)"
    >
      <AppIcon :icon="X" />
      <q-tooltip>Remove this bill</q-tooltip>
    </q-btn>
  </div>

  <div class="q-mt-xs">
    <q-btn flat dense no-caps @click="addBill">
      <AppIcon :icon="Plus" /><span>Add bill</span>
    </q-btn>
    <q-btn v-if="!line.bank" flat dense no-caps @click="addBank">
      <AppIcon :icon="Plus" /><span>Add bank details</span>
    </q-btn>
    <q-btn v-else flat dense no-caps label="Remove bank details" @click="line.bank = null" />
  </div>
</template>
