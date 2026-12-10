const mongoose = require("mongoose");

const prescriptionUploadSchema = new mongoose.Schema({
  patientId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  fileName: { type: String, required: true },
  mimeType: { type: String, required: true },
  fileData: { type: Buffer, required: true, select: false },
  status: { type: String, enum: ["pending", "approved", "rejected"], default: "pending", index: true },
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  reviewNote: { type: String, default: "" },
}, { timestamps: true });

module.exports = mongoose.model("PrescriptionUpload", prescriptionUploadSchema);
