import { prisma } from '@/lib/prisma';

export interface BrokerContactMatch {
  contactId: string | null;
  contactName?: string;
  companyName?: string;
  isAmbiguous: boolean;
}

export interface LoadMatch {
  loadId: string | null;
  refNumber?: string;
  confidence: 'EXACT_MATCH' | 'AMBIGUOUS' | 'NO_MATCH';
  candidateRefs: string[];
}

/**
 * Extracts raw email address from header formats like 'John Doe <john@broker.com>'
 */
export function extractCleanEmail(rawAddress: string): string {
  if (!rawAddress) return '';
  const match = rawAddress.match(/<([^>]+)>/);
  if (match && match[1]) {
    return match[1].trim().toLowerCase();
  }
  return rawAddress.trim().toLowerCase();
}

/**
 * Deterministically associates an email with an authorized broker contact
 */
export async function matchBrokerContact(options: {
  organizationId: string;
  fromAddress: string;
  toAddresses?: string[];
}): Promise<BrokerContactMatch> {
  const senderEmail = extractCleanEmail(options.fromAddress);
  if (!senderEmail) {
    return { contactId: null, isAmbiguous: false };
  }

  // Exact or contains match on sender email within the authorized organization
  const matchingContacts = await prisma.contact.findMany({
    where: {
      organizationId: options.organizationId,
      email: { contains: senderEmail },
    },
    take: 2,
  });

  if (matchingContacts.length === 1) {
    return {
      contactId: matchingContacts[0].id,
      contactName: matchingContacts[0].name,
      companyName: matchingContacts[0].company,
      isAmbiguous: false,
    };
  }

  if (matchingContacts.length > 1) {
    return {
      contactId: null,
      isAmbiguous: true,
    };
  }

  return { contactId: null, isAmbiguous: false };
}

/**
 * Deterministically associates an email with an authorized Load based on explicit load reference tokens
 */
export async function matchLoad(options: {
  organizationId: string;
  subject: string;
  bodyText?: string;
}): Promise<LoadMatch> {
  const textToScan = `${options.subject} ${options.bodyText || ''}`;
  const candidateRefs = new Set<string>();

  // Standard freight load reference patterns
  const patterns = [
    /\b(?:load|ref|order|po)[#:\s]+([A-Z0-9-]{4,20})\b/gi,
    /\b(CHR-[0-9]{5,8})\b/gi,
    /\b(TQL-[0-9]{5,8})\b/gi,
    /\b(COY-[0-9]{5,8})\b/gi,
    /\b(RD-[0-9]{4,8})\b/gi,
    /\b(DAT-[0-9]{4,8})\b/gi,
  ];

  for (const regex of patterns) {
    let match;
    while ((match = regex.exec(textToScan)) !== null) {
      if (match[1]) {
        candidateRefs.add(match[1].toUpperCase());
      }
    }
  }

  if (candidateRefs.size === 0) {
    return { loadId: null, confidence: 'NO_MATCH', candidateRefs: [] };
  }

  const candidateArray = Array.from(candidateRefs);

  // Look up candidate refs in authorized organization's database
  const matchingLoads = await prisma.load.findMany({
    where: {
      organizationId: options.organizationId,
      refNumber: { in: candidateArray },
    },
  });

  if (matchingLoads.length === 1) {
    return {
      loadId: matchingLoads[0].id,
      refNumber: matchingLoads[0].refNumber,
      confidence: 'EXACT_MATCH',
      candidateRefs: candidateArray,
    };
  }

  if (matchingLoads.length > 1) {
    return {
      loadId: null,
      confidence: 'AMBIGUOUS',
      candidateRefs: candidateArray,
    };
  }

  return {
    loadId: null,
    confidence: 'NO_MATCH',
    candidateRefs: candidateArray,
  };
}
