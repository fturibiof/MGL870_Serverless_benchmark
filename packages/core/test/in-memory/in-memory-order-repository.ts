import type { Order } from "../../src/entities/order.js";
import type { OrderRepository } from "../../src/ports/order-repository.js";

/**
 * In-memory test double for {@link OrderRepository}.
 *
 * Backed by a {@link Map} so tests can inspect stored orders without any I/O.
 */
export class InMemoryOrderRepository implements OrderRepository {
  /** The backing store — keyed by order id. */
  readonly store = new Map<string, Order>();

  async save(order: Order): Promise<void> {
    this.store.set(order.id, order);
  }

  async findById(id: string): Promise<Order | null> {
    return this.store.get(id) ?? null;
  }

  /** Convenience helper: returns all orders currently in the store. */
  all(): Order[] {
    return Array.from(this.store.values());
  }

  /** Resets the store between tests. */
  clear(): void {
    this.store.clear();
  }
}
