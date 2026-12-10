const express = require("express");
const { createPrescription, getMyPrescriptions, getPrescription } = require("../controllers/prescriptionController");
const { requireAuth, requireDoctor } = require("../middleware/authMiddleware");
const multer = require("multer");
const { uploadPharmacyPrescription, listPharmacyPrescriptions, getPharmacyPrescriptionFile, reviewPharmacyPrescription } = require("../controllers/prescriptionController");

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 }, fileFilter: (_req, file, cb) => {
  const allowed = ["application/pdf", "image/jpeg", "image/png", "image/webp"];
  cb(allowed.includes(file.mimetype) ? null : new Error("Prescription must be a PDF, JPEG, PNG, or WebP"), allowed.includes(file.mimetype));
} });

router.post("/pharmacy", requireAuth, upload.single("prescription"), uploadPharmacyPrescription);
router.get("/pharmacy/mine", requireAuth, listPharmacyPrescriptions);
router.get("/pharmacy/:id/file", requireAuth, getPharmacyPrescriptionFile);
router.post("/pharmacy/:id/review", requireAuth, reviewPharmacyPrescription);

router.post("/", requireDoctor, createPrescription);
router.get("/mine", requireAuth, getMyPrescriptions);
router.get("/:id", requireAuth, getPrescription);

module.exports = router;
