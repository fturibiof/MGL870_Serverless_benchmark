output "function_name" {
  description = "Name of the Lambda function."
  value       = aws_lambda_function.this.function_name
}

output "function_arn" {
  description = "ARN of the Lambda function ($LATEST version)."
  value       = aws_lambda_function.this.arn
}

output "invoke_arn" {
  description = "Invoke ARN used by API Gateway to call the function."
  value       = aws_lambda_function.this.invoke_arn
}

output "alias_arn" {
  description = "ARN of the 'live' alias (points to the latest published version)."
  value       = aws_lambda_alias.live.arn
}

output "alias_invoke_arn" {
  description = "Invoke ARN of the 'live' alias — use this in API Gateway integrations."
  value       = aws_lambda_alias.live.invoke_arn
}

output "log_group_name" {
  description = "Name of the CloudWatch log group for this function."
  value       = aws_cloudwatch_log_group.function.name
}
