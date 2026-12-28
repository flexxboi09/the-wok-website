import { initializeApp } from "https://www.gstatic.com/firebasejs/12.7.0/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/12.7.0/firebase-auth.js";

const firebaseConfig = {
  apiKey: "AIzaSyBUvCTXhhZCkPWgKe5EsOwYtIzXRbRHpQE",
  authDomain: "the-wok-customer.firebaseapp.com",
  projectId: "the-wok-customer",
  storageBucket: "the-wok-customer.firebasestorage.app",
  messagingSenderId: "1004850461613",
  appId: "1:1004850461613:web:9af4c13f815aeebc9e7f24",
  measurementId: "G-1XS37R6V22"
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);