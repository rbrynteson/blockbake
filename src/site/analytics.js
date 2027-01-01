/**
 * Google Analytics for the real site only, so previews and test addresses do not count as visits.
 * @param {import('../config/validate.js').LoadedConfig} config
 */
export function googleAnalytics({ analytics, domain }) {
    if (!analytics.google || !domain) return '';
    // Both values were checked when the config was loaded, so they are safe inside a script.
    return `<script>
if (['${domain}', 'www.${domain}'].includes(location.hostname)) {
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { dataLayer.push(arguments); };
    gtag('js', new Date());
    gtag('config', '${analytics.google}');
    const script = document.createElement('script');
    script.async = true;
    script.src = 'https://www.googletagmanager.com/gtag/js?id=${analytics.google}';
    document.head.append(script);
}
</script>`;
}
