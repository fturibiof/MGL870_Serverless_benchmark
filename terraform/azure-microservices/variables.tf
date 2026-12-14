variable "project_name" {
  description = "Short prefix for all resource names."
  type        = string
  default     = "mgl870"
}

variable "environment" {
  description = "Environment label."
  type        = string
  default     = "microservices"
}

variable "location" {
  description = "Azure region (match the Monolith VM and Azure Functions for a fair benchmark)."
  type        = string
  default     = "canadacentral"
}

variable "subscription_id" {
  description = "Azure subscription ID."
  type        = string
  default     = null
}

variable "vm_size" {
  description = "Azure VM size (match the Monolith VM for an apples-to-apples comparison)."
  type        = string
  default     = "Standard_B2pls_v2"
}

variable "image_sku" {
  description = "Ubuntu 24.04 LTS image SKU: 'server' for x64 VMs, 'server-arm64' for Arm64 VMs (e.g. Standard_B2pls_v2)."
  type        = string
  default     = "server-arm64"
}

variable "admin_username" {
  description = "SSH admin username on the Ubuntu VM."
  type        = string
  default     = "azureuser"
}

variable "ssh_public_key_path" {
  description = "Path to your local SSH public key file."
  type        = string
  default     = "~/.ssh/id_ed25519.pub"
}

variable "allowed_ssh_cidr" {
  description = "CIDR allowed to SSH into port 22."
  type        = string
  default     = "*"
}
