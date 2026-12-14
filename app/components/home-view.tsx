"use client";

import { BadgeCheck, Bell, CalendarClock, Car, ChevronDown, ChevronRight, HeartHandshake, IdCard, KeyRound, MapPin, ShieldCheck, Star, Zap, type LucideIcon } from "lucide-react";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { HelpCategory } from "@/app/lib/api";
import { formatRupees, homeCategories, photos } from "@/app/lib/catalogue";

type Props = {
  locationLabel: string;
  locationHint: string;
  unreadCount: number;
  fromPrice: number | null;
  helperShare: number;
  helperIsVerified: boolean;
  banners: ReactNode;
  onLocation: () => void;
  onNotifications: () => void;
  onBook: (mode: "Soon" | "Scheduled", category?: string) => void;
  onAskHelp: (category?: HelpCategory) => void;
  onHelper: () => void;
  onSafety: () => void;
};

const HERO_PHOTOS = [photos.dishes, photos.laundry, photos.cleaning, photos.cooking];

const SLIDE_MS = 5000;

export default function HomeView(props: Props) {
  const { locationLabel, locationHint, unreadCount, fromPrice, banners, onLocation, onNotifications, onBook, onAskHelp } = props;
  const [slide, setSlide] = useState({ active: 0, previous: -1 });

  // Cross-fade the hero photos. The outgoing photo stays underneath until the new one is fully in, so the hero never dims. Still for people who ask for less motion.
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => {
      setSlide((current) => ({ active: (current.active + 1) % HERO_PHOTOS.length, previous: current.active }));
    }, SLIDE_MS);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <div className="home">
      <section className="home-hero">
        <div className="hero-slides" aria-hidden="true">
          {HERO_PHOTOS.map((src, index) => (
            <div className={index === slide.active ? "hero-slide on" : index === slide.previous ? "hero-slide under" : "hero-slide"} key={src}>
              <Image src={src} alt="" fill sizes="(max-width: 900px) 100vw, 1120px" preload={index === 0} />
            </div>
          ))}
        </div>
        <div className="hero-shade" />
        <div className="hero-top">
          <button className="hero-location" onClick={onLocation}>
            <span className="hero-location-line"><MapPin size={15} strokeWidth={2.4} /><strong>{locationLabel}</strong><ChevronDown size={15} /></span>
            <small>{locationHint}</small>
          </button>
          <button className="hero-bell" onClick={onNotifications} aria-label={unreadCount > 0 ? (unreadCount === 1 ? "1 unread notification" : unreadCount + " unread notifications") : "Notifications"}>
            <Bell size={19} />
            {unreadCount > 0 && <span className="hero-bell-dot" />}
          </button>
        </div>
        <h1 className="hero-title">A helping hand,<br />close to home.</h1>
      </section>

      <div className="home-sheet">
        {banners}

        <section className="home-block">
          <h2 className="home-heading">Book home help</h2>
          <div className="book-cards">
            <button className="book-card schedule" onClick={() => onBook("Scheduled")}>
              <span className="book-card-icon"><CalendarClock size={18} /></span>
              <span className="book-card-title">Schedule <ChevronRight size={15} /></span>
              <span className="book-card-sub">Pick a day and time</span>
            </button>
            <button className="book-card now" onClick={() => onBook("Soon")}>
              <MapDoodle />
              <span className="now-pill"><Zap size={13} strokeWidth={2.6} /> Now</span>
              <span className="book-card-title">Instant visit <ChevronRight size={15} /></span>
              <span className="book-card-sub">{fromPrice !== null ? "Tasks from " + formatRupees(fromPrice) : "Next free helper"}</span>
            </button>
          </div>

          <button className="nearby-entry" onClick={() => onAskHelp()}>
            <span className="radar" aria-hidden="true"><span /><span /><span /><i /></span>
            <span className="nearby-entry-copy">
              <strong>Help Nearby <span className="new-tag">New</span></strong>
              <small>Name any small task and your price. Helpers close by get an alert.</small>
            </span>
            <ChevronRight size={18} className="nearby-entry-arrow" />
          </button>
        </section>

        <PromoCarousel
          cards={[
            {
              key: "roadside",
              tone: "green",
              icon: Car,
              title: "Stuck on the road?",
              body: "A verified helper can push your vehicle to the pump, or wait with you for a mechanic.",
              action: "Get roadside help",
              onClick: () => onAskHelp("roadside"),
            },
            {
              key: "earn",
              tone: "marigold",
              icon: HeartHandshake,
              title: props.helperIsVerified ? "Ready for a job?" : "Earn on your own time",
              body: "Keep the full offer on Help Nearby tasks, and " + props.helperShare + "% of every home visit.",
              action: props.helperIsVerified ? "Open helper mode" : "Become a helper",
              onClick: props.onHelper,
            },
            {
              key: "safety",
              tone: "sky",
              icon: KeyRound,
              title: "Your code, your door",
              body: "A job starts only when you share your 4-digit start code in person.",
              action: "How we keep you safe",
              onClick: props.onSafety,
            },
          ]}
        />

        <section className="home-band">
          <h2 className="home-heading">Help for every corner</h2>
          <div className="photo-row">
            {homeCategories.map((item) => (
              <button className="photo-card" key={item.category} onClick={() => onBook("Soon", item.category)}>
                <Image src={item.image} alt={item.alt} fill sizes="240px" />
                <span className="photo-card-label">{item.label}<span className="photo-card-arrow"><ChevronRight size={14} /></span></span>
              </button>
            ))}
            <button className="photo-card" onClick={() => onAskHelp("roadside")}>
              <Image src={photos.roadside} alt="A person tightening a car wheel" fill sizes="240px" />
              <span className="photo-card-label">Roadside help<span className="photo-card-arrow"><ChevronRight size={14} /></span></span>
            </button>
          </div>
        </section>

        <section className="home-block">
          <h2 className="home-heading">Help with confidence</h2>
          <p className="trust-intro">Clear choices, safer job starts and a chance to share how it went.</p>
          <div className="trust-row">
            <TrustCard number={1} icon={IdCard} image={photos.home} imageAlt="A bright, welcoming home ready for a visit" lead="Reviewed profiles" rest="Helpers are reviewed before they can accept visits." />
            <TrustCard number={2} icon={BadgeCheck} image={photos.plumbing} imageAlt="A kitchen faucet, representing the listed home services" lead="Choose your task" rest="See the service and price before you request help." />
            <TrustCard number={3} icon={ShieldCheck} image={photos.cooking} imageAlt="Two people preparing a meal together in a home kitchen" lead="Code to start" rest="Share your four-digit code in person to begin a visit." />
            <TrustCard number={4} icon={Star} image={photos.cleaning} imageAlt="A person happily cleaning a home floor" lead="Your feedback matters" rest="Rate the visit once the job is complete." />
          </div>
        </section>

        <footer className="home-footer">
          <span className="footer-mark">tendnest</span>
          <small>Made in India, for Indian homes</small>
        </footer>
      </div>
    </div>
  );
}

