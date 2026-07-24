# LLMService Refactor TODO

## Objective
Refactor LLMService.js into a generic provider-based architecture driven by LlmLimitsMaster.

## Steps

### Phase 1: Add new generic helpers alongside existing code
- [ ] 1. Import LlmLimitsMaster model
- [ ] 2. Create `resolveModel()` — query text→text, highest preference active
- [ ] 3. Create `detectProviderType()` — classify model doc (gemini, ollama, local, openai-compatible)
- [ ] 4. Create `buildRequestBody()` — provider-specific payload construction
- [ ] 5. Create `buildHeaders()` — auth headers from encrypted API keys
- [ ] 6. Create `callProvider()` — execute fetch with timeout, return raw text
- [ ] 7. Create `extractResponse()` — normalize provider response to text

### Phase 2: Integrate new execution path
- [ ] 8. Add `generate_v2(prompt)` — new generic execution path
- [ ] 9. Wire `generate()` to try new path first, fallback to old hardcoded path

### Phase 3: Test
- [ ] 10. Run chatbot and verify text answers work
- [ ] 11. Verify SYLLABUS_REJECTION on invalid model/provider failures

### Phase 4: Cleanup (only after testing passes)
- [ ] 12. Remove old tryOpenAI/tryOllama/tryLMStudio/tryCloudflare functions
- [ ] 13. Remove try/fallback in generate(), use only new path
- [ ] 14. Final review and cleanup

