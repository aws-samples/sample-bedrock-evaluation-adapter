/**
 * © 2026 Amazon Web Services, Inc. or its affiliates. All Rights Reserved.
 * Licensed under the MIT License. See LICENSE file in the project root.
 * 
 * Jest configuration for Lambda function tests
 */

export default {
  // Use Node.js test environment
  testEnvironment: 'node',
  
  // Support ES modules
  transform: {},
  
  // Test file patterns
  testMatch: [
    '**/tests/**/*.test.js'
  ],
  
  // Coverage configuration
  collectCoverageFrom: [
    'src/**/*.js',
    '!src/**/*.test.js'
  ],
  
  // Coverage threshold (can be adjusted as implementation progresses)
  coverageThreshold: {
    global: {
      branches: 0,
      functions: 0,
      lines: 0,
      statements: 0
    }
  },
  
  // Verbose output
  verbose: true
};
