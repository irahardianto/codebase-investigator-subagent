/**
 * Codebase Investigator — Agent Definition
 *
 * The complete, self-contained configuration for the Codebase Investigator agent.
 * This is the main entry point — import this and pass it to the executor.
 *
 * Cloned from google-gemini/gemini-cli (PR #10282 + latest main).
 *
 * ## Customization Points:
 * - Edit `src/prompts/system-prompt.md` to change the agent's identity & rules
 * - Edit `src/prompts/query-template.md` to change how objectives are injected
 * - Modify `modelConfig` below to change model, temperature, thinking budget
 * - Modify `runConfig` below to change max turns and time limits
 * - Modify `toolConfig` below to add/remove tools
 */

import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AgentDefinition } from './types.js';

// ---------------------------------------------------------------------------
// Resolve prompt file paths relative to this module
// ---------------------------------------------------------------------------

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

function loadPrompt(relativePath: string): string {
  const fullPath = resolve(__dirname, relativePath);
  return readFileSync(fullPath, 'utf-8');
}

// ---------------------------------------------------------------------------
// Agent Definition Factory
// ---------------------------------------------------------------------------

export interface AgentDefinitionOptions {
  /** Override the model ID. Defaults to 'gemini-2.5-flash'. */
  model?: string;
  /** Override the temperature. Defaults to 0.1 (deterministic). */
  temperature?: number;
  /** Override the top-p. Defaults to 0.95. */
  topP?: number;
  /** Override the thinking budget. Defaults to -1 (unlimited). */
  thinkingBudget?: number;
  /** Override max turns. Defaults to 50. */
  maxTurns?: number;
  /** Override max time in minutes. Defaults to 10. */
  maxTimeMinutes?: number;
  /** Override the list of tools. Defaults to read-only tools. */
  tools?: string[];
  /** Override the system prompt. Defaults to loading from system-prompt.md. */
  systemPrompt?: string;
  /** Override the query template. Defaults to loading from query-template.md. */
  queryTemplate?: string;
}

/**
 * Creates the Codebase Investigator agent definition.
 *
 * @param options - Optional overrides for any part of the configuration.
 * @returns A complete `AgentDefinition` ready to be passed to the executor.
 *
 * @example
 * ```ts
 * import { createCodebaseInvestigator } from './agent-definition.js';
 * import { AgentExecutor } from './executor.js';
 *
 * const definition = createCodebaseInvestigator({ maxTurns: 30 });
 * const executor = new AgentExecutor(definition, toolHandlers);
 * const result = await executor.run(
 *   { objective: 'Find the auth bug in the login flow' },
 *   AbortSignal.timeout(600_000),
 * );
 * ```
 */
export function createCodebaseInvestigator(
  options: AgentDefinitionOptions = {},
): AgentDefinition {
  const {
    model = 'gemini-2.5-flash',
    temperature = 0.1,
    topP = 0.95,
    thinkingBudget = -1,
    maxTurns = 50,
    maxTimeMinutes = 10,
    tools = ['ls', 'read_file', 'glob', 'grep'],
    systemPrompt,
    queryTemplate,
  } = options;

  // Load prompts from markdown files, or use overrides if provided.
  const resolvedSystemPrompt =
    systemPrompt ?? loadPrompt('./prompts/system-prompt.md');
  const resolvedQueryTemplate =
    queryTemplate ?? loadPrompt('./prompts/query-template.md');

  return {
    name: 'codebase_investigator',
    displayName: 'Codebase Investigator Agent',
    description:
      'The specialized tool for codebase analysis, architectural mapping, and ' +
      'understanding system-wide dependencies. Invoke this tool for tasks like ' +
      'vague requests, bug root-cause analysis, system refactoring, comprehensive ' +
      'feature implementation or to answer questions about the codebase that ' +
      'require investigation. It returns a structured report with key file paths, ' +
      'symbols, and actionable architectural insights.',

    inputConfig: {
      inputs: {
        objective: {
          description:
            "A comprehensive and detailed description of the user's ultimate goal. " +
            "You must include the original user's objective as well as questions " +
            'and any extra context and questions you may have.',
          type: 'string',
          required: true,
        },
      },
    },

    outputConfig: {
      description:
        'The final investigation report as a JSON object with SummaryOfFindings, ' +
        'ExplorationTrace, and RelevantLocations.',
      completionCriteria: [
        'The report must directly address the initial `objective`.',
        'Cite specific files, functions, or configuration snippets and symbols as evidence.',
        'Conclude with a structured JSON summary of key files, symbols, technologies, ' +
          'architectural patterns, and conventions discovered.',
      ],
    },

    modelConfig: {
      model,
      temperature,
      topP,
      thinkingBudget,
    },

    runConfig: {
      maxTimeMinutes,
      maxTurns,
    },

    toolConfig: {
      tools,
    },

    promptConfig: {
      systemPrompt: resolvedSystemPrompt,
      query: resolvedQueryTemplate,
    },
  };
}

// ---------------------------------------------------------------------------
// Default Export — pre-built with default settings
// ---------------------------------------------------------------------------

/**
 * Pre-built agent definition with default settings.
 * Import this directly if you don't need customization.
 */
export const CodebaseInvestigatorAgent = createCodebaseInvestigator();
