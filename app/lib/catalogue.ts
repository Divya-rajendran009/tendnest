import {
  CookingPot,
  Hammer,
  House,
  Leaf,
  PlugZap,
  Refrigerator,
  Shirt,
  Sparkles,
  SprayCan,
  Utensils,
  WashingMachine,
  Wrench,
  type LucideIcon,
} from "lucide-react";

export type Service = {
  id: string;
  name: string;
  description: string;
  category: string;
  duration: number;
  price: number;
  icon: LucideIcon;
  image: string;
  imageAlt: string;
};

export type GroceryProduct = {
  id: string;
  name: string;
  category: string;
  unit: string;
  price: number;
  image: string;
};

export const photos = {
  home: "/images/home-interior.jpg",
  dishes: "/images/dishes.jpg",
  cooking: "/images/home-cooking.jpg",
  cleaning: "/images/floor-cleaning.jpg",
  laundry: "/images/laundry-folding.jpg",
  produce: "/images/produce.jpg",
  bananas: "/images/bananas.jpg",
  apples: "/images/apples.jpg",
  tomatoes: "/images/tomatoes.jpg",
  milk: "/images/milk.jpg",
  eggs: "/images/eggs.jpg",
  rice: "/images/rice.jpg",
  plumbing: "/images/plumbing-faucet.jpg",
  electrical: "/images/electrical-switch.jpg",
  furniture: "/images/furniture-repair.jpg",
  roadside: "/images/roadside-repair.jpg",
};

// Pictures and icons for each service. Names, descriptions, times and prices come from the API when it is reachable.
export const services: Service[] = [
  { id: "kitchen-reset", name: "Kitchen reset", description: "Counters, stovetop and sink, all fresh again.", category: "Kitchen", duration: 60, price: 249, icon: CookingPot, image: photos.dishes, imageAlt: "A person washing dishes at a kitchen sink" },
  { id: "home-style-cooking", name: "Home-style cooking", description: "A simple meal prepared in your kitchen with your ingredients.", category: "Cooking", duration: 90, price: 349, icon: Utensils, image: photos.cooking, imageAlt: "Two people preparing a meal in a home kitchen" },
  { id: "dishes", name: "Dishes & tidy-up", description: "A clear sink and a calmer kitchen.", category: "Kitchen", duration: 45, price: 179, icon: Sparkles, image: photos.dishes, imageAlt: "Hands washing dishes beside a kitchen sink" },
  { id: "floors", name: "Sweep & mop", description: "Floors in up to two rooms, taken care of.", category: "Cleaning", duration: 60, price: 199, icon: SprayCan, image: photos.cleaning, imageAlt: "A person cleaning the floor at home" },
  { id: "bathroom", name: "Bathroom refresh", description: "One bathroom, surfaces and fittings.", category: "Cleaning", duration: 60, price: 279, icon: Sparkles, image: photos.home, imageAlt: "A bright, comfortable modern home interior" },
  { id: "laundry", name: "Fold & sort", description: "Fresh laundry folded and put in neat piles.", category: "Laundry", duration: 45, price: 169, icon: Shirt, image: photos.laundry, imageAlt: "A person folding clothes on a table" },
  { id: "laundry-wash", name: "Wash & dry", description: "Everyday clothes washed in your machine and hung to dry.", category: "Laundry", duration: 60, price: 249, icon: WashingMachine, image: photos.laundry, imageAlt: "Folded clothes arranged neatly" },
  { id: "home-reset", name: "Home reset", description: "A room-by-room refresh: tidy, dust and reset your space.", category: "Home reset", duration: 90, price: 349, icon: House, image: photos.home, imageAlt: "A bright living room with natural light" },
  { id: "fridge", name: "Fridge tidy", description: "A simple wipe-down and shelf refresh.", category: "Kitchen", duration: 60, price: 299, icon: Refrigerator, image: photos.produce, imageAlt: "Fresh fruit and vegetables ready for a kitchen" },
  { id: "dusting", name: "Dust & detail", description: "Reachable shelves, tables and everyday surfaces.", category: "Cleaning", duration: 45, price: 189, icon: Leaf, image: photos.cleaning, imageAlt: "A tidy home being refreshed" },
  { id: "plumbing", name: "Plumbing repair", description: "Help with a dripping tap, slow drain or small leak.", category: "Repairs", duration: 60, price: 449, icon: Wrench, image: photos.plumbing, imageAlt: "A kitchen faucet running water into a sink" },
  { id: "electrical", name: "Electrical repair", description: "A local electrician for switches and small fittings.", category: "Repairs", duration: 60, price: 499, icon: PlugZap, image: photos.electrical, imageAlt: "A close-up of a light switch on a wall" },
  { id: "furniture-assembly", name: "Furniture assembly", description: "Put together shelves, tables and everyday furniture.", category: "Repairs", duration: 90, price: 499, icon: Hammer, image: photos.furniture, imageAlt: "A craftsperson working on a piece of furniture" },
];

