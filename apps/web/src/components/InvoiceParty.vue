<script setup lang="ts">
/** The customer or supplier of an invoice. Its amount follows the other lines. */
import { formatMoney, RegistrationTypeSchema } from "@otm/shared";

import { REGISTRATION_LABELS } from "../lib/format.ts";
import type { PartyForm } from "../lib/voucherForm.ts";
import LineExtras from "./LineExtras.vue";
import MasterPicker from "./MasterPicker.vue";
import MessageBox from "./MessageBox.vue";

// Part of the store's form, edited in place.
defineProps<{
  party: PartyForm;
  company: string;
  totalPaise: number;
  /** Why the party's line must stay as Tally has it, when it must. */
  fixed?: string | undefined;
}>();

const registrations = [
  { value: "", label: "Not set" },
  ...RegistrationTypeSchema.options.map((value) => ({ value, label: REGISTRATION_LABELS[value] })),
];
</script>

<template>
  <!-- eslint-disable vue/no-mutating-props -->
  <fieldset class="line party">
    <legend>Party</legend>
    <div class="fields">
      <div v-if="fixed" class="fixed-field">
        <span>Party ledger (cannot be changed)</span>
        {{ party.ledger }}
      </div>
      <MasterPicker
        v-else
        v-model="party.ledger"
        kind="ledger"
        :company="company"
        label="Party ledger"
      />
      <q-input v-model="party.gstin" outlined dense label="GSTIN" />
      <q-select
        v-model="party.registrationType"
        outlined
        dense
        emit-value
        map-options
        :options="registrations"
        label="GST registration"
      />
      <q-input v-model="party.state" outlined dense label="State" />
      <q-input v-model="party.placeOfSupply" outlined dense label="Place of supply" />
    </div>
    <MessageBox v-if="party.ledger.trim() !== party.was" kind="warning" class="q-mt-sm">
      The party was changed. Check the GSTIN, state and place of supply: they may still be those of
      {{ party.was }}.
    </MessageBox>
    <p class="party__total">
      Party amount <strong>₹{{ formatMoney(Math.max(totalPaise, 0)) }}</strong>
      <span class="muted">Follows the items and ledger lines.</span>
    </p>
    <p v-if="fixed" class="muted">{{ fixed }}</p>
    <LineExtras v-else :line="party" :bill-total="totalPaise" of="the party" />
  </fieldset>
</template>
