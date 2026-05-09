/**
 * Core type definitions for the Codebase Investigator agent architecture.
 *
 * Cloned from google-gemini/gemini-cli (PR #10282 + latest main).
 * Simplified and decoupled from the Gemini CLI internals for standalone use.
 */

// ---------------------------------------------------------------------------
// Agent Termination
// ---------------------------------------------------------------------------

/** Describes the possible termination modes for an agent. */
export enum AgentTerminateMode {
  /** The agent completed its goal successfully. */
  GOAL = 'GOAL',
  /** The agent was stopped because it exceeded the maximum number of turns. */
  MAX_TURNS = 'MAX_TURNS',
  /** The agent was stopped because it exceeded the maximum time limit. */
  TIMEOUT = 'TIMEOUT',
  /** The agent encountered an unrecoverable error. */
  ERROR = 'ERROR',
  /** The agent was cancelled by an external abort signal. */
  ABORTED = 'ABORTED',
}

// ---------------------------------------------------------------------------
// Agent I/O
// ---------------------------------------------------------------------------

/**
 * Validated input parameters passed to the agent upon invocation.
 * For the Codebase Investigator, this is typically `{ objective: string }`.
 */
export type AgentInputs = Record<string, unknown>;

/** Represents the output structure of an agent's execution. */
export interface OutputObject {
  /** The final result — typically a JSON string or structured report. */
  result: string;
  /** The reason the agent terminated. */
  terminateReason: AgentTerminateMode;
}

// ---------------------------------------------------------------------------
// Prompt Config
// ---------------------------------------------------------------------------

/** Configures the initial prompt for the agent. */
export interface PromptConfig {
  /**
   * The system prompt string. Sets the agent's identity, rules, and behavior.
   * Supports `${input_name}` template syntax.
   */
  systemPrompt?: string;

  /**
   * The specific task or question that kicks off the agent's execution loop.
   * Sent as the first user message, distinct from systemPrompt (identity/rules).
   * Supports `${input_name}` template syntax.
   * If not provided, a generic "Get Started!" message is used.
   */
  query?: string;

  /**
   * Optional array of user/model content pairs for few-shot prompting.
   * Injected as conversation history before the query.
   */
  initialMessages?: ContentMessage[];
}

// ---------------------------------------------------------------------------
// Model Config
// ---------------------------------------------------------------------------

/** Configures the generative model parameters for the agent. */
export interface ModelConfig {
  /** The model identifier (e.g., 'gemini-2.5-pro', 'gemini-2.5-flash'). */
  model: string;
  /** Sampling temperature. Lower = more deterministic. */
  temperature: number;
  /** Nucleus sampling threshold. */
  topP: number;
  /**
   * Thinking budget for reasoning models.
   * -1 = unlimited, 0 = disabled, positive integer = token limit.
   */
  thinkingBudget: number;
}

// ---------------------------------------------------------------------------
// Run Config
// ---------------------------------------------------------------------------

/** Configures execution constraints for the agent. */
export interface RunConfig {
  /** The maximum execution time in minutes. */
  maxTimeMinutes: number;
  /** The maximum number of conversational turns. */
  maxTurns: number;
}

// ---------------------------------------------------------------------------
// Tool Config
// ---------------------------------------------------------------------------

/** Configures the tools available to the agent during execution. */
export interface ToolConfig {
  /**
   * List of tool names the agent is allowed to use.
   * These must match the `name` field in the tool's function declaration.
   */
  tools: string[];
}

// ---------------------------------------------------------------------------
// Input Config
// ---------------------------------------------------------------------------

/** Defines a single input parameter for the agent. */
export interface InputParameterDef {
  /** Human-readable description of what this parameter is for. */
  description: string;
  /** The data type of the parameter. */
  type: 'string' | 'number' | 'boolean' | 'integer' | 'string[]' | 'number[]';
  /** Whether this parameter is required for invocation. */
  required: boolean;
}

/** Configures the expected inputs (parameters) for the agent. */
export interface InputConfig {
  inputs: Record<string, InputParameterDef>;
}

// ---------------------------------------------------------------------------
// Output Config
// ---------------------------------------------------------------------------

/** Configures the expected outputs for the agent. */
export interface OutputConfig {
  /** Description of what the agent should return when finished. */
  description: string;
  /** Criteria that must be met before the agent considers itself done. */
  completionCriteria?: string[];
}

// ---------------------------------------------------------------------------
// Agent Definition
// ---------------------------------------------------------------------------

/** The complete definition for an agent — everything needed to instantiate and run it. */
export interface AgentDefinition {
  /** Unique identifier for the agent. */
  name: string;
  /** Human-readable display name. */
  displayName: string;
  /** Description shown to the parent agent (becomes the tool description). */
  description: string;
  /** Prompt configuration — system prompt, query template, few-shot examples. */
  promptConfig: PromptConfig;
  /** Model parameters — model ID, temperature, thinking budget. */
  modelConfig: ModelConfig;
  /** Execution constraints — max turns, max time. */
  runConfig: RunConfig;
  /** Tool configuration — which tools the agent can use. */
  toolConfig: ToolConfig;
  /** Input parameters — what the agent accepts when invoked. */
  inputConfig: InputConfig;
  /** Output configuration — what the agent should produce. */
  outputConfig: OutputConfig;
}

// ---------------------------------------------------------------------------
// Simplified Content Types (decoupled from @google/genai)
// ---------------------------------------------------------------------------

/** A single part of a message (text, function call, or function response). */
export interface ContentPart {
  text?: string;
  functionCall?: FunctionCallPart;
  functionResponse?: FunctionResponsePart;
  thought?: boolean;
}

/** A function call requested by the model. */
export interface FunctionCallPart {
  name: string;
  args: Record<string, unknown>;
  id?: string;
}

/** A function response returned to the model. */
export interface FunctionResponsePart {
  name: string;
  response: Record<string, unknown>;
}

/** A single message in a conversation (user or model turn). */
export interface ContentMessage {
  role: 'user' | 'model';
  parts: ContentPart[];
}

// ---------------------------------------------------------------------------
// Activity Events (observability)
// ---------------------------------------------------------------------------

/** Structured events emitted during subagent execution for observability. */
export interface SubagentActivityEvent {
  agentName: string;
  type: 'TOOL_CALL_START' | 'TOOL_CALL_END' | 'THOUGHT_CHUNK' | 'ERROR';
  data: Record<string, unknown>;
  timestamp: number;
}

/** A callback function to report on agent activity. */
export type ActivityCallback = (activity: SubagentActivityEvent) => void;

// ---------------------------------------------------------------------------
// Tool Execution Interface
// ---------------------------------------------------------------------------

/** A function declaration that describes a tool's schema for the model. */
export interface FunctionDeclaration {
  name: string;
  description: string;
  parameters?: {
    type: string;
    properties?: Record<string, unknown>;
    required?: string[];
  };
}

/** The result of executing a tool call. */
export interface ToolExecutionResult {
  /** The tool's output as a string. */
  output: string;
  /** Whether the tool call resulted in an error. */
  isError: boolean;
}

/** Interface that tool implementations must satisfy. */
export interface ToolHandler {
  /** The tool's function declaration (schema). */
  declaration: FunctionDeclaration;
  /** Execute the tool with the given arguments. */
  execute(args: Record<string, unknown>): Promise<ToolExecutionResult>;
}
