# Skills

Guidance that helps AI models use Open Tally MCP correctly. One set of files, delivered three ways:

1. Over MCP, with Skills over MCP (SEP-2640, `io.modelcontextprotocol/skills`), to apps that support it:
   the whole folder, at `skill://open-tally/`. It is always the version of the running app.
2. Installed as a skill by the Connect button, where the AI app supports skills.
3. As MCP server instructions and prompts, for everything else.

`open-tally/SKILL.md` holds the rules; without its header and topic list it is also the server
instructions. The other files are topics, one prompt each. `apps/server/src/mcp/skills.ts` builds
them into the program.

To add a topic, add its file to `SKILL_FILES` there (all three ways take the files from that list),
give it a prompt in `PROMPTS`, and name it under Topics in `SKILL.md`.

Keep them plain and short, so that a small model can hold them. Do not describe anything that is not
available yet.
