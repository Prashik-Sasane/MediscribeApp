const stripe = require("stripe")(process.env.STRIPE_SECRET_KEY);
const Order = require("../models/Order");
const LabBooking = require("../models/LabBooking");
const crypto = require("crypto");
const axios = require("axios");
const Medicine = require("../models/Medicine");
const PrescriptionUpload = require("../models/PrescriptionUpload");

// Validate Stripe key is configured
if (!process.env.STRIPE_SECRET_KEY) {
  console.error("⚠️ WARNING: STRIPE_SECRET_KEY is not set in environment variables!");
  console.error("Please add it to your .env file or Render environment variables");
}

/**
 * POST /api/payment/create-order
 * Create a Stripe PaymentIntent for payment
 */
async function createPaymentOrder(req, res) {
  try {
    // Check if Stripe is configured
    if (!process.env.STRIPE_SECRET_KEY) {
      return res.status(500).json({ 
        success: false, 
        message: "Stripe is not configured. Please contact support." 
      });
    }

    const { amount, currency = 'usd', orderType, orderId } = req.body;

    if (!amount || !orderType || !orderId) {
      return res.status(400).json({ 
        success: false, 
        message: "amount, orderType, and orderId are required" 
      });
    }

    let chargeAmount = Math.round(amount * 100);
    let chargeCurrency = currency;
    if (orderType === "pharmacy") {
      const order = await Order.findOne({ _id: orderId, patientId: req.userId, orderType: "pharmacy", paymentStatus: "pending" });
      if (!order) return res.status(404).json({ success: false, message: "Pending pharmacy order not found" });
      chargeAmount = Math.round(order.total * 100);
      chargeCurrency = "inr";
    }

    // Create Stripe PaymentIntent from the server's saved order amount.
    const paymentIntent = await stripe.paymentIntents.create({
      amount: chargeAmount,
      currency: chargeCurrency,
      metadata: {
        orderType,
        orderId: orderId.toString(),
      },
    });

    return res.json({
      success: true,
      clientSecret: paymentIntent.client_secret,
      paymentIntentId: paymentIntent.id,
    });
  } catch (error) {
    console.error("Error creating Stripe PaymentIntent:", error.message);
    console.error("Full error:", error);
    return res.status(500).json({ 
      success: false, 
      message: `Failed to create payment order: ${error.message}` 
    });
  }
}

/**
 * POST /api/payment/verify
 * Verify Stripe payment after completion
 */
async function verifyPayment(req, res) {
  try {
    const {
      paymentIntentId,
      orderId,
      orderType,
    } = req.body;

    if (!paymentIntentId || !orderId || !orderType) {
      return res.status(400).json({ 
        success: false, 
        message: "Missing payment details" 
      });
    }

    // Retrieve payment intent from Stripe
    const paymentIntent = await stripe.paymentIntents.retrieve(paymentIntentId);

    if (paymentIntent.status === 'succeeded') {
      // Update order based on type
      if (orderType === "pharmacy") {
        const order = await Order.findOne({ _id: orderId, patientId: req.userId, orderType: "pharmacy" });
        if (!order) {
          return res.status(404).json({ message: "Order not found" });
        }
        if (paymentIntent.metadata.orderId !== order._id.toString() || paymentIntent.metadata.orderType !== "pharmacy" || paymentIntent.currency !== "inr" || paymentIntent.amount !== Math.round(order.total * 100)) {
          return res.status(400).json({ success: false, message: "Payment does not match this order" });
        }
        if (order.paymentStatus === "paid") return res.json({ success: true, message: "Payment already verified", paymentId: paymentIntentId });
        const decremented = [];
        for (const item of order.items) {
          const result = await Medicine.updateOne({ _id: item.productId, stock: { $gte: item.qty } }, { $inc: { stock: -item.qty } });
          if (!result.modifiedCount) {
            for (const prior of decremented) await Medicine.updateOne({ _id: prior.productId }, { $inc: { stock: prior.qty } });
            order.paymentStatus = "failed"; await order.save();
            return res.status(409).json({ success: false, message: `Insufficient stock for ${item.name}` });
          }
          decremented.push(item);
        }

        order.paymentStatus = "paid";
        order.paymentMethod = "stripe";
        order.stripePaymentIntentId = paymentIntentId;
        order.status = "confirmed";
        order.trackingHistory.push({
          status: "Payment Confirmed",
          note: `Payment verified via Stripe. Payment Intent: ${paymentIntentId}`,
        });
        await order.save();
      } else if (orderType === "lab_test") {
        const booking = await LabBooking.findById(orderId);
        if (!booking) {
          return res.status(404).json({ message: "Booking not found" });
        }

        booking.paymentStatus = "paid";
        booking.paymentMethod = "stripe";
        booking.stripePaymentIntentId = paymentIntentId;
        booking.status = "confirmed";
        await booking.save();
      }

      return res.json({
        success: true,
        message: "Payment verified successfully",
        paymentId: paymentIntentId,
      });
    } else {
      return res.status(400).json({ 
        success: false, 
        message: "Payment not completed" 
      });
    }
  } catch (error) {
    console.error("Error verifying payment:", error);
    return res.status(500).json({ 
      success: false, 
      message: "Payment verification failed" 
    });
  }
}

