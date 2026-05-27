import express from "express";
import path from "path";
import dotenv from "dotenv";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Type, Modality, GenerateVideosOperation } from "@google/genai";

// Initialize environment variables
dotenv.config();

const app = express();
const PORT = 3000;

// Initialize standard Google GenAI Client
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    }
  }
});

// Helper to obtain a resilient client using either custom or default credentials
function getAiClient(req: any) {
  const customKey = req.headers['x-custom-api-key'] || req.query.customApiKey || req.body.customApiKey;
  const keyStr = typeof customKey === 'string' ? customKey.trim() : undefined;
  
  if (keyStr && keyStr.length > 5) {
    return new GoogleGenAI({
      apiKey: keyStr,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build-custom',
        }
      }
    });
  }
  return ai;
}

function getApiKeyToUse(req: any) {
  const customKey = req.headers['x-custom-api-key'] || req.query.customApiKey || req.body.customApiKey;
  const keyStr = typeof customKey === 'string' ? customKey.trim() : undefined;
  return (keyStr && keyStr.length > 5) ? keyStr : process.env.GEMINI_API_KEY;
}

// JSON request body parser
app.use(express.json());

// API: Check Health
app.get("/api/health", (req, res) => {
  res.json({ status: "ok", message: "StudioPub AI backend is live!" });
});

// API: Generate structured ad script
app.post("/api/generate-script", async (req, res) => {
  try {
    const { name, description, targetAudience, tone } = req.body;
    if (!name || !description) {
      return res.status(400).json({ error: "Le nom et la description du produit sont obligatoires." });
    }

    const client = getAiClient(req);

    const promptMessage = `Génère un script de publicité vidéo captivant pour le produit ou service suivant :
Nom du produit/service : ${name}
Description : ${description}
Public cible : ${targetAudience || 'Grand public'}
Ton souhaité : ${tone || 'professionnel et dynamique'}

Le script doit être entièrement rédigé en français. Il doit contenir un titre, une accroche ("hook") forte, une série de 3 à 4 scènes détaillées constituant le corps de la publicité, et un appel à l'action ("call to action") percutant à la fin.

Chaque scène doit comporter :
1. sceneNumber: numéro séquentiel.
2. visualPrompt: description visuelle ultra-détaillée et de style cinématographique en ANGLAIS (idéal pour les modèles d'IA comme Veo ou Imagen) décrivant l'action d'une personne qui présente le produit (ex: 'A smiling young tech-savvy presenter holding a phone, pointing at the screen, modern warm office workspace, cinematic volumetric lighting, 8k resolution, photorealistic').
3. spokenText: le texte parlé par le présentateur en français.
4. onScreenText: un court texte à suspendre ou à incruster à l'écran en français.
5. soundEffect: description de l'ambiance sonore ou des bruitages.
6. durationSeconds: temps estimé de la scène en secondes (entre 3 et 8 secondes).`;

    const response = await client.models.generateContent({
      model: "gemini-3.5-flash",
      contents: promptMessage,
      config: {
        systemInstruction: "Tu es un directeur de création publicitaire expert international. Tu conçois des publicités accrocheuses, rythmées et mémorables. Tu structures toujours tes réponses au format JSON de façon impeccable, et tu rédiges les parties parlées dans un français naturel et vendeur.",
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          required: ["productName", "campaignTitle", "hook", "scenes", "callToAction"],
          properties: {
            productName: { type: Type.STRING },
            campaignTitle: { type: Type.STRING },
            hook: { type: Type.STRING, description: "Accroche accrocheuse pour le début de la vidéo" },
            scenes: {
              type: Type.ARRAY,
              description: "Séquence de scènes décrivant la publicité",
              items: {
                type: Type.OBJECT,
                required: ["sceneNumber", "visualPrompt", "spokenText", "onScreenText", "soundEffect", "durationSeconds"],
                properties: {
                  sceneNumber: { type: Type.INTEGER },
                  visualPrompt: { type: Type.STRING, description: "Detailed cinematic visual scene description in ENGLISH featuring a presenter representing the context" },
                  spokenText: { type: Type.STRING, description: "Voiceover dialogue or monologue spoken by the presenter in FRENCH" },
                  onScreenText: { type: Type.STRING, description: "Minimal text superimposed on screen in FRENCH" },
                  soundEffect: { type: Type.STRING, description: "Recommended sound effect, music cue, or ambient noise suggestion" },
                  durationSeconds: { type: Type.INTEGER, description: "Scene duration in seconds (between 3 and 8)" }
                }
              }
            },
            callToAction: { type: Type.STRING, description: "L'appel à l'action final percutant" }
          }
        }
      }
    });

    const text = response.text;
    if (!text) {
      throw new Error("Aucun texte généré par Gemini.");
    }

    const scriptData = JSON.parse(text);
    res.json(scriptData);
  } catch (error: any) {
    console.error("Error generating script:", error);
    res.status(500).json({ error: error.message || "Erreur lors de la génération du script." });
  }
});

