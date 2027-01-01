<script setup lang="ts">
import {
  type LogRetention,
  type Mode,
  ModeSchema,
  SettingsUpdateSchema,
  TallyAddressSchema,
} from "@otm/shared";
import { computed, ref, watch } from "vue";

import GuardedConfirm from "../components/GuardedConfirm.vue";
import MessageBox from "../components/MessageBox.vue";
import PageState from "../components/PageState.vue";
import PinSettings from "../components/PinSettings.vue";
import RetentionSelect from "../components/RetentionSelect.vue";
import UpdateSettings from "../components/UpdateSettings.vue";
import { useGuardedSave } from "../composables/useGuardedSave.ts";
import { MODE_EXPLANATIONS, MODE_LABELS } from "../lib/format.ts";
import { useUnsaved } from "../lib/unsaved.ts";
import { useSettingsStore } from "../stores/settings.ts";
import { useStatusStore } from "../stores/status.ts";

const store = useSettingsStore();
const status = useStatusStore();
void store.load();
const settings = computed(() => store.settings);

const host = ref("");
const port = ref("");
const addressError = ref("");
watch(
  () => `${settings.value?.tally.host}:${settings.value?.tally.port}`,
  () => {
    if (!settings.value) return;
    host.value = settings.value.tally.host;
    port.value = String(settings.value.tally.port);
  },
  { immediate: true },
);

const suffix = ref("");
const suffixError = ref("");
watch(
  () => settings.value?.narrationSuffix,
  (saved) => (suffix.value = saved ?? ""),
  { immediate: true },
);

useUnsaved(
  () =>
    !!settings.value &&
    (host.value !== settings.value.tally.host ||
      port.value !== String(settings.value.tally.port) ||
      suffix.value.trim() !== settings.value.narrationSuffix),
);

const guard = useGuardedSave(() => status.refresh());
function chooseMode(mode: Mode): void {
  if (mode !== settings.value?.mode) void guard.apply({ mode });
}
const keep = (days: LogRetention) => void guard.apply({ logRetentionDays: days });

async function saveSuffix(): Promise<void> {
  const parsed = SettingsUpdateSchema.safeParse({ narrationSuffix: suffix.value });
  if (!parsed.success) {
    suffixError.value = parsed.error.issues[0]?.message ?? "";
    return;
  }
  suffixError.value = "";
  await guard.apply(parsed.data);
}

async function saveAddress(): Promise<void> {
  const parsed = TallyAddressSchema.safeParse({ host: host.value, port: Number(port.value) });
  if (!parsed.success) {
    addressError.value = "Enter a computer name or IP address, and a port from 1 to 65535.";
    return;
  }
  addressError.value = "";
  await guard.apply({ tally: parsed.data });
}
</script>

<template>
  <q-page class="page page--narrow">
    <h1>Settings</h1>
    <MessageBox v-if="store.error && settings && !guard.state.patch" kind="error" class="q-mb-md">
      {{ store.error }}
    </MessageBox>
    <PageState :loading="!settings" :error="settings ? '' : store.error" @retry="store.load()">
      <template v-if="settings">
        <section class="card">
          <h2 id="mode">What may AI apps do?</h2>
          <div role="radiogroup" aria-labelledby="mode">
            <div v-for="mode in ModeSchema.options" :key="mode" class="choice">
              <q-radio
                :model-value="settings.mode"
                :val="mode"
                :disable="store.saving"
                :aria-describedby="`mode-${mode}`"
                @update:model-value="chooseMode(mode)"
              >
                <strong>{{ MODE_LABELS[mode] }}</strong>
                <span v-if="mode === 'approval'" class="muted"> (recommended)</span>
              </q-radio>
              <p :id="`mode-${mode}`" class="choice__text">{{ MODE_EXPLANATIONS[mode] }}</p>
            </div>
          </div>
          <q-toggle
            :model-value="settings.perCompanyModesEnabled"
            :disable="store.saving"
            label="Choose the mode separately for each company"
            @update:model-value="guard.apply({ perCompanyModesEnabled: $event })"
          />
          <p v-if="settings.perCompanyModesEnabled" class="choice__text">
            Set each company’s mode on the
            <router-link to="/companies">Companies page</router-link>.
          </p>
        </section>

        <section class="card">
          <h2>Which entries may AI apps change?</h2>
          <q-toggle
            :model-value="settings.editScope === 'own'"
            :disable="store.saving"
            label="Only entries made through this app"
            @update:model-value="guard.apply({ editScope: $event ? 'own' : 'any' })"
          />
          <p class="choice__text">
            When off, AI apps may also change or delete entries that you made in Tally, following
            the mode above.
          </p>
        </section>

        <section class="card">
          <h2>Add your name or team ID to narrations</h2>
          <p class="choice__text">
            Added on a new line to the narration of every entry prepared by AI apps. Leave empty to
            add nothing.
          </p>
          <form class="address" data-accept @submit.prevent="saveSuffix">
            <q-input
              v-model="suffix"
              outlined
              dense
              maxlength="100"
              label="Name or team ID, for example STAFF-04"
              class="address__wide"
            />
            <q-btn outline no-caps type="submit" label="Save" :loading="store.saving" />
          </form>
          <MessageBox v-if="suffixError" kind="error">{{ suffixError }}</MessageBox>
        </section>

        <section class="card">
          <h2>Privacy</h2>
          <q-toggle
            :model-value="settings.hideSensitive"
            :disable="store.saving"
            label="Hide sensitive details from AI apps"
            @update:model-value="guard.apply({ hideSensitive: $event })"
          />
          <p class="choice__text">
            PAN, GSTIN, bank, contact and address details are not shown to AI apps. Your AI app may
            send what it reads to its own provider, so turn this on if those details should stay on
            this computer. Some GST questions may then not be answered.
          </p>
        </section>

        <section class="card">
          <h2>Approval PIN</h2>
          <PinSettings />
        </section>

        <section class="card">
          <h2>Log</h2>
          <RetentionSelect
            :model-value="settings.logRetentionDays"
            :disable="store.saving"
            @update:model-value="keep"
          />
          <p class="muted q-mt-sm">Older records are deleted automatically.</p>
        </section>

        <UpdateSettings />

        <details class="card">
          <summary>Advanced: where Tally is</summary>
          <p>Change this only if TallyPrime runs on another computer or uses another port.</p>
          <form class="address" data-accept @submit.prevent="saveAddress">
            <q-input v-model="host" outlined dense label="Computer name or IP address" />
            <q-input v-model="port" outlined dense inputmode="numeric" label="Port" />
            <q-btn outline no-caps type="submit" label="Save address" :loading="store.saving" />
          </form>
          <MessageBox v-if="addressError" kind="error">{{ addressError }}</MessageBox>
        </details>
      </template>
    </PageState>

    <GuardedConfirm :guard="guard" />
  </q-page>
</template>
