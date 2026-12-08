// src/services/firebase.ts
import { initializeApp, getApps } from "firebase/app";
import { getDatabase } from "firebase/database";
import * as firebaseAuth from "firebase/auth";
import type { Persistence } from "firebase/auth";
import { getStorage } from "firebase/storage";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";

const firebaseConfig = Constants.expoConfig?.extra?.firebase;

if (!firebaseConfig) {
  throw new Error(
    "Firebase configuration not found. Please check your app.json extra.firebase configuration."
  );
}

// Initialize Firebase
export const app = getApps().length
  ? getApps()[0]!
  : initializeApp(firebaseConfig);

// Firebase initialized successfully

export const db = getDatabase(app);

// Initialize Auth with AsyncStorage persistence
// Metro resolves firebase/auth to its React Native build, which exports
// getReactNativePersistence; the package's public typings omit it.
const { getReactNativePersistence } = firebaseAuth as unknown as {
  getReactNativePersistence: (storage: typeof AsyncStorage) => Persistence;
};

export const auth = firebaseAuth.initializeAuth(app, {
  persistence: getReactNativePersistence(AsyncStorage),
});

export const storage = getStorage(app);
