/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from "react";
import {
  Sparkles,
  Play,
  Pause,
  Loader2,
  Tv,
  Mic,
  Download,
  RefreshCw,
  FileText,
  Volume2,
  CheckCircle2,
  AlertTriangle,
  Layers,
  Film,
  ArrowRight,
  Edit2,
  Check,
  Video,
  Info,
  Clapperboard,
  Scissors
} from "lucide-react";
import { AdScript, Scene, VoiceOption, RenderStatesMap, VideoRenderState } from "./types";

const VOICES: { value: VoiceOption; label: string; description: string }[] = [
  { value: "Kore", label: "Kore (Chaleureuse & Professionnelle)", description: "Voix idéale pour les présentations de produits et services haut de gamme." },
  { value: "Puck", label: "Puck (Dynamique & Énergique)", description: "Voix rapide et vive, parfaite pour les publicités jeunes et technologiques." },
  { value: "Charon", label: "Charon (Profonde & Sensationnelle)", description: "Voix narrative intense, idéale pour le storytelling et l'automobile." },
  { value: "Fenrir", label: "Fenrir (Robuste & Engageante)", description: "Ton grave et rassurant pour les services financiers ou de sécurité." },
  { value: "Zephyr", label: "Zephyr (Claire & Apaisante)", description: "Idéal pour le bien-être, la santé, la nature et le bio." }
];

// Predefined template to play with immediately
const DEFAULT_PRODUCT = {
  name: "ThermoGlow Cups",
  description: "Un mug connecté intelligent en céramique d'art qui maintient votre boisson à la température parfaite de la première à la dernière gorgée. Il s'auto-chauffe et se synchronise avec votre smartphone pour personnaliser vos préférences de thé ou café.",
  targetAudience: "Professionnels créatifs, amateurs de café exigeants et freelances nomades.",
  tone: "dynamique, élégant et premium",
  voice: "Kore" as VoiceOption
};

