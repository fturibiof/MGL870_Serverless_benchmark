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
  description = "Memory allocated to each Lambda function in MB. Adjust to profile different cost/performance trade-offs."
  type        = number
  default     = 256
}
