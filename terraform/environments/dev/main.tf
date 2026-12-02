# -----------------------------------------------------------------------------
# Environment: dev  (updated — adds inventory, payment tables and Lambdas)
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
    bucket         = "mgl870-tfstate-dev"
    key            = "serverless/terraform.tfstate"
    region         = "us-east-1"
    dynamodb_table = "mgl870-tfstate-lock"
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
  env    = "dev"
  prefix = "${var.project_name}-${local.env}"

  common_tags = {
    Project     = var.project_name
    Environment = local.env
    ManagedBy   = "terraform"
  }

  # ZIP artifacts produced by: cd packages/lambda-handlers && node build.mjs
  dist = "${path.module}/../../packages/lambda-handlers/dist"

  order_artifact     = "${local.dist}/order-handler.zip"
  inventory_artifact = "${local.dist}/inventory-handler.zip"
  payment_artifact   = "${local.dist}/payment-handler.zip"
}

# --------------- DynamoDB: Orders -------------------------------------------

module "dynamodb_orders" {
  source = "../../modules/dynamodb"

  table_name          = "${local.prefix}-orders"
  hash_key            = "id"
  enable_customer_gsi = true
  billing_mode        = "PAY_PER_REQUEST"
  enable_pitr         = false
  ttl_enabled         = true

  tags = local.common_tags
}

# --------------- DynamoDB: Inventory ----------------------------------------
# Simple table: PK = sku (String).  No GSI needed.

module "dynamodb_inventory" {
  source = "../../modules/dynamodb"

  table_name          = "${local.prefix}-inventory"
  hash_key            = "sku"
  enable_customer_gsi = false
  billing_mode        = "PAY_PER_REQUEST"
  enable_pitr         = false
  ttl_enabled         = false

  tags = local.common_tags
}

# --------------- DynamoDB: Payments -----------------------------------------
# PK = id (UUID).  GSI on orderId for lookup-by-order.

module "dynamodb_payments" {
  source = "../../modules/dynamodb"

  table_name          = "${local.prefix}-payments"
  hash_key            = "id"
  enable_customer_gsi = false
  billing_mode        = "PAY_PER_REQUEST"
  enable_pitr         = false
  ttl_enabled         = false

  tags = local.common_tags
}

# --------------- SQS: Order Events ------------------------------------------

module "sqs" {
  source = "../../modules/sqs"

  queue_name                 = "${local.prefix}-order-events"
  visibility_timeout_seconds = 30
  enable_dlq                 = true
  max_receive_count          = 3

  tags = local.common_tags
}

# ===========================================================================
# Payment Lambda  (invoked by Order Lambda, NOT via API Gateway)
# ===========================================================================

module "iam_payment" {
  source = "../../modules/iam"

  function_name       = "${local.prefix}-payment"
  dynamodb_table_arns = [module.dynamodb_payments.table_arn]

  tags = local.common_tags
}

module "lambda_payment" {
  source = "../../modules/lambda"

  function_name      = "${local.prefix}-payment"
  description        = "Simulates a payment gateway; invoked synchronously by order Lambda"
  execution_role_arn = module.iam_payment.role_arn
  artifact_path      = local.payment_artifact

  handler     = "payment-handler.handler"
  runtime     = "nodejs22.x"
  memory_size = var.lambda_memory_mb
  timeout     = 10

  environment_variables = {
    NODE_ENV              = local.env
    PAYMENTS_TABLE        = module.dynamodb_payments.table_name
    PAYMENT_DECLINE_RATE  = "0.05"
    PAYMENT_MIN_DELAY_MS  = "50"
    PAYMENT_MAX_DELAY_MS  = "150"
  }

  xray_tracing_mode       = "Active"
  architecture            = "x86_64"
  log_retention_days      = 7
  provisioned_concurrency = 0

  tags = local.common_tags
}

# ===========================================================================
# Inventory Lambda  (exposed via API Gateway)
# ===========================================================================

module "iam_inventory" {
  source = "../../modules/iam"

  function_name       = "${local.prefix}-inventory"
  dynamodb_table_arns = [module.dynamodb_inventory.table_arn]

  tags = local.common_tags
}

module "lambda_inventory" {
  source = "../../modules/lambda"

  function_name      = "${local.prefix}-inventory"
  description        = "Inventory CRUD — GET/POST /inventory"
  execution_role_arn = module.iam_inventory.role_arn
  artifact_path      = local.inventory_artifact

  handler     = "inventory-handler.handler"
  runtime     = "nodejs22.x"
  memory_size = var.lambda_memory_mb
  timeout     = 10

