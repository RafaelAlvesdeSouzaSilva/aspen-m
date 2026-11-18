import { getApp, getApps, initializeApp } from "firebase/app";
// @ts-ignore getReactNativePersistence só existe no bundle React Native
import { getAuth, getReactNativePersistence, initializeAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import ReactNativeAsyncStorage from "@react-native-async-storage/async-storage";

const firebaseConfig = {
  apiKey: "AIzaSyBbNplwxn5D5a2N9bh2uTjEmtWT8LoXMQI",
  authDomain: "aspencore-1106c.firebaseapp.com",
  projectId: "aspencore-1106c",
  storageBucket: "aspencore-1106c.appspot.com", // corrigido: igual ao site
  messagingSenderId: "1012458888802",
  appId: "1:1012458888802:web:e4219be6c9e4ec47fdfb3b",
  measurementId: "G-HF6SHEW8BX",
};

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

function criarAuth() {
  try {
    return initializeAuth(app, {
      persistence: getReactNativePersistence(ReactNativeAsyncStorage),
    });
  } catch {
    return getAuth(app);
  }
}

export const auth = criarAuth();
export const db = getFirestore(app);
export default app;
