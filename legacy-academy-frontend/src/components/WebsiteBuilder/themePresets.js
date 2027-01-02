export const THEME_COLORS = {
    legacy_bronze: { label: 'Legacy Black & Gold', primary: '#bfa46e', bg: '#000000', card: '#090807', border: 'rgba(168,137,76,0.32)', text: '#e8dcc4' },
    gotham: { label: 'Gotham Noir', primary: '#C1121F', bg: '#06070A', card: '#0E1118', border: 'rgba(193,18,31,0.28)' },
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
    mafia: { label: 'Mafia Brass', primary: '#c1121f', bg: '#1c1815', card: '#2b2520', border: 'rgba(193,18,31,0.22)' },
    light: { label: 'Clean Light', primary: '#0284c7', bg: '#f8fafc', card: '#ffffff', border: 'rgba(15,23,42,0.1)' },
    charcoal: { label: 'Slate Charcoal', primary: '#94a3b8', bg: '#1e2330', card: '#2c3345', border: 'rgba(148,163,184,0.2)' },

    // ───────────────────────── LIGHT / WHITE COLLECTION ─────────────────────────
    snow: { label: 'Alpine Snow', primary: '#2563eb', bg: '#ffffff', card: '#f1f5f9', border: 'rgba(15,23,42,0.10)' },
    porcelain: { label: 'Porcelain Sky', primary: '#0ea5e9', bg: '#f0f9ff', card: '#ffffff', border: 'rgba(14,165,233,0.18)' },
    pearl: { label: 'Pearl Cream', primary: '#b45309', bg: '#fffdf7', card: '#ffffff', border: 'rgba(180,83,9,0.16)' },
    mint_light: { label: 'Fresh Mint', primary: '#059669', bg: '#f0fdf4', card: '#ffffff', border: 'rgba(5,150,105,0.18)' },
    blush: { label: 'Rose Blush', primary: '#e11d48', bg: '#fff1f2', card: '#ffffff', border: 'rgba(225,29,72,0.16)' },
    sand: { label: 'Desert Sand', primary: '#c2410c', bg: '#fff7ed', card: '#ffffff', border: 'rgba(194,65,12,0.16)' },
    lavender: { label: 'Lavender Mist', primary: '#7c3aed', bg: '#faf5ff', card: '#ffffff', border: 'rgba(124,58,237,0.16)' },
    graphite_light: { label: 'Studio Graphite', primary: '#0f172a', bg: '#f8fafc', card: '#ffffff', border: 'rgba(15,23,42,0.12)' },
    paper: { label: 'Warm Paper', primary: '#0369a1', bg: '#fffbeb', card: '#ffffff', border: 'rgba(120,53,15,0.14)' },
};

// Palette ids that render on a bright background. Every template uses this to
// flip its text / border / shadow colours, so all light palettes work — not
// just the original 'light' theme.
export const LIGHT_PALETTE_IDS = new Set([
    'light', 'snow', 'porcelain', 'pearl', 'mint_light',
    'blush', 'sand', 'lavender', 'graphite_light', 'paper',
]);

export const isLightPalette = (paletteId) => LIGHT_PALETTE_IDS.has(paletteId);

export const TYPOGRAPHY_CATEGORIES = [
    { id: 'all', label: 'All' },
    { id: 'greek', label: 'Greek Pro' },
    { id: 'display', label: 'Bold & Poster' },
    { id: 'serif', label: 'Luxury & Serif' },
    { id: 'sans', label: 'Modern Sans' },
    { id: 'mono', label: 'Cyber & Mono' },
    { id: 'script', label: 'Signature & Script' },
];

