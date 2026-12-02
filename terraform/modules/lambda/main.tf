# -----------------------------------------------------------------------------
# Module: lambda
#
# Provisions a Lambda function, its CloudWatch log group, and an optional
# provisioned-concurrency alias.
#
# The module is intentionally thin: it owns the function resource itself and
# delegates IAM to the `iam` module and API Gateway wiring to the
# `api-gateway` module.
# -----------------------------------------------------------------------------

locals {
  # Alias name used for provisioned concurrency and live traffic
  alias_name = "live"
}

# --------------- CloudWatch log group (explicit so retention is managed) ----

resource "aws_cloudwatch_log_group" "function" {
  name              = "/aws/lambda/${var.function_name}"
  retention_in_days = var.log_retention_days

  tags = var.tags
}

# --------------- Lambda function --------------------------------------------

resource "aws_lambda_function" "this" {
  function_name = var.function_name
  description   = var.description
  role          = var.execution_role_arn

  # Deployment package — path to a ZIP produced by the build pipeline.
  filename         = var.artifact_path
  source_code_hash = filebase64sha256(var.artifact_path)

  handler = var.handler
  runtime = var.runtime

  memory_size = var.memory_size
  timeout     = var.timeout

  # Environment variables injected at runtime (no secrets here — use SSM/Secrets Manager)
  environment {
    variables = var.environment_variables
  }

  # X-Ray active tracing for latency profiling (benchmark-useful)
  tracing_config {
    mode = var.xray_tracing_mode
  }

  # Architectures: x86_64 (default) or arm64 (Graviton2, ~20 % cheaper)
  architectures = [var.architecture]

  depends_on = [aws_cloudwatch_log_group.function]

  tags = var.tags
}

# --------------- Published version (required for provisioned concurrency) ---

resource "aws_lambda_alias" "live" {
  name             = local.alias_name
  function_name    = aws_lambda_function.this.function_name
  function_version = aws_lambda_function.this.version
}

# --------------- Provisioned concurrency (optional, prod only) --------------

resource "aws_lambda_provisioned_concurrency_config" "this" {
  count = var.provisioned_concurrency > 0 ? 1 : 0

  function_name                  = aws_lambda_function.this.function_name
  qualifier                      = aws_lambda_alias.live.name
  provisioned_concurrent_executions = var.provisioned_concurrency
}
