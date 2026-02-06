# Bedrock Evaluations Integration with Forge LLM

This project integrates Amazon Bedrock Evaluations with Atlassian Forge LLM applications to enable automated evaluation of LLM responses using standard prompts.

## Overview

The system sends standard prompts to a Forge LLM application via a webtrigger, collects responses, generates BYOIR-format datasets, and creates Bedrock Evaluation jobs to assess response quality using automated metrics.

## Architecture

### System Architecture Diagram

```mermaid
flowchart TB
    subgraph AWS["AWS Account (Customer)"]
        subgraph Security["Security Boundary"]
            KMS["🔐 KMS Key<br/>(Customer Managed)"]
            
            subgraph StepFn["Step Function (Workflow Orchestration)"]
                SF1["1. Generate UUID"]
                SF2["2. Invoke Lambda"]
                SF3["3. Create Bedrock Evaluation Job"]
                SF1 --> SF2 --> SF3
            end
            
            subgraph Lambda["Lambda Function"]
                AF["Adapter Factory"]
                FA["Forge Adapter"]
                AF --> FA
            end
            
            Bedrock["Amazon Bedrock Evaluation Service<br/>• Reads dataset<br/>• Invokes models<br/>• Writes results"]
            
            Forge["External API<br/>Forge Webhook<br/>(Atlassian)"]
            
            subgraph S3["S3 Storage Layer"]
                direction LR
                LogBucket["📁 Logging Bucket<br/>• Access logs"]
                PromptsBucket["📁 Prompts Bucket<br/>• Standard prompts<br/>• Versioned"]
                DatasetBucket["📁 Datasets Bucket<br/>• BYOIR datasets<br/>• Evaluation results<br/>• Versioned"]
            end
            
            S3Note["All buckets: AES-256 encrypted, TLS enforced,<br/>public access blocked, versioning enabled"]
            
            subgraph Monitoring["Monitoring & Logging"]
                direction LR
                CWLogs["📊 CloudWatch Logs<br/>(Encrypted)"]
                CWAlarms["⚠️ CloudWatch Alarms"]
                SNS["📧 SNS Topic<br/>(Encrypted)"]
            end
        end
    end
    
    %% Connections
    KMS -.->|Encrypts| StepFn
    KMS -.->|Encrypts| CWLogs
    KMS -.->|Encrypts| SNS
    
    StepFn -->|Invokes| Lambda
    StepFn -->|Passes Role| Bedrock
    
    Lambda -->|HTTPS Only| Forge
    Lambda -->|Read| PromptsBucket
    Lambda -->|Write| DatasetBucket
    
    Bedrock -->|Read/Write| DatasetBucket
    
    CWAlarms --> SNS
    
    %% Styling
    classDef awsService fill:#FF9900,stroke:#232F3E,color:#232F3E
    classDef storage fill:#3F8624,stroke:#232F3E,color:white
    classDef security fill:#DD344C,stroke:#232F3E,color:white
    classDef external fill:#7B68EE,stroke:#232F3E,color:white
    classDef monitoring fill:#146EB4,stroke:#232F3E,color:white
    
    class KMS security
    class StepFn,Lambda,Bedrock awsService
    class LogBucket,PromptsBucket,DatasetBucket storage
    class Forge external
    class CWLogs,CWAlarms,SNS monitoring
```

**Legend:**
- Solid arrows (→): Data flow
- Dashed arrows (⇢): Encryption/Access control
- 🔐 Security components | 📁 Storage | 📊 Monitoring | 📧 Notifications

### Data Flow

1. **Initiation**: Step Function starts execution, generates unique UUID
2. **Prompt Processing**: Lambda reads prompts from S3 Prompts Bucket
3. **LLM Invocation**: Lambda calls Forge webhook (HTTPS only) for each prompt
4. **Response Collection**: Lambda accumulates responses in memory
5. **Dataset Generation**: Lambda transforms responses to BYOIR format
6. **Dataset Storage**: Lambda writes JSONL dataset to S3 Datasets Bucket
7. **Evaluation Job**: Step Function creates Bedrock Evaluation job
8. **Evaluation Execution**: Bedrock reads dataset, invokes judge models, writes results
9. **Results Storage**: Evaluation results written back to S3 Datasets Bucket

