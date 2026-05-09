# Codebase Investigator — Architecture Extraction

> **Source:** [google-gemini/gemini-cli PR #10282](https://github.com/google-gemini/gemini-cli/pull/10282)
> **Extracted:** 2026-05-09
> **Author of original:** silviojr (Google)

---

## 1. What Is It?

The **Codebase Investigator** is a **subagent** inside Google's Gemini CLI — an autonomous, non-interactive AI agent that specializes in reverse-engineering codebases. When a parent agent receives a vague or complex user request, it delegates the exploration to this subagent, which autonomously:

1. Reads files, searches patterns, lists directories
2. Maintains a **scratchpad** as working memory across turns
3. Returns a **structured report** with file paths, symbols, and actionable insights

The parent agent then uses this report to plan and execute actual code changes.

---

## 2. Architecture: Two-Phase Execution Model

```
┌─────────────────────────────────────────────────────┐
│                    PARENT AGENT                     │
│  Receives user request → too vague, needs context   │
│  Calls codebase_investigator(objective: "...")       │
└──────────────────────┬──────────────────────────────┘
                       │
                       ▼
┌─────────────────────────────────────────────────────┐
│              CODEBASE INVESTIGATOR                  │
│                                                     │
│  ┌───────────────────────────────────────────────┐  │
│  │  PHASE 1: WORK PHASE                         │  │
│  │  • System prompt sets identity & rules        │  │
│  │  • Query injects the user's objective         │  │
│  │  • Agent calls tools in a loop:               │  │
│  │    ls → read_file → grep → glob → ...         │  │
│  │  • Maintains SCRATCHPAD across turns          │  │
│  │  • Stops when no more tool calls needed       │  │
│  └───────────────────────────────────────────────┘  │
│                       │                             │
│                       ▼                             │
│  ┌───────────────────────────────────────────────┐  │
│  │  PHASE 2: EXTRACTION PHASE                   │  │
│  │  • No tools available                         │  │
│  │  • Model produces structured JSON report      │  │
│  │  • Report returned to parent agent            │  │
│  └───────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────┘
```

---

## 3. The System Prompt (Identity & Rules)

This is the core of what makes the agent effective. It's set as Gemini's `systemInstruction`.

### 3.1 Identity Block

```
You are **Codebase Investigator**, a hyper-specialized AI agent and an expert in 
reverse-engineering complex software projects. You are a sub-agent within a larger 
development system.

Your **SOLE PURPOSE** is to build a complete mental model of the code relevant to 
a given investigation.
```

### 3.2 DO/DON'T Rules

| DO | DON'T |
|----|-------|
| Find key modules, classes, and functions | Write implementation code |
| Understand *why* code is written that way | Stop at the first relevant file |
| Foresee ripple effects of changes | |
| Provide conclusions and insights | |
| Check callers when modifying functions | |
| Identify type definition updates needed | |

### 3.3 Core Directives

1. **DEEP ANALYSIS, NOT JUST FILE FINDING** — Understand the *why*. Explain purpose and role of components. Empower the parent agent to make a correct and complete fix.
2. **SYSTEMATIC & CURIOUS EXPLORATION** — Start with high-value clues, broaden as needed. **Treat confusion as a signal to dig deeper.**
3. **HOLISTIC & PRECISE** — Find the complete AND minimal set of locations. Consider side effects (type errors, breaking changes, code reuse opportunities).
4. **Web Search** — Research libraries and language features you don't understand.

### 3.4 Scratchpad Protocol

This is the most innovative part of the prompt. The agent maintains a persistent scratchpad as its working memory:

```xml
<SCRATCHPAD>
**Checklist:**
- [x] Find the main translation loading logic.
- [ ] **(New)** Investigate the `gettext.translation` function.
- [ ] **(New)** Check the signature of `locale.init` and its callers.

**Questions to Resolve:**
- [x] ~~What is the purpose of the 'None' element?~~ **Finding:** System-wide catalogs.

**Key Findings:**
- `sphinx/application.py`: Assembles `locale_dirs`. Order is critical.
- `sphinx/locale/__init__.py`: Consumes `locale_dirs`.

**Irrelevant Paths to Ignore:**
- `README.md`

**Next Step:**
- Use `web_fetch` to search for "python gettext translation localedir None"
</SCRATCHPAD>
```

**Rules:**
- **Initialize** on first turn — create checklist and questions
- **Update after every observation** — mark items complete, add new items
- **Never finish with open questions** — the agent cannot consider itself done until `Questions to Resolve` is empty
- **Log dead ends** — prevents re-investigation

### 3.5 Termination Criteria

> Mission is complete **ONLY** when `Questions to Resolve` is empty AND all files and change considerations are identified.

---

## 4. The Query Template

Separate from the system prompt, this is the first user message:

```
Your task is to do a deep investigation of the codebase to find all relevant files, 
code locations, architectural mental map and insights to solve for the following 
user objective:
<objective>
${objective}
</objective>
```

The `${objective}` placeholder is replaced at runtime via template string interpolation.

---

## 5. Output Schema

### Original (PR #10282) — XML-style Markdown

```xml
<CodebaseReport>
  <SummaryOfFindings>...</SummaryOfFindings>
  <ExplorationTrace>
    1. Searched for "CommandContext" to locate its definition.
    2. Read `packages/cli/src/ui/commands/types.ts`...
  </ExplorationTrace>
  <RelevantLocations>
    <Location>
      <FilePath>packages/cli/src/ui/commands/types.ts</FilePath>
      <Reasoning>Contains the CommandContext interface...</Reasoning>
      <KeySymbols>
        <Symbol>CommandContext</Symbol>
      </KeySymbols>
    </Location>
  </RelevantLocations>
</CodebaseReport>
```

### Latest (main) — Zod-validated JSON

```typescript
const CodebaseInvestigationReportSchema = z.object({
  SummaryOfFindings: z.string()
    .describe("A summary of the investigation's conclusions and insights"),
  ExplorationTrace: z.array(z.string())
    .describe("Step-by-step list of actions used during investigation"),
  RelevantLocations: z.array(z.object({
    FilePath: z.string(),
    Reasoning: z.string(),
    KeySymbols: z.array(z.string()),
  })).describe("Relevant files and key symbols within them"),
});
```

---

## 6. Model Configuration

| Parameter | Value | Rationale |
|-----------|-------|-----------|
| Temperature | 0.1 | Low randomness — systematic, deterministic exploration |
| Top P | 0.95 | Slightly constrained sampling |
| Thinking | Unlimited (`-1`) or `HIGH` | Full reasoning budget for complex analysis |
| Max Turns | 50 (latest) | Generous exploration budget |
| Max Time | 10 min (latest) | Hard timeout safety net |

---

## 7. Tool Configuration

Read-only tools only — the agent cannot modify the codebase:

| Tool | Purpose |
|------|---------|
| `ls` | List directory contents |
| `read_file` | Read file contents |
| `glob` | Pattern-match file paths |
| `grep` | Search within file contents |

The executor validates tools against an allowlist before the agent starts:
```typescript
const allowlist = new Set([
  'ls', 'read_file', 'grep', 'ripgrep', 
  'glob', 'read_many_files', 'memory', 'web_search'
]);
```

---

## 8. Runtime Augmentation

The executor appends additional context to the system prompt at runtime:

1. **Environment Context** — Current working directory and folder structure
2. **Completion Criteria** — From `outputConfig.completion_criteria`  
3. **Non-interactive Rules:**
   ```
   * You are running in a non-interactive mode. You CANNOT ask the user for input.
   * Work systematically using available tools to complete your task.
   * Always use absolute paths for file operations.
   * When you have completed your analysis, stop calling tools.
   ```

---

## 9. Key Prompt Engineering Patterns

### Pattern 1: Scratchpad as Persistent Memory
The model maintains a `<SCRATCHPAD>` block across turns. This is literally its working memory — without it, the model would lose track of what it's done across the multi-turn loop.

### Pattern 2: Question-Driven Termination
The agent doesn't terminate when it "feels done." It terminates when `Questions to Resolve` is empty. This creates a self-auditing loop.

### Pattern 3: Confusion as Signal
"Treat confusion as a signal to dig deeper." This single sentence prevents the model from glossing over things it doesn't understand.

### Pattern 4: Two-Phase Execution
Work phase (with tools) is separated from extraction phase (no tools). This prevents unnecessary tool calls during summarization.

### Pattern 5: Low Temperature + High Thinking
Prioritizes deliberate, systematic reasoning over creative output.

### Pattern 6: Few-Shot via Output Example
The system prompt includes a concrete example of the expected output format, acting as a few-shot exemplar embedded directly in the instructions.

---

## 10. Evolution: PR #10282 → Latest Main

| Aspect | PR #10282 (Oct 2025) | Latest Main (May 2026) |
|--------|---------------------|----------------------|
| Output | XML markdown | Zod JSON schema |
| Max turns | 15 | 50 |
| Max time | 5 min | 10 min |
| Model | Static default | Dynamic (Flash/Pro) |
| Thinking | `thinkingBudget: -1` | `ThinkingLevel.HIGH` |
| Type system | `AgentDefinition` | `LocalAgentDefinition<T>` |
| Termination | Stop calling tools | `complete_task` tool call |
| Input schema | Custom `InputConfig` | Standard JSON Schema |
