<script setup lang="ts">
import {
  CircleCheck,
  CircleX,
  Hourglass,
  Keyboard,
  Menu,
  Monitor,
  Moon,
  Search,
  Sun,
  SunMoon,
} from "@lucide/vue";
import { useQuasar } from "quasar";
import { computed, nextTick, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";

import AppIcon from "../components/AppIcon.vue";
import GoToDialog from "../components/GoToDialog.vue";
import KeyBar from "../components/KeyBar.vue";
import KeyHint from "../components/KeyHint.vue";
import KeysDialog from "../components/KeysDialog.vue";
import PinResetNotice from "../components/PinResetNotice.vue";
import TeamCredit from "../components/TeamCredit.vue";
import UpdateBanner from "../components/UpdateBanner.vue";
import { useEditingPing } from "../composables/useEditingPing.ts";
import { useLayer } from "../composables/useLayer.ts";
import { usePolling } from "../composables/usePolling.ts";
import { announcement } from "../lib/announce.ts";
import type { Actions } from "../lib/commands.ts";
import { keyText } from "../lib/keys.ts";
import { gotoOpen, helpOpen, keyHints } from "../lib/ui.ts";
import { pages } from "../pages.ts";
import { useStatusStore } from "../stores/status.ts";
import { useUpdateStore } from "../stores/update.ts";
import { saveTheme, type Theme } from "../theme.ts";

const $q = useQuasar();
const status = useStatusStore();
const route = useRoute();
const router = useRouter();
const menuOpen = ref(false);
usePolling(() => status.refresh(), 8);
const update = useUpdateStore();
usePolling(() => update.refresh(), 60);
useEditingPing();
watch(
  () => status.status?.version,
  (version) => version && update.noticeVersion(version),
  { immediate: true },
);

useLayer({
  actions: () => {
    const actions: Actions = {
      goto: { run: () => (gotoOpen.value = true) },
      help: { run: () => (helpOpen.value = true) },
    };
    for (const page of pages) actions[page.command] = { run: () => void router.push(page.path) };
    return actions;
  },
});

// A new page takes the focus, so that the keys work on it at once.
watch(
  () => route.path,
  async () => {
    await nextTick();
    const content = document.getElementById("content");
    if (!content?.contains(document.activeElement)) content?.focus();
  },
);

const connection = computed(() => {
  if (update.restarting) return { icon: Hourglass, tone: "muted", text: "Restarting to update" };
  if (status.error) return { icon: CircleX, tone: "bad", text: "App not answering" };
  if (!status.status) return { icon: Hourglass, tone: "muted", text: "Checking…" };
  return status.status.tally.connected
    ? { icon: CircleCheck, tone: "good", text: "Tally connected" }
    : { icon: CircleX, tone: "bad", text: "Tally not connected" };
});

const forYou = computed(() => (status.status?.pendingDrafts ?? 0) + status.needsCheck);
const forYouText = computed(() => {
  const waiting = `${status.status?.pendingDrafts ?? 0} waiting for approval`;
  return status.needsCheck ? `${waiting}, ${status.needsCheck} not finished` : waiting;
});

const themes: { value: Theme; label: string; icon: typeof Sun }[] = [
  { value: "auto", label: "Same as Windows", icon: Monitor },
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
];
const setTheme = (theme: Theme) => $q.dark.set(saveTheme(theme));

function skip(): void {
  document.getElementById("content")?.focus();
}
</script>

<template>
  <q-layout view="hHh Lpr fFf">
    <a class="skip" href="#content" @click.prevent="skip">Skip to content</a>
    <q-header class="bar">
      <q-toolbar>
        <q-btn
          flat
          round
          dense
          aria-label="Menu"
          :aria-expanded="menuOpen"
          class="lt-md"
          @click="menuOpen = !menuOpen"
        >
          <AppIcon :icon="Menu" :size="18" />
          <q-tooltip>Menu</q-tooltip>
        </q-btn>
        <q-toolbar-title>
          <img class="mark" src="/favicon.svg" alt="" width="24" height="24" />
          Open Tally MCP
        </q-toolbar-title>
        <router-link to="/" class="connection" role="status">
          <AppIcon :icon="connection.icon" :class="connection.tone" />
          <span>{{ connection.text }}</span>
        </router-link>
        <q-btn flat no-caps dense class="bar__goto" aria-label="Go to" @click="gotoOpen = true">
          <AppIcon :icon="Search" /><span class="gt-xs">Go to</span><KeyHint id="goto" />
          <q-tooltip>Go to a page or action</q-tooltip>
        </q-btn>
        <q-btn flat round dense aria-label="Keys" @click="helpOpen = true">
          <AppIcon :icon="Keyboard" :size="18" />
          <q-tooltip>All keys ({{ keyText("help") }})</q-tooltip>
        </q-btn>
        <q-btn flat round dense aria-label="Light or dark colours">
          <AppIcon :icon="SunMoon" :size="18" />
          <q-tooltip>Light or dark colours</q-tooltip>
          <q-menu>
            <q-list dense>
              <q-item
                v-for="theme in themes"
                :key="theme.value"
                v-close-popup
                clickable
                @click="setTheme(theme.value)"
              >
                <q-item-section side><AppIcon :icon="theme.icon" /></q-item-section>
                <q-item-section>{{ theme.label }}</q-item-section>
              </q-item>
              <q-item v-close-popup clickable @click="keyHints = !keyHints">
                <q-item-section side><AppIcon :icon="Keyboard" /></q-item-section>
                <q-item-section>{{ keyHints ? "Hide" : "Show" }} the key hints</q-item-section>
              </q-item>
            </q-list>
          </q-menu>
        </q-btn>
      </q-toolbar>
    </q-header>

    <q-drawer v-model="menuOpen" show-if-above :width="200">
      <nav aria-label="Main">
        <q-list>
          <q-item
            v-for="page in pages"
            :key="page.path"
            dense
            clickable
            class="nav"
            :exact="page.path === '/'"
            :to="page.path"
          >
            <q-item-section side><AppIcon :icon="page.icon" /></q-item-section>
            <q-item-section>{{ page.label }}</q-item-section>
            <q-item-section v-if="page.path === '/approvals' && forYou" side>
              <span
                class="count"
                :class="{ 'count--check': status.needsCheck }"
                :aria-label="forYouText"
                :title="forYouText"
              >
                {{ forYou }}
              </span>
            </q-item-section>
            <q-item-section side class="nav__key"><KeyHint :id="page.command" /></q-item-section>
          </q-item>
        </q-list>
      </nav>
      <TeamCredit />
    </q-drawer>

    <q-page-container>
      <main id="content" tabindex="-1">
        <UpdateBanner v-if="update.restarting || update.updatedTo" />
        <PinResetNotice />
        <router-view />
      </main>
    </q-page-container>

    <q-footer v-if="keyHints" class="footer">
      <KeyBar />
    </q-footer>
    <p class="announce" :class="{ 'announce--shown': announcement }" role="status">
      {{ announcement }}
    </p>
    <GoToDialog />
    <KeysDialog />
  </q-layout>
</template>
