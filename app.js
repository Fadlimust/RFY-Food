import { db } from "./firebase-init.js";
import {
  collection,
  getDocs,
  query,
  orderBy,
  documentId,
  limit,
  startAfter,
  addDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

window.__rfyAppBooted = true;
clearTimeout(window.__rfyBootTimer);

const $ = selector => document.querySelector(selector);
const PAGE_SIZE = 6;
const CACHE_KEY = "rfy-food-menu-cache-v2";
const CACHE_MAX_AGE = 24 * 60 * 60 * 1000;
const PRIMARY_WA = "https://wa.me/6288220534297?s=t";

const money = value => new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  maximumFractionDigits: 0
}).format(Number(value || 0));

const esc = value => String(value ?? "").replace(/[&<>"']/g, char => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;"
}[char]));

let categories = [];
let products = [];
let cart = {};
let activeCategory = "all";
let lastProductDoc = null;
let hasMoreProducts = true;
let isLoadingPage = false;
let productRequestVersion = 0;
let hasLoadedFirstPage = false;
let serverFirstPageLoaded = false;
let lastRefreshAt = 0;
let searchTimer = null;

function setConnection(message) {
  const status = $("#connectionState");
  if (status) status.textContent = message;
}

function setFeedback(message = "", type = "info", action = "") {
  const node = $("#menuFeedback");
  if (!node) return;
  if (!message) {
    node.innerHTML = "";
    return;
  }
  const actionMarkup = action
    ? `<button type="button" data-menu-action="${esc(action)}">${action === "retry" ? "Coba lagi" : "Muat menu lainnya"}</button>`
    : "";
  node.innerHTML = `<div class="menu-note ${type}" role="${type === "error" ? "alert" : "status"}">
    <span>${esc(message)}</span>${actionMarkup}
  </div>`;
}

function driveDisplayUrl(url, fileId = "") {
  const raw = String(url || "");
  let id = String(fileId || "");
  try {
    const parsed = new URL(raw);
    id ||= parsed.searchParams.get("id") || "";
    if (!id) {
      const match = parsed.pathname.match(/\/(?:file\/)?d\/([^/]+)/);
      if (match) id = match[1];
    }
    if (id && /(^|\.)drive\.google\.com$/i.test(parsed.hostname)) {
      return `https://drive.google.com/thumbnail?id=${encodeURIComponent(id)}&sz=w800`;
    }
  } catch (_) {
    // Keep the original URL if it is not absolute.
  }
  return raw;
}

function activeProducts() {
  const term = ($("#search")?.value || "").trim().toLocaleLowerCase("id");
  return products.filter(product =>
    product.isActive !== false &&
    product.isAvailable !== false &&
    (!term || String(product.name || "").toLocaleLowerCase("id").includes(term)) &&
    (activeCategory === "all" || product.categoryId === activeCategory)
  );
}

function cacheSafeProduct(product) {
  return {
    id: product.id,
    name: product.name || "",
    categoryId: product.categoryId || "",
    price: Number(product.price || 0),
    stock: Number(product.stock || 0),
    description: product.description || "",
    imageUrl: product.imageUrl || "",
    imageDriveFileId: product.imageDriveFileId || "",
    isAvailable: product.isAvailable !== false,
    isActive: product.isActive !== false
  };
}

function readMenuCache() {
  try {
    const cached = JSON.parse(localStorage.getItem(CACHE_KEY) || "null");
    if (!cached || !Array.isArray(cached.products) || !Array.isArray(cached.categories)) return false;
    if (Date.now() - Number(cached.savedAt || 0) > CACHE_MAX_AGE) return false;
    products = cached.products;
    categories = cached.categories;
    hasLoadedFirstPage = products.length > 0;
    renderCategories();
    renderProducts();
    setConnection("Menampilkan menu tersimpan · memperbarui data…");
    setFeedback("Menampilkan menu dari kunjungan sebelumnya sambil memeriksa data terbaru.", "info");
    return true;
  } catch (_) {
    return false;
  }
}

