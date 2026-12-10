/**
 * RFY Food Drive Bridge
 * Authenticates Firebase ID tokens through Firebase Identity Toolkit,
 * then stores product images in the PRODUCTS folder inside the configured Drive folder.
 */
const RFY_ROOT_FOLDER_ID = "1ZiCSrWZfBtgg76zTj75bckM8Qjx6UXww";
const RFY_PRODUCTS_FOLDER_NAME = "PRODUCTS";
const RFY_ADMIN_EMAIL = "admin-fadli@rfy.group.com";
const RFY_FIREBASE_API_KEY = "AIzaSyCteaa-6KhLogNnwNCGAzHg7ToKpX6tReM";
const RFY_MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const RFY_ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];

function doGet(e) {
  const params = e && e.parameter ? e.parameter : {};
  if (params.action === "result") {
    const nonce = String(params.nonce || "");
    const callback = String(params.callback || "");
    if (!/^[a-f0-9]{32}$/.test(nonce) || callback !== "__rfyDriveResult") {
      return ContentService.createTextOutput("/* invalid request */")
        .setMimeType(ContentService.MimeType.JAVASCRIPT);
    }

    const cache = CacheService.getScriptCache();
    const key = "rfy_result_" + nonce;
    const stored = cache.get(key);
    let response;
    if (stored) {
      response = { nonce: nonce, pending: false, result: JSON.parse(stored) };
      cache.remove(key);
    } else {
      response = { nonce: nonce, pending: true };
    }
    return ContentService.createTextOutput(callback + "(" + JSON.stringify(response) + ");")
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }

  return ContentService
    .createTextOutput(JSON.stringify({ status: "online", service: "RFY Food Drive Bridge" }))
    .setMimeType(ContentService.MimeType.JSON);
}

/** Run once from the Apps Script editor to authorize Drive + external requests. */
function authorizeBridge() {
  const root = DriveApp.getFolderById(RFY_ROOT_FOLDER_ID);
  getOrCreateProductsFolder_();
  UrlFetchApp.fetch("https://www.googleapis.com/", { muteHttpExceptions: true });
  Logger.log("RFY Food Drive Bridge authorized for folder: " + root.getName());
}

function doPost(e) {
  let nonce = "";
  let result;
  try {
    if (!e || !e.parameter || !e.parameter.payload) {
      throw new Error("Payload tidak ditemukan. Kirim permintaan dari dashboard RFY Food.");
    }
    const data = JSON.parse(e.parameter.payload);
    nonce = String(data.nonce || "");
    if (!/^[a-f0-9]{32}$/.test(nonce)) throw new Error("Nonce permintaan tidak valid.");

    verifyFirebaseAdmin_(String(data.idToken || ""));
    if (data.action === "upload") {
      result = uploadImage_(data);
    } else if (data.action === "delete") {
      result = deleteImage_(data);
    } else {
      throw new Error("Aksi tidak dikenal.");
    }
  } catch (error) {
    result = { success: false, error: error && error.message ? error.message : String(error) };
  }

  if (nonce) {
    CacheService.getScriptCache().put("rfy_result_" + nonce, JSON.stringify(result), 300);
  }
  return ContentService
    .createTextOutput(JSON.stringify({ accepted: !!nonce }))
    .setMimeType(ContentService.MimeType.JSON);
}

/** Validates token with Firebase, bound to this Firebase project's API key. */
function verifyFirebaseAdmin_(idToken) {
  if (!idToken || idToken.length > 10000) throw new Error("Firebase ID Token tidak ditemukan atau tidak valid.");
  const endpoint = "https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=" + encodeURIComponent(RFY_FIREBASE_API_KEY);
  const response = UrlFetchApp.fetch(endpoint, {
    method: "post",
    contentType: "application/json",
    payload: JSON.stringify({ idToken: idToken }),
    muteHttpExceptions: true
  });
  const status = response.getResponseCode();
  if (status !== 200) throw new Error("Verifikasi Firebase gagal. Login ulang dan coba kembali.");
  const body = JSON.parse(response.getContentText() || "{}");
  const users = body.users || [];
  if (users.length !== 1) throw new Error("Akun Firebase tidak ditemukan.");
  const email = String(users[0].email || "").toLowerCase();
  if (users[0].disabled === true) throw new Error("Akun Firebase admin sedang dinonaktifkan.");
  if (email !== RFY_ADMIN_EMAIL.toLowerCase()) throw new Error("Akun ini bukan admin RFY Food.");
  return users[0];
}

function uploadImage_(data) {
  const productId = String(data.productId || "");
  if (!/^[a-zA-Z0-9_-]{1,150}$/.test(productId)) throw new Error("ID produk tidak valid.");

  const mimeType = String(data.mimeType || "").toLowerCase();
  if (RFY_ALLOWED_IMAGE_TYPES.indexOf(mimeType) === -1) throw new Error("Format foto harus JPG, PNG, WebP, atau GIF.");

  const base64 = String(data.base64 || "");
  if (!base64 || base64.length > 7 * 1024 * 1024) throw new Error("Data foto kosong atau terlalu besar.");
  const bytes = Utilities.base64Decode(base64);
  if (bytes.length > RFY_MAX_IMAGE_BYTES) throw new Error("Ukuran foto maksimal 5 MB.");

  const originalName = String(data.fileName || "foto-produk").split(/[\\/]/).pop();
  const safeName = originalName.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 90) || "foto-produk";
  const fileName = productId + "-" + new Date().getTime() + "-" + safeName;
  const blob = Utilities.newBlob(bytes, mimeType, fileName);
  const folder = getOrCreateProductsFolder_();
  const file = folder.createFile(blob);

  try {
    // Public read is required because the customer-facing menu has no login.
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  } catch (sharingError) {
    file.setTrashed(true);
    throw new Error("Drive tidak mengizinkan tautan publik untuk file ini. Periksa pengaturan berbagi Google Drive.");
  }

  return {
    success: true,
    fileId: file.getId(),
    fileName: file.getName(),
    imageUrl: "https://drive.google.com/thumbnail?id=" + file.getId() + "&sz=w1200"
  };
}

function deleteImage_(data) {
  const fileId = String(data.fileId || "");
  if (!/^[a-zA-Z0-9_-]{10,200}$/.test(fileId)) throw new Error("ID file Drive tidak valid.");
  const file = DriveApp.getFileById(fileId);
  const productsFolder = getOrCreateProductsFolder_();
  const parents = file.getParents();
  let isAllowed = false;
  while (parents.hasNext()) {
    if (parents.next().getId() === productsFolder.getId()) isAllowed = true;
  }
  if (!isAllowed) throw new Error("File berada di luar folder PRODUCTS RFY Food. Penghapusan ditolak.");
  file.setTrashed(true);
  return { success: true, fileId: fileId };
}

function getOrCreateProductsFolder_() {
  const root = DriveApp.getFolderById(RFY_ROOT_FOLDER_ID);
  const matches = root.getFoldersByName(RFY_PRODUCTS_FOLDER_NAME);
  if (matches.hasNext()) return matches.next();
  return root.createFolder(RFY_PRODUCTS_FOLDER_NAME);
}
