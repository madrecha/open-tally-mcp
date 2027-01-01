<script setup lang="ts">
/** A suspected duplicate beside the draft. It only shows; nothing here changes anything. */
import {
  type Draft,
  type DuplicateMatch,
  type DuplicatesResponse,
  DuplicatesResponseSchema,
} from "@otm/shared";
import { computed, ref, watch } from "vue";

import { messageOf, request } from "../api/client.ts";
import MessageBox from "./MessageBox.vue";
import VoucherView from "./VoucherView.vue";

const props = defineProps<{ draft: Draft }>();

const found = ref<DuplicatesResponse | null>(null);
const error = ref("");
const chosen = ref(0);

async function load(): Promise<void> {
  found.value = null;
  error.value = "";
  chosen.value = 0;
  try {
    const path = `/api/drafts/${encodeURIComponent(props.draft.id)}/duplicates`;
    found.value = await request("GET", path, DuplicatesResponseSchema);
  } catch (failure) {
    error.value = messageOf(failure);
  }
}
watch(() => `${props.draft.id}:${props.draft.revision}`, load, { immediate: true });

const own = computed(() => (props.draft.target === "voucher" ? (props.draft.after ?? null) : null));
const other = computed(() => found.value?.matches[chosen.value] ?? null);

const STATES = {
  draft: "waiting for approval",
  approved: "being posted",
  posting: "being posted",
  unknown: "it may or may not be in Tally",
  posted: "posted, but no entry like this is in Tally on that date now",
  rejected: "rejected",
  failed: "failed",
} as const;

function source(match: DuplicateMatch): string {
  if (match.source === "draft") {
    return `Earlier request from ${match.originClient}, ${STATES[match.status]}`;
  }
  const number = match.voucher.voucherNumber;
  const saved = number ? `Saved in Tally, voucher ${number}` : "Saved in Tally";
  return match.originClient ? `${saved}, asked by ${match.originClient}` : saved;
}
</script>

<template>
  <div class="compare" aria-live="polite">
    <MessageBox v-if="error" kind="error">
      {{ error }}
      <div><q-btn outline no-caps label="Try again" @click="load" /></div>
    </MessageBox>
    <p v-else-if="!found" class="muted">Reading the other entry…</p>
    <template v-else>
      <MessageBox v-if="found.problem" kind="warning" class="q-mb-sm">
        {{ found.problem }}
        <div><q-btn outline no-caps label="Try again" @click="load" /></div>
      </MessageBox>
      <MessageBox v-if="!found.matches.length && !found.problem" kind="warning">
        The other entry can no longer be found: it may have been deleted or changed.
      </MessageBox>
      <div v-if="found.matches.length > 1" class="compare__pick">
        <span>{{ found.matches.length + found.more }} entries look like this one.</span>
        <q-btn
          v-for="(match, index) in found.matches"
          :key="index"
          no-caps
          dense
          :outline="index !== chosen"
          :unelevated="index === chosen"
          :color="index === chosen ? 'primary' : undefined"
          :aria-pressed="index === chosen"
          :label="`${index + 1}`"
          :aria-label="`Compare with entry ${index + 1}: ${source(match)}`"
          @click="chosen = index"
        />
      </div>
      <div v-if="other && own" class="change change--two">
        <section class="change__side">
          <h4>This entry</h4>
          <VoucherView :voucher="own" caption="This entry" />
        </section>
        <section class="change__side">
          <h4>{{ source(other) }}</h4>
          <VoucherView :voucher="other.voucher" :caption="source(other)" />
          <p v-if="other.draftId">
            <router-link :to="{ path: '/approvals', query: { draft: other.draftId } }">
              Open that request
            </router-link>
          </p>
        </section>
      </div>
    </template>
  </div>
</template>
