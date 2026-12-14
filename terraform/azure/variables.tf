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
  description = "Azure region to deploy into (westus supports Cosmos DB Serverless on your student subscription)."
  type        = string
  default     = "westus"
}

variable "subscription_id" {
  description = "Azure subscription ID."
  type        = string
  default     = null
}

variable "cosmos_free_tier" {
  description = "Enable Cosmos DB free tier (1000 RU/s + 25 GB free). Set to false if you already have one."
  type        = bool
  default     = true
}

variable "image_tag" {
  description = "Docker image tag in ACR for the Azure Functions container."
  type        = string
  default     = "v1"
}