/**
 * POST /api/payment/webhook
 * Handle Stripe webhook events
 */
async function paymentWebhook(req, res) {
  const sig = req.headers['stripe-signature'];
  
  try {
    const event = stripe.webhooks.constructEvent(
      req.body,
      sig,
      process.env.STRIPE_WEBHOOK_SECRET
    );

    // Handle the event
    switch (event.type) {
      case 'payment_intent.succeeded':
        const paymentIntent = event.data.object;
        const orderId = paymentIntent.metadata.orderId;
        const orderType = paymentIntent.metadata.orderType;

        console.log(`PaymentIntent succeeded for ${orderType} order: ${orderId}`);
        
        // Update order status (webhook is backup, primary update happens in verifyPayment)
        if (orderType === "pharmacy" && orderId) {
          const order = await Order.findById(orderId);
          if (order && order.paymentStatus !== "paid" && order.razorpayOrderId === undefined && paymentIntent.currency === "inr" && paymentIntent.amount === Math.round(order.total * 100)) {
            await Order.findByIdAndUpdate(orderId, { paymentStatus: "paid", status: "confirmed", stripePaymentIntentId: paymentIntent.id });
          }
        } else if (orderType === "lab_test" && orderId) {
          await LabBooking.findByIdAndUpdate(orderId, {
            paymentStatus: "paid",
            status: "confirmed",
          });
        }
        break;
      
      case 'payment_intent.payment_failed':
        const failedIntent = event.data.object;
        console.log(`PaymentIntent failed: ${failedIntent.id}`);
        break;
      
      default:
        console.log(`Unhandled event type ${event.type}`);
    }

    return res.status(200).json({ received: true });
  } catch (error) {
    console.error("Webhook error:", error);
    return res.status(400).json({ message: "Webhook verification failed" });
  }
}

