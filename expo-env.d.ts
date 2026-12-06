/// <reference types="expo/types" />

// EXPO_PUBLIC_ env types
declare namespace NodeJS {
  interface ProcessEnv {
    EXPO_PUBLIC_APIWRAPPER_URL: string;
    EXPO_PUBLIC_APIWRAPPER_KEY: string;
    EXPO_PUBLIC_MODEL_FAST: string;
    EXPO_PUBLIC_MODEL_FLEET: string;
    EXPO_PUBLIC_MODEL_DEEP: string;
    EXPO_PUBLIC_MODEL_WEB: string;
    EXPO_PUBLIC_TTS_RATE: string;
    EXPO_PUBLIC_TTS_PITCH: string;
  }
}
