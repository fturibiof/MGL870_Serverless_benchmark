import type { Order } from "../entities/order.js";

/**
 * Secondary port (driven port) — persistence abstraction for {@link Order}
 * aggregates.
 *
 * Concrete adapters (DynamoDB, PostgreSQL, in-memory …) live in separate
 * packages and must implement this interface.
 */
export interface OrderRepository {
  /**
   * Persists a new order or replaces an existing one with the same id.
   *
   * @param order The order aggregate to store.
   */
  save(order: Order): Promise<void>;

  /**
   * Retrieves an order by its unique identifier.
   *
   * @param id UUID of the order.
   * @returns The matching {@link Order}, or `null` when not found.
   */
  findById(id: string): Promise<Order | null>;
}
