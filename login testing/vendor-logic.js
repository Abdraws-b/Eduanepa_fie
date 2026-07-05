import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import {
  getFirestore,
  collection,
  getDocs,
  updateDoc,
  doc,
  addDoc,
  getDoc,
  deleteDoc,
  serverTimestamp,
  where,
  onSnapshot,
  query,
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

import {
  getAuth,
  onAuthStateChanged,
  signOut,
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";

// Your shared Firebase config
const firebaseConfig = {
  apiKey: "AIzaSyCWYWjDG77Ywrg5i_E7Fhid18SVUyBEhmo",
  authDomain: "login-form-e0a9e.firebaseapp.com",
  projectId: "login-form-e0a9e",
  storageBucket: "login-form-e0a9e.firebasestorage.app",
  messagingSenderId: "133416866580",
  appId: "1:133416866580:web:bdd8224d5689478baca801",
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const auth = getAuth(app);

let currentVendorName = "";

// --- AUTH & SECURITY CHECK ---
onAuthStateChanged(auth, async (user) => {
  if (!user) {
    window.location.href = "index.html";
    return;
  }

  try {
    const userSnap = await getDoc(doc(db, "users", user.uid));
    if (
      userSnap.exists() &&
      (userSnap.data().role === "vendor" || userSnap.data().role === "admin")
    ) {
      currentVendorName = userSnap.data().firstName || "Vendor";

      // Update greetings on screen
      document.getElementById("vendor-greeting").innerText =
        `Welcome back, ${currentVendorName}`;
      document.getElementById("vendor-email").innerText =
        `Verified Vendor Account: ${user.email}`;

      // --- INITIALIZE DASHBOARD & UPLOAD LOGIC ---
      await loadVendorDashboard(); // Loads pending orders and payouts
      await loadMyInventory();
      setupVendorProductUpload(); // Initializes the new product upload form listeners
      initializeVendorInventory();
    } else {
      alert("Access denied. Authorized vendors only.");
      window.location.href = "index.html";
    }
  } catch (error) {
    console.error("Initialization Error:", error);
  }
});

// --- MAIN DASHBOARD LOAD ENGINE ---
async function loadVendorDashboard() {
  try {
    const ordersSnap = await getDocs(collection(db, "orders"));
    const payoutsSnap = await getDocs(collection(db, "payouts"));

    const pendingBody = document.getElementById("vendor-pending-body");
    const payoutsBody = document.getElementById("vendor-payouts-body");

    if (pendingBody) pendingBody.innerHTML = "";
    if (payoutsBody) payoutsBody.innerHTML = "";

    let pendingCount = 0;
    let unpaidEarnings = 0;

    // 1. Process active orders for things assigned to this vendor
    ordersSnap.forEach((orderDoc) => {
      const orderId = orderDoc.id;
      const orderData = orderDoc.data();

      if (orderData.items && Array.isArray(orderData.items)) {
        orderData.items.forEach((item, index) => {
          // Identify if this item belongs to our vendor and hasn't been paid yet
          if (
            item.vendorName === currentVendorName &&
            item.paymentStatus !== "Paid"
          ) {
            const itemPrice = parseFloat(item.price) || 0;
            const vendorShare = itemPrice * 0.85;

            unpaidEarnings += vendorShare;
            pendingCount++;

            // --- NEW LOGISTICS IMPLEMENTATION ---
            // Look for driverName and driverPhone (standardized fields for Admin to populate)
            const dName = orderData.driverName || "Awaiting Assignment";
            const dPhone = orderData.driverPhone || "";

            const logisticsHTML = `
              <div style="line-height: 1.2;">
                <span style="font-weight: 600; color: ${orderData.driverName ? "var(--text-dark)" : "#d35400"};">
                  ${dName}
                </span><br>
                <small style="color: var(--accent-brown); font-weight: 500;">${dPhone}</small>
              </div>
            `;

            // Check if the item is already marked as packed
            const isPacked = item.packingStatus === "Packed";
            const isPickedUp = item.packingStatus === "Picked Up"; // New Status for Requirement B4

            // 1. Generate the Security Token UI (Requirement B1/B2)
            const handoffCodeHTML =
              isPacked || isPickedUp
                ? `<div style="background: #2c3e50; color: #fff; padding: 4px 8px; border-radius: 4px; font-family: 'Courier New', monospace; font-weight: bold; text-align: center; letter-spacing: 1px;">
         ${orderData.handoffCode || "------"}
       </div>`
                : `<small style="color: #95a5a6; font-style: italic;">Code reveals after packing</small>`;

            // 2. Logic for the Action Button
            let actionButton = "";
            if (!isPacked && !isPickedUp) {
              actionButton = `<button class="pack-btn" data-order-id="${orderId}" data-item-index="${index}" style="background: #8e7355; color: white; border: none; padding: 8px 12px; border-radius: 4px; cursor: pointer;">Mark Packed</button>`;
            } else if (isPacked && !isPickedUp) {
              // This satisfies Requirement B4 (Confirming the hand-off)
              actionButton = `<button class="pickup-btn" data-order-id="${orderId}" data-item-index="${index}" style="background: #2ecc71; color: white; border: none; padding: 8px 12px; border-radius: 4px; cursor: pointer;">Confirm Pickup</button>`;
            } else {
              actionButton = `<span style="color: #27ae60; font-weight: bold;">✓ Dispatched</span>`;
            }

            const row = document.createElement("tr");
            row.innerHTML = `
    <td>#${orderId.substring(0, 6).toUpperCase()}</td>
    <td>
        <strong>${item.name}</strong><br>
        <small>Price: GHS ${itemPrice.toFixed(2)} | Qty: ${item.quantity || 1}</small>
    </td>
    <td style="font-weight: bold; color: #2e7d32;">GHS ${vendorShare.toFixed(2)}</td>
    <td>${logisticsHTML}</td>
    <td>${handoffCodeHTML}</td>
    <td>${actionButton}</td>
`;
            pendingBody.appendChild(row);
          }
        });
      }
    });

    // Handle Empty Queue State
    if (pendingCount === 0) {
      pendingBody.innerHTML = `<tr><td colspan="6" class="empty-state">No pending items to pack right now.</td></tr>`;
    }

    // Update Top Analytics Counters
    document.getElementById("vendor-pending-count").innerText = pendingCount;
    document.getElementById("vendor-unpaid-earnings").innerText =
      `GHS ${unpaidEarnings.toFixed(2)}`;

    // 2. Load Historical Settled Payout Logs (Maintains existing flexible matching logic)
    let payoutCount = 0;
    payoutsSnap.forEach((payoutDoc) => {
      const data = payoutDoc.data();
      const dbVendorName = (data.vendorName || "").toLowerCase().trim();
      const loggedInVendor = currentVendorName.toLowerCase().trim();

      if (
        dbVendorName === loggedInVendor ||
        loggedInVendor.includes(dbVendorName)
      ) {
        payoutCount++;
        const pDate = data.date
          ? new Date(data.date).toLocaleDateString()
          : "N/A";
        const pAmount = parseFloat(data.amountPaid) || 0;

        const row = document.createElement("tr");
        row.innerHTML = `
          <td>${pDate}</td>
          <td><small>#${payoutDoc.id.substring(0, 8)}</small></td>
          <td class="payout-tag">GHS ${pAmount.toFixed(2)}</td>
          <td>${data.itemsCount || 0} Items</td>
        `;
        payoutsBody.appendChild(row);
      }
    });

    if (payoutCount === 0) {
      payoutsBody.innerHTML = `<tr><td colspan="4" class="empty-state">No payout history found.</td></tr>`;
    }
  } catch (error) {
    console.error("Load Dashboard Error:", error);
  }
}

// --- ACTIVE EVENT LISTENER FOR MARK PACKED ---
document.addEventListener("click", async (e) => {
  if (e.target.classList.contains("pack-btn")) {
    const orderId = e.target.getAttribute("data-order-id");
    const itemIndex = parseInt(e.target.getAttribute("data-item-index"));

    try {
      e.target.disabled = true;
      e.target.innerText = "Saving...";

      // 1. Fetch the original order document
      const orderRef = doc(db, "orders", orderId);
      const orderSnap = await getDoc(orderRef);

      if (orderSnap.exists()) {
        const orderData = orderSnap.data();
        const updatedItems = [...orderData.items];

        // 2. Set packingStatus for this specific item index
        updatedItems[itemIndex] = {
          ...updatedItems[itemIndex],
          packingStatus: "Packed",
        };

        // 3. Save the modified items array back to Firestore
        await updateDoc(orderRef, { items: updatedItems });

        alert("Item marked as packed and ready for the driver!");
        await loadVendorDashboard(); // Reload layout
      }
    } catch (error) {
      console.error("Packing Update Error:", error);
      alert("Failed to update packing status.");
      e.target.disabled = false;
      e.target.innerText = "Mark Packed";
    }
  }
});

// --- LOGOUT ROUTINE ---
document.getElementById("vendor-logout")?.addEventListener("click", () => {
  signOut(auth).then(() => {
    window.location.href = "index.html";
  });
});

function setupVendorProductUpload() {
  const form = document.getElementById("vendor-product-form");
  const imageInput = document.getElementById("v-prod-image-url");
  const previewImg = document.getElementById("v-preview-img");
  const previewPlaceholder = document.getElementById("v-preview-placeholder");
  const submitBtn = document.getElementById("v-submit-btn");

  if (!form) return;

  // 1. Instant URL Preview Logic
  imageInput.addEventListener("input", () => {
    const url = imageInput.value.trim();
    if (url) {
      previewImg.src = url;
      previewImg.style.display = "block";
      previewPlaceholder.style.display = "none";
    } else {
      previewImg.style.display = "none";
      previewPlaceholder.style.display = "block";
    }
  });

  // Handle Broken Links
  previewImg.addEventListener("error", () => {
    previewImg.style.display = "none";
    previewPlaceholder.style.display = "block";
    previewPlaceholder.innerText = "⚠️ Invalid Image Link";
    previewPlaceholder.style.color = "#c0392b";
  });

  // 2. Submission Logic
  form.addEventListener("submit", async (e) => {
    e.preventDefault();

    // Safety check to ensure we have the vendor name from the auth check
    if (!currentVendorName) {
      alert("Error: Vendor profile not loaded. Please refresh.");
      return;
    }

    try {
      submitBtn.disabled = true;
      submitBtn.innerText = "Saving Product...";

      await addDoc(collection(db, "products"), {
        name: document.getElementById("v-prod-name").value,
        price: parseFloat(document.getElementById("v-prod-price").value),
        category: document.getElementById("v-prod-category").value,
        quantity: parseInt(document.getElementById("v-prod-quantity").value),
        image: imageInput.value.trim(),
        vendorName: currentVendorName, // Automatically uses logged-in name
        createdAt: serverTimestamp(),
        status: "active",
      });

      alert("Success! Your product is now live in the store.");
      form.reset();
      previewImg.style.display = "none";
      previewPlaceholder.style.display = "block";
      previewPlaceholder.innerText = "Image Preview Will Appear Here";
      previewPlaceholder.style.color = "var(--text-muted)";
    } catch (error) {
      console.error("Save Error:", error);
      alert("Failed to save product.");
    } finally {
      submitBtn.disabled = false;
      submitBtn.innerText = "Add Product to Shop";
    }
  });
}

// 1. Fetch and Display Only This Vendor's Products
async function loadMyInventory() {
  const inventoryBody = document.getElementById("vendor-inventory-body");
  if (!inventoryBody) return;

  try {
    // Query only products belonging to the logged-in vendor
    const q = query(
      collection(db, "products"),
      where("vendorName", "==", currentVendorName),
    );
    const querySnapshot = await getDocs(q);

    inventoryBody.innerHTML = "";

    if (querySnapshot.empty) {
      inventoryBody.innerHTML = `<tr><td colspan="6" class="empty-state">You haven't listed any products yet.</td></tr>`;
      return;
    }

    querySnapshot.forEach((productDoc) => {
      const product = productDoc.data();
      const prodId = productDoc.id;
      const isLowStock = product.quantity <= 5;

      inventoryBody.innerHTML += `
                <tr>
                    <td>
                        <div style="display: flex; align-items: center; gap: 10px;">
                            <img src="${product.image}" style="width: 40px; height: 40px; border-radius: 4px; object-fit: cover;">
                            <strong>${product.name}</strong>
                        </div>
                    </td>
                    <td>${product.category}</td>
                    <td><input type="number" step="0.01" value="${product.price}" class="edit-price" data-id="${prodId}" style="width: 80px; padding: 5px;"></td>
                    <td>
                        <input type="number" value="${product.quantity}" class="edit-qty" data-id="${prodId}" style="width: 60px; padding: 5px; ${isLowStock ? "border: 2px solid #e74c3c; color: #e74c3c;" : ""}">
                        ${isLowStock ? '<br><small style="color: #e74c3c; font-weight: bold;">Low Stock!</small>' : ""}
                    </td>
                    <td><span class="status-badge">${product.status || "Active"}</span></td>
                    <td>
                        <button class="save-btn" data-id="${prodId}" style="background: #27ae60; color: white; border: none; padding: 5px 10px; border-radius: 4px; cursor: pointer; margin-right: 5px;">Update</button>
                        <button class="delete-btn" data-id="${prodId}" style="background: #c0392b; color: white; border: none; padding: 5px 10px; border-radius: 4px; cursor: pointer;">Remove</button>
                    </td>
                </tr>
            `;
    });
  } catch (error) {
    console.error("Inventory Load Error:", error);
  }
}



let pendingInvAction = null;

document.addEventListener("click", async (e) => {
  const prodId = e.target.getAttribute("data-id");
  const modal = document.getElementById("inv-action-modal");
  const title = document.getElementById("inv-title");
  const text = document.getElementById("inv-text");
  const icon = document.getElementById("inv-icon");
  const actions = document.getElementById("inv-confirm-actions");
  const closeBtn = document.getElementById("inv-close-btn");

  // A. UPDATE LOGIC
  if (e.target.classList.contains("save-btn")) {
    const row = e.target.closest("tr");
    const newPrice = parseFloat(row.querySelector(".edit-price").value);
    const newQty = parseInt(row.querySelector(".edit-qty").value);

    // Set the "Task" to be performed later
    pendingInvAction = {
      type: "UPDATE",
      id: prodId,
      data: { price: newPrice, quantity: newQty }
    };

    title.innerText = "Save Changes?";
    text.innerText = "Are you sure you want to update the price and stock for this product?";
    icon.innerText = "💾";
    actions.style.display = "flex";
    closeBtn.style.display = "none";
    modal.style.display = "block";
  }

  // B. DELETE LOGIC
  if (e.target.classList.contains("delete-btn")) {
    pendingInvAction = { type: "DELETE", id: prodId };

    title.innerText = "Remove Product?";
    text.innerText = "This will remove the product from the public store. This action cannot be undone.";
    icon.innerText = "🗑️";
    actions.style.display = "flex";
    closeBtn.style.display = "none";
    modal.style.display = "block";
  }
});

// C. GLOBAL PROCEED HANDLER
document.getElementById("inv-proceed-btn")?.addEventListener("click", async () => {
  if (!pendingInvAction) return;

  const title = document.getElementById("inv-title");
  const text = document.getElementById("inv-text");
  const icon = document.getElementById("inv-icon");
  const actions = document.getElementById("inv-confirm-actions");
  const closeBtn = document.getElementById("inv-close-btn");

  try {
    actions.style.display = "none";
    text.innerText = "Syncing with database...";

    if (pendingInvAction.type === "UPDATE") {
      await updateDoc(doc(db, "products", pendingInvAction.id), pendingInvAction.data);
      title.innerText = "Updated!";
      text.innerText = "Product details have been synced successfully.";
      icon.innerText = "✅";
    } 
    else if (pendingInvAction.type === "DELETE") {
      await deleteDoc(doc(db, "products", pendingInvAction.id));
      title.innerText = "Removed";
      text.innerText = "The product has been deleted from your inventory.";
      icon.innerText = "🗑️";
    }

    closeBtn.style.display = "block";
    if (typeof loadMyInventory === "function") await loadMyInventory();
    pendingInvAction = null; // Reset

  } catch (err) {
    console.error(err);
    title.innerText = "Error";
    text.innerText = "Action failed. Please check your internet connection.";
    icon.innerText = "❌";
    closeBtn.style.display = "block";
  }
});

// Close/Cancel Listeners
document.getElementById("inv-cancel-btn").onclick = () => document.getElementById("inv-action-modal").style.display = "none";
document.getElementById("inv-close-btn").onclick = () => document.getElementById("inv-action-modal").style.display = "none";



// --- LIVE INVENTORY MANAGEMENT ---
function initializeVendorInventory() {
  const inventoryBody = document.getElementById("vendor-inventory-body");
  if (!inventoryBody) return;

  // Create a real-time listener for products belonging to THIS vendor
  const q = query(
    collection(db, "products"),
    where("vendorName", "==", currentVendorName),
  );

  onSnapshot(q, (snapshot) => {
    inventoryBody.innerHTML = "";

    if (snapshot.empty) {
      inventoryBody.innerHTML = `<tr><td colspan="6" class="empty-state">No products listed in your shop yet.</td></tr>`;
      return;
    }

    snapshot.forEach((productDoc) => {
      const product = productDoc.data();
      const prodId = productDoc.id;
      const isLowStock = product.quantity <= 5;

      const row = document.createElement("tr");
      row.innerHTML = `
        <td>
            <div style="display: flex; align-items: center; gap: 10px;">
                <img src="${product.image}" style="width: 45px; height: 45px; border-radius: 6px; object-fit: cover; border: 1px solid var(--border-color);">
                <span style="font-weight: 600;">${product.name}</span>
            </div>
        </td>
        <td><span class="status-badge">${product.category}</span></td>
        <td>
            <div style="display: flex; align-items: center; gap: 5px;">
                <span style="font-size: 0.8rem; color: var(--text-muted);">GHS</span>
                <input type="number" step="0.01" value="${product.price}" class="edit-input edit-price" data-id="${prodId}" style="width: 80px;">
            </div>
        </td>
        <td>
            <input type="number" value="${product.quantity}" class="edit-input edit-qty" data-id="${prodId}" 
                   style="width: 70px; ${isLowStock ? "border-color: #e74c3c; background: #fff5f5;" : ""}">
            ${isLowStock ? '<br><small style="color: #e74c3c; font-weight: bold; font-size: 0.7rem;">LOW STOCK</small>' : ""}
        </td>
        <td><span class="status-badge" style="color: var(--success-green); border-color: var(--success-green);">Active</span></td>
        <td>
            <div style="display: flex; gap: 8px;">
                <button class="v-action-btn v-save-btn" data-id="${prodId}" title="Save Changes">💾</button>
                <button class="v-action-btn v-delete-btn" data-id="${prodId}" title="Remove Product">🗑️</button>
            </div>
        </td>
      `;
      inventoryBody.appendChild(row);
    });
  });
}

// --- INVENTORY ACTIONS ---
document.addEventListener("click", async (e) => {
  const prodId = e.target.getAttribute("data-id");
  if (!prodId) return;

  // 1. SAVE/UPDATE LOGIC
  if (e.target.classList.contains("v-save-btn")) {
    const row = e.target.closest("tr");
    const newPrice = parseFloat(row.querySelector(".edit-price").value);
    const newQty = parseInt(row.querySelector(".edit-qty").value);

    try {
      e.target.innerText = "⏳";
      await updateDoc(doc(db, "products", prodId), {
        price: newPrice,
        quantity: newQty,
      });
      alert("Product updated successfully!");
    } catch (error) {
      console.error("Update Error:", error);
      alert("Failed to update product.");
    } finally {
      e.target.innerText = "💾";
    }
  }

  // 2. DELETE LOGIC
  if (e.target.classList.contains("v-delete-btn")) {
    if (
      confirm(
        "Are you sure you want to remove this product? This will delete it from the main store.",
      )
    ) {
      try {
        await deleteDoc(doc(db, "products", prodId));
      } catch (error) {
        console.error("Delete Error:", error);
        alert("Failed to remove product.");
      }
    }
  }
});





// Variable to store the specific item being handed off
let activePickupData = null;

document.addEventListener("click", async (e) => {
  if (e.target.classList.contains("pickup-btn")) {
    // Capture data from the button
    const orderId = e.target.getAttribute("data-order-id");
    const itemIndex = e.target.getAttribute("data-item-index");

    // Store it for the "Proceed" button logic
    activePickupData = { orderId, itemIndex };

    // Open Modal and Set Initial State
    const modal = document.getElementById("pickup-modal");
    document.getElementById("pickup-title").innerText = "Driver Hand-off";
    document.getElementById("pickup-text").innerText =
      "Has the driver provided the correct hand-off code for this item?";
    document.getElementById("pickup-icon").innerText = "🤝";

    document.getElementById("pickup-confirm-actions").style.display = "flex";
    document.getElementById("pickup-close-btn").style.display = "none";
    modal.style.display = "block";
  }
});

// Logic for the Modal "Confirm Pickup" Button
document
  .getElementById("pickup-proceed-btn")
  ?.addEventListener("click", async () => {
    if (!activePickupData) return;

    const { orderId, itemIndex } = activePickupData;
    const actions = document.getElementById("pickup-confirm-actions");
    const text = document.getElementById("pickup-text");
    const title = document.getElementById("pickup-title");
    const icon = document.getElementById("pickup-icon");
    const closeBtn = document.getElementById("pickup-close-btn");

    try {
      actions.style.display = "none";
      text.innerText = "Recording hand-off in system...";

      const orderRef = doc(db, "orders", orderId);
      const orderSnap = await getDoc(orderRef);
      const items = orderSnap.data().items;

      // Update status and timestamp (Requirement B4)
      items[itemIndex].packingStatus = "Picked Up";
      items[itemIndex].pickupTime = new Date().toISOString();

      await updateDoc(orderRef, { items: items });

      // Success State
      title.innerText = "Handoff Confirmed";
      text.innerText =
        "The item has been successfully handed over to the driver.";
      icon.innerText = "✅";
      closeBtn.style.display = "block";

      if (typeof loadVendorDashboard === "function") loadVendorDashboard();
    } catch (error) {
      console.error("Pickup Confirmation Error:", error);
      title.innerText = "System Error";
      text.innerText = "Failed to update status. Please check your connection.";
      icon.innerText = "❌";
      closeBtn.style.display = "block";
    }
  });

// Modal Close/Cancel Handlers
document.getElementById("pickup-cancel-btn")?.addEventListener("click", () => {
  document.getElementById("pickup-modal").style.display = "none";
  activePickupData = null;
});

document.getElementById("pickup-close-btn")?.addEventListener("click", () => {
  document.getElementById("pickup-modal").style.display = "none";
  activePickupData = null;
});
