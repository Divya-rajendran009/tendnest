"use client";

import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Bell,
  BookOpen,
  CalendarCheck,
  CalendarClock,
  Car,
  ChevronRight,
  CircleHelp,
  ClipboardList,
  HandHelping,
  HeartHandshake,
  House,
  KeyRound,
  LogOut,
  MapPin,
  Minus,
  Plus,
  Radar,
  Search,
  ShieldAlert,
  ShieldCheck,
  ShoppingBasket,
  Truck,
  UserRound,
  Wrench,
  X,
  Zap,
  type LucideIcon,
} from "lucide-react";
import Image from "next/image";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { API_URL, errorMessage, type ApiService, type AppNotification, type CustomerJob, type HelpCategory, type JobSummary } from "@/app/lib/api";
import {
  GROCERY_CATEGORIES,
  MAX_SCHEDULE_DAYS,
  MIN_SCHEDULE_LEAD_MINUTES,
  SERVICE_CATEGORIES,
  formatDuration,
  formatRupees,
  groceryProducts,
  groupSlots,
  services,
  timeSlots,
  upcomingDays,
} from "@/app/lib/catalogue";
import { isOpenStatus, maskPhone } from "@/app/lib/format";
import AdminPanel from "./admin-panel";
import { useApp } from "./app-context";
import { DeleteAccountDialog } from "./delete-account-dialog";
import AppProvider from "./app-provider";
import HelpNearby from "./help-nearby";
import HelperDashboard from "./helper-dashboard";
import HomeView from "./home-view";
import JobDetail from "./job-detail";
import LocationPicker from "./location-picker";
import MyRequests from "./my-requests";
import NotificationsView, { HELPER_NOTIFICATION_TYPES } from "./notifications-view";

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

type View =
  | "explore"
  | "book"
  | "help-nearby"
  | "requests"
  | "account"
  | "job"
  | "groceries"
  | "orders"
  | "address"
  | "how"
  | "roadside"
  | "helpers"
  | "help"
  | "admin"
  | "notifications";

/** The four places in the bottom menu. Every other screen has a back button. */
const TABS: View[] = ["explore", "help-nearby", "requests", "account"];

const groceryOrderStorageKey = "tendnest-grocery-orders-v1";
const groceryCityStorageKey = "tendnest-location-v1";
// The API accepts at most 5 of one service in a visit.
const MAX_QUANTITY = 5;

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

export default function BookingApp() {
  return (
    <AppProvider>
      <AppShell />
    </AppProvider>
  );
}