export const TYPOGRAPHY_OPTIONS = [
    // Bold & Display Poster
    { name: 'Bebas Neue', tag: 'Gotham Poster', category: 'display', weights: '400' },
    { name: 'Anton', tag: 'Heavy Impact', category: 'display', weights: '400' },
    { name: 'Oswald', tag: 'Condensed Bold', category: 'display', weights: '400;500;600;700' },
    { name: 'Syne', tag: 'Avant-Garde Hype', category: 'display', weights: '600;700;800', greek: true },
    { name: 'Archivo Black', tag: 'Brutalist Block', category: 'display', weights: '400' },
    { name: 'Bricolage Grotesque', tag: 'Neo-Streetwear', category: 'display', weights: '500;700;800' },
    { name: 'Big Shoulders Display', tag: 'Arena Condensed', category: 'display', weights: '700;900' },
    { name: 'Barlow Condensed', tag: 'Athletic Sharp', category: 'display', weights: '600;700;800' },
    { name: 'UnifrakturMaguntia', tag: 'Gothic Blackletter', category: 'display', weights: '400' },
    { name: 'Chakra Petch', tag: 'Cyber Noir', category: 'display', weights: '500;600;700' },
    { name: 'Rajdhani', tag: 'Tactical Armor', category: 'display', weights: '500;600;700' },
    { name: 'Teko', tag: 'Esports Tall', category: 'display', weights: '500;600;700' },
    { name: 'Orbitron', tag: 'Sci-Fi Future', category: 'display', weights: '600;700;900' },
    { name: 'Audiowide', tag: 'Synthwave', category: 'display', weights: '400' },
    { name: 'Russo One', tag: 'Heavy Sport', category: 'display', weights: '400' },
    { name: 'Archivo', tag: 'Grotesque Poster', category: 'display', weights: '600;700;800;900' },
    { name: 'Squada One', tag: 'Bold Statement', category: 'display', weights: '400' },
    { name: 'Passion One', tag: 'Loud Headline', category: 'display', weights: '700;900' },
    { name: 'Alfa Slab One', tag: 'Retro Slab', category: 'display', weights: '400' },
    { name: 'Bungee', tag: 'Urban Signage', category: 'display', weights: '400' },
    { name: 'Righteous', tag: 'Smooth Retro', category: 'display', weights: '400' },
    { name: 'Black Ops One', tag: 'Military Stencil', category: 'display', weights: '400' },
    { name: 'Staatliches', tag: 'Clean Poster', category: 'display', weights: '400' },
    { name: 'Fjalla One', tag: 'Nordic Bold', category: 'display', weights: '400' },

    // Luxury & Editorial Serif
    { name: 'Cinzel', tag: 'Gothic Royal', category: 'serif', weights: '600;700;800;900' },
    { name: 'Cinzel Decorative', tag: 'Empire Crest', category: 'serif', weights: '700;900' },
    { name: 'Playfair Display', tag: 'Luxury Editorial', category: 'serif', weights: '500;600;700;900', greek: true },
    { name: 'Bodoni Moda', tag: 'High-Fashion Vogue', category: 'serif', weights: '500;600;800' },
    { name: 'Cormorant Garamond', tag: 'Classic Couture', category: 'serif', weights: '500;600;700' },
    { name: 'Fraunces', tag: 'Warm Editorial', category: 'serif', weights: '500;700;900' },
    { name: 'Instrument Serif', tag: 'Minimalist Chic', category: 'serif', weights: '400' },
    { name: 'DM Serif Display', tag: 'Modern Prestige', category: 'serif', weights: '400' },
    { name: 'Abril Fatface', tag: 'Bold Magazine', category: 'serif', weights: '400' },
    { name: 'Prata', tag: 'Sharp Elegance', category: 'serif', weights: '400' },
    { name: 'EB Garamond', tag: 'Heritage Classic', category: 'serif', weights: '500;600;700', greek: true },
    { name: 'Lora', tag: 'Refined Story', category: 'serif', weights: '500;600;700', greek: true },
    { name: 'Noto Serif', tag: 'Greek Editorial', category: 'serif', weights: '500;700;900', greek: true },
    { name: 'Merriweather', tag: 'Broadsheet Press', category: 'serif', weights: '400;700;900', greek: true },
    { name: 'Libre Baskerville', tag: 'Book Classic', category: 'serif', weights: '400;700' },
    { name: 'Crimson Pro', tag: 'Literary Warm', category: 'serif', weights: '400;600;700' },
    { name: 'Spectral', tag: 'Screen Serif', category: 'serif', weights: '400;600;700' },
    { name: 'Roboto Slab', tag: 'Modern Slab', category: 'serif', weights: '400;600;800', greek: true },
    { name: 'Bitter', tag: 'Contemporary Slab', category: 'serif', weights: '400;600;700', greek: true },
    { name: 'Noto Serif Display', tag: 'Display Editorial', category: 'serif', weights: '600;700;900', greek: true },

    // Modern Sans & Greek Pro
    { name: 'Inter', tag: 'Clean Swiss', category: 'sans', weights: '400;500;600;700;800;900', greek: true },
    { name: 'Space Grotesk', tag: 'Geometric Tech', category: 'sans', weights: '400;500;600;700' },
    { name: 'Plus Jakarta Sans', tag: 'Startup Flagship', category: 'sans', weights: '400;500;600;700;800', greek: true },
    { name: 'Manrope', tag: 'Crisp Greek Pro', category: 'sans', weights: '400;500;600;700;800', greek: true },
    { name: 'Outfit', tag: 'Modern Display', category: 'sans', weights: '400;500;600;700;900' },
    { name: 'Montserrat', tag: 'Bold Studio', category: 'sans', weights: '400;500;700;900', greek: true },
    { name: 'DM Sans', tag: 'Minimalist UI', category: 'sans', weights: '400;500;700;900' },
    { name: 'Sora', tag: 'Fintech Clean', category: 'sans', weights: '400;600;700;800' },
    { name: 'Rubik', tag: 'Friendly Bold', category: 'sans', weights: '400;500;700;900', greek: true },
    { name: 'Poppins', tag: 'Creator Pop', category: 'sans', weights: '400;600;700;900' },
    { name: 'Urbanist', tag: 'Sleek Metro', category: 'sans', weights: '400;600;700;900' },
    { name: 'IBM Plex Sans', tag: 'Corporate Sharp', category: 'sans', weights: '400;500;600;700', greek: true },
    { name: 'Roboto', tag: 'Universal Sans', category: 'sans', weights: '400;500;700;900', greek: true },
    { name: 'Roboto Condensed', tag: 'Tight Newsroom', category: 'sans', weights: '400;700', greek: true },
    { name: 'Comfortaa', tag: 'Soft Rounded', category: 'sans', weights: '400;600;700', greek: true },
    { name: 'Noto Sans', tag: 'Global Greek', category: 'sans', weights: '400;500;700;900', greek: true },
    { name: 'Open Sans', tag: 'Friendly Neutral', category: 'sans', weights: '400;500;600;700;800', greek: true },
    { name: 'PT Sans', tag: 'Humanist Greek', category: 'sans', weights: '400;700', greek: true },
    { name: 'Ubuntu', tag: 'Distinctive Warm', category: 'sans', weights: '400;500;700', greek: true },
    { name: 'Exo 2', tag: 'Futuristic Flexible', category: 'sans', weights: '400;600;700;800', greek: true },
    { name: 'Work Sans', tag: 'Productive Clean', category: 'sans', weights: '400;600;700;800' },
    { name: 'Nunito', tag: 'Soft Friendly', category: 'sans', weights: '400;600;700;900' },

    // Cyber & Monospace
    { name: 'JetBrains Mono', tag: 'Batcomputer Code', category: 'mono', weights: '400;500;700', greek: true },
    { name: 'Fira Code', tag: 'Dev Terminal', category: 'mono', weights: '400;500;700', greek: true },
    { name: 'IBM Plex Mono', tag: 'Financial Grid', category: 'mono', weights: '400;500;700' },
    { name: 'Space Mono', tag: 'Retro Hacker', category: 'mono', weights: '400;700' },
    { name: 'Roboto Mono', tag: 'Clean Terminal', category: 'mono', weights: '400;500;700', greek: true },
    { name: 'Source Code Pro', tag: 'Editorial Code', category: 'mono', weights: '400;600;700' },
    { name: 'Noto Sans Mono', tag: 'Global Mono', category: 'mono', weights: '400;600;700', greek: true },

    // Signature, Calligraphy & Script
    { name: 'Great Vibes', tag: 'Royal Calligraphy', category: 'script', weights: '400' },
    { name: 'Alex Brush', tag: 'Luxury Signature', category: 'script', weights: '400' },
    { name: 'Allura', tag: 'Elegant Script', category: 'script', weights: '400' },
    { name: 'Sacramento', tag: 'Thin Monoline', category: 'script', weights: '400' },
    { name: 'Parisienne', tag: 'Romantic Flourish', category: 'script', weights: '400' },
    { name: 'Italianno', tag: 'Couture Signature', category: 'script', weights: '400' },
    { name: 'Tangerine', tag: 'Refined Hand', category: 'script', weights: '400;700' },
    { name: 'Pinyon Script', tag: 'Formal Engraved', category: 'script', weights: '400' },
    { name: 'Mrs Saint Delafield', tag: 'Boutique Ink', category: 'script', weights: '400' },
    { name: 'Herr Von Muellerhoff', tag: 'Vintage Pen', category: 'script', weights: '400' },
    { name: 'Monsieur La Doulaise', tag: 'Grand Calligraphy', category: 'script', weights: '400' },
    { name: 'Meie Script', tag: 'Expressive Quill', category: 'script', weights: '400' },
    { name: 'Qwigley', tag: 'Loose Script', category: 'script', weights: '400' },
    { name: 'Norican', tag: 'Playful Brush', category: 'script', weights: '400' },
    { name: 'Grand Hotel', tag: 'Retro Diner', category: 'script', weights: '400' },
    { name: 'Cookie', tag: 'Soft Brush', category: 'script', weights: '400' },
    { name: 'Courgette', tag: 'Casual Friendly', category: 'script', weights: '400' },
    { name: 'Dancing Script', tag: 'Lively Hand', category: 'script', weights: '400;600;700' },
    { name: 'Pacifico', tag: 'Surf Vibes', category: 'script', weights: '400' },
    { name: 'Satisfy', tag: 'Smooth Cursive', category: 'script', weights: '400' },
    { name: 'Yellowtail', tag: 'Flat Brush', category: 'script', weights: '400' },
    { name: 'Kaushan Script', tag: 'Artisan Marker', category: 'script', weights: '400' },
    { name: 'Marck Script', tag: 'Handwritten Cyrillic', category: 'script', weights: '400' },
    { name: 'Lobster', tag: 'Bold Script Logo', category: 'script', weights: '400' },
    { name: 'Lobster Two', tag: 'Script Logo Alt', category: 'script', weights: '400;700' },
    { name: 'Yeseva One', tag: 'Decorative Serif', category: 'script', weights: '400' },
    { name: 'Caveat', tag: 'Personal Note', category: 'script', weights: '500;700' },
    { name: 'Shadows Into Light', tag: 'Pencil Hand', category: 'script', weights: '400' },
    { name: 'Indie Flower', tag: 'Marker Doodle', category: 'script', weights: '400' },
    { name: 'Caveat Brush', tag: 'Brush Note', category: 'script', weights: '400' },
    { name: 'Amatic SC', tag: 'Tall Handwritten', category: 'script', weights: '400;700' },
    { name: 'Sriracha', tag: 'Thai Casual', category: 'script', weights: '400' },
    { name: 'Permanent Marker', tag: 'Street Graffiti', category: 'script', weights: '400' },
    { name: 'Sedgwick Ave Display', tag: 'Tag Marker', category: 'script', weights: '400' },
    { name: 'Rock Salt', tag: 'Rough Hand', category: 'script', weights: '400' },
    { name: 'Homemade Apple', tag: 'Journal Ink', category: 'script', weights: '400' },
];

