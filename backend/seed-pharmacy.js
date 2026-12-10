require("dotenv").config();
const mongoose = require("mongoose");
const Medicine = require("./src/models/Medicine");
const catalog = require("./src/data/pharmacyCatalog");

async function seed() {
  if (!process.env.MONGO_URI) throw new Error("MONGO_URI is required");
  await mongoose.connect(process.env.MONGO_URI);
  for (const product of catalog) {
    // Preserve admin-managed price and stock when a product already exists.
    await Medicine.updateOne(
      { name: product.name },
      { $set: { imageUrl: product.imageUrl, fallbackImageUrl: product.fallbackImageUrl || "", category: product.category, requiresPrescription: product.requiresPrescription, tags: product.tags }, $setOnInsert: { price: product.price, mrp: product.mrp, stock: product.stock } },
      { upsert: true }
    );
  }
  console.log(`Pharmacy catalog ready: ${catalog.length} products (existing prices and stock preserved)`);
  await mongoose.disconnect();
}

seed().catch(async (error) => { console.error(error); await mongoose.disconnect(); process.exitCode = 1; });
