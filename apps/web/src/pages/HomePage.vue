<script setup lang="ts">
/** What needs the user, most pressing first; then how things stand. */
import {
  ArrowRight,
  CircleCheck,
  CircleX,
  Info,
  ListChecks,
  NotebookPen,
  TriangleAlert,
} from "@lucide/vue";
import { type Component, computed, ref } from "vue";
import { useRouter } from "vue-router";

import AppIcon from "../components/AppIcon.vue";
import PageState from "../components/PageState.vue";
import { useEntryList } from "../composables/useEntryList.ts";
import { useLayer } from "../composables/useLayer.ts";
import { usePolling } from "../composables/usePolling.ts";
import type { Actions } from "../lib/commands.ts";
import { describeDraft, draftTitle, MODE_EXPLANATIONS, MODE_LABELS } from "../lib/format.ts";
import { useCompaniesStore } from "../stores/companies.ts";
import { useDraftsStore } from "../stores/drafts.ts";
import { useStatusStore } from "../stores/status.ts";
import { useUpdateStore } from "../stores/update.ts";

const store = useStatusStore();
const drafts = useDraftsStore();
const companies = useCompaniesStore();
const router = useRouter();
const update = useUpdateStore();
const status = computed(() => store.status);
usePolling(() => Promise.all([drafts.refresh(), companies.load()]), 10);

const SHOWN = 5;
const waiting = computed(() => drafts.items.filter((draft) => draft.status === "draft"));
const suggestions = computed(
  () => (companies.notes ?? []).filter((note) => note.status === "pending").length,
);

interface Task {
  key: string;
  tone: "error" | "warning" | "info";
  icon: Component;
  title: string;
  text: string;
  to?: string;
  action?: string;
}

const tasks = computed<Task[]>(() => {
  const now = status.value;
  if (!now) return [];
  const list: Task[] = [];
  if (!now.tally.connected) {
    list.push({
      key: "tally",
      tone: "error",
      icon: CircleX,
      title: "Tally is not connected",
      text: now.tally.message,
    });
  } else if (!now.openCompanies.length) {
    list.push({
      key: "company",
      tone: "warning",
      icon: TriangleAlert,
      title: "No company is open in Tally",
      text: "Open a company in TallyPrime. AI apps can only work with a company that is open.",
    });
  }
  const unsure = store.needsCheck;
  if (unsure) {
    list.push({
      key: "unsure",
      tone: "warning",
      icon: TriangleAlert,
      title: unsure === 1 ? "1 entry was not finished" : `${unsure} entries were not finished`,
      text: "Tally stopped answering while saving. Check in Tally before entering anything again.",
      to: "/approvals",
      action: "Look now",
    });
  }
  const count = now.pendingDrafts;
  if (count) {
    list.push({
      key: "waiting",
      tone: "info",
      icon: ListChecks,
      title: count === 1 ? "1 entry waits for you" : `${count} entries wait for you`,
      text: "Nothing changes in Tally until you approve it.",
      to: "/approvals",
      action: "Check and approve",
    });
  }
  if (suggestions.value) {
    list.push({
      key: "notes",
      tone: "info",
      icon: NotebookPen,
      title:
        suggestions.value === 1
          ? "1 company note is suggested"
          : `${suggestions.value} company notes are suggested`,
      text: "An AI app suggested it. It is used only if you accept it.",
      to: "/companies",
      action: "Read and decide",
    });
  }
  return list;
});

const page = ref<{ $el: HTMLElement } | null>(null);
const list = useEntryList(computed(() => page.value?.$el ?? null));
function homeActions(target: HTMLElement | null): Actions {
  const actions = list.actions(target);
  const to = target?.dataset["to"];
  if (to) actions.open = { run: () => void router.push(to) };
  return actions;
}
useLayer({ actions: homeActions });
</script>

