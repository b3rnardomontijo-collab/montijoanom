import type { BrokerCategory, Coverage, EvidenceStatus, RequestStatus } from '@/lib/types';

export const STATUS_META: Record<RequestStatus, { label: string; chip: string; order: number }> = {
  removed: { label: 'Removed', chip: 'chip-success', order: 0 },
  in_progress: { label: 'In progress', chip: 'chip', order: 1 },
  awaiting: { label: 'Awaiting reply', chip: 'chip-warn', order: 2 },
  not_found: { label: 'Not found', chip: 'chip-neutral', order: 3 },
};

export const STATUS_ORDER: RequestStatus[] = ['removed', 'in_progress', 'awaiting', 'not_found'];

export const CATEGORY_LABELS: Record<BrokerCategory, string> = {
  'people-search': 'People search',
  marketing: 'Marketing',
  risk: 'Risk & credit',
  recruitment: 'Recruitment',
  financial: 'Financial',
};

export const CATEGORY_ORDER: BrokerCategory[] = [
  'people-search',
  'marketing',
  'risk',
  'recruitment',
  'financial',
];

export const COVERAGE_LABELS: Record<Coverage, string> = {
  automated: 'Automated',
  custom: 'Custom',
  not_covered: 'Not covered',
};

export const EVIDENCE_LABELS: Record<EvidenceStatus, string> = {
  verified: 'Verified',
  company_claim: 'Company claim',
  inferred: 'Inferred',
};

export const EVIDENCE_MARK: Record<EvidenceStatus, string> = {
  verified: 'V',
  company_claim: 'C',
  inferred: 'I',
};

export const EVIDENCE_CLASS: Record<EvidenceStatus, string> = {
  verified: 'tag-v',
  company_claim: 'tag-c',
  inferred: 'tag-i',
};
