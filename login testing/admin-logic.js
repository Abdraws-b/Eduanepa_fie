import {
  initializeApp,
  getApp,
  deleteApp,
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import {
  getFirestore,
  collection,
  getDocs,
  updateDoc,
  doc,
  getDoc,
  addDoc,
  deleteDoc,
  setDoc,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";
import {
  getAuth,
  onAuthStateChanged,
  signOut,
  createUserWithEmailAndPassword,
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";

import {
  getStorage,
  ref,
  uploadBytes,
  getDownloadURL,
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-storage.js";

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
const storage = getStorage(app);

// --- SEARCH & LOGISTICS STATE STORAGE ---
let allProducts = [];
let allOrders = [];
let allUsers = [];
let allDrivers = []; // Dynamic synchronized driver profiles

// --- AUTH & INITIALIZATION ---
onAuthStateChanged(auth, async (user) => {
  if (!user) {
    window.location.href = "index.html";
    return;
  }

  try {
    const userSnap = await getDoc(doc(db, "users", user.uid));

    if (userSnap.exists() && userSnap.data().role === "admin") {
      // Parallel loading: Synchronize drivers database alongside orders and payouts
      await Promise.all([
        loadOrders(),
        loadUsers(),
        loadInventory(),
        loadPayoutHistory(),
        loadDrivers(),
      ]);

      setupInventoryLogic();
      setupSearchListeners();
      setupDriverManagerLogic();
      setupPayoutUtilityListeners();
    } else {
      alert("Access Denied.");
      window.location.href = "store.html";
    }
  } catch (error) {
    console.error("Security Check Error:", error);
  }
});

// --- DYNAMIC DRIVER PROFILES ENGINE ---
// --- 1. LOAD & RENDER DRIVERS ---
async function loadDrivers() {
  try {
    const snap = await getDocs(collection(db, "drivers"));
    // Map the docs into our local array for global use
    allDrivers = snap.docs.map((d) => ({ id: d.id, ...d.data() }));

    const driverTagsEl = document.getElementById("active-drivers-tags");
    if (driverTagsEl) {
      driverTagsEl.innerHTML = "";
      allDrivers.forEach((drv) => {
        const span = document.createElement("span");
        span.style.cssText =
          "background: #f1f2f6; border: 1px solid #ced6e0; padding: 5px 12px; border-radius: 20px; font-size: 0.8rem; display: inline-flex; align-items: center; gap: 10px; font-weight: 500; color: #2c3e50; margin-bottom: 5px;";

        span.innerHTML = `
          <div>
            <strong style="display: block;">${drv.fullName || "Unknown"}</strong>
            <small style="color: #8e7355;">${drv.vehicle} • ${drv.phone || "No Phone"}</small>
          </div>
          <span style="color: #e74c3c; cursor: pointer; font-weight: bold; font-size: 1.1rem; line-height: 1; padding-left: 5px;" 
                onclick="deleteDriverProfile('${drv.id}')">×</span>
        `;
        driverTagsEl.appendChild(span);
      });
    }

    // Refresh orders table so the drop-down selectors update with the new drivers
    if (typeof renderOrders === "function") {
      renderOrders(allOrders);
    }
  } catch (error) {
    console.error("Error loading drivers:", error);
  }
}

// --- REFINED DRIVER ONBOARDING (WITH FIX FOR CLOSE BUTTON) ---
function setupDriverManagerLogic() {
  const registryForm = document.getElementById("driver-registry-form");
  const driverModal = document.getElementById("driver-success-modal");
  const closeBtn = document.getElementById("close-driver-success"); // The button

  if (!registryForm) return;

  // 1. ADD THE CLOSE LISTENER HERE (Ensures it always works)
  if (closeBtn && driverModal) {
    closeBtn.onclick = () => {
      driverModal.style.display = "none";
      // Optional: reload drivers to show the new tag immediately
      if (typeof loadDrivers === "function") loadDrivers();
    };
  }

  registryForm.addEventListener("submit", async (e) => {
    e.preventDefault();

    // Cleanup secondary app check
    try {
      deleteApp(getApp("Secondary"));
    } catch (err) {}

    const secondaryApp = initializeApp(firebaseConfig, "Secondary");
    const secondaryAuth = getAuth(secondaryApp);

    // Get values
    const name = document.getElementById("new-driver-name").value.trim();
    const email = document.getElementById("new-driver-email").value.trim();
    const password = document.getElementById("new-driver-pass").value.trim();
    const vehicle = document.getElementById("new-driver-vehicle").value.trim();
    const phone = document.getElementById("new-driver-phone").value.trim();

    try {
      showSystemModal(
        "Onboarding",
        "Creating secure driver account...",
        "⏳",
        false,
      );

      const userCredential = await createUserWithEmailAndPassword(
        secondaryAuth,
        email,
        password,
      );
      const uid = userCredential.user.uid;

      await signOut(secondaryAuth);
      await deleteApp(secondaryApp);

      // Save to Users (Role)
      await setDoc(doc(db, "users", uid), {
        fullName: name,
        email: email,
        role: "driver",
        createdAt: serverTimestamp(),
      });

      // Save to Drivers (Registry)
      await setDoc(doc(db, "drivers", uid), {
        fullName: name,
        vehicle: vehicle,
        phone: phone,
        email: email,
        uid: uid,
      });

      // Populate and Show the Modal
      document.getElementById("reg-driver-name").innerText = name;
      document.getElementById("reg-driver-email-display").innerText = email;
      document.getElementById("reg-driver-vehicle").innerText = vehicle;

      // Close the "Onboarding..." system modal first
      const sysModal = document.getElementById("sys-modal");
      if (sysModal) sysModal.style.display = "none";

      // Show the Success Modal
      if (driverModal) driverModal.style.display = "block";

      e.target.reset();
    } catch (error) {
      console.error("Onboarding error:", error);
      try {
        await deleteApp(secondaryApp);
      } catch (e) {}
      showSystemModal("Error", error.message, "❌", false);
    }
  });
}

// --- REFINED DELETE DRIVER (INTEGRATED WITH SYSTEM MODAL) ---
async function deleteDriverProfile(driverId) {
  // Use your custom system modal instead of browser confirm
  pendingSystemAction = { type: "DELETE_DRIVER", id: driverId };
  showSystemModal(
    "Remove Driver?",
    "This will revoke their portal access and remove them from the registry.",
    "⚠️",
  );
}
window.deleteDriverProfile = deleteDriverProfile;

// --- 4. THE DRIVER ASSIGNMENT LISTENER  ---
document.addEventListener("change", async (e) => {
  if (e.target.classList.contains("driver-select")) {
    const orderId = e.target.getAttribute("data-id");
    const selectedOption = e.target.options[e.target.selectedIndex];

    // Grabbing data from the attributes we will set in the render function
    const nameToAssign = selectedOption.value;
    const phoneToAssign = selectedOption.getAttribute("data-phone");

    if (!nameToAssign) return;

    try {
      const orderRef = doc(db, "orders", orderId);

      // Update the order in Firestore with both name and phone
      await updateDoc(orderRef, {
        driverName: nameToAssign,
        driverPhone: phoneToAssign,
        status: "Driver Assigned",
      });

      console.log(
        `Success: ${nameToAssign} (${phoneToAssign}) assigned to ${orderId}`,
      );
      alert(`Driver ${nameToAssign} assigned to order!`);
    } catch (error) {
      console.error("Error assigning driver:", error);
      alert("Failed to assign driver. Please try again.");
    }
  }
});

// --- ANALYTICS ENGINE ---
async function updateAnalytics() {
  try {
    const productsSnap = await getDocs(collection(db, "products"));
    const ordersSnap = await getDocs(collection(db, "orders"));

    const invEl = document.getElementById("stat-inventory");
    if (invEl) invEl.innerText = productsSnap.size;

    let totalGrossSales = 0;
    let totalTeamRevenue = 0;
    let totalVendorLiabilities = 0;
    let pendingCount = 0;

    ordersSnap.forEach((doc) => {
      const data = doc.data();
      const status = (data.status || "").toLowerCase();
      if (status === "pending") {
        pendingCount++;
      }

      const rawTotal = data.total ? data.total.toString() : "0";
      const cleanTotal = parseFloat(rawTotal.replace(/[^\d.]/g, "")) || 0;

      totalGrossSales += cleanTotal;
      totalTeamRevenue += cleanTotal * 0.15;

      if (data.items && Array.isArray(data.items)) {
        data.items.forEach((item) => {
          if (item.vendorName && item.paymentStatus !== "Paid") {
            const itemPrice = parseFloat(item.price) || 0;
            totalVendorLiabilities += itemPrice * 0.85;
          }
        });
      }
    });

    const ordersEl = document.getElementById("stat-orders");
    if (ordersEl) ordersEl.innerText = pendingCount;

    const grossEl = document.getElementById("stat-gross-total");
    if (grossEl)
      grossEl.innerText = `GHS ${totalGrossSales.toLocaleString(undefined, { minimumFractionDigits: 2 })}`;

    const teamEl = document.getElementById("stat-team-revenue");
    if (teamEl)
      teamEl.innerText = `GHS ${totalTeamRevenue.toLocaleString(undefined, { minimumFractionDigits: 2 })}`;

    const debtEl = document.getElementById("stat-vendor-debt");
    if (debtEl)
      debtEl.innerText = `GHS ${totalVendorLiabilities.toLocaleString(undefined, { minimumFractionDigits: 2 })}`;
  } catch (error) {
    console.error("Analytics Calculation Error:", error);
  }
}

// --- SEARCH LISTENERS ---
function setupSearchListeners() {
  // document
  //   .getElementById("inventory-search")
  //   ?.addEventListener("input", (e) => {
  //     const term = e.target.value.toLowerCase();
  //     const filtered = allProducts.filter((p) =>
  //       p.data.name.toLowerCase().includes(term),
  //     );
  //     renderInventory(filtered);
  //   });

  document.getElementById("user-search")?.addEventListener("input", (e) => {
    const term = e.target.value.toLowerCase();
    const filtered = allUsers.filter((u) =>
      u.data.email.toLowerCase().includes(term),
    );
    renderUsers(filtered);
  });

  document.getElementById("order-search")?.addEventListener("input", (e) => {
    const term = e.target.value.toLowerCase();
    const filtered = allOrders.filter((o) =>
      o.data.customerEmail.toLowerCase().includes(term),
    );
    renderOrders(filtered);
  });
}



// --- VENDOR FILTER LOGIC ---

// 1. Function to fill the dropdown with unique vendor names
function populateVendorFilter(products) {
    const filter = document.getElementById("vendor-filter");
    if (!filter) return;

    // Get unique vendor names from the products array
    const vendors = [...new Set(products.map(p => p.data.vendorName || "Admin"))];
    
    // Reset but keep the "All Vendors" option
    filter.innerHTML = '<option value="all">All Vendors</option>';
    
    vendors.sort().forEach(vendor => {
        const option = document.createElement("option");
        option.value = vendor.toLowerCase();
        option.textContent = vendor.toUpperCase();
        filter.appendChild(option);
    });
}

// 2. Main Filtering Event Listener
document.getElementById("vendor-filter").addEventListener("change", (e) => {
    const selectedVendor = e.target.value;
    const searchTerm = document.getElementById("inventory-search").value.toLowerCase();
    
    applyFilters(selectedVendor, searchTerm);
});

// 3. Search Bar Integration (so they work together)
document.getElementById("inventory-search").addEventListener("input", (e) => {
    const searchTerm = e.target.value.toLowerCase();
    const selectedVendor = document.getElementById("vendor-filter").value;
    
    applyFilters(selectedVendor, searchTerm);
});

// 4. The "Engine" that hides/shows rows
function applyFilters(selectedVendor, searchTerm) {
    const rows = document.querySelectorAll("#inventory-body tr");
    
    // 1. Prepare search terms
    const search = searchTerm.trim().toLowerCase();
    const vendor = selectedVendor.toLowerCase();

    rows.forEach(row => {
        // 2. TARGET ONLY SPECIFIC CELLS
        // We look specifically for the Product Name (strong) in the first cell
        const nameCell = row.querySelector("td:first-child strong");
        // We look for the vendor badge or the specific vendor text
        const vendorCell = row.querySelector(".vendor-badge") || row.querySelector("td span");

        const rowName = nameCell ? nameCell.textContent.toLowerCase() : "";
        const rowVendor = vendorCell ? vendorCell.textContent.toLowerCase() : "";

        // 3. THE "AND" LOGIC (&&)
        // Match Vendor: If 'all' is selected OR the vendor name matches
        const matchesVendor = (vendor === "all" || rowVendor.includes(vendor));
        
        // Match Search: If search is empty OR the product name includes the search term
        const matchesSearch = (search === "" || rowName.includes(search));

        // 4. FINAL DECISION
        // Both conditions MUST be true. If it's David's item BUT not named Tilapia,
        // it will be hidden.
        if (matchesVendor && matchesSearch) {
            row.style.display = ""; // Show
        } else {
            row.style.display = "none"; // Hide
        }
    });
}
//this function populateVendorFilter(products) ends here





// --- UPDATED RENDERING FUNCTION FOR ADMIN ---
function renderInventory(products) {

  populateVendorFilter(products);

  const inventoryBody = document.getElementById("inventory-body");
  if (!inventoryBody) return;
  inventoryBody.innerHTML = "";

  products.forEach((p) => {
    const data = p.data;
    const qty = parseInt(data.quantity) || 0;
    const isLowStock = qty <= 5;

    // IMAGE HANDLING: Fallback if image is missing
    const thumbUrl =
      data.image || data.imageUrl || "https://via.placeholder.com/40";

    // PRICE OPTION HANDLING: Create inputs for each bulk/unit option
    let priceHtml = "";
    if (data.options && Array.isArray(data.options)) {
      data.options.forEach((opt, idx) => {
        priceHtml += `
                <div style="display: flex; align-items: center; gap: 5px; margin-bottom: 5px;">
                    <input type="text" class="edit-opt-label" data-id="${p.id}" data-idx="${idx}" value="${opt.label}" style="width: 80px; font-size: 0.75rem; padding: 2px;">
                    <input type="number" class="edit-opt-price" data-id="${p.id}" data-idx="${idx}" value="${opt.price}" step="0.01" style="width: 60px; font-size: 0.75rem; padding: 2px;">
                </div>
            `;
      });
    } else {
      // Fallback if old data structure exists
      priceHtml = `<input type="number" class="edit-price" data-id="${p.id}" value="${data.price || 0}" step="0.01" style="width: 80px;">`;
    }

    const row = document.createElement("tr");
    if (isLowStock) row.style.backgroundColor = "#fff9f9";

    row.innerHTML = `
      <td>
        <div style="display: flex; align-items: center; gap: 10px;">
            <img src="${thumbUrl}" style="width: 40px; height: 40px; border-radius: 6px; object-fit: cover; border: 1px solid #eee;">
            <div>
                <strong style="display: block;">${data.name}</strong>
                <span style="background: #3c2f2a; color: white; padding: 2px 6px; border-radius: 4px; font-size: 0.65rem; font-weight: bold;">
                    ${(data.vendorName || "ADMIN").toUpperCase()}
                </span>
            </div>
        </div>
      </td>
      <td><span style="font-size: 0.85rem; color: #7f8c8d;">${data.category ? data.category.replace("_", " ") : "General"}</span></td>
      <td>
          <select class="edit-type" data-id="${p.id}" style="padding: 4px; font-size: 0.85rem;">
              <option value="retail" ${data.type === "retail" ? "selected" : ""}>Retail</option>
              <option value="wholesale" ${data.type === "wholesale" ? "selected" : ""}>Wholesale</option>
          </select>
      </td>
      <td>
        <div class="price-options-wrapper">
            ${priceHtml}
        </div>
      </td>
      <td>
        <div style="display: flex; flex-direction: column; align-items: center;">
            <input type="number" class="edit-qty" data-id="${p.id}" value="${qty}" style="width: 60px; text-align: center; font-weight: bold; border: 1px solid ${isLowStock ? "#e74c3c" : "#ccc"}; border-radius: 4px;">
            ${isLowStock ? '<span style="color: #e74c3c; font-size: 0.6rem; font-weight: bold; margin-top: 3px;">LOW STOCK</span>' : ""}
        </div>
      </td>
      <td>
          <div style="display: flex; gap: 5px;">
              <button class="save-btn" data-id="${p.id}" style="background: #27ae60; color: white; border: none; padding: 6px 12px; border-radius: 4px; cursor: pointer; font-size: 0.85rem;">Save</button>
              <button class="delete-btn" data-id="${p.id}" style="background: #e74c3c; color: white; border: none; padding: 6px 12px; border-radius: 4px; cursor: pointer; font-size: 0.85rem;">Delete</button>
          </div>
      </td>
    `;
    inventoryBody.appendChild(row);
  });
}






// --- UPDATED USER ACCESS MANAGEMENT RENDERING ---
function renderUsers(users) {
  const usersBody = document.getElementById("users-body");
  if (!usersBody) return;
  usersBody.innerHTML = "";

  users.forEach((u) => {
    // Prevent the logged-in admin from editing/demoting their own admin profile
    if (u.id === auth.currentUser.uid) return;

    const currentRole = u.data.role || "shopper";
    const row = document.createElement("tr");

    // Dynamic Button Setup based on current role state
    let actionButtonHTML = "";
    if (currentRole === "vendor") {
      actionButtonHTML = `
        <button class="demote-btn" data-uid="${u.id}" style="background-color: #e74c3c; color: white; border: none; padding: 6px 12px; border-radius: 4px; cursor: pointer;">
          Revoke Vendor (Make Shopper)
        </button>
      `;
    } else {
      actionButtonHTML = `
        <button class="promote-btn" data-uid="${u.id}">Make Vendor</button>
      `;
    }

    row.innerHTML = `
      <td>${u.data.firstName || "User"}</td>
      <td>${u.data.email}</td>
      <td><span class="role-badge ${currentRole}">${currentRole}</span></td>
      <td>${actionButtonHTML}</td>
    `;
    usersBody.appendChild(row);
  });
}

async function assignVendorsToOrder(items) {
  try {
    const usersSnap = await getDocs(collection(db, "users"));
    const vendors = [];

    usersSnap.forEach((doc) => {
      const data = doc.data();
      if (data.role === "admin" || data.role === "vendor") {
        vendors.push({ id: doc.id, ...data });
      }
    });

    return items.map((item, index) => {
      // FIX: If the item already has a valid vendorName assigned from the database, KEEP IT!
      if (
        item.vendorName &&
        item.vendorName !== "Auto-assigning..." &&
        item.vendorName !== "Unassigned"
      ) {
        return item;
      }

      // Fallback: Only auto-assign round-robin if the item has no vendor at all
      const assignedVendor = vendors[index % vendors.length];
      return {
        ...item,
        vendorId: assignedVendor ? assignedVendor.id : "system",
        vendorName: assignedVendor
          ? assignedVendor.firstName || "Main Warehouse"
          : "Unassigned",
      };
    });
  } catch (error) {
    console.error("Vendor Assignment Error:", error);
    return items;
  }
}

function renderOrders(orders) {
  const ordersBody = document.getElementById("orders-body");
  if (!ordersBody) return;
  ordersBody.innerHTML = "";

  orders.forEach((o) => {
    const rawTotal = o.data.total
      ? o.data.total.toString().replace(/[^0-9.]/g, "")
      : "0";
    const totalNum = parseFloat(rawTotal) || 0;

    const teamCommission = totalNum * 0.15;
    const vendorPay = totalNum - teamCommission;

    const customerName = o.data.customerName || "Unknown Customer";
    const customerId = o.data.customerId || "N/A";
    const address = o.data.deliveryAddress || "No Address Provided";
    const email = o.data.customerEmail || "N/A";
    const contact = o.data.phone || "No Contact";
    const logisticsType = o.data.deliveryType || "Office Pickup";

    const itemsDisplay =
      o.data.items && Array.isArray(o.data.items)
        ? o.data.items
            .map(
              (i) => `
            <div style="margin-bottom: 5px; padding-bottom: 5px; border-bottom: 1px solid #eee;">
                <strong>${i.name}</strong><br>
                <small class="vendor-tag" style="color: #27ae60;">Vendor: ${i.vendorName || "Auto-assigning..."}</small>
            </div>
          `,
            )
            .join("")
        : "No items";

    // GENERATES DYNAMIC DROP-DOWN POPULATED FROM FIRESTORE "drivers" COLLECTION

    let driverDropdownHtml = `
  <select class="driver-select" data-id="${o.id}" style="padding: 6px; border-radius: 4px; border: 1px solid #ccc; font-size: 0.85rem; width: 150px;">
    <option value="" data-phone="">-- Assign Driver --</option>
`;

    allDrivers.forEach((drv) => {
      // Use fullName to match your database keys
      const isSelected = o.data.driverName === drv.fullName ? "selected" : "";

      // Store the phone number in the data-phone attribute
      driverDropdownHtml += `
    <option value="${drv.fullName}" data-phone="${drv.phone || ""}" ${isSelected}>
      ${drv.fullName} (${drv.vehicle})
    </option>`;
    });

    driverDropdownHtml += `</select>`;

    const row = document.createElement("tr");
    row.innerHTML = `
      <td data-label="Order ID">#${o.id.substring(0, 5)}</td>
      <td data-label="Customer Info">
          <strong>${customerName}</strong><br>
          <small>ID: ${customerId}</small><br>
          <small style="color: #3498db;">${email}</small><br>
          <small style="font-weight: bold; color: #2c3e50;">📞 ${contact}</small><br> 
          <small style="color: #666;">${address}</small>
      </td>
      <td data-label="Items & Vendor">${itemsDisplay}</td>
      
      <td data-label="Financial Split">
        <div style="font-size: 0.9rem; color: #2c3e50;"><strong>Gross:</strong> GHS ${totalNum.toFixed(2)}</div>
        <div style="font-size: 0.8rem; color: #e74c3c;"><strong>Team (15%):</strong> -GHS ${teamCommission.toFixed(2)}</div>
        <div style="font-size: 0.85rem; color: #27ae60; font-weight: bold; border-top: 1px solid #eee; margin-top: 4px;">
            <strong>Vendor Net:</strong> GHS ${vendorPay.toFixed(2)}
        </div>
      </td>

      <td data-label="Logistics Type">
        <span class="logistics-badge ${logisticsType.toLowerCase().replace(/\s+/g, "-")}">
            ${logisticsType}
        </span>
      </td>

      <td data-label="Total" style="font-weight: bold;">
        GHS ${totalNum.toFixed(2)}
      </td>

      <td data-label="Driver">
        ${driverDropdownHtml}
      </td>

      <td data-label="Status">
        <span class="status-${(o.data.status || "pending").toLowerCase()}">
            ${o.data.status || "Pending"}
        </span>
      </td>
      <td data-label="Actions" style="display: flex; flex-direction: column; gap: 5px;">
        <button class="process-btn" data-id="${o.id}">Mark Processed</button>
        <button class="cancel-btn" data-id="${o.id}" 
                style="background: #e74c3c; color: white; border: none; padding: 5px 10px; border-radius: 4px; cursor: pointer;">
            Cancel Order
        </button>
      </td>
    `;
    ordersBody.appendChild(row);
  });
}

// --- DATA FETCHERS ---
async function loadInventory() {
  const snap = await getDocs(collection(db, "products"));
  allProducts = snap.docs.map((d) => ({ id: d.id, data: d.data() }));
  renderInventory(allProducts);
  updateAnalytics();
}

async function loadUsers() {
  const snap = await getDocs(collection(db, "users"));
  allUsers = snap.docs.map((d) => ({ id: d.id, data: d.data() }));
  renderUsers(allUsers);
}

// --- NEW ASSIGNMENT FUNCTION ---
async function assignDriverToOrder(orderId, driverId, driverName) {
  try {
    const orderRef = doc(db, "orders", orderId);

    // This updates the order with the fields the Driver Portal is looking for
    await updateDoc(orderRef, {
      driver: driverName, // Used by your driver-logic.js query
      assignedDriverId: driverId, // Best practice for unique identification
      status: "Processed", // Matches the filter in your driver-logic.js
      lastUpdated: serverTimestamp(),
    });

    // Close any open system modals and show success
    const sysModal = document.getElementById("sys-modal");
    if (sysModal) sysModal.style.display = "none";

    showSystemModal("Success", `Order assigned to ${driverName}`, "✅", false);

    // Refresh the table to show the new assignment
    loadOrders();
  } catch (error) {
    console.error("Assignment Error:", error);
    showSystemModal(
      "Error",
      "Could not assign driver. Try again.",
      "❌",
      false,
    );
  }
}

async function loadOrders() {
  const snap = await getDocs(collection(db, "orders"));
  const rawOrders = snap.docs.map((d) => ({ id: d.id, data: d.data() }));

  const processedOrders = await Promise.all(
    rawOrders.map(async (order) => {
      if (order.data.items) {
        const assignedItems = await assignVendorsToOrder(order.data.items);
        return {
          ...order,
          data: { ...order.data, items: assignedItems },
        };
      }
      return order;
    }),
  );

  allOrders = processedOrders;
  renderOrders(allOrders);
  await renderDebtLedger(allOrders);
  await updateAnalytics();

  // Inside your loadOrders() loop
  const assignBtn = document.createElement("button");
  assignBtn.className = "assign-btn";
  assignBtn.innerText = "Assign";

  assignBtn.onclick = () => {
    // 1. Find the dropdown (select) next to this button
    const driverSelect = document.getElementById(`driver-select-${doc.id}`);

    // 2. Get the ID and Name of the driver chosen
    const selectedDriverId = driverSelect.value;
    const selectedDriverName =
      driverSelect.options[driverSelect.selectedIndex].text;

    if (!selectedDriverId) {
      showSystemModal(
        "Wait!",
        "Please select a driver from the list first.",
        "⚠️",
        false,
      );
      return;
    }

    // 3. CALL THE FUNCTION (This will make the code "brighten up" in your editor!)
    assignDriverToOrder(doc.id, selectedDriverId, selectedDriverName);
  };
}

// --- CSV EXPORT ---
document.getElementById("btn-export-orders")?.addEventListener("click", () => {
  if (allOrders.length === 0) return alert("No orders found to export.");

  let csvContent =
    "data:text/csv;charset=utf-8,Order ID,Customer Email,Items,Total Amount,Status\n";

  allOrders.forEach((o) => {
    const items = (o.data.items || []).map((i) => i.name).join(" | ");
    csvContent += `${o.id},${o.data.customerEmail},"${items}",${o.data.total},${o.data.status}\n`;
  });

  const encodedUri = encodeURI(csvContent);
  const link = document.createElement("a");
  link.setAttribute("href", encodedUri);
  link.setAttribute(
    "download",
    `Orders_Export_${new Date().toISOString().split("T")[0]}.csv`,
  );
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
});

async function setupInventoryLogic() {
  const productForm = document.getElementById("product-form");
  const vendorSelect = document.getElementById("prod-vendor");
  const fileInput = document.getElementById("prod-image-file");
  const urlInput = document.getElementById("prod-image-url"); // New URL Input
  const previewImg = document.getElementById("preview-img");
  const previewPlaceholder = document.getElementById("preview-placeholder");
  const submitBtn = document.getElementById("submit-btn");

  if (!productForm) return;

  // 1. LIVE PREVIEW (Works for both File and URL)
  if (fileInput) {
    fileInput.addEventListener("change", function () {
      const file = this.files[0];
      if (file) {
        urlInput.value = ""; // Clear URL if file is selected
        const reader = new FileReader();
        reader.onload = (e) => {
          previewImg.src = e.target.result;
          previewImg.style.display = "block";
          previewPlaceholder.style.display = "none";
        };
        reader.readAsDataURL(file);
      }
    });
  }

  if (urlInput) {
    urlInput.addEventListener("input", function () {
      if (this.value) {
        fileInput.value = ""; // Clear File if URL is pasted
        previewImg.src = this.value;
        previewImg.style.display = "block";
        previewPlaceholder.style.display = "none";
      }
    });
  }

  // 2. VENDOR DROPDOWN (Keep your existing logic)
  async function populateVendorDropdown() {
    if (!vendorSelect) return;
    try {
      const querySnapshot = await getDocs(collection(db, "users"));
      vendorSelect.innerHTML = `<option value="" disabled selected>Assign to Vendor</option>`;
      querySnapshot.forEach((userDoc) => {
        const userData = userDoc.data();
        if (userData.role?.toLowerCase() === "vendor") {
          const option = document.createElement("option");
          option.value = userData.firstName || "Unnamed Vendor";
          option.textContent = userData.firstName || "Unnamed Vendor";
          vendorSelect.appendChild(option);
        }
      });
    } catch (err) {
      console.error(err);
    }
  }
  populateVendorDropdown();

  // --- NEW: DYNAMIC OPTIONS ROW GENERATOR ---
  const addOptionBtn = document.getElementById("add-option-btn");
  const optionsList = document.getElementById("options-list");

  if (addOptionBtn && optionsList) {
    addOptionBtn.addEventListener("click", () => {
      const row = document.createElement("div");
      row.className = "option-row";
      row.style = "display: flex; gap: 8px; margin-bottom: 10px;";
      row.innerHTML = `
        <input type="text" class="opt-label" placeholder="Option name" required style="flex: 2; padding: 10px; border: 1px solid #ddd; border-radius: 6px; font-size: 0.85rem;">
        <input type="number" class="opt-price" placeholder="Price" step="0.01" required style="flex: 1; padding: 10px; border: 1px solid #ddd; border-radius: 6px; font-size: 0.85rem;">
        <button type="button" class="remove-opt-btn" style="background: none; border: none; color: #e74c3c; cursor: pointer; font-size: 1.2rem;">&times;</button>
      `;
      optionsList.appendChild(row);

      // Add listener to the NEW remove button
      row.querySelector(".remove-opt-btn").addEventListener("click", () => {
        row.remove();
      });
    });
  }

  // 3. PRODUCT SUBMISSION
  // 3. PRODUCT SUBMISSION (Updated for Bulk & Unit Pricing)
  productForm.addEventListener("submit", async (e) => {
    e.preventDefault();

    // --- NEW LOGIC: COLLECTING DYNAMIC OPTIONS ---
    const optionRows = document.querySelectorAll(".option-row");
    const optionsArray = Array.from(optionRows)
      .map((row) => ({
        label: row.querySelector(".opt-label").value.trim(),
        price: parseFloat(row.querySelector(".opt-price").value),
      }))
      .filter((opt) => opt.label && !isNaN(opt.price));

    // Validation to ensure at least one price exists
    if (optionsArray.length === 0) {
      alert(
        "Please add at least one pricing option (e.g., Crate or Single Unit).",
      );
      return;
    }

    // Standard Fields
    const name = document.getElementById("prod-name").value;
    const category = document.getElementById("prod-category").value;
    // Note: 'type' is preserved if you still use it, though 'options' usually replaces its necessity
    const type = document.getElementById("prod-type")
      ? document.getElementById("prod-type").value
      : "standard";
    const vendorName = document.getElementById("prod-vendor").value;
    const quantity =
      parseInt(document.getElementById("prod-quantity").value) || 0;

    const imageFile = fileInput.files[0];
    const imageUrl = urlInput.value.trim();

    if (!imageFile && !imageUrl) {
      alert("Please upload a file or provide an image URL.");
      return;
    }

    try {
      submitBtn.disabled = true;
      submitBtn.innerText = "Processing Image...";

      let finalImageUrl = "";

      // LOGIC SWITCH: File Upload vs URL (Preserved)
      if (imageFile) {
        submitBtn.innerText = "Uploading to Cloud...";
        const fileRef = ref(
          storage,
          `products/${Date.now()}_${imageFile.name}`,
        );
        const uploadResult = await uploadBytes(fileRef, imageFile);
        finalImageUrl = await getDownloadURL(uploadResult.ref);
      } else {
        finalImageUrl = imageUrl;
      }

      // SAVE TO FIRESTORE (Updated Data Structure)
      await addDoc(collection(db, "products"), {
        name,
        options: optionsArray, // NEW: The array of bulk/unit choices
        hasOptions: true, // NEW: Flag for the storefront modal logic
        category,
        type,
        vendorName,
        quantity,
        image: finalImageUrl,
        createdAt: serverTimestamp(),
      });

      // SUCCESS UI (Preserved)
      document.getElementById("modal-prod-name").innerText = name;
      document.getElementById("modal-prod-vendor").innerText = vendorName;
      document.getElementById("modal-prod-img").src = finalImageUrl;

      const inventoryModal = document.getElementById("inventory-success-modal");
      if (inventoryModal) inventoryModal.style.display = "block";

      // RESET (Updated to clear dynamic options)
      productForm.reset();

      // Reset dynamic rows to just one empty row
      const optionsList = document.getElementById("options-list");
      optionsList.innerHTML = `
            <div class="option-row" style="display: flex; gap: 8px; margin-bottom: 10px;">
                <input type="text" class="opt-label" placeholder="Size/Qty (e.g. Crate)" required style="flex: 2; padding: 10px; border: 1px solid #ddd; border-radius: 6px;">
                <input type="number" class="opt-price" placeholder="Price" step="0.01" required style="flex: 1; padding: 10px; border: 1px solid #ddd; border-radius: 6px;">
            </div>
        `;

      previewImg.style.display = "none";
      previewPlaceholder.style.display = "block";
      submitBtn.disabled = false;
      submitBtn.innerText = "Add Product";

      if (typeof loadInventory === "function") await loadInventory();
    } catch (error) {
      console.error("Error adding product: ", error);
      submitBtn.disabled = false;
      submitBtn.innerText = "Add Product";
    }
  });
}

// This listener must stay OUTSIDE the function above
document
  .getElementById("close-inventory-success")
  ?.addEventListener("click", () => {
    const modal = document.getElementById("inventory-success-modal");
    if (modal) modal.style.display = "none";
  });

let pendingRoleUpdate = null;
let pendingSystemAction = null; // New state for non-role actions

// --- 0. UTILITY FUNCTION TO SHOW MODAL ---
function showSystemModal(title, text, icon, isConfirm = true) {
  document.getElementById("sys-title").innerText = title;
  document.getElementById("sys-text").innerText = text;
  document.getElementById("sys-icon").innerText = icon;
  document.getElementById("sys-confirm-actions").style.display = isConfirm
    ? "flex"
    : "none";
  document.getElementById("sys-close-btn").style.display = isConfirm
    ? "none"
    : "block";
  document.getElementById("system-modal").style.display = "block";
}

// 1. CLEAR PROCESSED ORDERS
document.getElementById("btn-clear-orders")?.addEventListener("click", () => {
  pendingSystemAction = { type: "CLEAR_ORDERS" };
  showSystemModal(
    "Clear History?",
    "Permanently delete all 'Processed' orders from the database?",
    "🧹",
  );
});

// --- GLOBAL CLICK INTERACTION LISTENER ---
document.addEventListener("click", async (e) => {
  const id =
    e.target.getAttribute("data-id") || e.target.getAttribute("data-uid");

  // Role Modal Elements (Original)
  const roleModal = document.getElementById("role-modal");
  const roleTitle = document.getElementById("role-title");
  const roleText = document.getElementById("role-text");
  const roleIcon = document.getElementById("role-icon");
  const roleActions = document.getElementById("role-confirm-actions");
  const roleCloseBtn = document.getElementById("role-close-btn");

  if (!id) return;

  // --- UPGRADED DELETE LOGIC ---
if (e.target.classList.contains("delete-btn")) {
    const id = e.target.getAttribute("data-id");
    const row = e.target.closest("tr");

    if (!id) return;

    (async () => {
      try {
        // 1. ASKING FOR CONFIRMATION (Using Custom UI)
        const confirmed = await showSystemAlert(
          "Delete Product?",
          "Are you sure? This will permanently remove this vendor's item from the live store.",
          "confirm",
        );

        if (confirmed) {
          // UI Feedback: Visual cue that processing has started
          row.style.opacity = "0.5";
          row.style.pointerEvents = "none";

          // 2. FIREBASE ACTION
          const productRef = doc(db, "products", id);
          await deleteDoc(productRef);

          // 3. UI CLEANUP
          row.remove();

          // 4. SUCCESS FEEDBACK (Using Custom UI)
          await showSystemAlert(
            "Product Removed", 
            "The inventory item has been successfully deleted.", 
            "success"
          );
        }
      } catch (error) {
        console.error("Delete Error:", error);
        row.style.opacity = "1"; 
        row.style.pointerEvents = "auto";

        // ERROR FEEDBACK (Using Custom UI)
        await showSystemAlert(
          "Delete Failed", 
          "We encountered an error while trying to remove this product.", 
          "error"
        );
      }
    })();
}
  // 2. SAVE PRODUCT EDITS (Upgraded for Multi-Price & Vendor Support)
  if (e.target.classList.contains("save-btn")) {
    // We define 'id' right here so the rest of the code knows what to update
    const id = e.target.getAttribute("data-id");
    const btn = e.target;

    // Safety check: if there's no ID, stop before an error occurs
    if (!id) {
      console.error("Save failed: No product ID found on button.");
      return;
    }

    // UI Feedback: Disable button to prevent double-clicks
    const originalText = btn.innerText;
    btn.innerText = "Saving...";
    btn.disabled = true;

    // We use a self-invoking async function so we can use 'await' safely
    // without breaking the rest of your script file.
    (async () => {
      try {
        // 1. Grab basic fields
        const type = document.querySelector(
          `.edit-type[data-id="${id}"]`,
        ).value;
        const quantity =
          parseInt(
            document.querySelector(`.edit-qty[data-id="${id}"]`).value,
          ) || 0;

        // 2. Grab all Price Options (The new implementation)
        const labelInputs = document.querySelectorAll(
          `.edit-opt-label[data-id="${id}"]`,
        );
        const priceInputs = document.querySelectorAll(
          `.edit-opt-price[data-id="${id}"]`,
        );

        let updatedOptions = [];
        labelInputs.forEach((input, index) => {
          updatedOptions.push({
            label: input.value,
            price: parseFloat(priceInputs[index].value) || 0,
          });
        });

        // 3. Update Firebase
        // Ensure 'db' and 'doc'/'updateDoc' are available in your file
        const productRef = doc(db, "products", id);
        await updateDoc(productRef, {
          quantity: quantity,
          type: type,
          options: updatedOptions,
          lastUpdated: new Date(),
        });

       // 4. Success Feedback using CUSTOM UI
        
        await showSystemAlert(
          "Inventory Updated", 
          "The pricing and stock for this item have been saved successfully.", 
          "success"
        );

      } catch (error) {
        console.error("Save Error:", error);
        // Error Feedback using CUSTOM UI
        await showSystemAlert(
          "Update Failed", 
          "We couldn't save the changes to Firebase. Check your connection.", 
          "error"
        );
      } finally {
        // Restore button state
        btn.innerText = originalText;
        btn.disabled = false;
      }
    })();
  }

  // 3. PROCESS ORDER
  if (e.target.classList.contains("process-btn")) {
    const order = allOrders.find((o) => o.id === id);
    if (order) {
      // Logic triggers immediately as per your original code, then shows success
      try {
        await updateDoc(doc(db, "orders", id), { status: "Processed" });
        const customerName = order.data.customerName || "Customer";
        let phone = order.data.phone || "";
        const orderShortId = id.substring(0, 5);
        const driverName = order.data.driver || "";

        if (phone) {
          let cleanPhone = phone.replace(/\D/g, "");
          if (cleanPhone.startsWith("0"))
            cleanPhone = "233" + cleanPhone.substring(1);
          else if (!cleanPhone.startsWith("233"))
            cleanPhone = "233" + cleanPhone;

          let msg = `Hello ${customerName}, your order #${orderShortId} has been processed!`;
          if (driverName)
            msg += ` Your driver is ${driverName}. They will be in touch soon...`;
          window.open(
            `https://api.whatsapp.com/send?phone=${cleanPhone}&text=${encodeURIComponent(msg)}`,
            "_blank",
          );
        }
        await loadOrders();
        showSystemModal(
          "Order Processed",
          "Success! WhatsApp notification sent.",
          "✅",
          false,
        );
      } catch (error) {
        console.error(error);
      }
    }
  }

  // 4. CANCEL ORDER
  if (e.target.classList.contains("cancel-btn")) {
    const order = allOrders.find((o) => o.id === id);
    if (order) {
      pendingSystemAction = { type: "CANCEL_ORDER", id, order };
      showSystemModal(
        "Cancel Order?",
        "Are you sure you want to cancel? This will trigger a WhatsApp alert.",
        "⚠️",
      );
    }
  }

  // 5. PROMOTE TO VENDOR (Original Modal Logic)
  if (e.target.classList.contains("promote-btn")) {
    pendingRoleUpdate = { uid: id, role: "vendor" };
    roleTitle.innerText = "Promote to Vendor?";
    roleText.innerText = "User will gain access to vendor tools.";
    roleIcon.innerText = "🚀";
    roleActions.style.display = "flex";
    roleCloseBtn.style.display = "none";
    roleModal.style.display = "block";
  }

  // 6. DEMOTE TO SHOPPER (Original Modal Logic)
  if (e.target.classList.contains("demote-btn")) {
    pendingRoleUpdate = { uid: id, role: "shopper" };
    roleTitle.innerText = "Revoke Vendor Access?";
    roleText.innerText = "User will be reverted to Shopper status.";
    roleIcon.innerText = "⚠️";
    roleActions.style.display = "flex";
    roleCloseBtn.style.display = "none";
    roleModal.style.display = "block";
  }
});

// --- THE SYSTEM PROCEED ENGINE ---
document
  .getElementById("sys-proceed-btn")
  ?.addEventListener("click", async () => {
    if (!pendingSystemAction) return;
    const { type, id, data, order } = pendingSystemAction;

    try {
      document.getElementById("sys-confirm-actions").style.display = "none";
      document.getElementById("sys-text").innerText = "Updating system...";

      if (type === "CLEAR_ORDERS") {
        const snap = await getDocs(collection(db, "orders"));
        const deletePromises = [];
        snap.forEach((d) => {
          if (d.data().status === "Processed")
            deletePromises.push(deleteDoc(doc(db, "orders", d.id)));
        });
        await Promise.all(deletePromises);
        await loadOrders();
      } else if (type === "DELETE_PRODUCT") {
        await deleteDoc(doc(db, "products", id));
        await loadInventory();
      } else if (type === "UPDATE_PRODUCT") {
        await updateDoc(doc(db, "products", id), data);
        await loadInventory();
      } else if (type === "CANCEL_ORDER") {
        await updateDoc(doc(db, "orders", id), { status: "Cancelled" });
        const customerName = order.data.customerName || "Customer";
        let phone = order.data.phone || "";
        const orderShortId = id.substring(0, 5);

        if (phone) {
          let cleanPhone = phone.replace(/\D/g, "");
          if (cleanPhone.startsWith("0"))
            cleanPhone = "233" + cleanPhone.substring(1);
          else if (!cleanPhone.startsWith("233"))
            cleanPhone = "233" + cleanPhone;
          const msg = `Hello ${customerName}, your order #${orderShortId} has been cancelled. Please contact support.`;
          window.open(
            `https://api.whatsapp.com/send?phone=${cleanPhone}&text=${encodeURIComponent(msg)}`,
            "_blank",
          );
        }
        await loadOrders();
      }

      if (type === "DELETE_DRIVER") {
        await deleteDoc(doc(db, "drivers", id));
        await deleteDoc(doc(db, "users", id));
        loadDrivers();
      }

      document.getElementById("sys-title").innerText = "Done!";
      document.getElementById("sys-text").innerText =
        "Action completed successfully.";
      document.getElementById("sys-close-btn").style.display = "block";
      pendingSystemAction = null;
    } catch (err) {
      console.error(err);
    }
  });

// Modal Close Listeners
document.getElementById("sys-cancel-btn").onclick = () =>
  (document.getElementById("system-modal").style.display = "none");
document.getElementById("sys-close-btn").onclick = () =>
  (document.getElementById("system-modal").style.display = "none");

// --- ROLE MODAL ACTION HANDLERS ---

// A. The "Confirm" (Proceed) Button
document
  .getElementById("role-proceed-btn")
  ?.addEventListener("click", async () => {
    if (!pendingRoleUpdate) return;

    try {
      const { uid, role } = pendingRoleUpdate;

      // Update the user role in Firestore
      await updateDoc(doc(db, "users", uid), { role: role });

      // Update Modal UI to show success
      document.getElementById("role-title").innerText = "Success!";
      document.getElementById("role-text").innerText =
        `User is now a ${role.charAt(0).toUpperCase() + role.slice(1)}.`;
      document.getElementById("role-icon").innerText = "✅";
      document.getElementById("role-confirm-actions").style.display = "none";
      document.getElementById("role-close-btn").style.display = "block";

      // Refresh the user table
      if (typeof loadUsers === "function") await loadUsers();

      // Reset the variable so it's ready for the next use
      pendingRoleUpdate = null;
    } catch (error) {
      console.error("Role Update Error:", error);
      alert("Failed to update role. Please check database permissions.");
    }
  });

// B. The "Cancel" Button
document.getElementById("role-cancel-btn")?.addEventListener("click", () => {
  document.getElementById("role-modal").style.display = "none";
  pendingRoleUpdate = null; // Clear selection on cancel
});

// C. The "Close" Button (appears after success)
document.getElementById("role-close-btn")?.addEventListener("click", () => {
  document.getElementById("role-modal").style.display = "none";
});

// --- DYNAMIC DRIVER SELECTION WITH CUSTOM UI ---
document.addEventListener("change", async (e) => {
  if (e.target.classList.contains("driver-select")) {
    const orderId = e.target.getAttribute("data-id");
    const assignedDriver = e.target.value;

    // UI Elements
    const statusModal = document.getElementById("driver-status-modal");
    const statusTitle = document.getElementById("driver-status-title");
    const statusText = document.getElementById("driver-status-text");
    const statusIcon = document.getElementById("driver-status-icon");

    try {
      await updateDoc(doc(db, "orders", orderId), { driver: assignedDriver });

      // Update Modal Content based on action
      if (assignedDriver) {
        statusTitle.innerText = "Driver Assigned";
        statusText.innerText = `${assignedDriver} is now handling Order #${orderId.substring(0, 5)}`;
        statusIcon.innerText = "✅";
      } else {
        statusTitle.innerText = "Driver Unassigned";
        statusText.innerText = "The order is now back in the pending pool.";
        statusIcon.innerText = "⚠️";
      }

      // Show Modal
      if (statusModal) {
        statusModal.style.display = "block";

        // AUTO-HIDE after 2 seconds (Better for rapid assignments)
        setTimeout(() => {
          statusModal.style.display = "none";
        }, 2000);
      }

      await loadOrders();
    } catch (error) {
      console.error("Driver Assignment Error:", error);
      // Optional: Add a simple toast for errors
    }
  }
});

document.getElementById("admin-logout")?.addEventListener("click", () => {
  signOut(auth).then(() => (window.location.href = "index.html"));
});

// --- VENDOR DEBT CALCULATOR ---
async function calculateVendorDebts(orders) {
  const debts = {};

  orders.forEach((order) => {
    if (order.data.items && Array.isArray(order.data.items)) {
      order.data.items.forEach((item) => {
        if (item.vendorName) {
          const vendor = item.vendorName;
          const itemTotal = parseFloat(item.price) || 0;
          const vendorShare = itemTotal * 0.85;

          if (!debts[vendor]) {
            debts[vendor] = { totalOwed: 0, orders: [] };
          }

          if (item.paymentStatus !== "Paid") {
            debts[vendor].totalOwed += vendorShare;
            debts[vendor].orders.push(order.id);
          }
        }
      });
    }
  });

  return debts;
}

async function renderDebtLedger(orders) {
  const ledgerBody = document.getElementById("debt-ledger-body");
  if (!ledgerBody) return;

  const debts = await calculateVendorDebts(orders);
  ledgerBody.innerHTML = "";

  Object.keys(debts).forEach((vendor) => {
    const row = document.createElement("tr");
    row.innerHTML = `
            <td>
                <strong>${vendor}</strong><br>
                <small style="color: #7f8c8d;">${debts[vendor].orders.length} items awaiting payment</small>
            </td>
            <td style="color: #e74c3c; font-weight: bold;">
                GHS ${debts[vendor].totalOwed.toFixed(2)}
            </td>
            <td>
                <small style="color: #3498db;">${debts[vendor].orders.length} Active Orders</small>
            </td>
            <td>
                <button class="process-btn" 
                        style="background: #27ae60; border: none; padding: 8px 15px; cursor: pointer;" 
                        onclick="clearVendorDebt('${vendor}')">
                    Confirm & Record Payout
                </button>
            </td>
        `;
    ledgerBody.appendChild(row);
  });
}

// --- RECORD PAYOUT LOGIC ---
// Variable to store the vendor currently being processed
let pendingPayoutVendor = null;

async function clearVendorDebt(vendorName) {
  const modal = document.getElementById("payout-modal");
  const title = document.getElementById("payout-title");
  const text = document.getElementById("payout-text");
  const icon = document.getElementById("payout-icon");
  const actions = document.getElementById("payout-confirm-actions");
  const closeBtn = document.getElementById("payout-close-btn");

  pendingPayoutVendor = vendorName;

  // Step 1: Set up Confirmation UI
  title.innerText = "Record Payout?";
  text.innerText = `Are you sure you want to clear all pending debts and record a payout for ${vendorName}?`;
  icon.innerText = "⚖️";

  actions.style.display = "flex";
  closeBtn.style.display = "none";
  modal.style.display = "block";
}

// Logic for the Modal "Confirm Payout" Button
document
  .getElementById("payout-proceed-btn")
  ?.addEventListener("click", async () => {
    if (!pendingPayoutVendor) return;

    const modal = document.getElementById("payout-modal");
    const title = document.getElementById("payout-title");
    const text = document.getElementById("payout-text");
    const icon = document.getElementById("payout-icon");
    const actions = document.getElementById("payout-confirm-actions");
    const closeBtn = document.getElementById("payout-close-btn");

    try {
      // Disable buttons during processing
      actions.style.display = "none";
      text.innerText = "Calculating totals and updating records...";

      const updatePromises = [];
      let totalPayoutAmount = 0;
      let payoutItems = [];

      for (const order of allOrders) {
        if (order.data.items && Array.isArray(order.data.items)) {
          let orderUpdated = false;
          const newItems = order.data.items.map((item) => {
            if (
              item.vendorName === pendingPayoutVendor &&
              item.paymentStatus !== "Paid"
            ) {
              const itemPrice = parseFloat(item.price) || 0;
              totalPayoutAmount += itemPrice * 0.85; // 15% Commission logic
              payoutItems.push({ item: item.name, orderId: order.id });
              orderUpdated = true;
              return { ...item, paymentStatus: "Paid" };
            }
            return item;
          });

          if (orderUpdated) {
            updatePromises.push(
              updateDoc(doc(db, "orders", order.id), { items: newItems }),
            );
          }
        }
      }

      if (totalPayoutAmount > 0) {
        // Record Payout in Firestore
        await addDoc(collection(db, "payouts"), {
          vendorName: pendingPayoutVendor,
          amountPaid: totalPayoutAmount,
          date: new Date().toISOString(),
          itemsCount: payoutItems.length,
          referenceOrders: payoutItems.map((p) => p.orderId),
        });

        await Promise.all(updatePromises);

        // Final Success UI
        title.innerText = "Payout Successful";
        text.innerHTML = `Recorded <strong>GHS ${totalPayoutAmount.toFixed(2)}</strong> for ${pendingPayoutVendor}.<br><small>${payoutItems.length} items cleared.</small>`;
        icon.innerText = "✅";
      } else {
        // No Items Found UI
        title.innerText = "No Pending Debt";
        text.innerText = `There are no unpaid items in the system for ${pendingPayoutVendor}.`;
        icon.innerText = "ℹ️";
      }

      closeBtn.style.display = "block";
      await loadOrders();
      if (typeof loadPayoutHistory === "function") await loadPayoutHistory();
    } catch (error) {
      console.error("Payout Error:", error);
      title.innerText = "Error";
      text.innerText = "Something went wrong while recording the payout.";
      icon.innerText = "❌";
      closeBtn.style.display = "block";
    }
  });

// Close/Cancel Listeners
document.getElementById("payout-cancel-btn")?.addEventListener("click", () => {
  document.getElementById("payout-modal").style.display = "none";
});
document.getElementById("payout-close-btn")?.addEventListener("click", () => {
  document.getElementById("payout-modal").style.display = "none";
});

window.clearVendorDebt = clearVendorDebt;

// --- LOAD PAYOUT HISTORY ---
async function loadPayoutHistory() {
  const historyBody = document.getElementById("payout-history-body");
  if (!historyBody) return;

  try {
    const snap = await getDocs(collection(db, "payouts"));
    historyBody.innerHTML = "";

    const sortedDocs = snap.docs
      .map((d) => d.data())
      .sort((a, b) => new Date(b.date) - new Date(a.date));

    sortedDocs.forEach((data) => {
      const row = document.createElement("tr");
      const payoutDate = data.date
        ? new Date(data.date).toLocaleDateString()
        : "N/A";

      row.innerHTML = `
        <td style="padding: 12px; border-bottom: 1px solid #eee;">${payoutDate}</td>
        <td style="padding: 12px; border-bottom: 1px solid #eee;"><strong>${data.vendorName}</strong></td>
        <td style="padding: 12px; border-bottom: 1px solid #eee; color: #27ae60; font-weight: bold;">
          GHS ${parseFloat(data.amountPaid).toFixed(2)}
        </td>
        <td style="padding: 12px; border-bottom: 1px solid #eee; color: #7f8c8d;">
          ${data.itemsCount} Items
        </td>
      `;
      historyBody.appendChild(row);
    });
  } catch (error) {
    console.error("Error loading payout history:", error);
  }
}

// --- UTILITY ACTION HANDLERS (FULLY INTEGRATED WITH MODAL) ---
function setupPayoutUtilityListeners() {
  const modal = document.getElementById("utility-modal");
  const title = document.getElementById("util-title");
  const text = document.getElementById("util-text");
  const icon = document.getElementById("util-icon");
  const actions = document.getElementById("util-confirm-actions");
  const closeBtn = document.getElementById("util-close-btn");
  const proceedBtn = document.getElementById("util-proceed-btn");

  // Helper to update and show the modal
  const updateModal = (t, m, i, showActions = true) => {
    title.innerText = t;
    text.innerText = m;
    icon.innerText = i;
    actions.style.display = showActions ? "flex" : "none";
    closeBtn.style.display = showActions ? "none" : "block";
    modal.style.display = "block";
  };

  // 1. CLEAR PAYOUT HISTORY LOGIC
  document
    .getElementById("btn-clear-payouts")
    ?.addEventListener("click", () => {
      updateModal(
        "Wipe Payout Logs?",
        "This will permanently delete the entire payout history. This action is irreversible and cannot be undone.",
        "🗑️",
      );

      proceedBtn.onclick = async () => {
        actions.style.display = "none";
        text.innerText = "Accessing database and wiping logs...";
        try {
          const snap = await getDocs(collection(db, "payouts"));
          const deletePromises = snap.docs.map((d) =>
            deleteDoc(doc(db, "payouts", d.id)),
          );
          await Promise.all(deletePromises);

          updateModal(
            "Logs Cleared",
            "The payout history log has been successfully wiped from the database.",
            "✅",
            false,
          );
          await loadPayoutHistory();
        } catch (err) {
          console.error("Wipe Error:", err);
          updateModal(
            "Error",
            "Failed to clear payout logs. Please check your Firebase permissions.",
            "❌",
            false,
          );
        }
      };
    });

  // 2. GENERATE PDF STATEMENT (COMPLETE jsPDF INTEGRATION)
  document
    .getElementById("btn-download-payouts-pdf")
    ?.addEventListener("click", async () => {
      try {
        const snap = await getDocs(collection(db, "payouts"));
        if (snap.empty) {
          updateModal(
            "No Data Found",
            "There are no payout history records available to construct a PDF statement.",
            "📂",
            false,
          );
          return;
        }

        // Show processing state
        updateModal(
          "Generating PDF",
          "Compiling settlement ledger and generating your statement...",
          "📄",
          false,
        );

        const { jsPDF } = window.jspdf;
        const pdf = new jsPDF();

        // --- PDF HEADER STYLING ---
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(20);
        pdf.setTextColor(44, 62, 80); // Dark Slate
        pdf.text("SUPPLY CHAIN PRO", 14, 20);

        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(11);
        pdf.setTextColor(127, 140, 141);
        pdf.text(
          "Official Vendor Settlement & Payout Statement Ledger",
          14,
          26,
        );
        pdf.text(`Statement Issued: ${new Date().toLocaleString()}`, 14, 32);

        pdf.setDrawColor(220, 223, 230);
        pdf.line(14, 36, 196, 36); // Horizontal divider

        // --- TABLE HEADERS ---
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(11);
        pdf.setTextColor(52, 73, 94);
        pdf.text("Date Issued", 14, 45);
        pdf.text("Beneficiary Vendor", 50, 45);
        pdf.text("Settled Amount", 120, 45);
        pdf.text("Fulfilled Volume", 160, 45);
        pdf.line(14, 48, 196, 48); // Header border

        // --- DATA ITERATION ---
        pdf.setFont("helvetica", "normal");
        pdf.setTextColor(44, 62, 80);
        let verticalOffset = 55;

        const sortedPayouts = snap.docs
          .map((d) => d.data())
          .sort((a, b) => new Date(b.date) - new Date(a.date));

        sortedPayouts.forEach((item) => {
          const dateStr = item.date
            ? new Date(item.date).toLocaleDateString()
            : "N/A";
          const vendor = item.vendorName || "N/A";
          const amount = `GHS ${parseFloat(item.amountPaid || 0).toFixed(2)}`;
          const volume = `${item.itemsCount || 0} Items`;

          pdf.text(dateStr, 14, verticalOffset);
          pdf.text(vendor, 50, verticalOffset);
          pdf.text(amount, 120, verticalOffset);
          pdf.text(volume, 160, verticalOffset);

          verticalOffset += 10;

          // Auto-page wrapping safety feature
          if (verticalOffset > 275) {
            pdf.addPage();
            verticalOffset = 20;
          }
        });

        // Save the generated file
        const fileName = `Eduanepa_Fie_Payout_${new Date().toISOString().split("T")[0]}.pdf`;
        pdf.save(fileName);

        // Final Success State
        updateModal(
          "Download Complete",
          `Your statement (${fileName}) has been successfully generated.`,
          "📥",
          false,
        );
      } catch (err) {
        console.error("PDF Generator Error: ", err);
        updateModal(
          "Export Failed",
          "Could not generate PDF. Verify that jsPDF is properly installed and try again.",
          "❌",
          false,
        );
      }
    });

  // Global Close/Cancel listeners for this modal
  document.getElementById("util-cancel-btn").onclick = () =>
    (modal.style.display = "none");
  document.getElementById("util-close-btn").onclick = () =>
    (modal.style.display = "none");
}
