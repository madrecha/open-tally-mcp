<script setup lang="ts">
import type { ConnectClient } from "@otm/shared";
import { computed, ref } from "vue";

import ConfirmDialog from "../components/ConfirmDialog.vue";
import ConnectCard from "../components/ConnectCard.vue";
import PageState from "../components/PageState.vue";
import SetupSteps from "../components/SetupSteps.vue";
import { useEntryList } from "../composables/useEntryList.ts";
import { useLayer } from "../composables/useLayer.ts";
import { usePolling } from "../composables/usePolling.ts";
import type { Actions } from "../lib/commands.ts";
import { useConnectStore } from "../stores/connect.ts";

const store = useConnectStore();
// An app installed or a setting changed meanwhile shows up without a reload.
usePolling(() => store.load(), 20);

const leaving = ref<ConnectClient | null>(null);
function disconnect(): void {
  const client = leaving.value;
  leaving.value = null;
  if (client) void store.disconnect(client.id);
}

const page = ref<{ $el: HTMLElement } | null>(null);
const list = useEntryList(computed(() => page.value?.$el ?? null));
function connectActions(target: HTMLElement | null): Actions {
  const actions = list.actions(target);
  const entry = list.current(target);
  const client = store.found.find((item) => item.id === entry?.dataset["id"]);
  if (!entry || !client) return actions;
  const details = entry.querySelector("details");
  if (target === entry) {
    actions.open = { run: () => details && (details.open = !details.open) };
  }
  if (client.connected && !store.doing[client.id]) {
    actions.remove = { hint: "Disconnect", run: () => (leaving.value = client) };
  }
  return actions;
}
useLayer({ actions: connectActions });
</script>

<template>
  <q-page ref="page" class="page page--narrow">
    <h1>Connect</h1>
    <p>
      Connect your AI app, so that it can work with your Tally. Before an app’s settings file is
      changed, a backup copy of it is saved. Disconnect takes out only what Open Tally MCP added.
      Once connected, see <router-link to="/ask">what you can ask</router-link>.
    </p>
    <PageState :loading="!store.clients" :error="store.error" @retry="store.load()">
      <section aria-labelledby="found">
        <h2 id="found">AI apps found on this computer</h2>
        <div v-if="!store.found.length" class="empty">
          <h3>No AI app was found</h3>
          <p>Install one, and it appears here. The others below can be set up by hand.</p>
        </div>
        <ConnectCard
          v-for="client in store.found"
          :key="client.id"
          :client="client"
          @disconnect="leaving = $event"
        />
      </section>

      <section v-if="store.others.length" aria-labelledby="others" class="q-mt-lg">
        <h2 id="others">Other AI apps</h2>
        <p class="muted">Not found on this computer. Here is how to set them up by hand.</p>
        <details v-for="client in store.others" :key="client.id" class="card">
          <summary>{{ client.name }}</summary>
          <SetupSteps :client="client" />
        </details>
      </section>
    </PageState>

    <ConfirmDialog
      :open="!!leaving"
      :title="`Disconnect ${leaving?.name}?`"
      confirm-label="Disconnect"
      @cancel="leaving = null"
      @confirm="disconnect"
    >
      <p>
        {{ leaving?.name }} will no longer be able to work with Tally. Its other settings stay, and
        you can connect it again at any time.
      </p>
    </ConfirmDialog>
  </q-page>
</template>
