import apiClient from './apiClient';

export const paymentService = {
  createRazorpayOrder: async ({ items, address, prescriptionIds }) => {
    const { data } = await apiClient.post('/payment/razorpay/order', { items, address, prescriptionIds });
    return data;
  },
  verifyRazorpayPayment: async (payload) => {
    const { data } = await apiClient.post('/payment/razorpay/verify', payload);
    return data;
  },
  reportRazorpayFailure: async (orderId, paymentId) => {
    const { data } = await apiClient.post('/payment/razorpay/failure', { orderId, paymentId });
    return data;
  },
  createStripePharmacyOrder: async ({ items, address, prescriptionIds }) => {
    const { data } = await apiClient.post('/payment/stripe/pharmacy/order', { items, address, prescriptionIds });
    return data;
  },
  createDummyPharmacyOrder: async ({ items, address, prescriptionIds }) => {
    const { data } = await apiClient.post('/payment/dummy/pharmacy/order', { items, address, prescriptionIds });
    return data;
  },
  createStripePayment: async ({ amount, orderType, orderId }) => {
    const { data } = await apiClient.post('/payment/create-order', {
      amount,
      currency: 'usd',
      orderType,
      orderId,
    });
    return data.success ? data : null;
  },

  verifyStripePayment: async ({ paymentIntentId, orderId, orderType }) => {
    const { data } = await apiClient.post('/payment/verify', {
      paymentIntentId,
      orderId,
      orderType,
    });
    return data.success === true;
  },
};

export default paymentService;
