output "queue_url" {
  description = "URL of the main SQS queue."
  value       = aws_sqs_queue.main.id
}

output "queue_arn" {
  description = "ARN of the main SQS queue."
  value       = aws_sqs_queue.main.arn
}

output "queue_name" {
  description = "Name of the main SQS queue."
  value       = aws_sqs_queue.main.name
}

output "dlq_url" {
  description = "URL of the Dead-Letter Queue. Empty string if enable_dlq = false."
  value       = var.enable_dlq ? aws_sqs_queue.dlq[0].id : ""
}

output "dlq_arn" {
  description = "ARN of the Dead-Letter Queue. Empty string if enable_dlq = false."
  value       = var.enable_dlq ? aws_sqs_queue.dlq[0].arn : ""
}
