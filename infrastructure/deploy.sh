#!/bin/bash

# © 2026 Amazon Web Services, Inc. or its affiliates. All Rights Reserved.
# Licensed under the MIT License. See LICENSE file in the project root.

# Bedrock Evaluations Integration - Deployment Script
# This script automates the deployment of infrastructure and Lambda code

set -e  # Exit on error

# Color codes for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Function to print colored output
print_info() {
    echo -e "${GREEN}[INFO]${NC} $1"
}

print_warning() {
    echo -e "${YELLOW}[WARN]${NC} $1"
}

print_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

# Function to check if required tools are installed
check_prerequisites() {
    print_info "Checking prerequisites..."
    
    if ! command -v aws &> /dev/null; then
        print_error "AWS CLI is not installed. Please install it first."
        exit 1
    fi
    
    if ! command -v jq &> /dev/null; then
        print_warning "jq is not installed. Some features may not work."
    fi
    
    # Check AWS credentials
    if ! aws sts get-caller-identity &> /dev/null; then
        print_error "AWS credentials are not configured. Run 'aws configure' first."
        exit 1
    fi
    
    print_info "Prerequisites check passed!"
}

# Function to deploy CloudFormation stack
deploy_cloudformation() {
    local stack_name=$1
    local forge_url=$2
    local environment=$3
    local judge_model=$4
    
    print_info "Deploying CloudFormation stack: ${stack_name}"
    
    # Validate template
    print_info "Validating CloudFormation template..."
    aws cloudformation validate-template \
        --template-body file://evaluation.template.yaml > /dev/null
    
    # Check if stack exists
    if aws cloudformation describe-stacks --stack-name ${stack_name} &> /dev/null; then
        print_info "Stack exists. Updating..."
        aws cloudformation update-stack \
            --stack-name ${stack_name} \
            --template-body file://evaluation.template.yaml \
            --parameters \
                ParameterKey=ForgeWebtriggerUrl,ParameterValue=${forge_url} \
                ParameterKey=Environment,ParameterValue=${environment} \
                ParameterKey=JudgeModelId,ParameterValue=${judge_model} \
            --capabilities CAPABILITY_NAMED_IAM
        
        print_info "Waiting for stack update to complete..."
        aws cloudformation wait stack-update-complete --stack-name ${stack_name}
    else
        print_info "Creating new stack..."
        aws cloudformation create-stack \
            --stack-name ${stack_name} \
            --template-body file://evaluation.template.yaml \
            --parameters \
                ParameterKey=ForgeWebtriggerUrl,ParameterValue=${forge_url} \
                ParameterKey=Environment,ParameterValue=${environment} \
                ParameterKey=JudgeModelId,ParameterValue=${judge_model} \
            --capabilities CAPABILITY_NAMED_IAM
        
        print_info "Waiting for stack creation to complete..."
        aws cloudformation wait stack-create-complete --stack-name ${stack_name}
    fi
    
    print_info "CloudFormation stack deployed successfully!"
}

# Function to package and deploy Lambda code
deploy_lambda_code() {
    local stack_name=$1
    
    print_info "Packaging Lambda code..."
    
    # Navigate to lambda directory
    cd ../lambda
    
    # Install production dependencies
    print_info "Installing Lambda dependencies..."
    npm install --production
    
    # Create deployment package
    print_info "Creating deployment package..."
    zip -r lambda-package.zip src/ node_modules/ package.json > /dev/null
    
    # Get Lambda function name from CloudFormation outputs
    print_info "Getting Lambda function name from stack outputs..."
    
    LAMBDA_FUNCTION=$(aws cloudformation describe-stacks \
        --stack-name ${stack_name} \
        --query 'Stacks[0].Outputs[?OutputKey==`EvaluationLambdaArn`].OutputValue' \
        --output text | awk -F: '{print $NF}')
    
    # Update Lambda function
    print_info "Updating Lambda function: ${LAMBDA_FUNCTION}"
    aws lambda update-function-code \
        --function-name ${LAMBDA_FUNCTION} \
        --zip-file fileb://lambda-package.zip > /dev/null
    
    # Clean up
    rm lambda-package.zip
    
    # Return to infrastructure directory
    cd ../infrastructure
    
    print_info "Lambda code deployed successfully!"
}

