const express = require("express");
const router = express.Router();
const { requireAuth } = require("../middleware/authMiddleware");
const {
  createPaymentOrder,
  verifyPayment,
  createRazorpayPharmacyOrder,
  verifyRazorpayPharmacyPayment,
  failRazorpayPharmacyPayment,
  createStripePharmacyOrder,
  createDummyPharmacyOrder,
} = require("../controllers/paymentController");

// Authenticated routes (webhook is handled in app.js with raw body parsing)
router.post("/create-order", requireAuth, createPaymentOrder);
router.post("/verify", requireAuth, verifyPayment);
router.post("/stripe/pharmacy/order", requireAuth, createStripePharmacyOrder);
router.post("/dummy/pharmacy/order", requireAuth, createDummyPharmacyOrder);
router.post("/razorpay/order", requireAuth, createRazorpayPharmacyOrder);
router.post("/razorpay/verify", requireAuth, verifyRazorpayPharmacyPayment);
router.post("/razorpay/failure", requireAuth, failRazorpayPharmacyPayment);

module.exports = router;
