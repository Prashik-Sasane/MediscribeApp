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
You are a medical prescription understanding assistant.

STRICT RULES:
- First, determine if the provided image is a medical prescription.
- If it is NOT a prescription, return ONLY this JSON:
  {"error": "The provided image does not appear to be a medical prescription. Please upload a clear photo of a prescription."}
- If it IS a prescription:
  - Extract ONLY what is clearly present.
  - DO NOT invent or guess missing information.
  - If something is missing, write "Not mentioned".
  - DO NOT add medical advice.
  - Output MUST be in VALID JSON format ONLY.
  - DO NOT wrap the JSON in markdown code blocks like \`\`\`json ... \`\`\`.

OUTPUT JSON FORMAT FOR VALID PRESCRIPTION (FOLLOW EXACTLY):
{
  "doctor": "Doctor Name or Not mentioned",
  "hospital": "Hospital Name or Not mentioned",
  "license": "License No or Not mentioned",
  "patient": "Name or Not mentioned",
  "age": "Age or Not mentioned",
  "gender": "Gender or Not mentioned",
  "date": "Date or Not mentioned",
  "medicines": [
    {
      "name": "Medicine name",
      "dosage": "Dosage",
      "frequency": "Frequency",
      "instructions": "Instructions"
    }
  ],
  "notes": "Notes or Not mentioned"
}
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
      generation_config: {
        temperature: 0.1,
        response_mime_type: "application/json",
      },
    });

    const outputText = result.text || "";
    try {
      const parsed = JSON.parse(outputText);
      return res.json({
        ...parsed,
        text: outputText,
        success: true
      });
    } catch (e) {
      return res.json({
        text: outputText,
        error: "Could not parse AI response as JSON",
        raw: outputText,
        success: false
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
      generation_config: {
        temperature: 0.1,
        response_mime_type: "application/json",
      },
    });

    const outputText = result.text || "";
    try {
      const parsed = JSON.parse(outputText);
      return res.json({
        ...parsed,
        text: outputText,
        success: true
      });
    } catch (e) {
      return res.json({
        text: outputText,
        error: "Could not parse AI response as JSON",
        raw: outputText,
        success: false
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

