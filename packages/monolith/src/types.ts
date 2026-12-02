export interface OrderItem {
  sku: string;
  quantity: number;
  unitPrice: number; // resolved from inventory, not sent by caller
}

/** Incoming item — only sku + quantity; price comes from the inventory table */
export interface OrderItemInput {
  sku: string;
  quantity: number;
}

export interface PaymentInformation {
  cardNumber: string;
  cardHolder: string;
  expiryDate: string; // MM/YY or MM/YYYY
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

export interface CreateOrderBody {
  customerId: string;
  items: OrderItemInput[];
  paymentInformation: PaymentInformation;
  shippingAddress?: ShippingAddress;
}

export interface InventoryItem {
  sku: string;
  availableQuantity: number;
  unitPrice: number;
}
