import { GoogleGenAI } from "@google/genai";

let _ai: GoogleGenAI | null = null;

function getAI(): GoogleGenAI {
  if (!_ai) {
    const apiKey = (process.env.GOOGLE_API_KEY || process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey) {
      // Log all env vars starting with GOOGLE or GEMINI for debugging
      const relevant = Object.keys(process.env).filter(k => k.startsWith('GOOGLE') || k.startsWith('GEMINI'));
      throw new Error(`GOOGLE_API_KEY environment variable is not set. Found env keys: ${relevant.join(', ') || '(none)'}`);
    }
    _ai = new GoogleGenAI({ apiKey });
  }
  return _ai;
}

export interface RepairResult {
  imageBuffer: Buffer;
  mimeType: string;
  text?: string;
}

export async function repairImage(
  imageBuffer: Buffer,
  mimeType: string,
  prompt: string,
  model: string
): Promise<RepairResult> {
  const base64Image = imageBuffer.toString("base64");

  const response = await getAI().models.generateContent({
    model,
    contents: [
      { text: prompt },
      { inlineData: { mimeType, data: base64Image } },
    ],
    config: {
      responseModalities: ['TEXT', 'IMAGE'],
    },
  });

  const parts = response.candidates?.[0]?.content?.parts;
  if (!parts) {
    throw new Error("No response parts from Gemini API");
  }

  let textContent: string | undefined;
  for (const part of parts) {
    if (part.text) {
      textContent = part.text;
    }
    if (part.inlineData) {
      return {
        imageBuffer: Buffer.from(part.inlineData.data!, "base64"),
        mimeType: part.inlineData.mimeType || "image/png",
        text: textContent,
      };
    }
  }

  throw new Error("No image returned from Gemini API");
}
