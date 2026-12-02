# -----------------------------------------------------------------------------
# Environment: prod
#
# Production-grade configuration:
#   - DynamoDB: PROVISIONED capacity + PITR enabled
#   - Lambda: provisioned concurrency (eliminates cold starts)
#   - SQS DLQ: enabled + CloudWatch alarm
#   - ARM64 (Graviton2) for ~20 % cost reduction
# -----------------------------------------------------------------------------

terraform {
  required_version = ">= 1.6.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
  }

  backend "s3" {
    bucket         = "mgl870-tfstate-prod"          # <-- change this
    key            = "serverless/terraform.tfstate"
    region         = "us-east-1"                    # <-- change this
    dynamodb_table = "mgl870-tfstate-lock"          # <-- change this
    encrypt        = true
  }
}

provider "aws" {
  region = var.aws_region

  default_tags {
    tags = local.common_tags
  }
}

locals {
  env    = "prod"
  prefix = "${var.project_name}-${local.env}"

  common_tags = {
    Project     = var.project_name
    Environment = local.env
    ManagedBy   = "terraform"
  }

  artifact_path = "${path.module}/../../dist/app-serverless.zip"
}

# --------------- DynamoDB ---------------------------------------------------

module "dynamodb" {
  source = "../../modules/dynamodb"

  table_name     = "${local.prefix}-orders"
  billing_mode   = "PROVISIONED"
  read_capacity  = var.dynamodb_read_capacity
  write_capacity = var.dynamodb_write_capacity
  enable_pitr    = true
  ttl_enabled    = false

  tags = local.common_tags
}

# --------------- SQS --------------------------------------------------------

module "sqs" {
  source = "../../modules/sqs"

  queue_name                 = "${local.prefix}-order-events"
  visibility_timeout_seconds = 30
  enable_dlq                 = true
  max_receive_count          = 3
  dlq_retention_seconds      = 1209600  # 14 days

  tags = local.common_tags
}

# --------------- CloudWatch alarm: DLQ depth --------------------------------

resource "aws_cloudwatch_metric_alarm" "dlq_depth" {
  alarm_name          = "${local.prefix}-order-dlq-depth"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 1
  metric_name         = "ApproximateNumberOfMessagesVisible"
  namespace           = "AWS/SQS"
  period              = 60
  statistic           = "Sum"
  threshold           = 0
  alarm_description   = "Messages are landing in the order-events DLQ — investigate immediately."
  treat_missing_data  = "notBreaching"

  dimensions = {
    QueueName = "${local.prefix}-order-events-dlq"
  }

  alarm_actions = var.alarm_sns_topic_arns
  ok_actions    = var.alarm_sns_topic_arns

  tags = local.common_tags
}

# --------------- IAM (Create Order Lambda) ----------------------------------

module "iam_create_order" {
  source = "../../modules/iam"

  function_name       = "${local.prefix}-create-order"
  dynamodb_table_arns = [module.dynamodb.table_arn]
  sqs_queue_arns      = [module.sqs.queue_arn]

  tags = local.common_tags
}

# --------------- Lambda (Create Order) --------------------------------------

module "lambda_create_order" {
  source = "../../modules/lambda"

  function_name      = "${local.prefix}-create-order"
  description        = "Handles POST /orders — Create Order use case (prod)"
  execution_role_arn = module.iam_create_order.role_arn
  artifact_path      = local.artifact_path

  handler     = "handler.createOrder"
  runtime     = "nodejs22.x"
  memory_size = var.lambda_memory_mb
  timeout     = 10

  environment_variables = {
    NODE_ENV        = local.env
    ORDERS_TABLE    = module.dynamodb.table_name
    ORDER_QUEUE_URL = module.sqs.queue_url
    LOG_LEVEL       = "info"
  }

  xray_tracing_mode       = "Active"
  architecture            = "arm64"                     # Graviton2
  log_retention_days      = 30
  provisioned_concurrency = var.provisioned_concurrency  # eliminates cold starts

  tags = local.common_tags
}

# --------------- API Gateway ------------------------------------------------

module "api_gateway" {
  source = "../../modules/api-gateway"

  api_name             = "${local.prefix}-api"
  description          = "MGL870 Serverless benchmark — prod HTTP API"
  stage_name           = local.env
  lambda_invoke_arn    = module.lambda_create_order.alias_invoke_arn
  lambda_function_name = module.lambda_create_order.function_name

  routes = {
    "POST /orders"     = ""
    "GET /orders/{id}" = ""
  }

  throttling_burst_limit = var.api_burst_limit
  throttling_rate_limit  = var.api_rate_limit
  log_retention_days     = 30

  tags = local.common_tags
}
