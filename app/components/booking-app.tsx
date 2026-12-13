"use client";

import {
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  Bell,
  CalendarDays,
  Check,
  ClipboardList,
  ChevronDown,
  CircleHelp,
  Clock3,
  CookingPot,
  Heart,
  House,
  Leaf,
  MapPin,
  Menu,
  Minus,
  Plus,
  Refrigerator,
  Search,
  ShieldCheck,
  Shirt,
  ShoppingCart,
  Sparkles,
  SprayCan,
  Sun,
  Trash2,
  Utensils,
  Truck,
  UsersRound,
  WashingMachine,
  Hammer,
  PlugZap,
  Wrench,
  X,
  type LucideIcon,
} from "lucide-react";
import Image from "next/image";
import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";

type Service = {
  id: string;
  name: string;
  description: string;
  category: string;
  duration: number;
  price: number;
  icon: LucideIcon;
  tone: string;
  image: string;
  imageAlt: string;
  tag?: string;
};

type Booking = {
  id: string;
  createdAt: string;
  date: string;
  time: string;
  mode: "Soon" | "Scheduled";
  city: string;
  address: string;
  phone: string;
  services: { id: string; name: string; quantity: number }[];
  total: number;
  status: "Awaiting payment";
};

type GroceryProduct = {
  id: string;
  name: string;
  category: string;
  unit: string;
  price: number;
  image: string;
  tone: string;
};

type GroceryOrder = {
  id: string;
  createdAt: string;
  city: string;
  address: string;
  phone: string;
  items: { id: string; name: string; unit: string; price: number; quantity: number }[];
  total: number;
  status: "Awaiting payment";
};

type HelperAvailability = {
  areas: string[];
  days: string[];
  start: string;
  end: string;
};

const photos = {
  home: "/images/home-interior.jpg",
  dishes: "/images/dishes.jpg",
  cooking: "/images/home-cooking.jpg",
  cleaning: "/images/floor-cleaning.jpg",
  laundry: "/images/laundry-folding.jpg",
  produce: "/images/produce.jpg",
  bananas: "/images/bananas.jpg",
  apples: "/images/apples.jpg",
  tomatoes: "/images/tomatoes.jpg",
  vegetables: "/images/produce.jpg",
  milk: "/images/milk.jpg",
  eggs: "/images/eggs.jpg",
  rice: "/images/rice.jpg",
  plumbing: "/images/plumbing-faucet.jpg",
  electrical: "/images/electrical-switch.jpg",
  furniture: "/images/furniture-repair.jpg",
  roadside: "/images/roadside-repair.jpg",
};

const services: Service[] = [
  {
    id: "kitchen-reset",
    name: "Kitchen reset",
    description: "Counters, stovetop and sink, all fresh again.",
    category: "Kitchen",
    duration: 60,
    price: 249,
    icon: CookingPot,
    tone: "peach",
    image: photos.dishes,
    imageAlt: "A person washing dishes at a kitchen sink",
    tag: "A little-loved favourite",
  },
  {
    id: "home-style-cooking",
    name: "Home-style cooking",
    description: "A simple meal prepared in your kitchen with your ingredients.",
    category: "Cooking",
    duration: 90,
    price: 349,
    icon: Utensils,
    tone: "yellow",
    image: photos.cooking,
    imageAlt: "Two people preparing a meal in a home kitchen",
    tag: "Made in your kitchen",
  },
  {
    id: "dishes",
    name: "Dishes & tidy-up",
    description: "A clear sink and a calmer kitchen.",
    category: "Kitchen",
    duration: 45,
    price: 179,
    icon: Sparkles,
    tone: "lavender",
    image: photos.dishes,
    imageAlt: "Hands washing dishes beside a kitchen sink",
  },
  {
    id: "floors",
    name: "Sweep & mop",
    description: "Floors in up to two rooms, taken care of.",
    category: "Cleaning",
    duration: 60,
    price: 199,
    icon: SprayCan,
    tone: "mint",
    image: photos.cleaning,
    imageAlt: "A person cleaning the floor at home",
    tag: "Quick refresh",
  },
  {
    id: "bathroom",
    name: "Bathroom refresh",
    description: "One bathroom, surfaces and fittings.",
    category: "Cleaning",
    duration: 60,
    price: 279,
    icon: Sparkles,
    tone: "blue",
    image: photos.home,
    imageAlt: "A bright, comfortable modern home interior",
  },
  {
    id: "laundry",
    name: "Fold & sort",
    description: "Fresh laundry folded and put in neat piles.",
    category: "Laundry",
    duration: 45,
    price: 169,
    icon: Shirt,
    tone: "rose",
    image: photos.laundry,
    imageAlt: "A person folding clothes on a table",
  },
  {
    id: "laundry-wash",
    name: "Wash & dry",
    description: "Everyday clothes washed in your machine and hung to dry.",
    category: "Laundry",
    duration: 60,
    price: 249,
    icon: WashingMachine,
    tone: "blue",
    image: photos.laundry,
    imageAlt: "Folded clothes arranged neatly",
    tag: "Laundry day, handled",
  },
  {
    id: "home-reset",
    name: "Home reset",
    description: "Refresh your space, with help for plumbing, electrical fixes and everyday repairs.",
    category: "Home reset",
    duration: 90,
    price: 349,
    icon: House,
    tone: "yellow",
    image: photos.home,
    imageAlt: "A bright living room with natural light",
    tag: "Make room to breathe",
  },
  {
    id: "fridge",
    name: "Fridge tidy",
    description: "A simple wipe-down and shelf refresh.",
    category: "Kitchen",
    duration: 60,
    price: 299,
    icon: Refrigerator,
    tone: "blue",
    image: photos.produce,
    imageAlt: "Fresh fruit and vegetables ready for a kitchen",
  },
  {
    id: "dusting",
    name: "Dust & detail",
    description: "Reachable shelves, tables and everyday surfaces.",
    category: "Cleaning",
    duration: 45,
    price: 189,
    icon: Leaf,
    tone: "mint",
    image: photos.cleaning,
    imageAlt: "A tidy home being refreshed",
  },
  {
    id: "plumbing",
    name: "Plumbing repair",
    description: "Help with a dripping tap, slow drain or small leak.",
    category: "Repairs",
    duration: 60,
    price: 449,
    icon: Wrench,
    tone: "blue",
    image: photos.plumbing,
    imageAlt: "A kitchen faucet running water into a sink",
    tag: "Qualified trade needed",
  },
  {
    id: "electrical",
    name: "Electrical repair",
    description: "A local electrician for switches and small fittings.",
    category: "Repairs",
    duration: 60,
    price: 499,
    icon: PlugZap,
    tone: "yellow",
    image: photos.electrical,
    imageAlt: "A close-up of a light switch on a wall",
    tag: "Qualified trade needed",
  },
  {
    id: "furniture-assembly",
    name: "Furniture assembly",
    description: "Put together shelves, tables and everyday furniture.",
    category: "Repairs",
    duration: 90,
    price: 499,
    icon: Hammer,
    tone: "peach",
    image: photos.furniture,
    imageAlt: "A craftsperson working on a piece of furniture",
  },
];

