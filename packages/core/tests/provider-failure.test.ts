import assert from "node:assert/strict";
import test from "node:test";
import { classifyProviderFailure } from "../src/billing/provider-failure";

// The shape the AI SDK / Anthropic SDK actually throws. Built by hand rather than imported so
// this file stays runnable under `tsx --test` without pulling in the SDK, and
// so the duck-typing the classifier relies on is what is under test.
function apiCallError(statusCode: number | undefined, extra = {}) {
  return {
    name: "AI_APICallError",
    message: "provider said no",
    url: "https://api.example.com/v1/chat/completions",
    statusCode,
    ...extra,
  };
}

test("401 and 403 are credential failures", () => {
  for (const status of [401, 403]) {
    const failure = classifyProviderFailure(apiCallError(status), "deepseek");
    assert.equal(failure.kind, "credential");
    assert.equal(failure.statusCode, status);
    assert.match(failure.reason, /deepseek/);
  }
});

test("native Anthropic SDK APIError with status and requestID is classified accurately", () => {
  const err = {
    name: "AuthenticationError",
    status: 401,
    requestID: "req_12345",
    message: "invalid x-api-key",
  };
  const failure = classifyProviderFailure(err, "anthropic");
  assert.equal(failure.kind, "credential");
  assert.equal(failure.statusCode, 401);
  assert.match(failure.reason, /anthropic/i);

  const rateLimit = {
    name: "RateLimitError",
    status: 429,
    headers: { "retry-after": "10" },
    message: "rate limited",
  };
  assert.equal(classifyProviderFailure(rateLimit, "anthropic").kind, "capacity");
});

test("402 is a credential failure, and says so in the user's own terms", () => {
  const failure = classifyProviderFailure(apiCallError(402), "openrouter");
  assert.equal(failure.kind, "credential");
  assert.match(failure.reason, /out of credit/i);
});

test("429 is capacity, not a bad key", () => {
  const failure = classifyProviderFailure(apiCallError(429));
  assert.equal(failure.kind, "capacity");
  assert.equal(failure.statusCode, 429);
});

test("server errors and not-founds are endpoint failures", () => {
  for (const status of [400, 404, 500, 502, 503]) {
    assert.equal(
      classifyProviderFailure(apiCallError(status)).kind,
      "endpoint",
      `HTTP ${status} must not be read as a bad credential`
    );
  }
});

test("a network error with no status is an endpoint failure", () => {
  assert.deepEqual(classifyProviderFailure(new TypeError("fetch failed")), {
    kind: "endpoint",
    statusCode: null,
    reason: "The provider could not serve this request.",
  });
});

test("an error that merely has a statusCode is not a provider verdict", () => {
  class ChatbotErrorLike extends Error {
    statusCode = 402;
  }

  const failure = classifyProviderFailure(new ChatbotErrorLike("allowance"));
  assert.equal(failure.kind, "endpoint");
  assert.equal(failure.statusCode, null);
});

test("null, undefined and strings classify without throwing", () => {
  for (const value of [null, undefined, "boom", 42]) {
    assert.equal(classifyProviderFailure(value).kind, "endpoint");
  }
});

test("the stored reason never carries the provider's response body", () => {
  const leaky = apiCallError(401, {
    responseBody: JSON.stringify({
      error: "invalid api key sk-live-abcdef123456",
    }),
  });

  const failure = classifyProviderFailure(leaky, "openai");
  assert.ok(!failure.reason.includes("sk-live"));
  assert.ok(!failure.reason.includes("abcdef"));
});
