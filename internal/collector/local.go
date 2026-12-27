package collector

import (
	"context"
	"math"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/shirou/gopsutil/v4/cpu"
	"github.com/shirou/gopsutil/v4/disk"
	"github.com/shirou/gopsutil/v4/host"
	"github.com/shirou/gopsutil/v4/load"
	"github.com/shirou/gopsutil/v4/mem"
	gnet "github.com/shirou/gopsutil/v4/net"
	"github.com/shirou/gopsutil/v4/process"
	"github.com/shirou/gopsutil/v4/sensors"

	"pulseglass/internal/models"
)

type LocalCollector struct {
	nodeID    string
	nodeName  string
	docker    *DockerCollector
	netProbe  *NetworkProbe
	cancelFn  context.CancelFunc

	mu          sync.Mutex
	lastSample  time.Time
	lastNetRx   uint64
	lastNetTx   uint64
	lastDiskIO  map[string]disk.IOCountersStat
	cpuModel    string
	cpuMhz      float64
	cpuCores    int
	procCounter int
	cachedTopC  []models.ProcessInfo
	cachedTopR  []models.ProcessInfo
}

func NewLocalCollector(nodeID, nodeName string) *LocalCollector {
	probeCtx, cancelFn := context.WithCancel(context.Background())
	lc := &LocalCollector{
		nodeID:     nodeID,
		nodeName:   nodeName,
		docker:     NewDockerCollector(),
		netProbe:   NewNetworkProbeWithContext(probeCtx),
		cancelFn:   cancelFn,
		lastDiskIO: make(map[string]disk.IOCountersStat),
	}

	if infos, err := cpu.Info(); err == nil && len(infos) > 0 {
		lc.cpuModel = strings.TrimSpace(infos[0].ModelName)
		lc.cpuMhz = infos[0].Mhz
		lc.cpuCores = len(infos)
	}
	if count, err := cpu.Counts(true); err == nil && count > 0 {
		lc.cpuCores = count
	}

	_, _ = cpu.Percent(0, false)
	_, _ = cpu.Percent(0, true)
	if io, err := gnet.IOCounters(false); err == nil && len(io) > 0 {
		lc.lastNetRx = io[0].BytesRecv
		lc.lastNetTx = io[0].BytesSent
		lc.lastSample = time.Now()
	}
	if dio, err := disk.IOCounters(); err == nil {
		lc.lastDiskIO = dio
	}

	return lc
}

func (lc *LocalCollector) Close() error {
	if lc.cancelFn != nil {
		lc.cancelFn()
	}
	if lc.docker != nil {
		return lc.docker.Close()
	}
	return nil
}

