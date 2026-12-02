import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import api from "@/lib/api";
import { Check, Clock, MapPin, MessageCircle, Phone, Star } from "lucide-react";
import HairCurtain, { HAIR_COLORS } from "@/components/HairCurtain";
import Transformations from "@/components/Transformations";
import "./landing.css";

const WHATSAPP_URL =
  "https://wa.me/917779055771?text=Hello%20Jainil%20Hair%20Studio,%20I%20would%20like%20to%20inquire%20about%20an%20appointment.";

const HERO = {
  men: {
    label: "For men",
    image: "/assets/landing/hero-men.webp",
    alt: "Client with a full, natural head of hair seated in the studio",
    desc: "Custom-fitted hair patch systems for crown or frontal thinning. Seamless natural hairline, zero surgery, swimmable and gym-ready from day one.",
    cta: { text: "Explore men's systems", link: "/men" },
  },
  women: {
    label: "For women",
    image: "/assets/landing/hero-women.webp",
    alt: "Client with long, voluminous hair seated in the studio",
    desc: "Silk-base crown toppers, seamless volume extensions and undetectable partings, crafted from 100% virgin human hair in confidential suites.",
    cta: { text: "Explore women's solutions", link: "/women" },
  },
};

const STEPS = [
  {
    image: "/assets/landing/step1.webp",
    title: "Confidential consultation",
    desc: "A private, one-to-one conversation about your hair, your routine and the result you want.",
  },
  {
    image: "/assets/landing/step2.webp",
    title: "Custom base engineering",
    desc: "Lace, skin poly or a breathable base, mapped to the contour of your scalp.",
  },
  {
    image: "/assets/landing/step3.webp",
    title: "Fitting and precision blend",
    desc: "Density, colour and direction matched, then cut in so it meets your own hair.",
  },
  {
    image: "/assets/landing/step4.webp",
    title: "Dedicated aftercare",
    desc: "Routine hygiene servicing, re-bonding and styling advice for longevity.",
  },
];

const MATERIALS = [
  { title: "100% virgin human hair", desc: "Natural hair direction, custom density blending and exact colour matching." },
  { title: "Breathable, featherlight base", desc: "Ultra-thin French lace, skin poly and honeycomb mesh for scalp ventilation." },
  { title: "Medical-grade bonding", desc: "Hypoallergenic adhesives, chosen for comfort and a secure daily hold." },
];

const FALLBACK_SERVICES = [
  {
    id: 1,
    name: "Non-Surgical Hair Replacement",
    category: "Hair Systems",
    description: "Custom-fitted, breathable patch systems seamlessly blended with your natural hair for an undetectable finish.",
    duration: "60-90 min",
    image_url: "/assets/slider/slide1.jpeg"
  },
  {
    id: 2,
    name: "System Servicing & Re-Bonding",
    category: "Maintenance",
    description: "Complete hygiene deep-cleanse, base re-taping with medical-grade adhesives, scalp detox, and restyling.",
    duration: "45-60 min",
    image_url: "/assets/professional_hairstylist_working_202604251521.jpeg"
  },
  {
    id: 3,
    name: "Scalp Therapy & Anti-Thinning",
    category: "Scalp Health",
    description: "Botanical scalp exfoliation, oxygen infusion, and follicular revitalizing rituals for natural hair vitality.",
    duration: "45 min",
    image_url: "/assets/realistic_human_hair_202604251524.jpeg"
  },
  {
    id: 4,
    name: "Master Haircut & Precision Blend",
    category: "Styling",
    description: "Artisanal scissor and clipper contouring specifically tailored to integrate hair systems with natural growth.",
    duration: "40 min",
    image_url: "/assets/realistic_men's_hair_202604251529.jpeg"
  }
];

