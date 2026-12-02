export interface OrderItem { sku: string; quantity: number; unitPrice: number; }
export interface OrderItemInput { sku: string; quantity: number; }
export interface PaymentInformation { cardNumber: string; cardHolder: string; expiryDate: string; cvv: string; }
export interface ShippingAddress { street: string; city: string; state: string; zipCode: string; country: string; }

export interface CreateOrderBody {
  customerId: string;
  items: OrderItemInput[];
  paymentInformation: PaymentInformation;
  shippingAddress?: ShippingAddress;
}

export interface InventoryItem { sku: string; availableQuantity: number; unitPrice: number; }
