
import { auth } from "./firebase.js";
import {
  RecaptchaVerifier,
  signInWithPhoneNumber,
  onAuthStateChanged,
  signOut
} from "https://www.gstatic.com/firebasejs/12.7.0/firebase-auth.js";

const style = document.createElement("style");
style.textContent = `
#wok-account{position:fixed;right:16px;bottom:18px;z-index:20}
#wok-account button{background:#ff7628;color:#160d07;border:0;
border-radius:30px;padding:13px 19px;font-weight:bold}
#wok-auth{display:none;position:fixed;inset:0;z-index:30;
background:#000c;align-items:center;justify-content:center;padding:18px}
#wok-auth .panel{background:#1a1a1a;color:white;padding:24px;
border-radius:16px;width:100%;max-width:390px}
#wok-auth input{margin:8px 0 14px}
#wok-auth button{margin:6px 4px 6px 0;padding:12px;
border-radius:8px;background:#ff7628;color:#160d07}
#wok-auth .close{background:#444;color:white}
`;
document.head.append(style);

document.body.insertAdjacentHTML("beforeend", `
<div id="wok-account">
  <button id="wok-open">👤 Login</button>
</div>
<div id="wok-auth">
  <div class="panel">
    <button class="close" id="wok-close">✕</button>
    <h2>THE WOK Account</h2>
    <p id="wok-message">Login with your mobile number.</p>
    <label>Mobile number</label>
    <input id="wok-phone" type="tel" maxlength="10"
      placeholder="10-digit mobile number">
    <button id="wok-send">Send OTP</button>
    <div id="wok-otp-area" style="display:none">
      <label>Enter OTP</label>
      <input id="wok-otp" type="text" inputmode="numeric"
        maxlength="6" placeholder="6-digit OTP">
      <button id="wok-verify">Verify OTP</button>
    </div>
    <div id="recaptcha-container"></div>
    <button id="wok-logout" style="display:none">Logout</button>
  </div>
</div>
`);

const $ = id => document.getElementById(id);
let confirmation = null;
let verifier = null;

$("wok-open").onclick = () => {
  $("wok-auth").style.display = "flex";
};

$("wok-close").onclick = () => {
  $("wok-auth").style.display = "none";
};

onAuthStateChanged(auth, async user => {
  if (!user) {
    $("wok-open").textContent = "👤 Login";
    $("wok-logout").style.display = "none";
    return;
  }

  $("wok-open").textContent = "👤 My Account";
  $("wok-logout").style.display = "inline-block";
  $("wok-message").textContent = "Loading your account…";

  try {
    const token = await user.getIdToken();
    const response = await fetch("/customer/me", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` }
    });
    const data = await response.json();

    if (!response.ok) throw new Error(data.error);

    $("wok-message").textContent =
      "Logged in: " + data.customer.phone;
  } catch (error) {
    $("wok-message").textContent =
      error.message || "Could not load account.";
  }
});

$("wok-send").onclick = async () => {
  const number = $("wok-phone").value.trim();

  if (!/^[6-9]\d{9}$/.test(number)) {
    $("wok-message").textContent =
      "Enter a valid 10-digit Indian mobile number.";
    return;
  }

  try {
    $("wok-message").textContent = "Sending OTP…";

    if (!verifier) {
      verifier = new RecaptchaVerifier(
        auth,
        "recaptcha-container",
        { size: "normal" }
      );
    }

    confirmation = await signInWithPhoneNumber(
      auth, "+91" + number, verifier
    );

    $("wok-otp-area").style.display = "block";
    $("wok-message").textContent =
      "OTP sent. Check your SMS.";
  } catch (error) {
    $("wok-message").textContent =
      error.message || "Could not send OTP.";
    if (verifier) {
      verifier.clear();
      verifier = null;
    }
  }
};

$("wok-verify").onclick = async () => {
  const otp = $("wok-otp").value.trim();

  if (!confirmation || !/^\d{6}$/.test(otp)) {
    $("wok-message").textContent = "Enter the 6-digit OTP.";
    return;
  }

  try {
    $("wok-message").textContent = "Verifying OTP…";
    await confirmation.confirm(otp);
    $("wok-message").textContent = "Login successful!";
  } catch (error) {
    $("wok-message").textContent =
      "OTP verification failed. Please try again.";
  }
};

$("wok-logout").onclick = async () => {
  await signOut(auth);
  $("wok-message").textContent = "You have logged out.";
};
