// Lightweight, dependency-free fake "AI website generator".
// Pure function: given a free-text prompt it returns a site blueprint.
// Returned shape (contract):
//   { businessName, slogan, description, ctaText, palette, template, hasStore, products }
// `palette` must be a key of THEME_COLORS and `template` must be a case handled
// by the WebsiteTemplateRenderer switch — both are kept as plain strings here.

const EN_STOP = [
    'i', 'want', 'a', 'an', 'the', 'website', 'web', 'site', 'page', 'for', 'my', 'our',
    'business', 'company', 'that', 'is', 'to', 'make', 'need', 'with', 'of', 'and', 'or',
    'new', 'build', 'online', 'please', 'can', 'you', 'me', 'create', 'design',
];

const GR_STOP = [
    'θελω', 'θέλω', 'ενα', 'ένα', 'μια', 'μία', 'ιστοσελιδα', 'ιστοσελίδα', 'σελιδα', 'σελίδα',
    'για', 'το', 'την', 'τον', 'τα', 'μαγαζι', 'μαγαζί', 'επιχειρηση', 'επιχείρηση', 'εταιρεια',
    'μου', 'που', 'ειναι', 'είναι', 'κανει', 'κάνει', 'εχω', 'έχω', 'θελουμε', 'και', 'να',
    'φτιαξε', 'φτιάξε', 'δημιουργησε', 'δημιούργησε', 'σε', 'με',
];

// Words that are meaningful as a fallback topic but should not end up in a name.
const TRAILING_FILLERS = new Set([
    'website', 'web', 'site', 'page', 'online', 'shop', 'store', 'eshop', 'brand',
    'company', 'business', 'service', 'services', 'project', 'landing', 'elite',
]);

const countHits = (keywords, tokens, lower) => keywords.reduce((score, kw) => {
    if (tokens.includes(kw)) return score + 1;
    if (kw.length >= 4 && lower.includes(kw)) return score + 1;
    return score;
}, 0);

const T = () => String(Date.now());

