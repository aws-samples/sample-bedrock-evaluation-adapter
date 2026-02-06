/**
 * © 2026 Amazon Web Services, Inc. or its affiliates. All Rights Reserved.
 * Licensed under the MIT License. See LICENSE file in the project root.
 * 
 * Adapter Factory
 * 
 * Factory for creating LLM adapter instances based on configuration.
 * This is the main entry point for getting an adapter instance.
 */

import { ForgeAdapter } from './forgeAdapter.js';

/**
 * Available adapter types
 */
export const AdapterTypes = {
  FORGE: 'forge',
  // Add more adapter types here as they're implemented:
  // BEDROCK: 'bedrock',
  // CUSTOM_API: 'custom-api',
};

/**
 * Create an adapter instance based on type and configuration
 * 
 * @param {string} adapterType - The type of adapter to create (from AdapterTypes)
 * @param {Object} config - Adapter-specific configuration
 * @returns {BaseLLMAdapter} An instance of the requested adapter
 * @throws {Error} If adapter type is unknown
 * 
 * @example
 * // Create a Forge adapter
 * const adapter = createAdapter('forge', {
 *   webhookUrl: 'https://your-forge-app.atlassian.net/...'
 * });
 * 
 * @example
 * // Future: Create a Bedrock adapter
 * const adapter = createAdapter('bedrock', {
 *   modelId: 'anthropic.claude-3-5-sonnet-20240620-v1:0',
 *   region: 'us-east-1'
 * });
 */
export const createAdapter = (adapterType, config) => {
  switch (adapterType.toLowerCase()) {
    case AdapterTypes.FORGE:
      return new ForgeAdapter(config);
    
    // Add more adapter cases here:
    // case AdapterTypes.BEDROCK:
    //   return new BedrockAdapter(config);
    // 
    // case AdapterTypes.CUSTOM_API:
    //   return new CustomAPIAdapter(config);
    
    default:
      throw new Error(
        `Unknown adapter type: ${adapterType}. ` +
        `Available types: ${Object.values(AdapterTypes).join(', ')}`
      );
  }
};

/**
 * Create an adapter from environment variables
 * 
 * This is a convenience function that reads configuration from environment
 * variables and creates the appropriate adapter.
 * 
 * Environment Variables:
 * - LLM_ADAPTER_TYPE: The adapter type (default: 'forge')
 * - FORGE_WEBTRIGGER_URL: Required for Forge adapter
 * 
 * @returns {BaseLLMAdapter} An adapter instance
 * @throws {Error} If required environment variables are missing
 */
export const createAdapterFromEnv = () => {
  const adapterType = process.env.LLM_ADAPTER_TYPE || AdapterTypes.FORGE;
  
  console.log(`Creating adapter of type: ${adapterType}`);
  
  switch (adapterType.toLowerCase()) {
    case AdapterTypes.FORGE: {
      const webhookUrl = process.env.FORGE_WEBTRIGGER_URL;
      if (!webhookUrl) {
        throw new Error('FORGE_WEBTRIGGER_URL environment variable is required for Forge adapter');
      }
      
      return createAdapter(AdapterTypes.FORGE, {
        webhookUrl,
        maxRetries: parseInt(process.env.FORGE_MAX_RETRIES || '3', 10),
        timeoutMs: parseInt(process.env.FORGE_TIMEOUT_MS || '30000', 10)
      });
    }
    
    // Add more environment-based adapter creation here:
    // case AdapterTypes.BEDROCK: {
    //   return createAdapter(AdapterTypes.BEDROCK, {
    //     modelId: process.env.BEDROCK_MODEL_ID,
    //     region: process.env.AWS_REGION || 'us-east-1'
    //   });
    // }
    
    default:
      throw new Error(`Unsupported adapter type in environment: ${adapterType}`);
  }
};
