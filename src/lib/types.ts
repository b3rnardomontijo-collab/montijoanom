/** Shared data contracts for the JSON layer in src/data. */

export type EvidenceStatus = 'verified' | 'company_claim' | 'inferred';

export type BrokerCategory = 'people-search' | 'marketing' | 'risk' | 'recruitment' | 'financial';

export type RequestStatus = 'removed' | 'in_progress' | 'awaiting' | 'not_found';

export type Coverage = 'automated' | 'custom' | 'not_covered';

export type Origin = 'registry' | 'custom_removal';

export interface DataMeta {
  asOf: string;
  source: string;
  demoState?: boolean;
  note?: string;
}

/* ---------- metrics ---------- */
export interface Metric {
  id: string;
  label: string;
  value: string;
  note: string;
  evidenceStatus: EvidenceStatus;
  asOf: string;
  accent: 'indigo' | 'violet';
  /** Illustrative fill for the card bar (0–1); inferred UI, not a vendor figure. */
  progress: number;
}

export interface MetricsFile {
  meta: DataMeta;
  metrics: Metric[];
}

/* ---------- workflow ---------- */
export interface WorkflowStep {
  id: string;
  index: string;
  title: string;
  summary: string;
  detail: string;
  timing: string;
  badge: string;
  evidence: EvidenceStatus;
}

export interface WorkflowFile {
  meta: DataMeta;
  steps: WorkflowStep[];
}

/* ---------- brokers / requests ---------- */
export interface Broker {
  id: string;
  broker: string;
  category: BrokerCategory;
  status: RequestStatus;
  coverage: Coverage;
  evidenceStatus: EvidenceStatus;
  asOf: string;
  updated: string;
  origin: Origin;
  note?: string;
}

export interface BrokersFile {
  meta: DataMeta;
  brokers: Broker[];
}

export interface CustomRemovalInput {
  broker: string;
  website?: string;
  category: BrokerCategory;
  note?: string;
}

/* ---------- comparison ---------- */
export interface ComparisonPoint {
  label: string;
  value: string;
  evidenceStatus: EvidenceStatus;
}

export interface ComparisonSide {
  id: 'incogni' | 'deleteme';
  title: string;
  kicker: string;
  summary: string;
  points: ComparisonPoint[];
}

export interface ComparisonRow {
  id: string;
  label: string;
  incogni: string;
  incogniEvidence: EvidenceStatus;
  deleteme: string;
  deletemeEvidence: EvidenceStatus;
}

export interface ComparisonFile {
  meta: DataMeta;
  sides: ComparisonSide[];
  matrix: ComparisonRow[];
}

/* ---------- limitations ---------- */
export interface Limitation {
  id: string;
  title: string;
  body: string;
  evidenceStatus: EvidenceStatus;
}

export interface LimitationsFile {
  meta: DataMeta;
  limitations: Limitation[];
}

/* ---------- pricing ---------- */
export interface PricingPlan {
  id: string;
  name: string;
  blurb: string;
  /** Per-month price when billed monthly. Null when the plan is annual-only. */
  monthly: number | null;
  /** Full yearly price. */
  yearly: number;
  /** Optional first-year promotional yearly price. */
  introYearly?: number;
  people: string;
  featured?: boolean;
  features: string[];
  evidenceStatus: EvidenceStatus;
}

export interface PricingFile {
  meta: DataMeta;
  plans: PricingPlan[];
  guarantee: string;
}

/* ---------- FAQ ---------- */
export interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

export interface FaqFile {
  meta: DataMeta;
  faq: FaqItem[];
}

/* ---------- architecture ---------- */
export interface ArchitectureLayer {
  id: string;
  title: string;
  items: string[];
  evidenceStatus: EvidenceStatus;
}

export interface ArchitectureFile {
  meta: DataMeta;
  layers: ArchitectureLayer[];
}
