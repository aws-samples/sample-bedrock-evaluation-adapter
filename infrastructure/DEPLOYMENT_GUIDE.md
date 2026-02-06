# Deployment Guide - Bedrock Evaluations Integration

This guide provides step-by-step instructions for deploying the Bedrock Evaluations integration infrastructure.

## Table of Contents

1. [Prerequisites](#prerequisites)
2. [Quick Start](#quick-start)
3. [Detailed Deployment Steps](#detailed-deployment-steps)
4. [Post-Deployment Configuration](#post-deployment-configuration)
5. [Verification](#verification)
6. [Troubleshooting](#troubleshooting)

## Prerequisites

### Required Tools

- **AWS CLI** (version 2.x or later)
  ```bash
  aws --version
  ```

- **AWS Account** with appropriate permissions:
  - IAM role creation
  - Lambda function management
  - S3 bucket creation
  - Step Functions management
  - CloudWatch Logs access
  - KMS key management

- **Forge App** with webtrigger deployed and URL available

### Optional Tools

- **jq** - for JSON parsing in scripts

### AWS Permissions Required

Your AWS user/role needs the following permissions:
- `cloudformation:*` (for CloudFormation deployments)
- `lambda:*`
- `s3:*`
- `states:*`
- `iam:CreateRole`, `iam:AttachRolePolicy`, `iam:PassRole`
- `logs:*`
- `bedrock:*`
- `kms:*` (for encryption key management)

## Quick Start

### Option 1: Automated Deployment (CloudFormation)

```bash
cd infrastructure
./deploy.sh bedrock-evaluations-dev "https://your-forge-app.atlassian.net/..." dev
```

### Option 2: Manual Deployment

See [Detailed Deployment Steps](#detailed-deployment-steps) below.

## Detailed Deployment Steps

### Step 1: Prepare Your Environment

1. **Configure AWS CLI**:
   ```bash
   aws configure
   # Enter your AWS Access Key ID, Secret Access Key, and default region
   ```

2. **Verify AWS credentials**:
   ```bash
   aws sts get-caller-identity
   ```

3. **Get your Forge webtrigger URL**:
   - Deploy your Forge app with the webtrigger module
   - Note the webtrigger URL from the Forge console

### Step 2: Choose Your Deployment Method

#### Method A: CloudFormation

##### 2A.1: Create Parameters File

Copy the example parameters file and update with your values:

```bash
cd infrastructure
cp parameters-example.json parameters.json
```

Edit `parameters.json`:
```json
[
  {
    "ParameterKey": "ForgeWebtriggerUrl",
    "ParameterValue": "https://your-actual-forge-url.atlassian.net/..."
  },
  {
    "ParameterKey": "Environment",
    "ParameterValue": "dev"
  },
  {
    "ParameterKey": "JudgeModelId",
    "ParameterValue": "anthropic.claude-3-sonnet-20240229-v1:0"
  },
  {
    "ParameterKey": "LambdaConcurrencyLimit",
    "ParameterValue": "10"
  }
]
```

**Note on Security Features**:
- **KMS Encryption**: A KMS key is automatically created to encrypt Lambda environment variables and CloudWatch logs
- **S3 Versioning**: All buckets have versioning enabled to protect against accidental deletions
- **S3 Access Logging**: A dedicated logging bucket captures access logs for audit trails
- **Lambda Concurrency Limit**: The `LambdaConcurrencyLimit` parameter (default: 10) prevents runaway costs by limiting concurrent executions

##### 2A.2: Validate Template

```bash
aws cloudformation validate-template \
  --template-body file://evaluation.template.yaml
```

##### 2A.3: Deploy Stack

```bash
aws cloudformation create-stack \
  --stack-name bedrock-evaluations-dev \
  --template-body file://evaluation.template.yaml \
  --parameters file://parameters.json \
  --capabilities CAPABILITY_NAMED_IAM
```

##### 2A.4: Wait for Completion

```bash
aws cloudformation wait stack-create-complete \
  --stack-name bedrock-evaluations-dev
```

This typically takes 2-5 minutes.

##### 2A.5: Get Stack Outputs

```bash
aws cloudformation describe-stacks \
  --stack-name bedrock-evaluations-dev \
  --query 'Stacks[0].Outputs'
```

Save these outputs - you'll need them for the next steps.

### Step 3: Deploy Lambda Code

The infrastructure templates create Lambda functions with placeholder code. Now deploy the actual implementation:

#### 3.1: Package Lambda Code

```bash
cd ../lambda
npm install --production
zip -r lambda-package.zip src/ node_modules/ package.json
```

#### 3.2: Update Lambda Functions

**For CloudFormation**:
```bash
# Get function name from stack outputs
LAMBDA_FUNCTION=$(aws cloudformation describe-stacks \
  --stack-name bedrock-evaluations-dev \
  --query 'Stacks[0].Outputs[?OutputKey==`EvaluationLambdaArn`].OutputValue' \
  --output text | awk -F: '{print $NF}')

# Update function
aws lambda update-function-code \
  --function-name ${LAMBDA_FUNCTION} \
  --zip-file fileb://lambda-package.zip
```

### Step 4: Upload Standard Prompts

#### 4.1: Create Prompts File

Create a file named `standard-prompts.json`:

```json
{
  "version": "1.0",
  "prompts": [
    {
      "promptId": "action-extraction-001",
      "category": "action-extraction",
      "systemPrompt": "You are an assistant that extracts action items from meeting notes.",
      "userPrompt": "Extract action items from: Team discussed Q1 goals. John will prepare the budget by Friday. Sarah needs to schedule follow-up meeting.",
      "referenceResponse": "1. John: Prepare Q1 budget (Due: Friday)\n2. Sarah: Schedule follow-up meeting"
    },
    {
      "promptId": "action-extraction-002",
      "category": "action-extraction",
      "systemPrompt": "You are an assistant that extracts action items from meeting notes.",
      "userPrompt": "Extract action items from: Project kickoff meeting. Mike to create project plan. Lisa will set up Jira board. Team to review requirements by Monday.",
      "referenceResponse": "1. Mike: Create project plan\n2. Lisa: Set up Jira board\n3. Team: Review requirements (Due: Monday)"
    }
  ]
}
```

#### 4.2: Upload to S3

**For CloudFormation**:
```bash
PROMPTS_BUCKET=$(aws cloudformation describe-stacks \
  --stack-name bedrock-evaluations-dev \
  --query 'Stacks[0].Outputs[?OutputKey==`PromptsBucketName`].OutputValue' \
  --output text)

aws s3 cp standard-prompts.json s3://${PROMPTS_BUCKET}/prompts/standard-prompts.json
```

## Post-Deployment Configuration

### Configure CloudWatch Alarms (Optional)

The infrastructure includes basic alarms. You can add SNS notifications:

1. Create an SNS topic:
   ```bash
   aws sns create-topic --name bedrock-evaluations-alerts
   ```

2. Subscribe your email:
   ```bash
   aws sns subscribe \
     --topic-arn arn:aws:sns:us-east-1:YOUR_ACCOUNT:bedrock-evaluations-alerts \
     --protocol email \
     --notification-endpoint your-email@example.com
   ```

3. Update alarms to use the SNS topic (requires stack update)

### Enable X-Ray Tracing (Already Enabled)

X-Ray tracing is already enabled for Lambda functions and Step Functions. View traces in the AWS X-Ray console.

### Set Up CloudWatch Dashboard (Optional)

Create a custom dashboard to monitor your evaluation pipeline:

```bash
aws cloudwatch put-dashboard \
  --dashboard-name BedrockEvaluations \
  --dashboard-body file://dashboard-config.json
```

## Verification

### Step 1: Verify Infrastructure

Check that all resources were created:

```bash
# List Lambda functions
aws lambda list-functions --query 'Functions[?contains(FunctionName, `bedrock-eval`)].FunctionName'

# List S3 buckets
aws s3 ls | grep bedrock-eval

# List DynamoDB tables
aws dynamodb list-tables --query 'TableNames[?contains(@, `bedrock-evaluation`)]'

# List Step Functions
aws stepfunctions list-state-machines --query 'stateMachines[?contains(name, `BedrockEvaluation`)].name'
```

### Step 2: Test Lambda Function

Test the Lambda function directly:

```bash
aws lambda invoke \
  --function-name bedrock-eval-lambda-dev \
  --payload '{"evaluationRunId":"test-123"}' \
  response.json

cat response.json
```

### Step 3: Verify Security Configuration

Check that security features are properly configured:

```bash
# Verify KMS encryption on Lambda
aws lambda get-function-configuration \
  --function-name bedrock-eval-lambda-dev \
  --query 'KmsKeyArn'

# Verify S3 versioning
aws s3api get-bucket-versioning \
  --bucket bedrock-eval-prompts-dev-YOUR_ACCOUNT_ID

# Verify S3 logging configuration
aws s3api get-bucket-logging \
  --bucket bedrock-eval-prompts-dev-YOUR_ACCOUNT_ID

# Verify Lambda concurrency limit
aws lambda get-function-configuration \
  --function-name bedrock-eval-lambda-dev \
  --query 'ReservedConcurrentExecutions'

# Verify CloudWatch Logs encryption
aws logs describe-log-groups \
  --log-group-name-prefix /aws/lambda/bedrock-eval \
  --query 'logGroups[*].[logGroupName,kmsKeyId]'
```

### Step 4: Run End-to-End Test

Execute the Step Function:

```bash
# Get state machine ARN
STATE_MACHINE_ARN=$(aws cloudformation describe-stacks \
  --stack-name bedrock-evaluations-dev \
  --query 'Stacks[0].Outputs[?OutputKey==`StateMachineArn`].OutputValue' \
  --output text)

# Start execution (evaluationRunId is auto-generated)
EXECUTION_ARN=$(aws stepfunctions start-execution \
  --state-machine-arn ${STATE_MACHINE_ARN} \
  --input '{}' \
  --query 'executionArn' \
  --output text)

echo "Execution started: ${EXECUTION_ARN}"

# Monitor execution
aws stepfunctions describe-execution --execution-arn ${EXECUTION_ARN}
```

### Step 5: Check Results

1. **View CloudWatch Logs**:
   ```bash
   aws logs tail /aws/stepfunctions/BedrockEvaluationWorkflow-dev --follow
   ```

2. **Check S3 for Dataset**:
   ```bash
   DATASETS_BUCKET=$(aws cloudformation describe-stacks \
     --stack-name bedrock-evaluations-dev \
     --query 'Stacks[0].Outputs[?OutputKey==`DatasetBucketName`].OutputValue' \
     --output text)
   
   aws s3 ls s3://${DATASETS_BUCKET}/datasets/ --recursive
   ```

## Security Best Practices

The deployed infrastructure includes several security features:

### Encryption at Rest
- **KMS Encryption**: All Lambda environment variables and CloudWatch logs are encrypted using a customer-managed KMS key
- **S3 Encryption**: All S3 buckets use AES-256 server-side encryption
- **Key Rotation**: KMS key rotation is enabled automatically

### Access Logging
- **S3 Access Logs**: All data buckets log access to a dedicated logging bucket
- **CloudWatch Logs**: All Lambda and Step Function executions are logged with 30-day retention

### Versioning and Backup
- **S3 Versioning**: Enabled on all buckets to protect against accidental deletions
- **Lifecycle Policies**: Old versions are automatically cleaned up after 30-90 days

### Resource Limits
- **Lambda Concurrency**: Reserved concurrent executions prevent runaway costs (configurable via `LambdaConcurrencyLimit` parameter)
- **Default Limit**: 10 concurrent executions (adjust based on your workload)

### Monitoring Security
```bash
# View KMS key details
aws kms describe-key --key-id alias/bedrock-eval-dev

# Check S3 bucket encryption
aws s3api get-bucket-encryption \
  --bucket bedrock-eval-prompts-dev-YOUR_ACCOUNT_ID

# Audit S3 access logs
aws s3 ls s3://bedrock-eval-logs-dev-YOUR_ACCOUNT_ID/ --recursive
```

## Troubleshooting

### Common Issues

#### Issue 1: Stack Creation Fails

**Symptom**: CloudFormation stack creation fails with IAM permission errors.

**Solution**:
- Verify your AWS user has `iam:CreateRole` and `iam:AttachRolePolicy` permissions
- Add `--capabilities CAPABILITY_NAMED_IAM` to the create-stack command

#### Issue 2: Lambda Function Timeout

**Symptom**: Lambda execution exceeds 300 seconds.

**Solution**:
- Reduce the number of prompts in your S3 prompts file for testing
- Increase Lambda timeout in the CloudFormation template (max 900 seconds)
- Consider processing prompts in batches

#### Issue 3: Forge Webtrigger Returns 401/403

**Symptom**: Lambda logs show authentication errors from Forge.

**Solution**:
- Verify the Forge webtrigger URL is correct
- Check that the Forge app is deployed and the webtrigger is active
- Consider implementing authentication in the webtrigger

#### Issue 4: Bedrock API Throttling

**Symptom**: CreateEvaluationJob fails with ThrottlingException.

**Solution**:
- The Step Function includes retry logic
- Request a quota increase for Bedrock Evaluations in AWS Service Quotas

#### Issue 5: S3 Access Denied

**Symptom**: Lambda cannot read prompts from S3.

**Solution**:
- Verify the prompts file exists: `aws s3 ls s3://BUCKET_NAME/prompts/`
- Check IAM role permissions for the Lambda function
- Verify bucket policy allows Lambda role access

### Debugging Commands

```bash
# View Lambda logs
aws logs tail /aws/lambda/bedrock-eval-prompt-submission-dev --follow

# View Step Function execution history
aws stepfunctions get-execution-history \
  --execution-arn YOUR_EXECUTION_ARN \
  --max-results 50

# Check Lambda function configuration
aws lambda get-function-configuration \
  --function-name bedrock-eval-prompt-submission-dev

# Test DynamoDB access
aws dynamodb describe-table \
  --table-name bedrock-evaluation-responses-dev
```

### Getting Help

If you encounter issues not covered here:

1. Check CloudWatch Logs for detailed error messages
2. Review the AWS CloudFormation error output
3. Verify all prerequisites are met
4. Check AWS service quotas and limits
5. Review the infrastructure README.md for additional guidance

## Next Steps

After successful deployment:

1. **Add More Prompts**: Create comprehensive test prompts for your use case
2. **Set Up Monitoring**: Configure CloudWatch dashboards and alarms
3. **Automate Deployments**: Integrate with CI/CD pipeline
4. **Scale Testing**: Run evaluations with larger prompt sets
5. **Analyze Results**: Review Bedrock Evaluation outputs in S3

## Cleanup

To remove all resources:

**CloudFormation**:
```bash
# Empty S3 buckets first (including logging bucket)
aws s3 rm s3://bedrock-eval-prompts-dev-YOUR_ACCOUNT_ID --recursive
aws s3 rm s3://bedrock-eval-datasets-dev-YOUR_ACCOUNT_ID --recursive
aws s3 rm s3://bedrock-eval-logs-dev-YOUR_ACCOUNT_ID --recursive

# Delete stack (this will also delete the KMS key after 7-day waiting period)
aws cloudformation delete-stack --stack-name bedrock-evaluations-dev
```

**Note**: The KMS key will be scheduled for deletion with a 7-day waiting period. During this time, you can cancel the deletion if needed.
