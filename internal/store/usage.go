package store

import "relayhub/internal/model"

// UniqueUsage preserves first-seen external IDs and nonempty request fingerprints.
// Database deduplication still runs inside the writer's transaction.
func UniqueUsage(records []model.UsageRecord) []model.UsageRecord {
	type fingerprint struct {
		requestID, model       string
		ts, prompt, completion int64
		quota                  float64
	}
	ext := make(map[string]struct{}, len(records))
	fp := make(map[fingerprint]struct{}, len(records))
	out := make([]model.UsageRecord, 0, len(records))
	for _, r := range records {
		if _, exists := ext[r.ExtID]; exists {
			continue
		}
		ext[r.ExtID] = struct{}{}
		if r.RequestID != "" {
			key := fingerprint{r.RequestID, r.Model, r.TS, r.PromptTokens, r.CompletionTokens, r.Quota}
			if _, exists := fp[key]; exists {
				continue
			}
			fp[key] = struct{}{}
		}
		out = append(out, r)
	}
	return out
}
