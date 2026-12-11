let _ai = null;
let _fileTypeFromBuffer = null;

async function getAI() {
  if (_ai) return _ai;
  // @google/genai is ESM; use dynamic import from CommonJS.
  const mod = await import("@google/genai");
  const { GoogleGenAI } = mod;
  _ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  return _ai;
}

async function getFileTypeFromBuffer() {
  if (_fileTypeFromBuffer) return _fileTypeFromBuffer;
  // file-type is ESM; use dynamic import from CommonJS.
  const mod = await import("file-type");
  _fileTypeFromBuffer = mod.fileTypeFromBuffer;
  return _fileTypeFromBuffer;
}

function requireGeminiKey() {
  const key = process.env.GEMINI_API_KEY;
  if (!key) {
    const err = new Error("Missing GEMINI_API_KEY on backend");
    err.statusCode = 500;
    throw err;
  }
  return key;
}

function prescriptionPrompt() {
  return `
You are a highly skilled medical document analyst specializing in digitizing prescriptions.

TASK:
Analyze the provided image and extract medical information into a structured JSON format.

GUIDELINES:
1. Extract the doctor's name, hospital/clinic details, patient information, and the list of prescribed medicines.
2. For each medicine, identify the name, dosage (e.g., 500mg), frequency (e.g., twice a day), and any specific instructions (e.g., after food).
3. If the image is clearly NOT a medical document (e.g., a photo of a landscape, a cat, or a non-medical receipt), set the "error" field with a helpful message.
4. Do NOT invent information. If a field is missing, use "Not mentioned".
5. Use "application/json" format.

OUTPUT JSON SCHEMA:
{
  "success": true,
  "doctor": "Doctor Name or Not mentioned",
  "hospital": "Hospital/Clinic Name or Not mentioned",
  "patient": "Patient Name or Not mentioned",
  "date": "Date or Not mentioned",
  "medicines": [
    {
      "name": "Medicine name",
      "dosage": "Dosage/Strength",
      "frequency": "Frequency",
      "instructions": "Instructions",
      "duration": "Duration if mentioned"
    }
  ],
  "notes": "Additional notes or Not mentioned",
  "error": null
}

If no medical information can be found at all, set "success" to false and provide an error message in the "error" field.
`.trim();
}

// POST /api/gemini/prescription
async function analyzePrescriptionFromImage(req, res) {
  try {
    requireGeminiKey();

    if (!req.file || !req.file.buffer) {
      return res.status(400).json({ error: "Missing image file (field name: image)" });
    }

    let mimeType = req.file.mimetype || "";
    if (!mimeType || mimeType === "application/octet-stream") {
      try {
        const ft = await getFileTypeFromBuffer();
        const detected = await ft(req.file.buffer);
        if (detected?.mime) {
          mimeType = detected.mime;
        }
      } catch (_) {}
    }
    if (!mimeType || mimeType === "application/octet-stream") {
      mimeType = "image/jpeg";
    }
    if (!mimeType.startsWith("image/")) {
      return res.status(400).json({
        error: "Unsupported upload type. Please upload a JPG/PNG image.",
        details: { mimeType },
      });
    }
    const base64 = req.file.buffer.toString("base64");

    const ai = await getAI();
    const model = process.env.GEMINI_MODEL || "gemini-2.0-flash";

    const result = await ai.models.generateContent({
      model,
      contents: [
        {
          role: "user",
          parts: [
            { text: prescriptionPrompt() },
            { inlineData: { mimeType, data: base64 } },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: "application/json",
      },
    });

    let outputText = result.text || "";
    // Clean up possible markdown wrappers if the model ignored instructions
    outputText = outputText.replace(/```json\n?/, "").replace(/\n?```/, "").trim();

    try {
      const parsed = JSON.parse(outputText);
      
      if (parsed.error && !parsed.medicines) {
        return res.json({
          success: false,
          error: parsed.error,
          text: outputText
        });
      }

      return res.json({
        ...parsed,
        success: true,
        text: outputText
      });
    } catch (e) {
      console.error("Failed to parse Gemini JSON:", outputText);
      return res.json({
        success: false,
        error: "The analysis produced an invalid result format. Please try again with a clearer image.",
        raw: outputText
      });
    }
  } catch (err) {
    console.error("Gemini Analysis Error:", err);
    return res.status(500).json({
      error: err.message || "Failed to analyze prescription",
      success: false
    });
  }
}

// POST /api/gemini/analyze-text
async function analyzeText(req, res) {
  try {
    requireGeminiKey();
    const { text } = req.body;
    if (!text) return res.status(400).json({ error: "Missing text to analyze" });

    const ai = await getAI();
    const model = process.env.GEMINI_MODEL || "gemini-2.0-flash";

    const result = await ai.models.generateContent({
      model,
      contents: [
        {
          role: "user",
          parts: [{ text: `${prescriptionPrompt()}\n\nPRESCRIPTION TEXT TO ANALYZE:\n${text}` }],
        },
      ],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: "application/json",
      },
    });

    let outputText = result.text || "";
    outputText = outputText.replace(/```json\n?/, "").replace(/\n?```/, "").trim();

    try {
      const parsed = JSON.parse(outputText);
      return res.json({
        ...parsed,
        success: true,
        text: outputText
      });
    } catch (e) {
      console.error("Failed to parse Gemini Text JSON:", outputText);
      return res.json({
        success: false,
        error: "Text analysis failed to produce structured data.",
        raw: outputText
      });
    }
  } catch (err) {
    console.error("Gemini Text Analysis Error:", err);
    return res.status(500).json({
      error: err.message || "Failed to analyze prescription text",
      success: false
    });
  }
}

// GET /api/gemini/models
async function listModels(_req, res) {
  try {
    requireGeminiKey();
    const ai = await getAI();

    const pager = await ai.models.list();
    const models = [];
    for await (const m of pager) {
      models.push({
        name: m.name,
        supportedGenerationMethods: m.supportedGenerationMethods,
      });
      if (models.length >= 200) break;
    }

    return res.json({ models });
  } catch (err) {
    return res.status(500).json({ error: err.message || "Internal error" });
  }
}

module.exports = { analyzePrescriptionFromImage, analyzeText, listModels };