func (lc *LocalCollector) Collect(ctx context.Context) (*models.MetricSnapshot, error) {
	now := time.Now()
	snap := &models.MetricSnapshot{
		NodeID:    lc.nodeID,
		NodeName:  lc.nodeName,
		Timestamp: now.Unix(),
		CPUModel:  lc.cpuModel,
		CPUMhz:    lc.cpuMhz,
		CPUCores:  lc.cpuCores,
		UPS: models.UPSStatus{
			Available: false,
			Status:    "N/A",
		},
	}

	if hi, err := host.InfoWithContext(ctx); err == nil {
		snap.Hostname = hi.Hostname
		if snap.NodeName == "" {
			snap.NodeName = hi.Hostname
		}
		snap.OS = hi.OS
		snap.Platform = strings.TrimSpace(hi.Platform + " " + hi.PlatformVersion)
		snap.Kernel = hi.KernelVersion
		snap.Arch = hi.KernelArch
		snap.Uptime = hi.Uptime
	}

	if la, err := load.AvgWithContext(ctx); err == nil {
		snap.Load1 = round2(la.Load1)
		snap.Load5 = round2(la.Load5)
		snap.Load15 = round2(la.Load15)
	}

	if pct, err := cpu.PercentWithContext(ctx, 0, false); err == nil && len(pct) > 0 {
		snap.CPUPercent = round2(pct[0])
	}
	if perCore, err := cpu.PercentWithContext(ctx, 0, true); err == nil {
		snap.CPUPerCore = make([]float64, len(perCore))
		for i, v := range perCore {
			snap.CPUPerCore[i] = round2(v)
		}
	}

	if vm, err := mem.VirtualMemoryWithContext(ctx); err == nil {
		snap.RAMTotal = vm.Total
		snap.RAMUsed = vm.Used
		snap.RAMAvailable = vm.Available
		snap.RAMPercent = round2(vm.UsedPercent)
	}
	if sw, err := mem.SwapMemoryWithContext(ctx); err == nil {
		snap.SwapTotal = sw.Total
		snap.SwapUsed = sw.Used
		snap.SwapPercent = round2(sw.UsedPercent)
	}

	if temps, err := sensors.TemperaturesWithContext(ctx); err == nil {
		var maxTemp float64
		var sensorList []models.SensorTemp
		for _, t := range temps {
			if t.Temperature <= 0 || t.Temperature > 150 {
				continue
			}
			sensorList = append(sensorList, models.SensorTemp{
				Key:  t.SensorKey,
				Temp: round1(t.Temperature),
				High: round1(t.High),
			})
			keyLower := strings.ToLower(t.SensorKey)
			if strings.Contains(keyLower, "coretemp") || strings.Contains(keyLower, "k10temp") ||
				strings.Contains(keyLower, "cpu") || strings.Contains(keyLower, "package") ||
				strings.Contains(keyLower, "tctl") || strings.Contains(keyLower, "thermal") {
				if t.Temperature > maxTemp {
					maxTemp = t.Temperature
				}
			}
		}
		if maxTemp == 0 && len(sensorList) > 0 {
			maxTemp = sensorList[0].Temp
		}
		snap.TempCelsius = round1(maxTemp)
		if len(sensorList) > 8 {
			sensorList = sensorList[:8]
		}
		snap.Sensors = sensorList
	}

	lc.mu.Lock()
	elapsed := now.Sub(lc.lastSample).Seconds()
	if elapsed <= 0.1 {
		elapsed = 1
	}

	netInfo := lc.netProbe.Snapshot()
	if io, err := gnet.IOCountersWithContext(ctx, false); err == nil && len(io) > 0 {
		curRx := io[0].BytesRecv
		curTx := io[0].BytesSent
		if !lc.lastSample.IsZero() && curRx >= lc.lastNetRx && curTx >= lc.lastNetTx {
			netInfo.RxBps = round1(float64(curRx-lc.lastNetRx) / elapsed)
			netInfo.TxBps = round1(float64(curTx-lc.lastNetTx) / elapsed)
		}
		netInfo.TotalRxBytes = curRx
		netInfo.TotalTxBytes = curTx
		lc.lastNetRx = curRx
		lc.lastNetTx = curTx
	}
	snap.Network = netInfo

	curDiskIO, _ := disk.IOCountersWithContext(ctx)
	snap.Disks = lc.collectDisks(ctx, curDiskIO, elapsed)
	if curDiskIO != nil {
		lc.lastDiskIO = curDiskIO
	}
	lc.lastSample = now

	lc.procCounter++
	shouldRefreshProcs := lc.procCounter%2 == 1 || len(lc.cachedTopC) == 0
	lc.mu.Unlock()

	if shouldRefreshProcs {
		topC, topR := collectTopProcesses(ctx, 6)
		lc.mu.Lock()
		lc.cachedTopC = topC
		lc.cachedTopR = topR
		lc.mu.Unlock()
	}

	lc.mu.Lock()
	snap.TopCPUProcs = lc.cachedTopC
	snap.TopRAMProcs = lc.cachedTopR
	lc.mu.Unlock()

	snap.Docker = lc.docker.Collect(ctx)

	return snap, nil
}

