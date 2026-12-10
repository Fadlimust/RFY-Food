import { db, auth } from "./firebase-init.js";
import { signInWithEmailAndPassword, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { collection, addDoc, onSnapshot, serverTimestamp, query, orderBy, limit, doc, updateDoc, deleteDoc } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

// URL Web App Apps Script milik RFY Food.
const DRIVE_BRIDGE_URL = "https://script.google.com/macros/s/AKfycbylxgHomXRPadDZZr2OcNp-_9Ewliqp3--x0NBiU2ryK_oHb7-e_gJiwKVF3AyUh3-C/exec";
const ADMIN_EMAIL = "admin-fadli@rfy.group.com";
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];

const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let productCache = [];
let selectedImageFile = null;
let removeExistingImage = false;
let started = false;

$("#loginForm").onsubmit = async e => {
  e.preventDefault();
  const form = e.currentTarget;
  const values = new FormData(form);
  $("#loginError").textContent = "";
  try {
    const credential = await signInWithEmailAndPassword(auth, values.get("email"), values.get("password"));
    if ((credential.user.email || "").toLowerCase() !== ADMIN_EMAIL) {
      await signOut(auth);
      throw new Error("Akun ini tidak memiliki akses admin RFY Food.");
    }
  } catch (error) {
    $("#loginError").textContent = error.message || "Login gagal.";
  }
};

$("#logout").onclick = () => signOut(auth);
onAuthStateChanged(auth, async user => {
  if (user && (user.email || "").toLowerCase() !== ADMIN_EMAIL) {
    $("#loginError").textContent = "Akun ini bukan admin RFY Food.";
    await signOut(auth);
    return;
  }
  $("#login").classList.toggle("hidden", !!user);
  $("#dashboard").classList.toggle("hidden", !user);
  if (user) listen();
});

function listen() {
  if (started) return;
  started = true;
  onSnapshot(collection(db, "products"), snapshot => {
    productCache = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
    renderProducts();
  }, error => alert("Gagal memuat produk: " + error.message));

  onSnapshot(query(collection(db, "orders"), orderBy("createdAt", "desc"), limit(50)), snapshot => {
    $("#orders").innerHTML = snapshot.docs.map(d => {
      const order = d.data();
      return `<article><b>${esc(order.customerName)}</b> · ${esc(order.phone)} · Rp${Number(order.subtotal || 0).toLocaleString("id-ID")}<br><small>${esc(order.status)} · ${d.id}</small></article>`;
    }).join("");
  }, error => { $("#orders").textContent = "Gagal memuat pesanan: " + error.message; });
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
      return `https://drive.google.com/thumbnail?id=${encodeURIComponent(id)}&sz=w1000`;
    }
  } catch (_) {}
  return raw;
}

function renderProducts() {
  $("#products").innerHTML = productCache.map(p => `
    <article class="admin-product">
      <div class="admin-product-image">${p.imageUrl ? `<img src="${esc(driveDisplayUrl(p.imageUrl, p.imageDriveFileId))}" alt="${esc(p.name)}" loading="lazy" decoding="async">` : "🍲"}</div>
      <div class="admin-product-info">
        <b>${esc(p.name)}</b>
        <span>Rp${Number(p.price || 0).toLocaleString("id-ID")} · Stok ${Number(p.stock || 0)}</span>
        <small>${esc(p.categoryId || "Tanpa kategori")} · ${p.isAvailable === false ? "Nonaktif" : "Aktif"}</small>
        <div class="product-actions">
          <button type="button" data-action="edit" data-id="${esc(p.id)}" class="secondary">Edit</button>
          <button type="button" data-action="availability" data-id="${esc(p.id)}" data-active="${p.isAvailable !== false}">${p.isAvailable === false ? "Aktifkan" : "Nonaktifkan"}</button>
          <button type="button" data-action="delete" data-id="${esc(p.id)}" class="danger">Hapus</button>
        </div>
      </div>
    </article>`).join("") || "<p>Belum ada produk.</p>";
}