// Ordered rules: earlier rules win ties (they tend to be the more specific topic).
// The generic storefront rule sits last so specific topics beat it on a draw.
const TEMPLATE_RULES = [
    {
        keywords: ['gotham', 'batman', 'noir', 'dark knight', 'γκοθαμ'],
        content: (g) => ({
            businessName: g ? 'Gotham Atelier' : 'Wayne Noir Group',
            slogan: g ? 'Σκιές, Δύναμη & Απόλυτη Ακρίβεια.' : 'Built For The Shadows.',
            description: g ? 'Σκοτεινή αισθητική υψηλής ακρίβειας, αυστηρή αρχιτεκτονική και διακριτική πολυτέλεια.' : 'Architectural dark-mode precision, classified dossiers, and uncompromising presence.',
            ctaText: g ? 'Είσοδος' : 'Enter The Vault',
            palette: 'gotham',
            template: 'gotham',
        }),
    },
    {
        keywords: ['streetwear', 'drip', 'hoodie', 'streetwearlabel'],
        content: (g) => ({
            businessName: 'Nocturne Supply',
            slogan: 'Heavyweight Urban Archive.',
            description: g ? 'Περιορισμένες κυκλοφορίες streetwear 500GSM με παγκόσμια αποστολή.' : 'Limited-batch 500GSM streetwear essentials engineered for city nights.',
            ctaText: g ? 'Δείτε το Lookbook' : 'Shop The Archive',
            palette: 'batcave',
            template: 'streetwear',
            hasStore: true,
            products: [
                { id: T() + 1, name: 'Nocturne Boxy Hoodie (500GSM)', price: 120, image: 'https://images.unsplash.com/photo-1556905055-8f358a7a47b2?auto=format&fit=crop&q=80&w=600', stripeLink: '', sizes: ['S', 'M', 'L', 'XL', 'XXL'], badge: 'DROP' },
                { id: T() + 2, name: 'Reflective Cargo Pant', price: 98, image: 'https://images.unsplash.com/photo-1624378439575-d8705ad7ae80?auto=format&fit=crop&q=80&w=600', stripeLink: '', sizes: ['S', 'M', 'L', 'XL'], badge: 'LIMITED' },
                { id: T() + 3, name: 'Acid Graphic Tee', price: 48, image: 'https://images.unsplash.com/photo-1521572267360-ee0c2909d518?auto=format&fit=crop&q=80&w=600', stripeLink: '', sizes: ['XS', 'S', 'M', 'L', 'XL'], badge: 'NEW' },
            ],
        }),
    },
    {
        keywords: ['crypto', 'web3', 'defi', 'token', 'blockchain', 'nft'],
        content: (g) => ({
            businessName: g ? 'Aegis Protocol' : 'Aegis Web3 Protocol',
            slogan: g ? 'Αποκεντρωμένη Ταχύτητα & Ασφάλεια.' : 'Zero-Latency Onchain Liquidity.',
            description: g ? 'Θεσμικού επιπέδου αποκεντρωμένη υποδομή με real-time διαφάνεια και audited smart contracts.' : 'Institutional-grade decentralized infrastructure engineered with audited vaults and sub-second finality.',
            ctaText: g ? 'Άνοιγμα App' : 'Launch App',
            palette: 'gotham_frost',
            template: 'crypto',
        }),
    },
    {
        keywords: ['gym', 'γυμναστηριο', 'γυμναστήριο', 'fitness', 'workout', 'crossfit', 'pilates', 'yoga', 'bodybuilding'],
        content: (g) => ({
            businessName: g ? 'Titan Fitness' : 'Apex Gym',
            slogan: g ? 'Ξεπέρασε τα όριά σου.' : 'Push Beyond Your Limits.',
            description: g ? 'Ζήστε την απόλυτη εμπειρία fitness σε υπερσύγχρονες εγκαταστάσεις πολλών τετραγωνικών, εξοπλισμένες με τα πιο σύγχρονα μηχανήματα της αγοράς. Η εξειδικευμένη ομάδα των certified personal trainers μας βρίσκεται δίπλα σας σε κάθε βήμα.' : 'Experience the ultimate fitness journey in our expansive, state-of-the-art facilities equipped with industry-leading machinery. Our elite team of certified personal trainers is by your side every step of the way.',
            ctaText: g ? 'Ξεκινήστε Τώρα' : 'Start Training',
            palette: 'green',
            template: 'fitness',
        }),
    },
    {
        keywords: ['luxury', 'watch', 'watches', 'jewelry', 'jewel', 'κοσμημα', 'κοσμήματα', 'χρυσ', 'ρολοι', 'ρολόι'],
        content: (g) => ({
            businessName: g ? 'Aethelgard Horlogerie' : 'Aurelius Heritage',
            slogan: g ? 'Η διαχρονική τελειότητα της πολυτέλειας.' : 'Timeless Mastery of Luxury.',
            description: g ? 'Μοναδικά αριστουργήματα υψηλής ωρολογοποιίας και χειροποίητα κοσμήματα για απαιτητικούς συλλέκτες.' : 'Exquisite haute horlogerie and handcrafted heirloom jewelry for discerning connoisseurs.',
            ctaText: g ? 'Ανακαλύψτε τη Συλλογή' : 'Explore Collection',
            palette: 'gold',
            template: 'luxury',
        }),
    },
    {
        keywords: ['agency', 'consult', 'consulting', 'συμβουλ', 'marketing', 'branding', 'advisory'],
        content: (g) => ({
            businessName: g ? 'Vanguard Strategic Agency' : 'Vanguard Capital Partners',
            slogan: g ? 'Κλιμακώστε την επιχείρησή σας παγκοσμίως.' : 'Scale Your Enterprise Globally.',
            description: g ? 'Στρατηγική καθοδήγηση, digital marketing υψηλής απόδοσης και scaling για πρωτοπόρες εταιρείες.' : 'Elite management consulting and high-ROI growth architecture for high-performing brands.',
            ctaText: g ? 'Κλείστε Consultation' : 'Book Consultation',
            palette: 'midnight',
            template: 'agency',
        }),
    },
    {
        keywords: ['barber', 'κουρειο', 'κουρείο', 'hair', 'κομμωτ'],
        content: (g) => ({
            businessName: g ? 'Noir Heritage Barber' : 'The Obsidian Barber',
            slogan: g ? 'Κλασική Τέχνη. Απόλυτο Στυλ.' : 'Sharp Cuts. Timeless Craft.',
            description: g ? 'Παραδοσιακό ξύρισμα με ζεστές πετσέτες, σύγχρονα fades και περιποίηση γενειάδας από master barbers.' : 'Master fades, hot towel straight-razor shaves, and gentleman grooming rituals.',
            ctaText: g ? 'Κλείστε Ραντεβού' : 'Book A Chair',
            palette: 'gotham',
            template: 'barber',
        }),
    },
    {
        keywords: ['music', 'dj', 'label', 'album', 'μουσικ', 'band', 'record'],
        content: (g) => ({
            businessName: g ? 'Nightfall Records' : 'Obsidian Sound',
            slogan: g ? 'Ο Ήχος Της Νέας Εποχής.' : 'Sound Beyond The Static.',
            description: g ? 'Επίσημη δισκογραφία, exclusive singles, επερχόμενα live shows και merch drops.' : 'Official releases, tour dates, studio sessions, and exclusive collector editions.',
            ctaText: g ? 'Ακούστε Τώρα' : 'Stream Release',
            palette: 'obsidian_violet',
            template: 'music',
        }),
    },
    {
        keywords: ['club', 'night', 'nightclub', 'party', 'event', 'vip', 'lounge'],
        content: (g) => ({
            businessName: g ? 'Velvet Room Athens' : 'The Midnight Lounge',
            slogan: g ? 'Η Νύχτα Ανήκει Σε Εμάς.' : 'After Hours Exclusives.',
            description: g ? 'VIP τραπέζια, guest DJs παγκόσμιας κλάσης και private events μέχρι το ξημέρωμα.' : 'Private bottle service, curated international lineups, and unforgettable late-night experiences.',
            ctaText: g ? 'Κράτηση VIP' : 'Reserve Table',
            palette: 'arkham',
            template: 'nightlife',
        }),
    },
    {
        keywords: ['clinic', 'doctor', 'medical', 'dent', 'dental', 'ιατρ', 'κλινικ', 'health'],
        content: (g) => ({
            businessName: g ? 'Aura Medical Atelier' : 'Lumiere Medical Clinic',
            slogan: g ? 'Επιστήμη, Φροντίδα & Αποτελέσματα.' : 'Precision Care & Modern Aesthetics.',
            description: g ? 'Προηγμένες ιατρικές θεραπείες και εξατομικευμένη φροντίδα με διεθνείς πιστοποιήσεις.' : 'Board-certified specialists offering personalized clinical care and modern wellness treatments.',
            ctaText: g ? 'Κλείστε Επίσκεψη' : 'Book Consultation',
            palette: 'light',
            template: 'medical',
        }),
    },

    // ─────────────────────────── EXPANDED TOPICS ───────────────────────────
    {
        keywords: ['photography', 'photographer', 'photo', 'shooting', 'φωτογραφ'],
        content: (g) => ({
            businessName: g ? 'Atelier Φως' : 'Atelier Lumen',
            slogan: g ? 'Στιγμές που Μένουν για Πάντα.' : 'Moments That Last Forever.',
            description: g ? 'Φωτογραφικό στούντιο που αποτυπώνει γάμους, πορτρέτα και επαγγελματικές ιστορίες με κινηματογραφικό φωτισμό και editorial ματιά.' : 'A full-service photography studio capturing weddings, portraits, and brand stories with cinematic light and an editorial eye.',
            ctaText: g ? 'Δείτε το Portfolio' : 'View Portfolio',
            palette: 'graphite_light',
            template: 'photography',
        }),
    },
    {
        keywords: ['travel', 'tour', 'tours', 'trip', 'vacation', 'destination', 'holiday', 'ταξιδι', 'τουρισμ'],
        content: (g) => ({
            businessName: g ? 'Meridian Ταξίδια' : 'Meridian Voyages',
            slogan: g ? 'Ταξίδια Πέρα από τον Χάρτη.' : 'Journeys Beyond The Map.',
            description: g ? 'Επιλεγμένες εκδρομές και εξατομικευμένα ταξίδια σε κρυφούς προορισμούς, με μικρές ομάδες και έμπειρους τοπικούς ξεναγούς.' : 'Curated tours and tailor-made itineraries across hidden destinations, with small groups and expert local guides.',
            ctaText: g ? 'Σχεδιάστε το Ταξίδι' : 'Plan Your Trip',
            palette: 'porcelain',
            template: 'travel',
        }),
    },
    {
        keywords: ['fashion', 'boutique', 'μοδα', 'μόδα'],
        content: (g) => ({
            businessName: 'Maison Noire',
            slogan: g ? 'Διακριτική Πολυτέλεια, Έντονη Παρουσία.' : 'Quiet Luxury, Loud Presence.',
            description: g ? 'Επιλεγμένο boutique με αναβαθμισμένα essentials από premium υλικά, σχεδιασμένα να κρατούν πέρα από τη σεζόν.' : 'A curated boutique of elevated ready-to-wear essentials, crafted from premium materials and designed to last beyond the season.',
            ctaText: g ? 'Δείτε τη Συλλογή' : 'Shop The Collection',
            palette: 'snow',
            template: 'fashion',
            hasStore: true,
            products: [
                { id: T() + 1, name: 'Silk Slip Midi Dress', price: 190, image: 'https://images.unsplash.com/photo-1490481651871-ab68de25d43d?auto=format&fit=crop&q=80&w=600', stripeLink: '', sizes: ['XS', 'S', 'M', 'L', 'XL'], badge: 'NEW' },
                { id: T() + 2, name: 'Tailored Wool Blazer', price: 240, image: 'https://images.unsplash.com/photo-1591047139829-d91aecb6caea?auto=format&fit=crop&q=80&w=600', stripeLink: '', sizes: ['XS', 'S', 'M', 'L', 'XL'], badge: 'BEST SELLER' },
                { id: T() + 3, name: 'Minimal Leather Tote', price: 165, image: 'https://images.unsplash.com/photo-1584917865442-de89df76afd3?auto=format&fit=crop&q=80&w=600', stripeLink: '', sizes: ['One Size'], badge: 'LIMITED' },
            ],
        }),
    },
    {
        keywords: ['course', 'courses', 'education', 'school', 'academy', 'classes', 'μαθημα', 'σχολ', 'εκπαιδευ'],
        content: (g) => ({
            businessName: g ? 'Brightpath Ακαδημία' : 'Brightpath Academy',
            slogan: g ? 'Μάθε Σήμερα. Ηγήσου Αύριο.' : 'Learn Today. Lead Tomorrow.',
            description: g ? 'Μαθήματα από ειδικούς και δομημένες διαδρομές μάθησης που σε βοηθούν να κατακτήσεις νέες δεξιότητες με τον δικό σου ρυθμό.' : 'Expert-led courses and structured learning paths designed to help you master new skills at your own pace.',
            ctaText: g ? 'Δείτε τα Μαθήματα' : 'Browse Courses',
            palette: 'lavender',
            template: 'education',
        }),
    },
    {
        keywords: ['cafe', 'coffee', 'bakery', 'espresso', 'brunch', 'καφε', 'αρτοποι'],
        content: (g) => ({
            businessName: 'Roasted & Co.',
            slogan: g ? 'Φρεσκοψημένος Καφές, Κάθε Πρωί.' : 'Freshly Brewed, Every Morning.',
            description: g ? 'Artisan coffee house με single-origin καφέδες, φρεσκοψημένα γλυκά και μια ζεστή γωνιά για τη γειτονιά.' : 'An artisan coffee house serving single-origin roasts, freshly baked pastries, and a warm corner for the neighbourhood.',
            ctaText: g ? 'Δείτε το Μενού' : "See Today's Menu",
            palette: 'pearl',
            template: 'cafe',
            hasStore: true,
            products: [
                { id: T() + 1, name: 'Single-Origin Beans (1kg)', price: 22, image: 'https://images.unsplash.com/photo-1447933601403-0c6688de566e?auto=format&fit=crop&q=80&w=600', stripeLink: '', badge: 'BEST SELLER' },
                { id: T() + 2, name: 'Artisan Cold Brew Pack', price: 15, image: 'https://images.unsplash.com/photo-1461023058943-07fcbe16d735?auto=format&fit=crop&q=80&w=600', stripeLink: '', badge: 'NEW' },
                { id: T() + 3, name: 'Butter Croissant Box (6)', price: 12, image: 'https://images.unsplash.com/photo-1555507036-ab1f4038808a?auto=format&fit=crop&q=80&w=600', stripeLink: '', badge: 'FRESH' },
            ],
        }),
    },
    {
        keywords: ['podcast', 'radio', 'episode', 'επεισοδι'],
        content: (g) => ({
            businessName: 'Signal Room',
            slogan: g ? 'Ιστορίες που Αξίζει να Ακούσεις.' : 'Stories Worth Hitting Play On.',
            description: g ? 'Εβδομαδιαίο podcast με ειλικρινείς συζητήσεις με founders, creators και ανθρώπους που διαμορφώνουν το μέλλον.' : 'A weekly podcast featuring unfiltered conversations with founders, creators, and the people shaping what comes next.',
            ctaText: g ? 'Ακούστε Τώρα' : 'Listen Now',
            palette: 'midnight',
            template: 'podcast',
        }),
    },
    {
        keywords: ['lawyer', 'law', 'attorney', 'legal', 'δικηγορ'],
        content: (g) => ({
            businessName: 'Sterling & Vale',
            slogan: g ? 'Συμβουλές που Εμπιστεύεσαι.' : 'Counsel You Can Trust.',
            description: g ? 'Σύγχρονο δικηγορικό γραφείο με ξεκάθαρη και στρατηγική καθοδήγηση σε εταιρικά, οικογενειακά και ακίνητα ζητήματα.' : 'A modern law practice delivering clear, strategic advice in corporate, family, and property matters.',
            ctaText: g ? 'Κλείστε Ραντεβού' : 'Book A Consultation',
            palette: 'graphite_light',
            template: 'lawfirm',
        }),
    },
    {
        keywords: ['wedding', 'bride', 'groom', 'marriage', 'γαμ', 'νυφ'],
        content: (g) => ({
            businessName: 'Ever After Studio',
            slogan: g ? 'Κάθε Ιστορία Αγάπης Το Αξίζει.' : 'Every Love Story Deserves This.',
            description: g ? 'Διοργάνωση γάμων και διακόσμηση εκδηλώσεων που μετατρέπουν τη γιορτή σας σε μια αξέχαστη, άψογα οργανωμένη μέρα.' : 'Wedding planning and event styling that turns your celebration into an unforgettable, beautifully coordinated day.',
            ctaText: g ? 'Σχεδιάστε τη Μέρα σας' : 'Plan Your Day',
            palette: 'blush',
            template: 'wedding',
        }),
    },
    {
        keywords: ['beauty', 'spa', 'salon', 'makeup', 'skincare', 'ομορφ'],
        content: (g) => ({
            businessName: 'Lumiere Spa',
            slogan: g ? 'Λάμψη, Χαλάρωση, Ανανέωση.' : 'Glow, Restore, Renew.',
            description: g ? 'Ήρεμο spa και στούντιο ομορφιάς με περιποιήσεις προσώπου, μασάζ και εξατομικευμένες θεραπείες σε ένα χαλαρωτικό περιβάλλον.' : 'A serene spa and beauty studio offering facials, massage, and personalised treatments in a calming space.',
            ctaText: g ? 'Κλείστε Θεραπεία' : 'Book Treatment',
            palette: 'lavender',
            template: 'beauty',
        }),
    },
    {
        keywords: ['charity', 'ngo', 'donate', 'donation', 'nonprofit', 'φιλανθρωπ'],
        content: (g) => ({
            businessName: 'Hands United',
            slogan: g ? 'Μικρές Πράξεις. Μεγάλη Αλλαγή.' : 'Small Actions. Big Change.',
            description: g ? 'Μη κερδοσκοπικός οργανισμός που κινητοποιεί εθελοντές και δωρεές για ουσιαστικό, διαρκές έργο σε κοινότητες που το έχουν ανάγκη.' : 'A non-profit mobilising volunteers and donations to bring real, lasting impact to communities in need.',
            ctaText: g ? 'Δωρίστε Τώρα' : 'Donate Today',
            palette: 'mint_light',
            template: 'charity',
        }),
    },
    {
        keywords: ['startup', 'launch', 'waitlist', 'beta', 'mvp'],
        content: (g) => ({
            businessName: 'Launchpad',
            slogan: g ? 'Το Μέλλον Ξεκινά Εδώ.' : 'The Future Starts Here.',
            description: g ? 'Ένα νέο, τολμηρό προϊόν που λύνει ένα πραγματικό πρόβλημα — μπες στη λίστα αναμονής και πάρε πρόσβαση πριν από όλους.' : 'A bold new product built to solve a real problem — join the waitlist and get early access before everyone else.',
            ctaText: g ? 'Μπες στη Λίστα' : 'Join Waitlist',
            palette: 'porcelain',
            template: 'startup',
        }),
    },
    {
        keywords: ['architect', 'architecture', 'αρχιτεκτον'],
        content: (g) => ({
            businessName: 'Form & Solidity',
            slogan: g ? 'Χώροι με Σκοπό.' : 'Spaces Built With Intent.',
            description: g ? 'Στούντιο αρχιτεκτονικής που δημιουργεί μίνιμαλ, φωτεινούς χώρους με ακριβή γεωμετρία και διαχρονικά υλικά.' : 'An architecture studio shaping minimal, light-filled spaces through precise geometry and enduring materials.',
            ctaText: g ? 'Δείτε τα Έργα' : 'View Projects',
            palette: 'graphite_light',
            template: 'architect',
        }),
    },

    // ─────────────────────────── ORIGINAL TECH + STORE ───────────────────────────
    {
        keywords: ['tech', 'technology', 'software', 'saas', 'ai', 'cloud', 'app', 'λογισμικο', 'πλατφορμ'],
        content: (g) => ({
            businessName: g ? 'Nexus AI Platform' : 'Nexus AI Cloud',
            slogan: g ? 'Αυτοματοποιήστε τα πάντα με τεχνητή νοημοσύνη.' : 'Automate Everything With Precision AI.',
            description: g ? 'Παρέχουμε ολοκληρωμένες και πρωτοποριακές υποδομές λογισμικού και AI, σχεδιασμένες για την απόλυτη αποδοτικότητα της επιχείρησής σας.' : 'We deliver enterprise-grade AI infrastructure and scalable software built to power the next generation of digital giants.',
            ctaText: g ? 'Δωρεάν Δοκιμή' : 'Start Free Trial',
            palette: 'neon',
            template: 'saas',
        }),
    },
];

