```flow
{"title": "A calculator vs a consultant",
 "metrics": ["Latency", "Cost per call"],
 "nodes": {"u": "🙋 User@0,50", "api": "🖥️ Your service@35,50", "db": "🗄️ Database@75,8", "llm": "🧠 LLM@75,92", "cache": "⚡ Semantic cache@100,50"},
 "steps": [
  {"t": "Traditional", "s": "A database lookup: same input, same output, milliseconds, nearly free.", "go": ["u>api: order status", "api>db: SELECT", "db>api: shipped"], "m": {"Latency": "10 ms", "Cost per call": "~₹0"}},
  {"t": "LLM call", "tag": "problem", "s": "An LLM answer takes seconds, costs per token and can be phrased differently every time.", "go": ["u>api: explain my bill", "api>llm: prompt"], "m": {"Latency": "!3 s", "Cost per call": "!₹0.50"}},
  {"t": "Stream", "tag": "fix", "s": "Stream tokens as they're generated, so the user sees words after a few hundred milliseconds.", "go": "llm>u: streaming…"},
  {"t": "Cache similar questions", "tag": "fix", "s": "'Explain my bill' and 'why is my bill high' can share a cached answer.", "go": ["api>cache: similar?", "cache>api: hit"], "m": {"Latency": "+50 ms", "Cost per call": "+~₹0"}},
  {"t": "Design for wrong answers", "tag": "result", "s": "Add evals, timeouts, fallbacks and human escalation, because the model is occasionally wrong.", "k": "LLM features are slow, costly and probabilistic. Stream, cache, evaluate and keep a fallback."}
 ]}
```

Adding an LLM to a product changes the architecture in ways that surprise backend engineers. The core service is slow, expensive, gives different answers to the same question and has limited capacity, and you can only measure its quality statistically. Here's how the two worlds compare, and a reference architecture.

## What changes

| Aspect | Traditional service | LLM-powered feature |
|---|---|---|
| Output | Deterministic for the same input | Varies; can be wrong confidently |
| Latency | Milliseconds | Seconds (generation is token by token) |
| Cost per request | Fractions of a paisa | Can be orders of magnitude higher; scales with tokens |
| Capacity | Add CPU instances | GPUs/provider rate limits (tokens per minute) |
| Testing | Unit tests with exact assertions | Evals: datasets, graders, scores, regressions |
| Failure modes | Errors, timeouts | Plus hallucinations, refusals, off-policy output, prompt injection |
| Data access | Queries with explicit permissions | Retrieval must also enforce permissions before anything enters the prompt |
| Versioning | Code versions | Code + prompt + model version + retrieval index version |
| Observability | Metrics, logs, traces | Plus token usage, cost, quality scores, user feedback |

> [!REAL] A calculator vs an expert consultant
> A calculator always gives the same answer instantly and for free. A consultant is slower, costs per hour, can phrase the same advice differently each time and is occasionally wrong. LLM features are the consultant, so you design for that.

## A reference architecture

```mermaid
flowchart LR
  U[User] --> API[App API]
  API --> ORCH[AI orchestrator<br/>prompts, tools, guardrails]
  ORCH --> RET[Retrieval service]
  RET --> VEC[(Vector index)]
  RET --> KW[(Keyword index)]
  RET --> ACL[Permission filter]
  ORCH --> GW[Model gateway<br/>routing, retries, rate limits, cache, cost]
  GW --> M1[Large model]
  GW --> M2[Small/fast model]
  ORCH --> TOOLS[Tools: your APIs, DB queries]
  ORCH --> GR[Guardrails: input/output checks]
  ORCH --> LOG[(Traces, tokens, feedback)]
  LOG --> EVAL[Offline evals + dashboards]
  DOCS[Source documents] --> ING[Ingestion: parse, chunk, embed]
  ING --> VEC
  ING --> KW
```

### Components
- **Ingestion pipeline:** parses documents, splits them into chunks, computes embeddings and writes them to vector and keyword indexes, with metadata (source, permissions, timestamp). Runs on change events, like any indexing pipeline.
- **Retrieval service:** hybrid search, permission filtering (only content the user may see), re-ranking.
- **Orchestrator:** builds prompts from templates, calls tools, applies guardrails, manages conversation state and streaming.
- **Model gateway:** one place for provider keys, routing (cheap model for easy tasks, strong model for hard ones), retries and fallbacks, rate-limit handling, caching, and per-team cost accounting.
- **Observability and evals:** every request traced (prompt version, retrieved chunks, model, tokens, latency, cost, user feedback); offline evals gate prompt or model changes.

## Design techniques that carry over, and new ones

### Latency
- **Stream tokens** to the user (SSE/WebSocket) so the first words appear in under a second.
- Run retrieval and other preparation **in parallel**.
- Use **smaller models** for classification/routing and reserve large ones for generation.
- **Cache:** exact-match cache for repeated prompts; **semantic cache** for similar questions (careful with personalised or time-sensitive answers); **prompt caching** of long shared prefixes where providers support it.
- **Async** for long tasks: accept the job, process in the background, notify when done.

> [!REAL] Streaming like a live commentator
> ChatGPT-style apps show words as they're generated, like a commentator speaking ball by ball, instead of making you wait for the whole report.

### Reliability
- Timeouts and retries with backoff on provider calls; **fallback models** or providers.
- **Graceful degradation:** if generation fails, return search results without a summary.
- **Structured outputs** validated against a schema; retry or repair on invalid output.

### Cost control
- Token budgets per request and per user; trim context to what's relevant.
- Route by difficulty; batch offline workloads.
- Track cost per feature and per tenant like any other resource.

> [!REAL] The taxi meter is always running
> Every token costs money. Sending a 50-page document to the model for every question is like taking a taxi to the next street: retrieve only the relevant pages.

### Quality and safety
- **Ground** answers in retrieved sources and show citations.
- **Evals** before shipping a prompt/model change, just as tests gate code.
- **Guardrails** on input (abuse, PII) and output (policy, format, leakage).
- **Prompt-injection defence:** retrieved documents and tool outputs are data; the model shouldn't follow instructions found in them; tools get least-privilege permissions; risky actions need confirmation.
- **Access control at retrieval time**, never "the model will decide what the user can see".

### Data and privacy
- Decide what user data may be sent to external providers; redact or use self-hosted models when required.
- Retention policies for prompts and outputs; audit logs.

> [!INTERVIEW] Design a "chat with your company's documents" feature in one breath
> "Documents are ingested on change: parsed, chunked, embedded and indexed with ACL metadata. A question triggers hybrid retrieval filtered by the user's permissions, then re-ranking; the orchestrator builds a grounded prompt with the top passages and streams the model's answer with citations through a model gateway that handles routing, retries, caching and cost. Every request is traced, and prompt or model changes must pass an eval suite first."

## Key takeaways

- LLM calls are slow, costly, capacity-limited and non-deterministic; design around that.
- Add ingestion/retrieval, an orchestrator, a model gateway, guardrails and evals to the usual architecture.
- Reuse classic techniques (streaming, caching, async, fallbacks, rate limits, observability).
- Enforce permissions in retrieval and treat retrieved text as untrusted data.