export default function App() {
  // Input states
  const [productName, setProductName] = useState(DEFAULT_PRODUCT.name);
  const [description, setDescription] = useState(DEFAULT_PRODUCT.description);
  const [targetAudience, setTargetAudience] = useState(DEFAULT_PRODUCT.targetAudience);
  const [tone, setTone] = useState(DEFAULT_PRODUCT.tone);
  const [selectedVoice, setSelectedVoice] = useState<VoiceOption>(DEFAULT_PRODUCT.voice);

  // Script and App process states
  const [isGeneratingScript, setIsGeneratingScript] = useState(false);
  const [script, setScript] = useState<AdScript | null>(null);
  const [errorHeader, setErrorHeader] = useState<string | null>(null);

  // Direct editing of scenes
  const [editingSceneIdx, setEditingSceneIdx] = useState<number | null>(null);
  const [editedVisualPrompt, setEditedVisualPrompt] = useState("");
  const [editedSpokenText, setEditedSpokenText] = useState("");
  const [editedOnScreenText, setEditedOnScreenText] = useState("");

  // Media states
  const [audioUrls, setAudioUrls] = useState<{ [sceneNumber: number]: string }>({});
  const [audioLoading, setAudioLoading] = useState<{ [sceneNumber: number]: boolean }>({});
  const [playingAudio, setPlayingAudio] = useState<number | null>(null);
  const [currentAudioObj, setCurrentAudioObj] = useState<HTMLAudioElement | null>(null);

  // Fallbacks & Simulations
  const [localSpeechActiveMap, setLocalSpeechActiveMap] = useState<{ [sceneNumber: number]: boolean }>({});
  const [playingFallback, setPlayingFallback] = useState<number | null>(null);
  const [ttsNotification, setTtsNotification] = useState<string | null>(null);

  // Video renderer states
  const [videoRenderStates, setVideoRenderStates] = useState<RenderStatesMap>({});

  // Active scene selection for the master preview monitor
  const [activeSceneIdx, setActiveSceneIdx] = useState<number>(0);

  // Custom API Key states for quota resiliency
  const [customApiKey, setCustomApiKey] = useState<string>(() => {
    try {
      return localStorage.getItem("gemini_custom_api_key") || "";
    } catch {
      return "";
    }
  });
  const [showApiKeySetting, setShowApiKeySetting] = useState(false);
  const [tempApiKey, setTempApiKey] = useState(customApiKey);

  // Resilient API Call wrapper supporting custom API Keys
  const fetchWithApiKey = async (url: string, options: RequestInit = {}) => {
    const headers = {
      ...(options.headers || {}),
    } as Record<string, string>;

    if (customApiKey && customApiKey.trim() !== "") {
      headers["x-custom-api-key"] = customApiKey.trim();
    }

    return fetch(url, {
      ...options,
      headers,
    });
  };

  const saveCustomApiKey = (key: string) => {
    const cleaned = key.trim();
    setCustomApiKey(cleaned);
    try {
      localStorage.setItem("gemini_custom_api_key", cleaned);
    } catch (e) {
      console.error("Failed to persist custom api key:", e);
    }
  };

  // Fetch API health on load
  const [backendReady, setBackendReady] = useState<boolean | null>(null);

  useEffect(() => {
    fetch("/api/health")
      .then(res => res.json())
      .then(data => {
        if (data.status === "ok") {
          setBackendReady(true);
        } else {
          setBackendReady(false);
        }
      })
      .catch(() => setBackendReady(false));
  }, []);

  // Cleanup audios on unmount
  useEffect(() => {
    return () => {
      if (currentAudioObj) {
        currentAudioObj.pause();
      }
      // Revoke any created URLs
      Object.keys(audioUrls).forEach(key => {
        const url = audioUrls[Number(key)];
        if (url) {
          URL.revokeObjectURL(url);
        }
      });
    };
  }, [audioUrls, currentAudioObj]);

  const handleGenerateScript = async () => {
    if (!productName.trim() || !description.trim()) {
      setErrorHeader("Veuillez remplir au moins le nom du produit et sa description.");
      return;
    }

    setIsGeneratingScript(true);
    setErrorHeader(null);
    setScript(null);
    setVideoRenderStates({});
    setAudioUrls({});
    setActiveSceneIdx(0);

    try {
      const response = await fetchWithApiKey("/api/generate-script", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: productName,
          description,
          targetAudience,
          tone
        })
      });

      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.error || "Une erreur est survenue lors du calcul.");
      }

      const data: AdScript = await response.json();
      setScript(data);

      // Pre-initialize renderer states for each scene
      const initialRenders: RenderStatesMap = {};
      data.scenes.forEach(s => {
        initialRenders[s.sceneNumber] = {
          status: 'idle',
          progress: 0
        };
      });
      setVideoRenderStates(initialRenders);

    } catch (err: any) {
      setErrorHeader(err.message || "Impossible de communiquer avec le générateur de publicité.");
    } finally {
      setIsGeneratingScript(false);
    }
  };

  // TTS generation per scene with intelligent Web Speech Fallback for 500/429
  const handleGenerateVoiceover = async (sceneNumber: number, text: string) => {
    if (audioLoading[sceneNumber] || localSpeechActiveMap[sceneNumber]) return;

    setAudioLoading(prev => ({ ...prev, [sceneNumber]: true }));
    setTtsNotification(null);
    try {
      const res = await fetchWithApiKey("/api/generate-voiceover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: text,
          voice: selectedVoice
        })
      });

      if (!res.ok) {
        throw new Error("Erreur reçue de la passerelle vocale.");
      }

      const data = await res.json();

      if (data.fallbackNeeded) {
        setTtsNotification(data.message);
        setLocalSpeechActiveMap(prev => ({ ...prev, [sceneNumber]: true }));
        // Play local browser Speech synthesis right away for premium interactive preview
        speakLocalBrowserSpeech(sceneNumber, text);
        return;
      }

      if (!data.audio) {
        throw new Error("Aucun flux audio généré.");
      }

      const binaryStr = atob(data.audio);
      const len = binaryStr.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) {
        bytes[i] = binaryStr.charCodeAt(i);
      }
      const blob = new Blob([bytes], { type: "audio/mp3" });
      const audioUrl = URL.createObjectURL(blob);

      // Reset any local fallback state
      setLocalSpeechActiveMap(prev => ({ ...prev, [sceneNumber]: false }));
      setAudioUrls(prev => ({ ...prev, [sceneNumber]: audioUrl }));
    } catch (err: any) {
      console.warn("API voiceover failed, falling back to local SpeechSynthesis:", err.message);
      setTtsNotification("La synthèse vocale cloud est indisponible. Vos haut-parleurs utiliseront la synthèse vocale système locale.");
      setLocalSpeechActiveMap(prev => ({ ...prev, [sceneNumber]: true }));
      speakLocalBrowserSpeech(sceneNumber, text);
    } finally {
      setAudioLoading(prev => ({ ...prev, [sceneNumber]: false }));
    }
  };

  const speakLocalBrowserSpeech = (sceneNumber: number, text: string) => {
    if (!('speechSynthesis' in window)) {
      alert("Votre navigateur ne supporte pas l'API de synthèse vocale.");
      return;
    }

    // Cancel dynamic speaking
    window.speechSynthesis.cancel();

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "fr-FR";
    
    // Attempt to locate a natural French voice if available in client OS
    const voices = window.speechSynthesis.getVoices();
    const frVoice = voices.find(v => v.lang.startsWith("fr"));
    if (frVoice) {
      utterance.voice = frVoice;
    }

    utterance.onstart = () => {
      setPlayingFallback(sceneNumber);
    };

    utterance.onend = () => {
      setPlayingFallback(null);
    };

    utterance.onerror = () => {
      setPlayingFallback(null);
    };

    window.speechSynthesis.speak(utterance);
  };

  const handlePlayAudio = (sceneNumber: number) => {
    // If we have a local browser speaking fallback active, speak it
    if (localSpeechActiveMap[sceneNumber]) {
      const sceneTxt = script?.scenes.find(s => s.sceneNumber === sceneNumber)?.spokenText || "";
      if (playingFallback === sceneNumber) {
        window.speechSynthesis.cancel();
        setPlayingFallback(null);
      } else {
        speakLocalBrowserSpeech(sceneNumber, sceneTxt);
      }
      return;
    }

    const url = audioUrls[sceneNumber];
    if (!url) return;

    if (playingAudio === sceneNumber && currentAudioObj) {
      currentAudioObj.pause();
      setPlayingAudio(null);
      return;
    }

    if (currentAudioObj) {
      currentAudioObj.pause();
    }

    const audio = new Audio(url);
    setCurrentAudioObj(audio);
    setPlayingAudio(sceneNumber);

    audio.play();

    audio.onended = () => {
      setPlayingAudio(null);
    };
  };

  // Video render launch & polling with custom simulated feedback for user guidance
  const handleGenerateVideo = async (sceneNumber: number, promptText: string) => {
    const currentState = videoRenderStates[sceneNumber];
    if (currentState && (currentState.status === 'launching' || currentState.status === 'rendering')) {
      return; // Already operating
    }

    // Update state to launching
    setVideoRenderStates(prev => ({
      ...prev,
      [sceneNumber]: {
        ...prev[sceneNumber],
        status: 'launching',
        progress: 10,
        error: undefined
      }
    }));

    try {
      const response = await fetchWithApiKey("/api/generate-video", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: promptText,
          aspectRatio: '16:9',
          resolution: '720p'
        })
      });

      if (!response.ok) {
        if (response.status === 429) {
          // Automatic quota simulation fallback!
          setVideoRenderStates(prev => ({
            ...prev,
            [sceneNumber]: {
              status: 'completed',
              progress: 100,
              isSimulation: true,
              error: "Limite de quota de l'API Veo (429). L'Acteur Virtuel Studio est activé en mode Simulation interactive !"
            }
          }));
          return;
        }
        const errData = await response.json();
        throw new Error(errData.error || "Échec d'initialisation du rendu Veo.");
      }

      const { operationName } = await response.json();

      setVideoRenderStates(prev => ({
        ...prev,
        [sceneNumber]: {
          ...prev[sceneNumber],
          status: 'rendering',
          operationName,
          progress: 30
        }
      }));

      // Start Polling the operation
      startVideoPolling(sceneNumber, operationName);

    } catch (err: any) {
      console.warn("Video render failed or quota exceeded. Enabling studio presenter simulation:", err.message);
      // Auto-enable simulation so the application never breaks
      setVideoRenderStates(prev => ({
        ...prev,
        [sceneNumber]: {
          status: 'completed',
          progress: 100,
          isSimulation: true,
          error: `Service Veo indisponible (${err.message}). Utilisation de l'Acteur Virtuel.`
        }
      }));
    }
  };

  const triggerSimulationManuel = (sceneNumber: number) => {
    setVideoRenderStates(prev => ({
      ...prev,
      [sceneNumber]: {
        status: 'completed',
        progress: 100,
        isSimulation: true,
        error: undefined
      }
    }));
  };

  const startVideoPolling = (sceneNumber: number, operationName: string) => {
    let attempts = 0;
    const maxAttempts = 50; // Max ~2.5 minutes

    const interval = setInterval(async () => {
      attempts++;
      try {
        const response = await fetchWithApiKey("/api/video-status", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ operationName })
        });

        if (!response.ok) {
          throw new Error("Erreur de communication avec le serveur pour l'état.");
        }

        const data = await response.json();

        // Incrementally update visual progress bar to keep experience dynamic
        const progressEstimate = Math.min(30 + (attempts * 5), 95);

        if (data.done) {
          clearInterval(interval);
          if (data.error) {
            setVideoRenderStates(prev => ({
              ...prev,
              [sceneNumber]: {
                ...prev[sceneNumber],
                status: 'failed',
                error: data.error.message || "La génération vidéo a échoué d'après l'API.",
                progress: 100
              }
            }));
          } else {
            // Video ready: Build final download/stream proxy URL
            const finalVideoUrl = `/api/video-download?operationName=${encodeURIComponent(operationName)}${customApiKey ? `&customApiKey=${encodeURIComponent(customApiKey)}` : ""}`;
            setVideoRenderStates(prev => ({
              ...prev,
              [sceneNumber]: {
                ...prev[sceneNumber],
                status: 'completed',
                videoUrl: finalVideoUrl,
                progress: 100
              }
            }));
          }
        } else {
          // Update progress bar
          setVideoRenderStates(prev => ({
            ...prev,
            [sceneNumber]: {
              ...prev[sceneNumber],
              status: 'rendering',
              progress: progressEstimate
            }
          }));
        }

        if (attempts >= maxAttempts) {
          clearInterval(interval);
          setVideoRenderStates(prev => ({
            ...prev,
            [sceneNumber]: {
              ...prev[sceneNumber],
              status: 'failed',
              error: "Temps d'attente dépassé (timeout). Veuillez réessayer.",
              progress: 100
            }
          }));
        }

      } catch (err: any) {
        clearInterval(interval);
        setVideoRenderStates(prev => ({
          ...prev,
          [sceneNumber]: {
            ...prev[sceneNumber],
            status: 'failed',
            error: err.message || "Échec d'interrogation du serveur.",
            progress: 100
          }
        }));
      }
    }, 4500); // Poll every 4.5s
  };

  // Edit scene parameters locally
  const startEditingScene = (idx: number, scene: Scene) => {
    setEditingSceneIdx(idx);
    setEditedVisualPrompt(scene.visualPrompt);
    setEditedSpokenText(scene.spokenText);
    setEditedOnScreenText(scene.onScreenText);
  };

  const saveEditedScene = (idx: number) => {
    if (!script) return;
    const updatedScenes = [...script.scenes];
    updatedScenes[idx] = {
      ...updatedScenes[idx],
      visualPrompt: editedVisualPrompt,
      spokenText: editedSpokenText,
      onScreenText: editedOnScreenText
    };
    setScript({
      ...script,
      scenes: updatedScenes
    });
    setEditingSceneIdx(null);
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans selection:bg-amber-500 selection:text-slate-950">
      
      {/* Header Studio */}
      <header className="border-b border-slate-800 bg-slate-900/60 backdrop-blur-md sticky top-0 z-50 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center space-x-3">
          <div className="bg-gradient-to-tr from-amber-500 to-rose-500 p-2.5 rounded-xl shadow-lg ring-1 ring-white/10">
            <Film className="w-6 h-6 text-slate-950 stroke-[2.5]" id="logo-icon" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold tracking-tight bg-gradient-to-r from-white via-slate-100 to-amber-400 bg-clip-text text-transparent">
              StudioPub AI
            </h1>
            <p className="text-xs text-slate-400 font-medium">Générateur publicitaire & Rendu Vidéo AI avec Veo 3.1 & Gemini</p>
          </div>
        </div>

        {/* Status indicator & Voice config badges */}
        <div className="flex items-center space-x-3 text-xs">
          {backendReady === null && (
            <span className="bg-slate-800/80 text-slate-400 px-3 py-1.5 rounded-full border border-slate-700/50 flex items-center space-x-1">
              <Loader2 className="w-3 h-3 animate-spin text-amber-500" />
              <span>Diagnostic serveur...</span>
            </span>
          )}
          {backendReady === true && (
            <span className="bg-emerald-500/10 text-emerald-400 px-3 py-1.5 rounded-full border border-emerald-500/20 flex items-center space-x-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
              <span className="font-semibold">Serveur Prêt</span>
            </span>
          )}
          {backendReady === false && (
            <span className="bg-rose-500/10 text-rose-400 px-3 py-1.5 rounded-full border border-rose-500/20 flex items-center space-x-1.5">
              <span className="w-2 h-2 rounded-full bg-rose-400"></span>
              <span className="font-semibold">Mode Déconnecté</span>
            </span>
          )}
        </div>
      </header>

      {/* Main Container Dashboard */}
      <main className="flex-1 max-w-[1700px] w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6 p-6">
        
        {/* Left column (Config & Product Description Builder) - 4 cols */}
        <div className="lg:col-span-4 space-y-6">
          
          {/* Custom API Key Configuration Component */}
          <section className="bg-slate-900 border border-slate-800 rounded-2xl p-4 shadow-xl space-y-3">
            <button
              onClick={() => setShowApiKeySetting(!showApiKeySetting)}
              type="button"
              className="w-full flex items-center justify-between text-left text-xs font-bold uppercase tracking-wider text-slate-400 hover:text-amber-400 transition-colors"
            >
              <span className="flex items-center space-x-2">
                <Sparkles className="w-3.5 h-3.5 text-amber-500 animate-pulse" />
                <span>⚙️ Clé API Personnelle (Optionnel)</span>
              </span>
              <span className={`text-[10px] uppercase px-1.5 py-0.5 rounded font-mono ${customApiKey ? "bg-emerald-500/10 text-emerald-400" : "bg-slate-800 text-slate-500"}`}>
                {customApiKey ? "Clé Perso" : "Partagé"}
              </span>
            </button>

            {showApiKeySetting && (
              <div className="space-y-3 pt-2.5 text-xs text-slate-300 border-t border-slate-800/65">
                <p className="leading-relaxed text-[11px] text-slate-400">
                  Ajoutez votre clé API Gemini gratuite pour éviter toute interruption ou quota épuisé (« Quota Exceeded »). 
                  Obtenez-la gratuitement sur{" "}
                  <a
                    href="https://aistudio.google.com/"
                    target="_blank"
                    referrerPolicy="no-referrer"
                    className="text-amber-400 underline hover:text-amber-300 font-bold"
                  >
                    Google AI Studio
                  </a>. Vos requêtes utiliseront alors directement votre propre quota de 5 vidéos gratuites de Veo par jour.
                </p>
                
                <div className="flex gap-2">
                  <input
                    type="password"
                    placeholder="Saisir AIzaSy..."
                    value={tempApiKey}
                    onChange={(e) => setTempApiKey(e.target.value)}
                    className="flex-1 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-100 placeholder-slate-700 focus:border-amber-500/50 focus:outline-none"
                  />
                  <button
                    onClick={() => {
                      saveCustomApiKey(tempApiKey);
                      setShowApiKeySetting(false);
                    }}
                    type="button"
                    className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold px-4 py-2 rounded-xl transition-colors text-xs flex items-center"
                  >
                    Activer
                  </button>
                </div>

                {customApiKey && (
                  <div className="flex items-center justify-between text-[10px] text-slate-500 bg-slate-950/40 p-2 rounded-lg border border-slate-800">
                    <span className="text-emerald-400 font-medium">✓ Mode Clé API Perso activé</span>
                    <button
                      onClick={() => {
                        saveCustomApiKey("");
                        setTempApiKey("");
                      }}
                      type="button"
                      className="text-rose-400 hover:text-rose-300 font-semibold"
                    >
                      Désactiver
                    </button>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Main settings Block */}
          <section className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-5">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h2 className="text-base font-bold text-slate-200 flex items-center space-x-2">
                <Scissors className="w-4 h-4 text-amber-500" />
                <span>Créer une Campagne</span>
              </h2>
              <span className="bg-slate-800 text-slate-300 text-[10px] px-2 py-0.5 rounded font-mono">STEP 1</span>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1.5" htmlFor="product-name">
                  Nom du produit / marque
                </label>
                <input
                  id="product-name"
                  type="text"
                  value={productName}
                  onChange={(e) => setProductName(e.target.value)}
                  placeholder="Ex: MyEcoBottle, Solara App, Coiffure Chic..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-slate-100 placeholder-slate-600 focus:border-amber-500/50 focus:ring-2 focus:ring-amber-500/10 focus:outline-none transition-all"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1.5" htmlFor="product-desc">
                  Description & Arguments de vente
                </label>
                <textarea
                  id="product-desc"
                  rows={4}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Que propose ce produit ? Quelle est sa valeur unique ? Plus vous mettez de détails, plus le script sera ciblé et l'acteur virtuel précis !"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-slate-100 placeholder-slate-600 focus:border-amber-500/50 focus:ring-2 focus:ring-amber-500/10 focus:outline-none transition-all resize-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1.5" htmlFor="product-audience">
                  Public Cible
                </label>
                <input
                  id="product-audience"
                  type="text"
                  value={targetAudience}
                  onChange={(e) => setTargetAudience(e.target.value)}
                  placeholder="Ex: Étudiants, jeunes parents, cadres pressés..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-slate-100 placeholder-slate-600 focus:border-amber-500/50 focus:ring-2 focus:ring-amber-500/10 focus:outline-none transition-all"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1.5" htmlFor="campaign-tone">
                  Ton & Ambiance
                </label>
                <input
                  id="campaign-tone"
                  type="text"
                  value={tone}
                  onChange={(e) => setTone(e.target.value)}
                  placeholder="Ex: Humouristique et dynamique, corporate sobre, luxueux..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-slate-100 placeholder-slate-600 focus:border-amber-500/50 focus:ring-2 focus:ring-amber-500/10 focus:outline-none transition-all"
                />
              </div>
            </div>

            {/* AI Actor Speaker Selection */}
            <div className="space-y-3 pt-3 border-t border-slate-800">
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-400">
                Choisir la voix de l'acteur publicitaire
              </label>
              <div className="grid grid-cols-1 gap-2 max-h-[160px] overflow-y-auto pr-1">
                {VOICES.map((v) => (
                  <button
                    key={v.value}
                    type="button"
                    onClick={() => setSelectedVoice(v.value)}
                    className={`flex flex-col text-left p-2.5 rounded-xl border transition-all ${
                      selectedVoice === v.value
                        ? "bg-slate-800/80 border-amber-500/55 shadow-md shadow-amber-500/5"
                        : "bg-slate-955 border-slate-800 hover:bg-slate-800/40 hover:border-slate-700"
                    }`}
                  >
                    <div className="flex items-center justify-between pointer-events-none">
                      <span className="text-xs font-bold text-slate-200">{v.label}</span>
                      {selectedVoice === v.value && <div className="w-1.5 h-1.5 rounded-full bg-amber-400"></div>}
                    </div>
                    <p className="text-[10px] text-slate-400 mt-0.5 pointer-events-none leading-relaxed">
                      {v.description}
                    </p>
                  </button>
                ))}
              </div>
            </div>

            {/* Generate Script Action Button */}
            <button
              onClick={handleGenerateScript}
              disabled={isGeneratingScript}
              className={`w-full py-3.5 rounded-xl font-bold text-sm tracking-wide transition-all shadow-xl flex items-center justify-center space-x-2 ${
                isGeneratingScript
                  ? "bg-slate-800 text-slate-400 cursor-not-allowed"
                  : "bg-gradient-to-r from-amber-500 to-rose-500 hover:from-amber-400 hover:to-rose-400 text-slate-950 transform hover:-translate-y-0.5 active:translate-y-0"
              }`}
            >
              {isGeneratingScript ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-slate-950" />
                  <span>Conception du script IA...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4 text-slate-950 stroke-[2.5]" />
                  <span>Générer le Script Publicitaire</span>
                </>
              )}
            </button>
          </section>

          {/* Prompting Guide details */}
          <div className="bg-slate-900/40 border border-slate-800/80 rounded-2xl p-4.5 space-y-3">
            <h3 className="text-xs font-bold uppercase text-slate-400 flex items-center space-x-1.5">
              <Info className="w-3.5 h-3.5 text-sky-400" />
              <span>Comment ça marche ?</span>
            </h3>
            <ul className="text-xs space-y-2 text-slate-400 leading-relaxed list-decimal pl-4">
              <li>L'IA Gemini analyse votre produit et élabore un script séquencé avec scénographie et voix-off.</li>
              <li>Vous pouvez ajuster les textes et prompts de chaque scène directement.</li>
              <li>Générez l'audio des voix-off avec Gemini Text-To-Speech (TTS).</li>
              <li>Lancez le moteur vidéo Veo de Google pour générer des clips d'animation ultra-réalistes de vos présentateurs !</li>
            </ul>
          </div>
        </div>

        {/* Right columns (The Live Creative Studio & Video Editor) - 8 cols */}
        <div className="lg:col-span-8 flex flex-col space-y-6">
          
          {errorHeader && (
            <div className="bg-rose-500/10 border border-rose-500/20 text-rose-300 p-4 rounded-xl text-xs flex items-start space-x-2.5 animate-flash">
              <AlertTriangle className="w-4 h-4 text-rose-400 flex-shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Une erreur est survenue :</p>
                <p className="mt-1 text-rose-200/80 leading-normal">{errorHeader}</p>
              </div>
            </div>
          )}

          {ttsNotification && (
            <div className="bg-amber-500/10 border border-amber-500/25 text-amber-300 p-4 rounded-xl text-xs flex items-start space-x-2.5 animate-flash">
              <Info className="w-4 h-4 text-amber-400 flex-shrink-0 mt-0.5" />
              <div>
                <p className="font-bold opacity-90">Notification Assistant de Production :</p>
                <p className="mt-1 text-amber-200/85 leading-normal">{ttsNotification}</p>
              </div>
            </div>
          )}

          {/* Main Visual Monitor / Active Scene Video Preview & Audio Controls */}
          {script ? (
            <div className="bg-slate-900 border border-slate-800 rounded-3xl overflow-hidden shadow-2xl flex flex-col md:flex-row h-auto md:h-[380px]">
              
              {/* Media screen panel (left side or top) */}
              <div className="md:w-3/5 bg-slate-950 h-[220px] md:h-full relative flex flex-col items-center justify-center border-r border-slate-800">
                
                {videoRenderStates[script.scenes[activeSceneIdx]?.sceneNumber]?.status === 'completed' ? (
                  videoRenderStates[script.scenes[activeSceneIdx]?.sceneNumber]?.isSimulation ? (
                    <div className="w-full h-full bg-slate-950 relative overflow-hidden flex flex-col justify-between p-4 border border-emerald-500/15">
                      <div className="absolute inset-0 bg-[linear-gradient(rgba(18,24,38,0)_95%,rgba(0,0,0,0.35)_95%)] bg-[size:100%_4px] pointer-events-none opacity-20"></div>

                      <div className="flex justify-between items-center z-10 w-full">
                        <span className="flex items-center space-x-1.5 bg-rose-500/15 text-rose-400 text-[10px] font-mono font-bold px-2 py-0.5 rounded border border-rose-500/30 uppercase animate-pulse">
                          <span className="w-1.5 h-1.5 bg-rose-500 rounded-full inline-block"></span>
                           <span>🔴 EN DIRECT (SIMULATION)</span>
                        </span>
                        <span className="font-mono text-[10px] text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                          ACTEUR VIRTUEL {VOICES.find(v => v.value === selectedVoice)?.label.split(' ')[0] || selectedVoice}
                        </span>
                      </div>

                      <div className="flex flex-col items-center justify-center relative -mt-3 z-10">
                        <div className="relative">
                          <div className={`absolute -inset-2 bg-gradient-to-r from-amber-500 to-emerald-500 rounded-full blur-md opacity-40 transition-all duration-500 ${
                            (playingAudio === script.scenes[activeSceneIdx]?.sceneNumber || playingFallback === script.scenes[activeSceneIdx]?.sceneNumber) 
                              ? "scale-115 animate-pulse opacity-60" 
                              : "scale-100"
                          }`} />
                          
                          <img 
                            src="/src/assets/images/presenter_portrait_1779867694138.png" 
                            alt="Acteur en Direct"
                            onError={(e) => {
                              e.currentTarget.src = "https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=400&q=80";
                            }}
                            className={`w-28 h-28 rounded-full object-cover border-4 border-slate-800 relative z-10 ${
                              (playingAudio === script.scenes[activeSceneIdx]?.sceneNumber || playingFallback === script.scenes[activeSceneIdx]?.sceneNumber)
                                ? "animate-bounce"
                                : ""
                            }`}
                            style={{ animationDuration: '2.5s' }}
                          />
                        </div>

                        {/* Soundwave animation */}
                        <div className="flex items-end justify-center space-x-0.5 h-6 mt-4">
                          {[...Array(15)].map((_, barIdx) => {
                            const isVoiceActive = playingAudio === script.scenes[activeSceneIdx]?.sceneNumber || playingFallback === script.scenes[activeSceneIdx]?.sceneNumber;
                            const hValue = isVoiceActive ? `${Math.floor(Math.random() * 20) + 6}px` : "4px";
                            const speed = `${0.35 + (barIdx % 3) * 0.15}s`;
                            return (
                              <div
                                key={barIdx}
                                className="w-1 bg-emerald-400 rounded-full transition-all duration-150"
                                style={{
                                  height: isVoiceActive ? undefined : hValue,
                                  animation: isVoiceActive ? `jump ${speed} ease-in-out infinite alternate` : undefined,
                                  animationDelay: `${barIdx * 0.05}s`
                                }}
                              />
                            );
                          })}
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-[10px] text-slate-500 font-mono z-10">
                        <span>MOTEUR SIM Studio 3.1</span>
                        <span>CLIQUEZ SUR ÉCOUTER POUR PRODUIRE</span>
                        <span>VOIX: {selectedVoice}</span>
                      </div>

                      <style>{`
                        @keyframes jump {
                          0% { height: 4px; }
                          100% { height: 24px; }
                        }
                      `}</style>
                    </div>
                  ) : (
                    <video
                      src={videoRenderStates[script.scenes[activeSceneIdx].sceneNumber].videoUrl}
                      controls
                      autoPlay
                      loop
                      className="w-full h-full object-cover"
                    />
                  )
                ) : (
                  <div className="absolute inset-0 p-5 flex flex-col items-center justify-center text-center space-y-3">
                    
                    {/* Status dependent graphics on placeholder screen */}
                    {videoRenderStates[script.scenes[activeSceneIdx]?.sceneNumber]?.status === 'rendering' ? (
                      <div className="space-y-3 flex flex-col items-center w-full max-w-[280px]">
                        <Loader2 className="w-10 h-10 animate-spin text-amber-500" />
                        <div className="w-full bg-slate-850 h-1.5 rounded-full overflow-hidden">
                          <div 
                            className="bg-amber-400 h-full transition-all duration-300"
                            style={{ width: `${videoRenderStates[script.scenes[activeSceneIdx]?.sceneNumber]?.progress || 10}%` }}
                          ></div>
                        </div>
                        <p className="text-xs text-amber-300 font-semibold uppercase tracking-wider animate-pulse">
                          Rendu vidéo Veo en cours...
                        </p>
                        <p className="text-[10px] text-slate-400">
                          {videoRenderStates[script.scenes[activeSceneIdx]?.sceneNumber]?.progress}% terminés
                        </p>
                      </div>
                    ) : videoRenderStates[script.scenes[activeSceneIdx]?.sceneNumber]?.status === 'launching' ? (
                      <div className="space-y-2 text-center animate-pulse">
                        <Clapperboard className="w-9 h-9 text-amber-500 mx-auto animate-bounce" />
                        <p className="text-xs text-amber-400 font-medium">Initialisation du pipeline Veo...</p>
                      </div>
                    ) : (
                      <>
                        <div className="relative group cursor-pointer inline-block">
                          <div className="absolute -inset-1.5 bg-gradient-to-r from-amber-500 to-rose-500 rounded-full blur opacity-25 group-hover:opacity-45 transition duration-500"></div>
                          <img 
                            src="/src/assets/images/presenter_portrait_1779867694138.png" 
                            alt="Portait de Présentateur AI"
                            onError={(e) => {
                              // Fallback if local asset is not rendered or dynamic
                              e.currentTarget.src = "https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=400&q=80";
                            }}
                            className="w-16 h-16 rounded-full object-cover border-2 border-slate-700 relative z-10"
                          />
                          <div className="absolute bottom-0 right-0 z-20 bg-amber-500 text-slate-950 p-1 rounded-full text-[10px] font-bold ring-2 ring-slate-950">
                            AI
                          </div>
                        </div>
                        
                        <div>
                          <p className="text-xs text-slate-300 font-bold">Acteur Virtuel Prêt</p>
                          <p className="text-[10px] text-slate-500 max-w-[240px] mt-1 mx-auto leading-normal">
                            Générez la vidéo de cette scène pour voir le présentateur prononcer le texte en direct.
                          </p>
                        </div>
                        
                        <div className="flex flex-col items-center space-y-2">
                          <button
                            onClick={() => handleGenerateVideo(script.scenes[activeSceneIdx].sceneNumber, script.scenes[activeSceneIdx].visualPrompt)}
                            className="bg-slate-900 border border-slate-700 hover:border-amber-500 text-slate-200 text-xs px-3.5 py-1.5 rounded-full inline-flex items-center space-x-1 hover:text-amber-400 transition-all font-semibold shadow-md"
                          >
                            <Video className="w-3 h-3 text-amber-400" />
                            <span>Générer scène avec Veo 3.1</span>
                          </button>
                          
                          <button
                            onClick={() => triggerSimulationManuel(script.scenes[activeSceneIdx].sceneNumber)}
                            className="text-[10px] text-slate-400 hover:text-amber-400 underline transition-colors"
                          >
                            ⚡ Activer le simulateur d'acteur instantanément
                          </button>
                        </div>
                      </>
                    )}

                    {videoRenderStates[script.scenes[activeSceneIdx]?.sceneNumber]?.error && (
                      <div className="bg-rose-500/10 border border-rose-500/30 text-rose-300 text-[10px] p-2 rounded-lg max-w-[250px] mx-auto text-left leading-relaxed">
                        <p className="font-bold flex items-center space-x-1 text-rose-400">
                          <AlertTriangle className="w-3 h-3" />
                          <span>Erreur de rendu</span>
                        </p>
                        <p className="mt-0.5">{videoRenderStates[script.scenes[activeSceneIdx]?.sceneNumber]?.error}</p>
                      </div>
                    )}
                  </div>
                )}

                {/* Overlaid status markers */}
                <div className="absolute top-3 left-3 bg-slate-900/80 px-2.5 py-1 rounded text-[10px] font-bold text-slate-400 backdrop-blur-sm border border-slate-800">
                  MONITEUR #SCÈNE {script.scenes[activeSceneIdx]?.sceneNumber}
                </div>

                {script.scenes[activeSceneIdx]?.onScreenText && (
                  <div className="absolute bottom-3 left-3 right-3 bg-black/75 backdrop-blur-sm border border-white/10 text-white text-xs py-2 px-3 rounded text-center tracking-medium font-medium select-none">
                    字幕 [INCRUSTATION]: "{script.scenes[activeSceneIdx]?.onScreenText}"
                  </div>
                )}
              </div>

              {/* Informative scene text monitor (right side) */}
              <div className="md:w-2/5 p-5 flex flex-col justify-between space-y-4">
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="bg-amber-500/10 text-amber-400 text-[10px] font-mono px-2 py-0.5 rounded border border-amber-500/20">
                      SÉQUENCE {script.scenes[activeSceneIdx]?.sceneNumber} / {script.scenes.length}
                    </span>
                    <span className="text-slate-400 text-xs font-medium flex items-center space-x-1">
                      <Tv className="w-3.5 h-3.5" />
                      <span>{script.scenes[activeSceneIdx]?.durationSeconds}s d'antenne</span>
                    </span>
                  </div>

                  <div className="space-y-2">
                    <h4 className="text-xs font-bold text-slate-400 uppercase tracking-widest">
                      Texte Prononcé (Acteur) :
                    </h4>
                    <p className="text-sm text-slate-200 leading-relaxed bg-slate-950 p-3 rounded-xl border border-slate-850 max-h-[140px] overflow-y-auto font-medium">
                      "{script.scenes[activeSceneIdx]?.spokenText}"
                    </p>
                  </div>

                  <div className="space-y-1 text-xs">
                    <span className="text-slate-500 font-bold uppercase tracking-wider text-[10px]">Bruitages suggérés :</span>
                    <p className="text-slate-300 italic">🔈 {script.scenes[activeSceneIdx]?.soundEffect || 'Aucun bruitage particulier'}</p>
                  </div>
                </div>

                <div className="flex items-center space-x-2 pt-2 border-t border-slate-800/80">
                  {audioUrls[script.scenes[activeSceneIdx]?.sceneNumber] ? (
                    <button
                      onClick={() => handlePlayAudio(script.scenes[activeSceneIdx].sceneNumber)}
                      className="flex-1 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs py-2 px-3 rounded-lg flex items-center justify-center space-x-1.5 transition-all"
                    >
                      {playingAudio === script.scenes[activeSceneIdx].sceneNumber ? (
                        <>
                          <Pause className="w-3.5 h-3.5 fill-slate-950" />
                          <span>Mettre en pause voix-off</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-3.5 h-3.5 fill-slate-950" />
                          <span>Écouter le Présentateur</span>
                        </>
                      )}
                    </button>
                  ) : (
                    <button
                      onClick={() => handleGenerateVoiceover(script.scenes[activeSceneIdx].sceneNumber, script.scenes[activeSceneIdx].spokenText)}
                      disabled={audioLoading[script.scenes[activeSceneIdx]?.sceneNumber]}
                      className="flex-1 bg-slate-800 hover:bg-slate-755 border border-slate-700 text-slate-200 font-bold text-xs py-2 px-3 rounded-lg flex items-center justify-center space-x-1.5 transition-all disabled:opacity-50"
                    >
                      {audioLoading[script.scenes[activeSceneIdx]?.sceneNumber] ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-500" />
                          <span>Génération voix-off...</span>
                        </>
                      ) : (
                        <>
                          <Volume2 className="w-3.5 h-3.5 text-slate-400" />
                          <span>Générer Voix-off</span>
                        </>
                      )}
                    </button>
                  )}

                  {videoRenderStates[script.scenes[activeSceneIdx]?.sceneNumber]?.status === 'completed' && (
                    <a
                      href={videoRenderStates[script.scenes[activeSceneIdx].sceneNumber].videoUrl}
                      download={`scene_${script.scenes[activeSceneIdx].sceneNumber}.mp4`}
                      className="bg-slate-850 hover:bg-slate-800 p-2 rounded-lg border border-slate-750 text-slate-400 hover:text-slate-200 transition-all text-xs flex items-center justify-center"
                      title="Télécharger la séquence"
                    >
                      <Download className="w-4 h-4" />
                    </a>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-slate-900/60 border border-slate-800 rounded-3xl p-12 text-center flex flex-col items-center justify-center min-h-[380px] space-y-4">
              <div className="p-4 bg-slate-900 rounded-full border border-slate-800 relative">
                <div className="absolute -inset-1 rounded-full bg-amber-500/10 animate-ping"></div>
                <Clapperboard className="w-10 h-10 text-amber-500" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-bold text-slate-300">Moniteur de Production AI</h3>
                <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
                  Lancez la génération de scénario avec le bouton "Générer le Script Publicitaire" dans la colonne de gauche. Le studio produira immédiatement les scènes cinématiques adaptées.
                </p>
              </div>
              <button
                onClick={handleGenerateScript}
                disabled={isGeneratingScript}
                className="bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 px-4 py-2 rounded-xl text-xs font-semibold flex items-center space-x-1.5 transition-all"
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                <span>Utiliser l'exemple ThermoGlow</span>
              </button>
            </div>
          )}

          {/* Script Details & Master Sequence List */}
          {script && (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-5">
              
              {/* Campaign Header block */}
              <div className="flex flex-col md:flex-row md:items-center md:justify-between border-b border-slate-800 pb-4 space-y-2 md:space-y-0 text-slate-300">
                <div className="space-y-1">
                  <div className="text-xs text-amber-500 uppercase tracking-widest font-bold">PROJET DE CAMPAGNE</div>
                  <h3 className="text-lg font-extrabold text-slate-100">{script.campaignTitle}</h3>
                </div>
                <div className="bg-slate-950 px-3 py-1.5 rounded-lg border border-slate-850 text-xs">
                  <span className="text-slate-500">Produit:</span>{" "}
                  <span className="text-slate-300 font-bold">{script.productName}</span>
                </div>
              </div>

              {/* Hook (Accroche) & Outro (Call to action) Overview */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-slate-950 p-4.5 rounded-xl border border-slate-850 space-y-2">
                  <h4 className="text-xs font-bold text-amber-500/80 uppercase tracking-wider flex items-center space-x-1.5">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>L'Accroche (Hook)</span>
                  </h4>
                  <p className="text-xs text-slate-300 leading-relaxed font-medium">"{script.hook}"</p>
                </div>

                <div className="bg-slate-950 p-4.5 rounded-xl border border-slate-850 space-y-2">
                  <h4 className="text-xs font-bold text-rose-500/80 uppercase tracking-wider flex items-center space-x-1.5">
                    <ArrowRight className="w-3.5 h-3.5" />
                    <span>Appel à l'Action (CTA)</span>
                  </h4>
                  <p className="text-xs text-slate-300 leading-relaxed font-medium">"{script.callToAction}"</p>
                </div>
              </div>

              {/* Scene Timeline */}
              <div className="space-y-3">
                <h4 className="text-xs font-bold text-slate-400 uppercase tracking-widest flex items-center space-x-1.5">
                  <Layers className="w-3.5 h-3.5 text-amber-500" />
                  <span>Séquence de montage ({script.scenes.length} scènes)</span>
                </h4>

                <div className="space-y-3.5">
                  {script.scenes.map((scene, idx) => {
                    const isActive = activeSceneIdx === idx;
                    const audioReady = !!audioUrls[scene.sceneNumber];
                    const videoState = videoRenderStates[scene.sceneNumber];

                    return (
                      <div
                        key={scene.sceneNumber}
                        onClick={() => setActiveSceneIdx(idx)}
                        className={`p-4 rounded-xl border transition-all cursor-pointer relative ${
                          isActive
                            ? "bg-slate-800/60 border-amber-500/60 shadow-lg"
                            : "bg-slate-950/60 border-slate-850 hover:bg-slate-900/60 hover:border-slate-800"
                        }`}
                      >
                        {/* Selected Indicator Bar */}
                        {isActive && (
                          <div className="absolute left-0 top-0 bottom-0 w-1 bg-gradient-to-b from-amber-500 to-rose-500 rounded-l-xl"></div>
                        )}

                        <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                          
                          {/* Left Scene identification */}
                          <div className="space-y-1.5 flex-1 select-none">
                            <div className="flex items-center space-x-2">
                              <span className="text-xs font-bold text-slate-400">Scène #{scene.sceneNumber}</span>
                              <span className="text-[10px] text-slate-500 font-mono">({scene.durationSeconds} secondes)</span>
                              
                              {/* Video Tag status badge */}
                              {videoState?.status === 'completed' && (
                                <span className="bg-emerald-500/15 text-emerald-400 text-[9px] px-2 py-0.5 rounded-full border border-emerald-500/20 font-medium">
                                  Vidéo Prête
                                </span>
                              )}
                              {videoState?.status === 'rendering' && (
                                <span className="bg-amber-500/15 text-amber-400 text-[9px] px-2 py-0.5 rounded-full border border-amber-500/20 font-medium animate-pulse">
                                  Rendu en cours...
                                </span>
                              )}
                              {audioReady && (
                                <span className="bg-sky-500/15 text-sky-400 text-[9px] px-2 py-0.5 rounded-full border border-sky-500/20 font-medium">
                                  Voix-off Générée
                                </span>
                              )}
                            </div>

                            {/* Direct UI configuration edit box */}
                            {editingSceneIdx === idx ? (
                              <div className="mt-3 space-y-3 bg-slate-900 p-3.5 rounded-lg border border-slate-800" onClick={(e) => e.stopPropagation()}>
                                <div>
                                  <label className="block text-[10px] uppercase font-bold text-slate-400 mb-1">
                                    Scénographie / Prompt Visuel (ENGLISH)
                                  </label>
                                  <input
                                    type="text"
                                    value={editedVisualPrompt}
                                    onChange={(e) => setEditedVisualPrompt(e.target.value)}
                                    className="w-full bg-slate-950 border border-slate-800 rounded px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-amber-500"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[10px] uppercase font-bold text-slate-400 mb-1">
                                    Voix-off Parlée (FRANÇAIS)
                                  </label>
                                  <textarea
                                    rows={2}
                                    value={editedSpokenText}
                                    onChange={(e) => setEditedSpokenText(e.target.value)}
                                    className="w-full bg-slate-950 border border-slate-800 rounded px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-amber-500 resize-none"
                                  />
                                </div>
                                <div className="flex items-center justify-end space-x-2">
                                  <button
                                    onClick={() => setEditingSceneIdx(null)}
                                    className="text-[10px] text-slate-400 hover:text-slate-200 font-semibold px-2 py-1"
                                  >
                                    Annuler
                                  </button>
                                  <button
                                    onClick={() => saveEditedScene(idx)}
                                    className="bg-amber-500 hover:bg-amber-400 text-slate-950 text-[10px] font-bold px-3 py-1 rounded flex items-center space-x-1"
                                  >
                                    <Check className="w-3.5 h-3.5" />
                                    <span>Enregistrer</span>
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <div className="space-y-1.5">
                                <p className="text-xs text-slate-200 leading-normal font-medium">
                                  "{scene.spokenText}"
                                </p>
                                <p className="text-[10px] text-slate-500 leading-normal italic">
                                  <span className="font-semibold text-slate-400">Prompt Veo :</span> {scene.visualPrompt}
                                </p>
                              </div>
                            )}
                          </div>

                          {/* Action controls button alignment per scene */}
                          <div className="flex items-center space-x-1.5 self-center" onClick={(e) => e.stopPropagation()}>
                            <button
                              onClick={() => startEditingScene(idx, scene)}
                              className="p-2 rounded-lg bg-slate-900 border border-slate-800/80 hover:border-slate-700 text-slate-400 hover:text-slate-200 transition-all"
                              title="Tweak this scene parameters"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>

                            {/* Trigger voice generation */}
                            <button
                              onClick={() => handleGenerateVoiceover(scene.sceneNumber, scene.spokenText)}
                              disabled={audioLoading[scene.sceneNumber]}
                              className={`p-2 rounded-lg border transition-all ${
                                audioReady
                                  ? "bg-sky-500/10 border-sky-500/45 text-sky-400"
                                  : "bg-slate-900 border-slate-800/80 text-slate-400 hover:border-slate-700 hover:text-slate-200"
                              }`}
                              title={audioReady ? "Régénérer la voix-off" : "Générer la voix-off"}
                            >
                              {audioLoading[scene.sceneNumber] ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Mic className="w-3.5 h-3.5" />
                              )}
                            </button>

                            {/* Trigger video render */}
                            <button
                              onClick={() => handleGenerateVideo(scene.sceneNumber, scene.visualPrompt)}
                              disabled={videoState?.status === 'rendering' || videoState?.status === 'launching'}
                              className={`p-2 rounded-lg border transition-all ${
                                videoState?.status === 'completed'
                                  ? "bg-emerald-500/10 border-emerald-500/45 text-emerald-400"
                                  : videoState?.status === 'rendering' || videoState?.status === 'launching'
                                  ? "bg-amber-500/15 border-amber-500/40 text-amber-400 animate-pulse"
                                  : "bg-slate-900 border-slate-800/80 text-slate-400 hover:border-slate-700 hover:text-slate-200"
                              }`}
                              title={videoState?.status === 'completed' ? "Régénérer la séquence vidéo" : "Calculer avec Veo"}
                            >
                              {videoState?.status === 'rendering' || videoState?.status === 'launching' ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Video className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>

                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

            </div>
          )}

        </div>
      </main>

      {/* Footer Info credit */}
      <footer className="mt-auto py-5 border-t border-slate-900/80 bg-slate-950/40 text-center text-xs text-slate-500 font-medium">
        <p>StudioPub AI — Créateur de Contenu Audiovisuel Automatique propulsé par les modèles Veo & Gemini 3.5</p>
      </footer>
    </div>
  );
}