// The generic storefront rule is defined separately so it can branch on shoes vs
// apparel while always living last in the priority order.
const STORE_KEYWORDS = ['shoe', 'shoes', 'sneaker', 'sneakers', 'παπουτσι', 'παπούτσι', 'cloth', 'clothing', 'apparel', 'store', 'eshop', 'shop', 'καταστημα', 'ρουχ'];
const SHOE_KEYWORDS = ['shoe', 'shoes', 'sneaker', 'sneakers', 'παπουτσι', 'παπούτσι'];

const buildStoreContent = (g, lower, tokens) => {
    const isShoe = countHits(SHOE_KEYWORDS, tokens, lower) > 0;
    if (isShoe) {
        return {
            businessName: 'Kicks Syndicate',
            slogan: 'Official Streetwear & Sneaker Drops.',
            description: g ? 'Αυθεντικά limited edition sneakers και street footwear με άμεση αποστολή και ασφαλείς πληρωμές Stripe.' : 'Authentic limited edition sneakers & street footwear with instant Stripe checkout.',
            ctaText: g ? 'Δείτε το Drop' : 'Shop Latest Drop',
            palette: 'amber',
            template: 'ecommerce',
            hasStore: true,
            products: [
                { id: T() + 1, name: 'Syndicate Cyber High Top', price: 180, image: 'https://images.unsplash.com/photo-1552346154-21d32810aba3?auto=format&fit=crop&q=80&w=600', stripeLink: '', sizes: ['EU 40', 'EU 41', 'EU 42', 'EU 43', 'EU 44', 'EU 45'], badge: 'DROP' },
                { id: T() + 2, name: 'Runner Stealth Phantom', price: 145, image: 'https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&q=80&w=600', stripeLink: '', sizes: ['EU 39', 'EU 40', 'EU 41', 'EU 42', 'EU 43', 'EU 44'], badge: 'HOT' },
                { id: T() + 3, name: 'Legacy Minimalist White', price: 120, image: 'https://images.unsplash.com/photo-1595950653106-6c9ebd614d3a?auto=format&fit=crop&q=80&w=600', stripeLink: '', sizes: ['EU 40', 'EU 41', 'EU 42', 'EU 43', 'EU 44', 'EU 45'], badge: 'BEST SELLER' },
            ],
        };
    }
    return {
        businessName: 'Sovereign Apparel',
        slogan: 'Heavyweight Luxury Streetwear.',
        description: g ? 'Υψηλής ποιότητας 500GSM hoodies, oversized tees και luxury basics σχεδιασμένα για απαιτητικούς.' : 'Premium 500GSM heavyweight hoodies, oversized tees & luxury basics designed for high performers.',
        ctaText: g ? 'Δείτε το Drop' : 'Shop Latest Drop',
        palette: 'amber',
        template: 'ecommerce',
        hasStore: true,
        products: [
            { id: T() + 1, name: 'Heavyweight Boxy Hoodie (500GSM)', price: 110, image: 'https://images.unsplash.com/photo-1556905055-8f358a7a47b2?auto=format&fit=crop&q=80&w=600', stripeLink: '', sizes: ['S', 'M', 'L', 'XL', 'XXL'], badge: 'BEST SELLER' },
            { id: T() + 2, name: 'Oversized Acid Wash Tee', price: 45, image: 'https://images.unsplash.com/photo-1521572267360-ee0c2909d518?auto=format&fit=crop&q=80&w=600', stripeLink: '', sizes: ['XS', 'S', 'M', 'L', 'XL', 'XXL'], badge: 'NEW' },
            { id: T() + 3, name: 'Tactical Cargo Pants', price: 95, image: 'https://images.unsplash.com/photo-1624378439575-d8705ad7ae80?auto=format&fit=crop&q=80&w=600', stripeLink: '', sizes: ['S', 'M', 'L', 'XL'], badge: 'LIMITED' },
        ],
    };
};

