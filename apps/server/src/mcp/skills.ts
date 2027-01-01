/**
 * The guidance files in `skills/`, built into the program. They are served here over Skills over MCP
 * (SEP-2640) and as MCP instructions and prompts, and installed as a skill by the Connect button.
 */
import {
  memorySkillFiles,
  SkillsExtension,
  type SkillCatalog,
  type SkillCatalogOptions,
} from "@modelcontextprotocol/server/ext/skills";

import changes from "../../../../skills/open-tally/changes-and-drafts.md" with { type: "text" };
import companyNotes from "../../../../skills/open-tally/company-notes.md" with { type: "text" };
import gst from "../../../../skills/open-tally/gst-invoices.md" with { type: "text" };
import ledgers from "../../../../skills/open-tally/finding-ledgers.md" with { type: "text" };
import reports from "../../../../skills/open-tally/reading-reports.md" with { type: "text" };
import skill from "../../../../skills/open-tally/SKILL.md" with { type: "text" };
import vouchers from "../../../../skills/open-tally/choosing-a-voucher.md" with { type: "text" };

/** The files of the installable skill, by path inside its folder. */
export const SKILL_FILES: Readonly<Record<string, string>> = {
  "SKILL.md": skill,
  "finding-ledgers.md": ledgers,
  "choosing-a-voucher.md": vouchers,
  "gst-invoices.md": gst,
  "reading-reports.md": reports,
  "changes-and-drafts.md": changes,
  "company-notes.md": companyNotes,
};

/** The skill's folder, and the `name` in its header: SEP-2640 wants the two to match. */
export const SKILL_NAME = "open-tally";

/**
 * The files as the Skills extension serves them, at `skill://open-tally/...`.
 * Clients on the older handshake are offered it too: that is the SDK's default, and it was left so
 * because it changes nothing in their tools or prompts.
 *
 * A problem never stops the app: a skill that is not valid is left out, and `null` means the
 * extension is not offered. Instructions and prompts work either way.
 */
export async function loadSkills(
  files: Readonly<Record<string, string>> = SKILL_FILES,
  options: SkillCatalogOptions = {},
): Promise<SkillCatalog | null> {
  try {
    const inFolder = Object.entries(files).map(([path, text]) => [`${SKILL_NAME}/${path}`, text]);
    return await SkillsExtension.load(memorySkillFiles(Object.fromEntries(inFolder)), options);
  } catch (error) {
    console.warn("The skill files cannot be served over MCP:", error);
    return null;
  }
}

/** SKILL.md without its header, and without the list of files an MCP client cannot open. */
export const INSTRUCTIONS: string = skill
  .replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "")
  .split("## Topics")[0]!
  .trim();

const prompt = (name: string, description: string, text: string) => ({ name, description, text });

export const PROMPTS = [
  prompt("finding-ledgers", "How to find the right ledger", ledgers),
  prompt("choosing-a-voucher", "Which voucher type to use", vouchers),
  prompt("gst-invoices", "Sales, purchase, credit and debit notes with GST", gst),
  prompt("reading-reports", "How to read reports and periods", reports),
  prompt("changes-and-drafts", "Adding, changing and deleting; drafts", changes),
  prompt("company-notes", "Using and suggesting company notes", companyNotes),
];
