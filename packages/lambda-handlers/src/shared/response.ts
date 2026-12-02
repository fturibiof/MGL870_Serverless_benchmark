import type { APIGatewayProxyResultV2 } from "aws-lambda";

/** Build a successful JSON response. */
export function ok(body: unknown, statusCode = 200): APIGatewayProxyResultV2 {
  return {
    statusCode,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  };
}

/** Build an error JSON response. */
export function err(message: string, statusCode = 400): APIGatewayProxyResultV2 {
  return {
    statusCode,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ error: message }),
  };
}
