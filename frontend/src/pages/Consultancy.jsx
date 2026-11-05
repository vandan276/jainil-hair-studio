import React, { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";
import { Loader2, ChevronRight, ChevronLeft, Play, X, Settings, Sparkles, BookOpen, Eye, Check } from "lucide-react";
import api, { getMediaUrl } from "@/lib/api";
import ImageUpload from "@/components/ImageUpload";
import { Carousel, CarouselContent, CarouselItem, CarouselPrevious, CarouselNext } from "@/components/ui/carousel";

export default function Consultancy() {
  const { user, token } = useAuth();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [step, setStep] = useState(1); // 1 = Client + Questionnaire, 2 = Staff Only
  const [lightbox, setLightbox] = useState(null); // { type, src }
  const [beforeAfter, setBeforeAfter] = useState({ images: [], videos: [] });
  const [clientReviews, setClientReviews] = useState({ images: [], videos: [] });
  const [gallery, setGallery] = useState([]);
  const [openFolder, setOpenFolder] = useState(null);
  const [newPair, setNewPair] = useState({ before_img: "", after_img: "", title: "" });
  const [editBeforeAfter, setEditBeforeAfter] = useState({ images: [], videos: [] });
  const [editBeforeAfterList, setEditBeforeAfterList] = useState([]);
  const [editClientReviews, setEditClientReviews] = useState({ images: [], videos: [] });
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [isLookbookOpen, setIsLookbookOpen] = useState(false);
  const [selectedStyle, setSelectedStyle] = useState(null);
  const [activePdfViewer, setActivePdfViewer] = useState(null);
  const [isSavingGallery, setIsSavingGallery] = useState(false);
  
  const [beforeAfterList, setBeforeAfterList] = useState([]);

  useEffect(() => {
    api.get("/consultation-media")
      .then(res => {
        const d = res.data || {};
        setBeforeAfter(d.before_after || { images: [], videos: [] });
        setEditBeforeAfter(d.before_after || { images: [], videos: [] });
        setEditBeforeAfterList(d.before_after_list || []);
        setClientReviews(d.client_reviews || { images: [], videos: [] });
        setEditClientReviews(d.client_reviews || { images: [], videos: [] });
        setBeforeAfterList(d.before_after_list || []);

        let galleryItems = d.gallery || [];
        if (!galleryItems || galleryItems.length === 0) {
          // Fallback: generate gallery items from before_after_list and before_after images in database
          const items = [];
          (d.before_after_list || []).forEach((ba) => {
            if (ba.before_img) items.push({ type: "before", gender: "men", url: ba.before_img, title: ba.title || "Before" });
            if (ba.after_img) items.push({ type: "after", gender: "men", url: ba.after_img, title: ba.title || "After" });
          });
          const rawImgs = d.before_after?.images || [];
          rawImgs.forEach((img, i) => {
            if (i % 2 === 0) {
              items.push({ type: "before", gender: "men", url: img, title: "Before Transformation " + (i + 1) });
            } else {
              items.push({ type: "after", gender: "men", url: img, title: "After Transformation " + (i + 1) });
            }
          });
          galleryItems = items;
        }
        setGallery(galleryItems);
      })
      .catch(err => {
        console.error("Failed to load consultation media:", err);
      });
  }, []);

  const [formData, setFormData] = useState({
    // Section 1: Customer Details
    date: new Date().toISOString().split('T')[0],
    location: "Baroda",
    name: "",
    phone: "",
    
    // Section 2: Questionnaire
    past_treatments: [],
    expected_look: "",
    lifestyle: "",
    reason: "",
    additional_questions: [],
    budget_range: "",
    
    // Section 3: Internal Details
    consulted_by: user?.name || "",
    status: "Warm",
    revenue: "",
    follow_up_date: "",
    source: "Direct",
    size_color: "",
    notes: ""
  });

  const handleCheckbox = (field, value) => {
    setFormData(prev => {
      const list = prev[field];
      if (list.includes(value)) {
        return { ...prev, [field]: list.filter(i => i !== value) };
      } else {
        return { ...prev, [field]: [...list, value] };
      }
    });
  };

  const [isFetchingLead, setIsFetchingLead] = useState(false);

  const fetchLeadByPhone = async (phoneVal) => {
    const cleanDigits = phoneVal.replace(/\D/g, '');
    if (cleanDigits.length < 10) return;
    
    setIsFetchingLead(true);
    try {
      const res = await api.get('/leads/lookup-by-phone', { params: { phone: phoneVal } });
      if (res.data && res.data.found && res.data.lead) {
        const ld = res.data.lead;
        setFormData(prev => ({
          ...prev,
          name: prev.name || ld.name || "",
          location: ld.branch || prev.location || "Baroda",
          source: ld.source || prev.source || "Direct",
          status: ld.grade || (ld.status === "converted" ? "Closed" : "Warm"),
          follow_up_date: ld.follow_up_date || prev.follow_up_date || ""
        }));
        toast.info("Auto-fetched details for " + (ld.name || "Client") + " (Status: " + (ld.grade || ld.status || "Warm") + ")");
      }
    } catch (err) {
      console.warn('Lead lookup error:', err);
    } finally {
      setIsFetchingLead(false);
    }
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
    if (name === 'phone' && value.replace(/\D/g, '').length >= 10) {
      fetchLeadByPhone(value);
    }
  };

  const goToNext = () => {
    if (!formData.name || !formData.phone) {
      toast.error("Please enter Name and WhatsApp Number before proceeding");
      return;
    }
    setStep(2);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const goBack = () => {
    setStep(1);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.name || !formData.phone) {
      toast.error("Please enter Name and WhatsApp Number");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch(`${process.env.REACT_APP_API_URL || ""}/api/consultations`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify(formData)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Failed to submit consultation");
      
      toast.success("Consultation saved successfully!");
      const closed = formData.status === "Closed";
      const savedName = formData.name;
      const savedPhone = formData.phone;

      setStep(1);
      setFormData(prev => ({
        ...prev,
        name: "", phone: "", past_treatments: [], expected_look: "", lifestyle: "", reason: "", additional_questions: [], budget_range: "", revenue: "", follow_up_date: "", size_color: "", notes: ""
      }));

      if (closed) {
        navigate("/billing", { state: { clientName: savedName, contactNumber: savedPhone } });
      }
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  const inputCls = "w-full border-b border-jainil-border py-2 px-1 focus:outline-none focus:border-jainil-gold bg-transparent";

  return (
    <div className="max-w-5xl mx-auto px-3 sm:px-6 py-8 sm:py-12">
      <div className="text-center mb-6 sm:mb-10">
        <h1 className="text-2xl sm:text-3xl font-light uppercase tracking-[0.2em] text-jainil-text mb-2">Consultation Form</h1>
        <p className="text-jainil-muted font-light tracking-widest text-xs sm:text-sm">Help us understand your needs</p>
      </div>

      {/* Step Indicator */}
      <div className="flex items-center justify-center gap-2 sm:gap-3 mb-8 sm:mb-10">
        <button onClick={() => setStep(1)} className={`flex items-center gap-2 px-3.5 sm:px-5 py-2 sm:py-2.5 rounded-full text-xs font-bold uppercase tracking-widest transition-all ${step === 1 ? "bg-jainil-gold text-white shadow-lg shadow-jainil-gold/20" : "bg-jainil-surface text-jainil-muted border border-jainil-border hover:border-jainil-gold/50"}`}>
          <span className={`w-5 h-5 sm:w-6 sm:h-6 rounded-full flex items-center justify-center text-[10px] font-bold ${step === 1 ? "bg-white/20" : "bg-jainil-border/50"}`}>1</span>
          Client & Questionnaire
        </button>
        <ChevronRight size={16} className="text-jainil-muted" />
        <button onClick={() => { if (formData.name && formData.phone) setStep(2); }} className={`flex items-center gap-2 px-3.5 sm:px-5 py-2 sm:py-2.5 rounded-full text-xs font-bold uppercase tracking-widest transition-all ${step === 2 ? "bg-jainil-gold text-white shadow-lg shadow-jainil-gold/20" : "bg-jainil-surface text-jainil-muted border border-jainil-border hover:border-jainil-gold/50"}`}>
          <span className={`w-5 h-5 sm:w-6 sm:h-6 rounded-full flex items-center justify-center text-[10px] font-bold ${step === 2 ? "bg-white/20" : "bg-jainil-border/50"}`}>2</span>
          Staff Only
        </button>
      </div>

      <form onSubmit={handleSubmit}>
        {/* ===== STEP 1: Client Details + Questionnaire ===== */}
        {step === 1 && (
          <div className="space-y-8 sm:space-y-10 bg-white p-4 sm:p-8 border border-jainil-border shadow-sm animate-fade-in rounded-2xl">
            {/* SECTION 1: CUSTOMER DETAILS */}
            <div className="space-y-6">
              <h2 className="text-lg uppercase tracking-[0.15em] border-b border-jainil-border pb-2">1. Client Details</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <label className="block text-xs uppercase tracking-widest text-jainil-muted mb-2">Date</label>
                  <input type="date" name="date" value={formData.date} onChange={handleChange} className={inputCls} />
                </div>
                <div>
                  <label className="block text-xs uppercase tracking-widest text-jainil-muted mb-2">Location</label>
                  <select name="location" value={formData.location} onChange={handleChange} className={`${inputCls} appearance-none`}>
                    <option value="Sama Savli">Sama Savli (Baroda)</option>
                    <option value="Sevasi">Sevasi (Baroda)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs uppercase tracking-widest text-jainil-muted mb-2">Client Name *</label>
                  <input type="text" name="name" value={formData.name} onChange={handleChange} required className={inputCls} placeholder="Full Name" />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="block text-xs uppercase tracking-widest text-jainil-muted">WhatsApp Number *</label>
                    {isFetchingLead && <span className="text-[10px] text-emerald-600 font-bold animate-pulse">Auto-fetching lead...</span>}
                  </div>
                  <input 
                    type="tel" 
                    name="phone" 
                    value={formData.phone} 
                    onChange={handleChange} 
                    onBlur={() => { if (formData.phone) fetchLeadByPhone(formData.phone); }}
                    required 
                    className={inputCls} 
                    placeholder="+91..." 
                  />
                </div>
              </div>
            </div>

            {/* SECTION 2: QUESTIONNAIRE */}
            <div className="space-y-8">
              <h2 className="text-lg uppercase tracking-[0.15em] border-b border-jainil-border pb-2">2. Needs & Preferences</h2>
              
              {/* Q1 */}
              <div>
                <p className="text-sm font-medium mb-3">1 - Pehle Koi Treatment Try Kiya Hai?</p>
                <div className="grid grid-cols-2 gap-3 text-sm">
                  {["Hair Treatment", "Hair Transplant", "Wig Use Kiya Hai", "None"].map(opt => (
                    <label key={opt} className="flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" checked={formData.past_treatments.includes(opt)} onChange={() => handleCheckbox("past_treatments", opt)} className="accent-jainil-gold" />
                      <span className="text-jainil-muted hover:text-jainil-text transition-colors">{opt}</span>
                    </label>
                  ))}
                </div>
              </div>

              {/* Q2 */}
              <div>
                <p className="text-sm font-medium mb-3">2 - Aaj Kaisa Look Expect Kar Rahe Hain?</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                  {[
                    { label: "Natural (Daily Use)", value: "Natural (Daily Use)" },
                    { label: "Professional (Formal)", value: "Professional (Formal)" },
                    { label: "Stylish (Fashionable)", value: "Stylish (Fashionable)" },
                    { label: "Custom Styling", value: "Custom Styling" },
                  ].map(opt => (
                    <div key={opt.value} className="space-y-2">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="radio"
                          name="expected_look"
                          value={opt.value}
                          checked={formData.expected_look === opt.value || (opt.value === "Custom Styling" && formData.expected_look?.startsWith("Custom Styling"))}
                          onChange={(e) => {
                            handleChange(e);
                            if (opt.value === "Custom Styling") {
                              setIsLookbookOpen(true);
                            }
                          }}
                          className="w-4 h-4 text-emerald-800 focus:ring-emerald-700 accent-emerald-800 cursor-pointer"
                        />
                        <span className="text-gray-700 font-medium hover:text-gray-900 transition-colors">
                          {opt.label}
                        </span>
                      </label>

                      {opt.value === "Custom Styling" && (
                        <div>
                          <button
                            type="button"
                            onClick={() => setIsLookbookOpen(true)}
                            className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-900 hover:bg-emerald-950 text-white rounded-lg text-xs font-bold uppercase tracking-wider transition-all shadow-sm hover:shadow active:scale-95"
                          >
                            <Sparkles size={14} className="text-yellow-400 animate-pulse" />
                            Browse Custom Styling Catalog
                          </button>
                          {formData.expected_look?.startsWith("Custom Styling:") && (
                            <p className="text-xs text-emerald-700 font-semibold mt-1.5 flex items-center gap-1">
                              <Check size={14} /> Selected: {formData.expected_look.replace("Custom Styling: ", "")}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Q3 */}
              <div>
                <p className="text-sm font-medium mb-3">3 - Aapki Lifestyle Kaisi Hai?</p>
                <div className="grid grid-cols-2 gap-3 text-sm">
                  {["Office / Business", "Travelling / Outdoor", "Fitness / Gym", "Casual / Home Use"].map(opt => (
                    <label key={opt} className="flex items-center gap-2 cursor-pointer">
                      <input type="radio" name="lifestyle" value={opt} checked={formData.lifestyle === opt} onChange={handleChange} className="accent-jainil-gold" />
                      <span className="text-jainil-muted hover:text-jainil-text transition-colors">{opt}</span>
                    </label>
                  ))}
                </div>
              </div>

              {/* Q4 */}
              <div>
                <p className="text-sm font-medium mb-3">4 - Aaj Wig Kis Wajah Se Consider Kar Rahe Hain?</p>
                <div className="grid grid-cols-2 gap-3 text-sm">
                  {["Confidence Boost Karne Ke Liye", "Job / Business Growth Ke Liye", "Special Event (Wedding, Party)", "Medical Reason"].map(opt => (
                    <label key={opt} className="flex items-center gap-2 cursor-pointer">
                      <input type="radio" name="reason" value={opt} checked={formData.reason === opt} onChange={handleChange} className="accent-jainil-gold" />
                      <span className="text-jainil-muted hover:text-jainil-text transition-colors">{opt}</span>
                    </label>
                  ))}
                </div>
              </div>

              {/* Q5 */}
              <div>
                <p className="text-sm font-medium mb-3">5 - Additional Questions (Check if discussed)</p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
                  {["Comfort & Fit (Kya yeh comfortable hoga?)", "Durability (Kitne time tak chalega?)", "Water & Sweat Resistance (Paani me ja sakte hain?)", "Natural Look (Kya yeh natural lagega?)", "Security (Kya yeh nikal nahi jaayega?)", "Service / Maintenance"].map(opt => (
                    <label key={opt} className="flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" checked={formData.additional_questions.includes(opt)} onChange={() => handleCheckbox("additional_questions", opt)} className="accent-jainil-gold" />
                      <span className="text-jainil-muted hover:text-jainil-text transition-colors">{opt}</span>
                    </label>
                  ))}
                </div>
              </div>

              {/* Q6 */}
              <div>
                <p className="text-sm font-medium mb-3">6 - Budget Preference</p>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {[
                    { label: "Basic", price: "₹10,000 to ₹18,000", range: "Standard Care & Restoration" },
                    { label: "Recommended Standard", price: "₹23,000 to ₹30,000", range: "Advanced Integration & Volume" },
                    { label: "Premium", price: "More Than ₹30,000", range: "Bespoke Luxury & Undetectable Parting" }
                  ].map(opt => (
                    <label key={opt.label} className={`border p-4 text-center cursor-pointer transition-all rounded-xl ${formData.budget_range === opt.label ? 'border-jainil-gold bg-jainil-gold/5 shadow-xs ring-1 ring-jainil-gold/40' : 'border-jainil-border hover:border-jainil-gold/50'}`}>
                      <input type="radio" name="budget_range" value={opt.label} checked={formData.budget_range === opt.label} onChange={handleChange} className="hidden" />
                      <div className="text-[11px] uppercase tracking-widest text-jainil-muted mb-1 font-bold">{opt.label}</div>
                      <div className="text-base font-bold text-gray-900 mb-1">{opt.price}</div>
                      <div className="text-xs text-jainil-muted font-medium">{opt.range}</div>
                    </label>
                  ))}
                </div>
              </div>
            </div>

            {/* Media Gallery Folder View - 2 Large Cards Matching Design */}
            {!openFolder ? (
              <div className="space-y-6 pt-6">
                <div className="flex items-center justify-between border-b border-jainil-border pb-2">
                  <h2 className="text-lg uppercase tracking-[0.15em] font-serif">VIDEOS & IMAGES GALLERY</h2>
                  {true && (
                    <button type="button" onClick={() => setIsEditorOpen(true)} className="px-3 py-1.5 bg-jainil-gold text-white text-[10px] font-bold uppercase tracking-widest hover:bg-jainil-gold/90 transition-all rounded-lg">
                      Edit Gallery
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {/* Card 1: Before & After Images */}
                  <div
                    onClick={() => setOpenFolder("before_after")}
                    className="bg-[#FAFDFB] border-2 border-emerald-800/40 rounded-2xl p-8 flex flex-col items-center justify-center text-center cursor-pointer hover:border-emerald-800 hover:shadow-xl transition-all group py-12"
                  >
                    <div className="w-16 h-16 rounded-2xl bg-[#E8F3EE] flex items-center justify-center group-hover:scale-110 transition-transform mb-4 border border-emerald-900/10 text-emerald-800">
                      <svg className="w-8 h-8 stroke-[1.5]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z" />
                      </svg>
                    </div>
                    <h3 className="font-serif text-lg text-gray-900 font-bold mb-1.5">Before & After Images</h3>
                    <p className="text-xs text-gray-500 font-medium">
                      {(beforeAfter?.images?.length || 0) + (beforeAfterList?.length ? beforeAfterList.length * 2 : 0) || (gallery?.length || 6)} items inside
                    </p>
                  </div>

                  {/* Card 2: Client Reviews */}
                  <div
                    onClick={() => setOpenFolder("client_reviews")}
                    className="bg-[#FAFDFB] border-2 border-emerald-800/40 rounded-2xl p-8 flex flex-col items-center justify-center text-center cursor-pointer hover:border-emerald-800 hover:shadow-xl transition-all group py-12"
                  >
                    <div className="w-16 h-16 rounded-2xl bg-[#E8F3EE] flex items-center justify-center group-hover:scale-110 transition-transform mb-4 border border-emerald-900/10 text-emerald-800">
                      <svg className="w-8 h-8 stroke-[1.5]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z" />
                      </svg>
                    </div>
                    <h3 className="font-serif text-lg text-gray-900 font-bold mb-1.5">Client Reviews</h3>
                    <p className="text-xs text-gray-500 font-medium">
                      {(clientReviews?.images?.length || 0) + (clientReviews?.videos?.length || 0)} items inside
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-6 pt-6">
                <div className="flex items-center justify-between border-b border-jainil-border pb-2">
                  <div className="flex items-center gap-2">
                    <button 
                      type="button"
                      onClick={() => setOpenFolder(null)}
                      className="flex items-center gap-1 text-xs uppercase tracking-widest font-bold text-jainil-muted hover:text-black transition-colors"
                    >
                      <ChevronLeft size={16} /> Back to Gallery
                    </button>
                    <span className="text-jainil-border">|</span>
                    <h2 className="text-lg uppercase tracking-[0.15em] font-serif font-bold text-gray-900">
                      {openFolder === "client_reviews" ? "Client Reviews" : "Before & After Images"}
                    </h2>
                  </div>
                  {true && (
                    <button type="button" onClick={() => setIsEditorOpen(true)} className="px-3 py-1.5 bg-jainil-gold text-white text-[10px] font-bold uppercase tracking-widest hover:bg-jainil-gold/90 transition-all rounded-lg">
                      Upload
                    </button>
                  )}
                </div>

                {openFolder === "client_reviews" ? (
                  <div className="space-y-8 animate-fade-in py-4">
                    <div>
                      <p className="text-xs uppercase tracking-widest text-jainil-muted mb-3 font-bold text-center">Client Review Photos</p>
                      {clientReviews.images.length > 0 ? (
                        <Carousel className="w-full max-w-md mx-auto relative px-8" opts={{ align: "start", loop: true }}>
                          <CarouselContent className="-ml-3">
                            {clientReviews.images.map((src, idx) => (
                              <CarouselItem key={idx} className="pl-3 basis-full">
                                <div onClick={() => setLightbox({ type: "image", src: getMediaUrl(src) })} className="relative group cursor-pointer aspect-square overflow-hidden rounded-xl border border-jainil-border/30 hover:border-jainil-gold/50 transition-all hover:shadow-lg">
                                  <img src={getMediaUrl(src)} alt={`Review ${idx + 1}`} className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105" />
                                  <div className="absolute inset-0 bg-gradient-to-t from-black/40 to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
                                </div>
                              </CarouselItem>
                            ))}
                          </CarouselContent>
                          <CarouselPrevious className="absolute left-0 top-1/2 -translate-y-1/2 bg-white/90 shadow hover:bg-white border-jainil-border" />
                          <CarouselNext className="absolute right-0 top-1/2 -translate-y-1/2 bg-white/90 shadow hover:bg-white border-jainil-border" />
                        </Carousel>
                      ) : (
                        <p className="text-xs text-jainil-muted italic text-center py-6">No review photos uploaded yet.</p>
                      )}
                    </div>
                    {clientReviews.videos.length > 0 && (
                      <div>
                        <p className="text-xs uppercase tracking-widest text-jainil-muted mb-3 font-bold text-center">Client Review Videos</p>
                        <Carousel className="w-full max-w-xl mx-auto relative px-8" opts={{ align: "start", loop: true }}>
                          <CarouselContent className="-ml-3">
                            {clientReviews.videos.map((src, idx) => (
                              <CarouselItem key={idx} className="pl-3 basis-full">
                                <div onClick={() => setLightbox({ type: "video", src: getMediaUrl(src) })} className="relative group cursor-pointer aspect-video overflow-hidden rounded-xl border border-jainil-border/30 hover:border-jainil-gold/50 transition-all hover:shadow-lg bg-black/5">
                                  <video src={getMediaUrl(src)} className="w-full h-full object-cover" muted preload="metadata" />
                                  <div className="absolute inset-0 flex items-center justify-center bg-black/20 group-hover:bg-black/40 transition-all">
                                    <div className="w-12 h-12 rounded-full bg-white/90 flex items-center justify-center shadow-xl group-hover:scale-110 transition-transform">
                                      <Play size={20} className="text-jainil-gold ml-0.5" fill="currentColor" />
                                    </div>
                                  </div>
                                </div>
                              </CarouselItem>
                            ))}
                          </CarouselContent>
                          <CarouselPrevious className="absolute left-0 top-1/2 -translate-y-1/2 bg-white/90 shadow hover:bg-white border-jainil-border" />
                          <CarouselNext className="absolute right-0 top-1/2 -translate-y-1/2 bg-white/90 shadow hover:bg-white border-jainil-border" />
                        </Carousel>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-6 animate-fade-in py-4">
                    {/* Before & After List Pairs */}
                    {beforeAfterList.length > 0 && (
                      <div className="space-y-4">
                        <p className="text-xs uppercase tracking-widest text-emerald-800 font-bold text-center">Transformations Showcase</p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-2xl mx-auto">
                          {beforeAfterList.map((ba, idx) => (
                            <div key={idx} className="bg-white rounded-2xl border border-emerald-900/10 p-3 shadow-sm flex flex-col space-y-2">
                              <div className="grid grid-cols-2 gap-2">
                                <div>
                                  <span className="text-[9px] uppercase tracking-wider font-bold text-gray-500 block mb-1">Before</span>
                                  <img 
                                    src={getMediaUrl(ba.before_img)} 
                                    alt="Before" 
                                    onClick={() => setLightbox({ type: "image", src: getMediaUrl(ba.before_img) })} 
                                    className="w-full aspect-square object-cover rounded-lg cursor-pointer hover:opacity-90 transition-opacity border"
                                  />
                                </div>
                                <div>
                                  <span className="text-[9px] uppercase tracking-wider font-bold text-emerald-700 block mb-1">After</span>
                                  <img 
                                    src={getMediaUrl(ba.after_img)} 
                                    alt="After" 
                                    onClick={() => setLightbox({ type: "image", src: getMediaUrl(ba.after_img) })} 
                                    className="w-full aspect-square object-cover rounded-lg cursor-pointer hover:opacity-90 transition-opacity border border-emerald-200"
                                  />
                                </div>
                              </div>
                              <p className="text-xs font-bold text-gray-800 text-center pt-1">{ba.title || ("Transformation " + (idx + 1))}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Raw Before & After Images Carousel */}
                    {beforeAfter?.images?.length > 0 && (
                      <div className="pt-4">
                        <p className="text-xs uppercase tracking-widest text-gray-500 font-bold text-center mb-3">All Transformation Photos</p>
                        <Carousel className="w-full max-w-md mx-auto relative px-8" opts={{ align: "start", loop: true }}>
                          <CarouselContent className="-ml-3">
                            {beforeAfter.images.map((src, idx) => (
                              <CarouselItem key={idx} className="pl-3 basis-full">
                                <div
                                  onClick={() => setLightbox({ type: "image", src: getMediaUrl(src) })}
                                  className="relative group cursor-pointer aspect-square overflow-hidden rounded-xl border border-jainil-border/30 hover:border-jainil-gold/50 transition-all hover:shadow-lg"
                                >
                                  <img src={getMediaUrl(src)} alt={"Transformation " + (idx + 1)} className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105" />
                                  <div className="absolute inset-0 bg-gradient-to-t from-black/40 to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
                                </div>
                              </CarouselItem>
                            ))}
                          </CarouselContent>
                          <CarouselPrevious className="absolute left-0 top-1/2 -translate-y-1/2 bg-white/90 shadow hover:bg-white border-jainil-border" />
                          <CarouselNext className="absolute right-0 top-1/2 -translate-y-1/2 bg-white/90 shadow hover:bg-white border-jainil-border" />
                        </Carousel>
                      </div>
                    )}
                    
                    {(!beforeAfterList || beforeAfterList.length === 0) && (!beforeAfter?.images || beforeAfter.images.length === 0) && (
                      <div className="text-center py-12 border border-dashed border-gray-300 rounded-2xl bg-gray-50/50">
                        <p className="text-xs font-bold text-gray-500 uppercase tracking-widest mb-1">No Transformations Found</p>
                        <p className="text-sm text-gray-400">Click the "Upload" button above to add before & after photos.</p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Next Button */}
            <button 
              type="button" 
              onClick={goToNext}
              className="w-full bg-jainil-gold text-white uppercase tracking-[0.2em] text-sm py-4 hover:bg-black transition-colors flex justify-center items-center gap-2"
            >
              Next — Staff Details
              <ChevronRight size={18} />
            </button>
          </div>
        )}

        {/* ===== STEP 2: Staff Only (Internal Details) ===== */}
        {step === 2 && (
          <div className="space-y-6 bg-white p-8 border border-jainil-border shadow-sm animate-fade-in">
            <div className="flex items-center justify-between">
              <h2 className="text-lg uppercase tracking-[0.15em] border-b border-jainil-border pb-2 text-jainil-gold flex-1">3. Internal Details (Staff Only)</h2>
            </div>

            {/* Summary of client info from step 1 */}
            <div className="bg-jainil-surface/30 border border-jainil-border/20 rounded-xl p-4 flex flex-wrap gap-6 text-xs">
              <div>
                <span className="text-[10px] text-jainil-muted uppercase font-bold tracking-wider block">Client</span>
                <span className="font-medium">{formData.name}</span>
              </div>
              <div>
                <span className="text-[10px] text-jainil-muted uppercase font-bold tracking-wider block">Phone</span>
                <span className="font-medium">{formData.phone}</span>
              </div>
              <div>
                <span className="text-[10px] text-jainil-muted uppercase font-bold tracking-wider block">Location</span>
                <span className="font-medium">{formData.location}</span>
              </div>
              {formData.budget_range && (
                <div>
                  <span className="text-[10px] text-jainil-muted uppercase font-bold tracking-wider block">Budget</span>
                  <span className="font-medium text-jainil-gold">{formData.budget_range}</span>
                </div>
              )}
            </div>
            
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label className="block text-xs uppercase tracking-widest text-jainil-muted mb-2">Consulted By</label>
                <input type="text" name="consulted_by" value={formData.consulted_by} onChange={handleChange} className={inputCls} />
              </div>
              
              <div>
                <label className="block text-xs uppercase tracking-widest text-jainil-muted mb-2">Source</label>
                <select name="source" value={formData.source} onChange={handleChange} className={`${inputCls} appearance-none`}>
                  <option value="Direct">Direct</option>
                  <option value="DMT">DMT</option>
                  <option value="Repeat">Repeat</option>
                  <option value="Reference">Reference</option>
                  <option value="Facebook Ads">Facebook Ads</option>
                  <option value="WhatsApp Ads">WhatsApp</option>
                </select>
              </div>

              <div>
                <label className="block text-xs uppercase tracking-widest text-jainil-muted mb-2">Status</label>
                <select name="status" value={formData.status} onChange={handleChange} className={`${inputCls} appearance-none`}>
                  <option value="Hot">Hot</option>
                  <option value="Warm">Warm</option>
                  <option value="Cold">Cold</option>
                  <option value="Token">Token</option>
                  <option value="Closed">Closed</option>
                </select>
              </div>

              <div>
                <label className="block text-xs uppercase tracking-widest text-jainil-muted mb-2">Revenue / Expected Revenue (₹)</label>
                <input type="number" name="revenue" value={formData.revenue} onChange={handleChange} className={inputCls} placeholder="e.g. 25000" />
              </div>

              <div>
                <label className="block text-xs uppercase tracking-widest text-jainil-muted mb-2">Follow-up Date</label>
                <input type="date" name="follow_up_date" value={formData.follow_up_date} onChange={handleChange} className={inputCls} />
              </div>

              <div>
                <label className="block text-xs uppercase tracking-widest text-jainil-muted mb-2">Size & Color (e.g., 9x7 | Natural Black)</label>
                <input type="text" name="size_color" value={formData.size_color} onChange={handleChange} className={inputCls} placeholder="Size x Size | Color" />
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs uppercase tracking-widest text-jainil-muted mb-2">Notes</label>
                <textarea name="notes" value={formData.notes} onChange={handleChange} rows="3" className="w-full border border-jainil-border p-3 focus:outline-none focus:border-jainil-gold bg-transparent resize-none" placeholder="Any additional details or observations..."></textarea>
              </div>
            </div>

            {/* Action buttons */}
            <div className="flex gap-4 pt-2">
              <button 
                type="button" 
                onClick={goBack}
                className="flex-1 border border-jainil-border text-jainil-muted uppercase tracking-[0.2em] text-sm py-4 hover:bg-jainil-surface transition-colors flex justify-center items-center gap-2"
              >
                <ChevronLeft size={18} />
                Back
              </button>
              <button 
                type="submit" 
                disabled={loading}
                className="flex-[2] bg-jainil-gold text-white uppercase tracking-[0.2em] text-sm py-4 hover:bg-black transition-colors disabled:opacity-70 flex justify-center items-center gap-2"
              >
                {loading && <Loader2 size={16} className="animate-spin" />}
                {loading ? "Saving..." : "Save Consultation"}
              </button>
            </div>
          </div>
        )}
      </form>

      {/* Lightbox Modal */}
      {lightbox && typeof document !== 'undefined' && createPortal(
        <div 
          onClick={() => setLightbox(null)}
          style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 9999999, backgroundColor: 'rgba(0, 0, 0, 0.95)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}
        >
          <button 
            onClick={() => setLightbox(null)} 
            style={{ position: 'absolute', top: '24px', right: '24px', zIndex: 99999999, backgroundColor: '#ef4444', color: 'white', padding: '12px', borderRadius: '50%', border: '2px solid white', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)' }}
          >
            <X size={32} strokeWidth={3} />
          </button>
          <div style={{ width: '100%', height: '100%', maxWidth: '1200px', maxHeight: '90vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }} onClick={e => e.stopPropagation()}>
            {lightbox.type === "image" ? (
              <img src={lightbox.src} alt="Consultation" style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain', borderRadius: '12px', boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)' }} />
            ) : (
              <video src={lightbox.src} controls autoPlay style={{ maxWidth: '100%', maxHeight: '100%', borderRadius: '12px', boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)' }} />
            )}
          </div>
        </div>,
        document.body
      )}

      {/* Admin Gallery Editor Modal */}
      {isEditorOpen && typeof document !== 'undefined' && createPortal(
        <div 
          style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 9999999, backgroundColor: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}
        >
          <div className="bg-white w-full max-w-4xl rounded-2xl shadow-2xl overflow-hidden relative max-h-[90vh] flex flex-col animate-fade-in">
            <button onClick={() => setIsEditorOpen(false)} className="absolute top-4 right-4 text-jainil-muted hover:text-jainil-text transition-colors">
              <X size={20} />
            </button>
            <div className="p-8 border-b border-jainil-border">
              <h3 className="font-serif text-2xl text-jainil-text">Manage Consultation Gallery</h3>
              <p className="text-xs text-jainil-muted mt-1">Upload and configure photos and videos displayed on the consultation form.</p>
            </div>
            
            <div className="p-8 overflow-y-auto flex-1 space-y-8">
              {/* SECTION 1: Before & After */}
              <div className="border border-jainil-border/60 rounded-2xl p-6 bg-jainil-surface/10 space-y-6">
                <h4 className="font-serif text-lg text-jainil-text border-b border-jainil-border pb-2 text-jainil-gold">Before & After Folder</h4>
                
                {/* Transformation Pairs */}
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-jainil-muted mb-3">Transformation Pairs ({editBeforeAfterList.length || 0})</p>
                  
                  {editBeforeAfterList.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
                      {editBeforeAfterList.map((pair, idx) => (
                        <div key={idx} className="bg-white rounded-xl border border-jainil-border p-3 flex flex-col relative group">
                          <div className="grid grid-cols-2 gap-2 mb-2">
                            <div>
                              <span className="text-[9px] uppercase tracking-wider font-bold text-gray-500 block mb-1">Before</span>
                              <img src={getMediaUrl(pair.before_img)} alt="Before" className="w-full aspect-square object-cover rounded-lg border border-jainil-border/50" />
                            </div>
                            <div>
                              <span className="text-[9px] uppercase tracking-wider font-bold text-emerald-700 block mb-1">After</span>
                              <img src={getMediaUrl(pair.after_img)} alt="After" className="w-full aspect-square object-cover rounded-lg border border-emerald-200" />
                            </div>
                          </div>
                          <p className="text-xs font-bold text-center text-gray-700">{pair.title || `Transformation ${idx + 1}`}</p>
                          <button
                            type="button"
                            onClick={() => setEditBeforeAfterList(prev => prev.filter((_, i) => i !== idx))}
                            className="absolute top-2 right-2 bg-red-500 hover:bg-red-600 text-white p-1.5 rounded-full shadow-lg opacity-0 group-hover:opacity-100 transition-all hover:scale-110"
                          >
                            <X size={14} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="bg-gray-50 p-4 border border-dashed border-gray-300 rounded-xl mb-8">
                    <p className="text-xs font-bold text-gray-600 uppercase mb-3 text-center">Add New Transformation Pair</p>
                    <div className="grid grid-cols-2 gap-4 mb-3">
                      <div>
                        <span className="text-[10px] uppercase tracking-wider font-bold text-gray-500 block mb-1">Before Image</span>
                        <ImageUpload 
                          value={newPair.before_img} 
                          onChange={(url) => {
                            setNewPair(p => ({ ...p, before_img: url ? url.replace(/http:\/\/localhost:\d+/i, "").replace(/https?:\/\/[^\/]+/i, "") : "" }))
                          }} 
                        />
                      </div>
                      <div>
                        <span className="text-[10px] uppercase tracking-wider font-bold text-emerald-700 block mb-1">After Image</span>
                        <ImageUpload 
                          value={newPair.after_img} 
                          onChange={(url) => {
                            setNewPair(p => ({ ...p, after_img: url ? url.replace(/http:\/\/localhost:\d+/i, "").replace(/https?:\/\/[^\/]+/i, "") : "" }))
                          }} 
                        />
                      </div>
                    </div>
                    <div className="flex flex-col sm:flex-row items-center gap-3">
                      <input 
                        type="text" 
                        value={newPair.title} 
                        onChange={e => setNewPair(p => ({ ...p, title: e.target.value }))}
                        placeholder="Title (e.g. Hair Patch Fixing)" 
                        className="flex-1 w-full bg-white border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-emerald-500"
                      />
                      <button 
                        type="button"
                        disabled={!newPair.before_img || !newPair.after_img}
                        onClick={() => {
                          setEditBeforeAfterList(prev => [...prev, newPair]);
                          setNewPair({ before_img: "", after_img: "", title: "" });
                        }}
                        className="w-full sm:w-auto px-4 py-2 bg-emerald-700 text-white font-bold text-xs uppercase tracking-widest rounded-lg hover:bg-emerald-800 disabled:opacity-50 transition-colors"
                      >
                        Add Pair
                      </button>
                    </div>
                  </div>
                </div>


                {/* Before & After Photos */}
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-jainil-muted mb-3">Photos ({editBeforeAfter.images?.length || 0})</p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-4 mb-4">
                    {(editBeforeAfter.images || []).map((img, i) => (
                      <div key={i} className="relative group aspect-square rounded-lg overflow-hidden border border-jainil-border">
                        <img src={getMediaUrl(img)} alt="" className="w-full h-full object-cover" />
                        <button
                          type="button"
                          onClick={() => setEditBeforeAfter(prev => ({
                            ...prev,
                            images: prev.images.filter((_, idx) => idx !== i)
                          }))}
                          className="absolute top-2 right-2 bg-red-500 hover:bg-red-600 text-white p-1.5 rounded-full shadow-lg transition-transform hover:scale-110"
                        >
                          <X size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                  <div className="bg-white p-4 border border-dashed border-jainil-border rounded-xl">
                    <p className="text-xs font-bold text-jainil-muted uppercase mb-2">Add Photo to Before & After</p>
                    <ImageUpload 
                      value="" 
                      onChange={(url) => {
                        if (url) {
                          const relativeUrl = url.replace(/http:\/\/localhost:\d+/i, "").replace(/https?:\/\/[^\/]+/i, "");
                          setEditBeforeAfter(prev => ({
                            ...prev,
                            images: [...(prev.images || []), relativeUrl]
                          }));
                        }
                      }} 
                    />
                  </div>
                </div>

                {/* Before & After Videos */}
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-jainil-muted mb-3">Videos ({editBeforeAfter.videos?.length || 0})</p>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4 mb-4">
                    {(editBeforeAfter.videos || []).map((vid, i) => (
                      <div key={i} className="relative group aspect-video rounded-lg overflow-hidden border border-jainil-border bg-black/5">
                        <video src={getMediaUrl(vid)} className="w-full h-full object-cover" muted />
                        <button
                          type="button"
                          onClick={() => setEditBeforeAfter(prev => ({
                            ...prev,
                            videos: prev.videos.filter((_, idx) => idx !== i)
                          }))}
                          className="absolute top-2 right-2 bg-red-500 hover:bg-red-600 text-white p-1.5 rounded-full shadow-lg transition-transform hover:scale-110"
                        >
                          <X size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                  <div className="bg-white p-4 border border-dashed border-jainil-border rounded-xl">
                    <p className="text-xs font-bold text-jainil-muted uppercase mb-2">Add Video to Before & After</p>
                    <ImageUpload 
                      value="" 
                      onChange={(url) => {
                        if (url) {
                          const relativeUrl = url.replace(/http:\/\/localhost:\d+/i, "").replace(/https?:\/\/[^\/]+/i, "");
                          setEditBeforeAfter(prev => ({
                            ...prev,
                            videos: [...(prev.videos || []), relativeUrl]
                          }));
                        }
                      }} 
                    />
                  </div>
                </div>
              </div>

              {/* SECTION 2: Client Reviews */}
              <div className="border border-jainil-border/60 rounded-2xl p-6 bg-jainil-surface/10 space-y-6">
                <h4 className="font-serif text-lg text-jainil-text border-b border-jainil-border pb-2 text-jainil-gold">Client Reviews Folder</h4>
                
                {/* Client Reviews Photos */}
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-jainil-muted mb-3">Photos ({editClientReviews.images?.length || 0})</p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-4 mb-4">
                    {(editClientReviews.images || []).map((img, i) => (
                      <div key={i} className="relative group aspect-square rounded-lg overflow-hidden border border-jainil-border">
                        <img src={getMediaUrl(img)} alt="" className="w-full h-full object-cover" />
                        <button
                          type="button"
                          onClick={() => setEditClientReviews(prev => ({
                            ...prev,
                            images: prev.images.filter((_, idx) => idx !== i)
                          }))}
                          className="absolute top-2 right-2 bg-red-500 hover:bg-red-600 text-white p-1.5 rounded-full shadow-lg transition-transform hover:scale-110"
                        >
                          <X size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                  <div className="bg-white p-4 border border-dashed border-jainil-border rounded-xl">
                    <p className="text-xs font-bold text-jainil-muted uppercase mb-2">Add Photo to Client Reviews</p>
                    <ImageUpload 
                      value="" 
                      onChange={(url) => {
                        if (url) {
                          const relativeUrl = url.replace(/http:\/\/localhost:\d+/i, "").replace(/https?:\/\/[^\/]+/i, "");
                          setEditClientReviews(prev => ({
                            ...prev,
                            images: [...(prev.images || []), relativeUrl]
                          }));
                        }
                      }} 
                    />
                  </div>
                </div>

                {/* Client Reviews Videos */}
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-jainil-muted mb-3">Videos ({editClientReviews.videos?.length || 0})</p>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4 mb-4">
                    {(editClientReviews.videos || []).map((vid, i) => (
                      <div key={i} className="relative group aspect-video rounded-lg overflow-hidden border border-jainil-border bg-black/5">
                        <video src={getMediaUrl(vid)} className="w-full h-full object-cover" muted />
                        <button
                          type="button"
                          onClick={() => setEditClientReviews(prev => ({
                            ...prev,
                            videos: prev.videos.filter((_, idx) => idx !== i)
                          }))}
                          className="absolute top-2 right-2 bg-red-500 hover:bg-red-600 text-white p-1.5 rounded-full shadow-lg transition-transform hover:scale-110"
                        >
                          <X size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                  <div className="bg-white p-4 border border-dashed border-jainil-border rounded-xl">
                    <p className="text-xs font-bold text-jainil-muted uppercase mb-2">Add Video to Client Reviews</p>
                    <ImageUpload 
                      value="" 
                      onChange={(url) => {
                        if (url) {
                          const relativeUrl = url.replace(/http:\/\/localhost:\d+/i, "").replace(/https?:\/\/[^\/]+/i, "");
                          setEditClientReviews(prev => ({
                            ...prev,
                            videos: [...(prev.videos || []), relativeUrl]
                          }));
                        }
                      }} 
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="p-6 border-t border-jainil-border bg-jainil-surface/30 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => {
                  api.get("/consultation-media").then(res => {
                    setBeforeAfter(res.data.before_after || { images: [], videos: [] });
                    setBeforeAfterList(res.data.before_after_list || []);
                    setEditBeforeAfter(res.data.before_after || { images: [], videos: [] });
                    setEditBeforeAfterList(res.data.before_after_list || []);
                    setClientReviews(res.data.client_reviews || { images: [], videos: [] });
                    setEditClientReviews(res.data.client_reviews || { images: [], videos: [] });
                    setIsEditorOpen(false);
                  });
                }}
                className="px-5 py-2.5 text-xs font-bold uppercase tracking-widest border border-jainil-border text-jainil-muted hover:bg-white rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSavingGallery}
                onClick={async () => {
                  try {
                    setIsSavingGallery(true);
                    const finalBeforeAfterList = [...editBeforeAfterList];
                    if (newPair.before_img || newPair.after_img) {
                      finalBeforeAfterList.push(newPair);
                      setNewPair({ before_img: "", after_img: "", title: "" });
                    }
                    
                    await api.post("/admin/consultation-media", {
                      before_after: editBeforeAfter,
                      before_after_list: finalBeforeAfterList,
                      client_reviews: editClientReviews
                    });
                    const res = await api.get("/consultation-media");
                    const d = res.data || {};
                    setBeforeAfter(d.before_after || { images: [], videos: [] });
                    setBeforeAfterList(d.before_after_list || []);
                    setEditBeforeAfter(d.before_after || { images: [], videos: [] });
                    setEditBeforeAfterList(d.before_after_list || []);
                    setClientReviews(d.client_reviews || { images: [], videos: [] });
                    setEditClientReviews(d.client_reviews || { images: [], videos: [] });
                    toast.success("Consultation media gallery updated successfully!");
                    setIsEditorOpen(false);
                  } catch (err) {
                    toast.error("Failed to update media: " + err.message);
                  } finally {
                    setIsSavingGallery(false);
                  }
                }}
                className="px-6 py-2.5 text-xs font-bold uppercase tracking-widest bg-jainil-gold hover:bg-jainil-gold/90 text-white rounded-lg transition-colors shadow-lg shadow-jainil-gold/15 flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {isSavingGallery && <Loader2 size={14} className="animate-spin" />}
                {isSavingGallery ? "Saving..." : "Save Gallery"}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    
      {/* Signature Hair Catalog - Custom Styling Lookbooks Modal */}
      {isLookbookOpen && typeof document !== 'undefined' && createPortal(
        <div 
          style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 9999999, backgroundColor: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}
        >
          <div className="bg-white w-full max-w-4xl max-h-[90vh] rounded-3xl shadow-2xl overflow-hidden flex flex-col border border-emerald-100">
            {/* Header */}
            <div className="p-6 md:p-8 bg-gradient-to-b from-emerald-50/70 to-white border-b border-emerald-100/80 relative">
              <button
                type="button"
                onClick={() => setIsLookbookOpen(false)}
                className="absolute top-6 right-6 p-2 rounded-full text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors"
              >
                <X size={20} />
              </button>
              <div className="flex items-center gap-2 mb-1">
                <div className="w-4 h-0.5 bg-emerald-700" />
                <span className="text-[11px] font-bold uppercase tracking-[0.25em] text-emerald-800">Signature Hair Catalog</span>
              </div>
              <h2 className="font-serif text-2xl md:text-3xl text-gray-900 font-bold tracking-tight">
                Custom Styling Lookbooks
              </h2>
              <p className="text-xs md:text-sm text-gray-500 mt-1">
                Select a signature hairstyle option or open the lookbook PDF catalogs below.
              </p>
            </div>

            {/* Content Cards Grid */}
            <div className="p-6 md:p-8 overflow-y-auto max-h-[60vh] bg-gray-50/50">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {[
                  {
                    optionNum: "OPTION 1",
                    title: "1st Hairstyle Lookbook",
                    subtitle: "Signature Haircut & Volume Bonding Style",
                    pdfUrl: "/pdfs/1st%20hairstyle.pdf"
                  },
                  {
                    optionNum: "OPTION 2",
                    title: "2nd Hairstyle Lookbook",
                    subtitle: "Classic Executive & Silicon Patch Texture",
                    pdfUrl: "/pdfs/2nd%20hairstyle.pdf"
                  },
                  {
                    optionNum: "OPTION 3",
                    title: "3rd Hairstyle Lookbook",
                    subtitle: "Modern Fade & Crown Weaving Craftsmanship",
                    pdfUrl: "/pdfs/3rd%20haistyle.pdf"
                  },
                  {
                    optionNum: "OPTION 4",
                    title: "4th Hairstyle Lookbook",
                    subtitle: "Premium Custom Human Hair Wig Style",
                    pdfUrl: "/pdfs/4rth%20hair%20style.pdf"
                  },
                ].map((item, idx) => {
                  const isSelected = formData.expected_look === ("Custom Styling: " + item.title) || (formData.expected_look === "Custom Styling" && selectedStyle === item.title);

                  return (
                    <div
                      key={idx}
                      className={"bg-white rounded-2xl p-6 border transition-all duration-200 flex flex-col justify-between space-y-4 shadow-sm hover:shadow-md " + (isSelected ? "border-emerald-700 ring-2 ring-emerald-700/20 bg-emerald-50/20" : "border-gray-200 hover:border-emerald-300")}
                    >
                      <div>
                        <div className="flex items-center justify-between mb-3">
                          <span className="text-[10px] uppercase font-bold tracking-wider px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200">
                            {item.optionNum}
                          </span>
                          <span className="text-[11px] font-medium text-gray-400 flex items-center gap-1">
                            <BookOpen size={12} /> PDF Catalog
                          </span>
                        </div>
                        <h3 className="font-serif text-lg font-bold text-gray-900">
                          {item.title}
                        </h3>
                        <p className="text-xs text-gray-500 mt-1 leading-relaxed">
                          {item.subtitle}
                        </p>
                      </div>

                      <div className="space-y-2 pt-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setActivePdfViewer({ title: item.title, url: item.pdfUrl });
                          }}
                          className="w-full py-2.5 px-4 bg-gray-100 hover:bg-emerald-50 hover:text-emerald-800 hover:border-emerald-300 text-gray-800 font-bold text-xs uppercase tracking-wider rounded-xl transition-all flex items-center justify-center gap-2 border border-gray-200"
                        >
                          <Eye size={14} /> VIEW PDF LOOKBOOK
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setFormData(prev => ({ ...prev, expected_look: "Custom Styling: " + item.title }));
                            setSelectedStyle(item.title);
                            toast.success("Selected " + item.title);
                            setIsLookbookOpen(false);
                          }}
                          className={"w-full py-2.5 px-4 font-bold text-xs uppercase tracking-wider rounded-xl transition-all flex items-center justify-center gap-2 " + (isSelected ? "bg-emerald-800 text-white shadow-md" : "bg-emerald-900 hover:bg-emerald-950 text-white shadow-sm")}
                        >
                          <Check size={14} /> {isSelected ? "✓ SELECTED" : "✓ SELECT THIS STYLE"}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Footer */}
            <div className="p-4 md:p-5 bg-white border-t border-gray-100 flex items-center justify-between text-xs text-gray-500">
              <span>Need custom assistance? Consult with our master stylist on-site.</span>
              <button
                type="button"
                onClick={() => setIsLookbookOpen(false)}
                className="px-5 py-2 bg-gray-100 hover:bg-gray-200 text-gray-800 font-bold uppercase tracking-wider rounded-lg text-xs transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Full Screen PDF Viewer Modal */}
      {activePdfViewer && typeof document !== 'undefined' && createPortal(
        <div 
          onClick={() => setActivePdfViewer(null)}
          style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 9999999, backgroundColor: 'rgba(0,0,0,0.85)', backdropFilter: 'blur(12px)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center', padding: '16px' }}
        >
          <div 
            className="bg-white rounded-t-3xl md:rounded-3xl w-full max-w-5xl flex flex-col overflow-hidden shadow-2xl border border-white/20"
            style={{ height: "calc(100vh - 80px)", maxHeight: "1000px" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 bg-gray-900 text-white flex items-center justify-between border-b border-gray-800">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-emerald-700/40 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                  <BookOpen size={16} />
                </div>
                <div>
                  <h3 className="font-serif text-base font-bold">{activePdfViewer.title}</h3>
                  <p className="text-[10px] text-gray-400 uppercase tracking-widest">Interactive Lookbook Catalog</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={activePdfViewer.url}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3.5 py-2 bg-emerald-700 hover:bg-emerald-600 text-white rounded-xl text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 transition-colors shadow-sm"
                >
                  <Eye size={13} /> Open Fullscreen / New Tab
                </a>
                <button
                  type="button"
                  onClick={() => setActivePdfViewer(null)}
                  className="w-9 h-9 rounded-full bg-gray-800 hover:bg-gray-700 flex items-center justify-center text-gray-300 hover:text-white transition-colors"
                >
                  <X size={18} />
                </button>
              </div>
            </div>
            <div className="flex-1 w-full h-full bg-gray-100 relative">
              <object
                data={`${activePdfViewer.url}#toolbar=1&navpanes=0`}
                type="application/pdf"
                className="w-full h-full border-none"
              >
                <div className="flex flex-col items-center justify-center h-full p-8 text-center bg-gray-50">
                  <BookOpen size={48} className="text-emerald-700 mb-4" />
                  <p className="text-sm font-semibold text-gray-800 mb-2">Previewing PDF Lookbook</p>
                  <p className="text-xs text-gray-500 mb-6 max-w-sm">If your browser prevents in-app embedding, click below to open the catalog directly.</p>
                  <a
                    href={activePdfViewer.url}
                    target="_blank"
                    rel="noreferrer"
                    className="px-6 py-3 bg-emerald-800 text-white text-xs uppercase font-bold tracking-wider rounded-xl shadow-md hover:bg-emerald-900 transition-all"
                  >
                    Open {activePdfViewer.title}
                  </a>
                </div>
              </object>
            </div>
          </div>
        </div>,
        document.body
      )}

</div>
  );
}