async function createStripePharmacyOrder(req, res) {
  const stripeSecret = process.env.STRIPE_SECRET_KEY;
  if (!stripeSecret) return res.status(503).json({ success: false, message: "Stripe is not configured." });
  const { items, address, prescriptionIds = [] } = req.body;
  if (!Array.isArray(items) || !items.length) return res.status(400).json({ message: "Add at least one product to the cart" });
  if (!address?.fullName?.trim() || !address?.phone?.trim() || !address?.fullAddress?.trim()) return res.status(400).json({ message: "Name, phone, and delivery address are required" });

  try {
    const quantities = new Map();
    for (const item of items) {
      const id = String(item.productId || "");
      const quantity = Number(item.quantity);
      if (!/^[a-f\d]{24}$/i.test(id) || !Number.isInteger(quantity) || quantity < 1) return res.status(400).json({ message: "Invalid product or quantity" });
      quantities.set(id, (quantities.get(id) || 0) + quantity);
    }
    const products = await Medicine.find({ _id: { $in: [...quantities.keys()] } });
    if (products.length !== quantities.size) return res.status(400).json({ message: "One or more products are no longer available" });
    for (const product of products) {
      const quantity = quantities.get(product._id.toString());
      if (quantity > product.stock) return res.status(409).json({ message: `${product.name} has only ${product.stock} available` });
    }
    const prescriptionRequired = products.some((product) => product.requiresPrescription);
    const uniquePrescriptionIds = [...new Set(prescriptionIds.map(String))];
    if (prescriptionRequired) {
      if (!Array.isArray(prescriptionIds)) return res.status(400).json({ message: "Prescription references must be a list" });
      if (!uniquePrescriptionIds.length) return res.status(400).json({ message: "A valid prescription is required" });
      const approved = await PrescriptionUpload.countDocuments({ _id: { $in: uniquePrescriptionIds }, patientId: req.userId, status: "approved" });
      if (approved !== uniquePrescriptionIds.length) return res.status(400).json({ message: "Only approved prescriptions can be used" });
    }
    const subtotal = products.reduce((sum, product) => sum + product.price * quantities.get(product._id.toString()), 0);
    const totals = pharmacyTotals(subtotal);
    const order = await Order.create({
      patientId: req.userId, orderType: "pharmacy",
      items: products.map((product) => ({ productId: product._id.toString(), name: product.name, qty: quantities.get(product._id.toString()), price: product.price })),
      ...totals, total: totals.total, paymentMethod: "stripe", paymentStatus: "pending", status: "pending",
      address: { label: "Delivery", fullName: String(address.fullName).trim(), email: String(address.email || "").trim(), phone: String(address.phone).trim(), fullAddress: String(address.fullAddress).trim() },
      prescriptionIds: uniquePrescriptionIds,
    });

    const paymentIntent = await stripe.paymentIntents.create({
      amount: Math.round(totals.total * 100),
      currency: "inr",
      metadata: { orderType: "pharmacy", orderId: order._id.toString() },
    });

    order.stripePaymentIntentId = paymentIntent.id;
    await order.save();

    return res.status(201).json({ success: true, orderId: order._id.toString(), clientSecret: paymentIntent.client_secret, totals });
  } catch (error) {
    console.error("Stripe pharmacy order failed:", error);
    return res.status(500).json({ success: false, message: "Could not initialize payment." });
  }
}

async function createDummyPharmacyOrder(req, res) {
  const { items, address, prescriptionIds = [] } = req.body;
  if (!Array.isArray(items) || !items.length) return res.status(400).json({ message: "Add at least one product to the cart" });
  if (!address?.fullName?.trim() || !address?.phone?.trim() || !address?.fullAddress?.trim()) return res.status(400).json({ message: "Name, phone, and delivery address are required" });

  try {
    const quantities = new Map();
    for (const item of items) {
      const id = String(item.productId || "");
      const quantity = Number(item.quantity);
      if (!/^[a-f\d]{24}$/i.test(id) || !Number.isInteger(quantity) || quantity < 1) return res.status(400).json({ message: "Invalid product or quantity" });
      quantities.set(id, (quantities.get(id) || 0) + quantity);
    }
    const products = await Medicine.find({ _id: { $in: [...quantities.keys()] } });
    if (products.length !== quantities.size) return res.status(400).json({ message: "One or more products are no longer available" });
    
    // Check stock
    for (const product of products) {
      const quantity = quantities.get(product._id.toString());
      if (quantity > product.stock) return res.status(409).json({ message: `${product.name} has only ${product.stock} available` });
    }

    const subtotal = products.reduce((sum, product) => sum + product.price * quantities.get(product._id.toString()), 0);
    const totals = pharmacyTotals(subtotal);

    // Create order marked as PAID immediately for dummy flow
    const order = await Order.create({
      patientId: req.userId, orderType: "pharmacy",
      items: products.map((product) => ({ productId: product._id.toString(), name: product.name, qty: quantities.get(product._id.toString()), price: product.price })),
      ...totals, total: totals.total, paymentMethod: "dummy", paymentStatus: "paid", status: "confirmed",
      address: { label: "Delivery", fullName: String(address.fullName).trim(), email: String(address.email || "").trim(), phone: String(address.phone).trim(), fullAddress: String(address.fullAddress).trim() },
      prescriptionIds,
      trackingHistory: [{ status: "Confirmed", note: "Order placed using dummy payment." }]
    });

    // Decrement stock
    for (const product of products) {
      const quantity = quantities.get(product._id.toString());
      await Medicine.findByIdAndUpdate(product._id, { $inc: { stock: -quantity } });
    }

    return res.status(201).json({ success: true, orderId: order._id.toString(), totals });
  } catch (error) {
    console.error("Dummy pharmacy order failed:", error);
    return res.status(500).json({ success: false, message: "Could not place order." });
  }
}

module.exports = { createPaymentOrder, verifyPayment, paymentWebhook, createRazorpayPharmacyOrder, verifyRazorpayPharmacyPayment, failRazorpayPharmacyPayment, createStripePharmacyOrder, createDummyPharmacyOrder };

