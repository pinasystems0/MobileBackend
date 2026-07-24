# Phase 4 — LLM Integration (TODO)

- [ ] Plan approved: implement provider-agnostic `LLMService.generate(prompt)`.
- [ ] Implement provider adapters (placeholder + optional real HTTP calls for Gemini/OpenRouter/Ollama) behind a single config.
- [ ] Add robust error handling + timeouts + invalid response validation.
- [ ] Ensure chatbotService remains unchanged and simply calls `LLMService.generate(prompt)`.
- [ ] Wire `LLMService` to expose only `generate(prompt)`.
- [ ] Verify full pipeline: Question → ContextRetriever → PromptBuilder → LLMService.generate → response.