export const TYPOGRAPHY_PAIRINGS = [
    { id: 'hype', label: 'Hype Drop', font: 'Syne', bodyFont: 'Plus Jakarta Sans', headingTracking: '-0.03em' },
    { id: 'vogue', label: 'Vogue Noir', font: 'Bodoni Moda', bodyFont: 'Inter', headingTracking: '-0.02em' },
    { id: 'gotham', label: 'Gotham', font: 'Bebas Neue', bodyFont: 'IBM Plex Sans', headingTracking: '0.04em' },
    { id: 'athens', label: 'Greek Editorial', font: 'Playfair Display', bodyFont: 'Manrope', headingTracking: '-0.02em' },
    { id: 'royal', label: 'Royal Crest', font: 'Cinzel', bodyFont: 'Cormorant Garamond', headingTracking: '0.06em' },
    { id: 'cyber', label: 'Cyber Ops', font: 'Chakra Petch', bodyFont: 'JetBrains Mono', headingTracking: '0.02em' },
    { id: 'street', label: 'Streetwear', font: 'Bricolage Grotesque', bodyFont: 'DM Sans', headingTracking: '-0.03em' },
    { id: 'fintech', label: 'Clean Tech', font: 'Space Grotesk', bodyFont: 'Sora', headingTracking: '-0.02em' },
    { id: 'signature', label: 'Signature Script', font: 'Great Vibes', bodyFont: 'Lora', headingTracking: '0em' },
    { id: 'elegance', label: 'Allura Elegance', font: 'Allura', bodyFont: 'Cormorant Garamond', headingTracking: '0.01em' },
    { id: 'boutique', label: 'Boutique Ink', font: 'Parisienne', bodyFont: 'EB Garamond', headingTracking: '0em' },
    { id: 'handwritten', label: 'Friendly Hand', font: 'Caveat', bodyFont: 'Nunito', headingTracking: '0em' },
    { id: 'cleanlight', label: 'Clean Light', font: 'Plus Jakarta Sans', bodyFont: 'Inter', headingTracking: '-0.02em' },
    { id: 'editorial', label: 'Editorial Slab', font: 'Roboto Slab', bodyFont: 'Open Sans', headingTracking: '0em' },
    { id: 'vibrant', label: 'Vibrant Pop', font: 'Poppins', bodyFont: 'Nunito', headingTracking: '-0.01em' },
    { id: 'minimal', label: 'Minimal Neutral', font: 'Noto Sans', bodyFont: 'Work Sans', headingTracking: '-0.01em' },
];

