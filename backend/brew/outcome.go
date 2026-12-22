package brew

import (
	"encoding/json"
	"errors"
)

// Completion events carry one atomic result. The translated message is for
// display only, including when a command was cancelled or retried.
type operationStatus string

const (
	completed operationStatus = "completed"
	failed    operationStatus = "failed"
	cancelled operationStatus = "cancelled"
)

func statusFor(err error) operationStatus {
	if errors.Is(err, ErrCancelled) {
		return cancelled
	}
	if err != nil {
		return failed
	}
	return completed
}

func outcome(status operationStatus, message string) string {
	data, _ := json.Marshal(struct {
		Status  operationStatus `json:"status"`
		Message string          `json:"message"`
	}{status, message})
	return string(data)
}