function writeMenuCache() {
  try {
    const payload = {
      savedAt: Date.now(),
      products: products.slice(0, PAGE_SIZE).map(cacheSafeProduct),
      categories: categories.map(category => ({
        id: category.id,
        name: category.name || "",
        isActive: category.isActive !== false,
        sortOrder: Number(category.sortOrder || 0)
      }))
    };
    localStorage.setItem(CACHE_KEY, JSON.stringify(payload));
  } catch (_) {
    // Storage can be disabled or full; menu remains functional without it.
  }
}

function renderCategories() {
  const node = $("#categories");
  const usable = categories
    .filter(category => category.isActive !== false)
    .sort((a, b) => Number(a.sortOrder || 0) - Number(b.sortOrder || 0));

  node.innerHTML =
    `<button type="button" data-category="all" class="${activeCategory === "all" ? "active" : ""}">Semua</button>` +
    usable.map(category =>
      `<button type="button" data-category="${esc(category.id)}" class="${activeCategory === category.id ? "active" : ""}">${esc(category.name)}</button>`
    ).join("");
}

function renderSkeletons(count = 4) {
  $("#products").innerHTML = Array.from({ length: count }, () =>
    `<article class="product skeleton-card" aria-hidden="true">
      <div class="photo skeleton-block"></div>
      <div class="skeleton-line wide"></div>
      <div class="skeleton-line"></div>
      <div class="skeleton-line short"></div>
      <div class="skeleton-button"></div>
    </article>`
  ).join("");
}

function productCard(product) {
  const imageMarkup = product.imageUrl
    ? `<img src="${esc(driveDisplayUrl(product.imageUrl, product.imageDriveFileId || ""))}"
         alt="${esc(product.name)}" loading="lazy" decoding="async">`
    : `<span class="photo-fallback-emoji" aria-hidden="true">🍲</span>`;

  return `<article class="product">
    <div class="photo">${imageMarkup}</div>
    <h3>${esc(product.name)}</h3>
    <p>${esc(product.description || "")}</p>
    <b>${money(product.price)}</b>
    <button type="button" data-add="${esc(product.id)}" ${serverFirstPageLoaded ? "" : "disabled"}>${serverFirstPageLoaded ? "Tambah" : "Memperbarui…"}</button>
  </article>`;
}

function renderProducts() {
  const matching = activeProducts();

  if (!products.length && !hasLoadedFirstPage) {
    renderSkeletons();
    return;
  }

  if (!matching.length) {
    const hasFilter = activeCategory !== "all" || ($("#search")?.value || "").trim();
    $("#products").innerHTML = `<div class="empty-menu">
      <b>${hasFilter ? "Belum menemukan menu yang cocok." : "Belum ada menu tersedia."}</b>
      <p>${hasFilter && hasMoreProducts ? "Hasil berikutnya mungkin ada di halaman menu selanjutnya." : "Coba periksa kembali nanti."}</p>
      ${hasMoreProducts ? '<button type="button" id="loadMoreProducts">Muat menu lainnya</button>' : ""}
    </div>`;
    return;
  }

  $("#products").innerHTML = matching.map(productCard).join("") +
    (hasMoreProducts
      ? `<div class="load-more-wrap"><button type="button" id="loadMoreProducts" ${(isLoadingPage || !serverFirstPageLoaded) ? "disabled" : ""}>${isLoadingPage ? "Memuat…" : "Muat menu lainnya"}</button></div>`
      : "");

  $("#products").querySelectorAll("img[loading='lazy']").forEach(image => {
    image.addEventListener("error", () => {
      const container = image.closest(".photo");
      if (container) {
        container.innerHTML = '<span class="photo-fallback-emoji" aria-label="Foto tidak tersedia">🍲</span>';
        container.classList.add("photo-fallback");
      }
    }, { once: true });
  });
}