const loadedFontIds = new Set();
const loadedCategoryBatches = new Set();
const pendingFontLoads = new Map();

// font-family name -> 'ok' | 'fail' | 'pending'
const familyState = new Map();

const fontSlug = (name) => String(name).trim().toLowerCase().replace(/[^a-z0-9]+/g, '-');
const fontFamilyParam = (name) => encodeURIComponent(String(name).trim()).replace(/%20/g, '+');
export const findFontMeta = (name) => TYPOGRAPHY_OPTIONS.find((f) => f.name.toLowerCase() === String(name || '').trim().toLowerCase());
export const isScriptFont = (name) => findFontMeta(name)?.category === 'script';
export const isSingleWeightFont = (name) => {
    const meta = findFontMeta(name);
    if (!meta) return false;
    return !String(meta.weights || '').includes(';');
};
export const isScriptOrSingleWeightFont = (name) => {
    const meta = findFontMeta(name);
    if (!meta) return false;
    return meta.category === 'script' || !String(meta.weights || '').includes(';');
};

const buildGoogleFontHref = (entries) => {
    const families = entries
        .map((f) => {
            const safeName = fontFamilyParam(f.name);
            return f.weights ? `family=${safeName}:wght@${f.weights}` : `family=${safeName}`;
        })
        .join('&');
    return `https://fonts.googleapis.com/css2?${families}&display=swap`;
};