function AppShell() {
  const { ready, token, user, config, connection, retryConnection, location, call, subscribe, openLogin, logout, unreadCount, toast, setBackHandler } = useApp();
  const [activeView, setActiveView] = useState<View>("explore");
  const [backView, setBackView] = useState<View>("explore");
  const [jobContext, setJobContext] = useState<{ id: string; from: View } | null>(null);
  const [helpCategory, setHelpCategory] = useState<HelpCategory>("errand");
  const [activeCategory, setActiveCategory] = useState("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [basket, setBasket] = useState<Record<string, number>>({});
  const [groceryBasket, setGroceryBasket] = useState<Record<string, number>>({});
  const [groceryOrders, setGroceryOrders] = useState<GroceryOrder[]>([]);
  const [apiServices, setApiServices] = useState<ApiService[] | null>(null);
  const [openRequestCount, setOpenRequestCount] = useState(0);
  const [isBookingOpen, setIsBookingOpen] = useState(false);
  const [isDeleteAccountOpen, setIsDeleteAccountOpen] = useState(false);
  const [isGroceryCheckoutOpen, setIsGroceryCheckoutOpen] = useState(false);
  const [bookingMode, setBookingMode] = useState<"Soon" | "Scheduled">("Soon");
  const [city, setCity] = useState("");
  const [activeGroceryCategory, setActiveGroceryCategory] = useState("All");
  const [address, setAddress] = useState("");
  const [groceryAddress, setGroceryAddress] = useState("");
  const [phone, setPhone] = useState("");
  const [notes, setNotes] = useState("");
  const [visitDate, setVisitDate] = useState("");
  const [time, setTime] = useState("");
  const [now, setNow] = useState<Date | null>(null);
  const [bookingBusy, setBookingBusy] = useState(false);
  const [bookingError, setBookingError] = useState("");

  // Every new screen starts at the top. Runs after the screen renders, so a long page swapped for a short one can't leave the view stranded halfway down.
  const jobId = jobContext?.id;
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [activeView, jobId]);

  useEffect(() => {
    try {
      const savedGroceryOrders = localStorage.getItem(groceryOrderStorageKey);
      if (savedGroceryOrders) {
        const parsedOrders: unknown = JSON.parse(savedGroceryOrders);
        if (Array.isArray(parsedOrders)) setGroceryOrders(parsedOrders.filter(isGroceryOrder));
      }
      const savedCity = localStorage.getItem(groceryCityStorageKey);
      if (savedCity) setCity(savedCity);
    } catch {
      setGroceryOrders([]);
    }
  }, []);

  useEffect(() => {
    if (!ready) return;
    try {
      if (city.trim()) localStorage.setItem(groceryCityStorageKey, city.trim());
      else localStorage.removeItem(groceryCityStorageKey);
    } catch {
      // Not saved; the grocery form still works for this visit.
    }
  }, [city, ready]);

  // The clock for the day and time chips. Only ticks while the booking screen is open.
  useEffect(() => {
    if (activeView !== "book") return;
    setNow(new Date());
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, [activeView]);

  // Keep the chosen day and time valid: start on the first day with a free slot, and drop a time that has passed.
  useEffect(() => {
    if (bookingMode !== "Scheduled" || !now) return;
    const days = upcomingDays(now);
    let day = visitDate;
    if (!days.some((option) => option.value === day)) {
      day = days.find((option) => timeSlots(option.value, now).some((slot) => slot.open))?.value ?? days[0].value;
      setVisitDate(day);
    }
    const slots = timeSlots(day, now);
    if (!slots.some((slot) => slot.value === time && slot.open)) setTime(slots.find((slot) => slot.open)?.value ?? "");
  }, [bookingMode, now, visitDate, time]);

  // Live prices and descriptions.
  useEffect(() => {
    if (connection !== "online") return;
    let cancelled = false;
    call<{ items: ApiService[] }>("/services")
      .then((result) => {
        if (!cancelled) setApiServices(result.items);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [connection, call]);

  // How many of my requests are still open (for the menu badge).
  const loadRequestCount = useCallback(async () => {
    try {
      const result = await call<{ items: JobSummary[] }>("/jobs?as=customer");
      setOpenRequestCount(result.items.filter((job) => isOpenStatus(job.status)).length);
    } catch {
      // Keep the last count.
    }
  }, [call]);

  // Refreshed on every screen change too, so a request the person just cancelled or paid for is counted right.
  const userId = user?.id ?? null;
  useEffect(() => {
    if (!token || !userId) {
      setOpenRequestCount(0);
      return;
    }
    void loadRequestCount();
  }, [token, userId, loadRequestCount, activeView]);

  useEffect(
    () =>
      subscribe((event) => {
        if (event.type !== "helper_location" && event.type !== "job_available") void loadRequestCount();
      }),
    [subscribe, loadRequestCount],
  );

  // The public page for deleting an account links here: /#delete-account.
  useEffect(() => {
    if (!ready) return;
    function openFromLink() {
      if (window.location.hash !== "#delete-account") return;
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
      setActiveView("account");
      if (token) setIsDeleteAccountOpen(true);
      else openLogin(() => setIsDeleteAccountOpen(true));
    }
    openFromLink();
    window.addEventListener("hashchange", openFromLink);
    return () => window.removeEventListener("hashchange", openFromLink);
  }, [ready, token, openLogin]);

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

  // Android's back button (app only): close what's open, then leave a deeper screen, then go Home; on Home the app closes.
  // Re-registered after every render so it always sees the current screen.
  useEffect(() => {
    setBackHandler(() => {
      if (isDeleteAccountOpen) {
        setIsDeleteAccountOpen(false);
        return true;
      }
      if (isBookingOpen) {
        if (!bookingBusy) setIsBookingOpen(false);
        return true;
      }
      if (isGroceryCheckoutOpen) {
        setIsGroceryCheckoutOpen(false);
        return true;
      }
      if (activeView === "job" && jobContext) {
        setActiveView(jobContext.from);
        return true;
      }
      if (!TABS.includes(activeView)) {
        setActiveView(backView);
        return true;
      }
      if (activeView !== "explore") {
        setActiveView("explore");
        return true;
      }
      return false;
    });
  });
  useEffect(() => () => setBackHandler(null), [setBackHandler]);

  // The catalogue: our pictures, with the API's names, times and prices. Services the API no longer offers are hidden.
  const catalogue = useMemo(() => {
    if (!apiServices) return services;
    const byId = new Map(apiServices.map((service) => [service.id, service]));
    return services.flatMap((service) => {
      const live = byId.get(service.id);
      return live ? [{ ...service, name: live.name, description: live.description, duration: live.durationMin, price: live.price / 100 }] : [];
    });
  }, [apiServices]);

  const basketItems = useMemo(
    () => catalogue.filter((service) => basket[service.id]).map((service) => ({ ...service, quantity: basket[service.id] })),
    [basket, catalogue],
  );

  const itemCount = basketItems.reduce((count, item) => count + item.quantity, 0);
  const subtotal = basketItems.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const visitDuration = basketItems.reduce((sum, item) => sum + item.duration * item.quantity, 0);
  const careFee = itemCount > 0 ? (config ? config.fees.bookingCareFee / 100 : 25) : 0;
  const total = subtotal + careFee;
  const fromPrice = catalogue.length > 0 ? Math.min(...catalogue.map((service) => service.price)) : null;

  const groceryBasketItems = useMemo(
    () => groceryProducts.filter((product) => groceryBasket[product.id]).map((product) => ({ ...product, quantity: groceryBasket[product.id] })),
    [groceryBasket],
  );
  const groceryItemCount = groceryBasketItems.reduce((count, item) => count + item.quantity, 0);
  const grocerySubtotal = groceryBasketItems.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const groceryDeliveryFee = groceryItemCount > 0 ? 25 : 0;
  const groceryTotal = grocerySubtotal + groceryDeliveryFee;
  const filteredGroceries = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();
    return groceryProducts.filter((product) => {
      const inCategory = activeGroceryCategory === "All" || product.category === activeGroceryCategory;
      const matchesQuery = !normalizedQuery || product.name.toLowerCase().includes(normalizedQuery) || product.category.toLowerCase().includes(normalizedQuery);
      return inCategory && matchesQuery;
    });
  }, [activeGroceryCategory, searchQuery]);

  const filteredServices = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();
    return catalogue.filter((service) => {
      const inCategory = activeCategory === "All" || service.category === activeCategory;
      const matchesQuery = !normalizedQuery || service.name.toLowerCase().includes(normalizedQuery) || service.description.toLowerCase().includes(normalizedQuery);
      return inCategory && matchesQuery;
    });
  }, [activeCategory, searchQuery, catalogue]);

  const days = useMemo(() => (now ? upcomingDays(now) : []), [now]);
  const slots = useMemo(() => (now && visitDate ? timeSlots(visitDate, now) : []), [now, visitDate]);
  const slotGroups = useMemo(() => groupSlots(slots), [slots]);
  const chosenDay = days.find((day) => day.value === visitDate);
  const chosenSlot = slots.find((slot) => slot.value === time);
  const whenLabel =
    bookingMode === "Soon" ? "As soon as possible" : chosenDay && chosenSlot ? chosenDay.label + ", " + chosenDay.sub + " at " + chosenSlot.label : "";

  function changeQuantity(id: string, difference: number) {
    if (difference > 0 && (basket[id] || 0) >= MAX_QUANTITY) {
      toast("You can add up to " + MAX_QUANTITY + " of one task in a visit.", "info");
      return;
    }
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

  function saveGroceryOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (groceryItemCount === 0 || !ready) return;
    const order: GroceryOrder = {
      id: "TG-" + Math.random().toString(36).slice(2, 8).toUpperCase(),
      createdAt: new Date().toISOString(),
      city,
      address: groceryAddress.trim(),
      phone: phone.trim(),
      items: groceryBasketItems.map(({ id, name, unit, price, quantity }) => ({ id, name, unit, price, quantity })),
      total: groceryTotal,
      status: "Awaiting payment",
    };
    const nextOrders = [order, ...groceryOrders];
    try {
      localStorage.setItem(groceryOrderStorageKey, JSON.stringify(nextOrders));
    } catch {
      toast("Your browser could not save this order request. Please try again.", "error");
      return;
    }
    setGroceryOrders(nextOrders);
    setGroceryBasket({});
    setIsGroceryCheckoutOpen(false);
    selectView("orders");
    toast("Grocery order request saved on this device.");
  }

  function selectView(view: View) {
    // Remember which bottom-menu place a deeper screen was opened from, for its back button.
    if (!TABS.includes(view) && TABS.includes(activeView)) setBackView(activeView);
    setActiveView(view);
  }

  function goBack() {
    setActiveView(backView);
  }

  function signOut() {
    // Screens such as a job or the admin page belong to the account that is leaving.
    setActiveView("explore");
    setJobContext(null);
    void logout();
  }

  function accountDeleted() {
    setIsDeleteAccountOpen(false);
    setActiveView("explore");
    setJobContext(null);
    // Grocery orders in this preview live only on this device; they go with the account.
    setGroceryOrders([]);
    try {
      localStorage.removeItem(groceryOrderStorageKey);
    } catch {
      // Nothing saved, or storage is unavailable.
    }
  }

  function openJob(id: string, from: View) {
    setJobContext({ id, from });
    selectView("job");
  }

  function askForHelp(category: HelpCategory = "errand") {
    setHelpCategory(category);
    selectView("help-nearby");
  }

  function startBooking(mode: "Soon" | "Scheduled", category?: string) {
    setBookingMode(mode);
    setActiveCategory(category ?? "All");
    setSearchQuery("");
    selectView("book");
  }

  function openNotification(notification: AppNotification) {
    const id = typeof notification.data?.jobId === "string" ? notification.data.jobId : null;
    if (notification.type === "job_available" || notification.type === "helper_verified") selectView("helpers");
    else if (id) openJob(id, "notifications");
    else selectView(HELPER_NOTIFICATION_TYPES.includes(notification.type) ? "helpers" : "requests");
  }

  function openBooking() {
    if (itemCount === 0) {
      toast("Choose a task to build your visit.", "info");
      return;
    }
    if (bookingMode === "Scheduled" && (!visitDate || !time)) {
      toast("Pick a day and a start time.", "info");
      return;
    }
    setBookingError("");
    setIsBookingOpen(true);
  }

  /** `afterLogin` is set when this runs again right after the person logs in. */
  async function submitBooking(event?: FormEvent<HTMLFormElement>, afterLogin = false) {
    event?.preventDefault();
    if (bookingBusy || itemCount === 0) return;
    setBookingError("");
    if (!location) {
      setBookingError("Set your location first, so we can find a helper near you.");
      return;
    }
    if (!location.zoneSlug) {
      setBookingError("We're not in your area yet, so we can't send a helper there.");
      return;
    }
    if (address.trim().length < 8) {
      setBookingError("Add your flat, building and street.");
      return;
    }
    let scheduledFor: string | undefined;
    if (bookingMode === "Scheduled") {
      const when = new Date(visitDate + "T" + time);
      const lead = when.getTime() - Date.now();
      if (Number.isNaN(lead)) {
        setBookingError("Choose a day and time for your visit.");
        return;
      }
      if (lead < MIN_SCHEDULE_LEAD_MINUTES * 60_000) {
        setBookingError("That time is too soon now. Pick a time at least 1 hour from now, or choose Now.");
        return;
      }
      if (lead > MAX_SCHEDULE_DAYS * 86_400_000) {
        setBookingError("You can book up to 14 days ahead.");
        return;
      }
      scheduledFor = when.toISOString();
    }
    if (!token && !afterLogin) {
      openLogin(() => void submitBooking(undefined, true));
      return;
    }
    setBookingBusy(true);
    try {
      const job = await call<CustomerJob>("/bookings", {
        body: {
          items: basketItems.map((item) => ({ serviceId: item.id, quantity: item.quantity })),
          when: bookingMode === "Soon" ? "now" : "scheduled",
          ...(scheduledFor ? { scheduledFor } : {}),
          address: address.trim(),
          lat: location.lat,
          lng: location.lng,
          ...(notes.trim() ? { notes: notes.trim() } : {}),
        },
      });
      setBasket({});
      setNotes("");
      setIsBookingOpen(false);
      void loadRequestCount();
      toast("Visit requested. Pay to confirm it.");
      setBackView("requests");
      setJobContext({ id: job.id, from: "requests" });
      setActiveView("job");
    } catch (caught) {
      setBookingError(errorMessage(caught));
    } finally {
      setBookingBusy(false);
    }
  }

  const helperStatus = user?.helper?.status ?? null;
  const helperNavLabel = helperStatus === "verified" ? "Helper mode" : "Become a helper";
  const helperStatusText =
    helperStatus === "verified" ? "Verified" : helperStatus === "pending" ? "Under review" : helperStatus === "suspended" ? "Paused" : "";
  const displayName = user ? user.name || maskPhone(user.phone) : "";
  const initial = user?.name ? user.name.slice(0, 1).toUpperCase() : "";
  const locationLabel = location ? (location.zoneName ?? "Outside our areas") : "Set your location";
  const locationHint = location
    ? location.zoneName
      ? location.precise ? "Using your current location" : "Approximate, city centre"
      : "We're not in this area yet"
    : "So we can find helpers near you";

  // Which bottom-menu place to light up.
  const activeTab: View = TABS.includes(activeView)
    ? activeView
    : activeView === "book"
      ? "explore"
      : activeView === "job"
        ? jobContext?.from === "requests" || !jobContext
          ? "requests"
          : TABS.includes(backView) ? backView : "account"
        : backView;

  const errorBanner = (
    <>
      {connection === "error" && (
        <div className="app-banner error" role="alert">
          <ShieldAlert size={16} />
          <span>
            We can&apos;t reach TendNest right now, so booking and live updates are paused.
            {process.env.NODE_ENV !== "production" && <> (No API at {API_URL}. Start it with <code>npm run dev</code> in the <code>server</code> folder.)</>}
          </span>
          <button className="text-button" onClick={retryConnection}>Try again</button>
        </div>
      )}
    </>
  );
  // The test-mode note shows on the home screen only; job and login screens carry their own reminders.
  const homeBanners = (
    <>
      {errorBanner}
      {config?.testMode && (
        <div className="app-banner test">
          <KeyRound size={14} />
          <span><strong>Test mode:</strong> login codes show on screen and payments are simulated.</span>
        </div>
      )}
    </>
  );

  const showBack = !TABS.includes(activeView) && activeView !== "job";
  const showNav = activeView !== "book";

  return (
    <div className={"app" + (activeView === "explore" ? " on-home" : "") + (showNav ? "" : " no-nav")}>
      {activeView === "explore" ? (
        <HomeView
          locationLabel={locationLabel}
          locationHint={locationHint}
          unreadCount={unreadCount}
          fromPrice={fromPrice}
          helperShare={config?.fees.helperSharePercent ?? 80}
          helperIsVerified={helperStatus === "verified"}
          banners={homeBanners}
          onLocation={() => selectView("address")}
          onNotifications={() => selectView("notifications")}
          onBook={startBooking}
          onAskHelp={askForHelp}
          onHelper={() => selectView("helpers")}
          onSafety={() => selectView("help")}
        />
      ) : (
        <main className={"page page-" + activeView}>
          {showBack && (
            <div className="page-bar">
              <button className="round-button" onClick={goBack} aria-label="Back"><ArrowLeft size={19} /></button>
            </div>
          )}
          {errorBanner}

          {activeView === "book" && (
            <section className="book-view">
              <h1 className="page-title">Book a visit</h1>

              <div className="when-options" role="radiogroup" aria-label="When would you like a hand?">
                <button role="radio" aria-checked={bookingMode === "Soon"} className={bookingMode === "Soon" ? "when-option selected" : "when-option"} onClick={() => setBookingMode("Soon")}>
                  <span className="now-pill"><Zap size={12} strokeWidth={2.6} /> Now</span>
                  <strong>As soon as possible</strong>
                  <small>The next free helper nearby</small>
                </button>
                <button role="radio" aria-checked={bookingMode === "Scheduled"} className={bookingMode === "Scheduled" ? "when-option selected" : "when-option"} onClick={() => setBookingMode("Scheduled")}>
                  <span className="when-icon"><CalendarClock size={16} /></span>
                  <strong>Schedule</strong>
                  <small>Up to {MAX_SCHEDULE_DAYS} days ahead</small>
                </button>
              </div>

              {bookingMode === "Scheduled" && now && (
                <div className="slot-picker">
                  <p className="field-label">Day</p>
                  <div className="chip-row">
                    {days.map((day) => (
                      <button key={day.value} className={visitDate === day.value ? "date-chip selected" : "date-chip"} onClick={() => setVisitDate(day.value)} aria-pressed={visitDate === day.value}>
                        <strong>{day.label}</strong>
                        <small>{day.sub}</small>
                      </button>
                    ))}
                  </div>
                  {slotGroups.length > 0 ? (
                    slotGroups.map((group) => (
                      <div key={group.name}>
                        <p className="field-label">{group.name}</p>
                        <div className="time-grid">
                          {group.slots.map((slot) => (
                            <button key={slot.value} className={time === slot.value ? "time-chip selected" : "time-chip"} onClick={() => setTime(slot.value)} aria-pressed={time === slot.value}>
                              {slot.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    ))
                  ) : (
                    <p className="muted-note">No start times left on this day. Pick another day.</p>
                  )}
                </div>
              )}

              <h2 className="section-title">What needs doing?</h2>
              <label className="search-field">
                <Search size={17} />
                <input aria-label="Search tasks" placeholder="Search tasks" value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} />
              </label>
              <div className="chip-row" role="tablist" aria-label="Task categories">
                {SERVICE_CATEGORIES.map((category) => (
                  <button key={category} role="tab" aria-selected={activeCategory === category} className={activeCategory === category ? "category-chip selected" : "category-chip"} onClick={() => setActiveCategory(category)}>
                    {category}
                  </button>
                ))}
              </div>

              {filteredServices.length === 0 ? (
                <div className="empty-search"><Search size={22} /><strong>No tasks found</strong><p>Try another word or a different category.</p></div>
              ) : (
                <div className="task-grid">
                  {filteredServices.map((service) => {
                    const Icon = service.icon;
                    const quantity = basket[service.id] || 0;
                    return (
                      <div className={quantity > 0 ? "task-tile selected" : "task-tile"} key={service.id}>
                        <button className="task-tile-main" onClick={() => quantity === 0 && changeQuantity(service.id, 1)} aria-pressed={quantity > 0} aria-label={quantity > 0 ? service.name + ", added" : "Add " + service.name}>
                          <span className="task-icon"><Icon size={18} /></span>
                          <strong>{service.name}</strong>
                          <small>{service.description}</small>
                          <span className="task-meta"><span>{formatDuration(service.duration)}</span><strong>{formatRupees(service.price)}</strong></span>
                        </button>
                        {quantity > 0 ? (
                          <div className="stepper">
                            <button onClick={() => changeQuantity(service.id, -1)} aria-label={"Remove one " + service.name}><Minus size={15} /></button>
                            <strong aria-live="polite">{quantity}</strong>
                            <button onClick={() => changeQuantity(service.id, 1)} aria-label={"Add one " + service.name}><Plus size={15} /></button>
                          </div>
                        ) : (
                          <span className="task-add" aria-hidden="true"><Plus size={16} /></span>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {activeView === "help-nearby" && (
            <HelpNearby key={helpCategory} initialCategory={helpCategory} onCreated={(id) => openJob(id, "requests")} />
          )}

          {activeView === "requests" && (
            <MyRequests onOpenJob={(id) => openJob(id, "requests")} onBook={() => startBooking("Soon")} onAskHelp={() => askForHelp()} />
          )}

          {activeView === "job" && jobContext && (
            <JobDetail
              key={jobContext.id}
              jobId={jobContext.id}
              onBack={() => setActiveView(jobContext.from)}
              backLabel={jobContext.from === "helpers" ? "Helper mode" : jobContext.from === "notifications" ? "Notifications" : "My requests"}
              onAskAgain={() => askForHelp()}
            />
          )}

          {activeView === "account" && (
            <section className="account-view">
              <div className="account-head">
                <span className="account-avatar">{initial || <UserRound size={24} />}</span>
                <div>
                  <h1>{user ? displayName : "Welcome to TendNest"}</h1>
                  <p>{user ? maskPhone(user.phone) + (helperStatus === "verified" ? " · Helper" : "") : "Log in to book, ask for help and follow it live."}</p>
                </div>
              </div>
              {!user && <button className="button-primary full-button" onClick={() => openLogin()}>Log in with your phone</button>}

              <MenuGroup label="Your home">
                <MenuRow icon={MapPin} label="My location" value={location?.zoneName ?? "Not set"} onClick={() => selectView("address")} />
                <MenuRow icon={Bell} label="Notifications" badge={unreadCount} onClick={() => selectView("notifications")} />
                <MenuRow icon={ShoppingBasket} label="Groceries" value="Preview" onClick={() => selectView("groceries")} />
                <MenuRow icon={ClipboardList} label="Grocery orders" value={groceryOrders.length > 0 ? String(groceryOrders.length) : undefined} onClick={() => selectView("orders")} />
              </MenuGroup>

              <MenuGroup label="Work with us">
                <MenuRow icon={HeartHandshake} label={helperNavLabel} value={helperStatusText || undefined} onClick={() => selectView("helpers")} />
                {user?.isAdmin && <MenuRow icon={ShieldAlert} label="Admin" value="Helper applications" onClick={() => selectView("admin")} />}
              </MenuGroup>

              <MenuGroup label="Help">
                <MenuRow icon={Car} label="Roadside help" onClick={() => selectView("roadside")} />
                <MenuRow icon={BookOpen} label="How TendNest works" onClick={() => selectView("how")} />
                <MenuRow icon={CircleHelp} label="Help & safety" onClick={() => selectView("help")} />
              </MenuGroup>

              {user && (
                <>
                  <button className="menu-row logout-row" onClick={signOut}><span className="menu-icon"><LogOut size={17} /></span><span className="menu-label-text">Log out</span></button>
                  <button className="text-button delete-account-link" onClick={() => setIsDeleteAccountOpen(true)}>Delete account</button>
                </>
              )}
            </section>
          )}

          {activeView === "notifications" && <NotificationsView onOpen={openNotification} />}

          {activeView === "admin" && <AdminPanel />}

          {activeView === "helpers" && <HelperDashboard onOpenJob={(id) => openJob(id, "helpers")} />}

          {activeView === "groceries" && (
            <section className="interior-view grocery-view">
              <div className="interior-heading">
                <div><h1>Groceries <span className="preview-tag">Preview</span></h1><p className="interior-subtitle">Fruit, vegetables and pantry basics for {location?.zoneName || city || "your area"}. Orders stay on this device for now.</p></div>
              </div>
              <label className="search-field">
                <Search size={17} />
                <input aria-label="Search groceries" placeholder="Search groceries" value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} />
              </label>
              <div className="chip-row" role="tablist" aria-label="Grocery categories">
                {GROCERY_CATEGORIES.map((category) => (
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
                        <div className="grocery-photo"><Image src={product.image} alt={product.name} fill sizes="(max-width: 600px) 46vw, 200px" /></div>
                        <h3>{product.name}</h3>
                        <p>{product.unit}</p>
                        <div className="grocery-card-footer">
                          <strong>{formatRupees(product.price)}</strong>
                          {quantity === 0 ? (
                            <button className="grocery-add" onClick={() => changeGroceryQuantity(product.id, 1)} aria-label={"Add " + product.name}><Plus size={16} /></button>
                          ) : (
                            <div className="stepper small">
                              <button onClick={() => changeGroceryQuantity(product.id, -1)} aria-label={"Remove one " + product.name}><Minus size={14} /></button>
                              <strong>{quantity}</strong>
                              <button onClick={() => changeGroceryQuantity(product.id, 1)} aria-label={"Add one " + product.name}><Plus size={14} /></button>
                            </div>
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
                <div><h1>Grocery orders</h1><p className="interior-subtitle">Saved in this browser only. Nothing is sent to a store yet.</p></div>
              </div>
              {groceryOrders.length === 0 ? (
                <div className="empty-state">
                  <div className="empty-illustration"><ShoppingBasket size={26} /></div>
                  <h2>No grocery orders yet.</h2>
                  <p>Browse the preview catalogue and build a basket of everyday essentials.</p>
                  <button className="button-primary" onClick={() => selectView("groceries")}>Browse groceries</button>
                </div>
              ) : (
                <div className="booking-list">
                  {groceryOrders.map((order) => (
                    <article className="booking-card" key={order.id}>
                      <div className="booking-card-header">
                        <div className="booking-date-badge"><ShoppingBasket size={19} /></div>
                        <div className="booking-title"><span className="status-pill waiting"><span />Not sent</span><h2>Grocery order</h2><p>{order.id} · {order.city}</p></div>
                        <div className="booking-total"><small>Total</small><strong>{formatRupees(order.total)}</strong></div>
                      </div>
                      <div className="booking-tasks">{order.items.map((item) => <span key={item.id}>{item.name} × {item.quantity}</span>)}</div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          )}

          {activeView === "roadside" && (
            <section className="interior-view roadside-view">
              <div className="interior-heading">
                <div><h1>Roadside help</h1><p className="interior-subtitle">Ask a verified helper nearby, or find a service on the map.</p></div>
              </div>
              <article className="feature-card">
                <span className="feature-icon"><HandHelping size={22} /></span>
                <div>
                  <h2>Ask a helper nearby</h2>
                  <p>
                    A helper can push your vehicle to the nearest pump, help change a tyre, or wait with you for a mechanic. You set the price.
                    {config && !config.allowFuelErrands && " For safety and legal reasons, helpers don't bring fuel in bottles or cans."}
                  </p>
                  <button className="button-primary" onClick={() => askForHelp("roadside")}>Ask for roadside help</button>
                </div>
              </article>
              <h2 className="section-title">Find a service near you</h2>
              <div className="link-list">
                <a className="menu-row" href="https://www.google.com/maps/search/petrol+pump+near+me" target="_blank" rel="noreferrer"><span className="menu-icon"><MapPin size={17} /></span><span className="menu-label-text">Petrol pumps</span><ChevronRight size={17} className="menu-chevron" /></a>
                <a className="menu-row" href="https://www.google.com/maps/search/tyre+puncture+repair+near+me" target="_blank" rel="noreferrer"><span className="menu-icon"><Wrench size={17} /></span><span className="menu-label-text">Puncture and tyre repair</span><ChevronRight size={17} className="menu-chevron" /></a>
                <a className="menu-row" href="https://www.google.com/maps/search/car+battery+jump+start+near+me" target="_blank" rel="noreferrer"><span className="menu-icon"><Zap size={17} /></span><span className="menu-label-text">Battery jump-start</span><ChevronRight size={17} className="menu-chevron" /></a>
                <a className="menu-row" href="https://www.google.com/maps/search/towing+service+near+me" target="_blank" rel="noreferrer"><span className="menu-icon"><Truck size={17} /></span><span className="menu-label-text">Towing</span><ChevronRight size={17} className="menu-chevron" /></a>
              </div>
              <p className="preview-disclaimer">These open a Google Maps search. Those providers are not checked by TendNest.</p>
            </section>
          )}

          {activeView === "address" && (
            <section className="interior-view">
              <div className="interior-heading">
                <div><h1>Your location</h1><p className="interior-subtitle">We use it to alert the helpers closest to you.</p></div>
              </div>
              <div className="address-panel">
                <LocationPicker />
                <p className="muted-note">Your location stays on this device until you send a request. Helpers see your exact address only after they accept.</p>
                {config && config.zones.length > 0 && <p className="muted-note">We&apos;re live in {config.zones.map((zone) => zone.name).join(", ")}.</p>}
              </div>
            </section>
          )}

          {activeView === "how" && (
            <section className="interior-view">
              <div className="interior-heading"><div><h1>How TendNest works</h1><p className="interior-subtitle">Two ways to get a hand, both with verified helpers.</p></div></div>
              <div className="steps-list">
                <StepCard number={1} icon={Search} title="Book or ask">Book a home visit from clear, fixed-price tasks. Or use Help Nearby: describe any small task and name your price.</StepCard>
                <StepCard number={2} icon={Radar} title="Pay, and we alert helpers">Once you pay, verified helpers close to you get an alert. The first to accept is on the way, and you can follow them live.</StepCard>
                <StepCard number={3} icon={KeyRound} title="Share your start code">When your helper arrives, give them the 4-digit code from your app. Nobody else can start the job.</StepCard>
              </div>
            </section>
          )}

          {activeView === "help" && (
            <section className="interior-view">
              <div className="interior-heading"><div><h1>Help & safety</h1><p className="interior-subtitle">How we keep every visit clear and comfortable.</p></div></div>
              <div className="safety-list">
                <SafetyItem icon={BadgeCheck} title="Approved helpers only">Helpers can take jobs only after the TendNest team approves them, and only for the skills they were approved for.</SafetyItem>
                <SafetyItem icon={KeyRound} title="Your start code">A job starts only with the 4-digit code in your app. Share it when your helper is with you, never over the phone.</SafetyItem>
                <SafetyItem icon={ShieldCheck} title="Private by default">Helpers see your exact address and phone number only after they accept, and both are hidden again once the job ends.</SafetyItem>
                <SafetyItem icon={CircleHelp} title="Changed your mind?">Cancel any time before the job starts for a full refund. If no helper accepts in time, you get a full refund too.</SafetyItem>
                <SafetyItem icon={ShieldAlert} title="In an emergency" tone="danger">If you ever feel unsafe, leave the situation and call 112, India&apos;s emergency number.</SafetyItem>
              </div>
            </section>
          )}
        </main>
      )}

      {activeView === "book" && (
        <div className="checkout-bar">
          <div className="checkout-summary">
            {itemCount > 0 ? (
              <><strong>{formatRupees(total)}</strong><small>{itemCount} {itemCount === 1 ? "task" : "tasks"} · {formatDuration(visitDuration)}{bookingMode === "Scheduled" && whenLabel ? " · " + whenLabel : ""}</small></>
            ) : (
              <small>Add a task to continue</small>
            )}
          </div>
          <button className="button-primary" disabled={itemCount === 0} onClick={openBooking}>Continue</button>
        </div>
      )}

      {activeView === "groceries" && groceryItemCount > 0 && (
        <div className="checkout-bar with-nav">
          <div className="checkout-summary"><strong>{formatRupees(groceryTotal)}</strong><small>{groceryItemCount} {groceryItemCount === 1 ? "item" : "items"} · includes delivery</small></div>
          <button className="button-primary" onClick={() => setIsGroceryCheckoutOpen(true)}>Review</button>
        </div>
      )}

      {showNav && (
        <nav className="bottom-nav" aria-label="Main">
          <NavTab icon={House} label="Home" active={activeTab === "explore"} onClick={() => setActiveView("explore")} />
          <NavTab icon={HandHelping} label="Nearby" active={activeTab === "help-nearby"} onClick={() => askForHelp()} />
          <NavTab icon={CalendarCheck} label="Requests" active={activeTab === "requests"} onClick={() => setActiveView("requests")} badge={openRequestCount} />
          <NavTab icon={UserRound} label="Account" active={activeTab === "account"} onClick={() => setActiveView("account")} dot={unreadCount > 0} />
        </nav>
      )}

      {isBookingOpen && (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !bookingBusy) setIsBookingOpen(false); }}>
          <section className="booking-modal" role="dialog" aria-modal="true" aria-labelledby="booking-title">
            <div className="modal-header">
              <div><h2 id="booking-title">Where should we come?</h2><p>{whenLabel} · {itemCount} {itemCount === 1 ? "task" : "tasks"}</p></div>
              <button className="round-button" autoFocus onClick={() => setIsBookingOpen(false)} aria-label="Close" disabled={bookingBusy}><X size={18} /></button>
            </div>
            <form onSubmit={submitBooking} noValidate>
              <div className="form-field">
                <span>Location</span>
                <LocationPicker compact />
              </div>
              <label className="form-field"><span>Home address</span><input type="text" autoComplete="street-address" placeholder="Flat, building, street and landmark" value={address} onChange={(event) => setAddress(event.target.value)} maxLength={300} /></label>
              <label className="form-field"><span>Notes for your helper (optional)</span><textarea rows={2} maxLength={1000} placeholder="Gate code, pets, what to focus on…" value={notes} onChange={(event) => setNotes(event.target.value)} /></label>
              <div className="modal-summary">
                <div><span>Total</span><strong>{formatRupees(total)}</strong></div>
                <p><ShieldCheck size={14} />Includes the {formatRupees(careFee)} care fee. Full refund if you cancel before the job starts.</p>
              </div>
              {bookingError && <p className="form-error" role="alert">{bookingError}</p>}
              <button className="button-primary full-button modal-submit" type="submit" disabled={bookingBusy}>
                {bookingBusy ? "Sending…" : token ? "Continue to payment" : "Log in and continue"} <ArrowRight size={16} />
              </button>
              <p className="modal-terms">Your helper sees your address and phone number only after they accept.</p>
            </form>
          </section>
        </div>
      )}

      {isDeleteAccountOpen && user && (
        <DeleteAccountDialog onClose={() => setIsDeleteAccountOpen(false)} onDeleted={accountDeleted} />
      )}

      {isGroceryCheckoutOpen && (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setIsGroceryCheckoutOpen(false); }}>
          <section className="booking-modal" role="dialog" aria-modal="true" aria-labelledby="grocery-checkout-title">
            <div className="modal-header">
              <div><h2 id="grocery-checkout-title">Your basket</h2><p>A preview order, saved on this device.</p></div>
              <button className="round-button" autoFocus onClick={() => setIsGroceryCheckoutOpen(false)} aria-label="Close"><X size={18} /></button>
            </div>
            <ul className="basket-lines">
              {groceryBasketItems.map((item) => (
                <li key={item.id}>
                  <span><strong>{item.name}</strong><small>{item.unit} · {formatRupees(item.price)}</small></span>
                  <div className="stepper small">
                    <button onClick={() => changeGroceryQuantity(item.id, -1)} aria-label={"Remove one " + item.name}><Minus size={14} /></button>
                    <strong>{item.quantity}</strong>
                    <button onClick={() => changeGroceryQuantity(item.id, 1)} aria-label={"Add one " + item.name}><Plus size={14} /></button>
                  </div>
                </li>
              ))}
            </ul>
            <form onSubmit={saveGroceryOrder}>
              <label className="form-field"><span>City or neighbourhood</span><input type="text" placeholder="For example, Koramangala, Bengaluru" value={city} onChange={(event) => setCity(event.target.value)} required minLength={2} /></label>
              <label className="form-field"><span>Delivery address</span><input type="text" placeholder="Flat, building, street and landmark" value={groceryAddress} onChange={(event) => setGroceryAddress(event.target.value)} required minLength={8} /></label>
              <label className="form-field"><span>Contact number</span><input type="tel" placeholder="Your phone number" value={phone} onChange={(event) => setPhone(event.target.value)} required minLength={8} /></label>
              <div className="modal-summary">
                <div><span>Total incl. {formatRupees(groceryDeliveryFee)} delivery</span><strong>{formatRupees(groceryTotal)}</strong></div>
                <p><ShieldCheck size={14} />Saved only in this browser. No store receives this order.</p>
              </div>
              <button className="button-primary full-button modal-submit" type="submit" disabled={groceryItemCount === 0}>Save grocery order</button>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}

function NavTab({ icon: Icon, label, active, onClick, badge = 0, dot = false }: { icon: LucideIcon; label: string; active: boolean; onClick: () => void; badge?: number; dot?: boolean }) {
  return (
    <button className={active ? "nav-tab active" : "nav-tab"} onClick={onClick} aria-current={active ? "page" : undefined}>
      <span className="nav-tab-icon">
        <Icon size={20} strokeWidth={active ? 2.3 : 1.9} />
        {badge > 0 && <span className="nav-badge" aria-label={badge + " open"}>{badge}</span>}
        {dot && badge === 0 && <span className="nav-dot" aria-label="New notifications" />}
      </span>
      <span className="nav-tab-label">{label}</span>
    </button>
  );
}

function MenuGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="menu-group">
      <p className="menu-group-label">{label}</p>
      <div className="menu-list">{children}</div>
    </div>
  );
}

function MenuRow({ icon: Icon, label, value, badge = 0, onClick }: { icon: LucideIcon; label: string; value?: string; badge?: number; onClick: () => void }) {
  return (
    <button className="menu-row" onClick={onClick}>
      <span className="menu-icon"><Icon size={17} /></span>
      <span className="menu-label-text">{label}</span>
      {badge > 0 && <span className="menu-badge">{badge}</span>}
      {value && <span className="menu-value">{value}</span>}
      <ChevronRight size={17} className="menu-chevron" />
    </button>
  );
}

function StepCard({ number, icon: Icon, title, children }: { number: number; icon: LucideIcon; title: string; children: ReactNode }) {
  return (
    <article className="step-card">
      <span className="step-number" aria-hidden="true">{number}</span>
      <span className="step-icon"><Icon size={18} /></span>
      <div><h2>{title}</h2><p>{children}</p></div>
    </article>
  );
}

function SafetyItem({ icon: Icon, title, tone, children }: { icon: LucideIcon; title: string; tone?: "danger"; children: ReactNode }) {
  return (
    <article className={tone ? "safety-item " + tone : "safety-item"}>
      <span className="safety-icon"><Icon size={18} /></span>
      <div><h2>{title}</h2><p>{children}</p></div>
    </article>
  );
}
