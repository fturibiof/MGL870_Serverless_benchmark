/**
 * Lambda-invoke client: calls the Payment Lambda synchronously.
 *
 * This is the serverless equivalent of an HTTP call to a separate service.
 * Instead of a network socket to another container, the Order Lambda asks
 * the AWS Lambda service to invoke the Payment Lambda and waits for the result.
 *
 * The round-trip goes: Order Lambda → AWS Lambda API → Payment Lambda → response.
 * This adds ~5–30 ms of Lambda orchestration overhead on top of the payment
 * simulator's own processing time — worth measuring in benchmarks.
 */
import { LambdaClient, InvokeCommand } from "@aws-sdk/client-lambda";
import type { ChargeRequest, ChargeResponse } from "../shared/types.js";

const PAYMENT_FUNCTION_NAME = process.env["PAYMENT_FUNCTION_NAME"]!;
const lambda = new LambdaClient({});

export async function invokePaymentLambda(
  request: ChargeRequest
): Promise<ChargeResponse> {
  const response = await lambda.send(
    new InvokeCommand({
      FunctionName: PAYMENT_FUNCTION_NAME,
      InvocationType: "RequestResponse", // synchronous — wait for result
      Payload: JSON.stringify(request),
    })
  );

  if (response.FunctionError) {
    // Payment Lambda itself threw an unhandled error
    throw new Error(`Payment Lambda error: ${response.FunctionError}`);
  }

  const payload = JSON.parse(Buffer.from(response.Payload!).toString());
  return payload as ChargeResponse;
}
