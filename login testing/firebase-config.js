import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import {
  getAuth,
  setPersistence,
  browserLocalPersistence,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";
import {
  getFirestore,
  doc,
  setDoc,
  getDoc, // Added for role checking
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyCWYWjDG77Ywrg5i_E7Fhid18SVUyBEhmo",
  authDomain: "login-form-e0a9e.firebaseapp.com",
  projectId: "login-form-e0a9e",
  storageBucket: "login-form-e0a9e.firebasestorage.app",
  messagingSenderId: "133416866580",
  appId: "1:133416866580:web:bdd8224d5689478baca801",
  measurementId: "G-KJZFGZ3J25",
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// --- SIGN UP LOGIC ---
document.getElementById("btn-signup").addEventListener("click", async () => {
  const email = document.getElementById("reg-email").value;
  const password = document.getElementById("reg-password").value;
  const firstName = document.getElementById("firstName").value;
  const lastName = document.getElementById("lastName").value;
  const msg = document.getElementById("signup-message");

  try {
    const userCredential = await createUserWithEmailAndPassword(
      auth,
      email,
      password,
    );
    const user = userCredential.user;

    // Professional Upgrade: Every new user is a 'shopper' by default
    await setDoc(doc(db, "users", user.uid), {
      firstName: firstName,
      lastName: lastName,
      email: email,
      role: "shopper",
    });

    msg.style.display = "block";
    msg.innerText = "Account Created! Please Login.";
    msg.style.color = "#2ecc71";
  } catch (error) {
    msg.style.display = "block";
    msg.innerText = error.message;
    msg.style.color = "#e74c3c";
  }
});

// --- LOGIN LOGIC ---
document.getElementById("btn-login").addEventListener("click", async () => {
  const email = document.getElementById("log-email").value;
  const password = document.getElementById("log-password").value;
  const msg = document.getElementById("login-message");

  try {
    // 1. Ensure the session is remembered
    await setPersistence(auth, browserLocalPersistence);
    const userCredential = await signInWithEmailAndPassword(
      auth,
      email,
      password,
    );
    const uid = userCredential.user.uid;

    // 2. FETCH THE ROLE: Check if this user is an Admin, Vendor, or Shopper
    const userDoc = await getDoc(doc(db, "users", uid));

    if (userDoc.exists()) {
      const userData = userDoc.data();
      const userRole = userData.role ? userData.role.toLowerCase() : "shopper";

      // 3. ROLE-BASED REDIRECT
      if (userRole === "admin") {
        window.location.href = "admin.html";
      } else if (userRole === "vendor") {
        window.location.href = "vendor.html";
      } else if (userRole === "driver") {
        window.location.href = "driver.html"; // Redirects to our new portal
      } else {
        window.location.href = "store.html";
      }
    } else {
      // Fallback if the user profile wasn't found
      window.location.href = "store.html";
    }
  } catch (error) {
    msg.style.display = "block";
    msg.innerText = "Invalid Credentials";
    msg.style.color = "#e74c3c";
  }
});

// --- PASSWORD VISIBILITY TOGGLE LOGIC ---

/**
 * @param {string} toggleId - The ID of the eye icon (span)
 * @param {string} inputId  - The ID of the password input field
 */
function setupPasswordToggle(toggleId, inputId) {
  const toggleIcon = document.getElementById(toggleId);
  const passwordInput = document.getElementById(inputId);

  if (toggleIcon && passwordInput) {
    toggleIcon.addEventListener("click", () => {
      // Check current state
      const isPassword = passwordInput.type === "password";

      // Switch types
      passwordInput.type = isPassword ? "text" : "password";

      // Update icon appearance
      toggleIcon.textContent = isPassword ? "🙈" : "👁️";

      // Accessibility: Optional focus back to input so user can keep typing
      passwordInput.focus();
    });
  }
}

// Initialize the toggle for both the Sign Up and Login forms
setupPasswordToggle("toggleRegPassword", "reg-password");
setupPasswordToggle("toggleLogPassword", "log-password");
