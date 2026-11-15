export interface OtpDeliveryPort { deliver(input: { phoneNumber: string; code: string; challengeId: string }): Promise<void>; }
export const OTP_DELIVERY_PORT = Symbol('OTP_DELIVERY_PORT');
