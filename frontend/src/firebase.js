import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyDhb06-lZY28qXGooDcdcx d52p6e6as7fM",
  authDomain: "visionguideai-b578d.firebaseapp.com",
  projectId: "visionguideai-b578d",
  storageBucket: "visionguideai-b578d.firebasestorage.app",
  messagingSenderId: "1024626002918",
  appId: "1:1024626002918:web:596df36770530afcb7a427"
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);