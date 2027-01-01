<script setup lang="ts">
import {
  checkBalance,
  type ComparedVoucher,
  formatMoney,
  ledgerPostings,
  type VoucherLine,
  VoucherTypeSchema,
} from "@otm/shared";
import { computed } from "vue";

import type { HeaderField, ItemField, ItemMark, LineMark, Mark } from "../lib/diff.ts";
import {
  BILL_TYPE_LABELS,
  formatDate,
  referenceLabels,
  REGISTRATION_LABELS,
  TRANSACTION_TYPE_LABELS,
  VOUCHER_TYPE_LABELS,
  voucherAmount,
} from "../lib/format.ts";

const props = defineProps<{
  /** One of our entries, or one read from Tally, which may be of any type. */
  voucher: ComparedVoucher;
  changed?: HeaderField[];
  marks?: LineMark[];
  itemMarks?: ItemMark[];
  itemLedgerMarks?: Mark[];
  caption: string;
}>();

const known = computed(() => VoucherTypeSchema.safeParse(props.voucher.type).data);
const balance = computed(() => checkBalance(ledgerPostings(props.voucher)));
const invoice = computed(() => !!props.voucher.party);
const total = computed(() => {
  const type = known.value;
  return type && invoice.value ? voucherAmount({ ...props.voucher, type }) : null;
});
/** The ledgers of the item lines: posted to like any line, but entered on the item. */
const fromItems = computed(() => ledgerPostings({ lines: [], items: props.voucher.items }));

interface Row {
  field: HeaderField;
  label: string;
  value: string;
}

const header = computed(() => {
  const voucher = props.voucher;
  const reference = referenceLabels(voucher.type);
  const label = known.value ? VOUCHER_TYPE_LABELS[known.value] : voucher.type;
  const rows: Row[] = [
    { field: "type", label: "Type", value: label },
    { field: "date", label: "Date", value: formatDate(voucher.date) },
    { field: "voucherNumber", label: "Voucher number", value: voucher.voucherNumber ?? "" },
    { field: "reference", label: reference.number, value: voucher.reference ?? "" },
    {
      field: "referenceDate",
      label: reference.date,
      value: voucher.referenceDate ? formatDate(voucher.referenceDate) : "",
    },
    { field: "narration", label: "Narration", value: voucher.narration ?? "" },
  ];
  return rows.filter((row) => row.value || props.changed?.includes(row.field));
});

const partyRows = computed(() => {
  const party = props.voucher.party;
  if (!party) return [];
  const rows: Row[] = [
    { field: "party", label: "Party", value: party.ledger },
    { field: "gstin", label: "GSTIN", value: party.gstin ?? "Not given" },
    {
      field: "registrationType",
      label: "GST registration",
      value: party.registrationType ? REGISTRATION_LABELS[party.registrationType] : "",
    },
    { field: "state", label: "State", value: party.state ?? "Not given" },
    { field: "placeOfSupply", label: "Place of supply", value: party.placeOfSupply ?? "Not given" },
  ];
  return rows.filter((row) => row.value || props.changed?.includes(row.field));
});

const MARK_LABELS = { same: "", changed: "Changed", added: "Added", removed: "Removed" };
const marked = (mark: Mark | undefined): boolean => !!mark && mark !== "same";
const cell = (index: number, ...fields: ItemField[]) => ({
  "marked-cell": props.itemMarks?.[index]?.fields.some((field) => fields.includes(field)),
});

function bankText(line: VoucherLine): string {
  const bank = line.bank;
  if (!bank) return "";
  return [
    TRANSACTION_TYPE_LABELS[bank.transactionType],
    bank.instrumentNumber && `no. ${bank.instrumentNumber}`,
    bank.instrumentDate && `dated ${formatDate(bank.instrumentDate)}`,
    bank.bankName,
  ]
    .filter(Boolean)
    .join(", ");
}
</script>

