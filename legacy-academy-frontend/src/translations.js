import { useTranslation as useI18n } from 'react-i18next';
import { normalizeLanguageCode } from './i18n';

export const useTranslation = () => {
    const { t, i18n } = useI18n();
    const lang = normalizeLanguageCode(i18n.resolvedLanguage || i18n.language) || 'en';
    return { t, i18n, lang };
};
