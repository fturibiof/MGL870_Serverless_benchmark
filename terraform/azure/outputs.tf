output "acr_name" {
  description = "Azure Container Registry name — used in `az acr build`."
  value       = azurerm_container_registry.this.name
}

output "function_app_url" {
  description = "Base URL for all API routes (pass to k6 as BASE_URL)."
  value       = "https://${azurerm_container_app.this.ingress[0].fqdn}/api"
}

output "cosmos_db_name" {
  value = azurerm_cosmosdb_sql_database.benchmark.name
}

output "order_queue_name" {
  value = azurerm_storage_queue.order_events.name
}

output "application_insights_name" {
  value = azurerm_application_insights.this.name
}