  environment_variables = {
    NODE_ENV        = local.env
    INVENTORY_TABLE = module.dynamodb_inventory.table_name
  }

  xray_tracing_mode       = "Active"
  architecture            = "x86_64"
  log_retention_days      = 7
  provisioned_concurrency = 0

  tags = local.common_tags
}

# ===========================================================================
# Order Lambda  (exposed via API Gateway; invokes Payment Lambda)
# ===========================================================================

module "iam_order" {
  source = "../../modules/iam"

  function_name = "${local.prefix}-order"

  # Needs read/write on orders AND inventory (for atomic reservation),
  # plus permission to invoke the Payment Lambda.
  dynamodb_table_arns = [
    module.dynamodb_orders.table_arn,
    module.dynamodb_inventory.table_arn,
  ]
  sqs_queue_arns     = [module.sqs.queue_arn]
  lambda_invoke_arns = [module.lambda_payment.function_arn]

  tags = local.common_tags
}

module "lambda_order" {
  source = "../../modules/lambda"

  function_name      = "${local.prefix}-order"
  description        = "POST /orders and GET /orders/{id} — orchestrates inventory + payment"
  execution_role_arn = module.iam_order.role_arn
  artifact_path      = local.order_artifact

  handler     = "order-handler.handler"
  runtime     = "nodejs22.x"
  memory_size = var.lambda_memory_mb
  timeout     = 15  # higher timeout: includes Lambda-to-Lambda invoke latency

  environment_variables = {
    NODE_ENV               = local.env
    ORDERS_TABLE           = module.dynamodb_orders.table_name
    INVENTORY_TABLE        = module.dynamodb_inventory.table_name
    ORDER_QUEUE_URL        = module.sqs.queue_url
    PAYMENT_FUNCTION_NAME  = module.lambda_payment.function_name
    LOG_LEVEL              = "debug"
  }

  xray_tracing_mode       = "Active"
  architecture            = "x86_64"
  log_retention_days      = 7
  provisioned_concurrency = 0

  tags = local.common_tags
}

# ===========================================================================
# API Gateway — single HTTP API, routes to both Order and Inventory Lambdas
# ===========================================================================

module "api_gateway" {
  source = "../../modules/api-gateway"

  api_name             = "${local.prefix}-api"
  description          = "MGL870 Serverless benchmark — dev HTTP API"
  stage_name           = local.env
  lambda_invoke_arn    = module.lambda_order.alias_invoke_arn
  lambda_function_name = module.lambda_order.function_name

  routes = {
    "POST /orders"          = ""
    "GET /orders/{id}"      = ""
  }

  throttling_burst_limit = 200
  throttling_rate_limit  = 50
  log_retention_days     = 7

  tags = local.common_tags
}

# Separate API Gateway integration for Inventory Lambda
# (API Gateway v2 supports multiple integrations per API)
resource "aws_apigatewayv2_integration" "inventory" {
  api_id             = module.api_gateway.api_id
  integration_type   = "AWS_PROXY"
  integration_uri    = module.lambda_inventory.alias_invoke_arn
  integration_method = "POST"
  payload_format_version = "2.0"
}

resource "aws_apigatewayv2_route" "inventory_list" {
  api_id    = module.api_gateway.api_id
  route_key = "GET /inventory"
  target    = "integrations/${aws_apigatewayv2_integration.inventory.id}"
}

resource "aws_apigatewayv2_route" "inventory_get" {
  api_id    = module.api_gateway.api_id
  route_key = "GET /inventory/{sku}"
  target    = "integrations/${aws_apigatewayv2_integration.inventory.id}"
}

resource "aws_apigatewayv2_route" "inventory_post" {
  api_id    = module.api_gateway.api_id
  route_key = "POST /inventory"
  target    = "integrations/${aws_apigatewayv2_integration.inventory.id}"
}

resource "aws_apigatewayv2_route" "inventory_seed" {
  api_id    = module.api_gateway.api_id
  route_key = "POST /inventory/seed"
  target    = "integrations/${aws_apigatewayv2_integration.inventory.id}"
}

resource "aws_lambda_permission" "apigw_inventory" {
  statement_id  = "AllowAPIGatewayInvokeInventory"
  action        = "lambda:InvokeFunction"
  function_name = module.lambda_inventory.function_name
  qualifier     = "live"
  principal     = "apigateway.amazonaws.com"
  source_arn    = "${module.api_gateway.execution_arn}/*/*"
}
