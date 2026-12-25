import { EmailProvider, EmailProviderName } from './types';
import { MockEmailProvider } from './providers/mock';
import { GmailProvider } from './providers/gmail';
import { OutlookProvider } from './providers/outlook';

export * from './types';
export * from './crypto';
export * from './oauth';
export * from './providers/mock';
export * from './providers/gmail';
export * from './providers/outlook';

const mockProviderInstance = new MockEmailProvider();
const gmailProviderInstance = new GmailProvider();
const outlookProviderInstance = new OutlookProvider();

/**
 * Returns the requested EmailProvider implementation
 */
export function getEmailProvider(name: EmailProviderName = 'MOCK'): EmailProvider {
  switch (name.toUpperCase()) {
    case 'GMAIL':
      return gmailProviderInstance;
    case 'OUTLOOK':
      return outlookProviderInstance;
    case 'MOCK':
    default:
      return mockProviderInstance;
  }
}