function resetProductForm() {
  const form = $("#productForm");
  form.reset();
  form.elements.productId.value = "";
  selectedImageFile = null;
  removeExistingImage = false;
  $("#imagePreviewWrap").classList.add("hidden");
  $("#imagePreview").removeAttribute("src");
  $("#productFormTitle").textContent = "Tambah produk";
  $("#saveProduct").textContent = "Simpan produk";
  $("#cancelEdit").classList.add("hidden");
}

function showPreview(fileOrUrl) {
  if (!fileOrUrl) {
    $("#imagePreviewWrap").classList.add("hidden");
    return;
  }
  const image = $("#imagePreview");
  if (typeof fileOrUrl === "string") {
    image.src = fileOrUrl;
  } else {
    if (image.dataset.objectUrl) URL.revokeObjectURL(image.dataset.objectUrl);
    image.dataset.objectUrl = URL.createObjectURL(fileOrUrl);
    image.src = image.dataset.objectUrl;
  }
  $("#imagePreviewWrap").classList.remove("hidden");
}

$("#productImage").onchange = e => {
  const file = e.target.files?.[0];
  if (!file) return;
  if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
    alert("Format foto harus JPG, PNG, WebP, atau GIF.");
    e.target.value = "";
    return;
  }
  if (file.size > MAX_IMAGE_BYTES) {
    alert("Ukuran foto maksimal 5 MB.");
    e.target.value = "";
    return;
  }
  selectedImageFile = file;
  removeExistingImage = false;
  showPreview(file);
};

$("#removeImage").onclick = () => {
  selectedImageFile = null;
  removeExistingImage = true;
  $("#productImage").value = "";
  $("#imagePreviewWrap").classList.add("hidden");
  $("#imagePreview").removeAttribute("src");
};
$("#cancelEdit").onclick = resetProductForm;

function createNonce() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Gagal membaca foto dari perangkat."));
    reader.onload = () => {
      const result = String(reader.result || "");
      const comma = result.indexOf(",");
      if (comma < 0) return reject(new Error("Format foto tidak dapat dibaca."));
      resolve(result.slice(comma + 1));
    };
    reader.readAsDataURL(file);
  });
}

// Apps Script menerima POST melalui form tersembunyi. Hasil dibaca lewat JSONP
// agar tidak bergantung pada CORS atau kemampuan iframe membaca respons lintas domain.
window.__rfyDrivePending = window.__rfyDrivePending || {};
window.__rfyDriveResult = window.__rfyDriveResult || function (response) {
  const handler = window.__rfyDrivePending[response?.nonce];
  if (handler) handler(response);
};

async function callDriveBridge(actionPayload) {
  if (!auth.currentUser) throw new Error("Sesi admin berakhir. Silakan login ulang.");
  const nonce = createNonce();
  const token = await auth.currentUser.getIdToken();

  return new Promise((resolve, reject) => {
    const iframe = document.createElement("iframe");
    const form = document.createElement("form");
    const input = document.createElement("input");
    const frameName = "rfy_drive_" + nonce;
    let settled = false;
    let timeout;
    let nextPoll;
    let pollResponseReceived = false;

    iframe.name = frameName;
    iframe.title = "RFY Food Drive request frame";
    iframe.style.display = "none";
    form.method = "POST";
    form.action = DRIVE_BRIDGE_URL;
    form.target = frameName;
    form.enctype = "application/x-www-form-urlencoded";
    form.style.display = "none";
    input.type = "hidden";
    input.name = "payload";
    input.value = JSON.stringify({ ...actionPayload, idToken: token, nonce });
    form.appendChild(input);

    const cleanup = () => {
      clearTimeout(timeout);
      clearTimeout(nextPoll);
      delete window.__rfyDrivePending[nonce];
      form.remove();
      iframe.remove();
    };
    const finish = (error, result) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (error) reject(error);
      else resolve(result);
    };

    window.__rfyDrivePending[nonce] = response => {
      pollResponseReceived = true;
      if (response.pending) {
        nextPoll = setTimeout(pollResult, 1200);
        return;
      }
      if (response.result?.success) finish(null, response.result);
      else finish(new Error(response.result?.error || "Apps Script gagal memproses permintaan."));
    };

    function pollResult() {
      if (settled) return;
      pollResponseReceived = false;
      const script = document.createElement("script");
      const url = new URL(DRIVE_BRIDGE_URL);
      url.searchParams.set("action", "result");
      url.searchParams.set("nonce", nonce);
      url.searchParams.set("callback", "__rfyDriveResult");
      url.searchParams.set("_", String(Date.now()));
      script.src = url.toString();
      script.async = true;
      script.onerror = () => {
        script.remove();
        nextPoll = setTimeout(pollResult, 1600);
      };
      script.onload = () => {
        script.remove();
        if (!pollResponseReceived && !settled) nextPoll = setTimeout(pollResult, 1600);
      };
      document.head.appendChild(script);
    }

    timeout = setTimeout(() => finish(
      new Error("Belum ada hasil dari Google Drive setelah 120 detik. Periksa koneksi dan deployment Apps Script.")
    ), 120000);

    document.body.append(iframe, form);
    try {
      form.submit();
      nextPoll = setTimeout(pollResult, 900);
    } catch (error) {
      finish(error);
    }
  });
}

