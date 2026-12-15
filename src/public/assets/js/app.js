import { initOJ } from '../../vendor/oj-designsystem/index.js';
import i18next from '../../vendor/i18next/index.js';

await i18next.init({
    lng: navigator.language,
    fallbackLng: 'en',
    supportedLngs: ['de', 'en'],
    load: 'languageOnly',
    resources: {
        en: { translation: { welcome: 'Welcome to your app.' } },
        de: { translation: { welcome: 'Willkommen in deiner App.' } },
    },
});
document.documentElement.lang = i18next.resolvedLanguage;
document.querySelector('#welcome').textContent = i18next.t('welcome');
initOJ();
