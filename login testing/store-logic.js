import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import {
  getFirestore,
  collection,
  getDocs,
  addDoc,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";
import {
  getAuth,
  onAuthStateChanged,
  signOut,
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";

import {
  updateDoc,
  doc,
  getDoc,
  query,
  where,
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js"; // Ensure getDoc & query are imported

// 1. CONFIGURATION & INITIALIZATION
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

// Initialize cart from localStorage, or an empty array if nothing exists
let cart = JSON.parse(localStorage.getItem("eb-cart")) || [];

// Run the UI update immediately so the cart shows previous items on load
document.addEventListener("DOMContentLoaded", updateCartUI);

let currentUser = null;

// --- AUTHENTICATION & UI SYNC (UPDATED) ---
onAuthStateChanged(auth, (user) => {
  // Target the login/logout button specifically by its ID
  const authBtn = document.getElementById("auth-trigger-btn");
  const trackBtn = document.getElementById("track-orders-btn");

  if (user) {
    currentUser = user;
    if (authBtn) {
      authBtn.innerText = "Logout";
      authBtn.href = "#";
      authBtn.onclick = (e) => {
        e.preventDefault();
        signOut(auth).then(() => window.location.reload());
      };
    }

    // Show "My Orders" button when logged in
    if (trackBtn) {
      trackBtn.style.display = "inline-block";
    }
  } else {
    currentUser = null;
    if (authBtn) {
      authBtn.innerText = "Login / Register";
      authBtn.href = "index.html";
      authBtn.onclick = null;
    }

    // Hide "My Orders" button when logged out
    if (trackBtn) {
      trackBtn.style.display = "none";
    }
  }
});


// Hero Carousel Logic
function initHeroCarousel() {
    const slides = document.querySelectorAll('.hero-slide');
    const dots = document.querySelectorAll('.dot');
    let currentSlide = 0;

    function showSlide(index) {
        slides.forEach(s => s.classList.remove('active'));
        dots.forEach(d => d.classList.remove('active'));
        
        slides[index].classList.add('active');
        dots[index].classList.add('active');
    }

    function nextSlide() {
        currentSlide = (currentSlide + 1) % slides.length;
        showSlide(currentSlide);
    }

    // Auto scroll every 5 seconds
    setInterval(nextSlide, 5000);

    // Optional: Click dots to navigate
    dots.forEach((dot, index) => {
        dot.addEventListener('click', () => {
            currentSlide = index;
            showSlide(currentSlide);
        });
    });
}

// Call this when the DOM is loaded
document.addEventListener('DOMContentLoaded', initHeroCarousel);
//this  function ends here  



// --- UPDATED PRODUCT RENDERER WITH MODAL TRIGGER ---
// --- GROUPED PRODUCT RENDERER (ONE CARD PER PRODUCT NAME) ---
async function displayProducts() {
  const gridContainer = document.getElementById("masonry-grid");
  if (!gridContainer) return;

  // Professional Loader
  gridContainer.innerHTML = `
    <div style="grid-column: 1/-1; text-align: center; padding: 50px;">
        <p style="color: #8e7355; font-weight: 500;">Fetching your favorite goods...</p>
    </div>`;

  try {
    const querySnapshot = await getDocs(collection(db, "products"));
    gridContainer.innerHTML = "";

    if (querySnapshot.empty) {
      gridContainer.innerHTML = `<p style="grid-column: 1/-1; text-align: center;">No products in database.</p>`;
      return;
    }

    // --- STEP 1: GROUPING LOGIC ---
    // We use a Map to ensure only one card exists per Unique Product Name
    const uniqueProductsMap = new Map();

    querySnapshot.forEach((docSnap) => {
      const p = docSnap.data();
      const stockQty = parseInt(p.quantity || p.stock) || 0;

      // Skip items with no stock
      if (stockQty <= 0) return;

      // Normalize name to avoid case-sensitive duplicates (e.g., "Neat Fufu" vs "neat fufu")
      const normalizedName = p.name.trim().toLowerCase();

      if (!uniqueProductsMap.has(normalizedName)) {
        uniqueProductsMap.set(normalizedName, {
          name: p.name, // Keep original casing for display
          category: p.category || "General",
          image: p.image || p.imageUrl || "https://via.placeholder.com/300",
          id: docSnap.id, // Store the first ID found
          vendorCount: 1,
        });
      } else {
        // If it exists, we just note that there are more options/vendors
        const existing = uniqueProductsMap.get(normalizedName);
        existing.vendorCount++;
      }
    });

    // --- STEP 2: RENDERING LOGIC ---
    uniqueProductsMap.forEach((p) => {
      const card = document.createElement("div");
      card.className = "product-card";

      // Setting attributes for filtering logic (uses first vendor/category found)
      card.setAttribute("data-cat", p.category);

      const categoryText = String(p.category).replace("_", " ").toUpperCase();

      card.innerHTML = `
        <img src="${p.image}" alt="${p.name}" class="product-image">
        <div class="product-info">
            <p class="p-category">${categoryText}</p>
            <h3 class="p-name">${p.name}</h3>
            <div style="display: flex; justify-content: space-between; align-items: center; margin: 10px 0;">
                <span style="color: #2e7d32; font-weight: 600; font-size: 0.85rem;">Available</span>
                <span style="background: #fdfaf7; padding: 2px 8px; border-radius: 4px; font-size: 0.7rem; color: #8e7355; border: 1px solid #e6e3e0; font-weight: 500;">
                    ${p.vendorCount > 1 ? p.vendorCount + " Vendors" : "Single Vendor"}
                </span>
            </div>
            <button class="options-trigger-btn add-btn">Choose from Options</button>
        </div>
      `;

      // CRITICAL: We pass the PRODUCT NAME to the modal logic, not just one ID.
      // This allows openOptionsModal to query all vendors selling this specific name.
      card.querySelector(".options-trigger-btn").onclick = () =>
        openOptionsModal(p.name, p);

      gridContainer.appendChild(card);
    });

    // Re-initialize the Reveal on Scroll effect
    if (typeof initializeRevealObserver === "function") {
      initializeRevealObserver();
    }
  } catch (error) {
    console.error("Error fetching products: ", error);
    gridContainer.innerHTML = `<p style="grid-column: 1/-1; text-align: center; color: red;">Failed to load store front logic.</p>`;
  }
}

let selectedOption = null;
let currentProduct = null;
let manualQty = 1;

async function openOptionsModal(productName, productData) {
  // Use the name for the query, but keep productData for initial display
  currentProduct = { name: productName, ...productData };
  selectedOption = null;
  manualQty = 1;

  const qtyInput = document.getElementById("modal-manual-qty");
  if (qtyInput) qtyInput.value = 1;

  // UI Initial Updates (Sets the first image found as the default)
  document.getElementById("modal-product-name").innerText = productName;
  const headerImg = document.getElementById("modal-header-img");
  headerImg.style.backgroundImage = `url('${productData.image || productData.imageUrl}')`;

  const list = document.getElementById("modal-options-list");
  list.innerHTML = `<p style="text-align:center; padding:20px; color:#8e7355;">Finding best prices from all vendors...</p>`;

  try {
    // PRECISION FEATURE: Find all vendors selling this exact same product name
    const q = query(
      collection(db, "products"),
      where("name", "==", productName),
    );
    const querySnapshot = await getDocs(q);

    list.innerHTML = ""; // Clear loader

    querySnapshot.forEach((docSnap) => {
      const p = docSnap.data();
      const pId = docSnap.id;
      const vendorPhoto = p.image || p.imageUrl;

      // Create a section for each Vendor
      const vendorSection = document.createElement("div");
      vendorSection.style =
        "margin-bottom: 20px; border: 1px solid #eee; border-radius: 10px; padding: 10px;";
      vendorSection.innerHTML = `<h4 style="margin: 0 0 10px 5px; color: #8e7355; font-size: 0.8rem;">VENDOR: ${p.vendorName.toUpperCase()}</h4>`;

      // Add the options available for THIS specific vendor
      p.options.forEach((opt) => {
        const optCard = document.createElement("div");
        optCard.className = "option-card";
        optCard.style = "margin-bottom: 8px; font-size: 0.9rem;";
        optCard.innerHTML = `
            <span>${opt.label}</span>
            <span>GHS ${parseFloat(opt.price).toFixed(2)}</span>
        `;

        optCard.onclick = () => {
          // 1. UI: Highlight the selection
          document
            .querySelectorAll(".option-card")
            .forEach((c) => c.classList.remove("selected"));
          optCard.classList.add("selected");

          // 2. NEW: SWAP THE IMAGE to this vendor's specific product photo
          if (vendorPhoto) {
            headerImg.style.backgroundImage = `url('${vendorPhoto}')`;
            headerImg.style.transition = "background-image 0.3s ease-in-out";
          }

          // 3. LOGIC: Store the selection with specific vendor details
          selectedOption = {
            ...opt,
            vendorName: p.vendorName,
            id: pId,
            image: vendorPhoto, // Captures this vendor's photo for the cart
          };

          calculateModalTotal();
        };
        vendorSection.appendChild(optCard);
      });
      list.appendChild(vendorSection);
    });
  } catch (error) {
    console.error("Comparison Error:", error);
    showToast("Error comparing vendor prices.", "error");
  }

  document.getElementById("options-modal").style.display = "flex";
}

// MATH: Calculate based on Option Price * Manual Quantity
function calculateModalTotal() {
    if (!selectedOption) return;
    
    // Assign the value to the variable so it's "used"
    manualQty = parseInt(document.getElementById("modal-manual-qty").value) || 1;
    
    const total = selectedOption.price * manualQty;
    document.getElementById("modal-total-price").innerText = `GHS ${total.toFixed(2)}`;
}

// Stepper Listeners
document.getElementById("modal-qty-plus").onclick = () => {
  document.getElementById("modal-manual-qty").value++;
  calculateModalTotal();
};
document.getElementById("modal-qty-minus").onclick = () => {
  if (document.getElementById("modal-manual-qty").value > 1) {
    document.getElementById("modal-manual-qty").value--;
    calculateModalTotal();
  }
};
document.getElementById("modal-manual-qty").oninput = calculateModalTotal;

function addToCart(product) {
  // Check if this specific variant from this vendor is already in the cart
  const existingIndex = cart.findIndex(
    (item) => item.cartId === product.cartId,
  );

  if (existingIndex > -1) {
    // If it exists, just add to the quantity
    cart[existingIndex].quantitySelected += product.quantitySelected;
  } else {
    // If new, push to the array
    cart.push(product);
  }

  // SAVE: Update localStorage so data persists
  localStorage.setItem("eb-cart", JSON.stringify(cart));

  // REFRESH: Tell the UI to show the new data
  updateCartUI();
}

// --- ADD TO CART (MODAL CONFIRMATION) ---

document.getElementById("confirm-add-to-cart").onclick = async () => {
  if (!selectedOption) {
    await showSystemAlert(
      "Selection Required",
      "Please select a pricing option from a vendor.",
      "error",
    );
    return;
  }

  const qty = parseInt(document.getElementById("modal-manual-qty").value) || 1;

  const confirmed = await showSystemAlert(
    "Confirm Selection",
    `Add ${qty}x ${currentProduct.name} to your cart?`,
    "confirm",
  );

  if (confirmed) {
    // Use the ID from the specific vendor's product document
    const variantId = `${selectedOption.id}_${selectedOption.label.replace(/\s+/g, "_")}`;

    // This now calls the function we defined in Step 2
    addToCart({
      cartId: variantId,
      productId: selectedOption.id,
      name: `${currentProduct.name} (${selectedOption.label})`,
      price: parseFloat(selectedOption.price),
      image: currentProduct.image || currentProduct.imageUrl,
      vendorName: selectedOption.vendorName, // Make sure this matches the database field
      quantitySelected: qty,
    });

    document.getElementById("options-modal").style.display = "none";
    showToast(`${qty} unit(s) added to cart!`, "success");
  }
};

// --- CART UI UPDATE ---
function updateCartUI() {
  const container = document.getElementById("cart-items-container");
  const totalEl = document.getElementById("cart-total");
  const countEl = document.getElementById("cart-count");

  if (!container) return;
  container.innerHTML = "";
  let total = 0;
  let totalItems = 0;

  cart.forEach((item, index) => {
    const qty = item.quantitySelected || 1;
    const itemSubtotal = item.price * qty;
    total += itemSubtotal;
    totalItems += qty;

    container.innerHTML += `
      <div class="cart-item" style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; padding-bottom: 8px; border-bottom: 1px solid #f0f0f0;">
          <div style="display: flex; align-items: center; gap: 10px;">
              <img src="${item.image}" width="50" height="50" style="border-radius: 4px; object-fit: cover;">
              <div>
                  <h4 style="margin: 0; font-size: 0.9rem;">${item.name}</h4>
                  <p style="margin: 2px 0 0; font-size: 0.8rem; color: #7d7571;">GHS ${item.price.toFixed(2)} x ${qty}</p>
                  <span style="font-size: 0.7rem; color: #bfa17f;">Vendor: ${item.vendorName}</span>
              </div>
          </div>
          <button class="remove-cart-item" data-index="${index}" style="background: transparent; border: none; color: #e74c3c; cursor: pointer; font-size: 1.2rem;">×</button>
      </div>
    `;
  });

  if (totalEl) totalEl.innerText = `GHS ${total.toFixed(2)}`;
  if (countEl) countEl.innerText = totalItems;
}

// --- EVENT DELEGATION (Search, Remove, Category) ---
document.addEventListener("click", (e) => {
  // 1. Remove from Cart
  // click listener for removal
  if (e.target.classList.contains("remove-cart-item")) {
    const index = e.target.getAttribute("data-index");
    cart.splice(index, 1);
    localStorage.setItem("eb-cart", JSON.stringify(cart));
    updateCartUI();
  }

  // 2. Category Filtering
  if (e.target.classList.contains("filter-btn")) {
    document
      .querySelectorAll(".filter-btn")
      .forEach((btn) => btn.classList.remove("active"));
    e.target.classList.add("active");

    const selectedCat = e.target.getAttribute("data-category");
    document.querySelectorAll(".product-card").forEach((c) => {
      const cardCat = c.getAttribute("data-cat");
      c.style.display =
        selectedCat === "all" || cardCat === selectedCat ? "flex" : "none";
    });
  }

  // 3. Modal Close
  if (
    e.target.id === "close-options-modal" ||
    e.target.id === "options-modal"
  ) {
    document.getElementById("options-modal").style.display = "none";
  }
});

// --- HELPER FUNCTIONS ---
function showToast(message) {
  const container = document.getElementById("toast-container");
  if (!container) return;
  const toast = document.createElement("div");
  toast.className = "toast";
  toast.innerHTML = `<span>🛒</span> ${message}`;
  container.appendChild(toast);
  setTimeout(() => {
    toast.remove();
  }, 3000);
}

function initializeRevealObserver() {
  const cards = document.querySelectorAll(".product-card");
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("reveal");
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.15 },
  );
  cards.forEach((card) => observer.observe(card));
}

// --- SEARCH LOGIC ---
const productSearch = document.getElementById("product-search");
const searchTrigger = document.getElementById("search-trigger");

function performSearch() {
  const allFilterBtn = document.querySelector('[data-category="all"]');
  if (allFilterBtn && !allFilterBtn.classList.contains("active")) {
    allFilterBtn.click();
  }

  const searchTerm = productSearch.value.toLowerCase().trim();
  const productCards = document.querySelectorAll(".product-card");

  productCards.forEach((card) => {
    const productName = card.querySelector(".p-name").innerText.toLowerCase();
    const productCat = (card.getAttribute("data-cat") || "").toLowerCase();

    if (productName.includes(searchTerm) || productCat.includes(searchTerm)) {
      card.style.display = "flex";
    } else {
      card.style.display = "none";
    }
  });
}

if (productSearch) productSearch.addEventListener("input", performSearch);
if (searchTrigger) searchTrigger.addEventListener("click", performSearch);

// Sidebar Controls
document.querySelector(".cart-container")?.addEventListener("click", () => {
  document.getElementById("cart-sidebar").classList.add("open");
  document.getElementById("cart-overlay").style.display = "block";
});

document.getElementById("close-cart")?.addEventListener("click", () => {
  document.getElementById("cart-sidebar").classList.remove("open");
  document.getElementById("cart-overlay").style.display = "none";
});

// --- CHECKOUT & MODAL LOGIC ---
document.getElementById("checkout-btn")?.addEventListener("click", () => {
  if (!currentUser) {
    alert("You must be logged in to complete your purchase.");
    window.location.href = "index.html";
    return;
  }
  if (cart.length === 0) {
    alert("Your cart is empty!");
    return;
  }

  document.getElementById("cart-sidebar").classList.remove("open");
  document.getElementById("cart-overlay").style.display = "none";
  document.getElementById("summary-count").innerText = cart.length;
  document.getElementById("summary-total").innerText =
    document.getElementById("cart-total").innerText;
  document.getElementById("checkout-modal").style.display = "block";
});

const checkoutModal = document.getElementById("checkout-modal");
const closeModalBtn = document.getElementById("close-checkout");
if (closeModalBtn) {
  closeModalBtn.onclick = () => {
    checkoutModal.style.display = "none";
  };
}

// Function to generate a random 6-digit alphanumeric code
function generateHandoffCode() {
  // Generates a random string, takes 6 characters, and converts to Uppercase
  return Math.random().toString(36).substring(2, 8).toUpperCase();
}

// --- FINAL LOGISTICS SUBMISSION & BULK STOCK RESERVATION ---
document
  .getElementById("checkout-form")
  ?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!currentUser) return;

    const totalRaw = document
      .getElementById("summary-total")
      .innerText.replace("GHS ", "");

    const orderData = {
      customerName: document.getElementById("cust-name").value,
      customerId: currentUser.uid,
      customerEmail: currentUser.email,
      deliveryAddress: document.getElementById("address").value,
      phone: document.getElementById("phone").value,
      deliveryType: document.getElementById("delivery-type").value,
      paymentMethod: document.getElementById("payment-method").value,
      items: cart,
      total: parseFloat(totalRaw) || 0,
      status: "Pending",
      handoffCode: generateHandoffCode(),
      createdAt: serverTimestamp(),
    };

    try {
      const productsRef = collection(db, "products");

      for (const item of cart) {
        const q = query(productsRef, where("name", "==", item.name));
        const querySnapshot = await getDocs(q);

        if (!querySnapshot.empty) {
          const productDoc = querySnapshot.docs[0];
          const productData = productDoc.data();
          const currentStock = parseInt(productData.quantity) || 0;
          const qtyBought = parseInt(item.quantitySelected) || 1;
          const newStock = Math.max(0, currentStock - qtyBought);

          await updateDoc(doc(db, "products", productDoc.id), {
            quantity: newStock,
          });
        }
      }

      await addDoc(collection(db, "orders"), orderData);

      // --- NEW SUCCESS UI LOGIC ---
      // 1. Set the code in the new modal
      const codeDisplay = document.getElementById("display-handoff-code");
      if (codeDisplay) codeDisplay.innerText = orderData.handoffCode;

      // 2. Hide the checkout modal and show the success modal
      if (typeof checkoutModal !== "undefined")
        checkoutModal.style.display = "none";
      const successModal = document.getElementById("success-modal");
      if (successModal) successModal.style.display = "block";

      // 3. Clear the cart
      cart = [];
      updateCartUI();
    } catch (error) {
      console.error("Order Checkout & Stock Update Error: ", error);
      alert("There was an issue processing your order. Please try again.");
    }
  });