### Security Boundaries

- **IAM Policies**: Least-privilege access for all roles
- **KMS Encryption**: Customer-managed key for sensitive data
- **S3 Bucket Policies**: TLS enforcement, public access blocked
- **Network Security**: HTTPS-only external communication
- **Resource Isolation**: Separate buckets for different data types

### Components

1. **Forge App** - Atlassian Forge application with LLM integration and webtrigger endpoint
2. **Lambda Function** - Processes prompts, invokes Forge, generates BYOIR datasets
3. **Step Function** - Orchestrates the evaluation workflow
4. **S3 Buckets** - Stores prompts and datasets
5. **Bedrock Evaluations** - Runs automated quality assessments

## Project Structure

```
.
├── forge/                      # Forge LLM application
│   ├── src/
│   │   └── resolvers/
│   │       └── index.js       # Webtrigger handler
│   ├── manifest.yml           # Forge app configuration
│   └── WEBTRIGGER.md          # Webtrigger documentation
│
├── lambda/                     # AWS Lambda function
│   ├── src/
│   │   ├── index.js           # Main handler
│   │   ├── promptsLoader.js   # S3 prompts loader
│   │   └── adapters/          # Modular LLM integration
│   │       ├── baseAdapter.js
│   │       ├── forgeAdapter.js
│   │       └── adapterFactory.js
│   ├── tests/                 # Unit tests
│   └── README.md              # Lambda documentation
│
└── infrastructure/             # AWS CloudFormation
    ├── cloudformation-complete.yaml
    ├── deploy.sh              # Automated deployment
    ├── parameters-example.json
    ├── sample-prompts.json
    ├── README.md              # Infrastructure guide
    └── DEPLOYMENT_GUIDE.md    # Detailed deployment steps
```

## Quick Start

### Prerequisites

- AWS Account with appropriate permissions
- AWS CLI configured
- Node.js 22+ installed
- Deployed Forge app with webtrigger URL

### Deploy Infrastructure

```bash
cd infrastructure
./deploy.sh bedrock-evaluations-dev "https://your-forge-webtrigger-url" dev
```

This script will:
1. Validate CloudFormation template
2. Create/update the stack
3. Deploy Lambda code
4. Upload sample prompts
5. Optionally run a test execution

### Run an Evaluation

```bash
# Get the Step Function ARN
STATE_MACHINE_ARN=$(aws cloudformation describe-stacks \
  --stack-name bedrock-evaluations-dev \
  --query 'Stacks[0].Outputs[?OutputKey==`StateMachineArn`].OutputValue' \
  --output text)

# Start execution
aws stepfunctions start-execution \
  --state-machine-arn ${STATE_MACHINE_ARN} \
  --input '{}'
```

## Documentation

- **[Infrastructure README](infrastructure/README.md)** - Complete infrastructure documentation
- **[Deployment Guide](infrastructure/DEPLOYMENT_GUIDE.md)** - Step-by-step deployment instructions
- **[Lambda README](lambda/README.md)** - Lambda function documentation
- **[Forge Webtrigger](forge/WEBTRIGGER.md)** - Webtrigger setup and usage
- **[AI/ML Compliance](AI-ML-COMPLIANCE.md)** - AI/ML compliance and third-party service documentation

## Design & Security Considerations

### Design Principles

1. **Simplicity**: Minimal architecture reduces complexity and cost
2. **Security by Default**: All resources encrypted, least-privilege IAM, TLS enforced
3. **Modularity**: Pluggable adapter pattern for different LLM integrations
4. **Observability**: Comprehensive logging and monitoring
5. **Cost Optimization**: Concurrency limits, lifecycle policies, efficient data flow

### Security Architecture

#### Encryption at Rest
- **KMS Customer-Managed Key**: All sensitive data encrypted with customer-controlled key
  - Lambda environment variables (Forge webhook URL)
  - CloudWatch Logs (Lambda and Step Function logs)
  - SNS Topic (alarm notifications)
- **S3 Server-Side Encryption**: AES-256 encryption for all S3 objects
- **Automatic Key Rotation**: KMS key rotation enabled annually

