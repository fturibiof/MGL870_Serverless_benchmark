variable "project_name" {
  description = "Short prefix for all resource names."
  type        = string
  default     = "mgl870"
}

variable "environment" {
  description = "Environment label (dev, prod, etc.)."
  type        = string
  default     = "dev"
}

variable "location" {
  description = "Azure region to deploy into. Azure for Students restricts to a subset of regions — check your subscription quotas before changing."
  type        = string
  default     = "eastus"
}

variable "cosmos_free_tier" {
  description = "Enable Cosmos DB free tier (1000 RU/s + 25 GB free). Only ONE free-tier account is allowed per Azure subscription. Set to false if you already have one."
  type        = bool
  default     = true
}
