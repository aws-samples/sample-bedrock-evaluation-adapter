# LLM Adapters

This directory contains adapters for integrating with different LLM providers. The adapter pattern allows you to easily swap out the LLM integration without changing the core evaluation logic.

## Architecture

```
┌─────────────────┐
│  Lambda Handler │
└────────┬────────┘
         │
         ├──> AdapterFactory
         │         │
         │         ├──> ForgeAdapter (Atlassian Forge)
         │         ├──> BedrockAdapter (Amazon Bedrock) [Future]
         │         └──> CustomAPIAdapter (Generic HTTP) [Future]
         │
         └──> BaseLLMAdapter (Interface)
```

## Available Adapters

### ForgeAdapter
Integrates with Atlassian Forge LLM applications via webtrigger endpoints.

**Configuration:**
- `webhookUrl` (required): The Forge webtrigger URL
- `maxRetries` (optional): Maximum retry attempts (default: 3)
- `timeoutMs` (optional): Request timeout in milliseconds (default: 30000)
- `backoffDelays` (optional): Array of backoff delays in ms (default: [1000, 2000, 4000])

**Environment Variables:**
- `LLM_ADAPTER_TYPE=forge`
- `FORGE_WEBTRIGGER_URL`: Your Forge webtrigger URL

**Example:**
```javascript
import { createAdapter } from './adapterFactory.js';

const adapter = createAdapter('forge', {
  webhookUrl: 'https://your-app.atlassian.net/...'
});

const response = await adapter.invoke(prompt);
```

## Creating a New Adapter

To add support for a new LLM provider, follow these steps:

### 1. Create Your Adapter Class

Create a new file `yourAdapter.js` that extends `BaseLLMAdapter`:

```javascript
import { BaseLLMAdapter } from './baseAdapter.js';

export class YourAdapter extends BaseLLMAdapter {
  constructor(config) {
    super(config);
    // Initialize your adapter with config
    this.apiKey = config.apiKey;
    this.endpoint = config.endpoint;
    
    this.validateConfig();
  }

  validateConfig() {
    if (!this.apiKey) {
      throw new Error('YourAdapter requires apiKey in configuration');
    }
  }

  async invoke(prompt) {
    // Implement your LLM invocation logic here
    
    // Make API call to your LLM provider
    const response = await yourApiCall(prompt);
    
    // Return standardized response format
    return {
      responseContent: response.text,      // Required: The LLM's response
      modelIdentifier: response.model,     // Required: Model identifier
      metadata: {                          // Optional: Additional metadata
        // Any provider-specific data
      }
    };
  }

  getName() {
    return 'YourAdapter';
  }
}
```

### 2. Register in AdapterFactory

Add your adapter to `adapterFactory.js`:

```javascript
import { YourAdapter } from './yourAdapter.js';

export const AdapterTypes = {
  FORGE: 'forge',
  YOUR_ADAPTER: 'your-adapter',  // Add your type
};

export const createAdapter = (adapterType, config) => {
  switch (adapterType.toLowerCase()) {
    case AdapterTypes.FORGE:
      return new ForgeAdapter(config);
    
    case AdapterTypes.YOUR_ADAPTER:  // Add your case
      return new YourAdapter(config);
    
    default:
      throw new Error(`Unknown adapter type: ${adapterType}`);
  }
};

export const createAdapterFromEnv = () => {
  const adapterType = process.env.LLM_ADAPTER_TYPE || AdapterTypes.FORGE;
  
  switch (adapterType.toLowerCase()) {
    case AdapterTypes.FORGE:
      // ... existing code
    
    case AdapterTypes.YOUR_ADAPTER:  // Add environment config
      return createAdapter(AdapterTypes.YOUR_ADAPTER, {
        apiKey: process.env.YOUR_API_KEY,
        endpoint: process.env.YOUR_ENDPOINT
      });
    
    default:
      throw new Error(`Unsupported adapter type: ${adapterType}`);
  }
};
```

### 3. Update CloudFormation Template

Add environment variables to the Lambda function in `infrastructure/evaluation.template.yaml`:

```yaml
EvaluationLambda:
  Type: AWS::Lambda::Function
  Properties:
    Environment:
      Variables:
        LLM_ADAPTER_TYPE: !Ref AdapterType  # Add parameter
        YOUR_API_KEY: !Ref YourApiKey       # Add your vars
        YOUR_ENDPOINT: !Ref YourEndpoint
```