# Function to upload sample prompts
upload_sample_prompts() {
    local stack_name=$1
    
    print_info "Uploading sample prompts..."
    
    # Get prompts bucket name
    PROMPTS_BUCKET=$(aws cloudformation describe-stacks \
        --stack-name ${stack_name} \
        --query 'Stacks[0].Outputs[?OutputKey==`PromptsBucketName`].OutputValue' \
        --output text)
    
    # Create sample prompts file if it doesn't exist
    if [ ! -f "sample-prompts.json" ]; then
        print_info "Creating sample prompts file..."
        cat > sample-prompts.json << 'EOF'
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
EOF
    fi
    
    # Upload to S3
    aws s3 cp sample-prompts.json s3://${PROMPTS_BUCKET}/prompts/standard-prompts.json
    
    print_info "Sample prompts uploaded to s3://${PROMPTS_BUCKET}/prompts/standard-prompts.json"
}

# Function to display stack outputs
display_outputs() {
    local stack_name=$1
    
    print_info "Stack outputs:"
    aws cloudformation describe-stacks \
        --stack-name ${stack_name} \
        --query 'Stacks[0].Outputs[*].[OutputKey,OutputValue]' \
        --output table
}

# Function to test the deployment
test_deployment() {
    local stack_name=$1
    
    print_info "Testing deployment..."
    
    # Get state machine ARN
    STATE_MACHINE_ARN=$(aws cloudformation describe-stacks \
        --stack-name ${stack_name} \
        --query 'Stacks[0].Outputs[?OutputKey==`StateMachineArn`].OutputValue' \
        --output text)
    
    print_info "Starting test execution of Step Function..."
    
    EXECUTION_ARN=$(aws stepfunctions start-execution \
        --state-machine-arn ${STATE_MACHINE_ARN} \
        --input '{}' \
        --query 'executionArn' \
        --output text)
    
    print_info "Execution started: ${EXECUTION_ARN}"
    print_info "Monitor execution with: aws stepfunctions describe-execution --execution-arn ${EXECUTION_ARN}"
}

# Main deployment function
main() {
    print_info "=== Bedrock Evaluations Integration Deployment ==="
    
    # Parse command line arguments
    STACK_NAME=${1:-bedrock-evaluations-dev}
    FORGE_URL=${2}
    ENVIRONMENT=${3:-dev}
    JUDGE_MODEL=${4:-arn:aws:bedrock:us-east-1::foundation-model/anthropic.claude-3-5-sonnet-20240620-v1:0}
    
    # Validate required parameters
    if [ -z "$FORGE_URL" ]; then
        print_error "Usage: $0 <stack-name> <forge-webtrigger-url> [environment] [judge-model-id]"
        print_error "Example: $0 bedrock-evaluations-dev https://your-app.atlassian.net/... dev"
        exit 1
    fi
    
    # Check prerequisites
    check_prerequisites
    
    # Deploy infrastructure
    deploy_cloudformation ${STACK_NAME} ${FORGE_URL} ${ENVIRONMENT} ${JUDGE_MODEL}
    
    # Deploy Lambda code
    deploy_lambda_code ${STACK_NAME}
    
    # Upload sample prompts
    upload_sample_prompts ${STACK_NAME}
    
    # Display outputs
    display_outputs ${STACK_NAME}
    
    # Ask if user wants to test
    read -p "Do you want to run a test execution? (y/n) " -n 1 -r
    echo
    if [[ $REPLY =~ ^[Yy]$ ]]; then
        test_deployment ${STACK_NAME}
    fi
    
    print_info "=== Deployment Complete ==="
    print_info "Next steps:"
    print_info "1. Monitor CloudWatch logs: aws logs tail /aws/stepfunctions/BedrockEvaluationWorkflow-${ENVIRONMENT} --follow"
    print_info "2. View Step Function executions in AWS Console"
    print_info "3. Check S3 bucket for generated datasets"
}

# Run main function
main "$@"
