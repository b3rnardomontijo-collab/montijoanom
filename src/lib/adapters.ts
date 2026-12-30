/**
 * Data adapters. Components and scripts read through these functions so the
 * JSON layer can be swapped for a real API later without touching the UI.
 */
import metricsRaw from '@/data/metrics.json';
import workflowRaw from '@/data/workflow.json';
import brokersRaw from '@/data/brokers.json';
import comparisonRaw from '@/data/comparison.json';
import limitationsRaw from '@/data/limitations.json';
import pricingRaw from '@/data/pricing.json';
import faqRaw from '@/data/faq.json';
import architectureRaw from '@/data/architecture.json';

import type {
  ArchitectureFile,
  Broker,
  BrokersFile,
  ComparisonFile,
  CustomRemovalInput,
  FaqFile,
  LimitationsFile,
  MetricsFile,
  PricingFile,
  WorkflowFile,
} from '@/lib/types';

export const getMetricsFile = (): MetricsFile => metricsRaw as MetricsFile;
export const getMetrics = () => getMetricsFile().metrics;

export const getWorkflowFile = (): WorkflowFile => workflowRaw as WorkflowFile;
export const getWorkflow = () => getWorkflowFile().steps;

export const getBrokersFile = (): BrokersFile => brokersRaw as BrokersFile;
export const getBrokers = (): Broker[] => getBrokersFile().brokers.map((b) => ({ ...b }));

export const getComparisonFile = (): ComparisonFile => comparisonRaw as ComparisonFile;
export const getLimitationsFile = (): LimitationsFile => limitationsRaw as LimitationsFile;
export const getPricingFile = (): PricingFile => pricingRaw as PricingFile;
export const getFaqFile = (): FaqFile => faqRaw as FaqFile;
export const getArchitectureFile = (): ArchitectureFile => architectureRaw as ArchitectureFile;

/**
 * Pure factory for a user-submitted custom removal request.
 * Mirrors the shape of registry brokers; used client-side before any real API exists.
 */
export function createCustomRemoval(input: CustomRemovalInput, now: Date = new Date()): Broker {
  const slug = input.broker
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
  const date = now.toISOString().slice(0, 10);

  return {
    id: `custom-${slug || 'site'}-${now.getTime().toString(36)}`,
    broker: input.broker.trim(),
    category: input.category,
    status: 'in_progress',
    coverage: 'custom',
    evidenceStatus: 'inferred',
    asOf: date.slice(0, 4),
    updated: date,
    origin: 'custom_removal',
    note: input.note?.trim()
      ? input.note.trim()
      : input.website?.trim()
        ? `Submitted by you for review: ${normalizeWebsite(input.website)}`
        : 'Submitted by you for review by a privacy specialist.',
  };
}

/** Adds https:// when the scheme is missing; returns the trimmed input if it cannot be parsed. */
export function normalizeWebsite(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '';
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    return new URL(withScheme).toString().replace(/\/$/, '');
  } catch {
    return trimmed;
  }
}