/** A quiet street map with helpers around you. Decorative only. */
function MapDoodle() {
  const pin = "M0 -10 a6 6 0 0 1 6 6 c0 4.5 -6 10 -6 10 s-6 -5.5 -6 -10 a6 6 0 0 1 6 -6z";
  return (
    <svg className="map-doodle" viewBox="0 0 170 120" aria-hidden="true">
      <g className="map-roads">
        <path d="M-10 84 L70 58 L180 80" />
        <path d="M44 -10 L62 130" />
        <path d="M122 -10 L104 130" />
        <path className="thin" d="M-10 26 L180 40" />
        <path className="thin" d="M70 58 L96 130" />
      </g>
      <circle className="map-ring" cx="86" cy="62" r="13" />
      <circle className="map-me" cx="86" cy="62" r="5" />
      <path className="map-pin" d={pin} transform="translate(34 34)" />
      <path className="map-pin" d={pin} transform="translate(140 30)" />
      <path className="map-pin" d={pin} transform="translate(132 98)" />
    </svg>
  );
}

function TrustCard({ number, icon: Icon, image, imageAlt, lead, rest }: { number: number; icon: LucideIcon; image: string; imageAlt: string; lead: string; rest: string }) {
  return (
    <article className="trust-card">
      <div className="trust-photo">
        <Image src={image} alt={imageAlt} fill sizes="(max-width: 560px) 44vw, (max-width: 900px) 22vw, 220px" />
        <span className="trust-number" aria-hidden="true">0{number}</span>
        <span className="trust-icon" aria-hidden="true"><Icon size={17} /></span>
      </div>
      <div className="trust-copy">
        <p><strong>{lead}</strong>{rest}</p>
      </div>
    </article>
  );
}

type PromoCard = { key: string; tone: "green" | "marigold" | "sky"; icon: LucideIcon; title: string; body: string; action: string; onClick: () => void };

function PromoCarousel({ cards }: { cards: PromoCard[] }) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);

  function onScroll() {
    const track = trackRef.current;
    const first = track?.firstElementChild as HTMLElement | null;
    if (!track || !first) return;
    const step = first.offsetWidth + 12;
    setIndex(Math.min(cards.length - 1, Math.round(track.scrollLeft / step)));
  }

  function goTo(next: number) {
    const track = trackRef.current;
    const card = track?.children[next] as HTMLElement | undefined;
    if (track && card) track.scrollTo({ left: card.offsetLeft - track.offsetLeft, behavior: "smooth" });
  }

  return (
    <section className="promo" aria-label="More from TendNest">
      <div className="promo-track" ref={trackRef} onScroll={onScroll}>
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <article className={"promo-card " + card.tone} key={card.key}>
              <div className="promo-copy">
                <h3>{card.title}</h3>
                <p>{card.body}</p>
                <button className="button-dark" onClick={card.onClick}>{card.action}</button>
              </div>
              <span className="promo-art" aria-hidden="true"><Icon size={30} strokeWidth={1.6} /></span>
            </article>
          );
        })}
      </div>
      <div className="promo-dots">
        {cards.map((card, dot) => (
          <button key={card.key} className={dot === index ? "active" : ""} aria-label={"Show card " + (dot + 1)} aria-current={dot === index} onClick={() => goTo(dot)} />
        ))}
      </div>
    </section>
  );
}
