/**
 * © 2026 Amazon Web Services, Inc. or its affiliates. All Rights Reserved.
 * Licensed under the MIT License. See LICENSE file in the project root.
 * 
 * Prompts Loader Module
 * 
 * This module handles loading standard prompts from S3.
 * It reads the prompts JSON file from S3 and validates the structure.
 * 
 * Requirements:
 * - 2.2: Lambda function reads standard prompts from configured source (S3)
 * - 3.1: Standard prompts stored in JSON file in S3 bucket
 */

import { S3Client, GetObjectCommand } from '@aws-sdk/client-s3';

/**
 * Creates an S3 client instance
 * 
 * @returns {S3Client} Configured S3 client
 */
const createS3Client = () => {
  return new S3Client({
    region: process.env.AWS_REGION || 'us-east-1'
  });
};

/**
 * Reads and parses the prompts file from S3
 * 
 * @param {S3Client} s3Client - The S3 client instance
 * @param {string} bucket - S3 bucket name
 * @param {string} key - S3 object key
 * @returns {Promise<Object>} Parsed prompts object
 * @throws {Error} If S3 read fails or JSON parsing fails
 */
const readPromptsFromS3 = async (s3Client, bucket, key) => {
  try {
    const command = new GetObjectCommand({
      Bucket: bucket,
      Key: key
    });
    
    const response = await s3Client.send(command);
    
    // Convert the readable stream to a string
    const bodyContents = await streamToString(response.Body);
    
    // Parse the JSON
    const promptsData = JSON.parse(bodyContents);
    
    return promptsData;
  } catch (error) {
    console.error('Error reading prompts from S3:', error);
    throw new Error(`Failed to read prompts from S3: ${error.message}`);
  }
};

/**
 * Converts a readable stream to a string
 * 
 * @param {ReadableStream} stream - The stream to convert
 * @returns {Promise<string>} The stream contents as a string
 */
const streamToString = (stream) => {
  return new Promise((resolve, reject) => {
    const chunks = [];
    stream.on('data', (chunk) => chunks.push(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve(Buffer.concat(chunks).toString('utf-8')));
  });
};

/**
 * Validates the structure of the prompts data
 * 
 * Verifies the prompts object has the expected structure:
 * - Has a 'prompts' array
 * - Each prompt has required fields: promptId, userPrompt, category
 * 
 * @param {Object} promptsData - The prompts data to validate
 * @throws {Error} If validation fails
 */
const validatePromptsStructure = (promptsData) => {
  if (!promptsData || typeof promptsData !== 'object') {
    throw new Error('Prompts data must be an object');
  }
  
  if (!Array.isArray(promptsData.prompts)) {
    throw new Error('Prompts data must contain a "prompts" array');
  }
  
  // Validate each prompt has required fields
  promptsData.prompts.forEach((prompt, index) => {
    if (!prompt.promptId) {
      throw new Error(`Prompt at index ${index} is missing required field: promptId`);
    }
    if (!prompt.userPrompt) {
      throw new Error(`Prompt at index ${index} is missing required field: userPrompt`);
    }
    if (!prompt.category) {
      throw new Error(`Prompt at index ${index} is missing required field: category`);
    }
  });
};

/**
 * Loads prompts from S3
 * 
 * This is the main entry point for loading prompts. It:
 * 1. Creates an S3 client
 * 2. Reads the prompts file from S3
 * 3. Validates the structure
 * 
 * @param {Object} options - Configuration options
 * @param {string} options.bucket - S3 bucket name (from PROMPTS_BUCKET env var)
 * @param {string} options.key - S3 object key (from PROMPTS_KEY env var)
 * @returns {Promise<Array>} Array of prompt objects
 * @throws {Error} If loading or validation fails
 */
export const loadPrompts = async ({ bucket, key }) => {
  console.log(`Loading prompts from S3: bucket=${bucket}, key=${key}`);
  
  // Create S3 client
  const s3Client = createS3Client();
  
  // Read prompts from S3
  const promptsData = await readPromptsFromS3(s3Client, bucket, key);
  
  // Validate structure
  validatePromptsStructure(promptsData);
  
  console.log(`Loaded ${promptsData.prompts.length} prompts`);
  
  return promptsData.prompts;
};

/**
 * Convenience function to load prompts using environment variables
 * 
 * @returns {Promise<Array>} Array of prompt objects
 * @throws {Error} If environment variables are not set or loading fails
 */
export const loadPromptsFromEnv = async () => {
  const bucket = process.env.PROMPTS_BUCKET;
  const key = process.env.PROMPTS_KEY;
  
  if (!bucket) {
    throw new Error('PROMPTS_BUCKET environment variable is not set');
  }
  
  if (!key) {
    throw new Error('PROMPTS_KEY environment variable is not set');
  }
  
  return loadPrompts({ bucket, key });
};
