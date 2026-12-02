/**
 * DynamoDB adapter for the Orders table.
 *
 * Uses DynamoDB Document Client (lib-dynamodb) which automatically
 * marshals/unmarshals JavaScript objects to/from DynamoDB AttributeValues.
 */
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, PutCommand, GetCommand } from "@aws-sdk/lib-dynamodb";
import type { Order } from "../shared/types.js";

const TABLE_NAME = process.env["ORDERS_TABLE"]!;

const dynamo = DynamoDBDocumentClient.from(new DynamoDBClient({}));

export async function saveOrder(order: Order): Promise<void> {
  await dynamo.send(
    new PutCommand({
      TableName: TABLE_NAME,
      Item: order,
    })
  );
}

export async function getOrderById(id: string): Promise<Order | null> {
  const result = await dynamo.send(
    new GetCommand({
      TableName: TABLE_NAME,
      Key: { id },
    })
  );
  return (result.Item as Order) ?? null;
}