const FALLBACK_STYLISTS = [
  {
    id: 1,
    name: "Jainil Panchal",
    role: "Founder & Master Hair Specialist",
    bio: "Over 8 years specializing in custom hair patch systems, hairline density calibration, and undetectable integration.",
    image_url: "https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?w=600&auto=format&fit=crop&q=80"
  },
  {
    id: 2,
    name: "Sneha Patel",
    role: "Senior Colorist & Aesthetic Director",
    bio: "Expert in natural tone matching, multi-dimensional color blending, and luxury bridal styling rituals.",
    image_url: "https://images.unsplash.com/photo-1580489944761-15a19d654956?w=600&auto=format&fit=crop&q=80"
  },
  {
    id: 3,
    name: "Rahul Dave",
    role: "Hair System Senior Technician",
    bio: "Certified specialist in breathable French lace bases, micro-knotting, and hypoallergenic scalp bonding techniques.",
    image_url: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=600&auto=format&fit=crop&q=80"
  }
];

const BRANCHES = [
  {
    id: "sama-savli",
    name: "Sama-Savli Branch",
    tag: "Flagship Studio",
    address: "FF-06/07, Earth Eon, opp. Urmi School, Sama Savli Road, Near Urmi School Over Bridge, Vadodara, Gujarat 390024",
    phone: "+91 77790 55771",
    hours: "10:00 AM – 8:30 PM (Mon – Sun)",
    mapUrl: "https://maps.app.goo.gl/N9Sm2PNJnKVLyGsQ6",
    features: ["Private Consultation Suites", "Custom Fitting Lab", "Scalp Care Spa"]
  },
  {
    id: "sevasi",
    name: "Sevasi Branch",
    tag: "Studio & Service Center",
    address: "Sevasi Main Road, Sevasi, Vadodara, Gujarat",
    phone: "+91 77790 55771",
    hours: "10:00 AM – 8:30 PM (Mon – Sun)",
    mapUrl: "https://maps.app.goo.gl/N9Sm2PNJnKVLyGsQ6",
    features: ["Hair System Servicing", "Precision Styling & Re-Bonding", "Consultations"]
  }
];

const TESTIMONIALS = [
  {
    name: "Amit V.",
    location: "Sama-Savli Studio",
    treatment: "Full Crown Hair System",
    quote: "Jainil Hair Studio transformed my daily life. The hairline is completely undetectable even up close, and the privacy at the Sama-Savli studio is unmatched.",
    stars: 5
  },
  {
    name: "Meera K.",
    location: "Sevasi Studio",
    treatment: "Hair Volumizing System",
    quote: "The consultations at the Sevasi branch were very transparent and reassuring. They matched my hair texture and color perfectly. It feels light and completely natural.",
    stars: 5
  },
  {
    name: "Rohan P.",
    location: "Vadodara",
    treatment: "Custom Lace Patch & Servicing",
    quote: "I regularly visit for my monthly servicing. The quality of virgin hair and the hygienic bonding technique are hands down the best in town.",
    stars: 5
  }
];

const TEXTURES = [
  { id: "straight", label: "Straight", curl: 0 },
  { id: "wavy", label: "Wavy", curl: 0.4 },
  { id: "curly", label: "Curly", curl: 1 },
];
const DENSITIES = [
  { id: "light", label: "Light", density: 0.22 },
  { id: "medium", label: "Medium", density: 0.5 },
  { id: "full", label: "Full", density: 1 },
];

const STATEMENT =
  "*8,000+* happy clients over *10+ years,* rated *4.9* on Google, from *two* private studios in Vadodara.";

