/**
 * Cosmos DB client singleton.
 *
 * Re-used across warm function invocations — the Azure Functions runtime
 * keeps the process alive between requests on a warm instance, so a single
 * CosmosClient instance is shared and its connection pool is reused.
 * This is the serverless equivalent of a connection pool in the monolith.
 */
import { CosmosClient, Database } from "@azure/cosmos";

const connectionString = process.env["COSMOS_CONNECTION_STRING"]!;
const databaseName = process.env["COSMOS_DATABASE_NAME"] ?? "benchmark";

// Singleton — created once per warm instance, reused across invocations
const client = new CosmosClient(connectionString);

export function getDatabase(): Database {
  return client.database(databaseName);
}
