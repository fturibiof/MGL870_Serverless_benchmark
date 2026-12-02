variable "api_name" {
  description = "Name of the HTTP API."
  type        = string
}

variable "description" {
  description = "Human-readable description of the API."
  type        = string
  default     = ""
}

variable "stage_name" {
  description = "Name of the API Gateway stage (e.g. dev, prod, v1)."
  type        = string
  default     = "$default"
}

variable "lambda_invoke_arn" {
  description = "Invoke ARN of the Lambda alias to forward requests to."
  type        = string
}

variable "lambda_function_name" {
  description = "Name of the Lambda function (needed to grant invoke permission)."
  type        = string
}

variable "lambda_alias" {
  description = "Lambda alias qualifier to grant invoke permission on. Defaults to 'live'."
  type        = string
  default     = "live"
}

variable "routes" {
  description = "Map of route keys to dummy values. Route key format: 'METHOD /path' (e.g. 'POST /orders'). The value is ignored; only the key is used."
  type        = map(string)
  default = {
    "POST /orders"      = ""
    "GET /orders/{id}"  = ""
  }
}

variable "cors_allow_origins" {
  description = "List of origins allowed via CORS."
  type        = list(string)
  default     = ["*"]
}

variable "throttling_burst_limit" {
  description = "API Gateway burst limit (requests per second burst)."
  type        = number
  default     = 500
}

variable "throttling_rate_limit" {
  description = "API Gateway steady-state rate limit (requests per second)."
  type        = number
  default     = 100
}

variable "log_retention_days" {
  description = "CloudWatch access-log retention in days."
  type        = number
  default     = 14
}

variable "tags" {
  description = "Tags applied to all resources in this module."
  type        = map(string)
  default     = {}
}
