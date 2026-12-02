# -----------------------------------------------------------------------------
# Module: sqs
#
# Provisions an SQS queue for domain events (order-created, etc.) plus an
# optional dead-letter queue (DLQ) for messages that fail processing.
#
# The queue is created with long-polling and server-side encryption enabled
# by default.
# -----------------------------------------------------------------------------

locals {
  # Give the DLQ a deterministic name derived from the main queue
  dlq_name = "${var.queue_name}-dlq"
}

# --------------- Dead-letter queue ------------------------------------------

resource "aws_sqs_queue" "dlq" {
  count = var.enable_dlq ? 1 : 0

  name                       = local.dlq_name
  message_retention_seconds  = var.dlq_retention_seconds
  kms_master_key_id          = var.kms_key_id != "" ? var.kms_key_id : null

  tags = merge(var.tags, { Role = "dlq" })
}

# --------------- Main queue -------------------------------------------------

resource "aws_sqs_queue" "main" {
  name                       = var.queue_name
  visibility_timeout_seconds = var.visibility_timeout_seconds
  message_retention_seconds  = var.message_retention_seconds
  receive_wait_time_seconds  = 20 # long-polling always on

  kms_master_key_id = var.kms_key_id != "" ? var.kms_key_id : null

  dynamic "redrive_policy" {
    for_each = var.enable_dlq ? [1] : []
    content {
      deadLetterTargetArn = aws_sqs_queue.dlq[0].arn
      maxReceiveCount     = var.max_receive_count
    }
  }

  tags = merge(var.tags, { Role = "main" })
}

# --------------- Queue policy (allow Lambda to send) ------------------------
# The actual IAM permission is managed in the iam module; this resource-based
# policy is kept minimal (identity-based policy is sufficient for same-account
# scenarios). Remove the block below if cross-account access is not needed.

resource "aws_sqs_queue_policy" "main" {
  count     = var.enable_resource_policy ? 1 : 0
  queue_url = aws_sqs_queue.main.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid       = "AllowSameAccountSend"
        Effect    = "Allow"
        Principal = { AWS = var.allowed_principal_arns }
        Action    = ["sqs:SendMessage"]
        Resource  = aws_sqs_queue.main.arn
      }
    ]
  })
}