export const simulateAIGeneration = (prompt) => {
    const source = typeof prompt === 'string' ? prompt : '';
    const lower = source.toLowerCase();
    const isGreek = /[α-ωά-ώϊϋΐΰ]/i.test(lower);

    // Robust tokenisation: split on anything that is not a latin/greek letter or digit.
    const tokens = lower.split(/[^a-z0-9α-ωά-ώϊϋΐΰ]+/i).filter(Boolean);

    const stopWords = new Set(isGreek ? GR_STOP : EN_STOP);
    const coreWords = tokens.filter((w) => w.length > 2 && !stopWords.has(w));

    const topicWords = coreWords.slice();
    while (topicWords.length > 1 && TRAILING_FILLERS.has(topicWords[topicWords.length - 1])) {
        topicWords.pop();
    }

    let coreTopic;
    if (topicWords.length === 0) {
        coreTopic = isGreek ? 'Επιχείρηση' : 'Business';
    } else if (isGreek) {
        const joined = topicWords.join(' ');
        coreTopic = joined.charAt(0).toUpperCase() + joined.slice(1);
    } else {
        coreTopic = topicWords.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
    }

    // Generic premium default (fallback branch).
    let result = {
        businessName: `${coreTopic} Elite`,
        slogan: isGreek ? `Η απόλυτη εμπειρία ${coreTopic} για εσάς.` : `The Ultimate ${coreTopic} Experience.`,
        description: isGreek
            ? `Καλωσορίσατε στον κορυφαίο προορισμό για υπηρεσίες στον τομέα: ${coreTopic}. Με οδηγό το πάθος για την τελειότητα, την καινοτομία και την πολυετή εμπειρία μας, προσφέρουμε εξατομικευμένες λύσεις που καλύπτουν κάθε σας ανάγκη. Η αφοσίωσή μας στην άριστη εξυπηρέτηση πελατών και η προσοχή στην παραμικρή λεπτομέρεια εγγυώνται αποτελέσματα που ξεπερνούν τις προσδοκίες σας.`
            : `Welcome to the premier destination for industry-leading services in ${coreTopic}. Driven by a passion for excellence, continuous innovation, and years of expertise, we offer tailor-made solutions to meet your unique needs. Our unwavering commitment to outstanding customer service and meticulous attention to detail ensure results that exceed your highest expectations.`,
        ctaText: isGreek ? 'Ξεκινήστε Τώρα' : 'Get Started',
        palette: 'gold',
        template: 'classic',
        hasStore: false,
        products: [],
    };

    // Token-scoring matcher: count keyword hits per rule and pick the best (ties -> earlier rule).
    let bestScore = 0;
    let bestContent = null;
    for (const rule of TEMPLATE_RULES) {
        const score = countHits(rule.keywords, tokens, lower);
        if (score > bestScore) {
            bestScore = score;
            bestContent = rule.content(isGreek);
        }
    }

    // Generic storefront (lowest priority, only wins if nothing else scored).
    const storeScore = countHits(STORE_KEYWORDS, tokens, lower);
    if (storeScore > bestScore) {
        bestScore = storeScore;
        bestContent = buildStoreContent(isGreek, lower, tokens);
    }

    if (bestContent) {
        result = { ...result, ...bestContent };
    }

    return {
        businessName: result.businessName,
        slogan: result.slogan,
        description: result.description,
        ctaText: result.ctaText,
        palette: result.palette,
        template: result.template,
        hasStore: result.hasStore,
        products: result.products,
    };
};
