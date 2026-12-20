import crypto from 'crypto';

export interface RazorpaySignatureInput {
  razorpayPaymentId?: string | null;
  razorpayOrderId?: string | null;
  razorpaySignature?: string | null;
}

/**
 * Verifies a Razorpay payment signature using HMAC SHA-256 and timing-safe comparison.
 */
export function verifyRazorpayPaymentSignature(input: RazorpaySignatureInput): {
  valid: boolean;
  error?: string;
  paymentId?: string;
} {
  const paymentId = input.razorpayPaymentId?.trim();
  const orderId = input.razorpayOrderId?.trim();
  const signature = input.razorpaySignature?.trim();

  if (!paymentId || !orderId || !signature) {
    return {
      valid: false,
      error: 'Payment verification credentials (payment ID, order ID, and signature) are required.',
    };
  }

  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!secret) {
    return {
      valid: false,
      error: 'Payment gateway configuration error. Contact support.',
    };
  }

  const expectedSignature = crypto
    .createHmac('sha256', secret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');

  const expectedBuf = Buffer.from(expectedSignature, 'utf8');
  const receivedBuf = Buffer.from(signature, 'utf8');

  if (expectedBuf.length !== receivedBuf.length || !crypto.timingSafeEqual(expectedBuf, receivedBuf)) {
    return {
      valid: false,
      error: 'Invalid payment signature. Transaction rejected.',
    };
  }

  return { valid: true, paymentId };
}