function renderCart() {
  const entries = Object.entries(cart);
  $("#count").textContent = entries.reduce((total, [, quantity]) => total + quantity, 0);

  $("#cartItems").innerHTML = entries.map(([id, quantity]) => {
    const product = products.find(item => item.id === id);
    return product ? `<p>${esc(product.name)} × ${quantity}</p>` : "";
  }).join("");

  const subtotal = entries.reduce((total, [id, quantity]) =>
    total + (products.find(item => item.id === id)?.price || 0) * quantity, 0
  );
  $("#subtotal").textContent = money(subtotal);
}

function buildProductPageQuery() {
  const constraints = [orderBy(documentId())];
  if (lastProductDoc) constraints.push(startAfter(lastProductDoc));
  constraints.push(limit(PAGE_SIZE));
  return query(collection(db, "products"), ...constraints);
}

async function loadNextProductPage({ firstPage = false } = {}) {
  // First-page retries may supersede a request that is taking too long.
  // Next-page requests remain serialized to avoid duplicate cursor reads.
  if (isLoadingPage && !firstPage) return;

  const requestVersion = ++productRequestVersion;
  isLoadingPage = true;

  if (firstPage) {
    lastProductDoc = null;
    hasMoreProducts = true;
    serverFirstPageLoaded = false;

    if (!hasLoadedFirstPage) {
      products = [];
      renderSkeletons();
    } else {
      renderProducts();
    }

    setConnection(hasLoadedFirstPage ? "Memperbarui menu…" : "Mengambil 6 menu pertama…");
    setFeedback("");
  } else {
    renderProducts();
    setConnection("Mengambil 6 menu berikutnya…");
  }

  try {
    const snapshot = await getDocs(buildProductPageQuery());
    if (requestVersion !== productRequestVersion) return;

    const page = snapshot.docs.map(document => ({
      id: document.id,
      ...document.data()
    }));

    if (firstPage) {
      products = page;
      serverFirstPageLoaded = true;
    } else {
      const existingIds = new Set(products.map(product => product.id));
      products.push(...page.filter(product => !existingIds.has(product.id)));
    }

    lastProductDoc = snapshot.docs.length
      ? snapshot.docs[snapshot.docs.length - 1]
      : (firstPage ? null : lastProductDoc);

    hasMoreProducts = snapshot.docs.length === PAGE_SIZE;
    hasLoadedFirstPage = true;
    lastRefreshAt = Date.now();

    renderProducts();
    renderCart();
    writeMenuCache();

    const activeCount = activeProducts().length;
    setConnection(`Menu siap · ${activeCount} produk tampil${hasMoreProducts ? " · masih ada menu lainnya" : ""}`);
    setFeedback(
      hasMoreProducts
        ? "Menu dimuat bertahap. Tekan “Muat menu lainnya” untuk melihat produk berikutnya."
        : "",
      "info"
    );
  } catch (error) {
    if (requestVersion !== productRequestVersion) return;

    const detail = error?.message || String(error);
    setConnection("Menu gagal diperbarui.");

    if (firstPage && !lastProductDoc) hasMoreProducts = false;
    if (!products.length) {
      $("#products").innerHTML = "";
      setFeedback(`Gagal mengambil menu dari Firestore: ${detail}`, "error", "retry");
    } else {
      setFeedback(`Menu tersimpan masih bisa dilihat, tetapi pembaruan/halaman berikutnya gagal: ${detail}`, "error", "retry");
      renderProducts();
    }
  } finally {
    if (requestVersion === productRequestVersion) {
      isLoadingPage = false;
      renderProducts();
    }
  }
}
async function loadCategories() {
  try {
    const snapshot = await getDocs(collection(db, "categories"));
    categories = snapshot.docs.map(document => ({
      id: document.id,
      ...document.data()
    }));
    renderCategories();
    writeMenuCache();
  } catch (error) {
    renderCategories();
    setFeedback(`Kategori belum dapat diperbarui: ${error?.message || error}`, "error", "retry");
  }
}

