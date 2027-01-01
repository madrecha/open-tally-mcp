<script setup lang="ts">
import { formatMoney, type Ledger } from "@otm/shared";
import { computed } from "vue";

import { REGISTRATION_LABELS } from "../lib/format.ts";

const props = defineProps<{ ledger: Ledger; changed?: (keyof Ledger)[] }>();

const rows = computed(() => {
  const ledger = props.ledger;
  const yesNo = (value: boolean | undefined) => (value === undefined ? "" : value ? "Yes" : "No");
  const opening = ledger.openingBalance;
  const all: [keyof Ledger, string, string][] = [
    ["name", "Name", ledger.name],
    ["group", "Group", ledger.group],
    ["address", "Address", ledger.address ?? ""],
    ["state", "State", ledger.state ?? ""],
    ["country", "Country", ledger.country ?? ""],
    ["pincode", "Pincode", ledger.pincode ?? ""],
    ["gstin", "GSTIN", ledger.gstin ?? ""],
    [
      "registrationType",
      "GST registration",
      ledger.registrationType ? REGISTRATION_LABELS[ledger.registrationType] : "",
    ],
    ["contactName", "Contact name", ledger.contactName ?? ""],
    ["phone", "Phone no.", ledger.phone ?? ""],
    ["mobile", "Mobile no.", ledger.mobile ?? ""],
    ["fax", "Fax no.", ledger.fax ?? ""],
    ["email", "E-mail", ledger.email ?? ""],
    ["emailCc", "CC to", ledger.emailCc ?? ""],
    ["website", "Website", ledger.website ?? ""],
    ["billWise", "Bill-by-bill", yesNo(ledger.billWise)],
    ["creditDays", "Credit days", ledger.creditDays?.toString() ?? ""],
    [
      "openingBalance",
      "Opening balance",
      opening
        ? `₹${formatMoney(opening.amountPaise)} ${opening.side === "debit" ? "Debit" : "Credit"}`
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
