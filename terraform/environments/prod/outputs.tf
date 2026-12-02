output "api_endpoint" {
  description = "Base URL for the prod API."
  value       = module.api_gateway.api_endpoint
}

output "orders_table_name" {
  description = "DynamoDB Orders table name."
  value       = module.dynamodb.table_name
}

output "order_queue_url" {
  description = "SQS Order Events queue URL."
  value       = module.sqs.queue_url
}

output "create_order_function_name" {
  description = "Lambda function name for the Create Order handler."
  value       = module.lambda_create_order.function_name
}

output "create_order_log_group" {
  description = "CloudWatch log group for the Create Order Lambda."
  value       = module.lambda_create_order.log_group_name
}
