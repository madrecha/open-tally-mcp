<script setup lang="ts">
import {
  ACCOUNTING_VOUCHER_TYPES,
  formatMoney,
  type LockedLedger,
  type Voucher,
} from "@otm/shared";
import { Lock, Plus, Trash2, Undo2, X } from "@lucide/vue";
import { computed, nextTick, ref } from "vue";

import { BILL_TYPE_LABELS, TRANSACTION_TYPE_LABELS, VOUCHER_TYPE_LABELS } from "../lib/format.ts";
import { lineLocks } from "../lib/locked.ts";
import {
  amountError,
  blankLine,
  type LineForm,
  totals,
  type VoucherForm,
} from "../lib/voucherForm.ts";
import { useFieldFlow } from "../composables/useFieldFlow.ts";
import { useLayer } from "../composables/useLayer.ts";
import { announce } from "../lib/announce.ts";
import type { Actions } from "../lib/commands.ts";
import { ariaKeys } from "../lib/keys.ts";
import AppIcon from "./AppIcon.vue";
import ConfirmDialog from "./ConfirmDialog.vue";
import DateField from "./DateField.vue";
import KeyHint from "./KeyHint.vue";
import MessageBox from "./MessageBox.vue";
import MasterPicker from "./MasterPicker.vue";

// The form object belongs to the store and is edited in place, so a refresh cannot lose it.
const props = defineProps<{
  form: VoucherForm;
  company: string;
  fixedType?: boolean;
  /** The entry as Tally has it, and the ledgers whose lines must stay so. */
  before?: Voucher | null;
  locked?: LockedLedger[];
}>();

const sum = computed(() => totals(props.form));
const types = ACCOUNTING_VOUCHER_TYPES.map((value) => ({
  value,
  label: VOUCHER_TYPE_LABELS[value],
}));
const options = (labels: Record<string, string>) =>
  Object.entries(labels).map(([value, label]) => ({ value, label }));
const billTypes = options(BILL_TYPE_LABELS);
const transactionTypes = options(TRANSACTION_TYPE_LABELS);

function typed(line: VoucherForm["lines"][number], side: "debit" | "credit", value: unknown) {
  line[side] = String(value ?? "");
  if (line[side]) line[side === "debit" ? "credit" : "debit"] = "";
}
const rule = (text: string) => amountError(text) ?? true;

const locks = computed(() => lineLocks(props.form.lines, props.before ?? null, props.locked));
/** The text of a fixed line's bank and bill details. */
function details(line: LineForm): string {
  const bank = line.bank
    ? [TRANSACTION_TYPE_LABELS[line.bank.transactionType], line.bank.instrumentNumber]
    : [];
  const bills = line.bills.map((bill) => `${BILL_TYPE_LABELS[bill.type]} ${bill.name}`);
  return [...bank, ...bills].filter(Boolean).join(", ");
}
function putBack(index: number): void {
  const lock = locks.value[index];
  const line = props.form.lines[index];
  // eslint-disable-next-line vue/no-mutating-props
  if (lock && line) props.form.lines[index] = { ...lock.original, key: line.key };
}

const root = ref<HTMLElement | null>(null);
const flow = useFieldFlow(root);
const focusLine = async (index: number) => {
  await nextTick();
  root.value?.querySelectorAll("fieldset.line")[index]?.querySelector("input")?.focus();
};
function addLine(): void {
  // eslint-disable-next-line vue/no-mutating-props
  props.form.lines.push(blankLine());
  void focusLine(props.form.lines.length - 1);
}

/** The line a delete is being asked for, or -1. */
const removing = ref(-1);
function remove(): void {
  const index = removing.value;
  removing.value = -1;
  if (index < 0 || props.form.lines.length <= 2) return;
  // eslint-disable-next-line vue/no-mutating-props
  props.form.lines.splice(index, 1);
  void focusLine(Math.max(index - 1, 0));
}
function lineActions(target: HTMLElement | null): Actions {
  const actions: Actions = { "add-line": { run: addLine } };
  const line = target?.closest("fieldset.line");
  const index = line ? [...root.value!.querySelectorAll("fieldset.line")].indexOf(line) : -1;
  if (index >= 0 && locks.value[index]) {
    actions.remove = { hint: "Delete line", run: () => announce("This line must stay.") };
  } else if (index >= 0 && props.form.lines.length > 2) {
    actions.remove = { hint: "Delete line", run: () => (removing.value = index) };
  }
  return actions;
}
useLayer({ actions: lineActions, within: () => root.value });
</script>

