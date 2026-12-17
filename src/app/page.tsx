"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft, ArrowRight, Check, CheckCircle2, ChevronDown, CreditCard, ExternalLink,
  Eye, Filter, Headphones, Home, ImagePlus, LogOut, Mail, MapPin, Minus, Package,
  Pencil, Phone, Plus, Search, ShieldCheck, ShoppingCart, Smartphone,
  Sparkles, Store, User, UserCog, UserRound, X,
} from "lucide-react";
import { onAuthStateChanged, signInAnonymously, signInWithCustomToken, signInWithPopup, signOut, type User as FirebaseUser } from "firebase/auth";
import {
  collection, deleteDoc, deleteField, doc, getDocs, limit, onSnapshot, orderBy, query, serverTimestamp,
  setDoc, updateDoc, writeBatch,
} from "firebase/firestore";
import { getDownloadURL, ref as storageRef, uploadBytes } from "firebase/storage";
import { catalogue, catalogueEntryCount, featureSlides, MAIN_CATEGORIES, type CatalogueListing, type MainCategory } from "@/data/catalogue";
import { auth, db, firebaseConfigured, googleProvider, SUPER_ADMIN_EMAILS, storage, type UserRole } from "@/lib/firebase";
import { initialBranch, initialOwner, reservationPolicy } from "@/lib/site-data";
import { missingDetail, signInPrivacyNotice, visitOnlyNotice } from "@/lib/copy";

type Screen = "boot" | "intro" | "auth" | "store";
type AppTab = "products" | "cart" | "branch" | "owner" | "admin";
type Listing = CatalogueListing & { stock?: string; photoURL?: string; deleted?: boolean };
type ProductView = {
  key: string; name: string; category: MainCategory; categories: MainCategory[]; subcategory: string;
  listings: Listing[]; image: string; fallbackImage: string; photoURL: string; galleryImages: string[]; priceLabels: string[]; amountCents: number | null; priceInput: string; priceConflict: boolean;
  description: string; stock: string; sourceIds: string[]; issue: string;
};
type CartItem = { key: string; quantity: number };
type UserProfile = { email?: string; displayName?: string; photoURL?: string; preferredPhone?: string; role?: UserRole; authMethod?: string };
type Branch = typeof initialBranch;
type Owner = typeof initialOwner;
type Reservation = { id: string; uid: string; items: Array<{ name: string; quantity: number; priceLabel: string }>; contactName: string; contactPhone: string; preferredVisitAt: string; notes?: string; status: string; createdAt?: unknown };
type SignInLog = { id: string; email?: string; displayName?: string; authMethod?: string; eventType?: string; createdAt?: unknown };
type BeforeInstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }> };

const introSlides = [
  { eyebrow: "A catalogue with range", title: "A lot to explore.\nOne local shop.", body: "Browse the catalogue across audio, drones and gadgets, PC and safety, phones and tablets, plus office and personal gear.", image: catalogue[60]?.image || catalogue[0].image, imageAlt: "JBL Boombox Bluetooth, shown in the supplied catalogue", icon: <Headphones size={22} />, stat: "Electronics", statSub: "Across the supplied catalogue" },
  { eyebrow: "Clear in rand", title: "Prices shown in\nSouth African rand.", body: "Compare the catalogue, add products to your cart and choose items for an in-store visit. If listings disagree, we’ll show that clearly rather than guess.", image: catalogue[52]?.image || catalogue[4].image, imageAlt: "SanDisk Cruzer Glide, shown in the supplied catalogue", icon: <CreditCard size={22} />, stat: "ZAR · R", statSub: "Prices shown as captured" },
  { eyebrow: "Shop in person", title: "Visit JQR Trading\nin Boksburg.", body: "Plan a shop visit at Shop 11, Galahad Way, Dawnpark Shopping Centre, Boksburg. This experience is for in-store visits only.", image: catalogue[31]?.image || catalogue[0].image, imageAlt: "Drone product listed in the supplied catalogue", icon: <Store size={22} />, stat: "Shop 11", statSub: "Dawnpark Shopping Centre" },
  { eyebrow: "Made for your phone", title: "Pick up where\nyou want.", body: "Browse on mobile or desktop, use a signed-in account or continue as a guest, and keep a simple cart while you decide what to see in-store.", image: catalogue[8]?.image || catalogue[0].image, imageAlt: "JBL headphones listed in the supplied catalogue", icon: <Smartphone size={22} />, stat: "Guest access", statSub: "No account required to browse" },
];
const mainCategoryFilters = ["All Products", ...MAIN_CATEGORIES] as const;
const mapLink = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${initialBranch.name}, ${initialBranch.address}`)}`;
const formatZar = (cents: number) => new Intl.NumberFormat("en-ZA", { style: "currency", currency: "ZAR", maximumFractionDigits: 0 }).format(cents / 100).replace(/\u00a0/g, " ");
const normalize = (text: string) => text.trim().toLowerCase();
const sourceCatalogueIds = new Set(catalogue.map(item => item.id));
const normalizeProductImageUrl = (value: string): string | null => {
  const candidate = value.trim();
  if (!candidate) return "";
  try {
    const url = new URL(candidate);
    return (url.protocol === "https:" || url.protocol === "http:") && url.hostname && !url.username && !url.password ? url.href : null;
  } catch { return null; }
};
const handleProductImageError = (event: React.SyntheticEvent<HTMLImageElement>) => {
  const image = event.currentTarget;
  if (image.dataset.fallbackApplied === "true") return;
  image.dataset.fallbackApplied = "true";
  image.src = "/icon.svg";
};
const INTRO_SEEN_KEY = "jqr-intro-seen-v1";
const GUEST_SELECTED_KEY = "jqr-guest-selected-v1";
const isUserRole = (value: unknown): value is UserRole => value === "super_admin" || value === "admin" || value === "customer" || value === "guest";
const readStoredEntryScreen = (): Screen => {
  try {
    if (localStorage.getItem(INTRO_SEEN_KEY) !== "1") return "intro";
    return localStorage.getItem(GUEST_SELECTED_KEY) === "1" ? "store" : "auth";
  } catch { return "intro"; }
};
const persistGuestSelection = (selected: boolean) => {
  try {
    if (selected) localStorage.setItem(GUEST_SELECTED_KEY, "1");
    else localStorage.removeItem(GUEST_SELECTED_KEY);
  } catch { /* Guest browsing can continue for this page view. */ }
};
const describeAuthError = (error: unknown, fallback: string) => {
  const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
  if (code === "auth/popup-closed-by-user") return "Google sign-in was cancelled. Try again or continue as a guest.";
  if (code === "auth/popup-blocked") return "Your browser blocked the Google sign-in window. Allow pop-ups and try again.";
  if (code === "auth/unauthorized-domain") return "This website is not authorized for Firebase sign-in. Add its domain in Firebase Authentication settings.";
  if (code === "auth/network-request-failed") return "Firebase could not be reached. Check your connection and try again.";
  if (code === "auth/operation-not-allowed") return "This sign-in method is not enabled in Firebase Authentication.";
  if (error instanceof TypeError || (error instanceof Error && /failed to fetch|network request failed/i.test(error.message))) return "JQR could not reach the sign-in service. Check your connection and try again.";
  return error instanceof Error ? error.message : fallback;
};
const describeFirestoreError = (error: unknown, context: string) => {
  const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
  const message = error instanceof Error ? error.message : "";
  if (code === "permission-denied" || /missing or insufficient permissions/i.test(message)) return `${context} could not be loaded because Firestore denied access. Confirm the deployed Firestore rules and try again.`;
  if (code === "unavailable" || /network|unavailable/i.test(message)) return `${context} could not be loaded because Firebase is temporarily unavailable. Check your connection and try again.`;
  return `${context} could not be loaded. ${message || "Please refresh or sign in again."}`;
};
const formatLogDate = (value: unknown) => {
  try {
    const date = value && typeof value === "object" && "toDate" in value && typeof value.toDate === "function"
      ? value.toDate() as Date
      : new Date(String(value ?? ""));
    return Number.isNaN(date.getTime()) ? "Time unavailable" : new Intl.DateTimeFormat("en-ZA", { dateStyle: "medium", timeStyle: "short" }).format(date);
  } catch { return "Time unavailable"; }
};

function mergeCatalogueListings(records: Listing[]): Listing[] {
  const storedById = new Map(records.map(record => [record.id, record]));
  const bundled = catalogue.map((source): Listing => {
    const stored = storedById.get(source.id);
    return stored ? { ...source, ...stored, id: source.id } : source as Listing;
  }).filter(record => record.deleted !== true);
  const additional = records.filter(record => !sourceCatalogueIds.has(record.id) && record.deleted !== true);
  return [...bundled, ...additional];
}

