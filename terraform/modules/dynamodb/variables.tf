variable "table_name" {
  description = "Name of the DynamoDB table."
  type        = string
}

variable "hash_key" {
  description = "Name of the partition key attribute (always type String)."
  type        = string
  default     = "id"
}

variable "enable_customer_gsi" {
  description = "When true, adds the CustomerOrdersIndex GSI (customerId+createdAt). Enable for the Orders table; disable for Inventory and Payments."
  type        = bool
  default     = false
}

variable "billing_mode" {
  description = "DynamoDB billing mode. Use PAY_PER_REQUEST for dev/benchmarking on-demand workloads and PROVISIONED for predictable production throughput."
  type        = string
  default     = "PAY_PER_REQUEST"

  validation {
    condition     = contains(["PAY_PER_REQUEST", "PROVISIONED"], var.billing_mode)
    error_message = "billing_mode must be either PAY_PER_REQUEST or PROVISIONED."
  }
}

variable "read_capacity" {
  description = "Provisioned read capacity units. Only used when billing_mode = PROVISIONED."
  type        = number
  default     = 5
}

variable "write_capacity" {
  description = "Provisioned write capacity units. Only used when billing_mode = PROVISIONED."
  type        = number
  default     = 5
}

variable "gsi_read_capacity" {
  description = "Provisioned read capacity for the CustomerOrdersIndex GSI. Only used when billing_mode = PROVISIONED."
  type        = number
  default     = 5
}

variable "gsi_write_capacity" {
  description = "Provisioned write capacity for the CustomerOrdersIndex GSI. Only used when billing_mode = PROVISIONED."
  type        = number
  default     = 5
}

variable "enable_pitr" {
  description = "Enable Point-In-Time Recovery (PITR). Recommended for production environments."
  type        = bool
  default     = false
}

variable "ttl_enabled" {
  description = "Enable TTL on the table (useful for auto-expiring benchmark data)."
  type        = bool
  default     = false
}

variable "ttl_attribute" {
  description = "Name of the TTL attribute. Only used when ttl_enabled = true."
  type        = string
  default     = "expiresAt"
}

variable "tags" {
  description = "Tags applied to all resources in this module."
  type        = map(string)
  default     = {}
}
