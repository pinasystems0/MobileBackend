# Index-based chapter selection (deterministic)

This folder implements an index.json-driven chapter retrieval for the chatbot.

## Matching rules
- Case-insensitive
- Punctuation/whitespace ignored by tokenization
- Deterministic scoring buckets:
  1) exact match
  2) substring match
  3) token overlap

## Confidence
- Normalized confidence between 0.0 and 1.0 derived from the index score.

## No scanning
- Only the selected chapter JSON is loaded.

