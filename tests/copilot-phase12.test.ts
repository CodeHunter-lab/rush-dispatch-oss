import { describe, it, expect, vi, beforeEach } from 'vitest';
import { parseStructuredAIResponse, getGeminiProviderStatus } from '../lib/ai/gemini';

describe('Phase 12.2 — Gemini AI Copilot Integration & Parsing Hardening', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('parseStructuredAIResponse', () => {
    it('should parse valid raw JSON', () => {
      const raw = '{"originCity": "Chicago", "originState": "IL", "rate": 2800}';
      const result = parseStructuredAIResponse(raw);
      expect(result.success).toBe(true);
      expect(result.data).toEqual({
        originCity: 'Chicago',
        originState: 'IL',
        rate: 2800,
      });
    });

    it('should extract JSON from markdown ```json code fences', () => {
      const markdown = `
Here is the extracted load data:
\`\`\`json
{
  "equipmentRequired": "REEFER",
  "weightLbs": 42000,
  "commodity": "Produce"
}
\`\`\`
Dispatcher should verify temperatures before acceptance.
      `;
      const result = parseStructuredAIResponse(markdown);
      expect(result.success).toBe(true);
      expect(result.data).toEqual({
        equipmentRequired: 'REEFER',
        weightLbs: 42000,
        commodity: 'Produce',
      });
    });

    it('should extract JSON from generic code fences without json tag', () => {
      const markdown = '```\n{"status": "AVAILABLE", "unitNumber": "104"}\n```';
      const result = parseStructuredAIResponse(markdown);
      expect(result.success).toBe(true);
      expect(result.data.unitNumber).toBe('104');
    });

    it('should reject malformed non-JSON gracefully', () => {
      const text = 'This is plain text without any JSON structure.';
      const result = parseStructuredAIResponse(text);
      expect(result.success).toBe(false);
      expect(result.error).toContain('JSON parse error');
    });

    it('should enforce custom validator function', () => {
      const json = '{"rate": 1500}';
      const validator = (data: any) => typeof data.rate === 'number' && data.rate > 2000;
      const result = parseStructuredAIResponse(json, validator);
      expect(result.success).toBe(false);
      expect(result.error).toContain('failed validation');
    });

    it('should reject empty or non-string inputs safely', () => {
      expect(parseStructuredAIResponse('').success).toBe(false);
      expect(parseStructuredAIResponse(null as any).success).toBe(false);
    });
  });

  describe('Provider Status & Model Safety', () => {
    it('should report correct provider status and safe defaults', () => {
      const status = getGeminiProviderStatus();
      expect(status.model).toBeDefined();
      expect(typeof status.configured).toBe('boolean');
      expect(['gemini', 'mock']).toContain(status.provider);
    });
  });
});
