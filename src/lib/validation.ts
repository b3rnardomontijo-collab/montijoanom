import { CATEGORY_ORDER } from '@/lib/labels';
import type { BrokerCategory, CustomRemovalInput } from '@/lib/types';

export interface CustomRemovalErrors {
  broker?: string;
  website?: string;
  category?: string;
  note?: string;
}

const NOTE_MAX = 240;
const BROKER_MAX = 80;

/** Shared by the drawer form (client) and any future server handler. */
export function validateCustomRemoval(input: CustomRemovalInput): CustomRemovalErrors {
  const errors: CustomRemovalErrors = {};
  const broker = input.broker.trim();
  const website = input.website?.trim() ?? '';
  const note = input.note?.trim() ?? '';

  if (broker.length < 2) {
    errors.broker = 'Enter the name of the site or broker.';
  } else if (broker.length > BROKER_MAX) {
    errors.broker = `Keep the name under ${BROKER_MAX} characters.`;
  }

  if (website) {
    const candidate = /^https?:\/\//i.test(website) ? website : `https://${website}`;
    try {
      const url = new URL(candidate);
      if (!url.hostname.includes('.')) {
        errors.website = 'Enter a full domain, such as example.com.';
      }
    } catch {
      errors.website = 'Enter a valid web address, or leave this blank.';
    }
  }

  if (!CATEGORY_ORDER.includes(input.category as BrokerCategory)) {
    errors.category = 'Choose a category.';
  }

  if (note.length > NOTE_MAX) {
    errors.note = `Keep notes under ${NOTE_MAX} characters.`;
  }

  return errors;
}

export function hasErrors(errors: Record<string, string | undefined>): boolean {
  return Object.values(errors).some(Boolean);
}