async function uploadProductImage(file, productId) {
  const base64 = await fileToBase64(file);
  return callDriveBridge({
    action: "upload",
    productId,
    fileName: file.name,
    mimeType: file.type,
    base64
  });
}

async function deleteProductImage(fileId) {
  if (!fileId) return;
  return callDriveBridge({ action: "delete", fileId });
}

function getDriveFileId(product) {
  if (product?.imageDriveFileId) return product.imageDriveFileId;
  const url = String(product?.imageUrl || "");
  const match = url.match(/[?&]id=([^&]+)/) || url.match(/\/d\/([^/?]+)/);
  return match ? decodeURIComponent(match[1]) : "";
}

$("#productForm").onsubmit = async e => {
  e.preventDefault();
  const form = e.currentTarget;
  if (form.dataset.submitting === "true") return;
  form.dataset.submitting = "true";
  const button = $("#saveProduct");
  const oldText = button.textContent;
  button.disabled = true;
  button.textContent = "Menyimpan...";
  const formData = new FormData(form);
  let id = String(formData.get("productId") || "").trim();
  let newlyUploaded = null;
  let firestoreUpdated = false;

  try {
    const name = String(formData.get("name") || "").trim();
    const categoryId = String(formData.get("categoryId") || "").trim();
    const price = Number(formData.get("price"));
    const stock = Number(formData.get("stock") || 0);
    if (!name || !categoryId || !Number.isFinite(price) || price < 0 || !Number.isFinite(stock) || stock < 0) {
      throw new Error("Periksa nama, kategori, harga, dan stok produk.");
    }

    let existing = productCache.find(p => p.id === id);
    const basePayload = {
      name,
      categoryId,
      price,
      stock,
      description: String(formData.get("description") || "").trim(),
      updatedAt: serverTimestamp()
    };

    // Buat dokumen terlebih dahulu supaya upload Drive memakai ID produk tetap.
    if (!id) {
      const created = await addDoc(collection(db, "products"), {
        ...basePayload,
        imageUrl: "",
        imageDriveFileId: "",
        isAvailable: true,
        isActive: true,
        createdAt: serverTimestamp()
      });
      id = created.id;
      form.elements.productId.value = id;
      existing = { id, imageUrl: "", imageDriveFileId: "" };
      $("#productFormTitle").textContent = "Edit produk";
      $("#saveProduct").textContent = "Simpan perubahan";
      $("#cancelEdit").classList.remove("hidden");
    }

    let imageUrl = existing?.imageUrl || "";
    let imageDriveFileId = existing?.imageDriveFileId || "";
    let shouldCleanOldImage = false;
    const oldDriveFileId = getDriveFileId(existing);

    if (selectedImageFile) {
      newlyUploaded = await uploadProductImage(selectedImageFile, id);
      imageUrl = newlyUploaded.imageUrl;
      imageDriveFileId = newlyUploaded.fileId;
      shouldCleanOldImage = !!oldDriveFileId && oldDriveFileId !== imageDriveFileId;
    } else if (removeExistingImage) {
      imageUrl = "";
      imageDriveFileId = "";
      shouldCleanOldImage = !!oldDriveFileId;
    }

    await updateDoc(doc(db, "products", id), {
      ...basePayload,
      imageUrl,
      imageDriveFileId
    });
    firestoreUpdated = true;

    let cleanupWarning = "";
    if (shouldCleanOldImage) {
      try { await deleteProductImage(oldDriveFileId); }
      catch (cleanupError) { cleanupWarning = " Data produk tersimpan, tetapi foto lama belum berhasil dihapus dari Drive: " + cleanupError.message; }
    }

    alert((formData.get("productId") ? "Produk berhasil diperbarui." : "Produk berhasil ditambahkan.") + cleanupWarning);
    resetProductForm();
  } catch (error) {
    if (newlyUploaded && !firestoreUpdated) {
      try { await deleteProductImage(newlyUploaded.fileId); } catch (_) { /* cleanup best effort */ }
    }
    const recordAlreadyCreated = !!form.elements.productId.value;
    if (recordAlreadyCreated && !firestoreUpdated && !productCache.some(p => p.id === id)) {
      alert("Data produk sudah dibuat di Firestore, tetapi proses lanjutan gagal. Form tetap menyimpan ID produk agar tidak membuat duplikat. Detail: " + (error.message || error));
    } else {
      alert("Gagal menyimpan produk: " + (error.message || error));
    }
  } finally {
    delete form.dataset.submitting;
    button.disabled = false;
    button.textContent = form.elements.productId.value ? "Simpan perubahan" : oldText;
  }
};

