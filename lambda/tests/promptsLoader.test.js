/**
 * © 2026 Amazon Web Services, Inc. or its affiliates. All Rights Reserved.
 * Licensed under the MIT License. See LICENSE file in the project root.
 * 
 * Tests for Prompts Loader Module
 * 
 * Basic tests to verify the prompts loader functionality.
 * Property-based tests will be added in task 5.3 and 5.4.
 */

import { loadPrompts } from '../src/promptsLoader.js';

describe('Prompts Loader', () => {
  test('loadPrompts function exists', () => {
    expect(loadPrompts).toBeDefined();
    expect(typeof loadPrompts).toBe('function');
  });
});