<template>
  <q-page ref="page" class="page">
    <h1>Home</h1>
    <PageState :loading="!status" :error="store.error" @retry="store.refresh()">
      <template v-if="status">
        <section aria-labelledby="todo">
          <h2 id="todo">What needs you</h2>
          <div v-if="!tasks.length" class="empty" role="status">
            <AppIcon :icon="CircleCheck" :size="28" />
            <h3>Nothing needs you now</h3>
            <p>When an AI app prepares an entry, it appears here by itself.</p>
            <router-link to="/ask">See what you can ask your AI app</router-link>
          </div>
          <ul v-else class="tasks">
            <li
              v-for="task in tasks"
              :key="task.key"
              class="task"
              :class="`task--${task.tone}`"
              data-entry
              tabindex="0"
              :data-to="task.to"
            >
              <AppIcon :icon="task.icon" :size="20" class="task__icon" />
              <div class="task__body">
                <h3>{{ task.title }}</h3>
                <p>{{ task.text }}</p>
                <template v-if="task.key === 'tally'">
                  <ol class="steps">
                    <li>Open TallyPrime on this computer and keep it open.</li>
                    <li>In Tally, press F1 (Help), then Settings, then Connectivity.</li>
                    <li>
                      Set “TallyPrime acts as” to Both, with port {{ status.tally.port }}. Restart
                      Tally.
                    </li>
                  </ol>
                  <p>This page updates by itself once Tally answers.</p>
                </template>
              </div>
              <q-btn
                v-if="task.to"
                no-caps
                :unelevated="task.key !== 'notes'"
                :outline="task.key === 'notes'"
                :color="task.key === 'notes' ? undefined : 'primary'"
                :to="task.to"
              >
                <span>{{ task.action }}</span
                ><AppIcon :icon="ArrowRight" />
              </q-btn>
            </li>
          </ul>
        </section>

        <section v-if="waiting.length" aria-labelledby="next-up" class="q-mt-lg">
          <h2 id="next-up">Waiting for approval</h2>
          <ul class="queue">
            <li
              v-for="draft in waiting.slice(0, SHOWN)"
              :key="draft.id"
              data-entry
              tabindex="0"
              :data-to="`/approvals?draft=${encodeURIComponent(draft.id)}`"
            >
              <span class="chip" :class="`chip--${draft.operation}`">{{ draftTitle(draft) }}</span>
              <span class="figures">{{ describeDraft(draft) }}</span>
              <router-link :to="`/approvals?draft=${encodeURIComponent(draft.id)}`">
                Check
              </router-link>
            </li>
          </ul>
          <p v-if="waiting.length > SHOWN" class="muted">
            And {{ waiting.length - SHOWN }} more on the
            <router-link to="/approvals">Approvals page</router-link>.
          </p>
        </section>

        <section aria-labelledby="stand" class="q-mt-lg">
          <h2 id="stand">How things stand</h2>
          <dl class="stand card">
            <dt>Tally</dt>
            <dd :class="status.tally.connected ? 'good' : 'bad'">
              {{ status.tally.connected ? "Connected" : "Not connected" }}
            </dd>
            <dt>Open company</dt>
            <dd>{{ status.openCompanies.join(", ") || "None" }}</dd>
            <dt>Mode</dt>
            <dd>
              <strong>{{ MODE_LABELS[status.mode] }}.</strong> {{ MODE_EXPLANATIONS[status.mode] }}
              <router-link to="/settings">Change mode</router-link>
            </dd>
            <dt>Version</dt>
            <dd>{{ status.version }}</dd>
          </dl>
          <div v-if="update.waitingVersion" class="box box--info q-mb-sm" role="status">
            <AppIcon :icon="Info" :size="18" />
            <div class="box__body">
              Version {{ update.waitingVersion }} of Open Tally MCP is ready.
              <router-link to="/settings?section=updates">See the update</router-link>
            </div>
          </div>
          <div v-if="status.mode === 'direct'" class="box box--warning" role="status">
            <AppIcon :icon="TriangleAlert" :size="18" />
            <div class="box__body">
              Direct Write is on. Entries from AI apps go into Tally without your approval.
            </div>
          </div>
          <div v-if="status.educationMode" class="box box--info q-mt-sm" role="status">
            <AppIcon :icon="Info" :size="18" />
            <div class="box__body">
              <strong>Tally is in Education mode.</strong> It only takes entries dated the 1st, 2nd
              or 31st of a month. Ask for one of those dates, or activate your Tally licence.
            </div>
          </div>
        </section>
      </template>
    </PageState>
  </q-page>
</template>
