output "vm_public_ip" {
  description = "Public IP address of the Microservices VM."
  value       = azurerm_public_ip.this.ip_address
}

output "ssh_command" {
  description = "Command to SSH into the VM."
  value       = "ssh ${var.admin_username}@${azurerm_public_ip.this.ip_address}"
}

output "microservices_base_url" {
  description = "Base URL (Nginx on port 80) to pass to k6 (-e BASE_URL=...)."
  value       = "http://${azurerm_public_ip.this.ip_address}"
}
