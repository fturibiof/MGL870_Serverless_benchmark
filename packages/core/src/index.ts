/**
 * Public API of @mgl870/core
 *
 * This barrel is the ONLY import boundary that downstream packages should
 * reference.  Internal module paths are considered private and may change
 * without notice.
 */

// Entities ----------------------------------------------------------------
export type { Order, OrderItem, OrderStatus, CreateOrderData } from "./entities/order.js";
export {
  OrderValidationError,
  validateOrderItems,
  calculateTotalAmount,
  createOrder,
} from "./entities/order.js";

// Ports -------------------------------------------------------------------
export type { OrderRepository } from "./ports/order-repository.js";
export type { EventPublisher } from "./ports/event-publisher.js";

// Use Cases ---------------------------------------------------------------
export type { CreateOrderInput, CreateOrderOutput } from "./use-cases/create-order.js";
export { CreateOrderUseCase } from "./use-cases/create-order.js";
