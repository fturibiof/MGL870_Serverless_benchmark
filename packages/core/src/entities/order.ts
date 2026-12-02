// ---------------------------------------------------------------------------
// Domain types
// ---------------------------------------------------------------------------

/** A single line item within an order. */
export interface OrderItem {
  /** Stock-keeping unit identifier. */
  readonly sku: string;
  /** Number of units ordered — must be a positive integer. */
  readonly quantity: number;
  /** Price per unit in the smallest currency unit (e.g. cents). Must be ≥ 0. */
  readonly unitPrice: number;
}

/** Lifecycle states an order can occupy. */
export type OrderStatus = "PENDING" | "PROCESSED" | "FAILED";

/** Aggregate root representing a customer order. */
export interface Order {
  readonly id: string;
  readonly customerId: string;
  readonly items: ReadonlyArray<OrderItem>;
  /** Pre-calculated sum of (quantity × unitPrice) for every item. */
  readonly totalAmount: number;
  readonly status: OrderStatus;
  /** ISO 8601 UTC creation timestamp. */
  readonly createdAt: string;
}

// ---------------------------------------------------------------------------
// Validation helpers (pure functions — no side-effects, no I/O)
// ---------------------------------------------------------------------------

/** Thrown whenever an order fails domain validation rules. */
export class OrderValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OrderValidationError";
  }
}

/**
 * Validates a single {@link OrderItem} and throws {@link OrderValidationError}
 * on the first rule violation found.
 */
function validateOrderItem(item: OrderItem, index: number): void {
  if (!item.sku || item.sku.trim() === "") {
    throw new OrderValidationError(
      `Item at index ${index} has an empty or missing SKU.`
    );
  }
  if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
    throw new OrderValidationError(
      `Item at index ${index} (sku: "${item.sku}") must have a positive integer quantity. Got: ${item.quantity}.`
    );
  }
  if (typeof item.unitPrice !== "number" || item.unitPrice < 0) {
    throw new OrderValidationError(
      `Item at index ${index} (sku: "${item.sku}") must have a non-negative unit price. Got: ${item.unitPrice}.`
    );
  }
}

/**
 * Validates a raw list of order items.
 * Throws {@link OrderValidationError} on any violation.
 */
export function validateOrderItems(items: ReadonlyArray<OrderItem>): void {
  if (!items || items.length === 0) {
    throw new OrderValidationError("An order must contain at least one item.");
  }
  items.forEach(validateOrderItem);
}

/**
 * Computes the total order amount as the sum of (quantity × unitPrice) for
 * every item. Uses integer-safe arithmetic — values are assumed to already be
 * in the smallest currency unit (e.g. cents).
 */
export function calculateTotalAmount(items: ReadonlyArray<OrderItem>): number {
  return items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0);
}

// ---------------------------------------------------------------------------
// Factory
// ---------------------------------------------------------------------------

/** Raw data required to create a new {@link Order}. */
export interface CreateOrderData {
  readonly customerId: string;
  readonly items: ReadonlyArray<OrderItem>;
}

/**
 * Pure factory that validates the data and assembles an {@link Order} value
 * object.  Throws {@link OrderValidationError} on invalid input.
 *
 * @param id        UUID to assign to the order (injected for testability).
 * @param createdAt ISO 8601 timestamp (injected for testability).
 * @param data      Customer id and line items.
 */
export function createOrder(
  id: string,
  createdAt: string,
  data: CreateOrderData
): Order {
  if (!data.customerId || data.customerId.trim() === "") {
    throw new OrderValidationError("customerId must not be empty.");
  }

  validateOrderItems(data.items);

  const totalAmount = calculateTotalAmount(data.items);

  return {
    id,
    customerId: data.customerId,
    items: data.items,
    totalAmount,
    status: "PENDING",
    createdAt,
  };
}
