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
$("#productForm").onsubmit=async e=>{e.preventDefault();let f=new FormData(e.currentTarget);try{await addDoc(collection(db,"products"),{name:f.get("name"),categoryId:f.get("categoryId"),price:Number(f.get("price")),stock:Number(f.get("stock")),description:f.get("description"),imageUrl:"",isAvailable:true,isActive:true,createdAt:serverTimestamp(),updatedAt:serverTimestamp()});e.currentTarget.reset();}catch(x){alert(x.message);}};
$("#products").onclick=async e=>{let id=e.target.dataset.id;if(!id)return;try{await updateDoc(doc(db,"products",id),{isAvailable:e.target.dataset.active!=="true",updatedAt:serverTimestamp()});}catch(x){alert(x.message);}};