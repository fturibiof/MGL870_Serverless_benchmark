export interface PaymentInformation { cardNumber: string; cardHolder: string; expiryDate: string; cvv: string; }

export interface ChargeRequest {
  orderId: string;
  amount: number;
  paymentInformation: PaymentInformation;
}