### 4. Test Your Adapter

Create tests in `lambda/tests/`:

```javascript
import { YourAdapter } from '../src/adapters/yourAdapter.js';

describe('YourAdapter', () => {
  it('should invoke LLM successfully', async () => {
    const adapter = new YourAdapter({
      apiKey: 'test-key',
      endpoint: 'https://api.example.com'
    });
    
    const prompt = {
      promptId: 'test-001',
      systemPrompt: 'You are a helpful assistant',
      userPrompt: 'Hello, world!',
      category: 'test'
    };
    
    const response = await adapter.invoke(prompt);
    
    expect(response).toHaveProperty('responseContent');
    expect(response).toHaveProperty('modelIdentifier');
  });
});
```

## Adapter Interface Contract

All adapters must implement:

### `constructor(config)`
Initialize the adapter with configuration object.

### `validateConfig()`
Validate that required configuration is present. Throw error if invalid.

### `async invoke(prompt)`
Invoke the LLM with a prompt.

**Parameters:**
- `prompt` (Object):
  - `promptId` (string): Unique identifier (used for logging only, not sent to LLM)
  - `systemPrompt` (string): System/instruction prompt
  - `userPrompt` (string): User prompt/question
  - `category` (string): Prompt category

**Returns:** Promise<Object>
```javascript
{
  responseContent: string,   // Required: The LLM's response text
  modelIdentifier: string,   // Required: Model identifier
  metadata: Object          // Optional: Additional metadata
}
```

### `getName()`
Return the adapter name as a string.

## Example Adapter Implementations

### Amazon Bedrock Adapter (Future)

```javascript
import { BedrockRuntimeClient, InvokeModelCommand } from '@aws-sdk/client-bedrock-runtime';
import { BaseLLMAdapter } from './baseAdapter.js';

export class BedrockAdapter extends BaseLLMAdapter {
  constructor(config) {
    super(config);
    this.modelId = config.modelId;
    this.region = config.region || 'us-east-1';
    this.client = new BedrockRuntimeClient({ region: this.region });
    this.validateConfig();
  }

  validateConfig() {
    if (!this.modelId) {
      throw new Error('BedrockAdapter requires modelId');
    }
  }

  async invoke(prompt) {
    const messages = [
      { role: 'user', content: prompt.userPrompt }
    ];
    
    if (prompt.systemPrompt) {
      messages.unshift({ role: 'system', content: prompt.systemPrompt });
    }
    
    const command = new InvokeModelCommand({
      modelId: this.modelId,
      body: JSON.stringify({
        anthropic_version: 'bedrock-2023-05-31',
        messages,
        max_tokens: 4096
      })
    });
    
    const response = await this.client.send(command);
    const responseBody = JSON.parse(new TextDecoder().decode(response.body));
    
    return {
      responseContent: responseBody.content[0].text,
      modelIdentifier: this.modelId,
      metadata: {
        usage: responseBody.usage
      }
    };
  }

  getName() {
    return 'BedrockAdapter';
  }
}
```

## Best Practices

1. **Error Handling**: Implement proper error handling and retries for network issues
2. **Logging**: Log important events for debugging (adapter name, prompt IDs, errors)
3. **Timeouts**: Set reasonable timeouts to prevent Lambda from hanging
4. **Rate Limiting**: Implement rate limiting if your provider has limits
5. **Configuration Validation**: Validate all required config in `validateConfig()`
6. **Standardized Response**: Always return the standard response format
7. **Metadata**: Include provider-specific metadata for debugging and analysis

## Testing

Run adapter tests:
```bash
cd lambda
npm test -- adapters
```

Test a specific adapter:
```bash
npm test -- forgeAdapter.test.js
```

## Deployment

After creating a new adapter:

1. Update the Lambda code: `npm install` (if new dependencies)
2. Deploy: `cd ../infrastructure && ./deploy.sh ...`
3. Set environment variable `LLM_ADAPTER_TYPE` to your adapter type
4. Configure adapter-specific environment variables

## Support

For questions or issues with adapters, check:
- CloudWatch logs for detailed error messages
- Adapter validation errors in Lambda execution logs
- Provider-specific documentation for API details
