/**
 * Codebase Investigator — Standalone Clone
 *
 * A reusable, LLM-backend-agnostic agent that autonomously explores codebases
 * and returns structured investigation reports.
 *
 * @example
 * ```ts
 * import {
 *   createCodebaseInvestigator,
 *   AgentExecutor,
 *   type ModelClient,
 *   type ToolHandler,
 * } from 'codebase-investigator';
 *
 * // 1. Create the agent definition
 * const definition = createCodebaseInvestigator({ maxTurns: 30 });
 *
 * // 2. Implement your model client (connects to any LLM)
 * const modelClient: ModelClient = async (messages, config) => {
 *   // ... call your LLM backend
 * };
 *
 * // 3. Register tool handlers
 * const tools = new Map<string, ToolHandler>();
 * tools.set('read_file', myReadFileHandler);
 * tools.set('grep', myGrepHandler);
 * // ...
 *
 * // 4. Run the agent
 * const executor = new AgentExecutor(definition, modelClient, tools);
 * const result = await executor.run(
 *   { objective: 'Find the root cause of the auth bug' },
 *   AbortSignal.timeout(600_000),
 * );
 * console.log(result);
 * ```
 *
 * @packageDocumentation
 */

// Agent definition & factory
export {
  createCodebaseInvestigator,
  CodebaseInvestigatorAgent,
  type AgentDefinitionOptions,
} from './agent-definition.js';

// Executor
export {
  AgentExecutor,
  type ModelClient,
  type ModelCallConfig,
  type ModelResponse,
} from './executor.js';

// Template engine
export { templateString, applyTemplateToMessages } from './template-engine.js';

// Output schema
export {
  CodebaseInvestigationReportSchema,
  RelevantLocationSchema,
  type CodebaseInvestigationReport,
  type RelevantLocation,
} from './schemas/report-schema.js';

// Core types
export {
  AgentTerminateMode,
  type AgentDefinition,
  type AgentInputs,
  type OutputObject,
  type PromptConfig,
  type ModelConfig,
  type RunConfig,
  type ToolConfig,
  type InputConfig,
  type OutputConfig,
  type ContentMessage,
  type ContentPart,
  type FunctionCallPart,
  type FunctionResponsePart,
  type FunctionDeclaration,
  type ToolHandler,
  type ToolExecutionResult,
  type ActivityCallback,
  type SubagentActivityEvent,
} from './types.js';
