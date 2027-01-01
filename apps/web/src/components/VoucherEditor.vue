<script setup lang="ts">
import {
  ACCOUNTING_VOUCHER_TYPES,
  formatMoney,
  INVOICE_TYPES,
  isInvoice,
  type LockedLedger,
  type Voucher,
} from "@otm/shared";
import { Lock, Plus, Trash2, Undo2 } from "@lucide/vue";
import { computed, nextTick, ref } from "vue";

import {
  BILL_TYPE_LABELS,
  referenceLabels,
  TRANSACTION_TYPE_LABELS,
  VOUCHER_TYPE_LABELS,
} from "../lib/format.ts";
import { lineLocks } from "../lib/locked.ts";
import {
  amountError,
  blankItem,
  blankLine,
  invoiceTotals,
  type LineForm,
  partyLineAt,
  signedError,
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
import InvoiceParty from "./InvoiceParty.vue";
import ItemLine from "./ItemLine.vue";
import KeyHint from "./KeyHint.vue";
import LineExtras from "./LineExtras.vue";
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
const invoice = computed(() => isInvoice(props.form.type));
const amounts = computed(() => invoiceTotals(props.form));
// An invoice stays an invoice: the two are typed differently.
const types = computed(() =>
  (invoice.value ? INVOICE_TYPES : ACCOUNTING_VOUCHER_TYPES).map((value) => ({
    value,
    label: VOUCHER_TYPE_LABELS[value],
  })),
);
const reference = computed(() => referenceLabels(props.form.type));
const partyFixed = computed(() => {
  const before = props.before;
  if (!before) return undefined;
  const at = partyLineAt(before);
  const ledger = before.lines[at]?.ledger.toLowerCase();
  const lock = props.locked?.find((item) =>
    item.line === undefined ? item.ledger.toLowerCase() === ledger : item.line === at,
  );
  return lock && `The party's line cannot be changed here. ${lock.reason ?? ""}`;
});
/** An invoice needs no ledger line beside the party's when it has items. */
const fewest = computed(() => (invoice.value ? (props.form.items.length ? 0 : 1) : 2));

function typed(line: VoucherForm["lines"][number], side: "debit" | "credit", value: unknown) {
  line[side] = String(value ?? "");
  if (line[side]) line[side === "debit" ? "credit" : "debit"] = "";
}
const rule = (text: string) => amountError(text) ?? true;
const signedRule = (text: string) => signedError(text) ?? true;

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
const focusLine = async (index: number, kind: "item" | "entry" = "entry") => {
  await nextTick();
  root.value?.querySelectorAll(`fieldset.${kind}`)[index]?.querySelector("input")?.focus();
};
function addLine(): void {
  // eslint-disable-next-line vue/no-mutating-props
  props.form.lines.push(blankLine());
  void focusLine(props.form.lines.length - 1);
}

function addItem(): void {
  const ledger = props.form.items.at(-1)?.ledger;
  // eslint-disable-next-line vue/no-mutating-props
  props.form.items.push(blankItem(ledger));
  void focusLine(props.form.items.length - 1, "item");
}
/** The item a delete is being asked for, or -1. */
const removingItem = ref(-1);
function removeItem(): void {
  const index = removingItem.value;
  removingItem.value = -1;
  if (index < 0) return;
  // eslint-disable-next-line vue/no-mutating-props
  props.form.items.splice(index, 1);
  void focusLine(Math.max(index - 1, 0), "item");
}

/** The line a delete is being asked for, or -1. */
const removing = ref(-1);
function remove(): void {
  const index = removing.value;
  removing.value = -1;
  if (index < 0 || props.form.lines.length <= fewest.value) return;
  // eslint-disable-next-line vue/no-mutating-props
  props.form.lines.splice(index, 1);
  void focusLine(Math.max(index - 1, 0));
}
function lineActions(target: HTMLElement | null): Actions {
  const at = (selector: string) => {
    const found = target?.closest(selector);
    return found ? [...root.value!.querySelectorAll(selector)].indexOf(found) : -1;
  };
  const item = at("fieldset.item");
  // The key adds another of what the focus is in.
  const actions: Actions = { "add-line": { run: item >= 0 ? addItem : addLine } };
  const index = at("fieldset.entry");
  if (item >= 0) {
    actions.remove = { hint: "Delete item", run: () => (removingItem.value = item) };
  } else if (index >= 0 && locks.value[index]) {
    actions.remove = { hint: "Delete line", run: () => announce("This line must stay.") };
  } else if (index >= 0 && props.form.lines.length > fewest.value) {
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
      <!-- Short labels on an invoice, which has more boxes in the row. All of these are optional. -->
      <q-input
        v-model="form.voucherNumber"
        outlined
        dense
        :label="invoice ? 'Voucher number' : 'Voucher number (optional)'"
      />
      <q-input
        v-model="form.reference"
        outlined
        dense
        :label="invoice ? reference.number : 'Reference (optional)'"
      />
      <DateField v-if="invoice" v-model="form.referenceDate" :label="reference.date" />
    </div>

    <template v-if="form.party">
      <InvoiceParty
        :party="form.party"
        :company="company"
        :total-paise="amounts.totalPaise"
        :fixed="partyFixed"
      />
      <ItemLine
        v-for="(item, index) in form.items"
        :key="item.key"
        :item="item"
        :index="index"
        :company="company"
        @remove="removingItem = index"
      />
      <q-btn outline no-caps class="q-mb-md" @click="addItem">
        <AppIcon :icon="Plus" /><span>Add item</span>
      </q-btn>
      <p class="muted">
        Enter each tax, round-off or other charge as a ledger line. Tax is never worked out for you.
        Use a minus sign to take an amount off the total.
      </p>
    </template>

    <fieldset
      v-for="(line, index) in form.lines"
      :key="line.key"
      class="line entry"
      :class="{ 'line--locked': locks[index]?.intact }"
    >
      <legend>
        {{ invoice ? "Ledger line" : "Line" }} {{ index + 1
        }}{{ locks[index]?.intact ? " (fixed)" : "" }}
      </legend>
      <div v-if="locks[index]?.intact">
        <div class="locked">
          <strong>{{ line.ledger }}</strong>
          <span class="figures">
            {{
              invoice
                ? `₹${line.amount}`
                : line.debit
                  ? `Debit ₹${line.debit}`
                  : `Credit ₹${line.credit}`
            }}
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
          v-if="invoice"
          v-model="line.amount"
          outlined
          dense
          label="Amount (₹)"
          input-class="text-right"
          :rules="[signedRule]"
          hide-bottom-space
        />
        <q-input
          v-if="!invoice"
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
          v-if="!invoice"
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
          :disable="form.lines.length <= fewest || !!locks[index]"
          :aria-label="`Remove line ${index + 1}`"
          @click="removing = index"
        >
          <AppIcon :icon="Trash2" />
          <q-tooltip>Remove this line</q-tooltip>
        </q-btn>
      </div>

      <!-- A tax or income line of an invoice has no bills or bank, so they are not offered. -->
      <LineExtras
        v-if="!locks[index]?.intact && (!invoice || line.bank || line.bills.length)"
        :line="line"
        :of="`line ${index + 1}`"
      />
    </fieldset>

    <q-btn outline no-caps :aria-keyshortcuts="ariaKeys('add-line')" @click="addLine">
      <AppIcon :icon="Plus" /><span>{{ invoice ? "Add ledger line" : "Add line" }}</span
      ><KeyHint id="add-line" />
    </q-btn>

    <p
      v-if="invoice"
      class="totals"
      :class="amounts.totalPaise > 0 ? 'totals--ok' : 'totals--off'"
      role="status"
    >
      <template v-if="form.items.length">Items ₹{{ formatMoney(amounts.itemsPaise) }} · </template>
      Ledger lines ₹{{ formatMoney(amounts.otherPaise) }} ·
      <strong>Invoice total ₹{{ formatMoney(amounts.totalPaise) }}</strong>
    </p>
    <p v-else class="totals" :class="sum.short ? 'totals--off' : 'totals--ok'" role="status">
      Debit ₹{{ formatMoney(sum.debitPaise) }} · Credit ₹{{ formatMoney(sum.creditPaise) }} ·
      <strong v-if="sum.short">
        Difference ₹{{ formatMoney(sum.differencePaise) }}: {{ sum.short }} side is short
      </strong>
      <strong v-else>Balanced</strong>
    </p>

    <q-input v-model="form.narration" outlined dense autogrow label="Narration (optional)" />
    <ConfirmDialog
      :open="removingItem >= 0"
      :title="`Remove item ${removingItem + 1}?`"
      confirm-label="Remove item"
      danger
      @cancel="removingItem = -1"
      @confirm="removeItem"
    >
      <p>{{ form.items[removingItem]?.item || "This line has no item yet." }}</p>
    </ConfirmDialog>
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