const waitForStylesheet = (link, timeoutMs = 4000) => {
    if (!link) return Promise.resolve();
    try {
        if (link.sheet) return Promise.resolve();
    } catch {
        // Cross-origin CSSOM check may throw; continue to listeners
    }
    if (link.dataset.wbLoaded === '1') return Promise.resolve();
    return new Promise((resolve) => {
        let settled = false;
        const done = () => {
            if (settled) return;
            settled = true;
            link.dataset.wbLoaded = '1';
            resolve();
        };
        link.addEventListener('load', done, { once: true });
        link.addEventListener('error', done, { once: true });
        setTimeout(done, timeoutMs);
    });
};

/**
 * Guarantees a Google font stylesheet is downloaded AND its @font-face glyphs are
 * decoded before resolving — crucial on initial load so Signature/Script fonts
 * never get stuck on fallback sans-serif.
 */
export const ensureGoogleFontLoaded = async (fontName) => {
    if (typeof document === 'undefined' || !fontName) return false;
    const clean = String(fontName).trim();
    if (!clean) return false;
    if (familyState.get(clean) === 'ok') return true;
    if (pendingFontLoads.has(clean)) return pendingFontLoads.get(clean);

    const meta = findFontMeta(clean);
    const id = `wb-font-${fontSlug(clean)}`;

    let link = document.getElementById(id);
    if (!link) {
        link = document.createElement('link');
        link.id = id;
        link.rel = 'stylesheet';
        link.crossOrigin = 'anonymous';
        link.dataset.wbFont = clean;
        link.href = buildGoogleFontHref([meta || { name: clean }]);
        link.addEventListener('error', () => {
            const plain = `https://fonts.googleapis.com/css2?family=${fontFamilyParam(clean)}&display=swap`;
            if (link.dataset.fallback !== '1' && link.getAttribute('href') !== plain) {
                link.dataset.fallback = '1';
                link.setAttribute('href', plain);
            } else {
                familyState.set(clean, 'fail');
            }
        });
        link.addEventListener('load', () => {
            link.dataset.wbLoaded = '1';
        }, { once: true });
        document.head.appendChild(link);
        familyState.set(clean, 'pending');
    }

    loadedFontIds.add(clean);

    const job = (async () => {
        // Wait for the CSS <link> first so @font-face rules exist before calling document.fonts.load()
        await waitForStylesheet(link, 4000);

        if (!(document.fonts && document.fonts.load)) {
            familyState.set(clean, 'ok');
            return true;
        }

        const rawWeights = String(meta?.weights || '400')
            .split(';')
            .map((w) => w.trim())
            .filter(Boolean);
        const weightsToLoad = rawWeights.length > 0 ? rawWeights : ['400'];

        try {
            const loadAll = Promise.all(
                weightsToLoad.map((w) => document.fonts.load(`${w} 20px "${clean}"`).catch(() => []))
            );
            const results = await Promise.race([
                loadAll,
                new Promise((resolve) => setTimeout(() => resolve([]), 3500))
            ]);
            const flat = Array.isArray(results) ? results.flat() : [];
            const isLoaded = flat.length > 0 || document.fonts.check(`${weightsToLoad[0]} 20px "${clean}"`);
            familyState.set(clean, isLoaded ? 'ok' : (familyState.get(clean) || 'pending'));
            return isLoaded;
        } catch {
            return false;
        } finally {
            pendingFontLoads.delete(clean);
        }
    })();

    pendingFontLoads.set(clean, job);
    return job;
};

