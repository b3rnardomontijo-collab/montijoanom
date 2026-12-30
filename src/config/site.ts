/**
 * Central brand + copy configuration.
 * Swap names, nav, CTAs and legal copy here — components read from this file only.
 */
export interface NavItem {
  label: string;
  href: string;
}

export interface FooterLink {
  label: string;
  href: string;
  external?: boolean;
}

export interface SiteConfig {
  name: string;
  domain: string;
  title: string;
  description: string;
  tagline: string;
  nav: NavItem[];
  primaryCta: NavItem;
  dashboard: {
    title: string;
    subtitle: string;
    statusLabel: string;
    backLabel: string;
    nav: NavItem[];
  };
  footer: {
    blurb: string;
    columns: { title: string; links: FooterLink[] }[];
    disclaimer: string;
    snapshot: string;
  };
  evidenceLegend: { id: 'verified' | 'company_claim' | 'inferred'; mark: string; label: string; note: string }[];
}

export const site: SiteConfig = {
  name: 'montijoanom',
  domain: 'https://montijoanom.vercel.app',
  title: 'montijoanom — Your data, quietly withdrawn',
  description:
    'Automated data-broker removals with a calm, transparent dashboard. An evidence-tagged, clean-room reconstruction of the Incogni product surface.',
  tagline: 'Your data, quietly withdrawn.',

  nav: [
    { label: 'How it works', href: '/#how-it-works' },
    { label: 'Coverage', href: '/#coverage' },
    { label: 'Compare', href: '/#compare' },
    { label: 'Pricing', href: '/#pricing' },
    { label: 'Transparency', href: '/#limits' },
    { label: 'FAQ', href: '/#faq' },
  ],

  primaryCta: { label: 'Open dashboard', href: '/dashboard' },

  dashboard: {
    title: 'Protection overview',
    subtitle: 'A calm view of every broker, request, and re-check.',
    statusLabel: 'Monitoring active',
    backLabel: 'Back to site',
    nav: [
      { label: 'Overview', href: '#overview' },
      { label: 'Timeline', href: '#timeline' },
      { label: 'Requests', href: '#requests' },
      { label: 'Architecture', href: '#architecture' },
      { label: 'Transparency', href: '#limits' },
    ],
  },

  footer: {
    blurb:
      'Quiet protection from data brokers. Discovery, removal requests, verification, and re-checks on one calm surface.',
    columns: [
      {
        title: 'Product',
        links: [
          { label: 'How it works', href: '/#how-it-works' },
          { label: 'Coverage', href: '/#coverage' },
          { label: 'Pricing', href: '/#pricing' },
          { label: 'Dashboard', href: '/dashboard' },
          { label: 'Removal workspace', href: '/account' },
        ],
      },
      {
        title: 'Trust',
        links: [
          { label: 'Transparency', href: '/#limits' },
          { label: 'FAQ', href: '/#faq' },
          { label: 'Sources', href: '/#sources' },
        ],
      },
    ],
    disclaimer:
      'montijoanom is an independent, clean-room reconstruction of the Incogni product surface, published as a design and engineering reference. It is not affiliated with Incogni, Surfshark, or DeleteMe. Coverage figures and prices are a dated snapshot and change over time.',
    snapshot: 'Snapshot · December 2026',
  },

  evidenceLegend: [
    { id: 'verified', mark: 'V', label: 'Verified', note: 'Publicly documented on vendor pages, help center, or independent reviews.' },
    { id: 'company_claim', mark: 'C', label: 'Company claim', note: 'Stated by the vendor; not independently audited.' },
    { id: 'inferred', mark: 'I', label: 'Inferred', note: 'Reverse-engineered from observable product behavior and public copy.' },
  ],
};

export function absoluteUrl(path = '/'): string {
  const base = site.domain.replace(/\/$/, '');
  return `${base}${path.startsWith('/') ? path : `/${path}`}`;
}

export default site;
