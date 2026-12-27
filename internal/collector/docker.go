package collector

import (
	"context"
	"encoding/json"
	"fmt"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/docker/docker/api/types/container"
	"github.com/docker/docker/client"

	"pulseglass/internal/models"
)

type DockerCollector struct {
	cli *client.Client
}

func NewDockerCollector() *DockerCollector {
	cli, err := client.NewClientWithOpts(client.FromEnv, client.WithAPIVersionNegotiation())
	if err != nil {
		return &DockerCollector{}
	}
	return &DockerCollector{cli: cli}
}

func (d *DockerCollector) Close() error {
	if d.cli != nil {
		return d.cli.Close()
	}
	return nil
}

type dockerStatsPayload struct {
	CPUStats struct {
		CPUUsage struct {
			TotalUsage  uint64   `json:"total_usage"`
			PercpuUsage []uint64 `json:"percpu_usage"`
		} `json:"cpu_usage"`
		SystemUsage uint64 `json:"system_cpu_usage"`
		OnlineCPUs  uint32 `json:"online_cpus"`
	} `json:"cpu_stats"`
	PreCPUStats struct {
		CPUUsage struct {
			TotalUsage uint64 `json:"total_usage"`
		} `json:"cpu_usage"`
		SystemUsage uint64 `json:"system_cpu_usage"`
	} `json:"precpu_stats"`
	MemoryStats struct {
		Usage uint64            `json:"usage"`
		Limit uint64            `json:"limit"`
		Stats map[string]uint64 `json:"stats"`
	} `json:"memory_stats"`
}

func (d *DockerCollector) Collect(ctx context.Context) models.DockerSummary {
	if d.cli == nil {
		return models.DockerSummary{Available: false, Containers: []models.ContainerInfo{}}
	}

	cctx, cancel := context.WithTimeout(ctx, 4*time.Second)
	defer cancel()

	containers, err := d.cli.ContainerList(cctx, container.ListOptions{All: true})
	if err != nil {
		return models.DockerSummary{Available: false, Containers: []models.ContainerInfo{}}
	}

	summary := models.DockerSummary{
		Available:  true,
		Total:      len(containers),
		Containers: make([]models.ContainerInfo, len(containers)),
	}

	var wg sync.WaitGroup
	sem := make(chan struct{}, 8)

	for i, c := range containers {
		if c.State == "running" {
			summary.Running++
		}
		name := c.ID[:12]
		if len(c.Names) > 0 {
			name = strings.TrimPrefix(c.Names[0], "/")
		}

		portSet := make(map[string]bool)
		var ports []string
		for _, p := range c.Ports {
			var ps string
			if p.PublicPort > 0 {
				ps = fmt.Sprintf("%d->%d/%s", p.PublicPort, p.PrivatePort, p.Type)
			} else {
				ps = fmt.Sprintf("%d/%s", p.PrivatePort, p.Type)
			}
			if !portSet[ps] {
				portSet[ps] = true
				ports = append(ports, ps)
			}
		}

		info := models.ContainerInfo{
			ID:      c.ID[:12],
			Name:    name,
			Image:   c.Image,
			State:   c.State,
			Status:  c.Status,
			Created: c.Created,
			Ports:   ports,
		}
		summary.Containers[i] = info

		if c.State == "running" {
			wg.Add(1)
			go func(idx int, cid string) {
				defer wg.Done()
				sem <- struct{}{}
				defer func() { <-sem }()

				sctx, scancel := context.WithTimeout(cctx, 2*time.Second)
				defer scancel()

				resp, err := d.cli.ContainerStatsOneShot(sctx, cid)
				if err != nil {
					return
				}
				defer resp.Body.Close()

				var st dockerStatsPayload
				if err := json.NewDecoder(resp.Body).Decode(&st); err != nil {
					return
				}

				cpuDelta := float64(st.CPUStats.CPUUsage.TotalUsage) - float64(st.PreCPUStats.CPUUsage.TotalUsage)
				sysDelta := float64(st.CPUStats.SystemUsage) - float64(st.PreCPUStats.SystemUsage)
				onlineCPUs := float64(st.CPUStats.OnlineCPUs)
				if onlineCPUs == 0 {
					onlineCPUs = float64(len(st.CPUStats.CPUUsage.PercpuUsage))
				}
				if onlineCPUs == 0 {
					onlineCPUs = 1
				}
				cpuPct := 0.0
				if sysDelta > 0 && cpuDelta > 0 {
					cpuPct = (cpuDelta / sysDelta) * onlineCPUs * 100.0
				}

				memUsage := st.MemoryStats.Usage
				if cache, ok := st.MemoryStats.Stats["cache"]; ok && memUsage > cache {
					memUsage -= cache
				}
				memPct := 0.0
				if st.MemoryStats.Limit > 0 {
					memPct = (float64(memUsage) / float64(st.MemoryStats.Limit)) * 100.0
				}

				summary.Containers[idx].CPUPercent = round2(cpuPct)
				summary.Containers[idx].MemUsage = memUsage
				summary.Containers[idx].MemLimit = st.MemoryStats.Limit
				summary.Containers[idx].MemPercent = round2(memPct)
			}(i, c.ID)
		}
	}

	wg.Wait()

	sort.Slice(summary.Containers, func(i, j int) bool {
		if summary.Containers[i].State != summary.Containers[j].State {
			return summary.Containers[i].State == "running"
		}
		return summary.Containers[i].Name < summary.Containers[j].Name
	})

	return summary
}