export const ensureTypographyCategoryLoaded = async (category = 'all') => {
    if (typeof document === 'undefined') return;
    const catKey = category || 'all';

    const subset = catKey === 'all'
        ? TYPOGRAPHY_OPTIONS
        : TYPOGRAPHY_OPTIONS.filter((f) => (catKey === 'greek' ? Boolean(f.greek) : f.category === catKey));

    const chunkSize = 18;
    const linkPromises = [];
    for (let i = 0; i < subset.length; i += chunkSize) {
        const group = subset.slice(i, i + chunkSize);
        const id = `wb-font-cat-${catKey}-${i / chunkSize}`;
        let link = document.getElementById(id);
        if (!link) {
            link = document.createElement('link');
            link.id = id;
            link.rel = 'stylesheet';
            link.crossOrigin = 'anonymous';
            link.href = buildGoogleFontHref(group);
            link.addEventListener('load', () => {
                link.dataset.wbLoaded = '1';
            }, { once: true });
            document.head.appendChild(link);
        }
        linkPromises.push(waitForStylesheet(link, 4500));
    }

    loadedCategoryBatches.add(catKey);
    subset.forEach((f) => loadedFontIds.add(f.name));

    await Promise.all(linkPromises);

    // Explicitly trigger glyph decode for script fonts (or first visible batch) after CSS parses
    if (document.fonts && document.fonts.load && (catKey === 'script' || catKey === 'greek')) {
        await Promise.race([
            Promise.all(
                subset.slice(0, 24).map((f) => {
                    const w = String(f.weights || '400').split(';')[0] || '400';
                    return document.fonts.load(`${w} 18px "${f.name}"`).catch(() => []);
                })
            ),
            new Promise((resolve) => setTimeout(resolve, 3000))
        ]);
    }
};