// API: Synthesize French TTS Voiceover for a script scene
app.post("/api/generate-voiceover", async (req, res) => {
  try {
    const { text, voice = 'Kore' } = req.body;
    if (!text) {
      return res.status(400).json({ error: "Le texte parlé est requis." });
    }

    const client = getAiClient(req);

    // Call gemini-3.1-flash-tts-preview
    // prebuilt voices: 'Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr'
    const response = await client.models.generateContent({
      model: "gemini-3.1-flash-tts-preview",
      contents: [{ parts: [{ text: `Lis ceci de manière naturelle, professionnelle et chaleureuse en français : ${text}` }] }],
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: voice || 'Kore' },
          },
        },
      },
    });

    const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!base64Audio) {
      throw new Error("La synthèse vocale n'a pas renvoyé de flux audio valide.");
    }

    res.json({ audio: base64Audio, fallbackNeeded: false });
  } catch (error: any) {
    console.error("Error generating voiceover TTS:", error);
    // Be extrêmement resilient: trigger fallback for ANY error type (network, 500, 429, etc.) so user is never blocked
    const errorDetails = error?.message || error?.status || "Inconnue";
    return res.json({ 
      audio: null, 
      fallbackNeeded: true, 
      message: `La voix d'IA premium Gemini rencontre une indisponibilité ou limite temporaire (${errorDetails}). Déclenchement automatique de la synthèse vocale système locale.`
    });
  }
});

// API: Start video generation via Veo 3.1
app.post("/api/generate-video", async (req, res) => {
  try {
    const { prompt, aspectRatio = '16:9', resolution = '720p' } = req.body;
    if (!prompt) {
      return res.status(400).json({ error: "Le prompt visuel pour la vidéo est requis." });
    }

    console.log("Launching video generation for prompt:", prompt);

    const client = getAiClient(req);

    const operation = await client.models.generateVideos({
      model: 'veo-3.1-lite-generate-preview',
      prompt: prompt,
      config: {
        numberOfVideos: 1,
        resolution: resolution as '720p' | '1080p',
        aspectRatio: aspectRatio as '16:9' | '9:16'
      }
    });

    res.json({ operationName: operation.name });
  } catch (error: any) {
    console.error("Error starting video generation:", error);
    const errString = typeof error === 'object' ? JSON.stringify(error) : String(error);
    const isQuotaError = errString.includes("429") || errString.includes("RESOURCE_EXHAUSTED") || errString.includes("quota") || error?.status === "RESOURCE_EXHAUSTED" || error?.code === 429;
    
    if (isQuotaError) {
      return res.status(429).json({
        error: "QUOTA_EXHAUSTED",
        message: "Vous avez atteint la limite de quota (429) de l'API Veo de Google. Le studio a activé l'Acteur Virtuel interactif en mode Simulation pour que vous puissiez continuer !"
      });
    }
    
    res.status(500).json({ error: error.message || "Erreur lors du démarrage du rendu vidéo." });
  }
});

// API: Poll video generation status
app.post("/api/video-status", async (req, res) => {
  try {
    const { operationName } = req.body;
    if (!operationName) {
      return res.status(400).json({ error: "Le nom de l'opération est requis." });
    }

    const client = getAiClient(req);

    const op = new GenerateVideosOperation();
    op.name = operationName;
    const updated = await client.operations.getVideosOperation({ operation: op });

    res.json({
      done: updated.done,
      error: updated.error || null
    });
  } catch (error: any) {
    console.error("Error polling video operation:", error);
    res.status(500).json({ error: error.message || "Erreur lors de la récupération du statut." });
  }
});

// API: Stream / download final video by proxying to Gemini servers
app.get("/api/video-download", async (req, res) => {
  try {
    const operationName = req.query.operationName as string;
    if (!operationName) {
      return res.status(400).json({ error: "Le paramètre operationName est requis." });
    }

    const client = getAiClient(req);

    const op = new GenerateVideosOperation();
    op.name = operationName;
    const updated = await client.operations.getVideosOperation({ operation: op });

    const uri = updated.response?.generatedVideos?.[0]?.video?.uri;
    if (!uri) {
      return res.status(404).json({ error: "La vidéo n'est pas encore prête ou l'URI est introuvable." });
    }

    const apiKey = getApiKeyToUse(req);
    if (!apiKey) {
      return res.status(500).json({ error: "La clé de l'API Gemini est introuvable." });
    }

    const videoRes = await fetch(uri, {
      headers: { 'x-goog-api-key': apiKey },
    });

    if (!videoRes.ok) {
      throw new Error(`Erreur lors du chargement de la vidéo : ${videoRes.statusText}`);
    }

    res.setHeader('Content-Type', 'video/mp4');

    const reader = videoRes.body?.getReader();
    if (reader) {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        res.write(value);
      }
      res.end();
    } else {
      const buffer = await videoRes.arrayBuffer();
      res.send(Buffer.from(buffer));
    }
  } catch (error: any) {
    console.error("Error during video proxy download:", error);
    res.status(500).json({ error: error.message || "Erreur lors du téléchargement de la vidéo." });
  }
});

// Start dev environment integration or production serve
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`[StudioPub AI] Server live on http://localhost:${PORT}`);
  });
}

startServer();
