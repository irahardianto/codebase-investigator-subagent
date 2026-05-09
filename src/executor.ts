/**
 * Codebase Investigator — Two-Phase Agent Executor
 *
 * Implements the autonomous agent execution loop:
 *   Phase 1 (Work):       Tool-calling loop until the model stops requesting tools
 *   Phase 2 (Extraction): Final summary prompt with no tools → structured report
 *
 * Cloned and simplified from google-gemini/gemini-cli `packages/core/src/agents/executor.ts`.
 *
 * ## Integration Notes
 *
 * This executor is **decoupled from the Gemini SDK**. You must provide:
 * 1. A `ModelClient` — any function that takes messages + config and returns a response
 * 2. A `ToolHandler` map — implementations of the tools the agent can call
 *
 * This makes it portable to any LLM backend (Gemini, OpenAI, Anthropic, local models).
 */

import type {
  AgentDefinition,
  AgentInputs,
  OutputObject,
  ContentMessage,
  ContentPart,
  FunctionCallPart,
  FunctionDeclaration,
  ToolHandler,
  ActivityCallback,
  SubagentActivityEvent,
} from './types.js';
import { AgentTerminateMode } from './types.js';
import { templateString, applyTemplateToMessages } from './template-engine.js';

// ---------------------------------------------------------------------------
// Model Client Interface (you provide the implementation)
// ---------------------------------------------------------------------------

/** Configuration for a model call. */
export interface ModelCallConfig {
  /** The model identifier. */
  model: string;
  /** Sampling temperature. */
  temperature: number;
  /** Nucleus sampling threshold. */
  topP: number;
  /** Thinking budget for reasoning models. */
  thinkingBudget: number;
  /** System instruction (set once for the conversation). */
  systemInstruction?: string;
  /** Available tool declarations (empty = no tools). */
  tools: FunctionDeclaration[];
  /** Abort signal for cancellation. */
  signal: AbortSignal;
}

/** The response from a model call. */
export interface ModelResponse {
  /** Any function calls the model wants to make. */
  functionCalls: FunctionCallPart[];
  /** The text response (if any). */
  textResponse: string;
  /** Optional thinking/reasoning content (for observability). */
  thinking?: string;
}

/**
 * A model client function.
 *
 * You must implement this to connect to your LLM backend.
 * It receives the full conversation history and returns the model's response.
 */
export type ModelClient = (
  messages: ContentMessage[],
  config: ModelCallConfig,
) => Promise<ModelResponse>;

// ---------------------------------------------------------------------------
// Agent Executor
// ---------------------------------------------------------------------------

export class AgentExecutor {
  readonly definition: AgentDefinition;

  private readonly toolHandlers: Map<string, ToolHandler>;
  private readonly modelClient: ModelClient;
  private readonly onActivity?: ActivityCallback;
  private readonly agentId: string;

  /**
   * Creates a new AgentExecutor.
   *
   * @param definition - The agent definition (from `createCodebaseInvestigator()`).
   * @param modelClient - Your model client function (connects to LLM backend).
   * @param toolHandlers - Map of tool name → tool handler implementation.
   * @param onActivity - Optional callback for observability events.
   */
  constructor(
    definition: AgentDefinition,
    modelClient: ModelClient,
    toolHandlers: Map<string, ToolHandler>,
    onActivity?: ActivityCallback,
  ) {
    this.definition = definition;
    this.modelClient = modelClient;
    this.toolHandlers = toolHandlers;
    this.onActivity = onActivity;

    // Validate that all configured tools have handlers.
    for (const toolName of definition.toolConfig.tools) {
      if (!toolHandlers.has(toolName)) {
        throw new Error(
          `Tool "${toolName}" is configured in the agent definition but no ` +
            `handler was provided. Available handlers: ${Array.from(toolHandlers.keys()).join(', ')}`,
        );
      }
    }

    const randomId = Math.random().toString(36).slice(2, 8);
    this.agentId = `${definition.name}-${randomId}`;
  }