const categories = ["Everything", "Kitchen", "Cooking", "Cleaning", "Laundry", "Home reset", "Repairs"];
const bookingStorageKey = "tendnest-bookings-v1";
const groceryOrderStorageKey = "tendnest-grocery-orders-v1";
const locationStorageKey = "tendnest-location-v1";
const helperAvailabilityStorageKey = "tendnest-helper-availability-v1";
const workDays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const groceryCategories = ["Everything", "Fruits", "Vegetables", "Dairy", "Pantry"];
const groceryProducts: GroceryProduct[] = [
  { id: "bananas", name: "Bananas", category: "Fruits", unit: "6 pieces", price: 54, image: photos.bananas, tone: "yellow" },
  { id: "apples", name: "Apples", category: "Fruits", unit: "4 pieces", price: 119, image: photos.apples, tone: "rose" },
  { id: "tomatoes", name: "Tomatoes", category: "Vegetables", unit: "500 g", price: 34, image: photos.tomatoes, tone: "peach" },
  { id: "onions", name: "Onions", category: "Vegetables", unit: "1 kg", price: 45, image: photos.vegetables, tone: "lavender" },
  { id: "spinach", name: "Spinach", category: "Vegetables", unit: "1 bunch", price: 25, image: photos.vegetables, tone: "mint" },
  { id: "milk", name: "Milk", category: "Dairy", unit: "1 litre", price: 68, image: photos.milk, tone: "blue" },
  { id: "eggs", name: "Eggs", category: "Dairy", unit: "6 pieces", price: 54, image: photos.eggs, tone: "yellow" },
  { id: "rice", name: "Rice", category: "Pantry", unit: "1 kg", price: 89, image: photos.rice, tone: "peach" },
];

function formatRupees(amount: number) {
  return "₹" + amount.toLocaleString("en-IN");
}

function getTomorrow() {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return localDate.toISOString().slice(0, 10);
}

