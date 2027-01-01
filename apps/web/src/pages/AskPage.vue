<script setup lang="ts">
/** “What can I ask?”: ready requests to copy into an AI app, and a form that writes one. */
import { computed, ref } from "vue";

import AskExample from "../components/AskExample.vue";
import MasterPicker from "../components/MasterPicker.vue";
import MessageBox from "../components/MessageBox.vue";
import { build, EXAMPLES, type Field, TASKS, type Values } from "../lib/ask.ts";
import { useCompaniesStore } from "../stores/companies.ts";
import { useStatusStore } from "../stores/status.ts";

const companies = useCompaniesStore();
const status = useStatusStore();
void companies.load();

const taskId = ref(TASKS[0]!.id);
const task = computed(() => TASKS.find((item) => item.id === taskId.value) ?? TASKS[0]!);
// Kept when the task changes, so that a company or date is typed once.
const values = ref<Values>({});
const request = computed(() => build(task.value, values.value));

const mode = computed(() => status.status?.mode);
const names = computed(() => (companies.companies ?? []).map((company) => company.name));
/** Where ledger names are looked up: the chosen company, or the first one open. */
const lookIn = computed(
  () => values.value["company"]?.trim() || (status.status?.openCompanies[0] ?? ""),
);

const set = (field: Field, value: string | number | null) =>
  (values.value = { ...values.value, [field.key]: String(value ?? "") });
</script>

<template>
  <q-page class="page page--narrow">
    <h1>What can I ask?</h1>
    <p>
      Copy a request, paste it into your AI app and send it. Change the names, dates and amounts to
      your own. Ordinary words are fine.
    </p>
    <MessageBox v-if="mode === 'direct'" kind="warning" class="q-mb-md">
      Direct Write is on: a request that adds an entry puts it into Tally at once, without your
      approval.
    </MessageBox>
    <MessageBox v-else-if="mode === 'read_only'" kind="info" class="q-mb-md">
      The mode is Read Only: you can ask for reports, but nothing can be added to Tally.
    </MessageBox>
    <p v-else class="muted">
      A request marked <span class="chip chip--create">Adds an entry</span> only prepares a draft.
      Tally changes after you approve it on the <router-link to="/approvals">Approvals</router-link>
      page.
    </p>

    <section class="card" aria-labelledby="write">
      <h2 id="write">Write my request</h2>
      <div class="ask__form">
        <q-select
          v-model="taskId"
          outlined
          dense
          emit-value
          map-options
          label="What do you want to do?"
          :options="TASKS.map((item) => ({ label: item.title, value: item.id }))"
        />
        <template v-for="field in task.fields" :key="`${task.id}-${field.key}`">
          <MasterPicker
            v-if="field.kind === 'ledger' && lookIn"
            :model-value="values[field.key] ?? ''"
            :label="field.label"
            kind="ledger"
            :company="lookIn"
            @update:model-value="set(field, $event)"
          />
          <q-input
            v-else
            :model-value="values[field.key] ?? ''"
            outlined
            dense
            :label="field.optional ? `${field.label} (optional)` : field.label"
            :placeholder="field.placeholder"
            :list="field.kind === 'company' ? 'ask-companies' : undefined"
            @update:model-value="set(field, $event)"
          />
        </template>
        <datalist id="ask-companies">
          <option v-for="name in names" :key="name" :value="name" />
        </datalist>
      </div>
      <h3>Your request</h3>
      <span v-if="task.entry" class="chip chip--create">Adds an entry</span>
      <AskExample :text="request.text" :disable="request.missing.length > 0" />
      <p v-if="request.missing.length" class="muted">
        Still to fill: {{ request.missing.join(", ") }}.
      </p>
    </section>

    <section v-for="group in EXAMPLES" :key="group.title" class="card">
      <h2>{{ group.title }}</h2>
      <div v-for="example in group.examples" :key="example.text">
        <span v-if="example.entry" class="chip chip--create">Adds an entry</span>
        <AskExample :text="example.text" />
      </div>
    </section>

    <p class="muted">
      GST sales and purchase entries, and adding or changing stock items, are not available yet.
      Your AI app must be connected first: see <router-link to="/connect">Connect</router-link>.
    </p>
  </q-page>
</template>
