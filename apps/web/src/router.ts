import { createRouter, createWebHistory } from "vue-router";

import ApprovalsPage from "./pages/ApprovalsPage.vue";
import AskPage from "./pages/AskPage.vue";
import CompaniesPage from "./pages/CompaniesPage.vue";
import ConnectPage from "./pages/ConnectPage.vue";
import HomePage from "./pages/HomePage.vue";
import LogPage from "./pages/LogPage.vue";
import SettingsPage from "./pages/SettingsPage.vue";

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: "/", component: HomePage, meta: { title: "Home" } },
    { path: "/approvals", component: ApprovalsPage, meta: { title: "Approvals" } },
    { path: "/companies", component: CompaniesPage, meta: { title: "Companies" } },
    { path: "/log", component: LogPage, meta: { title: "Log" } },
    { path: "/connect", component: ConnectPage, meta: { title: "Connect" } },
    { path: "/settings", component: SettingsPage, meta: { title: "Settings" } },
    { path: "/ask", component: AskPage, meta: { title: "What can I ask?" } },
    { path: "/:unknown(.*)*", redirect: "/" },
  ],
});

router.afterEach((to) => {
  if (typeof to.meta.title === "string") document.title = `${to.meta.title} · Open Tally MCP`;
});