$("#products").onclick = async e => {
  const button = e.target.closest("button[data-action]");
  if (!button) return;
  const id = button.dataset.id;
  const product = productCache.find(p => p.id === id);
  if (!product) return;
  const action = button.dataset.action;

  try {
    if (action === "availability") {
      button.disabled = true;
      await updateDoc(doc(db, "products", id), {
        isAvailable: button.dataset.active !== "true",
        updatedAt: serverTimestamp()
      });
    } else if (action === "edit") {
      const form = $("#productForm");
      form.elements.productId.value = product.id;
      form.elements.name.value = product.name || "";
      form.elements.categoryId.value = product.categoryId || "";
      form.elements.price.value = product.price ?? 0;
      form.elements.stock.value = product.stock ?? 0;
      form.elements.description.value = product.description || "";
      $("#productImage").value = "";
      selectedImageFile = null;
      removeExistingImage = false;
      if (product.imageUrl) showPreview(driveDisplayUrl(product.imageUrl, product.imageDriveFileId));
      else $("#imagePreviewWrap").classList.add("hidden");
      $("#productFormTitle").textContent = "Edit produk";
      $("#saveProduct").textContent = "Simpan perubahan";
      $("#cancelEdit").classList.remove("hidden");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else if (action === "delete") {
      if (!confirm(`Hapus produk "${product.name}"? Tindakan ini tidak bisa dibatalkan.`)) return;
      button.disabled = true;
      await deleteDoc(doc(db, "products", id));
      let cleanupWarning = "";
      const driveFileId = getDriveFileId(product);
      if (driveFileId) {
        try { await deleteProductImage(driveFileId); }
        catch (error) { cleanupWarning = " Produk terhapus, tetapi foto di Drive belum berhasil dibersihkan: " + error.message; }
      }
      if ($("#productForm").elements.productId.value === id) resetProductForm();
      alert("Produk berhasil dihapus." + cleanupWarning);
    }
  } catch (error) {
    alert("Operasi gagal: " + (error?.message || error));
    button.disabled = false;
  }
};
