/**
 * © 2026 Amazon Web Services, Inc. or its affiliates. All Rights Reserved.
 * Licensed under the MIT License. See LICENSE file in the project root.
 */

import Resolver from '@forge/resolver';
import { chat } from '@forge/llm';

const resolver = new Resolver();

/**
 * Webtrigger handler for LLM evaluation.
 * 
 * This handler exposes an HTTP endpoint that accepts prompts and returns LLM responses
 * for evaluation purposes. It's designed to be called by external systems (like AWS Lambda)
 * to collect LLM responses for Bedrock Evaluations.
 * 
 * Request payload:
 * {
 *   systemPrompt?: string,      // Optional system prompt
 *   userPrompt: string,         // The user prompt to send to LLM
 * }
 * 
 * Response:
 * {
 *   responseContent: string,    // The LLM's response text
 *   model: string,              // Model identifier
 *   inputTokens: number,
 *   outputTokens: number,
 *   timestamp: string,          // ISO 8601 timestamp
 *   error?: string              // Present only if invocation failed
 * }
 * 
 * HTTP Status Codes:
 * - 200: Success
 * - 400: Invalid payload (missing required fields)
 * - 500: LLM invocation failure
 * 
 */
export async function llmEvaluationHandler(req) {
  try {
    console.log('=== LLM Evaluation Webtrigger called ===');
    console.log('Request body:', JSON.stringify(req.body, null, 2));

    // Parse the request body
    // Webtrigger requests may come with the body as a string that needs parsing
    let body = req.body;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch (parseError) {
        console.error('Failed to parse request body:', parseError);
        return {
          statusCode: 400,
          contentType: "application/json",
          body: JSON.stringify({
            error: 'Invalid JSON payload'
          })
        };
      }
    }

    const { systemPrompt, userPrompt } = body || {};

    if (!userPrompt) {
      console.error('Missing userPrompt in request');
      return {
        statusCode: 400,
        contentType: "application/json",
        body: JSON.stringify({
          error: 'userPrompt is required'
        })
      };
    }

    // Build the messages array for the LLM
    // If systemPrompt is provided, include it as a system message
    const messages = [];

    if (systemPrompt) {
      messages.push({ role: 'system', content: systemPrompt });
    }

    messages.push({ role: 'user', content: userPrompt });

    // Invoke the LLM using @forge/llm
    console.log('Invoking LLM with', messages.length, 'messages');

    let llmResponse;
    try {
      llmResponse = await chat({
        model: 'claude-3-7-sonnet-20250219',
        messages: messages
      });
    } catch (llmError) {
      console.error('LLM invocation failed:', llmError);
      return {
        statusCode: 500,
        contentType: "application/json",
        body: JSON.stringify({
          error: `LLM invocation failed: ${llmError.message || 'Unknown error'}`
        })
      };
    }

    // Extract the response content and token usage
    const choice = llmResponse.choices?.[0];
    if (!choice) {
      console.error('No choices in LLM response');
      return {
        statusCode: 500,
        contentType: "application/json",
        body: JSON.stringify({
          error: 'LLM returned no response'
        })
      };
    }

    // Extract content - it can be a string or an array of content blocks
    let responseContent = choice.message?.content || '';

    if (Array.isArray(responseContent)) {
      // If content is an array of content blocks, extract the text
      responseContent = responseContent
        .filter(block => block.type === 'text')
        .map(block => block.text)
        .join('');
    }

    // Extract token usage from the response
    // The usage object may have different field names
    const inputTokens = llmResponse.usage?.input_tokens || llmResponse.usage?.prompt_tokens || 0;
    const outputTokens = llmResponse.usage?.output_tokens || llmResponse.usage?.completion_tokens || 0;

    // Get the model identifier
    const model = llmResponse.model || 'claude-3-7-sonnet-20250219';

    // Generate ISO 8601 timestamp
    const timestamp = new Date().toISOString();

    console.log('LLM invocation successful');
    console.log('Response length:', responseContent.length);
    console.log('Input tokens:', inputTokens, 'Output tokens:', outputTokens);

    // Build the response object
    const responseBody = {
      responseContent,
      model,
      inputTokens,
      outputTokens,
      timestamp
    };

    console.log('Returning response:', JSON.stringify(responseBody));

    // Return the response with body as a JSON string
    return {
      statusCode: 200,
      contentType: "application/json",
      body: JSON.stringify(responseBody)
    };

  } catch (error) {
    console.error('Unexpected error in webtrigger handler:', error);
    return {
      statusCode: 500,
      contentType: "application/json",
      body: JSON.stringify({
        error: `Unexpected error: ${error.message || 'Unknown error'}`
      })
    };
  }
}

export const handler = resolver.getDefinitions();