function groupListings(records: Listing[]): ProductView[] {
  const grouped = new Map<string, Listing[]>();
  records.forEach(record => {
    const key = record.groupKey || record.id;
    grouped.set(key, [...(grouped.get(key) || []), record]);
  });
  return [...grouped.entries()].map(([key, listings]) => {
    const priceLabels = [...new Set(listings.map(item => item.priceLabel).filter(Boolean))];
    const cents = [...new Set(listings.map(item => item.amountCents).filter((value): value is number => typeof value === "number"))];
    const categories = [...new Set(listings.map(item => item.category))];
    const stockValues = [...new Set(listings.map(item => item.stock || "To be confirmed"))];
    const description = listings.find(item => item.description && item.description !== "Details to be confirmed by store admin.")?.description || listings[0].description || "Details to be confirmed by store admin.";
    const priceConflict = priceLabels.length > 1 || cents.length > 1;
    const fallbackImage = listings.find(item => item.image)?.image || "/icon.svg";
    const photoURL = listings.find(item => item.photoURL)?.photoURL || "";
    const galleryImages = [...new Set(listings.map(item => item.photoURL || item.image).filter(Boolean))];
    return {
      key, name: listings[0].name, category: listings[0].category, categories,
      subcategory: listings[0].subcategory, listings,
      image: photoURL || fallbackImage, fallbackImage, photoURL,
      galleryImages, priceLabels, amountCents: priceConflict ? null : (cents[0] ?? null),
      priceInput: priceConflict || cents[0] == null ? "" : (cents[0] / 100).toFixed(2),
      priceConflict,
      description, stock: stockValues.includes("In Stock") ? "In Stock" : stockValues[0],
      sourceIds: listings.map(item => item.id),
      issue: listings.map(item => item.issue).filter(Boolean).join(" "),
    };
  });
}

