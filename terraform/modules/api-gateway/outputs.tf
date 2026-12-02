output "api_id" {
  description = "ID of the HTTP API."
  value       = aws_apigatewayv2_api.this.id
}

output "api_endpoint" {
  description = "Base URL of the deployed API (e.g. https://<id>.execute-api.<region>.amazonaws.com). Use this as the load-test target."
  value       = aws_apigatewayv2_stage.default.invoke_url
}

output "execution_arn" {
  description = "Execution ARN prefix used in Lambda resource-based policies."
  value       = aws_apigatewayv2_api.this.execution_arn
}