<template>
  <div ref="root" class="editor" @keydown.capture="flow.onKeydown">
    <div class="fields">
      <!-- eslint-disable vue/no-mutating-props -->
      <div v-if="fixedType" class="fixed-field">
        <span>Type (cannot be changed)</span>
        {{ VOUCHER_TYPE_LABELS[form.type] }}
      </div>
      <q-select
        v-else
        v-model="form.type"
        outlined
        dense
        emit-value
        map-options
        :options="types"
        label="Type"
      />
      <DateField v-model="form.date" data-first label="Date" />
      <q-input v-model="form.voucherNumber" outlined dense label="Voucher number (optional)" />
      <q-input v-model="form.reference" outlined dense label="Reference (optional)" />
    </div>

    <fieldset
      v-for="(line, index) in form.lines"
      :key="line.key"
      class="line"
      :class="{ 'line--locked': locks[index]?.intact }"
    >
      <legend>Line {{ index + 1 }}{{ locks[index]?.intact ? " (fixed)" : "" }}</legend>
      <div v-if="locks[index]?.intact">
        <div class="locked">
          <strong>{{ line.ledger }}</strong>
          <span class="figures">
            {{ line.debit ? `Debit ₹${line.debit}` : `Credit ₹${line.credit}` }}
          </span>
          <span v-if="details(line)">{{ details(line) }}</span>
        </div>
        <p class="locked__why">
          <AppIcon :icon="Lock" :size="14" />
          <span>
            This line cannot be changed here. {{ locks[index]?.reason }}
            <template v-if="line.bank || line.bills.length">
              The date of this entry cannot be changed either.
            </template>
          </span>
        </p>
      </div>
      <MessageBox v-if="locks[index] && !locks[index].intact" kind="warning" class="q-mb-sm">
        This line must stay as Tally has it. {{ locks[index].reason }}
        <div>
          <q-btn outline no-caps @click="putBack(index)">
            <AppIcon :icon="Undo2" /><span>Put it back as in Tally</span>
          </q-btn>
        </div>
      </MessageBox>
      <div v-if="!locks[index]?.intact" class="line__main">
        <MasterPicker v-model="line.ledger" kind="ledger" :company="company" label="Ledger name" />
        <q-input
          :model-value="line.debit"
          outlined
          dense
          inputmode="decimal"
          label="Debit (₹)"
          input-class="text-right"
          :rules="[rule]"
          hide-bottom-space
          @update:model-value="typed(line, 'debit', $event)"
        />
        <q-input
          :model-value="line.credit"
          outlined
          dense
          inputmode="decimal"
          label="Credit (₹)"
          input-class="text-right"
          :rules="[rule]"
          hide-bottom-space
          @update:model-value="typed(line, 'credit', $event)"
        />
        <q-btn
          flat
          round
          dense
          :disable="form.lines.length <= 2 || !!locks[index]"
          :aria-label="`Remove line ${index + 1}`"
          @click="removing = index"
        >
          <AppIcon :icon="Trash2" />
          <q-tooltip>Remove this line</q-tooltip>
        </q-btn>
      </div>

      <div v-if="line.bank && !locks[index]?.intact" class="fields q-mt-sm">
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

      <div
        v-for="(bill, n) in locks[index]?.intact ? [] : line.bills"
        :key="n"
        class="bill q-mt-sm"
      >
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
          :aria-label="`Remove bill ${n + 1} of line ${index + 1}`"
          @click="line.bills.splice(n, 1)"
        >
          <AppIcon :icon="X" />
          <q-tooltip>Remove this bill</q-tooltip>
        </q-btn>
      </div>

      <div v-if="!locks[index]?.intact" class="q-mt-xs">
        <q-btn
          flat
          dense
          no-caps
          @click="line.bills.push({ type: 'against', name: '', dueDate: '', amount: '' })"
        >
          <AppIcon :icon="Plus" /><span>Add bill</span>
        </q-btn>
        <q-btn
          v-if="!line.bank"
          flat
          dense
          no-caps
          @click="
            line.bank = {
              transactionType: 'neft',
              instrumentNumber: '',
              instrumentDate: '',
              bankName: '',
            }
          "
        >
          <AppIcon :icon="Plus" /><span>Add bank details</span>
        </q-btn>
        <q-btn v-else flat dense no-caps label="Remove bank details" @click="line.bank = null" />
      </div>
    </fieldset>

    <q-btn outline no-caps :aria-keyshortcuts="ariaKeys('add-line')" @click="addLine">
      <AppIcon :icon="Plus" /><span>Add line</span><KeyHint id="add-line" />
    </q-btn>

    <p class="totals" :class="sum.short ? 'totals--off' : 'totals--ok'" role="status">
      Debit ₹{{ formatMoney(sum.debitPaise) }} · Credit ₹{{ formatMoney(sum.creditPaise) }} ·
      <strong v-if="sum.short">
        Difference ₹{{ formatMoney(sum.differencePaise) }}: {{ sum.short }} side is short
      </strong>
      <strong v-else>Balanced</strong>
    </p>

    <q-input v-model="form.narration" outlined dense autogrow label="Narration (optional)" />
    <ConfirmDialog
      :open="removing >= 0"
      :title="`Remove line ${removing + 1}?`"
      confirm-label="Remove line"
      danger
      @cancel="removing = -1"
      @confirm="remove"
    >
      <p>{{ form.lines[removing]?.ledger || "This line has no ledger yet." }}</p>
    </ConfirmDialog>
  </div>
</template>
