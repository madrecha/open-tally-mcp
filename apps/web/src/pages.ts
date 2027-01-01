import {
  Building2,
  History,
  House,
  Link2,
  ListChecks,
  MessageCircleQuestion,
  Settings,
} from "@lucide/vue";

/** The order here is the order in the menu, and the number after Alt. */
export const pages = [
  { path: "/", label: "Home", icon: House, command: "page-1" },
  { path: "/approvals", label: "Approvals", icon: ListChecks, command: "page-2" },
  { path: "/companies", label: "Companies", icon: Building2, command: "page-3" },
  { path: "/log", label: "Log", icon: History, command: "page-4" },
  { path: "/connect", label: "Connect", icon: Link2, command: "page-5" },
  { path: "/settings", label: "Settings", icon: Settings, command: "page-6" },
  { path: "/ask", label: "What can I ask?", icon: MessageCircleQuestion, command: "page-7" },
] as const;