function pharmacyTotals(subtotal) {
  const taxRate = Math.max(0, Number(process.env.PHARMACY_TAX_RATE || 0));
  const delivery = Math.max(0, Number(process.env.PHARMACY_DELIVERY_FEE || 0));
  const freeDeliveryAt = Number(process.env.PHARMACY_FREE_DELIVERY_AT || 0);
  const deliveryFee = freeDeliveryAt > 0 && subtotal >= freeDeliveryAt ? 0 : delivery;
  const tax = Math.round(subtotal * taxRate) / 100;
  return { subtotal, deliveryFee, tax, total: Math.round((subtotal + deliveryFee + tax) * 100) / 100 };
}

async function createRazorpayPharmacyOrder(req, res) {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) return res.status(503).json({ success: false, message: "Razorpay is not configured. Add test keys to the backend environment." });
  const { items, address, prescriptionIds = [] } = req.body;
  if (!Array.isArray(items) || !items.length || items.length > 50) return res.status(400).json({ message: "Add at least one product to the cart" });
  if (!address?.fullName?.trim() || !address?.phone?.trim() || !address?.fullAddress?.trim()) return res.status(400).json({ message: "Name, phone, and delivery address are required" });

  let order;
  try {
    const quantities = new Map();
    for (const item of items) {
      const id = String(item.productId || "");
      const quantity = Number(item.quantity);
      if (!/^[a-f\d]{24}$/i.test(id) || !Number.isInteger(quantity) || quantity < 1 || quantity > 100) return res.status(400).json({ message: "Invalid product or quantity" });
      quantities.set(id, (quantities.get(id) || 0) + quantity);
    }
    const products = await Medicine.find({ _id: { $in: [...quantities.keys()] } });
    if (products.length !== quantities.size) return res.status(400).json({ message: "One or more products are no longer available" });
    for (const product of products) {
      const quantity = quantities.get(product._id.toString());
      if (quantity > product.stock) return res.status(409).json({ message: `${product.name} has only ${product.stock} available` });
    }
    const prescriptionRequired = products.some((product) => product.requiresPrescription);
    const uniquePrescriptionIds = [...new Set(prescriptionIds.map(String))];
    if (prescriptionRequired) {
      if (!Array.isArray(prescriptionIds)) return res.status(400).json({ message: "Prescription references must be a list" });
      if (!uniquePrescriptionIds.length) return res.status(400).json({ message: "A valid prescription is required for products in this cart" });
      const approved = await PrescriptionUpload.countDocuments({ _id: { $in: uniquePrescriptionIds }, patientId: req.userId, status: "approved" });
      if (approved !== uniquePrescriptionIds.length) return res.status(400).json({ message: "Only prescriptions approved for your account can be used" });
    }
    const subtotal = products.reduce((sum, product) => sum + product.price * quantities.get(product._id.toString()), 0);
    const totals = pharmacyTotals(subtotal);
    order = await Order.create({
      patientId: req.userId, orderType: "pharmacy",
      items: products.map((product) => ({ productId: product._id.toString(), name: product.name, qty: quantities.get(product._id.toString()), price: product.price })),
      ...totals, total: totals.total, paymentMethod: "razorpay", paymentStatus: "pending", status: "pending",
      address: { label: "Delivery", fullName: String(address.fullName).trim(), email: String(address.email || "").trim(), phone: String(address.phone).trim(), fullAddress: String(address.fullAddress).trim() },
      prescriptionIds: uniquePrescriptionIds,
    });
    const response = await axios.post("https://api.razorpay.com/v1/orders", {
      amount: Math.round(totals.total * 100), currency: "INR", receipt: `med-${order._id.toString()}`,
      notes: { mediscribeOrderId: order._id.toString(), patientId: String(req.userId) },
    }, { auth: { username: keyId, password: keySecret }, timeout: 15000 });
    order.razorpayOrderId = response.data.id;
    await order.save();
    return res.status(201).json({ success: true, orderId: order._id.toString(), razorpayOrderId: response.data.id, keyId, amount: response.data.amount, currency: response.data.currency, totals });
  } catch (error) {
    if (order) { order.paymentStatus = "failed"; await order.save().catch(() => {}); }
    console.error("Razorpay order initialization failed:", error.response?.data || error.message);
    return res.status(502).json({ success: false, message: "Could not initialize payment. Please try again." });
  }
}

