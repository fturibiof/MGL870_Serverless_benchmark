import { randomUUID } from "node:crypto";

import {
  type Order,
  type OrderItem,
  OrderValidationError,
  createOrder,
} from "../entities/order.js";
import type { OrderRepository } from "../ports/order-repository.js";
import type { EventPublisher } from "../ports/event-publisher.js";

// ---------------------------------------------------------------------------
// Input / Output DTOs
// ---------------------------------------------------------------------------

/** Raw input accepted by the use case (may arrive from any delivery mechanism). */
export interface CreateOrderInput {
  readonly customerId: string;
  readonly items: ReadonlyArray<{
    readonly sku: string;
    readonly quantity: number;
    readonly unitPrice: number;
  }>;
}

/** The created {@link Order} is returned on success. */
export type CreateOrderOutput = Order;

// ---------------------------------------------------------------------------
// Use Case
// ---------------------------------------------------------------------------

/**
 * Application use case: **Create Order**.
 *
 * Orchestrates domain validation, persistence, and event publication.
 * Has zero knowledge of delivery mechanisms (HTTP, Lambda, CLI) or
 * infrastructure concerns (DynamoDB, SQS, Postgres).
 *
 * Dependency injection is performed at construction time through the secondary
 * ports {@link OrderRepository} and {@link EventPublisher}.
 */
export class CreateOrderUseCase {
  constructor(
    private readonly orderRepository: OrderRepository,
    private readonly eventPublisher: EventPublisher
  ) {}

  /**
   * Executes the Create Order workflow:
   *
   * 1. Validate inputs via the domain factory (throws {@link OrderValidationError}
   *    on failure).
   * 2. Calculate total order amount.
   * 3. Instantiate an {@link Order} with status `PENDING`.
   * 4. Persist the order via {@link OrderRepository}.
   * 5. Publish the `OrderCreated` domain event via {@link EventPublisher}.
   * 6. Return the created order to the caller.
   *
   * @param input  Customer id and line items.
   * @returns      The persisted order.
   * @throws       {@link OrderValidationError} when domain rules are violated.
   */
  async execute(input: CreateOrderInput): Promise<CreateOrderOutput> {
    // Map the raw DTO items to the typed domain shape before passing to the
    // factory — this keeps the DTO boundary explicit.
    const domainItems: ReadonlyArray<OrderItem> = input.items.map((i) => ({
      sku: i.sku,
      quantity: i.quantity,
      unitPrice: i.unitPrice,
    }));

    // Step 1–3: validation + total calculation + instantiation (all pure).
    const order = createOrder(randomUUID(), new Date().toISOString(), {
      customerId: input.customerId,
      items: domainItems,
    });

    // Step 4: Persist.
    await this.orderRepository.save(order);

    // Step 5: Publish domain event.
    await this.eventPublisher.publishOrderCreated(order);

    // Step 6: Return.
    return order;
  }
}

// Re-export the error so callers need only import from the use-case module.
export { OrderValidationError };
