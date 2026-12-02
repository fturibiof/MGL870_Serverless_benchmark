import type { Order } from "../../src/entities/order.js";
import type { EventPublisher } from "../../src/ports/event-publisher.js";

/**
 * In-memory test double for {@link EventPublisher}.
 *
 * Collects every published event into an inspectable array so tests can make
 * assertions without connecting to any messaging infrastructure.
 */
export class InMemoryEventPublisher implements EventPublisher {
  /** Every order passed to {@link publishOrderCreated}, in call order. */
  readonly publishedEvents: Order[] = [];

  async publishOrderCreated(order: Order): Promise<void> {
    this.publishedEvents.push(order);
  }

  /** Resets published events between tests. */
  clear(): void {
    this.publishedEvents.length = 0;
  }
}