func (lc *LocalCollector) collectDisks(ctx context.Context, curIO map[string]disk.IOCountersStat, elapsed float64) []models.DiskInfo {
	parts, err := disk.PartitionsWithContext(ctx, false)
	if err != nil {
		return []models.DiskInfo{}
	}

	seen := make(map[string]bool)
	var disks []models.DiskInfo
	for _, p := range parts {
		if strings.HasPrefix(p.Device, "/dev/loop") || strings.Contains(p.Mountpoint, "/snap/") ||
			p.Fstype == "squashfs" || p.Fstype == "tmpfs" || p.Fstype == "overlay" {
			continue
		}
		if seen[p.Device] {
			continue
		}
		usage, err := disk.UsageWithContext(ctx, p.Mountpoint)
		if err != nil || usage.Total == 0 {
			continue
		}
		seen[p.Device] = true

		var readBps, writeBps float64
		devShort := strings.TrimPrefix(p.Device, "/dev/")
		if cur, ok := curIO[devShort]; ok {
			if prev, ok2 := lc.lastDiskIO[devShort]; ok2 {
				if cur.ReadBytes >= prev.ReadBytes {
					readBps = round1(float64(cur.ReadBytes-prev.ReadBytes) / elapsed)
				}
				if cur.WriteBytes >= prev.WriteBytes {
					writeBps = round1(float64(cur.WriteBytes-prev.WriteBytes) / elapsed)
				}
			}
		}

		disks = append(disks, models.DiskInfo{
			Device:      p.Device,
			Mountpoint:  p.Mountpoint,
			Fstype:      p.Fstype,
			Total:       usage.Total,
			Used:        usage.Used,
			Free:        usage.Free,
			UsedPercent: round2(usage.UsedPercent),
			ReadBps:     readBps,
			WriteBps:    writeBps,
			SmartStatus: "N/A",
		})
	}
	return disks
}

func collectTopProcesses(ctx context.Context, limit int) ([]models.ProcessInfo, []models.ProcessInfo) {
	procs, err := process.ProcessesWithContext(ctx)
	if err != nil {
		return []models.ProcessInfo{}, []models.ProcessInfo{}
	}

	var list []models.ProcessInfo
	for _, p := range procs {
		name, err := p.NameWithContext(ctx)
		if err != nil || name == "" {
			continue
		}
		cpuPct, _ := p.CPUPercentWithContext(ctx)
		memPct, _ := p.MemoryPercentWithContext(ctx)
		var rss uint64
		if mi, err := p.MemoryInfoWithContext(ctx); err == nil && mi != nil {
			rss = mi.RSS
		}
		list = append(list, models.ProcessInfo{
			PID:        p.Pid,
			Name:       name,
			CPUPercent: round2(cpuPct),
			MemPercent: float32(round2(float64(memPct))),
			MemRSS:     rss,
		})
	}

	byCPU := make([]models.ProcessInfo, len(list))
	copy(byCPU, list)
	sort.Slice(byCPU, func(i, j int) bool { return byCPU[i].CPUPercent > byCPU[j].CPUPercent })
	if len(byCPU) > limit {
		byCPU = byCPU[:limit]
	}

	byRAM := make([]models.ProcessInfo, len(list))
	copy(byRAM, list)
	sort.Slice(byRAM, func(i, j int) bool { return byRAM[i].MemRSS > byRAM[j].MemRSS })
	if len(byRAM) > limit {
		byRAM = byRAM[:limit]
	}

	return byCPU, byRAM
}

func round1(v float64) float64 {
	if math.IsNaN(v) || math.IsInf(v, 0) {
		return 0
	}
	return math.Round(v*10) / 10
}

func round2(v float64) float64 {
	if math.IsNaN(v) || math.IsInf(v, 0) {
		return 0
	}
	return math.Round(v*100) / 100
}