  /**
   * Runs the agent to completion.
   *
   * @param inputs - The validated input parameters (e.g., `{ objective: "..." }`).
   * @param signal - An AbortSignal for cancellation.
   * @returns The agent's final output (report + termination reason).
   */
  async run(inputs: AgentInputs, signal: AbortSignal): Promise<OutputObject> {
    const startTime = Date.now();
    let turnCounter = 0;

    try {
      // Build the system prompt with template interpolation.
      const systemPrompt = this.buildSystemPrompt(inputs);

      // Build the tool declarations list.
      const toolDeclarations = this.prepareToolDeclarations();

      // Build the initial query message.
      const query = this.definition.promptConfig.query
        ? templateString(this.definition.promptConfig.query, inputs)
        : 'Get Started!';

      // Start conversation history with any few-shot examples.
      const history: ContentMessage[] = applyTemplateToMessages(
        this.definition.promptConfig.initialMessages ?? [],
        inputs,
      );

      // Add the query as the first user message.
      history.push({ role: 'user', parts: [{ text: query }] });

      let terminateReason = AgentTerminateMode.GOAL;

      // =====================================================================
      // PHASE 1: WORK PHASE — Tool-calling loop
      // =====================================================================

      while (true) {
        // Check termination conditions.
        const reason = this.checkTermination(startTime, turnCounter);
        if (reason) {
          terminateReason = reason;
          break;
        }
        if (signal.aborted) {
          terminateReason = AgentTerminateMode.ABORTED;
          break;
        }

        turnCounter++;

        // Call the model.
        const response = await this.modelClient(history, {
          model: this.definition.modelConfig.model,
          temperature: this.definition.modelConfig.temperature,
          topP: this.definition.modelConfig.topP,
          thinkingBudget: this.definition.modelConfig.thinkingBudget,
          systemInstruction: systemPrompt,
          tools: toolDeclarations,
          signal,
        });

        // Emit thinking events for observability.
        if (response.thinking) {
          this.emitActivity('THOUGHT_CHUNK', { text: response.thinking });
        }

        // Add the model's response to history.
        const modelParts: ContentPart[] = [];
        if (response.textResponse) {
          modelParts.push({ text: response.textResponse });
        }
        for (const fc of response.functionCalls) {
          modelParts.push({ functionCall: fc });
        }
        if (modelParts.length > 0) {
          history.push({ role: 'model', parts: modelParts });
        }

        if (signal.aborted) {
          terminateReason = AgentTerminateMode.ABORTED;
          break;
        }

        // If the model stopped calling tools, the work phase is complete.
        if (response.functionCalls.length === 0) {
          break;
        }

        // Execute tool calls and add results to history.
        const toolResults = await this.processFunctionCalls(
          response.functionCalls,
          signal,
        );
        history.push({ role: 'user', parts: toolResults });
      }

      // If work phase was terminated early, return immediately.
      if (terminateReason !== AgentTerminateMode.GOAL) {
        return {
          result: `Agent execution terminated: ${terminateReason}`,
          terminateReason,
        };
      }

      // =====================================================================
      // PHASE 2: EXTRACTION PHASE — Final summary (no tools)
      // =====================================================================

      const extractionMessage = this.buildExtractionMessage();
      history.push({ role: 'user', parts: [{ text: extractionMessage }] });

      const extractionResponse = await this.modelClient(history, {
        model: this.definition.modelConfig.model,
        temperature: this.definition.modelConfig.temperature,
        topP: this.definition.modelConfig.topP,
        thinkingBudget: this.definition.modelConfig.thinkingBudget,
        systemInstruction: systemPrompt,
        tools: [], // No tools in extraction phase.
        signal,
      });

      // Add extraction response to history.
      if (extractionResponse.textResponse) {
        history.push({
          role: 'model',
          parts: [{ text: extractionResponse.textResponse }],
        });
      }

      return {
        result: extractionResponse.textResponse || 'No response generated',
        terminateReason,
      };
    } catch (error) {
      this.emitActivity('ERROR', { error: String(error) });
      throw error;
    }
  }

  // =========================================================================
  // Private Helpers
  // =========================================================================

