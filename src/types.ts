export interface Scene {
  sceneNumber: number;
  visualPrompt: string; // The cinematic description in English
  spokenText: string;    // What the presenter says in French
  onScreenText: string;  // Incrustation text
  soundEffect: string;   // Sound FX of this scene
  durationSeconds: number; // Duration of the scene
}

export interface AdScript {
  productName: string;
  campaignTitle: string;
  hook: string;
  scenes: Scene[];
  callToAction: string;
}

export type VoiceOption = 'Kore' | 'Puck' | 'Charon' | 'Fenrir' | 'Zephyr';

export interface VideoRenderState {
  status: 'idle' | 'launching' | 'rendering' | 'completed' | 'failed';
  operationName?: string;
  videoUrl?: string;
  error?: string;
  progress: number;
}

export interface RenderStatesMap {
  [sceneNumber: number]: VideoRenderState;
}
