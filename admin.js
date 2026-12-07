import {db,auth} from "./firebase-init.js";
import {signInWithEmailAndPassword,onAuthStateChanged,signOut} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {collection,addDoc,onSnapshot,serverTimestamp,query,orderBy,limit,doc,updateDoc} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
const $=s=>document.querySelector(s),esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
$("#loginForm").onsubmit=async e=>{e.preventDefault();let f=new FormData(e.currentTarget);try{await signInWithEmailAndPassword(auth,f.get("email"),f.get("password"));}catch(x){$("#loginError").textContent=x.message;}};
$("#logout").onclick=()=>signOut(auth);
onAuthStateChanged(auth,u=>{$("#login").classList.toggle("hidden",!!u);$("#dashboard").classList.toggle("hidden",!u);if(u)listen();});
let started=false;function listen(){if(started)return;started=true;
onSnapshot(collection(db,"products"),s=>{$("#products").innerHTML=s.docs.map(d=>{let p=d.data();return `<p>${esc(p.name)} · Rp${p.price} <button data-id="${d.id}" data-active="${p.isAvailable!==false}">${p.isAvailable===false?"Aktifkan":"Nonaktifkan"}</button></p>`;}).join("");});
onSnapshot(query(collection(db,"orders"),orderBy("createdAt","desc"),limit(50)),s=>{$("#orders").innerHTML=s.docs.map(d=>{let o=d.data();return `<article><b>${esc(o.customerName)}</b> · ${esc(o.phone)} · Rp${o.subtotal}<br><small>${esc(o.status)} · ${d.id}</small></article>`;}).join("");});
}
const productForm = $("#productForm");
productForm.onsubmit = async e => {
  e.preventDefault();

  // Simpan referensi form sebelum await. currentTarget tidak aman
  // diakses lagi setelah proses asynchronous selesai.
  const form = e.currentTarget;
  const submitButton = form.querySelector('button[type="submit"], button:not([type])');
  const originalButtonText = submitButton?.textContent || "Simpan produk";

  // Cegah submit berulang yang bisa membuat dokumen produk duplikat.
  if (form.dataset.submitting === "true") return;
  form.dataset.submitting = "true";
  if (submitButton) {
    submitButton.disabled = true;
    submitButton.textContent = "Menyimpan...";
  }

  const data = new FormData(form);
  try {
    const name = String(data.get("name") || "").trim();
    const categoryId = String(data.get("categoryId") || "").trim();
    const price = Number(data.get("price"));
    const stock = Number(data.get("stock") || 0);

    if (!name || !categoryId || !Number.isFinite(price) || price < 0 ||
        !Number.isFinite(stock) || stock < 0) {
      throw new Error("Periksa nama, kategori, harga, dan stok produk.");
    }

    await addDoc(collection(db, "products"), {
      name,
      categoryId,
      price,
      stock,
      description: String(data.get("description") || "").trim(),
      imageUrl: "",
      isAvailable: true,
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });

    form.reset();
    alert("Produk berhasil disimpan.");
  } catch (x) {
    alert("Gagal menyimpan produk: " + (x?.message || x));
  } finally {
    delete form.dataset.submitting;
    if (submitButton) {
      submitButton.disabled = false;
      submitButton.textContent = originalButtonText;
    }
  }
};
$("#products").onclick=async e=>{let id=e.target.dataset.id;if(!id)return;try{await updateDoc(doc(db,"products",id),{isAvailable:e.target.dataset.active!=="true",updatedAt:serverTimestamp()});}catch(x){alert(x.message);}};