async function bootMenu() {
  const hadCache = readMenuCache();
  if (!hadCache) {
    renderSkeletons();
    setConnection("Menghubungkan ke RFY Food…");
  }

  const timeout = setTimeout(() => {
    if (!serverFirstPageLoaded) {
      setConnection("Koneksi menu masih menunggu.");
      setFeedback(
        hadCache
          ? "Menu lama ditampilkan dari cache, tetapi pembaruan Firestore belum berhasil setelah 12 detik. Periksa koneksi dan Firestore Rules."
          : "Firestore belum mengirim 6 menu pertama setelah 12 detik. Periksa koneksi, konfigurasi Firebase, dan Firestore Rules.",
        "error",
        "retry"
      );
    }
  }, 12000);

  // Category lookup runs beside the first product page and never blocks it.
  loadCategories();
  await loadNextProductPage({ firstPage: true });
  clearTimeout(timeout);
}

async function refreshMenu() {
  setFeedback("Mencoba menghubungkan ulang ke Firestore…", "info");
  await loadNextProductPage({ firstPage: true });
}

$("#categories").addEventListener("click", event => {
  const button = event.target.closest("[data-category]");
  if (!button) return;
  activeCategory = button.dataset.category;
  renderCategories();
  renderProducts();
});

$("#search").addEventListener("input", () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    renderProducts();
    if ($("#search").value.trim() && hasMoreProducts) {
      setFeedback(
        "Pencarian memeriksa produk yang sudah dimuat. Tekan “Muat menu lainnya” untuk menelusuri produk berikutnya.",
        "info",
        "more"
      );
    } else {
      setFeedback("");
    }
  }, 180);
});

$("#products").addEventListener("click", async event => {
  const moreButton = event.target.closest("#loadMoreProducts");
  if (moreButton) {
    await loadNextProductPage();
    return;
  }

  const addButton = event.target.closest("[data-add]");
  if (addButton) {
    cart[addButton.dataset.add] = (cart[addButton.dataset.add] || 0) + 1;
    renderCart();
  }
});

$("#menuFeedback").addEventListener("click", async event => {
  const action = event.target.closest("[data-menu-action]")?.dataset.menuAction;
  if (action === "retry") {
    await refreshMenu();
  } else if (action === "more") {
    await loadNextProductPage();
  }
});

$("#cartBtn").onclick = () => {
  $("#drawer").classList.add("open");
  $("#shade").classList.remove("hidden");
};

$("#closeCart").onclick = $("#shade").onclick = () => {
  $("#drawer").classList.remove("open");
  $("#shade").classList.add("hidden");
};

$("#goCheckout").onclick = () => $("#checkout").showModal();
$("#closeCheckout").onclick = () => $("#checkout").close();
$("#done").onclick = () => $("#success").close();

$("#checkoutForm").onsubmit = async event => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);

  const items = Object.entries(cart).map(([id, quantity]) => {
    const product = products.find(item => item.id === id);
    return product ? {
      productId: id,
      name: product.name,
      price: product.price,
      quantity,
      lineTotal: product.price * quantity
    } : null;
  }).filter(Boolean);

  if (!items.length) {
    alert("Keranjang kosong.");
    return;
  }

  const subtotal = items.reduce((total, item) => total + item.lineTotal, 0);
  try {
    const order = await addDoc(collection(db, "orders"), {
      customerName: form.get("name"),
      phone: form.get("phone"),
      fulfillment: form.get("fulfillment"),
      address: form.get("address"),
      orderType: form.get("orderType"),
      notes: form.get("notes"),
      items,
      subtotal,
      total: subtotal,
      status: "pending_confirmation",
      createdAt: serverTimestamp()
    });

    $("#orderNo").textContent = order.id;
    $("#waLink").href = PRIMARY_WA + "&text=" + encodeURIComponent(
      `Halo RFY Food, saya ingin konfirmasi pesanan ${order.id}.`
    );
    $("#success").showModal();
    cart = {};
    renderCart();
    $("#checkout").close();
  } catch (error) {
    alert("Gagal menyimpan pesanan: " + (error?.message || error));
  }
};

renderCart();
bootMenu();
