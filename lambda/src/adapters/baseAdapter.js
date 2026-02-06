/**
 * © 2026 Amazon Web Services, Inc. or its affiliates. All Rights Reserved.
 * Licensed under the MIT License. See LICENSE file in the project root.
 * 
 * Base Adapter Interface
 * 
 * This defines the contract that all LLM integration adapters must implement.
 * To add a new integration, create a new adapter that extends this base class.
 */

export class BaseLLMAdapter {
  /**
   * Initialize the adapter with configuration
   * 
   * @param {Object} config - Adapter-specific configuration
   */
  constructor(config) {
    this.config = config;
  }

  /**
   * Invoke the LLM with a prompt
   * 
   * @param {Object} prompt - The prompt object
   * @param {string} prompt.promptId - Unique identifier (for logging/tracking)
   * @param {string} prompt.systemPrompt - System/instruction prompt
   * @param {string} prompt.userPrompt - User prompt/question
   * @param {string} prompt.category - Prompt category
   * @returns {Promise<Object>} Response object with structure:
   *   {
   *     responseContent: string,  // The LLM's response text
   *     modelIdentifier: string,  // Model identifier (e.g., 'claude-3-5-sonnet')
   *     metadata: Object          // Optional additional metadata
   *   }
   * @throws {Error} If the invocation fails
   */
  async invoke(prompt) {
    throw new Error('invoke() must be implemented by adapter subclass');
  }

  /**
   * Validate the adapter configuration
   * 
   * @throws {Error} If configuration is invalid
   */
  validateConfig() {
    throw new Error('validateConfig() must be implemented by adapter subclass');
  }

  /**
   * Get the adapter name for logging/identification
   * 
   * @returns {string} Adapter name
   */
  getName() {
    return this.constructor.name;
  }
}
