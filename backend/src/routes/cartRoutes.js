const express = require("express");
const { requireAuth } = require("../middleware/authMiddleware");
const { getCart, setCartItem, removeCartItem, clearCart } = require("../controllers/cartController");

const router = express.Router();
router.use(requireAuth);
router.get("/", getCart);
router.post("/items/:productId", setCartItem);
router.put("/items/:productId", setCartItem);
router.delete("/items/:productId", removeCartItem);
router.delete("/", clearCart);
module.exports = router;