#### Encryption in Transit
- **TLS Enforcement**: S3 bucket policies deny non-HTTPS requests
- **HTTPS-Only External Calls**: Lambda adapter validates webhook URLs use HTTPS
- **AWS Service Communication**: All AWS service-to-service communication uses TLS

#### Access Control
- **Least Privilege IAM**: Each role has minimum required permissions
  - Lambda: Read prompts, write datasets, decrypt KMS key
  - Step Function: Invoke Lambda, manage Bedrock jobs, pass role
  - Bedrock: Read datasets, write results, invoke models
- **Scoped Resources**: All IAM policies use specific resource ARNs (no wildcards)
- **Service-Specific Permissions**: Bedrock model invocation limited to approved evaluator models

#### Data Protection
- **S3 Versioning**: Enabled on all buckets to protect against accidental deletion
- **S3 Public Access Block**: All buckets block public access at bucket level
- **S3 Access Logging**: Prompts and Datasets buckets log access to Logging bucket
- **Lifecycle Policies**: Automatic cleanup of old data (90 days for datasets, 30 days for logs)

#### Network Security
- **No VPC Required**: Lambda doesn't need VPC access (uses public AWS endpoints)
- **External API Security**: Forge webhook validated for HTTPS, includes retry logic with exponential backoff
- **No Public Endpoints**: All resources are internal to AWS account

#### Monitoring & Incident Response
- **CloudWatch Alarms**: Automated alerts for Lambda errors and Step Function failures
- **SNS Notifications**: Email alerts for alarm state changes
- **Comprehensive Logging**: All operations logged to CloudWatch with 30-day retention
- **X-Ray Tracing**: Distributed tracing enabled for Lambda and Step Function

### AWS Service Security Guidelines

#### Amazon S3
- **Bucket Encryption**: Use AES-256 or KMS encryption for all buckets
- **Bucket Policies**: Enforce TLS with `aws:SecureTransport` condition
- **Versioning**: Enable versioning to protect against accidental deletion
- **Access Logging**: Log all access to a separate logging bucket
- **Public Access Block**: Enable at bucket level to prevent accidental exposure
- **Lifecycle Policies**: Implement automatic cleanup to reduce storage costs
- **IAM Permissions**: Use least-privilege policies, avoid `s3:*` and `s3:PutObjectAcl`

#### AWS Lambda
- **Environment Variables**: Encrypt sensitive values with KMS
- **Execution Role**: Use least-privilege IAM policies
- **Concurrency Limits**: Set reserved concurrent executions to prevent runaway costs
- **Timeout**: Set appropriate timeout values (this solution uses 5 minutes)
- **Memory**: Right-size memory allocation (this solution uses 1024 MB)
- **Logging**: Use structured logging, avoid logging sensitive data
- **X-Ray Tracing**: Enable for distributed tracing and performance analysis
- **VPC**: Only use VPC if accessing private resources (not needed for this solution)

#### AWS Step Functions
- **IAM Role**: Use least-privilege policies for state machine execution
- **Logging**: Enable CloudWatch Logs with ALL level for debugging
- **Error Handling**: Implement retry logic and error catching in state machine
- **Input Validation**: Validate inputs at state machine entry point
- **X-Ray Tracing**: Enable for end-to-end workflow visibility

#### AWS KMS
- **Customer-Managed Keys**: Use customer-managed keys for sensitive data
- **Key Rotation**: Enable automatic key rotation (annual)
- **Key Policies**: Use least-privilege policies, avoid `kms:*` wildcard
- **Resource Scoping**: Scope key policies to specific resources (no `Resource: '*'`)
- **Service Principals**: Grant access to specific AWS services (CloudWatch, Lambda, SNS)
- **Key Deletion**: Use 7-30 day waiting period for key deletion

#### Amazon Bedrock
- **Model Access**: Request access to specific models in AWS Console
- **IAM Permissions**: Scope `bedrock:InvokeModel` to specific model ARNs
- **Evaluation Jobs**: Use service role with least-privilege S3 access
- **Data Residency**: Bedrock processes data in the region where job is created
- **Logging**: Enable CloudWatch Logs for evaluation job execution

#### Amazon CloudWatch
- **Log Encryption**: Encrypt log groups with KMS
- **Log Retention**: Set appropriate retention periods (this solution uses 30 days)
- **Alarms**: Create alarms for critical metrics (errors, failures)
- **SNS Integration**: Send alarm notifications to SNS topics
- **Metric Filters**: Create custom metrics from log patterns