<template>
  <div class="voucher">
    <dl
      v-for="(rows, group) in [header, partyRows]"
      v-show="rows.length"
      :key="group"
      class="facts"
    >
      <template v-for="row in rows" :key="row.field">
        <dt>{{ row.label }}</dt>
        <dd :class="{ marked: changed?.includes(row.field) }">
          {{ row.value || "(empty)" }}
          <span v-if="changed?.includes(row.field)" class="tag">Changed</span>
        </dd>
      </template>
    </dl>

    <div v-if="voucher.items?.length" class="items">
      <table class="entry">
        <caption>
          Items
          <span class="sr-only">: {{ caption }}</span>
        </caption>
        <thead>
          <tr>
            <th scope="col">Item</th>
            <th scope="col" class="num">Quantity</th>
            <th scope="col" class="num">Rate (₹)</th>
            <th scope="col" class="num">Discount</th>
            <th scope="col" class="num">Amount (₹)</th>
            <th scope="col">Ledger</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="(item, index) in voucher.items"
            :key="index"
            :class="{ marked: ['added', 'removed'].includes(itemMarks?.[index]?.mark ?? '') }"
          >
            <th scope="row">
              <span :class="cell(index, 'item')">{{ item.item }}</span>
              <span v-if="marked(itemMarks?.[index]?.mark)" class="tag">
                {{ MARK_LABELS[itemMarks![index]!.mark] }}
              </span>
              <div v-if="item.description" class="detail" :class="cell(index, 'description')">
                {{ item.description }}
              </div>
            </th>
            <td class="num" data-label="Quantity" :class="cell(index, 'quantity', 'unit')">
              {{ item.quantity }} {{ item.unit }}
            </td>
            <td class="num" data-label="Rate (₹)" :class="cell(index, 'rate')">{{ item.rate }}</td>
            <td class="num" data-label="Discount" :class="cell(index, 'discount')">
              {{ item.discountPercent ? `${item.discountPercent}%` : "–" }}
            </td>
            <td class="num" data-label="Amount (₹)" :class="cell(index, 'amount')">
              {{ formatMoney(item.amountPaise) }}
            </td>
            <td data-label="Ledger" :class="cell(index, 'ledger')">{{ item.ledger }}</td>
          </tr>
        </tbody>
      </table>
    </div>

    <div class="table-scroll" tabindex="0" role="region" :aria-label="caption">
      <table class="entry">
        <caption :class="{ 'sr-only': !invoice }">
          {{
            invoice ? "Ledger entries, with tax" : caption
          }}
        </caption>
        <thead>
          <tr>
            <th scope="col">Ledger</th>
            <th scope="col" class="num">Debit (₹)</th>
            <th scope="col" class="num">Credit (₹)</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="(line, index) in voucher.lines"
            :key="index"
            :class="{ marked: marked(marks?.[index]?.mark) }"
          >
            <th scope="row">
              <span :class="{ 'marked-cell': marks?.[index]?.fields.includes('ledger') }">
                {{ line.ledger }}
              </span>
              <span v-if="marked(marks?.[index]?.mark)" class="tag">
                {{ MARK_LABELS[marks![index]!.mark] }}
              </span>
              <div
                v-if="line.bank"
                class="detail"
                :class="{ 'marked-cell': marks?.[index]?.fields.includes('bank') }"
              >
                Bank: {{ bankText(line) }}
              </div>
              <ul
                v-if="line.bills?.length"
                class="detail bills"
                :class="{ 'marked-cell': marks?.[index]?.fields.includes('bills') }"
              >
                <li v-for="(bill, n) in line.bills" :key="n">
                  {{ BILL_TYPE_LABELS[bill.type] }} {{ bill.name }}: ₹{{
                    formatMoney(bill.amountPaise)
                  }}<template v-if="bill.dueDate">, due {{ formatDate(bill.dueDate) }}</template>
                </li>
              </ul>
            </th>
            <td class="num" :class="{ 'marked-cell': marks?.[index]?.fields.includes('amount') }">
              {{ line.side === "debit" ? formatMoney(line.amountPaise) : "" }}
            </td>
            <td class="num" :class="{ 'marked-cell': marks?.[index]?.fields.includes('amount') }">
              {{ line.side === "credit" ? formatMoney(line.amountPaise) : "" }}
            </td>
          </tr>
          <tr
            v-for="(posting, index) in fromItems"
            :key="`item-${index}`"
            :class="{ marked: marked(itemLedgerMarks?.[index]) }"
          >
            <th scope="row">
              {{ posting.ledger }}
              <span v-if="marked(itemLedgerMarks?.[index])" class="tag">
                {{ MARK_LABELS[itemLedgerMarks![index]!] }}
              </span>
              <div class="detail">Total of the item lines</div>
            </th>
            <td class="num">
              {{ posting.side === "debit" ? formatMoney(posting.amountPaise) : "" }}
            </td>
            <td class="num">
              {{ posting.side === "credit" ? formatMoney(posting.amountPaise) : "" }}
            </td>
          </tr>
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">Total</th>
            <td class="num">{{ formatMoney(balance.debitPaise) }}</td>
            <td class="num">{{ formatMoney(balance.creditPaise) }}</td>
          </tr>
        </tfoot>
      </table>
    </div>
    <p v-if="total !== null" class="invoice-total">
      <span>Invoice total</span> <strong>₹{{ formatMoney(total) }}</strong>
    </p>
  </div>
</template>
