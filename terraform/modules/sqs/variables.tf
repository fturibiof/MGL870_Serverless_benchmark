variable "queue_name" {
  description = "Name of the SQS queue."
  type        = string
}

variable "visibility_timeout_seconds" {
  description = "How long (in seconds) a message is invisible after being received. Should be >= your Lambda timeout."
  type        = number
  default     = 30
}

variable "message_retention_seconds" {
  description = "How long SQS retains a message (seconds). Default: 4 days."
  type        = number
  default     = 345600
}

variable "enable_dlq" {
  description = "Whether to create a Dead-Letter Queue for failed messages."
  type        = bool
  default     = true
}

variable "dlq_retention_seconds" {
  description = "How long the DLQ retains messages (seconds). Default: 14 days."
  type        = number
  default     = 1209600
}

variable "max_receive_count" {
  description = "Number of times a consumer can receive a message before it is sent to the DLQ."
  type        = number
  default     = 3
}

variable "kms_key_id" {
  description = "KMS key ID or alias for server-side encryption. Leave empty to use SQS-managed encryption (SSE-SQS)."
  type        = string
  default     = ""
}

variable "enable_resource_policy" {
  description = "Whether to attach a resource-based policy to the queue (needed for cross-account access)."
  type        = bool
  default     = false
}

variable "allowed_principal_arns" {
  description = "List of IAM principal ARNs allowed to SendMessage via the resource-based policy. Only used when enable_resource_policy = true."
  type        = list(string)
  default     = []
}

variable "tags" {
  description = "Tags applied to all resources in this module."
  type        = map(string)
  default     = {}
}
