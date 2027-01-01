<script setup lang="ts">
import { useSessionStore } from "../stores/session.ts";
import { useUpdateStore } from "../stores/update.ts";
import MessageBox from "./MessageBox.vue";
import TeamCredit from "./TeamCredit.vue";

const session = useSessionStore();
const update = useUpdateStore();
const linked = location.pathname === "/approvals" && location.search.includes("draft=");
</script>

<template>
  <main class="signin">
    <h1>
      <img class="mark" src="/favicon.svg" alt="" width="32" height="32" />
      Open Tally MCP
    </h1>
    <div v-if="session.state === 'checking'" class="row items-center q-gutter-sm" role="status">
      <q-spinner size="24px" aria-hidden="true" />
      <span>Signing in…</span>
    </div>
    <template v-else-if="session.state === 'unreachable'">
      <MessageBox kind="error">{{ session.problem }}</MessageBox>
      <p>Start Open Tally MCP on this computer, then try again.</p>
      <q-btn unelevated no-caps color="primary" label="Try again" @click="session.start(null)" />
    </template>
    <template v-else>
      <h2>Please open this page again from the app</h2>
      <MessageBox v-if="session.problem" kind="warning">{{ session.problem }}</MessageBox>
      <MessageBox v-if="update.restarting || update.endedByUpdate">
        Open Tally MCP restarted to install an update, so this page has signed out.
      </MessageBox>
      <p>
        You are not signed in, or your sign-in has ended. It ends each time the program starts, for
        example after an update. For your safety this page can only be opened by the Open Tally MCP
        app on this computer.
      </p>
      <MessageBox v-if="linked">
        The entry you were sent to opens by itself once you have signed in.
      </MessageBox>
      <ol class="steps">
        <li>Close this tab.</li>
        <li>
          Start <strong>Open Tally MCP</strong> from the Windows Start menu, or click its icon near
          the clock.
        </li>
        <li>The page opens again, signed in.</li>
      </ol>
    </template>
    <TeamCredit />
  </main>
</template>