#### Amazon SNS
- **Topic Encryption**: Encrypt topics with KMS
- **Access Control**: Use topic policies to control who can publish/subscribe
- **Subscription Confirmation**: Require confirmation for email subscriptions
- **Dead Letter Queue**: Configure DLQ for failed message delivery (if needed)

### Shared Responsibility Model

#### AWS Responsibilities
- Physical security of data centers
- Hardware and network infrastructure
- Managed service security (Bedrock, Lambda, S3, etc.)
- Service availability and redundancy
- Hypervisor and host OS security

#### Customer Responsibilities (You)
- IAM user and role management
- KMS key management and rotation
- S3 bucket policies and encryption
- Lambda function code security
- Application-level access control
- Data classification and handling
- Monitoring and incident response
- Compliance with regulations

### Risk Considerations

#### Identified Risks
1. **Third-Party LLM Dependency**: Forge webhook availability impacts evaluation workflow
   - Mitigation: Retry logic with exponential backoff, CloudWatch alarms
2. **Cost Overruns**: Bedrock evaluation costs can scale with usage
   - Mitigation: Lambda concurrency limits, lifecycle policies, monitoring
3. **Data Exposure**: Prompts and responses contain potentially sensitive information
   - Mitigation: Encryption at rest/transit, access logging, least-privilege IAM
4. **Service Quotas**: AWS service limits may impact scale
   - Mitigation: Monitor quotas, request increases proactively

#### Accepted Risks
1. **No VPC Isolation**: Lambda uses public AWS endpoints
   - Justification: No private resources accessed, reduces complexity and cost
2. **No Multi-Region Replication**: Single-region deployment
   - Justification: Evaluation workloads are not mission-critical
3. **No DLQ for Lambda**: Synchronous invocation from Step Function
   - Justification: Step Function handles retries and error states

## Key Features

- **Automated Evaluation** - Step Function orchestrates the entire workflow
- **BYOIR Format** - Generates datasets compatible with Bedrock Evaluations
- **Modular Architecture** - Pluggable adapter pattern for different LLM integrations
- **Error Handling** - Retry logic and graceful failure handling
- **Cost Optimized** - Simplified architecture reduces AWS costs
- **Monitoring** - CloudWatch logs and alarms for all components

## AWS Resources Created

- **S3 Buckets** (2) - Prompts and datasets
- **Lambda Function** (1) - Evaluation processing
- **Step Function** (1) - Workflow orchestration
- **IAM Roles** (3) - Lambda, Step Function, Bedrock
- **CloudWatch Alarms** (2) - Error monitoring

## Monitoring

```bash
# Watch Lambda logs
aws logs tail /aws/lambda/bedrock-eval-lambda-dev --follow

# Watch Step Function logs
aws logs tail /aws/stepfunctions/BedrockEvaluationWorkflow-dev --follow
```

## Cleanup

```bash
cd infrastructure

# Empty S3 buckets
PROMPTS_BUCKET=$(aws cloudformation describe-stacks \
  --stack-name bedrock-evaluations-dev \
  --query 'Stacks[0].Outputs[?OutputKey==`PromptsBucketName`].OutputValue' \
  --output text)

DATASETS_BUCKET=$(aws cloudformation describe-stacks \
  --stack-name bedrock-evaluations-dev \
  --query 'Stacks[0].Outputs[?OutputKey==`DatasetBucketName`].OutputValue' \
  --output text)

aws s3 rm s3://${PROMPTS_BUCKET} --recursive
aws s3 rm s3://${DATASETS_BUCKET} --recursive

# Delete stack
aws cloudformation delete-stack --stack-name bedrock-evaluations-dev
```

## Support

For issues or questions:
1. Check CloudWatch logs for errors
2. Review the [Deployment Guide](infrastructure/DEPLOYMENT_GUIDE.md)
3. Verify AWS service quotas
4. Check IAM permissions

## License

© 2026 Amazon Web Services, Inc. or its affiliates. All Rights Reserved.

Licensed under the MIT License. See the [LICENSE](LICENSE) file for details.