export default function HomePage() {
  const [screen, setScreen] = useState<Screen>("boot");
  const [introStep, setIntroStep] = useState(0);
  const [tab, setTab] = useState<AppTab>("products");
  const [category, setCategory] = useState<string>("All Products");
  const [subcategory, setSubcategory] = useState("All");
  const [search, setSearch] = useState("");
  const [catalogueListings, setCatalogueListings] = useState<Listing[]>(catalogue as Listing[]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [role, setRole] = useState<UserRole>("guest");
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [branch, setBranch] = useState<Branch>(initialBranch);
  const [owner, setOwner] = useState<Owner>(initialOwner);
  const [brandingLogo, setBrandingLogo] = useState("");
  const [detail, setDetail] = useState<ProductView | null>(null);
  const [reservationOpen, setReservationOpen] = useState(false);
  const [reservationTarget, setReservationTarget] = useState<ProductView[]>([]);
  const [toast, setToast] = useState("");
  const [authEmail, setAuthEmail] = useState("");
  const [authCode, setAuthCode] = useState("");
  const [authStage, setAuthStage] = useState<"email" | "code">("email");
  const [busy, setBusy] = useState(false);
  const [authNotice, setAuthNotice] = useState("");
  const [authNoticeKind, setAuthNoticeKind] = useState<"ok" | "error">("ok");
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showInstall, setShowInstall] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [productForm, setProductForm] = useState<ProductView | null>(null);
  const [newProductOpen, setNewProductOpen] = useState(false);
  const [newProductPhotoURL, setNewProductPhotoURL] = useState("");
  const [adminUsers, setAdminUsers] = useState<UserProfile[]>([]);
  const [signInLogs, setSignInLogs] = useState<SignInLog[]>([]);
  const [allowlist, setAllowlist] = useState<Array<{ id: string; email: string }>>([]);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [adminTab, setAdminTab] = useState<"catalogue" | "visits" | "logs" | "access" | "settings">("catalogue");
  const [reservationBusy, setReservationBusy] = useState(false);
  const [reservationNotice, setReservationNotice] = useState("");
  const [reservationNoticeKind, setReservationNoticeKind] = useState<"ok" | "error">("ok");
  const [reservationSent, setReservationSent] = useState(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const authFlowRef = useRef(false);
  const sourceViews = useMemo(() => groupListings(catalogueListings), [catalogueListings]);
  const productFormPhotoPreview = productForm ? (normalizeProductImageUrl(productForm.photoURL) === "" ? productForm.fallbackImage : normalizeProductImageUrl(productForm.photoURL) || "") : "";
  const newProductPhotoPreview = normalizeProductImageUrl(newProductPhotoURL) || "";

  const tell = useCallback((text: string) => {
    setToast(text);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 2800);
  }, []);

  useEffect(() => {
    try {
      const savedCart = localStorage.getItem("jqr-cart-v1");
      if (savedCart) setCart(JSON.parse(savedCart));
      if (localStorage.getItem(INTRO_SEEN_KEY) === "1") setIntroStep(-1);
    } catch { /* Storage can be unavailable in private browsing. */ }
  }, []);
  useEffect(() => { try { localStorage.setItem("jqr-cart-v1", JSON.stringify(cart)); } catch { /* guest cart remains in memory */ } }, [cart]);

  useEffect(() => {
    if (!auth) {
      const entryScreen = readStoredEntryScreen();
      if (entryScreen === "store") { setRole("guest"); setProfile({ displayName: "Guest", role: "guest" }); }
      setScreen(entryScreen);
      return;
    }
    const unsubscribe = onAuthStateChanged(auth, async current => {
      setUser(current);
      if (!current) {
        setProfile(null); setRole("guest");
        if (authFlowRef.current) return;
        const entryScreen = readStoredEntryScreen();
        if (entryScreen === "store") { setRole("guest"); setProfile({ displayName: "Guest", role: "guest" }); }
        setScreen(previous => previous === "boot" ? entryScreen : previous);
        return;
      }
      if (current.isAnonymous) {
        persistGuestSelection(true);
        setRole("guest"); setProfile({ displayName: "Guest", role: "guest" }); setAuthNotice(""); setScreen("store"); return;
      }
      persistGuestSelection(false);
      if (authFlowRef.current) return;
      setRole("customer");
      setProfile({ email: current.email || "", displayName: current.displayName || "", role: "customer" });
      try {
        const token = await current.getIdToken();
        const response = await fetch("/api/auth/resolve-role", { method: "POST", headers: { Authorization: `Bearer ${token}` } });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : "JQR could not confirm your latest account role.");
        if (!isUserRole(data.role) || data.role === "guest") throw new Error("JQR could not confirm your account role. Sign out and sign in again.");
        setProfile({ email: data.email || current.email || "", displayName: data.displayName || current.displayName || "", photoURL: data.photoURL || "", preferredPhone: data.preferredPhone || "", role: data.role, authMethod: data.authMethod });
        setRole(data.role);
        setAuthNotice(""); setAuthNoticeKind("ok");
      } catch (error) {
        setProfile({ email: current.email || "", displayName: current.displayName || "", role: "customer" });
        setRole("customer");
        setAuthNotice(describeAuthError(error, "Your signed-in profile and role could not be confirmed."));
        setAuthNoticeKind("error");
      }
      setScreen("store");
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (tab === "admin" && role !== "admin" && role !== "super_admin") setTab("products");
  }, [tab, role]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [tab]);

  useEffect(() => {
    if (!db) return;
    const stopProducts = onSnapshot(collection(db, "products"), snapshot => {
      const items = snapshot.docs.map(snap => ({ ...snap.data(), id: snap.id } as Listing));
      setCatalogueListings(mergeCatalogueListings(items));
    });
    const stopBranch = onSnapshot(doc(db, "siteSettings", "branch"), snap => { if (snap.exists()) setBranch({ ...initialBranch, ...snap.data() } as Branch); });
    const stopOwner = onSnapshot(doc(db, "siteSettings", "owner"), snap => { if (snap.exists()) setOwner({ ...initialOwner, ...snap.data() } as Owner); });
    const stopBranding = onSnapshot(doc(db, "siteSettings", "branding"), snap => { if (snap.exists()) setBrandingLogo(String(snap.data().logoUrl || "")); });
    return () => { stopProducts(); stopBranch(); stopOwner(); stopBranding(); };
  }, []);

  useEffect(() => {
    const handler = (event: Event) => { event.preventDefault(); setInstallPrompt(event as BeforeInstallPromptEvent); setShowInstall(true); };
    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  const completeIntro = () => {
    try { localStorage.setItem(INTRO_SEEN_KEY, "1"); } catch { /* no-op */ }
    setScreen("auth");
  };

  const syncSignIn = async (current: FirebaseUser, method: "email_code" | "google") => {
    setUser(current);
    const token = await current.getIdToken(true);
    const response = await fetch("/api/auth/sync", { method: "POST", headers: { Authorization: `Bearer ${token}` } });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : "JQR could not save your profile and resolve your account role.");
    if (!isUserRole(data.role) || data.role === "guest") throw new Error("JQR could not confirm your account role. Please try signing in again.");
    persistGuestSelection(false);
    const nextRole = data.role;
    if (data.authMethod && data.authMethod !== method) console.info("Auth method resolved server-side", data.authMethod);
    setRole(nextRole);
    setProfile({ email: current.email || "", displayName: current.displayName || "", role: nextRole, authMethod: method });
    setAuthNotice(data.notificationWarning || (data.notificationSent ? "Sign-in alert sent to czarzohaib@gmail.com." : ""));
    setAuthNoticeKind("ok");
    setScreen("store");
    try { await current.getIdToken(true); } catch { /* continue browsing */ }
  };

  const sendCode = async () => {
    if (!authEmail.trim()) { setAuthNotice("Enter your email address first."); setAuthNoticeKind("error"); return; }
    if (!firebaseConfigured || !auth) { setAuthNotice("Email sign-in needs Firebase and email-provider settings in Vercel. You can continue as a guest meanwhile."); setAuthNoticeKind("error"); return; }
    setBusy(true); setAuthNotice("");
    try {
      const response = await fetch("/api/auth/send-code", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: authEmail }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not send code.");
      setAuthStage("code"); setAuthNotice(`A six-digit code was sent to ${authEmail.trim()}. It expires in 10 minutes.`); setAuthNoticeKind("ok");
    } catch (error) { setAuthNotice(describeAuthError(error, "Could not send a code.")); setAuthNoticeKind("error"); }
    finally { setBusy(false); }
  };

  const verifyCode = async () => {
    if (!auth || !authCode.trim()) return;
    setBusy(true); setAuthNotice("");
    let signedInUser: FirebaseUser | null = null;
    try {
      const response = await fetch("/api/auth/verify-code", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: authEmail, code: authCode }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Code verification failed.");
      authFlowRef.current = true;
      const credential = await signInWithCustomToken(auth, data.token);
      signedInUser = credential.user;
      await syncSignIn(credential.user, "email_code");
    } catch (error) {
      authFlowRef.current = false;
      if (signedInUser) await signOut(auth).catch(() => undefined);
      setUser(null); setProfile(null); setRole("guest"); setScreen("auth");
      setAuthNotice(describeAuthError(error, "Could not verify that code.")); setAuthNoticeKind("error");
    } finally { authFlowRef.current = false; setBusy(false); }
  };

  const googleSignIn = async () => {
    if (!auth || !firebaseConfigured) { setAuthNotice("Google sign-in needs Firebase configuration. Continue as a guest while that is set up."); setAuthNoticeKind("error"); return; }
    setBusy(true); setAuthNotice("");
    let signedInUser: FirebaseUser | null = null;
    authFlowRef.current = true;
    try { const credential = await signInWithPopup(auth, googleProvider); signedInUser = credential.user; await syncSignIn(credential.user, "google"); }
    catch (error: unknown) {
      authFlowRef.current = false;
      if (signedInUser) await signOut(auth).catch(() => undefined);
      setUser(null); setProfile(null); setRole("guest"); setScreen("auth");
      setAuthNotice(describeAuthError(error, "Google sign-in could not be completed.")); setAuthNoticeKind("error");
    } finally { authFlowRef.current = false; setBusy(false); }
  };

  const continueGuest = async () => {
    setAuthNotice("");
    persistGuestSelection(true);
    setRole("guest"); setProfile({ displayName: "Guest", role: "guest" }); setScreen("store");
    if (auth && firebaseConfigured) {
      setBusy(true);
      try { await signInAnonymously(auth); }
      catch {
        setAuthNotice("Guest browsing is saved on this device, but Firebase could not start a guest session. Visit requests may not sync.");
        setAuthNoticeKind("error");
      }
      finally { setBusy(false); }
    }
  };

  const productForKey = (key: string) => sourceViews.find(product => product.key === key);
  const addToCart = (product: ProductView) => {
    setCart(items => {
      const exists = items.find(item => item.key === product.key);
      return exists ? items.map(item => item.key === product.key ? { ...item, quantity: item.quantity + 1 } : item) : [...items, { key: product.key, quantity: 1 }];
    });
    tell("Added to Cart — Go to Cart");
  };
  const updateQuantity = (key: string, delta: number) => setCart(items => items.map(item => item.key === key ? { ...item, quantity: Math.max(1, item.quantity + delta) } : item));
  const removeCart = (key: string) => setCart(items => items.filter(item => item.key !== key));
  const cartProducts = cart.map(item => ({ cart: item, product: productForKey(item.key) })).filter((item): item is { cart: CartItem; product: ProductView } => Boolean(item.product));
  const cartTotal = cartProducts.reduce((sum, item) => sum + (item.product.amountCents ?? 0) * item.cart.quantity, 0);
  const hasUnpriced = cartProducts.some(item => item.product.amountCents === null);
  const openVisit = (products: ProductView[]) => { setReservationTarget(products); setReservationNotice(""); setReservationNoticeKind("ok"); setReservationSent(false); setReservationOpen(true); setDetail(null); };

  const filteredProducts = useMemo(() => {
    const needle = normalize(search);
    return sourceViews.filter(product => {
      const inCategory = category === "All Products" || product.categories.includes(category as MainCategory);
      const inSub = subcategory === "All" || product.listings.some(item => item.subcategory === subcategory);
      const match = !needle || `${product.name} ${product.listings.map(item => item.subcategory).join(" ")} ${product.categories.join(" ")}`.toLowerCase().includes(needle);
      return inCategory && inSub && match;
    });
  }, [sourceViews, category, subcategory, search]);
  const subcategories = useMemo(() => [...new Set(sourceViews.filter(product => category === "All Products" || product.categories.includes(category as MainCategory)).flatMap(product => product.listings.map(item => item.subcategory)))].filter(Boolean).sort((a,b) => a.localeCompare(b)), [sourceViews, category]);

  const fetchAdminData = useCallback(async () => {
    if (!db || !user || !(role === "admin" || role === "super_admin")) return;
    try {
      const visits = await getDocs(query(collection(db, "reservations")));
      setReservations(visits.docs.map(snap => ({ ...snap.data(), id: snap.id } as Reservation)).sort((a,b) => String(b.createdAt || "").localeCompare(String(a.createdAt || ""))));
      if (role === "super_admin") {
        const [logs, usersSnap, listSnap] = await Promise.all([
          getDocs(query(collection(db, "signInLogs"), orderBy("createdAt", "desc"), limit(100))),
          getDocs(collection(db, "users")), getDocs(collection(db, "adminAllowlist")),
        ]);
        setSignInLogs(logs.docs.map(snap => ({ ...snap.data(), id: snap.id } as SignInLog)));
        setAdminUsers(usersSnap.docs.map(snap => snap.data() as UserProfile));
        setAllowlist(listSnap.docs.filter(snap => snap.data().active).map(snap => ({ id: snap.id, email: snap.data().email || snap.id })));
      } else setSignInLogs([]);
    } catch (error) { tell(describeFirestoreError(error, "Admin data")); }
  }, [user, role, tell]);
  useEffect(() => { if (tab === "admin") void fetchAdminData(); }, [tab, fetchAdminData]);

  const seedCatalogue = async () => {
    if (!db || !(role === "admin" || role === "super_admin")) return;
    setBusy(true);
    try {
      for (let start = 0; start < catalogue.length; start += 450) {
        const batch = writeBatch(db);
        catalogue.slice(start, start + 450).forEach((item, offset) => batch.set(doc(db!, "products", item.id), {
          ...item, deleted: false, seedOrder: start + offset, stock: "To be confirmed", description: item.description,
          updatedAt: serverTimestamp(),
        }, { merge: true }));
        await batch.commit();
      }
      await setDoc(doc(db, "siteSettings", "catalogue"), { seeded: true, count: catalogue.length, seededAt: serverTimestamp() }, { merge: true });
      tell("Catalogue seeded — repeated runs update the same listing IDs.");
    } catch (error) { tell(error instanceof Error ? error.message : "Catalogue seeding failed."); }
    finally { setBusy(false); }
  };

  const saveProduct = async () => {
    if (!db || !productForm) return;
    const priceText = productForm.priceInput.trim();
    const amount = priceText ? Number(priceText) : null;
    if (amount !== null && (!Number.isFinite(amount) || amount < 0)) { tell("Enter a valid, non-negative price in rand."); return; }
    const photoURL = normalizeProductImageUrl(productForm.photoURL);
    if (photoURL === null) { tell("Enter a complete public image URL beginning with http:// or https://."); return; }
    setBusy(true);
    try {
      const patch: Record<string, unknown> = { name: productForm.name, category: productForm.category, subcategory: productForm.subcategory, description: productForm.description, stock: productForm.stock, photoURL: photoURL || deleteField(), updatedAt: serverTimestamp() };
      if (amount !== null) {
        const cents = Math.round(amount * 100);
        patch.amountCents = cents; patch.priceLabel = formatZar(cents);
      }
      const batch = writeBatch(db);
      productForm.sourceIds.forEach(id => batch.set(doc(db!, "products", id), patch, { merge: true }));
      await batch.commit(); setProductForm(null); tell("Product details saved.");
    } catch (error) { tell(error instanceof Error ? error.message : "Could not save this product."); }
    finally { setBusy(false); }
  };

  const uploadProductImage = async (product: ProductView, file?: File) => {
    if (!db || !storage || !file || !(role === "admin" || role === "super_admin")) return;
    try {
      const imageRef = storageRef(storage, `products/${product.key}/${Date.now()}-${file.name}`);
      await uploadBytes(imageRef, file); const photoURL = await getDownloadURL(imageRef);
      const batch = writeBatch(db); product.sourceIds.forEach(id => batch.set(doc(db!, "products", id), { photoURL, updatedAt: serverTimestamp() }, { merge: true }));
      await batch.commit(); tell("Product photo updated.");
    } catch (error) { tell(error instanceof Error ? error.message : "Could not upload that image."); }
  };

  const saveNewProduct = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (!db) return;
    const form = new FormData(event.currentTarget);
    const name = String(form.get("name") || "").trim(); const price = Number(form.get("price"));
    const categoryValue = String(form.get("category") || "Home") as MainCategory;
    const subcat = String(form.get("subcategory") || "Store listing").trim();
    const photoURL = normalizeProductImageUrl(String(form.get("photoURL") || ""));
    if (!name || !Number.isFinite(price) || price < 0) { tell("Add a product name and a confirmed price."); return; }
    if (photoURL === null) { tell("Enter a complete public image URL beginning with http:// or https://."); return; }
    const id = `custom-${name.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,48)}-${Date.now().toString(36)}`;
    try {
      const productData: Record<string, unknown> = { id, name, category: categoryValue, subcategory: subcat, priceLabel: formatZar(Math.round(price*100)), amountCents: Math.round(price*100), description: String(form.get("description") || "Details to be confirmed by store admin."), stock: "To be confirmed", groupKey: id, source: "Added by store admin", image: "/icon.svg", seedOrder: 1000, updatedAt: serverTimestamp() };
      if (photoURL) productData.photoURL = photoURL;
      await setDoc(doc(db, "products", id), productData);
      setNewProductOpen(false); setNewProductPhotoURL(""); tell("Product added to the catalogue.");
    } catch (error) { tell(error instanceof Error ? error.message : "Could not add product."); }
  };

  const deleteProduct = async (product: ProductView) => {
    if (!db || !window.confirm(`Remove “${product.name}” from the live catalogue?`)) return;
    try {
      const batch = writeBatch(db);
      product.sourceIds.forEach(id => sourceCatalogueIds.has(id)
        ? batch.set(doc(db!, "products", id), { deleted: true, updatedAt: serverTimestamp() }, { merge: true })
        : batch.delete(doc(db!, "products", id)));
      await batch.commit(); tell("Product removed from the live catalogue.");
    }
    catch (error) { tell(error instanceof Error ? error.message : "Could not remove product."); }
  };

  const saveProfile = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (!db || !user) { setProfileOpen(false); return; }
    const form = new FormData(event.currentTarget); const displayName = String(form.get("displayName") || "").trim(); const preferredPhone = String(form.get("preferredPhone") || "").trim();
    try { await setDoc(doc(db, "users", user.uid), { email: user.email || "", displayName, preferredPhone, role, updatedAt: serverTimestamp() }, { merge: true }); setProfile({ ...profile, displayName, preferredPhone }); setProfileOpen(false); tell("Account details saved."); }
    catch (error) { tell(error instanceof Error ? error.message : "Could not save your account details."); }
  };
  const uploadAvatar = async (file?: File) => {
    if (!storage || !user || !file) { if (!storage) tell("Firebase Storage must be configured before uploading a photo."); return; }
    try { const ref = storageRef(storage, `avatars/${user.uid}/${Date.now()}-${file.name}`); await uploadBytes(ref, file); const photoURL = await getDownloadURL(ref); if (db) await setDoc(doc(db,"users",user.uid), { photoURL, updatedAt: serverTimestamp() }, { merge: true }); setProfile({ ...profile, photoURL }); tell("Profile photo updated."); }
    catch (error) { tell(error instanceof Error ? error.message : "Could not upload the photo."); }
  };

  const saveBranch = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (!db || role !== "super_admin") return;
    const form = new FormData(event.currentTarget); const next = { name: String(form.get("name") || ""), address: String(form.get("address") || ""), phone: String(form.get("phone") || ""), email: String(form.get("email") || "") };
    try { await setDoc(doc(db, "siteSettings", "branch"), next); setBranch(next); tell("Branch details saved."); } catch (error) { tell(error instanceof Error ? error.message : "Could not save branch details."); }
  };
  const uploadOwnerPhoto = async (file?: File) => {
    if (!storage || role !== "super_admin" || !file) { if (!storage) tell("Firebase Storage must be configured before uploading the owner photo."); return; }
    try { const ref = storageRef(storage, `owner/${Date.now()}-${file.name}`); await uploadBytes(ref,file); const photoUrl = await getDownloadURL(ref); const next = { ...owner, photoUrl }; if (db) await setDoc(doc(db,"siteSettings","owner"),next); setOwner(next); tell("Owner photo uploaded."); } catch(error) { tell(error instanceof Error ? error.message : "Could not upload the owner photo."); }
  };
  const saveOwner = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (!db || role !== "super_admin") return;
    const form = new FormData(event.currentTarget); const next = { ...owner, name: String(form.get("name") || ""), bio: String(form.get("bio") || "") };
    try { await setDoc(doc(db,"siteSettings","owner"),next); setOwner(next); tell("Owner profile saved."); } catch(error) { tell(error instanceof Error ? error.message : "Could not save owner profile."); }
  };
  const saveLogo = async (file?: File) => {
    if (!file || role !== "super_admin" || !storage || !db) { if (!storage) tell("Firebase Storage must be configured before adding the logo."); return; }
    try { const ref = storageRef(storage,`branding/logo/${Date.now()}-${file.name}`); await uploadBytes(ref,file); const logoUrl=await getDownloadURL(ref); await setDoc(doc(db,"siteSettings","branding"),{logoUrl,updatedAt:serverTimestamp()},{merge:true}); setBrandingLogo(logoUrl); tell("Brand logo uploaded."); } catch(error) { tell(error instanceof Error ? error.message : "Could not upload the logo."); }
  };

  const submitReservation = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); const form = new FormData(event.currentTarget);
    const contactName = String(form.get("contactName") || "").trim(); const contactPhone = String(form.get("contactPhone") || "").trim(); const visitDate = String(form.get("visitDate") || ""); const visitTime = String(form.get("visitTime") || "");
    if (!contactName || !contactPhone || !visitDate || !visitTime) { tell("Please complete your name, phone number, date and preferred visit time."); return; }
    setReservationBusy(true); setReservationNotice("");
    try {
      const items = reservationTarget.map(product => ({
        name: product.name,
        quantity: cart.find(line => line.key === product.key)?.quantity || 1,
        priceLabel: product.priceConflict ? "Different captured prices; see captured price labels" : product.priceLabels[0] || "To be confirmed",
        priceLabels: product.priceLabels,
      }));
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (user) {
        try { headers.Authorization = `Bearer ${await user.getIdToken()}`; }
        catch { /* The request can still be sent as a guest if Firebase session refresh fails. */ }
      }
      const response = await fetch("/api/reservations", {
        method: "POST",
        headers,
        body: JSON.stringify({ contactName, contactPhone, visitDate, visitTime, notes: String(form.get("notes") || ""), items }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error([data.error, data.warning].filter(value => typeof value === "string" && value).join(" ") || "The visit request could not be sent. Check your connection and try again.");
      setReservationNotice([data.message || "Your visit request was sent to JQR Trading.", data.warning].filter(value => typeof value === "string" && value).join(" "));
      setReservationNoticeKind("ok"); setReservationSent(true);
      setCart(lines => lines.filter(line => !reservationTarget.some(product => product.key === line.key)));
    } catch (error) {
      setReservationNotice(error instanceof Error ? error.message : "The visit request could not be sent. Please check your connection and try again.");
      setReservationNoticeKind("error");
    } finally { setReservationBusy(false); }
  };

  const saveAllowlist = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (!db || role !== "super_admin") return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement); const email = normalize(String(form.get("email") || ""));
    if (!email.includes("@") || (SUPER_ADMIN_EMAILS as readonly string[]).includes(email)) { tell("Enter a valid non-super-admin email."); return; }
    try {
      await setDoc(doc(db,"adminAllowlist",email),{email,active:true,createdAt:serverTimestamp(),createdBy:user?.uid},{merge:true});
      const matching = await getDocs(collection(db,"users"));
      const batch = writeBatch(db); matching.docs.filter(s => normalize(String(s.data().email || "")) === email).forEach(s => batch.update(s.ref,{role:"admin",updatedAt:serverTimestamp()})); await batch.commit();
      formElement.reset(); await fetchAdminData(); tell("Email added to the admin allowlist. It has no effect on unconfirmed addresses until they sign in.");
    } catch (error) { tell(error instanceof Error ? error.message : "Could not update the admin allowlist."); }
  };
  const removeAllowlist = async (email: string) => {
    if (!db || role !== "super_admin") return;
    try { await deleteDoc(doc(db,"adminAllowlist",email)); const usersSnap=await getDocs(collection(db,"users")); const batch=writeBatch(db); usersSnap.docs.filter(s=>normalize(String(s.data().email||""))===email).forEach(s=>batch.update(s.ref,{role:"customer",updatedAt:serverTimestamp()})); await batch.commit(); await fetchAdminData(); tell("Admin access removed from the allowlist."); }
    catch(error) { tell(error instanceof Error ? error.message : "Could not remove that allowlist entry."); }
  };
  const updateVisitStatus = async (visit: Reservation, status: string) => {
    if (!db) return;
    try { await updateDoc(doc(db,"reservations",visit.id),{status,updatedAt:serverTimestamp()}); setReservations(items=>items.map(item=>item.id===visit.id?{...item,status}:item)); tell("Visit entry updated."); }
    catch(error) { tell(error instanceof Error ? error.message : "Could not update visit entry."); }
  };

  const installApp = async () => {
    if (installPrompt) { installPrompt.prompt(); await installPrompt.userChoice; setInstallPrompt(null); setShowInstall(false); }
    else tell("On iPhone/iPad, open Share in Safari and choose Add to Home Screen.");
  };
  const leaveAccount = async () => {
    try {
      if (auth && user) await signOut(auth);
      setUser(null); setRole("guest"); setProfile(null); setScreen("auth"); setAuthStage("email"); setAuthNotice("");
    } catch (error) {
      setAuthNotice(describeAuthError(error, "Could not sign out. Please try again.")); setAuthNoticeKind("error");
    }
  };

  if (screen === "boot") return <div className="intro-wrap"><div className="auth-card"><div className="skeleton" /></div></div>;

  if (screen === "intro") {
    const slide = introSlides[introStep];
    return <main className="intro-wrap"><motion.section key={introStep} className="intro-card" initial={{opacity:0,y:12}} animate={{opacity:1,y:0}} transition={{duration:.28}}>
      <div className="intro-visual"><div className="intro-product"><img src={slide.image} alt={slide.imageAlt} /><span className="intro-float one">{slide.stat}<small>{slide.statSub}</small></span><span className="intro-float two">{slide.icon}<small>JQR Trading</small></span></div><div className="intro-count">{String(introStep+1).padStart(2,"0")} <span>/ {String(introSlides.length).padStart(2,"0")}</span></div></div>
      <div className="intro-copy"><div className="eyebrow">{slide.eyebrow}</div><div className="progress-dots" aria-label={`Slide ${introStep+1} of ${introSlides.length}`}>{introSlides.map((_,i)=><span key={i} className={i===introStep?"active":""} />)}</div><h1>{slide.title.split("\n").map((line,i)=><span key={i}>{line}{i===0?<br/>:null}</span>)}</h1><p>{slide.body}</p><div className="intro-actions">{introStep>0&&<button className="button outline" onClick={()=>setIntroStep(i=>i-1)}><ArrowLeft size={16}/> Back</button>}<button className="button primary" onClick={()=>introStep===introSlides.length-1?completeIntro():setIntroStep(i=>i+1)}>{introStep===introSlides.length-1?"Continue":"Next"}<ArrowRight size={16}/></button></div><button className="skip-intro" onClick={completeIntro}>Skip intro <ArrowRight size={14}/></button></div>
    </motion.section></main>;
  }

  if (screen === "auth") return <main className="auth-wrap"><motion.section className="auth-card" initial={{opacity:0,y:10}} animate={{opacity:1,y:0}}>
    <div className="auth-brand"><div className="brand-placeholder">{brandingLogo?<img src={brandingLogo} alt="JQR Trading"/>:"JQR"}</div><div><strong>JQR Trading</strong><span>Shop in-store · Dawnpark, Boksburg</span></div></div>
    <div className="eyebrow">Your local catalogue</div><h1>{authStage === "email" ? "Welcome to JQR." : "Check your inbox."}</h1><p>{authStage === "email" ? "Sign in or create an account with a one-time email code, use Google, or browse as a guest." : `Enter the six-digit code sent to ${authEmail}.`}</p>
    {!firebaseConfigured&&<div className="notice">Firebase is not connected in this environment. Guest browsing works now; email and Google sign-in activate when the Vercel environment is configured.</div>}
    {authStage === "email" ? <>
      <div className="field"><label htmlFor="auth-email">Email address</label><input id="auth-email" type="email" value={authEmail} onChange={e=>setAuthEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" /></div>
      <button className="button primary full" onClick={sendCode} disabled={busy||!firebaseConfigured}><Mail size={16}/>{busy?"Sending code…":"Continue with email"}</button>
      <div className="auth-divider">or use Google</div>
      <button className="button outline full" onClick={googleSignIn} disabled={busy||!firebaseConfigured}><GoogleMark/>Continue with Google</button>
      <div className="auth-divider">or skip sign-in</div>
      <button className="button secondary full" onClick={continueGuest} disabled={busy}><Eye size={16}/>Continue as Guest</button>
    </> : <>
      <div className="field"><label htmlFor="auth-code">Six-digit verification code</label><input id="auth-code" inputMode="numeric" maxLength={6} value={authCode} onChange={e=>setAuthCode(e.target.value.replace(/\D/g,"").slice(0,6))} placeholder="000000" autoComplete="one-time-code" /></div>
      <button className="button primary full" onClick={verifyCode} disabled={busy||authCode.length!==6}><ShieldCheck size={16}/>{busy?"Verifying…":"Verify and sign in"}</button>
      <div className="auth-links"><button className="text-button" onClick={()=>{setAuthStage("email");setAuthCode("");}}>Use another email</button><button className="text-button" onClick={sendCode} disabled={busy}>Resend code</button></div>
    </>}
    {authNotice&&<div className={authNoticeKind==="error"?"notice":"notice teal-note"} role={authNoticeKind==="error"?"alert":"status"}>{authNotice}</div>}
    <p className="privacy-copy">{signInPrivacyNotice}</p>
    <div className="auth-bottom"><span>Single branch: Boksburg</span><a href={mapLink} target="_blank" rel="noreferrer">View location <ExternalLink size={12}/></a></div>
  </motion.section></main>;

  return <div className="app-shell">
    <div className="topline">Visit JQR Trading in-store · {branch.address}</div>
    <header className="site-header"><div className="header-inner">
      <button className="brand" aria-label="JQR Trading home" onClick={()=>{setTab("products");window.scrollTo({top:0,behavior:"smooth"});}}><img className="brand-logo" src="/brand/jqr-trading-logo.png" alt="JQR"/><div className="brand-copy"><strong>JQR Trading</strong><span>Electronics · Boksburg</span></div></button>
      <nav className="desktop-nav" aria-label="Main navigation">{[["products","All products"],["cart","Cart"],["branch","Branch location"],["owner","About owner"]].map(([id,label])=><button key={id} className={`nav-link ${tab===id?"active":""}`} onClick={()=>setTab(id as AppTab)}>{label}{id==="cart"&&cart.length>0?` (${cart.length})`:""}</button>)}{(role==="admin"||role==="super_admin")&&<button className={`nav-link ${tab==="admin"?"active":""}`} onClick={()=>setTab("admin")}>Admin</button>}</nav>
      <div className="header-actions"><button className="icon-btn" aria-label="Install app" title="Install app" onClick={installApp}><Plus size={17}/></button><button className="header-pill" onClick={()=>setProfileOpen(true)}>{profile?.photoURL?<img className="avatar-small" src={profile.photoURL} alt=""/>:<UserRound size={15}/>}<span className="action-label">{profile?.displayName||profile?.email?.split("@")[0]||"Guest"}</span><ChevronDown size={13}/></button><button className="icon-btn desktop-cart" aria-label={`Cart, ${cart.length} types`} onClick={()=>setTab("cart")}><ShoppingCart size={17}/>{cart.length>0&&<span className="cart-badge">{cart.length}</span>}</button></div>
    </div></header>
    <main className="main-wrap">
      {authNotice&&authNoticeKind==="error"&&<div className="notice" role="alert">{authNotice}</div>}
      {tab==="products"&&<>
        <section className="hero"><img className="hero-background" src="/brand/jqr-showroom.png" alt="" aria-hidden="true"/><div className="hero-copy"><div className="eyebrow">JQR Trading · Boksburg</div><h1>Find your next <em>favourite</em> gadget.</h1><p>Browse the JQR Trading catalogue, compare the listed prices and plan an in-store visit. Product details and availability will be confirmed by the store.</p><div className="hero-actions"><button className="button primary" onClick={()=>document.getElementById("catalogue")?.scrollIntoView({behavior:"smooth"})}>Explore catalogue <ArrowRight size={16}/></button><button className="button ghost-light" onClick={()=>setTab("branch")}><MapPin size={15}/> Visit the shop</button></div><div className="trust-row"><span className="trust-chip"><Check size={13}/> Prices displayed in ZAR</span><span className="trust-chip"><Check size={13}/> Guest browsing available</span><span className="trust-chip"><Check size={13}/> In-store visit only</span></div></div></section>
        <div className="promo-strip"><div className="promo-left"><div className="promo-icon"><Store size={18}/></div><p><strong>Visit JQR Trading in person.</strong> {branch.address}</p></div><button className="text-button" onClick={()=>setTab("branch")}>Shop details <ArrowRight size={13}/></button></div>
        <section id="catalogue"><div className="section-head"><div><div className="section-kicker">Find what you need</div><h2>Shop the catalogue</h2><p>Browse captured listings; descriptions and stock are confirmed by the store.</p></div><div className="section-count">{sourceViews.length} products · {catalogueEntryCount} source listings</div></div>
          <div className="search-row"><label className="search-box"><Search size={18}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search products, categories, accessories…" aria-label="Search catalogue"/>{search&&<button className="text-button" onClick={()=>setSearch("")} aria-label="Clear search"><X size={14}/></button>}</label><button className="filter-trigger" onClick={()=>document.getElementById("subcats")?.scrollIntoView({behavior:"smooth",block:"center"})}><Filter size={16}/> Filters</button></div>
          <div className="category-pills" role="tablist" aria-label="Product category">{mainCategoryFilters.map(item=><button key={item} role="tab" aria-selected={category===item} className={`category-pill ${category===item?"active":""}`} onClick={()=>{setCategory(item);setSubcategory("All");}}>{item}</button>)}</div>
          <div className="subcat-row" id="subcats"><span className="subcat-label">Sub-category</span><button className={`subcat-pill ${subcategory==="All"?"active":""}`} onClick={()=>setSubcategory("All")}>All</button>{subcategories.map(item=><button key={item} className={`subcat-pill ${subcategory===item?"active":""}`} onClick={()=>setSubcategory(item)}>{item}</button>)}</div>
          {filteredProducts.length? <div className="product-grid">{filteredProducts.map(product=><ProductCard key={product.key} product={product} onOpen={()=>setDetail(product)} onAdd={()=>addToCart(product)}/>)}</div> : <div className="no-results"><Search size={24}/><h3>No matching products</h3><p>Try another word or clear the filters.</p><button className="button outline" onClick={()=>{setSearch("");setCategory("All Products");setSubcategory("All");}}>Clear filters</button></div>}
        </section>
        <section><div className="section-head"><div><div className="section-kicker">From the source homepage</div><h2>Featured in the catalogue</h2><p>Promotional slides are shown as captured; these may not be individual stock items.</p></div></div><div className="feature-cards">{featureSlides.map(feature=><article className="feature-card" key={feature.title}><img src={feature.image} alt=""/><div><strong>{feature.title}</strong><span>{feature.priceLabel}</span><p>{feature.source}</p></div></article>)}</div></section>
      </>}

      {tab==="cart"&&<section className="page-panel"><div className="section-kicker">Your selection</div><h1>Cart</h1><p>Keep a list of what you’d like to see in-store. This is not an online checkout and does not arrange delivery.</p>{cartProducts.length===0?<div className="empty-cart"><div className="empty-icon"><ShoppingCart size={28}/></div><h2>Your cart is ready when you are.</h2><p>Add catalogue items to plan your shop visit.</p><button className="button primary" onClick={()=>setTab("products")}>Browse products <ArrowRight size={15}/></button></div>:<><div className="cart-list">{cartProducts.map(({cart:line,product})=><div className="cart-line" key={product.key}><img src={product.image} onError={handleProductImageError} alt=""/><div><h3>{product.name}</h3><p>{product.priceConflict?"Price varies by captured listing":product.priceLabels[0]||"Price to be confirmed"}</p><div className="qty-control"><button aria-label="Decrease quantity" onClick={()=>updateQuantity(product.key,-1)}><Minus size={13}/></button><span>{line.quantity}</span><button aria-label="Increase quantity" onClick={()=>updateQuantity(product.key,1)}><Plus size={13}/></button></div></div><div className="cart-line-total">{product.amountCents!==null?formatZar(product.amountCents*line.quantity):"Confirm price"}<button onClick={()=>removeCart(product.key)}>Remove</button></div></div>)}</div><div className="cart-summary"><div className="summary-row"><span>Items</span><strong>{cart.reduce((sum,line)=>sum+line.quantity,0)}</strong></div><div className="summary-row total"><span>Listed subtotal</span><strong>{formatZar(cartTotal)}</strong></div>{hasUnpriced&&<div className="notice">Some selected items have conflicting captured prices. Their amount is excluded until a store admin confirms the price.</div>}<p className="summary-policy">{visitOnlyNotice}</p><button className="button primary full" onClick={()=>openVisit(cartProducts.map(item=>item.product))}>Plan a shop visit <ArrowRight size={15}/></button></div></>}</section>}

      {tab==="branch"&&<section className="page-panel"><div className="section-kicker">Come by in person</div><h1>Branch location</h1><p>JQR Trading lists one branch in the provided catalogue details. Check with the shop to confirm your visit.</p><div className="branch-grid"><div className="map-card"><div className="map-pin"><MapPin size={27}/></div><div><h3>{branch.name}</h3><p>{branch.address}</p><a className="button secondary" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(branch.address)}`} target="_blank" rel="noreferrer">Open in Google Maps <ExternalLink size={14}/></a></div></div><div className="info-card"><h3><Store size={17}/> Shop details</h3><div className="info-row"><MapPin size={16}/><span>{branch.address}</span></div><a className="info-row" href={`tel:${branch.phone.replace(/[^+\d]/g,"")}`}><Phone size={16}/><span>{branch.phone}</span></a><a className="info-row" href={`mailto:${branch.email}`}><Mail size={16}/><span>{branch.email}</span></a><div className="notice teal-note">Shop visit and in-store settlement only. No home delivery or order tracking.</div><p className="small-muted">Opening hours: {missingDetail}</p></div></div></section>}

      {tab==="owner"&&<section className="page-panel"><div className="section-kicker">About JQR Trading</div><h1>About the owner</h1><p>Meet the owner behind JQR Trading and learn more about the local Boksburg shop.</p><div className="owner-profile"><div className="owner-photo">{owner.photoUrl?<img src={owner.photoUrl} alt={owner.name} onError={handleProductImageError}/>:<div className="photo-placeholder"><UserRound size={34}/><span>Owner photo<br/>not uploaded yet</span></div>}</div><div><div className="owner-name">{owner.name}</div><p className="owner-bio">{owner.bio || missingDetail}</p><div className="info-row"><Mail size={15}/><a href={`mailto:${branch.email}`}>{branch.email}</a></div><div className="info-row"><Phone size={15}/><a href={`tel:${branch.phone.replace(/[^+\d]/g,"")}`}>{branch.phone}</a></div>{role==="super_admin"&&<button className="button outline" onClick={()=>document.getElementById("owner-upload")?.click()}><ImagePlus size={15}/> Upload owner photo</button>}{role==="super_admin"&&<input id="owner-upload" className="sr-only" type="file" accept="image/*" onChange={e=>uploadOwnerPhoto(e.target.files?.[0])}/>}</div></div></section>}

      {tab==="admin"&&(role==="admin"||role==="super_admin")&&<section className="page-panel"><div className="section-kicker">Store management</div><h1>Admin</h1><p>Manage product catalogue and shop visit entries. Brand colours, layout and code are fixed and cannot be edited here.</p><div className="admin-tabs">{[["catalogue","Catalogue"],["visits","Shop visits"],...(role==="super_admin"?[["access","Admin allowlist"],["settings","Branch & owner"]]:[])].map(([id,label])=><button key={id} className={`category-pill ${adminTab===id?"active":""}`} onClick={()=>setAdminTab(id as typeof adminTab)}>{label}</button>)}</div>
        {adminTab==="catalogue"&&<><div className="panel-toolbar"><button className="button primary" onClick={()=>setNewProductOpen(true)} disabled={!db}><Plus size={15}/> Add product</button><button className="button outline" onClick={seedCatalogue} disabled={!db||busy}><Package size={15}/>{busy?"Saving…":"Seed/update source catalogue"}</button><span className="tiny-help">73 source listings · stable IDs · repeated seed runs do not duplicate</span></div><div className="admin-list">{sourceViews.map(product=><div className="admin-row" key={product.key}><img src={product.image} onError={handleProductImageError} alt=""/><div><strong>{product.name}</strong><small>{product.categories.join(" · ")} · {product.priceConflict?"Price needs confirmation":product.priceLabels[0]}</small></div><div className="admin-status"><span className={`stock-dot ${product.stock.toLowerCase().replace(" ","-")}`}>{product.stock}</span></div><div className="admin-actions"><button className="icon-btn" aria-label={`Edit ${product.name}`} onClick={()=>setProductForm(product)}><Pencil size={15}/></button><button className="icon-btn delete-icon" aria-label={`Remove ${product.name}`} onClick={()=>deleteProduct(product)}><X size={15}/></button><label className="icon-btn upload-icon" title="Upload product photo"><ImagePlus size={15}/><input type="file" accept="image/*" onChange={e=>uploadProductImage(product,e.target.files?.[0])}/></label></div></div>)}</div></>}
        {adminTab==="visits"&&<div className="visit-admin">{reservations.length===0?<div className="notice">No saved shop visit entries are available to this account yet.</div>:reservations.map(visit=><div className="visit-row" key={visit.id}><div><strong>{visit.contactName}</strong><small>{visit.contactPhone} · {visit.preferredVisitAt}</small><small>{visit.items?.map(item=>`${item.quantity} × ${item.name}`).join(" · ")}</small></div><select value={visit.status} onChange={e=>updateVisitStatus(visit,e.target.value)} aria-label="Update shop visit status"><option value="visit_requested">Visit requested</option><option value="confirmed">Confirmed by shop</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option></select></div>)}</div>}
        {adminTab==="access"&&role==="super_admin"&&<><div className="notice teal-note">Only the two designated email addresses can be Super Admin. Admin access is granted only to email addresses in this allowlist. No admin emails are pre-added.</div><form className="allowlist-form" onSubmit={saveAllowlist}><div className="field"><label htmlFor="admin-email">Add admin email</label><input id="admin-email" name="email" type="email" required placeholder="admin@example.com"/></div><button className="button primary" type="submit"><Plus size={15}/> Add to allowlist</button></form><h3 className="subheading">Current allowlist</h3>{allowlist.length===0?<p className="small-muted">No admin emails have been added.</p>:allowlist.map(item=><div className="user-row" key={item.id}><span>{item.email}</span><button className="button outline compact" onClick={()=>removeAllowlist(item.id)}>Remove</button></div>)}<h3 className="subheading">Registered users</h3>{adminUsers.length===0?<p className="small-muted">No signed-in user profiles are available yet.</p>:adminUsers.map((item,index)=><div className="user-row" key={`${item.email}-${index}`}><span>{item.displayName||"Name not specified"}<small>{item.email||"Email not specified"} · {item.authMethod||"method not specified"}</small></span><span className="role-badge">{item.role||"customer"}</span></div>)}<h3 className="subheading">Recent sign-ins</h3>{signInLogs.length===0?<p className="small-muted">No saved sign-in events are available yet.</p>:<div className="sign-in-list">{signInLogs.map(log=><div className="user-row sign-in-row" key={log.id}><span>{log.displayName||"Name not specified"}<small>{log.email||"Email not specified"} · {log.authMethod||"method not specified"} · {log.eventType||"event not specified"}</small></span><time>{formatLogDate(log.createdAt)}</time></div>)}</div>}</>}
        {adminTab==="settings"&&role==="super_admin"&&<div className="admin-settings"><h3 className="subheading">Branch details</h3><form onSubmit={saveBranch}><div className="field"><label>Branch name</label><input name="name" defaultValue={branch.name}/></div><div className="field"><label>Address</label><input name="address" defaultValue={branch.address}/></div><div className="form-grid"><div className="field"><label>Phone</label><input name="phone" defaultValue={branch.phone}/></div><div className="field"><label>Email</label><input name="email" type="email" defaultValue={branch.email}/></div></div><button className="button primary">Save branch details</button></form><h3 className="subheading">Owner profile</h3><form onSubmit={saveOwner}><div className="field"><label>Owner name</label><input name="name" defaultValue={owner.name}/></div><div className="field"><label>Bio</label><textarea name="bio" defaultValue={owner.bio}/></div><button className="button outline">Save owner profile</button></form><h3 className="subheading">Brand logo</h3><p className="small-muted">A standalone logo file was not supplied. Upload the approved artwork here; it will not alter the locked layout or brand palette.</p><label className="button outline upload-button"><ImagePlus size={15}/> Upload logo<input type="file" accept="image/*" onChange={e=>saveLogo(e.target.files?.[0])}/></label></div>}
      </section>}
    </main>
    <footer className="footer"><span><strong>JQR Trading</strong> · {branch.address}</span><div className="footer-links"><button onClick={()=>setTab("branch")}>Branch</button><button onClick={()=>setTab("owner")}>About</button><button onClick={installApp}>Install app</button></div></footer>
    <nav className="bottom-nav" aria-label="Quick navigation">{[["products",<Home key="tab-shop-icon"/> ,"Shop"],["cart",<ShoppingCart key="tab-cart-icon"/>,"Cart"],["branch",<MapPin key="tab-branch-icon"/>,"Branch"],["owner",<User key="tab-about-icon"/>,"About"],[(role==="admin"||role==="super_admin")?"admin":"account",(role==="admin"||role==="super_admin")?<UserCog key="tab-admin-icon"/>:<UserRound key="tab-account-icon"/>,(role==="admin"||role==="super_admin")?"Admin":"Account"]].map(([id,icon,label])=><button key={String(id)} className={tab===id?"active":""} onClick={()=>id==="account"?setProfileOpen(true):setTab(id as AppTab)}>{icon}{label}</button>)}</nav>
    {showInstall&&<div className="install-banner"><div className="promo-icon"><Plus size={17}/></div><p><strong>Install JQR Trading</strong><br/>Add the catalogue to your device for quick access.</p><button onClick={installApp}>Install</button><button aria-label="Dismiss install prompt" onClick={()=>setShowInstall(false)}><X size={15}/></button></div>}
    {toast&&<div className="toast" role="status"><CheckCircle2 size={17}/>{toast}{toast.includes("Added to Cart")&&<button className="toast-link" onClick={()=>setTab("cart")}>Go to Cart <ArrowRight size={13}/></button>}</div>}

    <AnimatePresence>{detail&&<ProductDetail product={detail} onClose={()=>setDetail(null)} onAdd={()=>addToCart(detail)} onVisit={()=>openVisit([detail])}/>}</AnimatePresence>
    {reservationOpen&&<ReservationModal products={reservationTarget} onClose={()=>setReservationOpen(false)} onSubmit={submitReservation} address={branch.address} busy={reservationBusy} notice={reservationNotice} noticeKind={reservationNoticeKind} sent={reservationSent}/>}
    {profileOpen&&<div className="modal-overlay" onMouseDown={e=>{if(e.target===e.currentTarget)setProfileOpen(false);}}><section className="modal-card profile-modal"><button className="close-btn" onClick={()=>setProfileOpen(false)} aria-label="Close"><X size={18}/></button><div className="section-kicker">Account customization</div><h2>Your account</h2><p>Edit your display name, photo and preferred contact number. Brand colours and layout are fixed.</p>{user&&!user.isAnonymous?<form onSubmit={saveProfile}><div className="profile-avatar-row"><div className="avatar-large">{profile?.photoURL?<img src={profile.photoURL} alt=""/>:<UserRound size={24}/>}</div><label className="button outline compact upload-button">Change photo<input type="file" accept="image/*" onChange={e=>uploadAvatar(e.target.files?.[0])}/></label></div><div className="field"><label>Email</label><input value={user.email||""} readOnly/></div><div className="field"><label>Display name</label><input name="displayName" defaultValue={profile?.displayName||user.displayName||""} placeholder="To be confirmed"/></div><div className="field"><label>Preferred contact phone</label><input name="preferredPhone" defaultValue={profile?.preferredPhone||""} placeholder="Optional"/></div><div className="locked-theme"><Sparkles size={15}/> JQR brand theme is locked and managed in code.</div><button className="button primary full">Save account</button></form>:<div className="notice teal-note">You’re browsing as a guest. Your cart is saved on this device only.</div>}<div className="profile-actions">{user?<button className="button outline full" onClick={leaveAccount}><LogOut size={15}/> Sign out</button>:<button className="button outline full" onClick={()=>{setProfileOpen(false);setScreen("auth");}}>Sign in or create account</button>}</div></section></div>}

    {productForm&&<div className="modal-overlay"><form className="modal-card" onSubmit={e=>{e.preventDefault();void saveProduct();}}><button type="button" className="close-btn" onClick={()=>setProductForm(null)} aria-label="Close"><X size={18}/></button><div className="section-kicker">Catalogue item</div><h2>Edit product</h2><p>{productForm.name}. A changed price applies to all grouped source listings.</p><div className="field"><label>Product name</label><input value={productForm.name} onChange={e=>setProductForm({...productForm,name:e.target.value})}/></div><div className="form-grid"><div className="field"><label>Category</label><select value={productForm.category} onChange={e=>setProductForm({...productForm,category:e.target.value as MainCategory})}>{MAIN_CATEGORIES.map(item=><option key={item}>{item}</option>)}</select></div><div className="field"><label>Sub-category</label><input value={productForm.subcategory} onChange={e=>setProductForm({...productForm,subcategory:e.target.value})}/></div></div><div className="field"><label>Image URL (optional)</label><input type="url" inputMode="url" maxLength={2048} placeholder="https://example.com/product.jpg" value={productForm.photoURL} onChange={e=>setProductForm({...productForm,photoURL:e.target.value})}/><small className="small-muted">Use a public direct image link. Leave blank to use the existing catalogue image.</small></div>{productFormPhotoPreview&&<div style={{display:"flex",alignItems:"center",gap:12,marginBottom:16}}><img src={productFormPhotoPreview} onError={handleProductImageError} alt={`${productForm.name} preview`} style={{width:112,height:88,objectFit:"contain",borderRadius:12,border:"1px solid #e5e7eb",background:"#fff"}}/><span className="tiny-help">Image preview</span></div>}<div className="field"><label>Description</label><textarea value={productForm.description} onChange={e=>setProductForm({...productForm,description:e.target.value})}/></div><div className="field"><label>Availability</label><select value={productForm.stock} onChange={e=>setProductForm({...productForm,stock:e.target.value})}><option>To be confirmed</option><option>In Stock</option><option>Low Stock</option><option>Out of Stock</option></select></div><div className="field"><label>Confirmed price in rand (leave blank to preserve captured price)</label><input type="number" min="0" step="0.01" value={productForm.priceInput} onChange={e=>setProductForm({...productForm,priceInput:e.target.value})}/></div><div className="notice">If price records disagree, a confirmed price entered here will replace the grouped listing prices.</div><div className="modal-actions"><button type="button" className="button outline" onClick={()=>setProductForm(null)}>Cancel</button><button className="button primary">Save changes</button></div></form></div>}
    {newProductOpen&&<div className="modal-overlay"><form className="modal-card" onSubmit={saveNewProduct}><button type="button" className="close-btn" onClick={()=>{setNewProductOpen(false);setNewProductPhotoURL("");}} aria-label="Close"><X size={18}/></button><div className="section-kicker">Add to catalogue</div><h2>New product</h2><div className="field"><label>Product name</label><input name="name" required/></div><div className="field"><label>Confirmed price (ZAR)</label><input name="price" type="number" min="0" step="1" required/></div><div className="field"><label>Category</label><select name="category">{MAIN_CATEGORIES.map(item=><option key={item}>{item}</option>)}</select></div><div className="field"><label>Sub-category</label><input name="subcategory" placeholder="To be confirmed"/></div><div className="field"><label>Image URL (optional)</label><input name="photoURL" type="url" inputMode="url" maxLength={2048} placeholder="https://example.com/product.jpg" value={newProductPhotoURL} onChange={e=>setNewProductPhotoURL(e.target.value)}/><small className="small-muted">Use a public direct image link. Firebase Storage uploads are not enabled on the current plan.</small></div>{newProductPhotoPreview&&<div style={{display:"flex",alignItems:"center",gap:12,marginBottom:16}}><img src={newProductPhotoPreview} onError={handleProductImageError} alt="New product preview" style={{width:112,height:88,objectFit:"contain",borderRadius:12,border:"1px solid #e5e7eb",background:"#fff"}}/><span className="tiny-help">Image preview</span></div>}<div className="field"><label>Description</label><textarea name="description" defaultValue="Details to be confirmed by store admin."/></div><button className="button primary full">Add product</button></form></div>}
  </div>;
}

function ProductCard({product,onOpen,onAdd}:{product:ProductView;onOpen:()=>void;onAdd:()=>void}) {
  return <article className="product-card" onClick={onOpen} tabIndex={0} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();onOpen();}}}>
    <div className="product-photo"><img src={product.image} onError={handleProductImageError} alt={product.name} loading="lazy"/><span className="photo-category">{product.categories.length>1?`${product.categories[0]} +${product.categories.length-1}`:product.category}</span><button className="photo-heart" aria-label={`Add ${product.name} to cart`} onClick={e=>{e.stopPropagation();onAdd();}}><Plus size={15}/></button></div>
    <div className="product-info"><div className="product-subcat">{product.subcategory}</div><h3 className="product-name">{product.name}</h3><div className="product-footer"><div><span className="price">{product.priceConflict?"Price to confirm":product.priceLabels[0]||"To be confirmed"}</span><span className="price-sub">{product.stock}</span></div><button className="add-mini" aria-label={`Add ${product.name} to cart`} onClick={e=>{e.stopPropagation();onAdd();}}><Plus size={17}/></button></div>{product.priceConflict&&<span className="card-warning" title={product.priceLabels.join(" / ")}>Different captured prices</span>}</div>
  </article>;
}

function ProductDetail({product,onClose,onAdd,onVisit}:{product:ProductView;onClose:()=>void;onAdd:()=>void;onVisit:()=>void}) {
  return <motion.div className="detail-overlay" initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}><motion.section className="detail-panel" initial={{y:20,scale:.98}} animate={{y:0,scale:1}} exit={{y:20,scale:.98}}><button className="close-btn" onClick={onClose} aria-label="Close product"><X size={18}/></button><div className="detail-photo"><div className="detail-gallery" aria-label={`${product.name} image gallery`}>{product.galleryImages.map((image,index)=><img key={`${image}-${index}`} src={image} onError={handleProductImageError} alt={`${product.name}, catalogue image ${index+1}`} loading="lazy"/>)}</div></div><div className="detail-info"><div className="eyebrow">{product.subcategory}</div><h2>{product.name}</h2><div className="detail-price">{product.priceConflict?"Price to be confirmed":product.priceLabels[0]||"Price to be confirmed"}</div>{product.priceConflict&&<div className="notice">Captured listings show different prices: {product.priceLabels.join(" · ")}. The store should confirm the current amount.</div>}<div className="detail-meta"><span className="tag">{product.categories.join(" · ")}</span><span className="tag">{product.stock}</span></div><p className="detail-copy">{product.description||"Details to be confirmed by store admin."}</p>{product.issue&&<div className="notice">Catalogue note: {product.issue}</div>}<div className="detail-copy">Swipe the image area to view other available catalogue photos.</div><div className="detail-actions"><button className="button outline" onClick={onAdd}><ShoppingCart size={15}/> Add to Cart</button><button className="button primary" onClick={onVisit}><Store size={15}/> Order Now · Visit Shop</button></div><p className="visit-policy">{visitOnlyNotice}</p></div></motion.section></motion.div>;
}

function ReservationModal({products,onClose,onSubmit,address,busy,notice,noticeKind,sent}:{products:ProductView[];onClose:()=>void;onSubmit:(event:React.FormEvent<HTMLFormElement>)=>void;address:string;busy:boolean;notice:string;noticeKind:"ok"|"error";sent:boolean}) {
  const [date,setDate]=useState("");
  const today=new Date().toISOString().slice(0,10);
  return <div className="modal-overlay" onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}><form className="modal-card reservation-modal" onSubmit={onSubmit}><button type="button" className="close-btn" onClick={onClose} aria-label="Close"><X size={18}/></button><div className="section-kicker">In-store only</div><h2>Plan a shop visit</h2><p>Share your preferred visit time and contact details. This is a request to prepare for a visit, not a delivery order or online payment.</p>{products.map(product=><div className="reservation-summary" key={product.key}><img src={product.image} onError={handleProductImageError} alt=""/><div><strong>{product.name}</strong><span>{product.priceConflict?"Price to confirm":product.priceLabels[0]||"Price to be confirmed"}</span></div></div>)}<div className="visit-address"><MapPin size={15}/>{address}</div><div className="form-grid"><div className="field"><label>Your name</label><input name="contactName" required autoComplete="name" placeholder="Name"/></div><div className="field"><label>Contact phone</label><input name="contactPhone" required type="tel" autoComplete="tel" placeholder="Phone number"/></div><div className="field"><label>Preferred visit date</label><input name="visitDate" type="date" min={today} value={date} onChange={e=>setDate(e.target.value)} required/></div><div className="field"><label>Preferred visit time</label><input name="visitTime" type="time" required/></div></div><div className="field"><label>Note (optional)</label><textarea name="notes" placeholder="Optional note for the shop"/></div><div className="notice teal-note">{reservationPolicy}</div>{notice&&<div className={noticeKind==="error"?"notice":"notice teal-note"} role={noticeKind==="error"?"alert":"status"}>{notice}</div>}<button type="submit" className="button primary full" disabled={busy||sent}><CheckCircle2 size={15}/>{busy?"Sending request…":sent?"Request sent":"Send visit request"}</button></form></div>;
}

function GoogleMark(){return <span className="google-mark" aria-hidden="true">G</span>}
