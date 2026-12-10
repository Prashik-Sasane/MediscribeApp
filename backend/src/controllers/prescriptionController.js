const Prescription = require("../models/Prescription");
const Appointment = require("../models/Appointment");
const DoctorAccount = require("../models/DoctorAccount");
const PrescriptionUpload = require("../models/PrescriptionUpload");

// POST /api/prescriptions  (doctor only)
async function createPrescription(req, res) {
  const { appointmentId, patientId, medicines, notes } = req.body;
  if (!appointmentId || !patientId)
    return res.status(400).json({ message: "appointmentId and patientId are required" });

  const appt = await Appointment.findById(appointmentId);
  if (!appt) return res.status(404).json({ message: "Appointment not found" });
  if (appt.doctorId.toString() !== req.userId)
    return res.status(403).json({ message: "Forbidden" });

  const doc = await DoctorAccount.findById(req.userId).select("name");

  const presc = await Prescription.create({
    appointmentId,
    patientId,
    doctorId: req.userId,
    doctorName: doc ? doc.name : "",
    medicines: medicines || [],
    notes: notes || "",
  });

  // Optionally stamp prescriptionText on appointment
  if (medicines && medicines.length) {
    const summary = medicines.map((m) => `${m.name} ${m.dose} for ${m.duration}`).join("; ");
    appt.prescriptionText = summary;
    await appt.save();
  }

  return res.status(201).json({ prescription: prescPublic(presc) });
}

// GET /api/prescriptions/mine  (patient)
async function getMyPrescriptions(req, res) {
  const list = await Prescription.find({ patientId: req.userId })
    .sort({ createdAt: -1 });
  return res.json({ prescriptions: list.map(prescPublic) });
}

// GET /api/prescriptions/:id
async function getPrescription(req, res) {
  const presc = await Prescription.findById(req.params.id);
  if (!presc) return res.status(404).json({ message: "Prescription not found" });

  const isOwner =
    presc.patientId.toString() === req.userId ||
    presc.doctorId.toString() === req.userId;
  if (!isOwner) return res.status(403).json({ message: "Forbidden" });

  return res.json({ prescription: prescPublic(presc) });
}

function prescPublic(p) {
  return {
    id: p._id.toString(),
    appointmentId: p.appointmentId.toString(),
    patientId: p.patientId.toString(),
    doctorId: p.doctorId.toString(),
    doctorName: p.doctorName,
    medicines: p.medicines,
    notes: p.notes,
    createdAt: p.createdAt,
  };
}

module.exports = { createPrescription, getMyPrescriptions, getPrescription };

async function uploadPharmacyPrescription(req, res) {
  if (!req.file) return res.status(400).json({ message: "Choose a prescription file" });
  const upload = await PrescriptionUpload.create({
    patientId: req.userId, fileName: req.file.originalname,
    mimeType: req.file.mimetype, fileData: req.file.buffer,
  });
  return res.status(201).json({ prescription: prescriptionUploadPublic(upload) });
}

async function listPharmacyPrescriptions(req, res) {
  const records = await PrescriptionUpload.find({ patientId: req.userId }).sort({ createdAt: -1 });
  return res.json({ prescriptions: records.map(prescriptionUploadPublic) });
}

async function getPharmacyPrescriptionFile(req, res) {
  const record = await PrescriptionUpload.findById(req.params.id).select("+fileData");
  if (!record) return res.status(404).json({ message: "Prescription not found" });
  if (record.patientId.toString() !== req.userId && !["doctor", "admin"].includes(req.role)) return res.status(403).json({ message: "Forbidden" });
  res.set("Content-Type", record.mimeType);
  res.set("Content-Disposition", `inline; filename="${record.fileName.replace(/[\r\n"\\]/g, "_")}"`);
  return res.send(record.fileData);
}

async function reviewPharmacyPrescription(req, res) {
  if (!["doctor", "admin"].includes(req.role)) return res.status(403).json({ message: "Only a clinician or administrator can review prescriptions" });
  const { status, note = "" } = req.body;
  if (!["approved", "rejected"].includes(status)) return res.status(400).json({ message: "Review status must be approved or rejected" });
  const record = await PrescriptionUpload.findByIdAndUpdate(req.params.id, { status, reviewedBy: req.userId, reviewNote: String(note).slice(0, 500) }, { new: true });
  if (!record) return res.status(404).json({ message: "Prescription not found" });
  return res.json({ prescription: prescriptionUploadPublic(record) });
}

function prescriptionUploadPublic(p) {
  return { id: p._id.toString(), fileName: p.fileName, status: p.status, reviewNote: p.reviewNote, createdAt: p.createdAt };
}

module.exports.uploadPharmacyPrescription = uploadPharmacyPrescription;
module.exports.listPharmacyPrescriptions = listPharmacyPrescriptions;
module.exports.getPharmacyPrescriptionFile = getPharmacyPrescriptionFile;
module.exports.reviewPharmacyPrescription = reviewPharmacyPrescription;