// Splits copy into words that light up one by one as the paragraph scrolls through
function ScrollWords({ text }) {
  const ref = useRef(null);
  const words = text.split(" ").reduce((list, w) => {
    const open = list.open || w.startsWith("*");
    list.items.push({ word: w.replace(/\*/g, ""), strong: open });
    list.open = open && !w.endsWith("*");
    return list;
  }, { items: [], open: false }).items;

  useEffect(() => {
    const el = ref.current;
    const onScroll = () => {
      const r = el.getBoundingClientRect();
      const lit = (window.innerHeight * 0.85 - r.top) / (window.innerHeight * 0.35 + r.height);
      el.style.setProperty("--lit", (Math.min(1, Math.max(0, lit)) * (words.length + 3)).toFixed(2));
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [words.length]);

  return (
    <p ref={ref}>
      {words.map((w, i) => (
        <React.Fragment key={i}>
          <span className={w.strong ? "is-strong" : undefined} style={{ "--i": i }}>{w.word}</span>{" "}
        </React.Fragment>
      ))}
    </p>
  );
}

function Swatches({ value, onChange }) {
  return (
    <div className="jl-swatches" role="group" aria-label="Hair colour">
      {HAIR_COLORS.map((c) => (
        <button
          key={c.id}
          type="button"
          title={c.label}
          aria-label={c.label}
          aria-pressed={value.id === c.id}
          data-testid={`hair-color-${c.id}`}
          style={{ background: c.swatch }}
          onClick={() => onChange(c)}
        />
      ))}
    </div>
  );
}

function durationOf(srv) {
  if (srv.duration) return srv.duration;
  if (srv.duration_min) return `${srv.duration_min} min`;
  return "Bespoke timing";
}

export default function Landing() {
  const [services, setServices] = useState(FALLBACK_SERVICES);
  const [stylists, setStylists] = useState(FALLBACK_STYLISTS);
  const [audience, setAudience] = useState("men");
  const hero = HERO[audience];
  const [color, setColor] = useState(HAIR_COLORS[1]);
  const [texture, setTexture] = useState(TEXTURES[0]);
  const [density, setDensity] = useState(DENSITIES[2]);
  const look = useMemo(
    () => ({ color, curl: texture.curl, density: density.density }),
    [color, texture, density]
  );
  const labMessage = `Hi Jainil Hair Studio! I designed a look on your website: ${color.label}, ${texture.label.toLowerCase()}, ${density.label.toLowerCase()} density. I'd like a consultation.`;
  const pageRef = useRef(null);
  const labRef = useRef(null);
  const heroRef = useRef(null);
  const strandRef = useRef(null);

  // Headings and photos unveil once as they arrive
  useEffect(() => {
    if (!("IntersectionObserver" in window)) return undefined;
    const page = pageRef.current;
    const items = page.querySelectorAll(".jl-h2, .jl-journey li img, .jl-anatomy img, .jl-voices figure, .jl-quiz h2, .jl-branches article");
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => {
        if (e.isIntersecting) {
          e.target.classList.add("is-in");
          io.unobserve(e.target);
        }
      }),
      { rootMargin: "0px 0px -8% 0px" }
    );
    items.forEach((el) => { el.classList.add("jl-veil"); io.observe(el); });
    return () => io.disconnect();
  }, []);

  // One strand grows down the journey as it scrolls into view
  useEffect(() => {
    const el = strandRef.current;
    const onScroll = () => {
      const r = el.getBoundingClientRect();
      const done = (window.innerHeight * 0.7 - r.top) / r.height;
      el.style.setProperty("--grown", Math.min(1, Math.max(0, done)).toFixed(4));
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  useEffect(() => {
    api.get("/services")
      .then((res) => {
        const visible = Array.isArray(res.data) ? res.data.filter((s) => !s.hide_on_website) : [];
        if (visible.length > 0) setServices(visible.slice(0, 6));
      })
      .catch(() => {});

    api.get("/stylists")
      .then((res) => {
        if (Array.isArray(res.data) && res.data.length > 0) setStylists(res.data.slice(0, 3));
      })
      .catch(() => {});
  }, []);

  return (
    <div data-testid="landing-page" className="jl" ref={pageRef}>
      {/* Hero: the hair parts as you scroll */}
      <section className="jl-hero" ref={heroRef}>
        <div className="jl-stage">
          <div className="jl-portrait">
            {Object.entries(HERO).map(([key, h]) => (
              <img
                key={key}
                src={h.image}
                alt={audience === key ? h.alt : ""}
                aria-hidden={audience !== key}
                className={audience === key ? "is-on" : ""}
              />
            ))}
          </div>
          <HairCurtain sectionRef={heroRef} look={look} />

          <h1>
            <span className="jl-nice">Nice hair.</span>{" "}
            <span className="jl-know"><span>Nobody</span> <span>has to know.</span></span>
          </h1>

          <p className="jl-hint" aria-hidden="true">Scroll to part it</p>

          <div className="jl-hero-foot">
            <div className="jl-hero-foot-l">
              <div className="jl-toggle" role="group" aria-label="Choose who it is for">
                {Object.entries(HERO).map(([key, h]) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={audience === key}
                    data-testid={`hero-toggle-${key}`}
                    onClick={() => setAudience(key)}
                  >
                    {h.label}
                  </button>
                ))}
              </div>
              <p>{hero.desc}</p>
            </div>
            <div className="jl-hero-foot-r">
              <Swatches value={color} onChange={setColor} />
              <Link to={hero.cta.link} className="jl-textlink" data-testid="hero-explore">{hero.cta.text}</Link>
              <Link to="/book" className="jl-btn" data-testid="hero-book">Book confidential trial</Link>
            </div>
          </div>
        </div>
      </section>

      {/* Numbers, said as one sentence */}
      <section className="jl-section jl-statement">
        <div className="jl-wrap">
          <ScrollWords text={STATEMENT} />
        </div>
      </section>

      {/* Men and women */}
      <section className="jl-doors">
        <Link to="/men" className="jl-door" data-testid="door-men">
          <img src="/assets/landing/men_after.webp" alt="" loading="lazy" style={{ objectPosition: "50% 15%" }} />
          <div>
            <h2>Men</h2>
            <p>Undetectable Swiss lace, poly skin hairlines and active lifestyle durability.</p>
          </div>
        </Link>
        <Link to="/women" className="jl-door" data-testid="door-women">
          <img src="/assets/landing/studio-women.webp" alt="" loading="lazy" style={{ objectPosition: "52% 50%" }} />
          <div>
            <h2>Women</h2>
            <p>100% private suites, silk-base partings and gentle tension-free volume.</p>
          </div>
        </Link>
      </section>

      {/* Journey, hung on a single strand */}
      <section className="jl-section">
        <div className="jl-wrap">
          <h2 className="jl-h2">Strand by strand, <em>this is how it goes.</em></h2>
          <div className="jl-journey" ref={strandRef}>
            <svg viewBox="0 0 100 400" preserveAspectRatio="none" aria-hidden="true">
              <path d="M50 0 C90 40 90 70 50 100 S10 160 50 200 S90 260 50 300 S20 370 50 400" vectorEffect="non-scaling-stroke" />
              <path d="M50 0 C84 42 85 72 52 101 S15 158 52 201 S85 262 53 301 S26 368 58 400" vectorEffect="non-scaling-stroke" />
              <path d="M50 0 C95 38 94 68 48 99 S5 162 48 199 S95 258 48 299 S14 372 43 400" vectorEffect="non-scaling-stroke" />
            </svg>
            <ol>
              {STEPS.map((s, i) => (
                <li key={s.title}>
                  <img src={s.image} alt="" loading="lazy" />
                  <div>
                    <span className="jl-num">{i + 1}</span>
                    <h3>{s.title}</h3>
                    <p>{s.desc}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      <Transformations />

      {/* Design your hair */}
      <section className="jl-lab" ref={labRef}>
        <HairCurtain sectionRef={labRef} look={look} hanging />
        <div className="jl-wrap">
          <div className="jl-lab-panel">
            <h2 className="jl-h2">Design yours.</h2>
            <p>Pick a shade, a texture and a density, then run your hand through it. We match the final piece to your own hair in the studio.</p>
            <div className="jl-lab-row">
              <span>{color.label}</span>
              <Swatches value={color} onChange={setColor} />
            </div>
            {[
              ["Texture", TEXTURES, texture, setTexture],
              ["Density", DENSITIES, density, setDensity],
            ].map(([name, options, value, set]) => (
              <div className="jl-lab-row" key={name}>
                <span>{name}</span>
                <div className="jl-choice" role="group" aria-label={name}>
                  {options.map((o) => (
                    <button
                      key={o.id}
                      type="button"
                      aria-pressed={value.id === o.id}
                      data-testid={`hair-${name.toLowerCase()}-${o.id}`}
                      onClick={() => set(o)}
                    >
                      {o.label}
                    </button>
                  ))}
                </div>
              </div>
            ))}
            <a
              className="jl-btn"
              href={`https://wa.me/917779055771?text=${encodeURIComponent(labMessage)}`}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="lab-whatsapp"
            >
              <MessageCircle size={18} /> Send this look to the studio
            </a>
          </div>
        </div>
      </section>

      {/* Anatomy */}
      <section className="jl-section">
        <div className="jl-wrap">
          <h2 className="jl-h2">Look closer. <em>You still won't see it.</em></h2>
          <div className="jl-anatomy">
            <img src="/assets/landing/system2.webp" alt="Hair system made from natural dark hair" loading="lazy" />
            <dl>
              {MATERIALS.map((m) => (
                <div key={m.title}>
                  <dt>{m.title}</dt>
                  <dd>{m.desc}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </section>

      {/* Services */}
      <section className="jl-section jl-dark">
        <div className="jl-wrap">
          <div className="jl-row">
            <h2 className="jl-h2">On the menu</h2>
            <Link to="/services" className="jl-textlink" data-testid="view-all-services">View all services</Link>
          </div>
          <ul className="jl-menu">
            {services.map((srv) => (
              <li key={srv.id}>
                <Link to="/book" state={{ service: srv }}>
                  <h3>{srv.name}</h3>
                  <span>{durationOf(srv)}{srv.service_for ? `, ${srv.service_for}` : ""}</span>
                  <b>Book</b>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Quiz */}
      <section className="jl-section jl-quiz">
        <div className="jl-wrap">
          <h2>Where is it thinning?</h2>
          <p>
            Answer 4 simple questions about your hair density, crown area and daily activity. You'll get a recommended
            base material, density and maintenance schedule in about 2 minutes.
          </p>
          <Link to="/consultancy" className="jl-btn" data-testid="start-quiz">Start the hair quiz</Link>
        </div>
      </section>

      {/* Specialists */}
      <section className="jl-section">
        <div className="jl-wrap">
          <h2 className="jl-h2">The hands <em>behind it</em></h2>
          <div className="jl-team">
            {stylists.map((st) => (
              <article key={st.id}>
                {st.image_url && <img src={st.image_url} alt={st.name} loading="lazy" />}
                <h3>{st.name}</h3>
                <p className="jl-role">{st.role}</p>
                <p>{st.bio}</p>
                <Link to="/book" className="jl-textlink">Book with {st.name.split(" ")[0]}</Link>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Testimonials */}
      <section className="jl-section jl-voices">
        <div className="jl-wrap">
          <h2 className="jl-h2">What they <em>will</em> tell you</h2>
          {TESTIMONIALS.map((rev) => (
            <figure key={rev.name}>
              <blockquote>{rev.quote}</blockquote>
              <figcaption>
                <strong>{rev.name}</strong>
                {rev.treatment}, {rev.location}
                <span className="jl-stars" role="img" aria-label={`${rev.stars} out of 5 stars`}>
                  {[...Array(rev.stars)].map((_, i) => <Star key={i} size={15} />)}
                </span>
              </figcaption>
            </figure>
          ))}
        </div>
      </section>

      {/* Locations */}
      <section className="jl-section jl-dark">
        <div className="jl-wrap">
          <h2 className="jl-h2">Come in quietly.</h2>
          <div className="jl-branches">
            {BRANCHES.map((b) => (
              <article key={b.id}>
                <h3>{b.name.replace(" Branch", "")}</h3>
                <p className="jl-role">{b.tag}</p>
                <ul>
                  <li><MapPin size={17} /><a href={b.mapUrl} target="_blank" rel="noopener noreferrer">{b.address}</a></li>
                  <li><Phone size={17} /><a href={`tel:${b.phone.replace(/\s/g, "")}`}>{b.phone}</a></li>
                  <li><Clock size={17} /><span>{b.hours}</span></li>
                  {b.features.map((f) => <li key={f}><Check size={17} /><span>{f}</span></li>)}
                </ul>
                <div className="jl-actions">
                  <Link to="/book" className="jl-btn">Book at {b.name.replace(" Branch", "")}</Link>
                  <a href={WHATSAPP_URL} target="_blank" rel="noopener noreferrer" className="jl-textlink">
                    <MessageCircle size={16} /> WhatsApp
                  </a>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
