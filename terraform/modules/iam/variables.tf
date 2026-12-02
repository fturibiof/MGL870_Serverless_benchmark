variable "function_name" {
  description = "Name of the Lambda function this role is created for. Used to namespace the role and policy names."
  type        = string
}

variable "dynamodb_table_arns" {
  description = "List of DynamoDB table ARNs the function is allowed to read/write. Pass an empty list to skip."
  type        = list(string)
  default     = []
}

variable "sqs_queue_arns" {
  description = "List of SQS queue ARNs the function is allowed to send messages to. Pass an empty list to skip."
  type        = list(string)
  default     = []
}

variable "sqs_consume_queue_arns" {
  description = "List of SQS queue ARNs the function is allowed to consume (receive + delete) messages from. Pass an empty list to skip."
  type        = list(string)
  default     = []
}

variable "lambda_invoke_arns" {
  description = "List of Lambda function ARNs this role is allowed to invoke synchronously. Pass an empty list to skip."
  type        = list(string)
  default     = []
}

variable "tags" {
  description = "Tags applied to the IAM role."
  type        = map(string)
  default     = {}
}
