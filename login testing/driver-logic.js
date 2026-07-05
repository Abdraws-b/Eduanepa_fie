import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import {
  getFirestore,
  collection,
  query,
  where,
  onSnapshot,
  doc,
  updateDoc,
  getDoc,
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";
import {
  getAuth,
  onAuthStateChanged,
  signOut,
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";

// Re-use your firebaseConfig from firebase-config.js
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
const db = getFirestore(app);
const auth = getAuth(app);

let currentDriverId = "";
let currentDriverName = "";
let activeOrderId = "";

// --- AUTH CHECK ---
onAuthStateChanged(auth, async (user) => {
  if (user) {
    const userDoc = await getDoc(doc(db, "users", user.uid));
    if (userDoc.exists()) {
      currentDriverName = userDoc.data().fullName; // CRITICAL: Get the name first
      document.getElementById("driver-name").innerText = `Welcome, ${currentDriverName}`;
      
      // Now that we have the name, load the orders
      loadAssignedOrders(); 
    }
  } else {
    window.location.href = "index.html";
  }
});


// --- LOAD ASSIGNED ORDERS ---
function loadAssignedOrders() {
  // Querying by name as per your current setup
  const q = query(
    collection(db, "orders"),
    where("driver", "==", currentDriverName)
    // Removed the 'status' check temporarily to test if orders show up
  );

  onSnapshot(q, (snapshot) => {
    const container = document.getElementById("assigned-orders-container");
    if (!container) return;
    
    container.innerHTML = "";

    if (snapshot.empty) {
      container.innerHTML = "<p class='empty-state'>No pending deliveries assigned to you.</p>";
      return;
    }

    snapshot.forEach((d) => {
      const data = d.data();
      // Only show if the order isn't already 'Completed'
      if(data.status !== "Completed") {
          const card = document.createElement("div");
          card.className = "delivery-card";
          card.innerHTML = `
                <h3>Order #${d.id.substring(0, 5)}</h3>
                <p><strong>Customer:</strong> ${data.customerName || 'N/A'}</p>
                <p><strong>Phone:</strong> ${data.phone || 'N/A'}</p>
                <p><strong>Status:</strong> ${data.status}</p>
                <button class="verify-btn" data-id="${d.id}">Complete Delivery</button>
            `;
          container.appendChild(card);
      }
    });
  });
}

// --- MODAL & VERIFICATION LOGIC ---
document.addEventListener("click", (e) => {
  if (e.target.classList.contains("verify-btn")) {
    activeOrderId = e.target.getAttribute("data-id");
    document.getElementById("verify-modal").style.display = "block";
  }
});

document
  .getElementById("confirm-verify")
  .addEventListener("click", async () => {
    const inputCode = document.getElementById("security-code-input").value;
    const orderRef = doc(db, "orders", activeOrderId);
    const orderSnap = await getDoc(orderRef);

    if (orderSnap.exists()) {
      const realCode = orderSnap.data().handoffCode;

      if (inputCode === realCode) {
        // SUCCESS: Update order to Completed
        await updateDoc(orderRef, {
          status: "Completed",
          deliveryTime: new Date().toISOString(),
        });

        // Update UI Modal
        document.getElementById("modal-title").innerText = "Success! ✅";
        document.getElementById("modal-text").innerText =
          "Security code matched. Delivery finalized.";
        document.getElementById("security-code-input").style.display = "none";
        document.getElementById("modal-actions").style.display = "none";
        document.getElementById("close-modal").style.display = "block";
      } else {
        alert("Incorrect Security Code. Please check with the customer.");
      }
    }
  });

// Logout & Close Modal
document.getElementById("driver-logout").onclick = () => signOut(auth);
document.getElementById("cancel-verify").onclick = () =>
  (document.getElementById("verify-modal").style.display = "none");
document.getElementById("close-modal").onclick = () => location.reload();
