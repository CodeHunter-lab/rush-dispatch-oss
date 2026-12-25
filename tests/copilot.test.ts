import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";

// Mock @google/genai before importing the routes
const mockGenerateContent = vi.fn();

vi.mock("@google/genai", () => {
  return {
    GoogleGenAI: vi.fn().mockImplementation(() => ({
      models: {
        generateContent: mockGenerateContent,
      },
    })),
  };
});

import { GET as getCopilotStatus } from "../app/api/copilot/status/route";
import { POST as runCopilot } from "../app/api/copilot/route";
import * as sessionModule from "../lib/auth/session";

describe("Phase 4.1 — Gemini AI Provider & Copilot API Integration Tests", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  describe("GET /api/copilot/status", () => {
    it("should report unconfigured when GEMINI_API_KEY is not set", async () => {
      delete process.env.GEMINI_API_KEY;

      const req = new NextRequest("http://localhost:3000/api/copilot/status");
      const res = await getCopilotStatus(req);

      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.configured).toBe(false);
      expect(data.provider).toBe("mock");
      expect(data.model).toBeDefined();
    });

    it("should report configured when GEMINI_API_KEY is provided", async () => {
      process.env.GEMINI_API_KEY = "test-mock-gemini-key-12345";
      process.env.GEMINI_MODEL = "gemini-2.5-flash";

      const req = new NextRequest("http://localhost:3000/api/copilot/status");
      const res = await getCopilotStatus(req);

      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.configured).toBe(true);
      expect(data.provider).toBe("gemini");
      expect(data.model).toBe("gemini-2.5-flash");
      // Must NEVER expose the actual API key string in the status payload
      expect(JSON.stringify(data)).not.toContain("test-mock-gemini-key-12345");
    });
  });

  describe("POST /api/copilot - Validation & Security", () => {
    it("should reject empty prompt with 400 Bad Request", async () => {
      process.env.GEMINI_API_KEY = "test-mock-gemini-key";

      const req = new NextRequest("http://localhost:3000/api/copilot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: "" }),
      });

      const res = await runCopilot(req);
      expect(res.status).toBe(400);
      const data = await res.json();
      expect(data.error).toBe("Validation error");
      expect(data.details).toContain("Prompt cannot be empty");
    });

    it("should reject prompt exceeding 4000 characters with 400 Bad Request", async () => {
      process.env.GEMINI_API_KEY = "test-mock-gemini-key";
      const oversizedPrompt = "A".repeat(4001);

      const req = new NextRequest("http://localhost:3000/api/copilot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: oversizedPrompt }),
      });

      const res = await runCopilot(req);
      expect(res.status).toBe(400);
      const data = await res.json();
      expect(data.details).toContain("Prompt cannot exceed 4000 characters");
    });

    it("should reject unauthenticated request with 401 Unauthorized", async () => {
      const authSpy = vi
        .spyOn(sessionModule, "getAuthorizedOrgId")
        .mockRejectedValueOnce(new Error("Unauthorized: No organization context available"));

      const req = new NextRequest("http://localhost:3000/api/copilot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: "Draft rate confirmation counteroffer" }),
      });

      const res = await runCopilot(req);
      expect(res.status).toBe(401);
      const data = await res.json();
      expect(data.error).toBe("Unauthorized");

      authSpy.mockRestore();
    });
  });

  describe("POST /api/copilot - Gemini Provider Integration", () => {
    it("should return 503 with honest unconfigured message when API key is missing", async () => {
      delete process.env.GEMINI_API_KEY;

      const req = new NextRequest("http://localhost:3000/api/copilot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: "Draft check-call update for Load CHR-100",
        }),
      });

      const res = await runCopilot(req);
      expect(res.status).toBe(503);
      const data = await res.json();
      expect(data.success).toBe(false);
      expect(data.error).toBe("PROVIDER_NOT_CONFIGURED");
      expect(data.message).toContain("Google Gemini API key is not configured");
      expect(data.disclaimer).toBeDefined();
    });

    it("should return successful AI response with human-in-the-loop disclaimer on valid mocked generation", async () => {
      process.env.GEMINI_API_KEY = "valid-test-key";
      process.env.GEMINI_MODEL = "gemini-2.5-flash";

      const mockResponseText =
        "Hi Jason,\nRegarding load CHR-884920: We have a clean 53' Dry Van ready in Chicago. We can lock this in for $2,650 all-in. Please send rate con.\n\nThanks,\nRush Dispatch Operations";

      mockGenerateContent.mockResolvedValueOnce({
        text: mockResponseText,
        usageMetadata: {
          promptTokenCount: 65,
          candidatesTokenCount: 45,
          totalTokenCount: 110,
        },
      });

      const req = new NextRequest("http://localhost:3000/api/copilot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: "Draft counteroffer for load CHR-884920 at $2650",
          category: "NEGOTIATION",
          context: {
            brokerName: "Jason",
            refNumber: "CHR-884920",
            origin: "Chicago, IL",
            destination: "Dallas, TX",
          },
        }),
      });

      const res = await runCopilot(req);
      expect(res.status).toBe(200);
      const data = await res.json();

      expect(data.success).toBe(true);
      expect(data.text).toBe(mockResponseText);
      expect(data.model).toBe("gemini-2.5-flash");
      expect(data.provider).toBe("GEMINI");
      expect(data.usage.totalTokens).toBe(110);
      expect(data.disclaimer).toContain("Human dispatcher must verify all rates");
    });

    it("should handle rate limit / quota exhaustion gracefully with 429", async () => {
      process.env.GEMINI_API_KEY = "valid-test-key";

      const rateLimitErr: any = new Error("Resource has been exhausted (quota exceeded).");
      rateLimitErr.status = 429;
      mockGenerateContent.mockRejectedValueOnce(rateLimitErr);

      const req = new NextRequest("http://localhost:3000/api/copilot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: "Check detention rate" }),
      });

      const res = await runCopilot(req);
      expect(res.status).toBe(429);
      const data = await res.json();
      expect(data.success).toBe(false);
      expect(data.error).toBe("RATE_LIMITED");
      expect(data.message).toContain("rate limit or quota exceeded");
    });

    it("should handle timeout gracefully with 504 Gateway Timeout", async () => {
      process.env.GEMINI_API_KEY = "valid-test-key";

      const timeoutErr: any = new Error("The operation was aborted due to timeout");
      timeoutErr.name = "AbortError";
      mockGenerateContent.mockRejectedValueOnce(timeoutErr);

      const req = new NextRequest("http://localhost:3000/api/copilot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: "Check load feasibility" }),
      });

      const res = await runCopilot(req);
      expect(res.status).toBe(504);
      const data = await res.json();
      expect(data.success).toBe(false);
      expect(data.error).toBe("TIMEOUT");
      expect(data.message).toContain("timed out");
    });

    it("should handle invalid API key credentials gracefully with 502 Bad Gateway", async () => {
      process.env.GEMINI_API_KEY = "bad-api-key";

      const authErr: any = new Error("API key not valid. Please pass a valid API key.");
      authErr.status = 401;
      mockGenerateContent.mockRejectedValueOnce(authErr);

      const req = new NextRequest("http://localhost:3000/api/copilot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: "Draft inquiry" }),
      });

      const res = await runCopilot(req);
      expect(res.status).toBe(502);
      const data = await res.json();
      expect(data.success).toBe(false);
      expect(data.error).toBe("INVALID_CREDENTIALS");
      expect(data.message).toContain("Invalid or unauthorized Gemini API key");
    });

    it("should handle model 404 / deprecation error gracefully with 404 Not Found and remediation advice", async () => {
      process.env.GEMINI_API_KEY = "valid-test-key";
      process.env.GEMINI_MODEL = "gemini-2.5-flash";

      const notFoundErr: any = new Error("models/gemini-2.5-flash is not found for API version v1beta");
      notFoundErr.status = 404;
      mockGenerateContent.mockRejectedValueOnce(notFoundErr);

      const req = new NextRequest("http://localhost:3000/api/copilot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: "Draft rate confirmation counteroffer" }),
      });

      const res = await runCopilot(req);
      expect(res.status).toBe(404);
      const data = await res.json();
      expect(data.success).toBe(false);
      expect(data.error).toBe("MODEL_NOT_FOUND");
      expect(data.message).toContain("returned HTTP 404");
      expect(data.message).toContain("gemini-flash-lite-latest");
    });
  });
});
