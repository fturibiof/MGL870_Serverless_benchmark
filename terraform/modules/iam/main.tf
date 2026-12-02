# -----------------------------------------------------------------------------
# Module: iam
#
# Creates a per-function IAM execution role with exactly the permissions the
# Lambda needs and nothing more (least-privilege).
# -----------------------------------------------------------------------------

# --------------- Execution role ----------------------------------------------

data "aws_iam_policy_document" "lambda_assume_role" {
  statement {
    sid     = "AllowLambdaAssumeRole"
    effect  = "Allow"
    actions = ["sts:AssumeRole"]

    principals {
      type        = "Service"
      identifiers = ["lambda.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "lambda_exec" {
  name               = "${var.function_name}-exec-role"
  assume_role_policy = data.aws_iam_policy_document.lambda_assume_role.json

  tags = var.tags
}

# --------------- Basic execution (CloudWatch Logs) --------------------------

resource "aws_iam_role_policy_attachment" "basic_execution" {
  role       = aws_iam_role.lambda_exec.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"
}

# --------------- DynamoDB access --------------------------------------------

data "aws_iam_policy_document" "dynamodb" {
  count = length(var.dynamodb_table_arns) > 0 ? 1 : 0

  statement {
    sid    = "DynamoDBAccess"
    effect = "Allow"

    actions = [
      "dynamodb:PutItem",
      "dynamodb:GetItem",
      "dynamodb:UpdateItem",
      "dynamodb:DeleteItem",
      "dynamodb:Query",
      "dynamodb:Scan",
    ]

    resources = var.dynamodb_table_arns
  }
}

resource "aws_iam_role_policy" "dynamodb" {
  count  = length(var.dynamodb_table_arns) > 0 ? 1 : 0
  name   = "${var.function_name}-dynamodb-policy"
  role   = aws_iam_role.lambda_exec.id
  policy = data.aws_iam_policy_document.dynamodb[0].json
}

# --------------- SQS publish access -----------------------------------------

data "aws_iam_policy_document" "sqs_send" {
  count = length(var.sqs_queue_arns) > 0 ? 1 : 0

  statement {
    sid    = "SQSSendMessage"
    effect = "Allow"
    actions = [
      "sqs:SendMessage",
      "sqs:GetQueueAttributes",
    ]
    resources = var.sqs_queue_arns
  }
}

resource "aws_iam_role_policy" "sqs_send" {
  count  = length(var.sqs_queue_arns) > 0 ? 1 : 0
  name   = "${var.function_name}-sqs-send-policy"
  role   = aws_iam_role.lambda_exec.id
  policy = data.aws_iam_policy_document.sqs_send[0].json
}

# --------------- Lambda invoke access (for Lambda-to-Lambda calls) ----------

data "aws_iam_policy_document" "lambda_invoke" {
  count = length(var.lambda_invoke_arns) > 0 ? 1 : 0

  statement {
    sid    = "LambdaInvoke"
    effect = "Allow"
    actions = ["lambda:InvokeFunction"]
    resources = var.lambda_invoke_arns
  }
}

resource "aws_iam_role_policy" "lambda_invoke" {
  count  = length(var.lambda_invoke_arns) > 0 ? 1 : 0
  name   = "${var.function_name}-lambda-invoke-policy"
  role   = aws_iam_role.lambda_exec.id
  policy = data.aws_iam_policy_document.lambda_invoke[0].json
}

data "aws_iam_policy_document" "sqs_consume" {
  count = length(var.sqs_consume_queue_arns) > 0 ? 1 : 0

  statement {
    sid    = "SQSReceiveMessage"
    effect = "Allow"
    actions = [
      "sqs:ReceiveMessage",
      "sqs:DeleteMessage",
      "sqs:GetQueueAttributes",
      "sqs:ChangeMessageVisibility",
    ]
    resources = var.sqs_consume_queue_arns
  }
}

resource "aws_iam_role_policy" "sqs_receive" {
  count  = length(var.sqs_consume_queue_arns) > 0 ? 1 : 0
  name   = "${var.function_name}-sqs-receive-policy"
  role   = aws_iam_role.lambda_exec.id
  policy = data.aws_iam_policy_document.sqs_receive[0].json
}
