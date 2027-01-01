<script setup lang="ts">
import {
  checkBalance,
  type ComparedVoucher,
  formatMoney,
  type VoucherLine,
  VoucherTypeSchema,
} from "@otm/shared";
import { computed } from "vue";

import type { HeaderField, LineMark } from "../lib/diff.ts";
import {
  BILL_TYPE_LABELS,
  formatDate,
  TRANSACTION_TYPE_LABELS,
  VOUCHER_TYPE_LABELS,
} from "../lib/format.ts";

const props = defineProps<{
  /** One of our entries, or one read from Tally, which may be of any type. */
  voucher: ComparedVoucher;
  changed?: HeaderField[];
  marks?: LineMark[];
  caption: string;
}>();

const balance = computed(() => checkBalance(props.voucher.lines));

function typeLabel(type: string): string {
  const ours = VoucherTypeSchema.safeParse(type);
  return ours.success ? VOUCHER_TYPE_LABELS[ours.data] : type;
}

const header = computed(() => {
  const voucher = props.voucher;
  const rows: { field: HeaderField; label: string; value: string }[] = [
    { field: "type", label: "Type", value: typeLabel(voucher.type) },
    { field: "date", label: "Date", value: formatDate(voucher.date) },
    { field: "voucherNumber", label: "Voucher number", value: voucher.voucherNumber ?? "" },
    { field: "reference", label: "Reference", value: voucher.reference ?? "" },
    { field: "narration", label: "Narration", value: voucher.narration ?? "" },
  ];
  return rows.filter((row) => row.value || props.changed?.includes(row.field));
});

const MARK_LABELS = { same: "", changed: "Changed", added: "Added", removed: "Removed" };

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
    <dl class="facts">
      <template v-for="row in header" :key="row.field">
        <dt>{{ row.label }}</dt>
        <dd :class="{ marked: changed?.includes(row.field) }">
          {{ row.value || "(empty)" }}
          <span v-if="changed?.includes(row.field)" class="tag">Changed</span>
        </dd>
      </template>
    </dl>
    <div class="table-scroll" tabindex="0" role="region" :aria-label="caption">
      <table class="entry">
        <caption class="sr-only">
          {{
            caption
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
            :class="marks?.[index] && marks[index].mark !== 'same' ? 'marked' : ''"
          >
            <th scope="row">
              <span :class="{ 'marked-cell': marks?.[index]?.fields.includes('ledger') }">
                {{ line.ledger }}
              </span>
              <span v-if="marks?.[index] && marks[index].mark !== 'same'" class="tag">
                {{ MARK_LABELS[marks[index].mark] }}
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
  </div>
</template>
