variable "aws_region" {
  description = "AWS region to deploy into."
  type        = string
  default     = "us-east-1"
}

variable "project_name" {
  description = "Short name used to prefix all resource names."
  type        = string
  default     = "mgl870"
}

variable "lambda_memory_mb" {
  description = "Memory allocated to each Lambda function in MB."
  type        = number
  default     = 512
}

variable "provisioned_concurrency" {
  description = "Number of provisioned concurrency units on the 'live' alias. Set > 0 to eliminate cold starts in prod."
  type        = number
  default     = 2
}

variable "dynamodb_read_capacity" {
  description = "Provisioned read capacity units for the Orders table."
  type        = number
  default     = 10
}

variable "dynamodb_write_capacity" {
  description = "Provisioned write capacity units for the Orders table."
  type        = number
  default     = 10
}

variable "api_burst_limit" {
  description = "API Gateway burst limit (rps)."
  type        = number
  default     = 1000
}

variable "api_rate_limit" {
  description = "API Gateway steady-state rate limit (rps)."
  type        = number
  default     = 500
}

variable "alarm_sns_topic_arns" {
  description = "List of SNS topic ARNs to notify when a CloudWatch alarm fires (e.g. DLQ depth > 0)."
  type        = list(string)
  default     = []
}
