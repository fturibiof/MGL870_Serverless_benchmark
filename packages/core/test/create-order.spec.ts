import { describe, it, expect, beforeEach } from "vitest";

import { CreateOrderUseCase, OrderValidationError } from "../src/use-cases/create-order.js";
import { calculateTotalAmount } from "../src/entities/order.js";
import type { CreateOrderInput } from "../src/use-cases/create-order.js";

import { InMemoryOrderRepository } from "./in-memory/in-memory-order-repository.js";
import { InMemoryEventPublisher } from "./in-memory/in-memory-event-publisher.js";

// ---------------------------------------------------------------------------
// Shared fixtures
// ---------------------------------------------------------------------------

const VALID_INPUT: CreateOrderInput = {
  customerId: "customer-abc",
  items: [
    { sku: "SKU-001", quantity: 2, unitPrice: 1500 }, // 2 × $15.00
    { sku: "SKU-002", quantity: 1, unitPrice: 3000 }, // 1 × $30.00
  ],
};

// 2×1500 + 1×3000 = 6000
const EXPECTED_TOTAL = 6000;

// ---------------------------------------------------------------------------
// Suite setup
// ---------------------------------------------------------------------------

describe("CreateOrderUseCase", () => {
  let repository: InMemoryOrderRepository;
  let publisher: InMemoryEventPublisher;
  let useCase: CreateOrderUseCase;

  beforeEach(() => {
    repository = new InMemoryOrderRepository();
    publisher = new InMemoryEventPublisher();
    useCase = new CreateOrderUseCase(repository, publisher);
  });

  // -------------------------------------------------------------------------
  // Happy path
  // -------------------------------------------------------------------------

  describe("successful order creation", () => {
    it("returns an Order with status PENDING", async () => {
      const order = await useCase.execute(VALID_INPUT);

      expect(order.status).toBe("PENDING");
    });

    it("echoes the customerId from the input", async () => {
      const order = await useCase.execute(VALID_INPUT);

      expect(order.customerId).toBe(VALID_INPUT.customerId);
    });

    it("assigns a non-empty UUID as the order id", async () => {
      const order = await useCase.execute(VALID_INPUT);

      // UUID v4 pattern
      expect(order.id).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
      );
    });

    it("stores a valid ISO 8601 createdAt timestamp", async () => {
      const before = Date.now();
      const order = await useCase.execute(VALID_INPUT);
      const after = Date.now();

      const ts = new Date(order.createdAt).getTime();
      expect(ts).toBeGreaterThanOrEqual(before);
      expect(ts).toBeLessThanOrEqual(after);
    });

    it("calculates the correct totalAmount", async () => {
      const order = await useCase.execute(VALID_INPUT);

      expect(order.totalAmount).toBe(EXPECTED_TOTAL);
    });

    it("preserves all items from the input", async () => {
      const order = await useCase.execute(VALID_INPUT);

      expect(order.items).toHaveLength(VALID_INPUT.items.length);
      order.items.forEach((item, i) => {
        expect(item.sku).toBe(VALID_INPUT.items[i]!.sku);
        expect(item.quantity).toBe(VALID_INPUT.items[i]!.quantity);
        expect(item.unitPrice).toBe(VALID_INPUT.items[i]!.unitPrice);
      });
    });

    it("generates distinct ids for two successive orders", async () => {
      const [a, b] = await Promise.all([
        useCase.execute(VALID_INPUT),
        useCase.execute(VALID_INPUT),
      ]);

      expect(a.id).not.toBe(b.id);
    });
  });

  // -------------------------------------------------------------------------
  // Total amount calculation (pure function — isolated)
  // -------------------------------------------------------------------------

  describe("calculateTotalAmount (pure helper)", () => {
    it("sums quantity × unitPrice for each item", () => {
      const total = calculateTotalAmount([
        { sku: "A", quantity: 3, unitPrice: 100 },
        { sku: "B", quantity: 2, unitPrice: 250 },
      ]);

      expect(total).toBe(800); // 300 + 500
    });

    it("returns 0 for a single zero-price item", () => {
      const total = calculateTotalAmount([
        { sku: "FREE", quantity: 5, unitPrice: 0 },
      ]);

      expect(total).toBe(0);
    });
  });

  // -------------------------------------------------------------------------
  // Repository persistence
  // -------------------------------------------------------------------------

  describe("repository persistence", () => {
    it("saves the order to the repository", async () => {
      const order = await useCase.execute(VALID_INPUT);

      const found = await repository.findById(order.id);
      expect(found).not.toBeNull();
      expect(found!.id).toBe(order.id);
    });

    it("stores an identical copy (deep equality) of the returned order", async () => {
      const order = await useCase.execute(VALID_INPUT);
      const stored = await repository.findById(order.id);

      expect(stored).toEqual(order);
    });

    it("stores multiple orders independently", async () => {
      const input2: CreateOrderInput = {
        customerId: "customer-xyz",
        items: [{ sku: "SKU-999", quantity: 10, unitPrice: 50 }],
      };

      const [order1, order2] = await Promise.all([
        useCase.execute(VALID_INPUT),
        useCase.execute(input2),
      ]);

      expect(repository.all()).toHaveLength(2);
      expect(await repository.findById(order1.id)).not.toBeNull();
      expect(await repository.findById(order2.id)).not.toBeNull();
    });

    it("returns null for an id that was never saved", async () => {
      const result = await repository.findById("non-existent-id");
      expect(result).toBeNull();
    });
  });

  // -------------------------------------------------------------------------
  // Event publishing
  // -------------------------------------------------------------------------

  describe("event publishing", () => {
    it("publishes exactly one OrderCreated event per execution", async () => {
      await useCase.execute(VALID_INPUT);

      expect(publisher.publishedEvents).toHaveLength(1);
    });

    it("publishes the exact order that was persisted", async () => {
      const order = await useCase.execute(VALID_INPUT);
      const event = publisher.publishedEvents[0];

      expect(event).toEqual(order);
    });

    it("publishes one event per order when called multiple times", async () => {
      await useCase.execute(VALID_INPUT);
      await useCase.execute(VALID_INPUT);

      expect(publisher.publishedEvents).toHaveLength(2);
    });

    it("does not publish an event when validation fails", async () => {
      const badInput: CreateOrderInput = {
        customerId: "customer-abc",
        items: [], // empty cart → should fail before publishing
      };

      await expect(useCase.execute(badInput)).rejects.toThrow(
        OrderValidationError
      );
      expect(publisher.publishedEvents).toHaveLength(0);
    });
  });

  // -------------------------------------------------------------------------
  // Failure scenarios — domain validation
  // -------------------------------------------------------------------------

  describe("validation failures", () => {
    it("rejects an empty items array", async () => {
      const input: CreateOrderInput = {
        customerId: "customer-abc",
        items: [],
      };

      await expect(useCase.execute(input)).rejects.toThrow(OrderValidationError);
      await expect(useCase.execute(input)).rejects.toThrow(
        /at least one item/i
      );
    });

    it("rejects a missing customerId (empty string)", async () => {
      const input: CreateOrderInput = {
        customerId: "",
        items: [{ sku: "SKU-001", quantity: 1, unitPrice: 100 }],
      };

      await expect(useCase.execute(input)).rejects.toThrow(OrderValidationError);
      await expect(useCase.execute(input)).rejects.toThrow(/customerId/i);
    });

    it("rejects a whitespace-only customerId", async () => {
      const input: CreateOrderInput = {
        customerId: "   ",
        items: [{ sku: "SKU-001", quantity: 1, unitPrice: 100 }],
      };

      await expect(useCase.execute(input)).rejects.toThrow(OrderValidationError);
    });

    it("rejects a negative quantity", async () => {
      const input: CreateOrderInput = {
        customerId: "customer-abc",
        items: [{ sku: "SKU-001", quantity: -1, unitPrice: 100 }],
      };

      await expect(useCase.execute(input)).rejects.toThrow(OrderValidationError);
      await expect(useCase.execute(input)).rejects.toThrow(/quantity/i);
    });

    it("rejects a zero quantity", async () => {
      const input: CreateOrderInput = {
        customerId: "customer-abc",
        items: [{ sku: "SKU-001", quantity: 0, unitPrice: 100 }],
      };

      await expect(useCase.execute(input)).rejects.toThrow(OrderValidationError);
    });

    it("rejects a fractional (non-integer) quantity", async () => {
      const input: CreateOrderInput = {
        customerId: "customer-abc",
        items: [{ sku: "SKU-001", quantity: 1.5, unitPrice: 100 }],
      };

      await expect(useCase.execute(input)).rejects.toThrow(OrderValidationError);
    });

    it("rejects a negative unit price", async () => {
      const input: CreateOrderInput = {
        customerId: "customer-abc",
        items: [{ sku: "SKU-001", quantity: 1, unitPrice: -50 }],
      };

      await expect(useCase.execute(input)).rejects.toThrow(OrderValidationError);
      await expect(useCase.execute(input)).rejects.toThrow(/unit price/i);
    });

    it("accepts a zero unit price (free item)", async () => {
      const input: CreateOrderInput = {
        customerId: "customer-abc",
        items: [{ sku: "FREE-ITEM", quantity: 1, unitPrice: 0 }],
      };

      // Should not throw
      const order = await useCase.execute(input);
      expect(order.totalAmount).toBe(0);
      expect(order.status).toBe("PENDING");
    });

    it("rejects an item with an empty SKU", async () => {
      const input: CreateOrderInput = {
        customerId: "customer-abc",
        items: [{ sku: "", quantity: 1, unitPrice: 100 }],
      };

      await expect(useCase.execute(input)).rejects.toThrow(OrderValidationError);
      await expect(useCase.execute(input)).rejects.toThrow(/SKU/i);
    });

    it("does not persist the order when validation fails", async () => {
      const input: CreateOrderInput = {
        customerId: "customer-abc",
        items: [],
      };

      await expect(useCase.execute(input)).rejects.toThrow();
      expect(repository.all()).toHaveLength(0);
    });
  });
});
