import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import LanguageDetector from 'i18next-browser-languagedetector';

import en from './locales/en.json';
import el from './locales/el.json';
import de from './locales/de.json';
import ru from './locales/ru.json';
import cy from './locales/cy.json';
import es from './locales/es.json';
import tr from './locales/tr.json';
import fr from './locales/fr.json';
import ro from './locales/ro.json';

export const SUPPORTED_LANGUAGES = ['en', 'el', 'de', 'ru', 'cy', 'es', 'tr', 'fr', 'ro'];

export const normalizeLanguageCode = (value) => {
    if (!value) return null;
    const base = String(value).trim().toLowerCase().split(/[-_]/)[0];
    return SUPPORTED_LANGUAGES.includes(base) ? base : null;
};

let lastManualLanguageSwitch = { lang: null, at: 0 };

export const getRecentManualLanguageSwitch = (windowMs = 15000) => {
    if (!lastManualLanguageSwitch.lang) return null;
    if (Date.now() - lastManualLanguageSwitch.at > windowMs) return null;
    return lastManualLanguageSwitch;
};

const clearStaleI18nCookie = () => {
    if (typeof document === 'undefined') return;
    try {
        document.cookie = 'i18next=; Max-Age=0; path=/';
        document.cookie = 'i18next=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
    } catch {
        // Ignore cookie errors
    }
};

// Normalize legacy region codes or mismatched keys before i18next initializes
if (typeof window !== 'undefined') {
    try {
        clearStaleI18nCookie();
        const savedLang = normalizeLanguageCode(localStorage.getItem('language'));
        const savedI18next = normalizeLanguageCode(localStorage.getItem('i18nextLng'));
        const preferred = savedLang || savedI18next;
        if (preferred) {
            localStorage.setItem('language', preferred);
            localStorage.setItem('i18nextLng', preferred);
        }
    } catch {
        // Ignore storage errors
    }
}

i18n
    .use(LanguageDetector)
    .use(initReactI18next)
    .init({
        resources: {
            en: { translation: en },
            el: { translation: el },
            de: { translation: de },
            ru: { translation: ru },
            cy: { translation: cy },
            es: { translation: es },
            tr: { translation: tr },
            fr: { translation: fr },
            ro: { translation: ro }
        },
        supportedLngs: SUPPORTED_LANGUAGES,
        nonExplicitSupportedLngs: true,
        load: 'languageOnly',
        fallbackLng: 'en',
        react: {
            useSuspense: false
        },
        interpolation: {
            escapeValue: false // react already safes from xss
        },
        detection: {
            order: ['querystring', 'localStorage', 'navigator'],
            lookupQuerystring: 'lang',
            lookupLocalStorage: 'language',
            caches: ['localStorage']
        }
    });

export const applyAppLanguage = async (nextLang, { persist = true, markManual = false } = {}) => {
    const normalized = normalizeLanguageCode(nextLang);
    if (!normalized) return null;

    if (markManual) {
        lastManualLanguageSwitch = { lang: normalized, at: Date.now() };
    }

    if (persist && typeof window !== 'undefined') {
        try {
            localStorage.setItem('language', normalized);
            localStorage.setItem('i18nextLng', normalized);
        } catch {
            // Ignore storage errors
        }
        clearStaleI18nCookie();
        if (typeof document !== 'undefined' && document.documentElement) {
            document.documentElement.lang = normalized;
        }
        if (markManual) {
            try {
                const url = new URL(window.location.href);
                if (url.searchParams.has('lang') && normalizeLanguageCode(url.searchParams.get('lang')) !== normalized) {
                    url.searchParams.set('lang', normalized);
                    window.history.replaceState({}, '', url.pathname + url.search + url.hash);
                }
            } catch {
                // Ignore URL update errors
            }
        }
    }

    const currentResolved = normalizeLanguageCode(i18n.resolvedLanguage || i18n.language);
    if (markManual || currentResolved !== normalized || i18n.language !== normalized) {
        await i18n.changeLanguage(normalized);
    }

    return normalized;
};

export default i18n;
