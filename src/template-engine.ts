/**
 * Template string interpolation engine.
 *
 * Replaces `${...}` placeholders in prompt templates with values from AgentInputs.
 * Cloned from google-gemini/gemini-cli `packages/core/src/agents/utils.ts`.
 */

import type { AgentInputs, ContentMessage } from './types.js';

/**
 * Replaces `${...}` placeholders in a template string with values from AgentInputs.
 *
 * @param template - The template string containing `${key}` placeholders.
 * @param inputs - The AgentInputs object providing placeholder values.
 * @returns The populated string with all placeholders replaced.
 * @throws Error if any placeholder key is not found in the inputs.
 *
 * @example
 * ```ts
 * const result = templateString(
 *   'Investigate: ${objective}',
 *   { objective: 'Find the auth bug' }
 * );
 * // => 'Investigate: Find the auth bug'
 * ```
 */
export function templateString(template: string, inputs: AgentInputs): string {
  const placeholderRegex = /\$\{(\w+)\}/g;

  // Find all unique keys required by the template.
  const requiredKeys = new Set(
    Array.from(template.matchAll(placeholderRegex), (match) => match[1]),
  );

  // Validate that all required keys exist in the inputs.
  const inputKeys = new Set(Object.keys(inputs));
  const missingKeys = Array.from(requiredKeys).filter(
    (key) => !inputKeys.has(key),
  );

  if (missingKeys.length > 0) {
    throw new Error(
      `Template validation failed: Missing required input parameters: ${missingKeys.join(', ')}. ` +
        `Available inputs: ${Object.keys(inputs).join(', ')}`,
    );
  }

  // Perform the replacement.
  return template.replace(placeholderRegex, (_match, key) =>
    String(inputs[key]),
  );
}

/**
 * Applies template string interpolation to initial messages (few-shot examples).
 * Only text parts are templated; function call/response parts are passed through.
 *
 * @param messages - The initial messages from the prompt config.
 * @param inputs - The validated input parameters.
 * @returns A new array of ContentMessage with templated text parts.
 */
export function applyTemplateToMessages(
  messages: ContentMessage[],
  inputs: AgentInputs,
): ContentMessage[] {
  return messages.map((message) => {
    const newParts = message.parts.map((part) => {
      if (part.text !== undefined) {
        return { ...part, text: templateString(part.text, inputs) };
      }
      return part;
    });
    return { ...message, parts: newParts };
  });
}
