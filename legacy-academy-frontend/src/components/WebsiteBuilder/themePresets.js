export const THEME_COLORS = {
    gotham: { label: 'Gotham Noir', primary: '#D4AF37', bg: '#06070A', card: '#0E1118', border: 'rgba(212,175,55,0.28)' },
    batcave: { label: 'Batcave Stealth', primary: '#94A3B8', bg: '#050608', card: '#0D1016', border: 'rgba(148,163,184,0.25)' },
    arkham: { label: 'Arkham Crimson', primary: '#EF4444', bg: '#080507', card: '#140B0F', border: 'rgba(239,68,68,0.28)' },
    wayne: { label: 'Wayne Platinum', primary: '#E2E8F0', bg: '#07090E', card: '#111622', border: 'rgba(226,232,240,0.24)' },
    gotham_frost: { label: 'Gotham Frost', primary: '#38BDF8', bg: '#050A12', card: '#0B1626', border: 'rgba(56,189,248,0.26)' },
    gotham_venom: { label: 'Gotham Venom', primary: '#10B981', bg: '#040A07', card: '#0A1711', border: 'rgba(16,185,129,0.26)' },
    obsidian_violet: { label: 'Obsidian Violet', primary: '#A855F7', bg: '#08060D', card: '#120E1D', border: 'rgba(168,85,247,0.26)' },
    gold: { label: 'Imperial Gold', primary: '#E5B842', bg: '#16141a', card: '#221f28', border: 'rgba(229,184,66,0.22)' },
    blue: { label: 'Ocean Blue', primary: '#38bdf8', bg: '#0c1a2e', card: '#132845', border: 'rgba(56,189,248,0.22)' },
    pink: { label: 'Neon Rose', primary: '#f472b6', bg: '#241220', card: '#361b30', border: 'rgba(244,114,182,0.22)' },
    green: { label: 'Forest Mint', primary: '#4ade80', bg: '#0d2218', card: '#153526', border: 'rgba(74,222,128,0.22)' },
    red: { label: 'Crimson Red', primary: '#E50914', bg: '#140507', card: '#220b0f', border: 'rgba(229,9,20,0.3)' },
    ranger: { label: 'Tactical Red', primary: '#FF1E27', bg: '#160407', card: '#26080c', border: 'rgba(255,30,39,0.35)' },
    cyberpunk: { label: 'Cyberpunk', primary: '#facc15', bg: '#1c1038', card: '#2c1954', border: 'rgba(250,204,21,0.25)' },
    neon: { label: 'Cyber Cyan', primary: '#22d3ee', bg: '#0a232b', card: '#103744', border: 'rgba(34,211,238,0.25)' },
    darkglass: { label: 'Dark Glass', primary: '#c084fc', bg: '#151726', card: 'rgba(255,255,255,0.08)', border: 'rgba(192,132,252,0.25)' },
    emerald: { label: 'Emerald', primary: '#34d399', bg: '#0c241d', card: '#14382e', border: 'rgba(52,211,153,0.22)' },
    midnight: { label: 'Midnight', primary: '#818cf8', bg: '#131b38', card: '#1e2954', border: 'rgba(129,140,248,0.22)' },
    rose: { label: 'Velvet Rose', primary: '#fb7185', bg: '#2b121c', card: '#3f1c29', border: 'rgba(251,113,133,0.22)' },
    amber: { label: 'Warm Amber', primary: '#fbbf24', bg: '#251b10', card: '#382918', border: 'rgba(251,191,36,0.22)' },
    mafia: { label: 'Mafia Brass', primary: '#d4af37', bg: '#1c1815', card: '#2b2520', border: 'rgba(212,175,55,0.22)' },
    light: { label: 'Clean Light', primary: '#0284c7', bg: '#f8fafc', card: '#ffffff', border: 'rgba(15,23,42,0.1)' },
    charcoal: { label: 'Slate Charcoal', primary: '#94a3b8', bg: '#1e2330', card: '#2c3345', border: 'rgba(148,163,184,0.2)' }
};

export const TYPOGRAPHY_OPTIONS = [
    { name: 'Bebas Neue', tag: 'Gotham Poster' },
    { name: 'Cinzel', tag: 'Gothic Royal' },
    { name: 'UnifrakturMaguntia', tag: 'Gotham Blackletter' },
    { name: 'Anton', tag: 'Heavy Impact' },
    { name: 'Oswald', tag: 'Gotham Condensed' },
    { name: 'Rajdhani', tag: 'Tactical Armor' },
    { name: 'Chakra Petch', tag: 'Cyber Noir' },
    { name: 'Bodoni Moda', tag: 'Wayne Editorial' },
    { name: 'Cormorant Garamond', tag: 'Classic Serif' },
    { name: 'Playfair Display', tag: 'Luxury Serif' },
    { name: 'Syne', tag: 'Avant-Garde' },
    { name: 'Space Grotesk', tag: 'Geometric Tech' },
    { name: 'Inter', tag: 'Clean Sans' },
    { name: 'Outfit', tag: 'Modern Display' },
    { name: 'Montserrat', tag: 'Bold Studio' },
    { name: 'DM Sans', tag: 'Minimalist' },
    { name: 'Roboto', tag: 'Classic Sans' },
    { name: 'JetBrains Mono', tag: 'Batcomputer' },
    { name: 'Roboto Mono', tag: 'Terminal Mono' }
];