function formatDate(date: string) {
  if (!date) return "Choose a day";
  return new Date(date + "T12:00:00").toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

function formatTime(time: string) {
  if (time.includes("M")) return time;
  const [hours = "0", minutes = "0"] = time.split(":");
  return new Date(2000, 0, 1, Number(hours), Number(minutes)).toLocaleTimeString("en-IN", {
    hour: "numeric",
    minute: "2-digit",
  });
}

function isHelperAvailability(value: unknown): value is HelperAvailability {
  if (!value || typeof value !== "object") return false;
  const availability = value as Partial<HelperAvailability>;
  return (
    Array.isArray(availability.areas) && availability.areas.every((area) => typeof area === "string") &&
    Array.isArray(availability.days) &&
    availability.days.every((day) => typeof day === "string" && workDays.includes(day)) &&
    typeof availability.start === "string" &&
    /^\d{2}:\d{2}$/.test(availability.start) &&
    typeof availability.end === "string" &&
    /^\d{2}:\d{2}$/.test(availability.end)
  );
}

function isBooking(value: unknown): value is Booking {
  if (!value || typeof value !== "object") return false;
  const booking = value as Partial<Booking>;
  return (
    typeof booking.id === "string" &&
    typeof booking.date === "string" &&
    typeof booking.time === "string" &&
    typeof booking.address === "string" &&
    typeof booking.total === "number" &&
    Array.isArray(booking.services)
  );
}

function isGroceryOrder(value: unknown): value is GroceryOrder {
  if (!value || typeof value !== "object") return false;
  const order = value as Partial<GroceryOrder>;
  return (
    typeof order.id === "string" &&
    typeof order.city === "string" &&
    typeof order.address === "string" &&
    typeof order.total === "number" &&
    Array.isArray(order.items)
  );
}

function formatDuration(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  if (hours && remainder) return hours + " hr " + remainder + " min";
  if (hours) return hours + (hours === 1 ? " hour" : " hours");
  return remainder + " min";
}

export default function BookingApp() {
  const [activeView, setActiveView] = useState("explore");
  const [activeCategory, setActiveCategory] = useState("Everything");
  const [searchQuery, setSearchQuery] = useState("");
  const [basket, setBasket] = useState<Record<string, number>>({});
  const [groceryBasket, setGroceryBasket] = useState<Record<string, number>>({});
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [groceryOrders, setGroceryOrders] = useState<GroceryOrder[]>([]);
  const [isReady, setIsReady] = useState(false);
  const [isBookingOpen, setIsBookingOpen] = useState(false);
  const [isGroceryCheckoutOpen, setIsGroceryCheckoutOpen] = useState(false);
  const [bookingMode, setBookingMode] = useState<"Soon" | "Scheduled">("Soon");
  const [city, setCity] = useState("");
  const [activeGroceryCategory, setActiveGroceryCategory] = useState("Everything");
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState("");
  const [visitDate, setVisitDate] = useState("");
  const [time, setTime] = useState("10:30");
  const [helperAvailability, setHelperAvailability] = useState<HelperAvailability>({ areas: [], days: [], start: "09:00", end: "17:00" });
  const [areaDraft, setAreaDraft] = useState("");
  const [availabilitySaved, setAvailabilitySaved] = useState(false);
  const [notice, setNotice] = useState("");
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(bookingStorageKey);
      if (saved) {
        const parsed: unknown = JSON.parse(saved);
        if (Array.isArray(parsed)) setBookings(parsed.filter(isBooking));
      }
      const savedGroceryOrders = localStorage.getItem(groceryOrderStorageKey);
      if (savedGroceryOrders) {
        const parsedOrders: unknown = JSON.parse(savedGroceryOrders);
        if (Array.isArray(parsedOrders)) setGroceryOrders(parsedOrders.filter(isGroceryOrder));
      }
      const savedLocation = localStorage.getItem(locationStorageKey);
      if (savedLocation) setCity(savedLocation);
      const savedAvailability = localStorage.getItem(helperAvailabilityStorageKey);
      if (savedAvailability) {
        const parsedAvailability: unknown = JSON.parse(savedAvailability);
        if (isHelperAvailability(parsedAvailability)) {
          setHelperAvailability(parsedAvailability);
          setAvailabilitySaved(true);
        }
      }
    } catch {
      setBookings([]);
    }
    setVisitDate(getTomorrow());
    setIsReady(true);
  }, []);

  useEffect(() => {
    if (!isReady) return;
    try {
      if (city.trim()) localStorage.setItem(locationStorageKey, city.trim());
      else localStorage.removeItem(locationStorageKey);
    } catch {
      setNotice("Your browser could not save this location.");
    }
  }, [city, isReady]);

  useEffect(() => {
    if (!isBookingOpen && !isGroceryCheckoutOpen) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsBookingOpen(false);
        setIsGroceryCheckoutOpen(false);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isBookingOpen, isGroceryCheckoutOpen]);

  const basketItems = useMemo(
    () =>
      services
        .filter((service) => basket[service.id])
        .map((service) => ({
          ...service,
          quantity: basket[service.id],
        })),
    [basket],
  );

  const itemCount = basketItems.reduce((count, item) => count + item.quantity, 0);
  const subtotal = basketItems.reduce(
    (sum, item) => sum + item.price * item.quantity,
    0,
  );
  const visitDuration = basketItems.reduce(
    (sum, item) => sum + item.duration * item.quantity,
    0,
  );
  const careFee = itemCount > 0 ? 25 : 0;
  const total = subtotal + careFee;

  const groceryBasketItems = useMemo(
    () =>
      groceryProducts
        .filter((product) => groceryBasket[product.id])
        .map((product) => ({ ...product, quantity: groceryBasket[product.id] })),
    [groceryBasket],
  );
  const groceryItemCount = groceryBasketItems.reduce((count, item) => count + item.quantity, 0);
  const grocerySubtotal = groceryBasketItems.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const groceryDeliveryFee = groceryItemCount > 0 ? 25 : 0;
  const groceryTotal = grocerySubtotal + groceryDeliveryFee;
  const filteredGroceries = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();
    return groceryProducts.filter((product) => {
      const inCategory = activeGroceryCategory === "Everything" || product.category === activeGroceryCategory;
      const matchesQuery = !normalizedQuery || product.name.toLowerCase().includes(normalizedQuery) || product.category.toLowerCase().includes(normalizedQuery);
      return inCategory && matchesQuery;
    });
  }, [activeGroceryCategory, searchQuery]);

  const filteredServices = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();
    return services.filter((service) => {
      const inCategory =
        activeCategory === "Everything" ||
        service.category === activeCategory ||
        (activeCategory === "Home reset" && service.category === "Repairs");
      const matchesQuery =
        !normalizedQuery ||
        service.name.toLowerCase().includes(normalizedQuery) ||
        service.description.toLowerCase().includes(normalizedQuery);
      return inCategory && matchesQuery;
    });
  }, [activeCategory, searchQuery]);

  function changeQuantity(id: string, difference: number) {
    setBasket((current) => {
      const next = { ...current };
      const quantity = (next[id] || 0) + difference;
      if (quantity > 0) next[id] = quantity;
      else delete next[id];
      return next;
    });
  }

  function changeGroceryQuantity(id: string, difference: number) {
    setGroceryBasket((current) => {
      const next = { ...current };
      const quantity = (next[id] || 0) + difference;
      if (quantity > 0) next[id] = quantity;
      else delete next[id];
      return next;
    });
  }

  function openGroceryCheckout() {
    if (groceryItemCount === 0) {
      setNotice("Add a grocery item to start an order.");
      window.setTimeout(() => setNotice(""), 2600);
      return;
    }
    setIsGroceryCheckoutOpen(true);
  }

  function saveGroceryOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (groceryItemCount === 0 || !isReady) return;
    const order: GroceryOrder = {
      id: "TG-" + Math.random().toString(36).slice(2, 8).toUpperCase(),
      createdAt: new Date().toISOString(),
      city,
      address: address.trim(),
      phone: phone.trim(),
      items: groceryBasketItems.map(({ id, name, unit, price, quantity }) => ({ id, name, unit, price, quantity })),
      total: groceryTotal,
      status: "Awaiting payment",
    };
    const nextOrders = [order, ...groceryOrders];
    try {
      localStorage.setItem(groceryOrderStorageKey, JSON.stringify(nextOrders));
    } catch {
      setNotice("Your browser could not save this order request. Please try again.");
      return;
    }
    setGroceryOrders(nextOrders);
    setGroceryBasket({});
    setIsGroceryCheckoutOpen(false);
    setActiveView("orders");
    setNotice("Grocery order request saved on this device.");
    window.setTimeout(() => setNotice(""), 3600);
  }

  function openBooking() {
    if (itemCount === 0) {
      setNotice("Choose a task to build your visit.");
      window.setTimeout(() => setNotice(""), 2600);
      return;
    }
    setBookingMode("Soon");
    setVisitDate(getTomorrow());
    setIsBookingOpen(true);
  }

  function saveBooking(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (itemCount === 0 || !isReady) return;

    const booking: Booking = {
      id: "TN-" + Math.random().toString(36).slice(2, 8).toUpperCase(),
      createdAt: new Date().toISOString(),
      date: bookingMode === "Soon" ? getTomorrow() : visitDate,
      time,
      mode: bookingMode,
      city,
      address: address.trim(),
      phone: phone.trim(),
      services: basketItems.map((item) => ({
        id: item.id,
        name: item.name,
        quantity: item.quantity,
      })),
      total,
      status: "Awaiting payment",
    };

    const nextBookings = [booking, ...bookings];
    try {
      localStorage.setItem(bookingStorageKey, JSON.stringify(nextBookings));
    } catch {
      setNotice("Your browser could not save this request. Please try again.");
      return;
    }

    setBookings(nextBookings);
    setBasket({});
    setIsBookingOpen(false);
    setActiveView("bookings");
    setNotice("Visit request saved on this device.");
    window.setTimeout(() => setNotice(""), 3600);
  }

  function removeBooking(id: string) {
    const nextBookings = bookings.filter((booking) => booking.id !== id);
    try {
      localStorage.setItem(bookingStorageKey, JSON.stringify(nextBookings));
    } catch {
      setNotice("Could not update saved visits.");
      return;
    }
    setBookings(nextBookings);
  }

  function selectView(view: string) {
    setActiveView(view);
    setIsMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function toggleWorkDay(day: string) {
    setHelperAvailability((current) => ({
      ...current,
      days: current.days.includes(day)
        ? current.days.filter((selectedDay) => selectedDay !== day)
        : [...current.days, day],
    }));
    setAvailabilitySaved(false);
  }

  function addServiceArea() {
    const nextArea = areaDraft.trim();
    if (!nextArea) return;
    if (helperAvailability.areas.some((area) => area.toLowerCase() === nextArea.toLowerCase())) {
      setNotice("That service area is already on your list.");
      window.setTimeout(() => setNotice(""), 2500);
      return;
    }
    setHelperAvailability((current) => ({ ...current, areas: [...current.areas, nextArea] }));
    setAreaDraft("");
    setAvailabilitySaved(false);
  }

  function removeServiceArea(areaToRemove: string) {
    setHelperAvailability((current) => ({
      ...current,
      areas: current.areas.filter((area) => area !== areaToRemove),
    }));
    setAvailabilitySaved(false);
  }

  function saveHelperAvailability(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (helperAvailability.areas.length === 0) {
      setNotice("Add at least one place where you can work.");
      window.setTimeout(() => setNotice(""), 3000);
      return;
    }
    if (helperAvailability.days.length === 0) {
      setNotice("Choose at least one day you can work.");
      window.setTimeout(() => setNotice(""), 3000);
      return;
    }
    if (helperAvailability.start >= helperAvailability.end) {
      setNotice("Your end time needs to be later than your start time.");
      window.setTimeout(() => setNotice(""), 3000);
      return;
    }
    try {
      localStorage.setItem(helperAvailabilityStorageKey, JSON.stringify(helperAvailability));
      setAvailabilitySaved(true);
      setNotice("Your working hours were saved on this device.");
      window.setTimeout(() => setNotice(""), 3000);
    } catch {
      setNotice("Your browser could not save these working hours.");
      window.setTimeout(() => setNotice(""), 3000);
    }
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <button className="brand" onClick={() => selectView("explore")} aria-label="TendNest home">
          <span className="brand-mark"><House size={18} strokeWidth={2.4} /><Leaf size={10} /></span>
          <span className="brand-name">tend<span>nest</span></span>
        </button>

        <button className="location-select" onClick={() => selectView("address")}>
          <span className="location-icon"><MapPin size={15} /></span>
          <span className="location-copy"><small>Your area</small><strong>{city || "Set your location"}</strong></span>
          <ChevronDown size={15} />
        </button>

        <p className="nav-label">YOUR HOME</p>
        <nav className="side-nav" aria-label="Main navigation">
          <button className={activeView === "explore" ? "nav-item active" : "nav-item"} onClick={() => selectView("explore")}>
            <House size={18} /><span>Explore help</span>
          </button>
          <button className={activeView === "groceries" ? "nav-item active" : "nav-item"} onClick={() => selectView("groceries")}>
            <ShoppingCart size={18} /><span>Groceries</span>
          </button>
          <button className={activeView === "bookings" ? "nav-item active" : "nav-item"} onClick={() => selectView("bookings")}>
            <CalendarDays size={18} /><span>My visits</span>
            {bookings.length > 0 && <span className="nav-count">{bookings.length}</span>}
          </button>
          <button className={activeView === "orders" ? "nav-item active" : "nav-item"} onClick={() => selectView("orders")}>
            <ClipboardList size={18} /><span>My orders</span>
            {groceryOrders.length > 0 && <span className="nav-count">{groceryOrders.length}</span>}
          </button>
          <button className={activeView === "address" ? "nav-item active" : "nav-item"} onClick={() => selectView("address")}>
            <MapPin size={18} /><span>My address</span>
          </button>
        </nav>

        <p className="nav-label nav-label-spaced">A LITTLE MORE</p>
        <nav className="side-nav" aria-label="More">
          <button className={activeView === "how" ? "nav-item active" : "nav-item"} onClick={() => selectView("how")}>
            <Sparkles size={18} /><span>How it works</span>
          </button>
          <button className={activeView === "roadside" ? "nav-item active" : "nav-item"} onClick={() => selectView("roadside")}>
            <Truck size={18} /><span>Roadside help</span>
          </button>
          <button className={activeView === "helpers" ? "nav-item active" : "nav-item"} onClick={() => selectView("helpers")}>
            <UsersRound size={18} /><span>Become a helper</span>
          </button>
          <button className={activeView === "help" ? "nav-item active" : "nav-item"} onClick={() => selectView("help")}>
            <CircleHelp size={18} /><span>Help & safety</span>
          </button>
        </nav>

        <div className="sidebar-spacer" />
        <div className="sidebar-note">
          <span className="note-sun"><Sun size={20} /></span>
          <div><strong>A softer kind of help.</strong><p>Thoughtful visits, made around your day.</p></div>
        </div>
        <div className="profile-row">
          <span className="profile-avatar">T</span>
          <span className="profile-copy"><strong>Welcome home</strong><small>Local preview</small></span>
          <button className="icon-button tiny" aria-label="Profile options" onClick={() => setNotice("Profile settings will be available in a future step.")}>
            <ChevronDown size={15} />
          </button>
        </div>
      </aside>

      <div className="main-column">
        <header className="topbar">
          <button className="mobile-brand" onClick={() => selectView("explore")}>
            <span className="brand-mark"><House size={17} strokeWidth={2.4} /><Leaf size={9} /></span>
            <span className="brand-name">tend<span>nest</span></span>
          </button>
          <button className="mobile-menu-button icon-button" aria-label="Open menu" onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}>
            {isMobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
          <div className="topbar-location"><MapPin size={15} /><span>{city || "Set location"}</span><ChevronDown size={14} /></div>
          <div className="search-box">
            <Search size={17} />
            <input
              aria-label="Search home tasks"
              placeholder={activeView === "groceries" ? "Search groceries" : "Search home tasks"}
              value={searchQuery}
              onChange={(event) => {
                setSearchQuery(event.target.value);
                if (event.target.value && activeView !== "groceries") setActiveView("explore");
              }}
            />
          </div>
          <button className="icon-button notification-button" aria-label="Notifications" onClick={() => setNotice("You’re all caught up.")}>
            <Bell size={18} /><span className="notification-dot" />
          </button>
          <button className="top-avatar" aria-label="Account">T</button>
          {isMobileMenuOpen && (
            <div className="mobile-menu">
              <button onClick={() => selectView("explore")}><House size={17} />Explore help</button>
              <button onClick={() => selectView("groceries")}><ShoppingCart size={17} />Groceries</button>
              <button onClick={() => selectView("bookings")}><CalendarDays size={17} />My visits</button>
              <button onClick={() => selectView("orders")}><ClipboardList size={17} />My orders</button>
              <button onClick={() => selectView("address")}><MapPin size={17} />My address</button>
              <button onClick={() => selectView("how")}><Sparkles size={17} />How it works</button>
              <button onClick={() => selectView("roadside")}><Truck size={17} />Roadside help</button>
              <button onClick={() => selectView("helpers")}><UsersRound size={17} />Become a helper</button>
              <button onClick={() => selectView("help")}><CircleHelp size={17} />Help & safety</button>
            </div>
          )}
        </header>

        <main className="page-content">
          {notice && <div className="toast" role="status"><Check size={16} />{notice}<button onClick={() => setNotice("")} aria-label="Dismiss"><X size={15} /></button></div>}

          {activeView === "explore" && (
            <>
              <section className="hero-panel">
                <div className="hero-copy">
                  <p className="eyebrow"><span className="eyebrow-dot" /> A little help, right on time</p>
                  <h1>Make room for<br /><em>the good stuff.</em></h1>
                  <p className="hero-description">From a fresh kitchen to folded laundry, find thoughtful help for the little things at home.</p>
                  <button className="button-primary hero-button" onClick={() => document.getElementById("services")?.scrollIntoView({ behavior: "smooth" })}>
                    Find your help <ArrowRight size={16} />
                  </button>
                  <div className="hero-proof">
                    <span><BadgeCheck size={15} /> Clear task list</span>
                    <span><ShieldCheck size={15} /> Price before you request</span>
                  </div>
                </div>
                <div className="hero-art">
                  <Image src={photos.home} alt="A light-filled modern living room" fill sizes="(max-width: 540px) 100vw, (max-width: 820px) 55vw, 40vw" preload />
                  <div className="hero-photo-card"><span className="note-check"><Check size={12} /></span><span><strong>Home, refreshed</strong><small>Your way, your pace</small></span></div>
                </div>
              </section>

              <section className="quick-strip" aria-label="Service highlights">
                <div className="quick-item"><span className="quick-icon peach"><Clock3 size={17} /></span><span><strong>Pick your pace</strong><small>Choose a time that works</small></span></div>
                <div className="quick-divider" />
                <div className="quick-item"><span className="quick-icon mint"><ShieldCheck size={17} /></span><span><strong>Know what to expect</strong><small>Every task, clearly listed</small></span></div>
                <div className="quick-divider" />
                <div className="quick-item"><span className="quick-icon lavender"><Heart size={17} /></span><span><strong>Made for real homes</strong><small>Help with everyday things</small></span></div>
              </section>

              <section className="service-section" id="services">
                <div className="section-heading">
                  <div><p className="eyebrow">A HAND WITH THE EVERYDAY</p><h2>What needs doing?</h2></div>
                  <button className="text-button" onClick={() => { setActiveCategory("Everything"); setSearchQuery(""); }}>See all help <ArrowRight size={15} /></button>
                </div>
                <div className="category-row" role="tablist" aria-label="Service categories">
                  {categories.map((category) => (
                    <button
                      key={category}
                      role="tab"
                      aria-selected={activeCategory === category}
                      className={activeCategory === category ? "category-chip selected" : "category-chip"}
                      onClick={() => setActiveCategory(category)}
                    >
                      {category}
                    </button>
                  ))}
                </div>
                {filteredServices.length === 0 ? (
                  <div className="empty-search"><Search size={22} /><strong>No tasks found</strong><p>Try another word or choose a different category.</p></div>
                ) : (
                  <div className="service-grid">
                    {filteredServices.map((service) => {
                      const Icon = service.icon;
                      const quantity = basket[service.id] || 0;
                      return (
                        <article className="service-card" key={service.id}>
                          <div className="service-photo">
                            <Image src={service.image} alt={service.imageAlt} fill sizes="(max-width: 540px) 46vw, (max-width: 1180px) 34vw, 26vw" />
                            <span className="service-icon"><Icon size={20} strokeWidth={1.9} /></span>
                            {service.tag && <span className="service-tag">{service.tag}</span>}
                          </div>
                          <h3>{service.name}</h3>
                          <p className="service-description">{service.description}</p>
                          <div className="service-meta"><span><Clock3 size={13} />{formatDuration(service.duration)}</span><span>From <strong>{formatRupees(service.price)}</strong></span></div>
                          <div className="service-card-action">
                            {quantity === 0 ? (
                              <button className="add-button" onClick={() => changeQuantity(service.id, 1)}><Plus size={15} /> Add to visit</button>
                            ) : (
                              <div className="quantity-control"><button onClick={() => changeQuantity(service.id, -1)} aria-label={"Remove one " + service.name}><Minus size={14} /></button><strong>{quantity}</strong><button onClick={() => changeQuantity(service.id, 1)} aria-label={"Add one " + service.name}><Plus size={14} /></button></div>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>

              <section className="gentle-banner">
                <div className="gentle-icon"><Leaf size={19} /></div>
                <div><strong>A visit that feels like yours.</strong><p>Choose the tasks, timing and details. We’ll make each step clear.</p></div>
                <ArrowUpRight size={18} className="gentle-arrow" />
              </section>
            </>
          )}

          {activeView === "bookings" && (
            <section className="interior-view">
              <div className="interior-heading">
                <div><p className="eyebrow">YOUR HOME, IN GOOD HANDS</p><h1>My visits</h1><p className="interior-subtitle">Requests and upcoming help, all in one place.</p></div>
                <button className="button-primary" onClick={() => selectView("explore")}>Book a visit <ArrowRight size={16} /></button>
              </div>
              {bookings.length === 0 ? (
                <div className="empty-state">
                  <div className="empty-illustration"><CalendarDays size={29} /></div>
                  <h2>Your next little reset starts here.</h2>
                  <p>Once you request a visit, you’ll find the details and payment status here.</p>
                  <button className="button-primary" onClick={() => selectView("explore")}>Explore home help <ArrowRight size={16} /></button>
                </div>
              ) : (
                <div className="booking-list">
                  {bookings.map((booking) => (
                    <article className="booking-card" key={booking.id}>
                      <div className="booking-card-header">
                        <div className="booking-date-badge"><span>{formatDate(booking.date).split(" ")[0]}</span><strong>{formatDate(booking.date).split(" ")[1]}</strong></div>
                        <div className="booking-title"><span className="status-pill pending"><span />Awaiting payment</span><h2>Home visit request</h2><p>{booking.id} · {booking.city}</p></div>
                        <div className="booking-total"><small>Visit total</small><strong>{formatRupees(booking.total)}</strong></div>
                      </div>
                      <div className="booking-details">
                        <span><CalendarDays size={15} />{formatDate(booking.date)} · {formatTime(booking.time)}</span>
                        <span><MapPin size={15} />{booking.address}</span>
                      </div>
                      <div className="booking-tasks">
                        {booking.services.map((service) => <span key={service.id}>{service.name}{service.quantity > 1 ? " × " + service.quantity : ""}</span>)}
                      </div>
                      <div className="booking-footer">
                        <p>Payment connection is the next setup step. This request is not confirmed yet.</p>
                        <button className="remove-booking" onClick={() => removeBooking(booking.id)}><Trash2 size={14} /> Remove request</button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
              <div className="local-storage-note"><ShieldCheck size={15} /><span>These preview requests are saved only in this browser on this device.</span></div>
            </section>
          )}

          {activeView === "groceries" && (
            <section className="interior-view grocery-view">
              <div className="interior-heading">
                <div><p className="eyebrow">FRESH PICKS, CLOSE TO HOME</p><h1>Everyday groceries</h1><p className="interior-subtitle">Fruit, vegetables and pantry basics for {city || "your area"}.</p></div>
                <span className="delivery-badge"><Clock3 size={16} /> Quick delivery preview</span>
              </div>
              <section className="grocery-hero">
                <div className="grocery-hero-copy"><p className="eyebrow">A LITTLE MORE TIME FOR YOU</p><h2>Your everyday list, made easier.</h2><p>Shop a small selection of fresh produce and kitchen staples.</p></div>
                <div className="grocery-hero-art"><Image src={photos.produce} alt="A colourful selection of fresh fruit and vegetables" fill sizes="(max-width: 540px) 100vw, 35vw" /></div>
              </section>
              <div className="section-heading grocery-heading">
                <div><p className="eyebrow">NEIGHBOURHOOD SHOP</p><h2>Pick what you need</h2></div>
                <span className="sample-price-note">Sample prices</span>
              </div>
              <div className="category-row" role="tablist" aria-label="Grocery categories">
                {groceryCategories.map((category) => (
                  <button key={category} role="tab" aria-selected={activeGroceryCategory === category} className={activeGroceryCategory === category ? "category-chip selected" : "category-chip"} onClick={() => setActiveGroceryCategory(category)}>
                    {category}
                  </button>
                ))}
              </div>
              {filteredGroceries.length === 0 ? (
                <div className="empty-search"><Search size={22} /><strong>No groceries found</strong><p>Try another item or category.</p></div>
              ) : (
                <div className="grocery-grid">
                  {filteredGroceries.map((product) => {
                    const quantity = groceryBasket[product.id] || 0;
                    return (
                      <article className="grocery-card" key={product.id}>
                        <div className={"grocery-product-art " + product.tone}>
                          <Image src={product.image} alt={product.name} fill sizes="(max-width: 540px) 44vw, (max-width: 1180px) 26vw, 20vw" />
                        </div>
                        <span className="grocery-category-label">{product.category}</span>
                        <h3>{product.name}</h3>
                        <p>{product.unit}</p>
                        <div className="grocery-card-footer"><strong>{formatRupees(product.price)}</strong>
                          {quantity === 0 ? (
                            <button className="grocery-add" onClick={() => changeGroceryQuantity(product.id, 1)}><Plus size={15} /> Add</button>
                          ) : (
                            <div className="quantity-control"><button onClick={() => changeGroceryQuantity(product.id, -1)} aria-label={"Remove one " + product.name}><Minus size={14} /></button><strong>{quantity}</strong><button onClick={() => changeGroceryQuantity(product.id, 1)} aria-label={"Add one " + product.name}><Plus size={14} /></button></div>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
              <p className="preview-disclaimer">Preview catalogue only. Prices, stock and delivery times will depend on local stores.</p>
            </section>
          )}

          {activeView === "orders" && (
            <section className="interior-view">
              <div className="interior-heading">
                <div><p className="eyebrow">YOUR NEIGHBOURHOOD SHOP</p><h1>My orders</h1><p className="interior-subtitle">Your grocery requests and their current status.</p></div>
                <button className="button-primary" onClick={() => selectView("groceries")}>Shop groceries <ArrowRight size={16} /></button>
              </div>
              {groceryOrders.length === 0 ? (
                <div className="empty-state">
                  <div className="empty-illustration"><ShoppingCart size={29} /></div>
                  <h2>Your grocery list starts here.</h2>
                  <p>Browse the preview catalogue and build a basket of everyday essentials.</p>
                  <button className="button-primary" onClick={() => selectView("groceries")}>Browse groceries <ArrowRight size={16} /></button>
                </div>
              ) : (
                <div className="booking-list">
                  {groceryOrders.map((order) => (
                    <article className="booking-card" key={order.id}>
                      <div className="booking-card-header">
                        <div className="booking-date-badge"><ShoppingCart size={19} /></div>
                        <div className="booking-title"><span className="status-pill pending"><span />Awaiting payment</span><h2>Grocery delivery request</h2><p>{order.id} · {order.city}</p></div>
                        <div className="booking-total"><small>Order total</small><strong>{formatRupees(order.total)}</strong></div>
                      </div>
                      <div className="booking-details"><span><MapPin size={15} />{order.address}</span><span>{order.items.reduce((count, item) => count + item.quantity, 0)} items</span></div>
                      <div className="booking-tasks">{order.items.map((item) => <span key={item.id}>{item.name} × {item.quantity}</span>)}</div>
                      <div className="booking-footer"><p>This preview request is saved on this device only. It has not been sent to a store.</p></div>
                    </article>
                  ))}
                </div>
              )}
              <div className="local-storage-note"><ShieldCheck size={15} /><span>Grocery requests are saved only in this browser on this device.</span></div>
            </section>
          )}

          {activeView === "roadside" && (
            <section className="interior-view roadside-view">
              <div className="interior-heading">
                <div><p className="eyebrow">A HAND WHEN YOU NEED IT</p><h1>Roadside help</h1><p className="interior-subtitle">Find a nearby station or connect with local roadside services.</p></div>
              </div>
              <section className="roadside-hero">
                <div className="roadside-copy">
                  <div className="roadside-icon"><MapPin size={25} /></div>
                  <p className="eyebrow">OUT OF FUEL?</p>
                  <h2>Find a petrol station nearby</h2>
                  <p>Open Maps for directions to nearby petrol pumps. This app does not arrange petrol delivery to personal vehicles.</p>
                  <a className="button-primary" href="https://www.google.com/maps/search/petrol+pump+near+me" target="_blank" rel="noreferrer">Find petrol pumps <ArrowRight size={16} /></a>
                </div>
                <div className="roadside-photo"><Image src={photos.roadside} alt="A person changing a car wheel" fill sizes="(max-width: 540px) 100vw, 35vw" /></div>
              </section>
              <div className="section-heading roadside-heading"><div><p className="eyebrow">COMMON ROAD TROUBLE</p><h2>Find the right kind of help</h2></div></div>
              <div className="roadside-grid">
                <article className="roadside-card"><div className="roadside-card-icon peach"><Truck size={21} /></div><h3>Towing</h3><p>Look for a local towing provider if your vehicle cannot be driven safely.</p><a href="https://www.google.com/maps/search/towing+service+near+me" target="_blank" rel="noreferrer">Find towing <ArrowRight size={15} /></a></article>
                <article className="roadside-card"><div className="roadside-card-icon lavender"><Wrench size={21} /></div><h3>Flat tyre</h3><p>Find nearby puncture repair and tyre assistance.</p><a href="https://www.google.com/maps/search/tyre+puncture+repair+near+me" target="_blank" rel="noreferrer">Find tyre help <ArrowRight size={15} /></a></article>
                <article className="roadside-card"><div className="roadside-card-icon mint"><ClipboardList size={21} /></div><h3>Battery trouble</h3><p>Search for a nearby mechanic or battery jump-start service.</p><a href="https://www.google.com/maps/search/car+battery+jump+start+near+me" target="_blank" rel="noreferrer">Find battery help <ArrowRight size={15} /></a></article>
              </div>
              <p className="preview-disclaimer">Roadside links open a Maps search. Providers are not verified or dispatched through this preview.</p>
            </section>
          )}

          {activeView === "helpers" && (
            <section className="interior-view helper-view">
              <div className="interior-heading">
                <div><p className="eyebrow">LOCAL WORK, BUILT AROUND YOU</p><h1>Become a helper</h1><p className="interior-subtitle">Explore flexible ways to help people nearby.</p></div>
              </div>
              <section className="helper-hero">
                <div className="helper-hero-icon"><UsersRound size={24} /></div>
                <p className="eyebrow">A COMMUNITY MARKETPLACE</p>
                <h2>Bring your skills to your neighbourhood.</h2>
                <p>Choose where you’d like to work, the days you’re available and the hours that suit you.</p>
              </section>
              <section className="availability-card">
                <div className="availability-heading">
                  <div className="availability-icon"><Clock3 size={20} /></div>
                  <div><p className="eyebrow">YOUR WEEK, YOUR CHOICE</p><h2>Set your working hours</h2><p>Choose the days and time range you want to offer.</p></div>
                </div>
                <form className="availability-form" onSubmit={saveHelperAvailability}>
                  <div className="availability-location">
                    <label htmlFor="helper-area"><span>Places you can serve</span></label>
                    <div className="service-area-input"><input id="helper-area" type="text" placeholder="Enter a city, region or country" value={areaDraft} onChange={(event) => setAreaDraft(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); addServiceArea(); } }} /><button type="button" onClick={addServiceArea}><Plus size={15} /> Add area</button></div>
                    {helperAvailability.areas.length > 0 ? (
                      <div className="service-area-chips">{helperAvailability.areas.map((area) => <button type="button" className="service-area-chip" key={area} onClick={() => removeServiceArea(area)} aria-label={"Remove " + area}>{area}<X size={13} /></button>)}</div>
                    ) : <small className="service-area-hint">Add one or more areas. You can change this list at any time.</small>}
                  </div>
                  <fieldset className="day-picker">
                    <legend>Days you can work</legend>
                    <div className="day-chip-row">
                      {workDays.map((day) => (
                        <button key={day} type="button" aria-pressed={helperAvailability.days.includes(day)} className={helperAvailability.days.includes(day) ? "day-chip selected" : "day-chip"} onClick={() => toggleWorkDay(day)}>{day}</button>
                      ))}
                    </div>
                  </fieldset>
                  <div className="availability-times">
                    <label><span>Start time</span><input type="time" value={helperAvailability.start} onChange={(event) => { setHelperAvailability((current) => ({ ...current, start: event.target.value })); setAvailabilitySaved(false); }} required /></label>
                    <span className="availability-time-dash">to</span>
                    <label><span>Finish time</span><input type="time" value={helperAvailability.end} onChange={(event) => { setHelperAvailability((current) => ({ ...current, end: event.target.value })); setAvailabilitySaved(false); }} required /></label>
                    <button className="button-primary availability-save" type="submit">Save my hours <ArrowRight size={15} /></button>
                  </div>
                  <p className="availability-note">{availabilitySaved ? "Saved on this device. Change these hours any time." : "Preview only. These hours stay in this browser and are not sent to customers."}</p>
                </form>
              </section>
              <div className="section-heading roadside-heading"><div><p className="eyebrow">WAYS TO HELP</p><h2>Pick a kind of work</h2></div></div>
              <div className="roadside-grid helper-role-grid">
                <article className="roadside-card"><div className="roadside-card-icon peach"><House size={21} /></div><h3>Home help</h3><p>Offer cooking, cleaning, laundry or everyday home reset services.</p></article>
                <article className="roadside-card"><div className="roadside-card-icon mint"><ShoppingCart size={21} /></div><h3>Grocery runs</h3><p>Pick and deliver listed groceries from nearby participating stores.</p></article>
                <article className="roadside-card"><div className="roadside-card-icon lavender"><Wrench size={21} /></div><h3>Roadside support</h3><p>Connect drivers with verified towing, tyre and battery service partners.</p></article>
              </div>
              <div className="build-status-card helper-status"><span className="status-indicator" /><div><strong>Live helper onboarding is still a future step</strong><p>Your areas and hours are saved only on this device. They do not enroll you or dispatch work. A live marketplace needs identity and safety checks, partner agreements and payout setup. Petrol delivery to personal vehicles is not included.</p></div></div>
            </section>
          )}

          {activeView === "address" && (
            <section className="interior-view">
              <div className="interior-heading">
                <div><p className="eyebrow">YOUR AREA, YOUR WAY</p><h1>Your location</h1><p className="interior-subtitle">Enter a city, region or country.</p></div>
              </div>
              <div className="address-panel">
                <div className="address-panel-icon"><MapPin size={22} /></div>
                <label htmlFor="city-select">City, region or neighbourhood</label>
                <input id="city-select" type="text" autoComplete="address-level2" placeholder="Enter a city, region or country" value={city} onChange={(event) => setCity(event.target.value)} />
                <p>You can enter a location anywhere. Live visits and grocery delivery will depend on local coverage once the service launches.</p>
                <div className="address-preview"><span className="address-pin"><MapPin size={16} /></span><span><strong>{city || "Your location"}</strong><small>{city ? "Preview area · saved on this device" : "Type an area to personalize this preview"}</small></span>{city && <Check size={17} />}</div>
              </div>
            </section>
          )}

          {activeView === "how" && (
            <section className="interior-view">
              <div className="interior-heading"><div><p className="eyebrow">SIMPLE FROM THE START</p><h1>How TendNest works</h1><p className="interior-subtitle">A clear, considered way to get a little help at home.</p></div></div>
              <div className="steps-grid">
                <article className="step-card"><span className="step-number">01</span><div className="step-icon peach"><Search size={20} /></div><h2>Choose your tasks</h2><p>Build a visit with only the help you need. Each task includes a clear description and estimated time.</p></article>
                <article className="step-card"><span className="step-number">02</span><div className="step-icon mint"><CalendarDays size={20} /></div><h2>Pick a time</h2><p>Choose a convenient time and leave the details that help make your visit go smoothly.</p></article>
                <article className="step-card"><span className="step-number">03</span><div className="step-icon lavender"><BadgeCheck size={20} /></div><h2>Review before it’s final</h2><p>You’ll see your request and payment status in My visits. A request is confirmed only after checkout is connected and payment succeeds.</p></article>
              </div>
              <div className="build-status-card"><span className="status-indicator" /><div><strong>Preview stage</strong><p>Payments and live service availability are the next setup steps. No charges can be made from this preview.</p></div></div>
            </section>
          )}

          {activeView === "help" && (
            <section className="interior-view">
              <div className="interior-heading"><div><p className="eyebrow">HERE WHEN YOU NEED US</p><h1>Help & safety</h1><p className="interior-subtitle">A few simple ways to keep every home visit clear and comfortable.</p></div></div>
              <div className="safety-grid">
                <article className="safety-card"><div className="safety-icon mint"><ShieldCheck size={21} /></div><h2>Before a visit</h2><p>Review the task list, timing and address details before sending a request. Add any notes that help the professional prepare.</p></article>
                <article className="safety-card"><div className="safety-icon peach"><CircleHelp size={21} /></div><h2>Need support?</h2><p>Support tools will appear here as the live service launches. For now, this preview does not dispatch workers or collect payments.</p></article>
                <article className="safety-card"><div className="safety-icon lavender"><Heart size={21} /></div><h2>Comfort comes first</h2><p>Keep valuable items secure and share only the information needed to coordinate your visit.</p></article>
              </div>
            </section>
          )}

        </main>
      </div>

      <aside className="visit-panel">
        {activeView === "groceries" ? (
          <>
            <div className="visit-panel-heading">
              <div><p className="eyebrow">YOUR BASKET</p><h2>Good things, coming up.</h2></div>
              {groceryItemCount > 0 && <span className="item-count">{groceryItemCount}</span>}
            </div>
            {groceryItemCount === 0 ? (
              <div className="empty-basket">
                <div className="grocery-empty-art" aria-hidden="true"><ShoppingCart size={30} /></div>
                <h3>Start with a fresh pick.</h3>
                <p>Add everyday essentials to build a grocery basket.</p>
                <button className="panel-link" onClick={() => selectView("groceries")}>Browse groceries <ArrowRight size={14} /></button>
              </div>
            ) : (
              <>
                <div className="visit-item-list">
                  {groceryBasketItems.map((item) => (
                    <div className="visit-line" key={item.id}>
                      <span className="grocery-side-thumb" aria-hidden="true"><Image src={item.image} alt="" fill sizes="48px" /></span>
                      <span className="visit-line-copy"><strong>{item.name}</strong><small>{item.unit} · {formatRupees(item.price)}</small></span>
                      <div className="mini-quantity">
                        <button onClick={() => changeGroceryQuantity(item.id, -1)} aria-label={"Remove one " + item.name}><Minus size={12} /></button>
                        <span>{item.quantity}</span>
                        <button onClick={() => changeGroceryQuantity(item.id, 1)} aria-label={"Add one " + item.name}><Plus size={12} /></button>
                      </div>
                    </div>
                  ))}
                </div>
                <button className="add-more-button" onClick={() => selectView("groceries")}><Plus size={14} /> Add more groceries</button>
                <div className="cost-breakdown">
                  <div><span>Items</span><span>{formatRupees(grocerySubtotal)}</span></div>
                  <div><span>Delivery fee</span><span>{formatRupees(groceryDeliveryFee)}</span></div>
                  <div className="total-row"><strong>Estimated total</strong><strong>{formatRupees(groceryTotal)}</strong></div>
                  <small>Prices and availability are preview estimates.</small>
                </div>
                <button className="button-primary full-button" onClick={openGroceryCheckout}>Review delivery details <ArrowRight size={16} /></button>
                <p className="panel-footnote"><ShieldCheck size={14} /> No payment or store order in preview.</p>
              </>
            )}
          </>
        ) : (
          <>
            <div className="visit-panel-heading">
              <div><p className="eyebrow">YOUR VISIT</p><h2>Little list, big relief.</h2></div>
              {itemCount > 0 && <span className="item-count">{itemCount}</span>}
            </div>
            {itemCount === 0 ? (
              <div className="empty-basket">
                <div className="basket-art"><span className="basket-sun" /><div className="basket-pot"><Leaf size={27} /></div><div className="basket-line line-a" /><div className="basket-line line-b" /></div>
                <h3>Start with one small thing.</h3>
                <p>Add a task and we’ll shape a visit around it.</p>
                <button className="panel-link" onClick={() => selectView("explore")}>Browse home help <ArrowRight size={14} /></button>
              </div>
            ) : (
              <>
                <div className="visit-item-list">
                  {basketItems.map((item) => {
                    const Icon = item.icon;
                    return (
                      <div className="visit-line" key={item.id}>
                        <span className={"visit-line-icon " + item.tone}><Icon size={16} /></span>
                        <span className="visit-line-copy"><strong>{item.name}</strong><small>{formatDuration(item.duration)} · {formatRupees(item.price)}</small></span>
                        <div className="mini-quantity">
                          <button onClick={() => changeQuantity(item.id, -1)} aria-label={"Remove one " + item.name}><Minus size={12} /></button>
                          <span>{item.quantity}</span>
                          <button onClick={() => changeQuantity(item.id, 1)} aria-label={"Add one " + item.name}><Plus size={12} /></button>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <button className="add-more-button" onClick={() => selectView("explore")}><Plus size={14} /> Add another task</button>
                <div className="visit-time-row"><span><Clock3 size={15} />Estimated visit</span><strong>{formatDuration(visitDuration)}</strong></div>
                <div className="cost-breakdown">
                  <div><span>Tasks</span><span>{formatRupees(subtotal)}</span></div>
                  <div><span>Care fee</span><span>{formatRupees(careFee)}</span></div>
                  <div className="total-row"><strong>Estimated total</strong><strong>{formatRupees(total)}</strong></div>
                  <small>Final charges are reviewed before payment.</small>
                </div>
                <button className="button-primary full-button" onClick={openBooking}>Choose a time <ArrowRight size={16} /></button>
                <p className="panel-footnote"><ShieldCheck size={14} /> No payment is taken in this preview.</p>
              </>
            )}
          </>
        )}
        <div className="panel-bottom-tip">
          <div className="tip-plant"><Leaf size={18} /></div>
          <div><strong>A small note</strong><p>Every home is different. Add a note when you request your visit.</p></div>
        </div>
      </aside>

      {activeView === "groceries" && groceryItemCount > 0 ? (
        <div className="mobile-visit-bar">
          <div><strong>{groceryItemCount} {groceryItemCount === 1 ? "item" : "items"}</strong><small>{formatRupees(groceryTotal)} · includes delivery</small></div>
          <button onClick={openGroceryCheckout}>Review order <ArrowRight size={15} /></button>
        </div>
      ) : itemCount > 0 && activeView !== "groceries" ? (
        <div className="mobile-visit-bar">
          <div><strong>{itemCount} {itemCount === 1 ? "task" : "tasks"}</strong><small>{formatRupees(total)} · {formatDuration(visitDuration)}</small></div>
          <button onClick={openBooking}>Choose a time <ArrowRight size={15} /></button>
        </div>
      ) : null}

      {isBookingOpen && (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setIsBookingOpen(false); }}>
          <section className="booking-modal" role="dialog" aria-modal="true" aria-labelledby="booking-title">
            <div className="modal-header">
              <div><p className="eyebrow">A VISIT, YOUR WAY</p><h2 id="booking-title">Set the details</h2><p>We’ll keep everything together here.</p></div>
              <button className="icon-button" autoFocus onClick={() => setIsBookingOpen(false)} aria-label="Close booking form"><X size={19} /></button>
            </div>
            <form onSubmit={saveBooking}>
              <fieldset className="mode-fieldset">
                <legend>When would you like a hand?</legend>
                <div className="mode-toggle">
                  <button type="button" className={bookingMode === "Soon" ? "mode-option selected" : "mode-option"} onClick={() => setBookingMode("Soon")}><Sparkles size={16} /><span><strong>Soon</strong><small>Next available</small></span></button>
                  <button type="button" className={bookingMode === "Scheduled" ? "mode-option selected" : "mode-option"} onClick={() => setBookingMode("Scheduled")}><CalendarDays size={16} /><span><strong>Schedule</strong><small>Pick a time</small></span></button>
                </div>
              </fieldset>
              <div className="form-row">
                <label className="form-field"><span>{bookingMode === "Soon" ? "Preferred day" : "Visit date"}</span><input type="date" min={isReady ? getTomorrow() : undefined} value={visitDate} onChange={(event) => setVisitDate(event.target.value)} required /></label>
                <label className="form-field"><span>Your preferred start time</span><input type="time" step="900" value={time} onChange={(event) => setTime(event.target.value)} required /></label>
              </div>
              <label className="form-field"><span>City, region or neighbourhood</span><input type="text" placeholder="Enter a city, region or country" value={city} onChange={(event) => setCity(event.target.value)} required minLength={2} /></label>
              <label className="form-field"><span>Home address</span><input type="text" placeholder="Flat, building, street and landmark" value={address} onChange={(event) => setAddress(event.target.value)} required minLength={8} /></label>
              <label className="form-field"><span>Contact number</span><input type="tel" placeholder="Your phone number" value={phone} onChange={(event) => setPhone(event.target.value)} required minLength={8} /></label>
              <div className="modal-summary">
                <div><span>{itemCount} {itemCount === 1 ? "task" : "tasks"} · {formatDuration(visitDuration)}</span><strong>{formatRupees(total)}</strong></div>
                <p><ShieldCheck size={14} />Saved only in this browser for now. Payment setup comes next.</p>
              </div>
              <button className="button-primary full-button modal-submit" type="submit">Save visit request <ArrowRight size={16} /></button>
              <p className="modal-terms">This preview request is not confirmed until payment and live availability are connected.</p>
            </form>
          </section>
        </div>
      )}

      {isGroceryCheckoutOpen && (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setIsGroceryCheckoutOpen(false); }}>
          <section className="booking-modal" role="dialog" aria-modal="true" aria-labelledby="grocery-checkout-title">
            <div className="modal-header">
              <div><p className="eyebrow">GROCERY BASKET</p><h2 id="grocery-checkout-title">Delivery details</h2><p>Choose where your preview order would go.</p></div>
              <button className="icon-button" autoFocus onClick={() => setIsGroceryCheckoutOpen(false)} aria-label="Close delivery form"><X size={19} /></button>
            </div>
            <form onSubmit={saveGroceryOrder}>
              <label className="form-field"><span>City, region or neighbourhood</span><input type="text" placeholder="Enter a city, region or country" value={city} onChange={(event) => setCity(event.target.value)} required minLength={2} /></label>
              <label className="form-field"><span>Delivery address</span><input type="text" placeholder="Flat, building, street and landmark" value={address} onChange={(event) => setAddress(event.target.value)} required minLength={8} /></label>
              <label className="form-field"><span>Contact number</span><input type="tel" placeholder="Your phone number" value={phone} onChange={(event) => setPhone(event.target.value)} required minLength={8} /></label>
              <div className="modal-summary">
                <div><span>{groceryItemCount} {groceryItemCount === 1 ? "item" : "items"} · delivery {formatRupees(groceryDeliveryFee)}</span><strong>{formatRupees(groceryTotal)}</strong></div>
                <p><ShieldCheck size={14} />Saved only in this browser. No store receives this order.</p>
              </div>
              <button className="button-primary full-button modal-submit" type="submit">Save grocery request <ArrowRight size={16} /></button>
              <p className="modal-terms">This preview does not confirm stock, dispatch a shopper, or take payment.</p>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
