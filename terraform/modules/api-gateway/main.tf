# -----------------------------------------------------------------------------
# Module: api-gateway
#
# Provisions an HTTP API (API Gateway v2) with Lambda proxy integration.
# HTTP APIs are significantly cheaper and lower-latency than REST APIs (v1),
# making them the right default for benchmarking.
#
# If REST API features (request validation, usage plans, API keys) become
# needed, set var.api_type = "REST" and wire in a separate REST API resource
# block — the output contract stays identical.
# -----------------------------------------------------------------------------

# --------------- HTTP API ---------------------------------------------------

resource "aws_apigatewayv2_api" "this" {
  name          = var.api_name
  description   = var.description
  protocol_type = "HTTP"

  # CORS pre-configured for front-end / load-testing clients
  cors_configuration {
    allow_origins = var.cors_allow_origins
    allow_methods = ["GET", "POST", "OPTIONS"]
    allow_headers = ["Content-Type", "Authorization", "X-Request-ID"]
    max_age       = 300
  }

  tags = var.tags
}

# --------------- Default stage (auto-deploy) --------------------------------

resource "aws_apigatewayv2_stage" "default" {
  api_id      = aws_apigatewayv2_api.this.id
  name        = var.stage_name
  auto_deploy = true

  access_log_settings {
    destination_arn = aws_cloudwatch_log_group.access_logs.arn
  }

  default_route_settings {
    throttling_burst_limit = var.throttling_burst_limit
    throttling_rate_limit  = var.throttling_rate_limit
    # Detailed metrics are useful during benchmark runs
    detailed_metrics_enabled = true
    logging_level            = "INFO"
  }

  tags = var.tags
}

# --------------- Access log group ------------------------------------------

resource "aws_cloudwatch_log_group" "access_logs" {
  name              = "/aws/apigateway/${var.api_name}"
  retention_in_days = var.log_retention_days

  tags = var.tags
}

# --------------- Lambda integration -----------------------------------------

resource "aws_apigatewayv2_integration" "lambda" {
  api_id             = aws_apigatewayv2_api.this.id
  integration_type   = "AWS_PROXY"
  integration_uri    = var.lambda_invoke_arn
  integration_method = "POST"
  # Payload format 2.0 is the modern, lower-overhead format
  payload_format_version = "2.0"
}

# --------------- Routes -----------------------------------------------------
# Routes are defined as a map so callers can add endpoints without forking
# the module (e.g. POST /orders, GET /orders/{id}).

resource "aws_apigatewayv2_route" "routes" {
  for_each = var.routes

  api_id    = aws_apigatewayv2_api.this.id
  route_key = each.key # e.g. "POST /orders"
  target    = "integrations/${aws_apigatewayv2_integration.lambda.id}"
}

# --------------- Lambda invoke permission -----------------------------------

resource "aws_lambda_permission" "apigw" {
  statement_id  = "AllowAPIGatewayInvoke-${var.api_name}"
  action        = "lambda:InvokeFunction"
  function_name = var.lambda_function_name
  qualifier     = var.lambda_alias
  principal     = "apigateway.amazonaws.com"
  source_arn    = "${aws_apigatewayv2_api.this.execution_arn}/*/*"
}
