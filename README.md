# Codebase Investigator Clone

A standalone, reusable clone of Google's Gemini CLI **Codebase Investigator** subagent — extracted from [PR #10282](https://github.com/google-gemini/gemini-cli/pull/10282) and the latest `main` branch.

## What Is This?

An autonomous AI subagent that deeply explores codebases and returns structured reports with:
- **Summary of findings** — root cause, architectural insights, implementation guidance
- **Exploration trace** — step-by-step record of what the agent investigated
- **Relevant locations** — file paths, reasoning, and key symbols

## Project Structure

```
codebase-investigator/
├── docs/
│   └── codebase-investigator-extraction.md   # Full extraction documentation
├── src/
│   ├── prompts/
│   │   ├── system-prompt.md                  # The system prompt (identity & rules)
│   │   └── query-template.md                 # The query template
│   ├── schemas/
│   │   └── report-schema.ts                  # Zod output schema
│   ├── agent-definition.ts                   # The agent definition config
│   ├── executor.ts                           # The two-phase executor loop
│   ├── template-engine.ts                    # Template string interpolation
│   └── types.ts                              # TypeScript type definitions
├── examples/
│   └── example-report.json                   # Example output
├── package.json
├── tsconfig.json
└── README.md
```

## Quick Start

```bash
npm install
npm run build
```

## Customization

The prompts are in `src/prompts/` as standalone markdown files — edit them freely.  
The agent config is in `src/agent-definition.ts` — tweak model, tools, limits.  
The output schema is in `src/schemas/report-schema.ts` — add/remove fields.

## License

Original code © 2025 Google LLC, Apache-2.0. This clone is for educational/personal use.
