# Forge LLM Webtrigger

This Forge app exposes a webtrigger endpoint that accepts prompts and returns LLM responses for Bedrock Evaluations integration.

## License

© 2026 Amazon Web Services, Inc. or its affiliates. All Rights Reserved.

Licensed under the MIT License. See [LICENSE](../LICENSE) file for details.

## Endpoint

**Method:** POST  
**Content-Type:** application/json

## Request Format

```json
{
  "systemPrompt": "You are a helpful assistant.",  // Optional
  "userPrompt": "What is 2+2?"                     // Required
}
```

## Response Format

### Success (200 OK)

```json
{
  "responseContent": "2+2 = 4",
  "model": "claude-3-7-sonnet-20250219",
  "inputTokens": 20,
  "outputTokens": 11,
  "timestamp": "2026-01-13T08:52:37.830Z"
}
```

### Error (400/500)

```json
{
  "error": "userPrompt is required"
}
```

## Example Usage

```bash
curl -X POST <your-webtrigger-url> \
  -H "Content-Type: application/json" \
  -d '{
    "systemPrompt": "You are a helpful assistant.",
    "userPrompt": "What is 2+2?"
  }'
```

## Implementation

The webtrigger is implemented in `src/resolvers/index.js` as the `llmEvaluationHandler` function.

### Key Features

- Uses `@forge/llm` with Claude 3.7 Sonnet model
- Validates required field (userPrompt)
- Returns comprehensive response with token usage
- Handles errors gracefully with appropriate status codes

### Error Handling

- **400 Bad Request** - Missing required fields or invalid JSON
- **500 Internal Server Error** - LLM invocation failures

## Deployment

The webtrigger is configured in `manifest.yml`:

```yaml
modules:
  webtrigger:
    - key: llm-evaluation-trigger
      function: llm-evaluation-handler
      response:
        type: dynamic
```

Deploy changes:
```bash
forge deploy
```

View logs:
```bash
forge logs --since 15m
```

## Integration

This webtrigger is called by the AWS Lambda function to collect LLM responses for evaluation. The Lambda function includes retry logic for transient failures.

See the Lambda documentation in `../lambda/README.md` for integration details.
