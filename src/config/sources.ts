/**
 * Public sources used for the evidence-tagged figures on this site.
 * Every entry was reachable when the snapshot was taken (December 2026).
 */
export interface SourceLink {
  label: string;
  url: string;
}

export const sources: SourceLink[] = [
  { label: 'Incogni — Plans and pricing', url: 'https://incogni.com/pricing' },
  { label: 'Incogni Help Center — Plans, prices, and custom removals', url: 'https://support.incogni.com/hc/en-us' },
  { label: 'PCMag — Incogni Review', url: 'https://www.pcmag.com/reviews/incogni' },
  {
    label: 'PCMag — DeleteMe vs. Incogni: which data removal service is right for you',
    url: 'https://www.pcmag.com/comparisons/deleteme-vs-incogni-which-personal-data-removal-service-is-right-for-you',
  },
  { label: 'Security.org — Incogni Review and Pricing', url: 'https://www.security.org/data-removal/incogni/' },
  { label: 'Security.org — DeleteMe vs. Incogni', url: 'https://www.security.org/data-removal/deleteme-vs-incogni/' },
  { label: 'DeleteMe — Plans and pricing', url: 'https://joindeleteme.com/pricing/' },
  { label: 'CyberInsider — Incogni vs. DeleteMe', url: 'https://cyberinsider.com/data-removal/incogni-vs-deleteme/' },
];
