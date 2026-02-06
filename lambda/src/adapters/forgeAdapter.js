/**
 * © 2026 Amazon Web Services, Inc. or its affiliates. All Rights Reserved.
 * Licensed under the MIT License. See LICENSE file in the project root.
 * 
 * Forge LLM Adapter
 * 
 * Adapter for integrating with Atlassian Forge LLM applications via webtrigger.
 * This is the reference implementation showing how to create an adapter.
 */

import axios from 'axios';
import { BaseLLMAdapter } from './baseAdapter.js';

/**
 * Sleep utility for implementing delays between retries
 */
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Determine if an error is retryable (timeout or 5xx server error)
 */
const isRetryableError = (error) => {
  if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') {
    return true;
  }
  
  if (error.response && error.response.status >= 500 && error.response.status < 600) {
    return true;
  }
  
  return false;
};

export class ForgeAdapter extends BaseLLMAdapter {
  /**
   * Initialize the Forge adapter
   * 
   * @param {Object} config - Configuration object
   * @param {string} config.webhookUrl - The Forge webtrigger URL
   * @param {number} [config.maxRetries=3] - Maximum retry attempts
   * @param {number} [config.timeoutMs=30000] - Request timeout in milliseconds
   * @param {Array<number>} [config.backoffDelays=[1000, 2000, 4000]] - Backoff delays in ms
   */
  constructor(config) {
    super(config);
    this.webhookUrl = config.webhookUrl;
    this.maxRetries = config.maxRetries || 3;
    this.timeoutMs = config.timeoutMs || 30000;
    this.backoffDelays = config.backoffDelays || [1000, 2000, 4000];
    
    this.validateConfig();
  }

  /**
   * Validate the Forge adapter configuration
   */
  validateConfig() {
    if (!this.webhookUrl) {
      throw new Error('ForgeAdapter requires webhookUrl in configuration');
    }
    
    // Enforce HTTPS only for security - reject HTTP connections
    if (!this.webhookUrl.startsWith('https://')) {
      throw new Error('ForgeAdapter webhookUrl must use HTTPS protocol for secure communication');
    }
  }

  /**
   * Invoke the Forge LLM via webtrigger
   * 
   * @param {Object} prompt - The prompt object
   * @returns {Promise<Object>} Response with responseContent and modelIdentifier
   */
  async invoke(prompt) {
    // Forge only needs the system and user prompts
    const payload = {
      systemPrompt: prompt.systemPrompt,
      userPrompt: prompt.userPrompt
    };
    
    let lastError;
    
    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      try {
        const response = await axios.post(this.webhookUrl, payload, {
          timeout: this.timeoutMs,
          headers: {
            'Content-Type': 'application/json'
          }
        });
        
        // Return standardized response format
        return {
          responseContent: response.data.responseContent,
          modelIdentifier: response.data.model || 'forge-llm-claude-3-7-sonnet',
          metadata: {
            forgeResponse: response.data
          }
        };
        
      } catch (error) {
        lastError = error;
        
        const shouldRetry = isRetryableError(error);
        const retriesRemaining = this.maxRetries - attempt;
        
        if (shouldRetry && retriesRemaining > 0) {
          const delayMs = this.backoffDelays[attempt] || this.backoffDelays[this.backoffDelays.length - 1];
          
          console.log(
            `Forge webhook invocation failed (attempt ${attempt + 1}/${this.maxRetries + 1}). ` +
            `Retrying in ${delayMs}ms. Error: ${error.message}`
          );
          
          await sleep(delayMs);
        } else {
          if (!shouldRetry) {
            console.error(`Non-retryable error from Forge: ${error.message}`);
          } else {
            console.error(`All retry attempts exhausted for Forge prompt ${prompt.promptId}`);
          }
          
          throw new Error(`Forge adapter failed: ${error.message}`);
        }
      }
    }
    
    throw lastError;
  }

  getName() {
    return 'ForgeAdapter';
  }
}
