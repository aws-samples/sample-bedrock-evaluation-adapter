# Infrastructure - Bedrock Evaluations Integration

AWS CloudFormation templates and deployment scripts for the Bedrock Evaluations integration.

## License

© 2026 Amazon Web Services, Inc. or its affiliates. All Rights Reserved.

Licensed under the MIT License. See the [LICENSE](../LICENSE) file for details.

## Files

- **`evaluation.template.yaml`** - Complete CloudFormation template with security features
- **`deploy.sh`** - Automated deployment script
- **`parameters-example.json`** - Example parameters file
- **`sample-prompts.json`** - Sample prompts for testing
- **`DEPLOYMENT_GUIDE.md`** - Detailed step-by-step deployment instructions

## Quick Start

```bash
./deploy.sh bedrock-evaluations-dev "https://your-forge-webtrigger-url" dev
```

The deployment script performs the following:
1. Validate the CloudFormation template
2. Create or update the stack
3. Deploy Lambda function code
4. Upload sample prompts to S3
5. Optionally run a test execution

## AWS Resources Created

### Security
- **KMS Key** - Customer-managed key for encrypting Lambda environment variables and CloudWatch logs
- **KMS Key Alias** - `alias/bedrock-eval-{environment}` for easy reference

### Storage
- **S3 Buckets** (3)
  - Logging bucket: Stores access logs for audit trails
  - Prompts bucket: Stores standard prompts JSON file (with versioning and access logging)
  - Datasets bucket: Stores BYOIR datasets and evaluation results (with versioning and access logging)

### Compute
- **Lambda Function** - Processes prompts and generates BYOIR datasets
  - KMS-encrypted environment variables
  - Reserved concurrent execution limit (configurable)
  - Encrypted CloudWatch logs
- **Step Function** - Orchestrates the evaluation workflow
  - Encrypted CloudWatch logs

### IAM Roles
- Lambda execution role (S3, CloudWatch, and KMS permissions)
- Step Function execution role (Lambda and Bedrock permissions)
- Bedrock evaluation role (S3 read/write for datasets)

### Monitoring
- CloudWatch Log Groups (Lambda and Step Function, KMS-encrypted)
- CloudWatch Alarms (errors and failures)

## Manual Deployment

If you prefer manual deployment, see [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md) for detailed step-by-step instructions.

## Parameters

The CloudFormation template accepts these parameters:

- **ForgeWebtriggerUrl** (required) - URL of your Forge webtrigger endpoint
- **Environment** (default: dev) - Environment name (dev, staging, prod)
- **JudgeModelId** (default: Claude 3.5 Sonnet) - Bedrock model ARN for evaluation
- **LambdaConcurrencyLimit** (default: 10) - Reserved concurrent executions for Lambda (1-1000)

## Security Features

The infrastructure includes enterprise-grade security features:

### Encryption
- **KMS Encryption**: Lambda environment variables and CloudWatch logs encrypted with customer-managed KMS key
- **S3 Encryption**: All buckets use AES-256 server-side encryption
- **Key Rotation**: Automatic KMS key rotation enabled

### Access Control & Auditing
- **S3 Access Logging**: All data buckets log access to dedicated logging bucket
- **S3 Versioning**: Enabled on all buckets to protect against accidental deletions
- **Public Access Block**: All buckets block public access

### Resource Limits
- **Lambda Concurrency Limit**: Configurable reserved concurrent executions prevent runaway costs
- **Lifecycle Policies**: Automatic cleanup of old versions and logs

## Testing

After deployment, test the workflow:

```bash
# Get the Step Function ARN
STATE_MACHINE_ARN=$(aws cloudformation describe-stacks \
  --stack-name bedrock-evaluations-dev \
  --query 'Stacks[0].Outputs[?OutputKey==`StateMachineArn`].OutputValue' \
  --output text)

# Start a test execution
# Start execution
aws stepfunctions start-execution \
  --state-machine-arn ${STATE_MACHINE_ARN} \
  --input '{}'
```

## Monitoring

```bash
# View Step Function logs
aws logs tail /aws/stepfunctions/BedrockEvaluationWorkflow-dev --follow

# View Lambda logs
aws logs tail /aws/lambda/bedrock-eval-lambda-dev --follow
```

## Updating

To update the infrastructure:

```bash
./deploy.sh bedrock-evaluations-dev "https://your-forge-webtrigger-url" dev
```

The script handles both initial deployment and updates.

## Cleanup

```bash
# Empty S3 buckets first (including logging bucket)
PROMPTS_BUCKET=$(aws cloudformation describe-stacks \
  --stack-name bedrock-evaluations-dev \
  --query 'Stacks[0].Outputs[?OutputKey==`PromptsBucketName`].OutputValue' \
  --output text)

DATASETS_BUCKET=$(aws cloudformation describe-stacks \
  --stack-name bedrock-evaluations-dev \
  --query 'Stacks[0].Outputs[?OutputKey==`DatasetBucketName`].OutputValue' \
  --output text)

# Get logging bucket name (follows naming pattern)
LOGGING_BUCKET="bedrock-eval-logs-dev-YOUR_ACCOUNT_ID"

aws s3 rm s3://${PROMPTS_BUCKET} --recursive
aws s3 rm s3://${DATASETS_BUCKET} --recursive
aws s3 rm s3://${LOGGING_BUCKET} --recursive

# Delete the stack (KMS key is scheduled for deletion with 7-day waiting period)
aws cloudformation delete-stack --stack-name bedrock-evaluations-dev
```

## Cost Considerations

This solution deploys AWS resources that incur costs based on usage:
- S3 storage and requests
- Lambda invocations and compute time
- Step Functions state transitions
- Bedrock Evaluations API calls
- KMS key usage
- CloudWatch Logs storage

Refer to AWS pricing documentation for current rates and use AWS Cost Explorer to monitor actual costs.

## Troubleshooting

Common issues:

1. **Stack creation fails** - Check IAM permissions and service quotas
2. **Lambda deployment fails** - Verify Lambda code is packaged correctly
3. **Step Function fails** - Check CloudWatch logs for detailed errors
4. **Forge webhook timeout** - Verify webtrigger URL is correct and accessible

For detailed troubleshooting, see [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md).
