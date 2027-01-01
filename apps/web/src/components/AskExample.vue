<script setup lang="ts">
/** One request, with a button that copies it. */
import { Check, Copy } from "@lucide/vue";
import { ref, watch } from "vue";

import { announce } from "../lib/announce.ts";
import { copyText } from "../lib/clipboard.ts";
import AppIcon from "./AppIcon.vue";

const props = defineProps<{ text: string; disable?: boolean }>();
const copied = ref(false);
watch(
  () => props.text,
  () => (copied.value = false),
);

async function copy(): Promise<void> {
  copied.value = await copyText(props.text);
  announce(
    copied.value
      ? "Copied. Now paste it into your AI app."
      : "This browser would not copy. Select the words and press Ctrl+C.",
  );
}
</script>

<template>
  <div class="ask">
    <p class="ask__text">{{ text }}</p>
    <q-btn
      outline
      no-caps
      :disable="disable"
      :aria-label="`${copied ? 'Copied' : 'Copy'}: ${text}`"
      @click="copy"
    >
      <AppIcon :icon="copied ? Check : Copy" /><span>{{ copied ? "Copied" : "Copy" }}</span>
    </q-btn>
  </div>
</template>
