/**
 * Zod schema for the Codebase Investigation Report.
 *
 * This defines the structured output that the agent produces after its
 * investigation is complete. The schema is used for:
 * 1. Validation — ensuring the agent's output matches the expected shape
 * 2. Type inference — TypeScript types are derived from the schema
 * 3. Prompt guidance — `.describe()` annotations are included in the
 *    system prompt to guide the model's output format
 *
 * Cloned from the latest google-gemini/gemini-cli main branch.
 */

import { z } from 'zod';

// ---------------------------------------------------------------------------
// Report Schema
// ---------------------------------------------------------------------------

/** Schema for a single relevant location discovered during investigation. */
export const RelevantLocationSchema = z.object({
  /** Relative file path from the project root. */
  FilePath: z.string().describe('The relative file path from the project root.'),

  /** Why this file is relevant to the investigation objective. */
  Reasoning: z
    .string()
    .describe(
      'A detailed explanation of why this file is relevant to the investigation ' +
        'objective and what role it plays in the architecture.',
    ),

  /** Key symbols (functions, classes, interfaces, variables) within the file. */
  KeySymbols: z
    .array(z.string())
    .describe(
      'The names of key functions, classes, interfaces, or variables within ' +
        'this file that are relevant to the investigation.',
    ),
});

/** The complete Codebase Investigation Report schema. */
export const CodebaseInvestigationReportSchema = z.object({
  /**
   * A comprehensive summary of the investigation's conclusions and insights.
   * Should directly address the original objective and provide actionable
   * guidance for the parent agent.
   */
  SummaryOfFindings: z
    .string()
    .describe(
      "A comprehensive summary of the investigation's conclusions and " +
        'actionable insights for the main agent. Should address root causes, ' +
        'architectural implications, and recommended approaches.',
    ),

  /**
   * A step-by-step trace of the investigation process.
   * Documents what tools were used, what files were read, and what
   * reasoning led to each next step.
   */
  ExplorationTrace: z
    .array(z.string())
    .describe(
      'A chronological, step-by-step list of actions taken during the ' +
        'investigation, including tools used and reasoning at each step.',
    ),

  /**
   * The set of relevant file locations discovered during investigation.
   * Each location includes the file path, reasoning for its relevance,
   * and the key symbols within it.
   */
  RelevantLocations: z
    .array(RelevantLocationSchema)
    .describe(
      'The complete list of relevant files discovered, with detailed ' +
        'reasoning and key symbols for each.',
    ),
});

// ---------------------------------------------------------------------------
// Inferred Types
// ---------------------------------------------------------------------------

/** TypeScript type for a single relevant location. */
export type RelevantLocation = z.infer<typeof RelevantLocationSchema>;

/** TypeScript type for the complete investigation report. */
export type CodebaseInvestigationReport = z.infer<
  typeof CodebaseInvestigationReportSchema
>;
