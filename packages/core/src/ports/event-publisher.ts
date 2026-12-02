import type { Order } from "../entities/order.js";

/**
 * Secondary port (driven port) — messaging abstraction for domain events.
 *
 * Concrete adapters (SQS, SNS, in-process event bus …) live in separate
 * packages and must implement this interface.
 */
export interface EventPublisher {
  /**
   * Publishes a domain event signalling that a new order has been created.
   *
   * @param order The newly created {@link Order} aggregate.
   */
  publishOrderCreated(order: Order): Promise<void>;
}
