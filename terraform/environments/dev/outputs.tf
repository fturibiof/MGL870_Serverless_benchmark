output "api_endpoint" {
  description = "Base URL for the dev API — use as the load-test target."
  value       = module.api_gateway.api_endpoint
}

output "orders_table_name" {
  value = module.dynamodb_orders.table_name
}

output "inventory_table_name" {
  value = module.dynamodb_inventory.table_name
}

output "payments_table_name" {
  value = module.dynamodb_payments.table_name
}

output "order_queue_url" {
  value = module.sqs.queue_url
}

output "order_function_name" {
  value = module.lambda_order.function_name
}

output "inventory_function_name" {
  value = module.lambda_inventory.function_name
}

output "payment_function_name" {
  value = module.lambda_payment.function_name
}
