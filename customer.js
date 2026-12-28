
import { auth } from "./firebase.js";

import {
  GoogleAuthProvider,
  signInWithPopup,
  onAuthStateChanged,
  signOut
} from "https://www.gstatic.com/firebasejs/12.7.0/firebase-auth.js";

const provider = new GoogleAuthProvider();

const style = document.createElement("style");
style.textContent = `
#wok-account{position:fixed;right:16px;bottom:18px;z-index:20}
#wok-account button{background:#ff7628;color:#160d07;border:0;border-radius:30px;padding:13px 19px;font-weight:bold}
#wok-auth{display:none;position:fixed;inset:0;z-index:30;background:#000c;align-items:center;justify-content:center;padding:18px}
#wok-auth .panel{background:#1a1a1a;color:white;padding:24px;border-radius:16px;width:100%;max-width:390px}
#wok-auth button{margin:6px 4px;padding:12px;border-radius:8px;background:#ff7628;color:#160d07}
`;
document.head.append(style);

document.body.insertAdjacentHTML("beforeend", `
<div id="wok-account">
  <button id="wok-open">👤 Login</button>
</div>
<div id="wok-auth">
  <div class="panel">
    <button id="wok-close">✕</button>
    <h2>THE WOK Account</h2>
    <p id="wok-message">Sign in to your account.</p>
    <button id="wok-google">Continue with Google</button>
    <button id="wok-logout" style="display:none">Logout</button>
  </div>
</div>
`);

const $ = id => document.getElementById(id);

$("wok-open").onclick = () => {
  $("wok-auth").style.display = "flex";
};

$("wok-close").onclick = () => {
  $("wok-auth").style.display = "none";
};

$("wok-google").onclick = async () => {
  try {
    $("wok-message").textContent = "Opening Google sign-in...";
    await signInWithPopup(auth, provider);
  } catch (error) {
    $("wok-message").textContent = error.message;
  }
};

onAuthStateChanged(auth, async user => {
  if (!user) {
    $("wok-open").textContent = "👤 Login";
    $("wok-logout").style.display = "none";
    $("wok-google").style.display = "inline-block";
    $("wok-message").textContent = "Sign in to your account.";
    return;
  }

  $("wok-open").textContent = "👤 My Account";
  $("wok-logout").style.display = "inline-block";
  $("wok-google").style.display = "none";

  $("wok-message").textContent =
    "Welcome, " + (user.displayName || user.email);

  try {
    const token = await user.getIdToken();

    const response = await fetch("/customer/me", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`
      }
    });

    const data = await response.json();

    if (!response.ok) throw new Error(data.error);

    $("wok-message").textContent =
      "Welcome, " + (user.displayName || user.email);
  } catch (error) {
    $("wok-message").textContent = error.message;
  }
});

$("wok-logout").onclick = async () => {
  await signOut(auth);
};
