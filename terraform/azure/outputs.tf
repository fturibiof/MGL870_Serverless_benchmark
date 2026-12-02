output "function_app_name" {
  description = "Name of the Function App — used in `func azure functionapp publish`."
  value       = azurerm_linux_function_app.this.name
}

output "function_app_url" {
  description = "Base URL for all API routes."
  value       = "https://${azurerm_linux_function_app.this.default_hostname}/api"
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
