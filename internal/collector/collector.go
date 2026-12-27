package collector

import (
	"context"

	"pulseglass/internal/models"
)

type Collector interface {
	Collect(ctx context.Context) (*models.MetricSnapshot, error)
}