export const SERVICE_CATEGORIES = ["All", "Kitchen", "Cleaning", "Laundry", "Cooking", "Home reset", "Repairs"];

/** The photo cards on the home screen. Each opens the booking screen on that category. */
export const homeCategories = [
  { category: "Kitchen", label: "Kitchen & dishes", image: photos.dishes, alt: "Hands washing a plate at a kitchen sink" },
  { category: "Cleaning", label: "Sweep, mop & dust", image: photos.cleaning, alt: "A person mopping the floor at home" },
  { category: "Laundry", label: "Wash, fold & sort", image: photos.laundry, alt: "Hands folding clothes on a table" },
  { category: "Cooking", label: "Home-style cooking", image: photos.cooking, alt: "Two people cooking in a home kitchen" },
  { category: "Home reset", label: "Room reset", image: photos.home, alt: "A bright, tidy living room" },
  { category: "Repairs", label: "Repairs & fixes", image: photos.plumbing, alt: "A kitchen tap running into a sink" },
];

export const GROCERY_CATEGORIES = ["All", "Fruits", "Vegetables", "Dairy", "Pantry"];
export const groceryProducts: GroceryProduct[] = [
  { id: "bananas", name: "Bananas", category: "Fruits", unit: "6 pieces", price: 54, image: photos.bananas },
  { id: "apples", name: "Apples", category: "Fruits", unit: "4 pieces", price: 119, image: photos.apples },
  { id: "tomatoes", name: "Tomatoes", category: "Vegetables", unit: "500 g", price: 34, image: photos.tomatoes },
  { id: "onions", name: "Onions", category: "Vegetables", unit: "1 kg", price: 45, image: photos.produce },
  { id: "spinach", name: "Spinach", category: "Vegetables", unit: "1 bunch", price: 25, image: photos.produce },
  { id: "milk", name: "Milk", category: "Dairy", unit: "1 litre", price: 68, image: photos.milk },
  { id: "eggs", name: "Eggs", category: "Dairy", unit: "6 pieces", price: 54, image: photos.eggs },
  { id: "rice", name: "Rice", category: "Pantry", unit: "1 kg", price: 89, image: photos.rice },
];

export function formatRupees(amount: number) {
  return "₹" + amount.toLocaleString("en-IN", { maximumFractionDigits: 2 });
}

export function formatDuration(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  if (hours && remainder) return hours + " hr " + remainder + " min";
  if (hours) return hours + (hours === 1 ? " hr" : " hrs");
  return remainder + " min";
}

// Scheduling ------------------------------------------------------------------

export const MIN_SCHEDULE_LEAD_MINUTES = 60;
export const MAX_SCHEDULE_DAYS = 14;
const FIRST_SLOT_MINUTES = 7 * 60;
const LAST_SLOT_MINUTES = 20 * 60;
const SLOT_STEP_MINUTES = 30;

export function localDateString(date: Date) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

/** The next `count` days as chips: Today, Tomorrow, then "Wed 16". */
export function upcomingDays(now: Date, count = 7) {
  return Array.from({ length: count }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + index);
    const label =
      index === 0 ? "Today" : index === 1 ? "Tomorrow" : date.toLocaleDateString("en-IN", { weekday: "long" });
    return { value: localDateString(date), label, sub: date.toLocaleDateString("en-IN", { day: "numeric", month: "short" }) };
  });
}

/** Half-hour start times through the day, each marked open if it is far enough ahead (and not too far). */
export function timeSlots(day: string, now: Date) {
  const slots: { value: string; label: string; open: boolean }[] = [];
  for (let minutes = FIRST_SLOT_MINUTES; minutes <= LAST_SLOT_MINUTES; minutes += SLOT_STEP_MINUTES) {
    const value = String(Math.floor(minutes / 60)).padStart(2, "0") + ":" + String(minutes % 60).padStart(2, "0");
    const when = new Date(day + "T" + value);
    const lead = when.getTime() - now.getTime();
    const open = lead >= MIN_SCHEDULE_LEAD_MINUTES * 60_000 && lead <= MAX_SCHEDULE_DAYS * 86_400_000;
    const label = when.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true });
    slots.push({ value, label, open });
  }
  return slots;
}

/** Open start times split into parts of the day, leaving out empty parts. */
export function groupSlots(slots: { value: string; label: string; open: boolean }[]) {
  const parts = [
    { name: "Morning", until: "12:00" },
    { name: "Afternoon", until: "17:00" },
    { name: "Evening", until: "24:00" },
  ];
  const open = slots.filter((slot) => slot.open);
  return parts
    .map((part, index) => ({
      name: part.name,
      slots: open.filter((slot) => slot.value < part.until && (index === 0 || slot.value >= parts[index - 1].until)),
    }))
    .filter((part) => part.slots.length > 0);
}
