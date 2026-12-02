variable "function_name" {
  description = "Unique name for the Lambda function."
  type        = string
}

variable "description" {
  description = "Human-readable description of the function."
  type        = string
  default     = ""
}

variable "execution_role_arn" {
  description = "ARN of the IAM role the function assumes at runtime. Managed by the `iam` module."
  type        = string
}

variable "artifact_path" {
  description = "Local path to the deployment ZIP file produced by the build pipeline."
  type        = string
}

variable "handler" {
  description = "Function entry point in the form file.exportedFunction (e.g. handler.createOrder)."
  type        = string
  default     = "handler.handler"
}

variable "runtime" {
  description = "Lambda runtime identifier. Defaults to Node.js 22."
  type        = string
  default     = "nodejs22.x"
}

variable "memory_size" {
  description = "Amount of memory (MB) allocated to the function. Higher values also increase vCPU share."
  type        = number
  default     = 256
}

variable "timeout" {
  description = "Function timeout in seconds (max 900)."
  type        = number
  default     = 10
}

variable "environment_variables" {
  description = "Map of environment variables injected into the function at runtime."
  type        = map(string)
  default     = {}
}

variable "xray_tracing_mode" {
  description = "X-Ray tracing mode. PassThrough disables active tracing; Active enables it."
  type        = string
  default     = "Active"

  validation {
    condition     = contains(["PassThrough", "Active"], var.xray_tracing_mode)
    error_message = "xray_tracing_mode must be PassThrough or Active."
  }
}

variable "architecture" {
  description = "Instruction set architecture. Use arm64 (Graviton2) for lower cost, x86_64 for maximum compatibility."
  type        = string
  default     = "x86_64"

  validation {
    condition     = contains(["x86_64", "arm64"], var.architecture)
    error_message = "architecture must be x86_64 or arm64."
  }
}

variable "log_retention_days" {
  description = "CloudWatch log retention period in days."
  type        = number
  default     = 14
}

variable "provisioned_concurrency" {
  description = "Number of provisioned concurrency units on the 'live' alias. Set to 0 to disable (dev/staging)."
  type        = number
  default     = 0
}

variable "tags" {
  description = "Tags applied to all resources in this module."
  type        = map(string)
  default     = {}
}
