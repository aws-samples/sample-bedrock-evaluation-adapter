/**
 * © 2026 Amazon Web Services, Inc. or its affiliates. All Rights Reserved.
 * Licensed under the MIT License. See LICENSE file in the project root.
 * 
 * AWS Lambda Handler for Bedrock Evaluations Integration
 * 
 * This Lambda function orchestrates the complete evaluation workflow:
 * 1. Reads standard prompts from S3
 * 2. Sends each prompt to an LLM via a pluggable adapter
 * 3. Accumulates responses in memory
 * 4. Transforms responses to BYOIR format
 * 5. Writes JSONL dataset directly to S3
 * 
 * Environment Variables:
 * - LLM_ADAPTER_TYPE: Type of LLM adapter to use (default: 'forge')
 * - FORGE_WEBTRIGGER_URL: The URL of the Forge webtrigger endpoint (for Forge adapter)
 * - PROMPTS_BUCKET: S3 bucket containing standard prompts
 * - PROMPTS_KEY: S3 key for the prompts JSON file
 * - DATASET_BUCKET: S3 bucket for storing the compiled dataset
 */

import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { loadPromptsFromEnv } from './promptsLoader.js';
import { createAdapterFromEnv } from './adapters/adapterFactory.js';

const s3Client = new S3Client({});

/**
 * Transform a prompt/response pair into BYOIR format
 * 
 * @param {Object} prompt - The original prompt object
 * @param {Object} adapterResponse - The response from the LLM adapter
 * @returns {Object} BYOIR-formatted record
 */
const transformToBYOIR = (prompt, adapterResponse) => {
  // Construct the complete prompt by combining system and user prompts
  let fullPrompt = '';
  if (prompt.systemPrompt) {
    fullPrompt = `System: ${prompt.systemPrompt}\n\nUser: ${prompt.userPrompt}`;
  } else {
    fullPrompt = prompt.userPrompt;
  }
  
  const byoirRecord = {
    prompt: fullPrompt,
    category: prompt.category,
    modelResponses: [
      {
        response: adapterResponse.responseContent,
        modelIdentifier: adapterResponse.modelIdentifier
      }
    ]
  };
  
  // Include referenceResponse if present
  if (prompt.referenceResponse) {
    byoirRecord.referenceResponse = prompt.referenceResponse;
  }
  
  return byoirRecord;
};

/**
 * Write JSONL dataset to S3
 * 
 * @param {string} bucketName - S3 bucket name
 * @param {string} evaluationRunId - The evaluation run ID
 * @param {Array<Object>} byoirRecords - Array of BYOIR records
 * @returns {Promise<string>} The S3 URI of the uploaded dataset
 */
const writeDatasetToS3 = async (bucketName, evaluationRunId, byoirRecords) => {
  const s3Key = `datasets/${evaluationRunId}/prompt-dataset.jsonl`;
  
  // Convert records to JSONL format (one JSON object per line)
  const jsonlContent = byoirRecords.map(record => JSON.stringify(record)).join('\n');
  
  console.log(`Writing dataset to S3: s3://${bucketName}/${s3Key}`);
  console.log(`Dataset size: ${jsonlContent.length} bytes, ${byoirRecords.length} records`);
  
  const command = new PutObjectCommand({
    Bucket: bucketName,
    Key: s3Key,
    Body: jsonlContent,
    ContentType: 'application/x-ndjson',
    ServerSideEncryption: 'AES256', // Enforce server-side encryption
    Metadata: {
      evaluationRunId: evaluationRunId,
      recordCount: byoirRecords.length.toString(),
      generatedAt: new Date().toISOString()
    }
  });
  
  await s3Client.send(command);
  
  const s3Uri = `s3://${bucketName}/${s3Key}`;
  console.log(`Successfully wrote dataset to ${s3Uri}`);
  
  return s3Uri;
};

/**
 * Lambda handler function
 * 
 * @param {Object} event - Lambda event object
 * @param {string} event.evaluationRunId - Unique ID for this evaluation run
 * @returns {Promise<Object>} Summary including dataset S3 URI
 */
export const handler = async (event) => {
  console.log('Lambda invoked with event:', JSON.stringify(event, null, 2));
  
  const { evaluationRunId } = event;
  
  if (!evaluationRunId) {
    throw new Error('evaluationRunId is required in the event payload');
  }
  
  const datasetBucket = process.env.DATASET_BUCKET;
  
  if (!datasetBucket) {
    throw new Error('DATASET_BUCKET environment variable is not set');
  }
  
  console.log(`Starting evaluation run: ${evaluationRunId}`);
  
  // Create the LLM adapter from environment configuration
  const adapter = createAdapterFromEnv();
  console.log(`Using adapter: ${adapter.getName()}`);
  
  // Load all prompts from S3
  const prompts = await loadPromptsFromEnv();
  console.log(`Loaded ${prompts.length} prompts from S3`)
  
  // Process prompts and accumulate responses
  const byoirRecords = [];
  let successCount = 0;
  let failureCount = 0;
  
  for (const prompt of prompts) {
    console.log(`Processing prompt: ${prompt.promptId} (category: ${prompt.category})`);
    
    try {
      const adapterResponse = await adapter.invoke(prompt);
      
      console.log(`Received response for prompt ${prompt.promptId}`);
      
      // Transform to BYOIR format and add to collection
      const byoirRecord = transformToBYOIR(prompt, adapterResponse);
      byoirRecords.push(byoirRecord);
      
      successCount++;
      console.log(`Successfully processed prompt ${prompt.promptId} (${successCount}/${prompts.length})`);
      
    } catch (error) {
      console.error(`Failed to process prompt ${prompt.promptId}:`, error.message);
      failureCount++;
    }
  }
  
  // Validate we have at least some successful responses
  if (byoirRecords.length === 0) {
    throw new Error('No successful responses collected. Cannot create dataset.');
  }
  
  // Write dataset to S3
  const datasetS3Uri = await writeDatasetToS3(datasetBucket, evaluationRunId, byoirRecords);
  
  const summary = {
    evaluationRunId,
    adapterType: adapter.getName(),
    totalPrompts: prompts.length,
    successCount,
    failureCount,
    recordCount: byoirRecords.length,
    datasetS3Uri
  };
  
  console.log('Evaluation run complete:', summary);
  
  return summary;
};
