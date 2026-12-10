const Cart = require("../models/Cart");
const Medicine = require("../models/Medicine");

function publicCart(cart) {
  const items = (cart?.items || []).filter((item) => item.productId).map((item) => ({
      product: {
        id: item.productId._id.toString(), name: item.productId.name,
        category: item.productId.category, price: item.productId.price,
        mrp: item.productId.mrp, imageUrl: item.productId.imageUrl,
        fallbackImageUrl: item.productId.fallbackImageUrl,
        stock: item.productId.stock, requiresPrescription: item.productId.requiresPrescription,
      },
      quantity: item.quantity,
    }));
  const subtotal = items.reduce((sum, item) => sum + item.product.price * item.quantity, 0);
  const rate = Math.max(0, Number(process.env.PHARMACY_TAX_RATE || 0));
  const fee = Math.max(0, Number(process.env.PHARMACY_DELIVERY_FEE || 0));
  const threshold = Number(process.env.PHARMACY_FREE_DELIVERY_AT || 0);
  const deliveryFee = threshold > 0 && subtotal >= threshold ? 0 : fee;
  const tax = Math.round(subtotal * rate) / 100;
  return { items, totals: { subtotal, deliveryFee, tax, total: Math.round((subtotal + deliveryFee + tax) * 100) / 100 } };
}

async function loadCart(userId) {
  const cart = await Cart.findOne({ userId }).populate("items.productId");
  return publicCart(cart);
}

async function getCart(req, res) {
  try { return res.json({ cart: await loadCart(req.userId) }); }
  catch (error) { console.error("Cart load failed:", error); return res.status(500).json({ message: "Could not load cart" }); }
}

async function setCartItem(req, res) {
  const { productId } = req.params;
  const quantity = Number(req.body.quantity ?? 1);
  if (!Number.isInteger(quantity) || quantity < 1) return res.status(400).json({ message: "Quantity must be a positive integer" });
  try {
    const product = await Medicine.findById(productId);
    if (!product) return res.status(404).json({ message: "Product not found" });
    if (quantity > product.stock) return res.status(409).json({ message: `Only ${product.stock} available`, stock: product.stock });
    const cart = await Cart.findOneAndUpdate(
      { userId: req.userId, "items.productId": product._id },
      { $set: { "items.$.quantity": quantity } },
      { new: true }
    ) || await Cart.findOneAndUpdate(
      { userId: req.userId },
      { $setOnInsert: { userId: req.userId }, $push: { items: { productId: product._id, quantity } } },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );
    return res.json({ cart: await loadCart(req.userId) });
  } catch (error) {
    console.error("Cart update failed:", error);
    return res.status(500).json({ message: "Could not update cart" });
  }
}

async function removeCartItem(req, res) {
  try {
    await Cart.updateOne({ userId: req.userId }, { $pull: { items: { productId: req.params.productId } } });
    return res.json({ cart: await loadCart(req.userId) });
  } catch (error) { return res.status(500).json({ message: "Could not remove cart item" }); }
}

async function clearCart(req, res) {
  try {
    await Cart.findOneAndUpdate({ userId: req.userId }, { $set: { items: [] } }, { upsert: true, new: true, setDefaultsOnInsert: true });
    return res.json({ cart: { items: [] } });
  } catch (error) { return res.status(500).json({ message: "Could not clear cart" }); }
}

module.exports = { getCart, setCartItem, removeCartItem, clearCart };