export const TEMPLATE_CATEGORIES = [
    { id: 'all', label: 'All (24)' },
    { id: 'gotham', label: 'Gotham & Noir' },
    { id: 'business', label: 'Business' },
    { id: 'commerce', label: 'Store & Lifestyle' },
    { id: 'creator', label: 'Tech & Media' }
];

export const TEMPLATE_CATALOG = [
    { id: 'gotham', name: 'Gotham Noir', category: 'gotham', tagline: 'Dark rain skyline & dossier grid', recommendedPalette: 'gotham', icon: 'Moon' },
    { id: 'classic', name: 'Classic Executive', category: 'business', tagline: 'Clean split hero & services', recommendedPalette: 'gold', icon: 'Layout' },
    { id: 'ecommerce', name: 'Storefront Drop', category: 'commerce', tagline: 'Apparel, sneakers & checkout', recommendedPalette: 'amber', icon: 'ShoppingBag' },
    { id: 'streetwear', name: 'Streetwear Lookbook', category: 'commerce', tagline: 'Brutalist lookbook & drop ticker', recommendedPalette: 'batcave', icon: 'Shirt' },
    { id: 'luxury', name: 'Haute Luxury VIP', category: 'gotham', tagline: 'Editorial serif & gold framing', recommendedPalette: 'gold', icon: 'Crown' },
    { id: 'mafia', name: 'Syndicate Empire', category: 'gotham', tagline: 'Los Santos syndicate dossiers', recommendedPalette: 'mafia', icon: 'Shield' },
    { id: 'agency', name: 'Elite Agency', category: 'business', tagline: 'Metrics grid & case highlights', recommendedPalette: 'midnight', icon: 'Briefcase' },
    { id: 'saas', name: 'SaaS Platform', category: 'creator', tagline: 'Modern app showcase & live hero', recommendedPalette: 'neon', icon: 'Zap' },
    { id: 'crypto', name: 'Web3 Protocol', category: 'creator', tagline: 'DeFi stats & vault architecture', recommendedPalette: 'gotham_frost', icon: 'Cpu' },
    { id: 'technology', name: 'Cyber Terminal', category: 'creator', tagline: 'Monospace stack & terminal frame', recommendedPalette: 'cyberpunk', icon: 'Terminal' },
    { id: 'corporate', name: 'Corporate Enterprise', category: 'business', tagline: 'Executive header & clean trust', recommendedPalette: 'charcoal', icon: 'Building2' },
    { id: 'creative', name: 'Creative Studio', category: 'creator', tagline: 'Alternating editorial showcase', recommendedPalette: 'obsidian_violet', icon: 'Sparkles' },
    { id: 'portfolio', name: 'Personal Brand', category: 'creator', tagline: 'Minimalist bio & featured grid', recommendedPalette: 'wayne', icon: 'User' },
    { id: 'realestate', name: 'Luxury Estates', category: 'business', tagline: 'Property listings & full-bleed hero', recommendedPalette: 'gold', icon: 'Home' },
    { id: 'restaurant', name: 'Fine Dining', category: 'commerce', tagline: 'Tasting menu & warm hospitality', recommendedPalette: 'amber', icon: 'Utensils' },
    { id: 'barber', name: 'Gentleman Barbershop', category: 'commerce', tagline: 'Heritage grooming & craft menu', recommendedPalette: 'gotham', icon: 'Scissors' },
    { id: 'nightlife', name: 'VIP Club & Events', category: 'gotham', tagline: 'Velvet spotlight & lineup passes', recommendedPalette: 'arkham', icon: 'Music' },
    { id: 'music', name: 'Artist & Record Label', category: 'creator', tagline: 'Vinyl spotlight & tracklist', recommendedPalette: 'obsidian_violet', icon: 'Disc' },
    { id: 'fitness', name: 'Athletic & Gym', category: 'commerce', tagline: 'High-contrast brutalist training', recommendedPalette: 'gotham_venom', icon: 'Dumbbell' },
    { id: 'medical', name: 'Aesthetics & Clinic', category: 'business', tagline: 'Calm clinical trust & treatments', recommendedPalette: 'light', icon: 'HeartPulse' },
    { id: 'newspaper', name: 'Editorial Press', category: 'creator', tagline: 'Front-page broadsheet columns', recommendedPalette: 'light', icon: 'Newspaper' },
    { id: 'football', name: 'Sports & Club', category: 'commerce', tagline: 'Match-day hero & squad roster', recommendedPalette: 'ranger', icon: 'Trophy' },
    { id: 'betting', name: 'Sportsbook & Odds', category: 'business', tagline: 'Live matchboard & odds pills', recommendedPalette: 'emerald', icon: 'Flame' },
    { id: 'gaming', name: 'Esports & Gaming', category: 'gotham', tagline: 'Scanline arena & drop cards', recommendedPalette: 'arkham', icon: 'Gamepad2' }
];

export const getContrastInk = (hex) => {
    if (!hex || typeof hex !== 'string') return '#000000';
    const clean = hex.replace('#', '');
    if (clean.length !== 6) return '#000000';
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return luminance > 0.56 ? '#000000' : '#ffffff';
};

export const getTemplateFont = (config, fallback) => {
    if (config?.font && config.font !== 'Inter') {
        return `"${config.font}", ${fallback || 'sans-serif'}`;
    }
    return fallback || (config?.font ? `"${config.font}", sans-serif` : 'Inter, sans-serif');
};
