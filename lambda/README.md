# Bedrock Evaluations Lambda Function

This Lambda function integrates Amazon Bedrock Evaluations with LLM providers through a pluggable adapter pattern. It orchestrates the complete evaluation workflow by sending prompts to an LLM, accumulating responses, and generating BYOIR-format datasets for evaluation.

## Architecture

The Lambda uses a modular adapter pattern that allows easy integration with different LLM providers:

```
┌─────────────────────────────────────────────────────────┐
│                    Lambda Handler                        │
│  (Orchestrates workflow, transforms to BYOIR format)    │
└────────────────────────┬────────────────────────────────┘
                         │
                         ├──> Adapter Factory
                         │         │
                         │         ├──> ForgeAdapter (Atlassian Forge)
                         │         ├──> BedrockAdapter (Future)
                         │         └──> CustomAPIAdapter (Future)
                         │
                         └──> Prompts Loader (S3)
```

## Project Structure

```
lambda/
├── src/
│   ├── index.js              # Main Lambda handler
│   ├── promptsLoader.js      # Loads prompts from S3
│   └── adapters/
│       ├── README.md         # Adapter development guide
│       ├── baseAdapter.js    # Base adapter interface
│       ├── forgeAdapter.js   # Forge LLM adapter
│       └── adapterFactory.js # Adapter factory
├── tests/
│   ├── index.test.js         # Main handler tests
│   └── promptsLoader.test.js # Prompts loader tests
├── package.json
└── README.md
```

## Requirements

- Node.js 22 or higher
- AWS SDK for JavaScript v3
- Axios for HTTP requests

## Environment Variables

### Core Configuration

- `LLM_ADAPTER_TYPE` - Type of LLM adapter to use (default: `forge`)
- `PROMPTS_BUCKET` - S3 bucket containing standard prompts
- `PROMPTS_KEY` - S3 key for the prompts JSON file (default: `prompts/standard-prompts.json`)
- `DATASET_BUCKET` - S3 bucket for storing compiled BYOIR datasets

### Forge Adapter Configuration

When using `LLM_ADAPTER_TYPE=forge`:

- `FORGE_WEBTRIGGER_URL` - The URL of the Forge webtrigger endpoint (required)
- `FORGE_MAX_RETRIES` - Maximum retry attempts (optional, default: 3)
- `FORGE_TIMEOUT_MS` - Request timeout in milliseconds (optional, default: 30000)

### Future Adapter Configurations

See `src/adapters/README.md` for details on adding new adapters.

## Installation

```bash
npm install
```

## Testing

```bash
# Run tests
npm test

# Run tests in watch mode
npm run test:watch
```

## Deployment

This Lambda function is designed to be deployed using CloudFormation. See the infrastructure templates in the `infrastructure/` directory for deployment configuration.

## Lambda Function

### Evaluation Lambda (`index.js`)

Processes prompts, invokes LLM via adapter, and generates BYOIR datasets in a single execution.

**Input Event:**
```json
{
  "evaluationRunId": "run-2026-01-19-abc123"
}
```

**Output:**
```json
{
  "evaluationRunId": "run-2026-01-19-abc123",
  "adapterType": "ForgeAdapter",
  "totalPrompts": 10,
  "successCount": 10,
  "failureCount": 0,
  "recordCount": 10,
  "datasetS3Uri": "s3://bucket/datasets/run-2026-01-19-abc123/prompt-dataset.jsonl"
}
```

## Architecture

The Lambda function performs the following steps:

1. **Load Prompts**: Reads all standard prompts from S3
2. **Process**: For each prompt:
   - Sends to LLM via adapter (e.g., Forge webtrigger)
   - Receives LLM response
   - Transforms to BYOIR format
   - Accumulates in memory
4. **Generate Dataset**: Writes all responses as JSONL to S3
5. **Return Summary**: Provides execution statistics

## BYOIR Format

The Lambda generates datasets in BYOIR (Bring Your Own Inference Response) format required by Bedrock Evaluations:

```jsonl
{"prompt":"System: ...\n\nUser: ...","category":"action-extraction","modelResponses":[{"response":"...","modelIdentifier":"forge-llm-claude-3-7-sonnet"}],"referenceResponse":"..."}
{"prompt":"User: ...","category":"action-extraction","modelResponses":[{"response":"...","modelIdentifier":"forge-llm-claude-3-7-sonnet"}]}
```

## Memory Considerations

The Lambda accumulates all responses in memory before writing to S3. With the default configuration:
- Memory: 1024 MB
- Timeout: 300 seconds

For larger evaluations, consider:
- Increasing Lambda memory (up to 10 GB)
- Processing prompts in batches
- Implementing streaming writes to S3

## Error Handling

- **Webhook failures**: Individual prompt failures are logged but don't stop processing
- **Partial success**: Dataset is generated even if some prompts fail
- **Retry logic**: Webhook client implements exponential backoff for transient failures
- **Validation**: Verifies at least one successful response before writing dataset
