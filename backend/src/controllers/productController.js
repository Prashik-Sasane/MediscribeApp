const Medicine = require("../models/Medicine");

async function listProducts(req, res) {
  try {
    const { category, q, tag, minPrice, maxPrice, page = 1, limit = 50, sort = "newest", inStock } = req.query;

    const query = {};
    
    // Filter by category
    if (category && category !== "All") {
      query.category = category === "Medical Devices" ? "Devices" : category;
    }
    
    // Filter by tag
    if (tag) {
      query.tags = tag;
    }

    if (inStock === "true") query.stock = { $gt: 0 };
    
    // Filter by price range
    if (minPrice || maxPrice) {
      query.price = {};
      if (minPrice) query.price.$gte = Number(minPrice);
      if (maxPrice) query.price.$lte = Number(maxPrice);
    }
    
    // Text search
    if (q && q.trim()) {
      query.$or = [
        { name: { $regex: q, $options: "i" } },
        { category: { $regex: q, $options: "i" } },
        { tags: { $regex: q, $options: "i" } }
      ];
    }

    const pageNumber = Math.max(1, Number(page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(limit) || 50));
    const skip = (pageNumber - 1) * pageSize;
    const sortMap = { newest: { createdAt: -1 }, name: { name: 1 }, "price-asc": { price: 1 }, "price-desc": { price: -1 } };
    const sortBy = sortMap[sort] || sortMap.newest;
    
    // Fetch products and total count in parallel
    const [products, total] = await Promise.all([
      Medicine.find(query)
        .skip(skip)
        .limit(pageSize)
        .sort(sortBy),
      Medicine.countDocuments(query)
    ]);

    return res.json({
      products: products.map(productPublic),
      pagination: {
        page: pageNumber,
        limit: pageSize,
        total,
        pages: Math.ceil(total / pageSize)
      }
    });
  } catch (error) {
    console.error("Error fetching products:", error);
    return res.status(500).json({ message: "Failed to fetch products" });
  }
}

function productPublic(m) {
  return {
    id: m._id.toString(),
    name: m.name,
    category: m.category,
    price: m.price,
    mrp: m.mrp,
    imageUrl: m.imageUrl,
    fallbackImageUrl: m.fallbackImageUrl,
    stock: m.stock,
    requiresPrescription: m.requiresPrescription,
    tags: m.tags,
    createdAt: m.createdAt,
  };
}

module.exports = { listProducts };
