import React, { useState } from "react";

const SETS = [
  {
    id: "men",
    label: "Men's hair system",
    before: "/assets/landing/men_before.webp",
    after: "/assets/landing/men_after.webp",
    desc: "Non-surgical breathable hair patch system with seamless frontal hairline integration.",
  },
  {
    id: "women-crown",
    label: "Women's crown topper",
    before: "/assets/landing/new_before.webp",
    after: "/assets/landing/new_after.webp",
    desc: "Undetectable silk-base crown integration providing complete scalp coverage with zero tension.",
  },
  {
    id: "women-volume",
    label: "Women's volume & styling",
    before: "/assets/landing/before_indian.webp",
    after: "/assets/landing/after_indian.webp",
    desc: "Bespoke volumizing restoration and artisanal styling in our private suites.",
  },
];

export default function Transformations() {
  const [activeId, setActiveId] = useState("men");
  const [position, setPosition] = useState(50);
  const current = SETS.find((s) => s.id === activeId);

  return (
    <section className="jl-compare-section">
      <div className="jl-compare" style={{ "--pos": `${position}%` }}>
        <img src={current.after} alt={`${current.label}, after`} draggable={false} />
        <img className="jl-compare-before" src={current.before} alt={`${current.label}, before`} draggable={false} />
        <span className="jl-word jl-word-l" style={{ opacity: position < 25 ? 0 : 1 }}>Before</span>
        <span className="jl-word jl-word-r" style={{ opacity: position > 75 ? 0 : 1 }}>After</span>
        {/* The handle is a comb */}
        <svg className="jl-comb" viewBox="0 0 64 400" aria-hidden="true">
          <rect x="0" y="0" width="22" height="400" rx="11" />
          {Array.from({ length: 36 }, (_, i) => (
            <rect key={i} x="16" y={12 + i * 10.6} width={i < 18 ? 46 : 40} height={i < 18 ? 5 : 3.4} rx="2" />
          ))}
        </svg>
        <input
          type="range"
          min="0"
          max="100"
          value={position}
          onChange={(e) => setPosition(Number(e.target.value))}
          aria-label="Compare before and after"
        />
      </div>
      <div className="jl-compare-side">
        <h2 className="jl-h2">Comb across. <em>Watch it come back.</em></h2>
        <div className="jl-picker">
          {SETS.map((s) => (
            <button
              key={s.id}
              type="button"
              aria-pressed={s.id === activeId}
              data-testid={`transformation-${s.id}`}
              onClick={() => {
                setActiveId(s.id);
                setPosition(50);
              }}
            >
              <span>{s.label}</span>
              {s.id === activeId && <small>{s.desc}</small>}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