async function verifyRazorpayPharmacyPayment(req, res) {
  const { orderId, razorpay_order_id: razorpayOrderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = req.body;
  if (!orderId || !razorpayOrderId || !paymentId || !signature) return res.status(400).json({ message: "Payment verification fields are required" });
  try {
    let order = await Order.findOne({ _id: orderId, patientId: req.userId, orderType: "pharmacy" });
    if (!order) return res.status(404).json({ message: "Order not found" });
    if (order.paymentStatus === "paid") return res.json({ success: true, orderId: order._id.toString(), message: "Payment already verified" });
    if (order.paymentStatus !== "pending" || !order.razorpayOrderId || order.razorpayOrderId !== razorpayOrderId) return res.status(400).json({ message: "Payment does not match a pending order" });
    const expected = crypto.createHmac("sha256", process.env.RAZORPAY_KEY_SECRET || "").update(`${razorpayOrderId}|${paymentId}`).digest("hex");
    const actualBuffer = Buffer.from(String(signature));
    const expectedBuffer = Buffer.from(expected);
    if (actualBuffer.length !== expectedBuffer.length || !crypto.timingSafeEqual(actualBuffer, expectedBuffer)) return res.status(400).json({ message: "Payment signature is invalid" });

    order = await Order.findOneAndUpdate(
      { _id: order._id, patientId: req.userId, paymentStatus: "pending", razorpayOrderId },
      { $set: { paymentStatus: "processing" } }, { new: true }
    );
    if (!order) {
      const latest = await Order.findOne({ _id: orderId, patientId: req.userId });
      if (latest?.paymentStatus === "paid") return res.json({ success: true, orderId: latest._id.toString(), message: "Payment already verified" });
      return res.status(409).json({ message: "This order is already being verified or is no longer payable" });
    }

    const decremented = [];
    for (const item of order.items) {
      const result = await Medicine.updateOne({ _id: item.productId, stock: { $gte: item.qty } }, { $inc: { stock: -item.qty } });
      if (!result.modifiedCount) {
        for (const previous of decremented) await Medicine.updateOne({ _id: previous.productId }, { $inc: { stock: previous.qty } });
        order.paymentStatus = "failed";
        await order.save();
        return res.status(409).json({ message: `Insufficient stock for ${item.name}; contact support for payment reversal` });
      }
      decremented.push(item);
    }
    order.paymentStatus = "paid";
    order.paymentMethod = "razorpay";
    order.razorpayPaymentId = paymentId;
    order.razorpaySignature = signature;
    order.status = "confirmed";
    order.trackingHistory.push({ status: "Payment Confirmed", note: "Payment signature verified by the server" });
    await order.save();
    const Cart = require("../models/Cart");
    await Cart.findOneAndUpdate({ userId: req.userId }, { $set: { items: [] } });
    return res.json({ success: true, orderId: order._id.toString(), message: "Payment verified" });
  } catch (error) {
    console.error("Razorpay verification failed:", error.message);
    if (req.body?.orderId) await Order.updateOne({ _id: req.body.orderId, patientId: req.userId, paymentStatus: "processing" }, { $set: { paymentStatus: "failed" } }).catch(() => {});
    return res.status(500).json({ message: "Payment verification failed" });
  }
}

async function failRazorpayPharmacyPayment(req, res) {
  try {
    const order = await Order.findOne({ _id: req.body.orderId, patientId: req.userId, orderType: "pharmacy", paymentStatus: "pending" });
    if (!order) return res.status(404).json({ message: "Pending order not found" });
    order.paymentStatus = "failed";
    if (req.body.paymentId) order.razorpayPaymentId = String(req.body.paymentId);
    order.trackingHistory.push({ status: "Payment Failed", note: "Customer or gateway reported payment failure" });
    await order.save();
    return res.json({ success: true, orderId: order._id.toString(), paymentStatus: order.paymentStatus });
  } catch (error) { return res.status(500).json({ message: "Could not record payment failure" }); }
}

module.exports.createRazorpayPharmacyOrder = createRazorpayPharmacyOrder;
module.exports.verifyRazorpayPharmacyPayment = verifyRazorpayPharmacyPayment;
module.exports.failRazorpayPharmacyPayment = failRazorpayPharmacyPayment;