export const ensureTypographyCatalogLoaded = async () => {
    // Load pairing signature fonts + script & greek categories cleanly on open
    await Promise.all([
        ensureTypographyCategoryLoaded('script'),
        ensureTypographyCategoryLoaded('greek'),
        ensureGoogleFontLoaded('Great Vibes'),
        ensureGoogleFontLoaded('Allura'),
        ensureGoogleFontLoaded('Parisienne'),
        ensureGoogleFontLoaded('Caveat'),
    ]);
};

export const TEMPLATE_CATEGORIES = [
    { id: 'all', label: 'All' },
    { id: 'gotham', label: 'Gotham & Noir' },
    { id: 'business', label: 'Business' },
    { id: 'commerce', label: 'Store & Lifestyle' },
    { id: 'creator', label: 'Tech & Media' },
    { id: 'light', label: 'Light & Minimal' }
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
    { id: 'gaming', name: 'Esports & Gaming', category: 'gotham', tagline: 'Scanline arena & drop cards', recommendedPalette: 'arkham', icon: 'Gamepad2' },

    // ───────────────────────── EXPANDED COLLECTION ─────────────────────────
    { id: 'photography', name: 'Photography Studio', category: 'light', tagline: 'Full-bleed gallery & lightbox grid', recommendedPalette: 'graphite_light', icon: 'Camera' },
    { id: 'travel', name: 'Travel & Tours', category: 'commerce', tagline: 'Destination cards & trip booking', recommendedPalette: 'porcelain', icon: 'Plane' },
    { id: 'fashion', name: 'Fashion Boutique', category: 'light', tagline: 'Clean lookbook & product rail', recommendedPalette: 'snow', icon: 'Shirt' },
    { id: 'education', name: 'Academy & Courses', category: 'business', tagline: 'Course modules & enrollment CTA', recommendedPalette: 'lavender', icon: 'GraduationCap' },
    { id: 'cafe', name: 'Coffee & Bakery', category: 'light', tagline: 'Warm menu board & daily specials', recommendedPalette: 'pearl', icon: 'Coffee' },
    { id: 'podcast', name: 'Podcast & Media', category: 'creator', tagline: 'Episode list & player spotlight', recommendedPalette: 'midnight', icon: 'Mic' },
    { id: 'lawfirm', name: 'Law & Consulting', category: 'business', tagline: 'Trusted practice areas & counsel', recommendedPalette: 'graphite_light', icon: 'Scale' },
    { id: 'wedding', name: 'Wedding & Events', category: 'light', tagline: 'Romantic invitation & schedule', recommendedPalette: 'blush', icon: 'Heart' },
    { id: 'beauty', name: 'Beauty & Spa', category: 'light', tagline: 'Serene treatments & bookings', recommendedPalette: 'lavender', icon: 'Sparkles' },
    { id: 'charity', name: 'NGO & Charity', category: 'business', tagline: 'Impact stats & donation drive', recommendedPalette: 'mint_light', icon: 'HeartHandshake' },
    { id: 'startup', name: 'Startup Launch', category: 'creator', tagline: 'Bold hero, waitlist & pricing', recommendedPalette: 'porcelain', icon: 'Rocket' },
    { id: 'architect', name: 'Architecture Studio', category: 'light', tagline: 'Minimal grid & project showcase', recommendedPalette: 'graphite_light', icon: 'Ruler' }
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

export const getTemplateBodyFont = (config, fallback) => {
    const body = config?.bodyFont || config?.font;
    if (body && body !== 'Inter') {
        return `"${body}", ${fallback || 'sans-serif'}`;
    }
    return fallback || 'Inter, sans-serif';
};