  /** Builds the final system prompt from template + runtime augmentation. */
  private buildSystemPrompt(inputs: AgentInputs): string {
    const { promptConfig, outputConfig } = this.definition;

    if (!promptConfig.systemPrompt) {
      return '';
    }

    // Inject user inputs into the prompt template.
    let finalPrompt = templateString(promptConfig.systemPrompt, inputs);

    // Append completion criteria.
    if (outputConfig.completionCriteria?.length) {
      finalPrompt += '\n\nEnsure you complete the following:\n';
      for (const criteria of outputConfig.completionCriteria) {
        finalPrompt += `- ${criteria}\n`;
      }
    }

    // Append standard non-interactive rules.
    finalPrompt += `
Important Rules:
* You are running in a non-interactive mode. You CANNOT ask the user for input or clarification.
* Work systematically using available tools to complete your task.
* Always use absolute paths for file operations. Construct them using the provided environment context.
* When you have completed your analysis and are ready to produce the final answer, stop calling tools.`;

    return finalPrompt;
  }

  /** Builds the extraction message for Phase 2. */
  private buildExtractionMessage(): string {
    const { outputConfig } = this.definition;

    if (outputConfig.description) {
      let message = `Based on your work so far, provide: ${outputConfig.description}`;

      if (outputConfig.completionCriteria?.length) {
        message += '\n\nBe sure you have addressed:\n';
        for (const criteria of outputConfig.completionCriteria) {
          message += `- ${criteria}\n`;
        }
      }
      return message;
    }

    return (
      'Based on your work so far, provide a comprehensive summary of your ' +
      'analysis and findings. Do not perform any more function calls.'
    );
  }

  /** Prepares tool function declarations from the registered handlers. */
  private prepareToolDeclarations(): FunctionDeclaration[] {
    const declarations: FunctionDeclaration[] = [];
    for (const toolName of this.definition.toolConfig.tools) {
      const handler = this.toolHandlers.get(toolName);
      if (handler) {
        declarations.push(handler.declaration);
      }
    }
    return declarations;
  }

  /** Executes tool calls and returns result parts for the conversation. */
  private async processFunctionCalls(
    functionCalls: FunctionCallPart[],
    signal: AbortSignal,
  ): Promise<ContentPart[]> {
    const resultParts: ContentPart[] = [];

    for (const call of functionCalls) {
      if (signal.aborted) break;

      const handler = this.toolHandlers.get(call.name);
      if (!handler) {
        this.emitActivity('ERROR', {
          context: 'tool_call',
          name: call.name,
          error: `No handler found for tool "${call.name}"`,
        });
        resultParts.push({
          functionResponse: {
            name: call.name,
            response: { error: `Unknown tool: ${call.name}` },
          },
        });
        continue;
      }

      this.emitActivity('TOOL_CALL_START', {
        name: call.name,
        args: call.args,
      });

      try {
        const result = await handler.execute(call.args);

        this.emitActivity('TOOL_CALL_END', {
          name: call.name,
          output: result.output.slice(0, 200), // Truncate for observability
        });

        resultParts.push({
          functionResponse: {
            name: call.name,
            response: {
              output: result.output,
              ...(result.isError && { error: true }),
            },
          },
        });
      } catch (error) {
        this.emitActivity('ERROR', {
          context: 'tool_call',
          name: call.name,
          error: String(error),
        });

        resultParts.push({
          functionResponse: {
            name: call.name,
            response: { error: String(error) },
          },
        });
      }
    }

    // If all tool calls failed, provide a recovery hint.
    if (
      functionCalls.length > 0 &&
      resultParts.every(
        (p) => p.functionResponse && 'error' in p.functionResponse.response,
      )
    ) {
      resultParts.push({
        text: 'All tool calls failed. Please analyze the errors and try an alternative approach.',
      });
    }

    return resultParts;
  }

  /** Checks if the agent should terminate due to exceeding limits. */
  private checkTermination(
    startTime: number,
    turnCounter: number,
  ): AgentTerminateMode | null {
    const { runConfig } = this.definition;

    if (turnCounter >= runConfig.maxTurns) {
      return AgentTerminateMode.MAX_TURNS;
    }

    const elapsedMinutes = (Date.now() - startTime) / (1000 * 60);
    if (elapsedMinutes >= runConfig.maxTimeMinutes) {
      return AgentTerminateMode.TIMEOUT;
    }

    return null;
  }

  /** Emits an activity event for observability. */
  private emitActivity(
    type: SubagentActivityEvent['type'],
    data: Record<string, unknown>,
  ): void {
    if (this.onActivity) {
      this.onActivity({
        agentName: this.definition.name,
        type,
        data,
        timestamp: Date.now(),
      });
    }
  }
}
