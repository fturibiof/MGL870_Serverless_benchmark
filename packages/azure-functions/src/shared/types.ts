// Shared domain types used across all function handlers.
// Intentionally self-contained — no dependency on @mgl870/core.

export interface OrderItem {
  sku: string;
  quantity: number;
  unitPrice: number; // cents, resolved from inventory
}

export interface OrderItemInput {
  sku: string;
  quantity: number;
}

export interface PaymentInformation {
  cardNumber: string;
  cardHolder: string;
  expiryDate: string;
  cvv: string;
}

export interface ShippingAddress {
  street: string;
  city: string;
  state: string;
  zipCode: string;
  country: string;
}

export interface Order {
  id: string;
  customerId: string;
  items: OrderItem[];
  totalAmount: number;
  status: "PENDING" | "PROCESSED" | "FAILED";
  shippingAddress?: ShippingAddress;
  createdAt: string;
}

export interface CreateOrderInput {
  customerId: string;
  items: OrderItemInput[];
  paymentInformation: PaymentInformation;
  shippingAddress?: ShippingAddress;
}

export interface InventoryItem {
  id: string;           // = sku (Cosmos DB requires "id" on every document)
  sku: string;          // partition key
  availableQuantity: number;
  unitPrice: number;    // cents
}

export interface Payment {
  id: string;           // UUID
  orderId: string;      // partition key
  cardLast4: string;
  amount: number;
  status: "APPROVED" | "DECLINED";
  declineReason?: string;
  createdAt: string;
}

export interface ChargeRequest {
  orderId: string;
  amount: number;
  paymentInformation: PaymentInformation;
}

export interface ChargeResponse {
  id: string;
  orderId: string;
  status: "APPROVED" | "DECLINED";
  declineReason?: string;
}
