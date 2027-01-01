<script setup lang="ts">
import { RegistrationTypeSchema } from "@otm/shared";
import { ref } from "vue";

import { useFieldFlow } from "../composables/useFieldFlow.ts";
import { REGISTRATION_LABELS } from "../lib/format.ts";
import type { LedgerForm } from "../lib/ledgerForm.ts";
import MasterPicker from "./MasterPicker.vue";

// The form object belongs to the store and is edited in place, so a refresh cannot lose it.
defineProps<{ form: LedgerForm; company: string }>();

const root = ref<HTMLElement | null>(null);
const flow = useFieldFlow(root);

const registrations = [
  { value: "", label: "Not set" },
  ...RegistrationTypeSchema.options.map((value) => ({ value, label: REGISTRATION_LABELS[value] })),
];
const billWise = [
  { value: null, label: "Not set" },
  { value: true, label: "Yes" },
  { value: false, label: "No" },
];
const sides = [
  { value: "debit", label: "Debit" },
  { value: "credit", label: "Credit" },
];
</script>

<template>
  <div ref="root" class="fields editor" @keydown.capture="flow.onKeydown">
    <!-- eslint-disable vue/no-mutating-props -->
    <q-input v-model="form.name" outlined dense label="Ledger name" />
    <MasterPicker v-model="form.group" kind="group" :company="company" label="Group" />
    <q-input v-model="form.address" outlined dense autogrow label="Address" />
    <q-input v-model="form.state" outlined dense label="State" />
    <q-input v-model="form.country" outlined dense label="Country" />
    <q-input v-model="form.pincode" outlined dense label="Pincode" />
    <q-input v-model="form.gstin" outlined dense label="GSTIN" />
    <q-select
      v-model="form.registrationType"
      outlined
      dense
      emit-value
      map-options
      :options="registrations"
      label="GST registration"
    />
    <q-select
      v-model="form.billWise"
      outlined
      dense
      emit-value
      map-options
      :options="billWise"
      label="Bill-by-bill"
    />
    <q-input v-model="form.creditDays" outlined dense inputmode="numeric" label="Credit days" />
    <q-input v-model="form.contactName" outlined dense label="Contact name" />
    <q-input v-model="form.phone" outlined dense inputmode="tel" label="Phone no." />
    <q-input v-model="form.mobile" outlined dense inputmode="tel" label="Mobile no." />
    <q-input v-model="form.fax" outlined dense inputmode="tel" label="Fax no." />
    <q-input v-model="form.email" outlined dense inputmode="email" label="E-mail" />
    <q-input v-model="form.emailCc" outlined dense label="CC to" />
    <q-input v-model="form.website" outlined dense inputmode="url" label="Website" />
    <q-input
      v-model="form.openingAmount"
      outlined
      dense
      inputmode="decimal"
      label="Opening balance (₹)"
    />
    <q-select
      v-model="form.openingSide"
      outlined
      dense
      emit-value
      map-options
      :options="sides"
      label="Opening balance side"
    />
  </div>
</template>