// Logic to close the success modal
document.getElementById("close-success-btn")?.addEventListener("click", () => {
  const successModal = document.getElementById("success-modal");
  if (successModal) successModal.style.display = "none";
});

// --- CUSTOMER TRACKING MODAL LOGIC ---

const trackingModal = document.getElementById("tracking-modal");
const trackOrdersBtn = document.getElementById("track-orders-btn");
const closeTrackingBtn = document.getElementById("close-tracking");
const loader = document.getElementById("tracking-loader");
const container = document.getElementById("orders-list-container");

if (trackOrdersBtn) {
  trackOrdersBtn.addEventListener("click", async (e) => {
    e.preventDefault();
    if (!currentUser) return;

    // Open Tracking Modal
    if (trackingModal) trackingModal.style.display = "block";
    if (loader) loader.style.display = "block";
    if (container) {
      container.style.display = "none";
      container.innerHTML = "";
    }

    try {
      // Query orders matching current user
      const q = query(
        collection(db, "orders"),
        where("customerId", "==", currentUser.uid),
      );

      const querySnapshot = await getDocs(q);

      if (querySnapshot.empty) {
        if (container) {
          container.innerHTML = `
            <div style="text-align: center; padding: 40px; color: #7d7571;">
                <p>You haven't placed any orders yet.</p>
            </div>
          `;
        }
      } else {
        const sortedOrders = [];
        querySnapshot.forEach((doc) => {
          sortedOrders.push({ id: doc.id, ...doc.data() });
        });

        // Chronological Sort: Newest First
        sortedOrders.sort((a, b) => {
          const tA = a.createdAt?.seconds || 0;
          const tB = b.createdAt?.seconds || 0;
          return tB - tA;
        });

        sortedOrders.forEach((order) => {
          const dateStr = order.createdAt
            ? new Date(order.createdAt.seconds * 1000).toLocaleDateString()
            : "Processing...";

          let statusClass = "status-pending";
          let displayStatus = order.status || "Pending";
          if (displayStatus.toLowerCase() === "packed")
            statusClass = "status-packed";
          if (
            displayStatus.toLowerCase() === "out for delivery" ||
            displayStatus.toLowerCase() === "picked up"
          ) {
            statusClass = "status-delivery";
            displayStatus = "Out for Delivery";
          }
          if (
            displayStatus.toLowerCase() === "completed" ||
            displayStatus.toLowerCase() === "delivered"
          ) {
            statusClass = "status-completed";
            displayStatus = "Delivered";
          }

          let itemsListHTML = "";
          if (Array.isArray(order.items)) {
            order.items.forEach((item) => {
              const itemQty = item.quantitySelected || 1;
              const unitPrice = parseFloat(item.price) || 0;
              itemsListHTML += `
                <div class="order-item-row">
                    <span>${item.name} <strong>x${itemQty}</strong></span>
                    <span>GHS ${(unitPrice * itemQty).toFixed(2)}</span>
                </div>
              `;
            });
          }

          let driverHTML = "";
          if (order.assignedDriver) {
            driverHTML = `
              <div class="driver-info-box" style="background-color: #fdfaf7; border-left: 3px solid var(--accent); padding: 8px 12px; margin-top: 10px; border-radius: 0 6px 6px 0; font-size: 0.85rem;">
                  <strong>🚴 Assigned Courier:</strong> ${order.assignedDriver} 
                  <span style="float: right; font-weight: bold; color: var(--earth-green);">En Route</span>
              </div>
            `;
          }

          if (container) {
            container.innerHTML += `
              <div class="order-history-card" style="border: 1px solid #e0dbd5; border-radius: 8px; padding: 15px; margin-bottom: 15px; background-color: #fff;">
                  <div class="order-history-header" style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #f2ede8; padding-bottom: 10px; margin-bottom: 10px;">
                      <div>
                          <span class="order-id" style="font-family: monospace; font-weight: bold; color: #7d7571;">ID: #${order.id.substring(0, 8)}</span>
                          <div style="font-size: 0.8rem; color: #7d7571; margin-top: 2px;">Ordered on: ${dateStr}</div>
                      </div>
                      <span class="status-badge ${statusClass}">${displayStatus}</span>
                  </div>
                  <div style="padding: 5px 0;">
                      ${itemsListHTML}
                  </div>
                  <div style="display: flex; justify-content: space-between; font-weight: bold; margin-top: 10px; border-top: 1px dashed #f2ede8; padding-top: 10px;">
                      <span>Total Amount Paid</span>
                      <span style="color: var(--accent);">${typeof order.total === "number" ? "GHS " + order.total.toFixed(2) : order.total}</span>
                  </div>
                  ${driverHTML}
              </div>
            `;
          }
        });
      }

      if (loader) loader.style.display = "none";
      if (container) container.style.display = "block";
    } catch (error) {
      console.error("Error rendering order history: ", error);
      if (container)
        container.innerHTML = `<p style="color: #c0392b; text-align: center;">Failed to load order tracking history.</p>`;
      if (loader) loader.style.display = "none";
      if (container) container.style.display = "block";
    }
  });
}

// Close tracking modal routines
if (closeTrackingBtn) {
  closeTrackingBtn.addEventListener("click", () => {
    if (trackingModal) trackingModal.style.display = "none";
  });
}

window.addEventListener("click", (e) => {
  if (e.target === trackingModal) {
    if (trackingModal) trackingModal.style.display = "none";
  }
});

// This tells the browser to run the logic as soon as the page is ready
window.addEventListener("DOMContentLoaded", () => {
  displayProducts();
});
