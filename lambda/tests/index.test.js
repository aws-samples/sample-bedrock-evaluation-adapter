/**
 * © 2026 Amazon Web Services, Inc. or its affiliates. All Rights Reserved.
 * Licensed under the MIT License. See LICENSE file in the project root.
 *
 * Tests for the main Lambda handler
 */

import { jest } from '@jest/globals';
import { handler } from '../src/index.js';

// Mock AWS SDK clients
jest.unstable_mockModule('@aws-sdk/client-s3', () => ({
  S3Client: jest.fn(() => ({})),
  GetObjectCommand: jest.fn(),
  PutObjectCommand: jest.fn()
}));

// Mock axios
jest.unstable_mockModule('axios', () => ({
  default: {
    post: jest.fn()
  }
}));

describe('Lambda Handler', () => {
  let mockS3Send;
  let mockAxiosPost;
  
  beforeEach(async () => {
    // Clear all mocks
    jest.clearAllMocks();
    
    // Import mocked modules
    const { S3Client } = await import('@aws-sdk/client-s3');
    const axios = await import('axios');
    
    // Setup S3 mock
    mockS3Send = jest.fn();
    S3Client.mockImplementation(() => ({
      send: mockS3Send
    }));
    
    // Setup axios mock
    mockAxiosPost = axios.default.post;
    
    // Set environment variables
    process.env.FORGE_WEBTRIGGER_URL = 'https://test-webhook.example.com';
    process.env.PROMPTS_BUCKET = 'test-prompts-bucket';
    process.env.PROMPTS_KEY = 'prompts/test-prompts.json';
    process.env.DATASET_BUCKET = 'test-dataset-bucket';
  });
  
  afterEach(() => {
    delete process.env.FORGE_WEBTRIGGER_URL;
    delete process.env.PROMPTS_BUCKET;
    delete process.env.PROMPTS_KEY;
    delete process.env.DATASET_BUCKET;
  });
  
  test('should throw error if evaluationRunId is missing', async () => {
    const event = {};
    
    await expect(handler(event)).rejects.toThrow('evaluationRunId is required');
  });
  
  test('should throw error if FORGE_WEBTRIGGER_URL is not set', async () => {
    delete process.env.FORGE_WEBTRIGGER_URL;
    
    const event = {
      evaluationRunId: 'test-run-123'
    };
    
    await expect(handler(event)).rejects.toThrow('FORGE_WEBTRIGGER_URL environment variable is not set');
  });
  
  test('should throw error if DATASET_BUCKET is not set', async () => {
    delete process.env.DATASET_BUCKET;
    
    const event = {
      evaluationRunId: 'test-run-123'
    };
    
    await expect(handler(event)).rejects.toThrow('DATASET_BUCKET environment variable is not set');
  });
  
  test('should process prompts and generate dataset successfully', async () => {
    const mockPrompts = {
      version: '1.0',
      prompts: [
        {
          promptId: 'test-001',
          category: 'test-category',
          systemPrompt: 'You are a test assistant',
          userPrompt: 'Test prompt 1',
          referenceResponse: 'Expected response 1'
        },
        {
          promptId: 'test-002',
          category: 'test-category',
          userPrompt: 'Test prompt 2'
        }
      ]
    };
    
    // Mock S3 GetObject (for loading prompts)
    mockS3Send.mockImplementationOnce(() => Promise.resolve({
      Body: {
        transformToString: () => Promise.resolve(JSON.stringify(mockPrompts))
      }
    }));
    
    // Mock webhook responses
    mockAxiosPost
      .mockResolvedValueOnce({
        data: {
          responseContent: 'Response to test prompt 1',
          model: 'test-model',
          inputTokens: 10,
          outputTokens: 20,
          timestamp: '2024-01-01T00:00:00Z'
        }
      })
      .mockResolvedValueOnce({
        data: {
          responseContent: 'Response to test prompt 2',
          model: 'test-model',
          inputTokens: 15,
          outputTokens: 25,
          timestamp: '2024-01-01T00:00:01Z'
        }
      });
    
    // Mock S3 PutObject (for writing dataset)
    mockS3Send.mockImplementationOnce(() => Promise.resolve({}));
    
    const event = {
      evaluationRunId: 'test-run-123'
    };
    
    const result = await handler(event);
    
    expect(result).toEqual({
      evaluationRunId: 'test-run-123',
      adapterType: 'ForgeAdapter',
      totalPrompts: 2,
      successCount: 2,
      failureCount: 0,
      recordCount: 2,
      datasetS3Uri: 's3://test-dataset-bucket/datasets/test-run-123/prompt-dataset.jsonl'
    });
    
    // Verify webhook was called correctly
    expect(mockAxiosPost).toHaveBeenCalledTimes(2);
    
    // Verify dataset was written to S3
    expect(mockS3Send).toHaveBeenCalledWith(
      expect.objectContaining({
        input: expect.objectContaining({
          Bucket: 'test-dataset-bucket',
          Key: 'datasets/test-run-123/prompt-dataset.jsonl'
        })
      })
    );
  });
  
  test('should handle webhook failures gracefully', async () => {
    const mockPrompts = {
      version: '1.0',
      prompts: [
        {
          promptId: 'test-001',
          category: 'test-category',
          userPrompt: 'Test prompt 1'
        },
        {
          promptId: 'test-002',
          category: 'test-category',
          userPrompt: 'Test prompt 2'
        }
      ]
    };
    
    // Mock S3 GetObject
    mockS3Send.mockImplementationOnce(() => Promise.resolve({
      Body: {
        transformToString: () => Promise.resolve(JSON.stringify(mockPrompts))
      }
    }));
    
    // First webhook succeeds, second fails
    mockAxiosPost
      .mockResolvedValueOnce({
        data: {
          responseContent: 'Response to test prompt 1',
          model: 'test-model',
          inputTokens: 10,
          outputTokens: 20,
          timestamp: '2024-01-01T00:00:00Z'
        }
      })
      .mockRejectedValueOnce(new Error('Webhook timeout'));
    
    // Mock S3 PutObject
    mockS3Send.mockImplementationOnce(() => Promise.resolve({}));
    
    const event = {
      evaluationRunId: 'test-run-123'
    };
    
    const result = await handler(event);
    
    expect(result.successCount).toBe(1);
    expect(result.failureCount).toBe(1);
    expect(result.recordCount).toBe(1);
  });
});
