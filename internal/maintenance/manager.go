package maintenance

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"log"
	"net"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
	"golang.org/x/crypto/ssh"

	"pulseglass/internal/models"
	"pulseglass/internal/storage"
)

const (
	settingKeyPrivEnc = "maintenance_ssh_priv_enc"
	settingKeyPub     = "maintenance_ssh_pub"
)

type Event struct {
	Kind     string `json:"kind"` // "log" | "status" | "done"
	JobID    string `json:"job_id,omitempty"`
	NodeID   string `json:"node_id"`
	NodeName string `json:"node_name,omitempty"`
	Line     string `json:"line,omitempty"`
	Status   string `json:"status,omitempty"`
}

type Manager struct {
	db        *storage.DB
	aesKey    []byte
	signer    ssh.Signer
	publicKey string
	broadcast func(evt Event)

	mu       sync.Mutex
	updating map[string]bool
}

func NewManager(db *storage.DB, masterSecret string, broadcast func(evt Event)) (*Manager, error) {
	aesKey := deriveAESKey(masterSecret)

	encPriv, err := db.GetRawSetting(settingKeyPrivEnc)
	if err != nil {
		return nil, err
	}
	pubKey, err := db.GetRawSetting(settingKeyPub)
	if err != nil {
		return nil, err
	}

	var seed []byte
	if encPriv == "" || pubKey == "" {
		seed, pubKey, err = generateED25519Keypair()
		if err != nil {
			return nil, fmt.Errorf("generate ssh keypair: %w", err)
		}
		encPriv, err = encryptAESGCM(seed, aesKey)
		if err != nil {
			return nil, fmt.Errorf("encrypt ssh private key: %w", err)
		}
		if err := db.SetRawSetting(settingKeyPrivEnc, encPriv); err != nil {
			return nil, err
		}
		if err := db.SetRawSetting(settingKeyPub, pubKey); err != nil {
			return nil, err
		}
		log.Printf("maintenance: generated new encrypted ED25519 SSH keypair")
	} else {
		seed, err = decryptAESGCM(encPriv, aesKey)
		if err != nil {
			return nil, fmt.Errorf("decrypt ssh private key: %w", err)
		}
	}

	signer, err := signerFromSeed(seed)
	if err != nil {
		return nil, err
	}

	return &Manager{
		db:        db,
		aesKey:    aesKey,
		signer:    signer,
		publicKey: pubKey,
		broadcast: broadcast,
		updating:  make(map[string]bool),
	}, nil
}

func (m *Manager) PublicKey() string {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.publicKey
}

func (m *Manager) currentSigner() ssh.Signer {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.signer
}

// ExportSSHKeyPair returns the decrypted Ed25519 private seed and public key for encrypted backups.
func (m *Manager) ExportSSHKeyPair() ([]byte, string, error) {
	encPriv, err := m.db.GetRawSetting(settingKeyPrivEnc)
	if err != nil {
		return nil, "", err
	}
	pubKey, err := m.db.GetRawSetting(settingKeyPub)
	if err != nil {
		return nil, "", err
	}
	if encPriv == "" || pubKey == "" {
		return nil, "", nil
	}
	seed, err := decryptAESGCM(encPriv, m.aesKey)
	if err != nil {
		return nil, "", fmt.Errorf("decrypt ssh key: %w", err)
	}
	return seed, pubKey, nil
}

// RestoreSSHKeyPair re-encrypts a backed-up Ed25519 seed with this instance's key and activates it in memory.
func (m *Manager) RestoreSSHKeyPair(seed []byte, pubKey string) error {
	signer, err := signerFromSeed(seed)
	if err != nil {
		return fmt.Errorf("invalid ssh key seed: %w", err)
	}
	pubKey = strings.TrimSpace(pubKey)
	if pubKey == "" {
		return fmt.Errorf("missing ssh public key")
	}
	encPriv, err := encryptAESGCM(seed, m.aesKey)
	if err != nil {
		return fmt.Errorf("encrypt ssh private key: %w", err)
	}
	if err := m.db.SetRawSetting(settingKeyPrivEnc, encPriv); err != nil {
		return err
	}
	if err := m.db.SetRawSetting(settingKeyPub, pubKey); err != nil {
		return err
	}

	m.mu.Lock()
	m.signer = signer
	m.publicKey = pubKey
	m.mu.Unlock()
	log.Printf("maintenance: restored encrypted ED25519 SSH keypair from backup")
	return nil
}

// InstallCommand returns the hardened one-line setup script to run once on any Linux host.
func (m *Manager) InstallCommand() string {
	script := `#!/usr/bin/env bash
set -euo pipefail
CMD="${1:-check}"
case "$CMD" in
  check)
    OS_NAME=$(. /etc/os-release 2>/dev/null && echo "${PRETTY_NAME:-Linux}" || uname -sr)
    REBOOT="false"
    REBOOT_REASON=""
    if [ -f /var/run/reboot-required ]; then
      REBOOT="true"
      if [ -f /var/run/reboot-required.pkgs ]; then
        PKGS_R=$(tr '\n' ', ' < /var/run/reboot-required.pkgs | sed 's/, $//' | tr -d '"')
        REBOOT_REASON="Redémarrage requis par : $PKGS_R"
      else
        REBOOT_REASON="Mise à jour système nécessitant un redémarrage"
      fi
    fi
    CUR_K=$(uname -r)
    LATEST_K=$(ls -1 /boot/vmlinuz-* 2>/dev/null | sed 's|.*/vmlinuz-||' | sort -V | tail -n 1 || true)
    if [ -n "$LATEST_K" ] && [ "$LATEST_K" != "$CUR_K" ]; then
      REBOOT="true"
      REBOOT_REASON="Nouveau noyau installé ($LATEST_K, actif : $CUR_K)"
    fi
    if command -v apt-get >/dev/null 2>&1; then
      apt-get update -qq >/dev/null 2>&1 || true
      PKGS=$(apt list --upgradable 2>/dev/null | tail -n +2 | awk -F'[ /\\[\\]]+' '
        NF >= 4 {
          name=$1; newv=$3; cur=""; sec="false";
          for(i=1;i<=NF;i++) { if($i=="upgradable") { cur=$(i+2) } }
          if(tolower($0) ~ /security/) sec="true";
          gsub(/"/, "", name); gsub(/"/, "", newv); gsub(/"/, "", cur);
          printf "%s{\"name\":\"%s\",\"current_version\":\"%s\",\"new_version\":\"%s\",\"security\":%s}", (c++?",":""), name, cur, newv, sec
        }')
      printf '{"os":"%s","reboot_required":%s,"reboot_reason":"%s","packages":[%s]}\n' "$OS_NAME" "$REBOOT" "$REBOOT_REASON" "$PKGS"
    elif command -v dnf >/dev/null 2>&1; then
      PKGS=$(dnf check-update -q 2>/dev/null | awk 'NF==3 && $1!~/^Last/ && $1!~/^Obsoleting/ {printf "%s{\"name\":\"%s\",\"current_version\":\"\",\"new_version\":\"%s\",\"security\":false}", (c++?",":""), $1, $2}')
      printf '{"os":"%s","reboot_required":%s,"reboot_reason":"%s","packages":[%s]}\n' "$OS_NAME" "$REBOOT" "$REBOOT_REASON" "$PKGS"
    else
      printf '{"os":"%s","reboot_required":%s,"reboot_reason":"%s","packages":[]}\n' "$OS_NAME" "$REBOOT" "$REBOOT_REASON"
    fi
    ;;
  upgrade)
    if command -v apt-get >/dev/null 2>&1; then
      export DEBIAN_FRONTEND=noninteractive
      apt-get update
      apt-get -y --with-new-pkgs -o Dpkg::Options::="--force-confdef" -o Dpkg::Options::="--force-confold" upgrade
      apt-get -y autoremove
    elif command -v dnf >/dev/null 2>&1; then
      dnf -y upgrade
    else
      echo "Gestionnaire de paquets non supporté" >&2
      exit 1
    fi
    ;;
  reboot)
    echo "Redémarrage programmé dans 2 secondes..."
    nohup sh -c 'sleep 2 && /sbin/reboot' >/dev/null 2>&1 &
    ;;
  *)
    echo "Action non autorisée (uniquement check, upgrade ou reboot)" >&2
    exit 1
    ;;
esac
`
	// Encode the setup commands cleanly for copy-paste
	authLine := fmt.Sprintf(`command="sudo /usr/local/bin/pulseglass-updater \"$SSH_ORIGINAL_COMMAND\"",no-pty,no-port-forwarding,no-X11-forwarding,no-agent-forwarding %s`, m.PublicKey())
	return fmt.Sprintf(`sudo tee /usr/local/bin/pulseglass-updater > /dev/null << 'PULSEEOF'
%sPULSEEOF
sudo chown root:root /usr/local/bin/pulseglass-updater && sudo chmod 755 /usr/local/bin/pulseglass-updater
echo "$(whoami) ALL=(root) NOPASSWD: /usr/local/bin/pulseglass-updater" | sudo tee /etc/sudoers.d/pulseglass-updater > /dev/null
sudo chmod 440 /etc/sudoers.d/pulseglass-updater
mkdir -p ~/.ssh && chmod 700 ~/.ssh
grep -qF "pulseglass-maintenance" ~/.ssh/authorized_keys 2>/dev/null || echo '%s' >> ~/.ssh/authorized_keys
chmod 600 ~/.ssh/authorized_keys
echo "PulseGlass Maintenance installé avec succès !"`, script, authLine)
}

func (m *Manager) Start(ctx context.Context) {
	go func() {
		// Initial check 20s after boot, then every 6 hours
		select {
		case <-ctx.Done():
			return
		case <-time.After(20 * time.Second):
			m.CheckAll(ctx)
		}
		ticker := time.NewTicker(6 * time.Hour)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				m.CheckAll(ctx)
			}
		}
	}()
}

func (m *Manager) GetOverview() ([]models.NodeMaintenanceStatus, error) {
	nodes, err := m.db.ListNodes()
	if err != nil {
		return nil, err
	}
	configs, err := m.db.ListMaintenanceConfigs()
	if err != nil {
		return nil, err
	}
	statuses, err := m.db.ListMaintenanceStatuses()
	if err != nil {
		return nil, err
	}

	m.mu.Lock()
	defer m.mu.Unlock()

	out := make([]models.NodeMaintenanceStatus, 0, len(nodes))
	for _, n := range nodes {
		st := models.NodeMaintenanceStatus{
			NodeID:     n.ID,
			NodeName:   n.Name,
			NodeOnline: n.Status == "online",
			OS:         n.OS,
			SSHHost:    n.IPLAN,
			SSHPort:    22,
			Packages:   []models.PackageUpdate{},
		}
		if cfg, ok := configs[n.ID]; ok {
			st.Configured = true
			st.SSHHost = cfg.SSHHost
			st.SSHPort = cfg.SSHPort
			st.SSHUser = cfg.SSHUser
		}
		if saved, ok := statuses[n.ID]; ok {
			if saved.OS != "" {
				st.OS = saved.OS
			}
			st.TotalUpdates = saved.TotalUpdates
			st.SecurityUpdates = saved.SecurityUpdates
			st.RebootRequired = saved.RebootRequired
			st.RebootReason = saved.RebootReason
			st.Packages = saved.Packages
			st.LastError = saved.LastError
			st.LastChecked = saved.LastChecked
		}
		st.Updating = m.updating[n.ID]
		out = append(out, st)
	}
	return out, nil
}

func (m *Manager) dialSSH(cfg *models.MaintenanceConfig) (*ssh.Client, error) {
	hostKeyCallback := func(hostname string, remote net.Addr, key ssh.PublicKey) error {
		fp := ssh.FingerprintSHA256(key)
		if cfg.SSHHostKey == "" {
			if err := m.db.SaveMaintenanceHostKey(cfg.NodeID, fp); err != nil {
				return fmt.Errorf("failed to persist SSH host key fingerprint: %w", err)
			}
			cfg.SSHHostKey = fp
			log.Printf("maintenance: trusted SSH host key (TOFU) for node=%s host=%s fp=%s", cfg.NodeID, hostname, fp)
			return nil
		}
		if cfg.SSHHostKey != fp {
			return fmt.Errorf("SSH host key mismatch for %s (expected %s, got %s)", hostname, cfg.SSHHostKey, fp)
		}
		return nil
	}

	sshCfg := &ssh.ClientConfig{
		User: cfg.SSHUser,
		Auth: []ssh.AuthMethod{
			ssh.PublicKeys(m.currentSigner()),
		},
		HostKeyCallback: hostKeyCallback,
		Timeout:         12 * time.Second,
	}
	addr := net.JoinHostPort(cfg.SSHHost, fmt.Sprintf("%d", cfg.SSHPort))
	return ssh.Dial("tcp", addr, sshCfg)
}

type checkPayload struct {
	OS             string                 `json:"os"`
	RebootRequired bool                   `json:"reboot_required"`
	RebootReason   string                 `json:"reboot_reason"`
	Packages       []models.PackageUpdate `json:"packages"`
}

func (m *Manager) CheckNode(ctx context.Context, nodeID string) (*models.NodeMaintenanceStatus, error) {
	cfg, err := m.db.GetMaintenanceConfig(nodeID)
	if err != nil {
		return nil, err
	}
	if cfg == nil {
		return nil, fmt.Errorf("SSH non configuré pour le nœud %s", nodeID)
	}

	client, err := m.dialSSH(cfg)
	if err != nil {
		st := models.NodeMaintenanceStatus{
			NodeID:    nodeID,
			LastError: "Connexion SSH échouée: " + err.Error(),
			Packages:  []models.PackageUpdate{},
		}
		_ = m.db.SaveMaintenanceStatus(st)
		return &st, err
	}
	defer client.Close()

	sess, err := client.NewSession()
	if err != nil {
		return nil, err
	}
	defer sess.Close()

	var stdout, stderr bytes.Buffer
	sess.Stdout = &stdout
	sess.Stderr = &stderr

	if err := sess.Run("check"); err != nil {
		errMsg := strings.TrimSpace(stderr.String())
		if errMsg == "" {
			errMsg = err.Error()
		}
		st := models.NodeMaintenanceStatus{
			NodeID:    nodeID,
			LastError: "Erreur check: " + errMsg,
			Packages:  []models.PackageUpdate{},
		}
		_ = m.db.SaveMaintenanceStatus(st)
		return &st, fmt.Errorf("%s", errMsg)
	}

	var parsed checkPayload
	rawOut := strings.TrimSpace(stdout.String())
	if err := json.Unmarshal([]byte(rawOut), &parsed); err != nil {
		st := models.NodeMaintenanceStatus{
			NodeID:    nodeID,
			LastError: "Réponse invalide du script updater: " + err.Error(),
			Packages:  []models.PackageUpdate{},
		}
		_ = m.db.SaveMaintenanceStatus(st)
		return &st, err
	}

	secCount := 0
	for _, p := range parsed.Packages {
		if p.Security {
			secCount++
		}
	}
	if parsed.Packages == nil {
		parsed.Packages = []models.PackageUpdate{}
	}

	st := models.NodeMaintenanceStatus{
		NodeID:          nodeID,
		OS:              parsed.OS,
		TotalUpdates:    len(parsed.Packages),
		SecurityUpdates: secCount,
		RebootRequired:  parsed.RebootRequired,
		RebootReason:    parsed.RebootReason,
		Packages:        parsed.Packages,
		LastError:       "",
	}
	_ = m.db.SaveMaintenanceStatus(st)
	if m.broadcast != nil {
		m.broadcast(Event{Kind: "status", NodeID: nodeID, Status: "checked"})
	}
	return &st, nil
}

func (m *Manager) CheckAll(ctx context.Context) {
	configs, err := m.db.ListMaintenanceConfigs()
	if err != nil {
		return
	}
	var wg sync.WaitGroup
	for nodeID := range configs {
		wg.Add(1)
		go func(id string) {
			defer wg.Done()
			_, _ = m.CheckNode(ctx, id)
		}(nodeID)
	}
	wg.Wait()
}

// UpgradeNodes starts asynchronous upgrades for the requested nodes (or all configured nodes with pending updates when nodeIDs contains "*").
func (m *Manager) UpgradeNodes(ctx context.Context, nodeIDs []string) ([]string, error) {
	overview, err := m.GetOverview()
	if err != nil {
		return nil, err
	}

	wantAll := false
	wanted := make(map[string]bool)
	for _, id := range nodeIDs {
		if id == "*" {
			wantAll = true
		} else {
			wanted[id] = true
		}
	}

	var targets []models.NodeMaintenanceStatus
	for _, st := range overview {
		if !st.Configured {
			continue
		}
		if wantAll {
			if st.TotalUpdates > 0 {
				targets = append(targets, st)
			}
		} else if wanted[st.NodeID] {
			targets = append(targets, st)
		}
	}

	if len(targets) == 0 {
		return []string{}, nil
	}

	var started []string
	for _, target := range targets {
		m.mu.Lock()
		if m.updating[target.NodeID] {
			m.mu.Unlock()
			continue
		}
		m.updating[target.NodeID] = true
		m.mu.Unlock()

		started = append(started, target.NodeID)
		go m.runSingleUpgrade(target.NodeID, target.NodeName)
	}
	return started, nil
}

func (m *Manager) runSingleUpgrade(nodeID, nodeName string) {
	defer func() {
		m.mu.Lock()
		delete(m.updating, nodeID)
		m.mu.Unlock()
	}()

	jobID := uuid.NewString()
	_ = m.db.CreateMaintenanceJob(models.MaintenanceJob{
		ID:        jobID,
		NodeID:    nodeID,
		NodeName:  nodeName,
		Status:    "running",
		StartedAt: time.Now().UTC(),
	})

	emit := func(kind, line, status string) {
		if m.broadcast != nil {
			m.broadcast(Event{
				Kind:     kind,
				JobID:    jobID,
				NodeID:   nodeID,
				NodeName: nodeName,
				Line:     line,
				Status:   status,
			})
		}
	}

	emit("status", fmt.Sprintf("Démarrage de la mise à jour sur %s...", nodeName), "running")

	cfg, err := m.db.GetMaintenanceConfig(nodeID)
	if err != nil || cfg == nil {
		msg := "Configuration SSH introuvable"
		_ = m.db.FinishMaintenanceJob(jobID, "error", msg)
		emit("done", msg, "error")
		return
	}

	client, err := m.dialSSH(cfg)
	if err != nil {
		msg := "Connexion SSH échouée: " + err.Error()
		_ = m.db.FinishMaintenanceJob(jobID, "error", msg)
		emit("done", msg, "error")
		return
	}
	defer client.Close()

	sess, err := client.NewSession()
	if err != nil {
		msg := "Session SSH échouée: " + err.Error()
		_ = m.db.FinishMaintenanceJob(jobID, "error", msg)
		emit("done", msg, "error")
		return
	}
	defer sess.Close()

	stdoutPipe, _ := sess.StdoutPipe()
	stderrPipe, _ := sess.StderrPipe()

	var logBuf strings.Builder
	var bufMu sync.Mutex
	appendLine := func(line string) {
		bufMu.Lock()
		logBuf.WriteString(line + "\n")
		bufMu.Unlock()
		emit("log", line, "running")
	}

	if err := sess.Start("upgrade"); err != nil {
		msg := "Impossible de démarrer upgrade: " + err.Error()
		_ = m.db.FinishMaintenanceJob(jobID, "error", msg)
		emit("done", msg, "error")
		return
	}

	var wg sync.WaitGroup
	wg.Add(2)
	go func() {
		defer wg.Done()
		sc := bufio.NewScanner(stdoutPipe)
		for sc.Scan() {
			appendLine(sc.Text())
		}
	}()
	go func() {
		defer wg.Done()
		sc := bufio.NewScanner(stderrPipe)
		for sc.Scan() {
			appendLine(sc.Text())
		}
	}()

	wg.Wait()
	runErr := sess.Wait()

	finalStatus := "success"
	if runErr != nil {
		finalStatus = "error"
		appendLine("ERREUR: " + runErr.Error())
	} else {
		appendLine("Mise à jour terminée avec succès !")
	}

	_ = m.db.FinishMaintenanceJob(jobID, finalStatus, logBuf.String())
	emit("done", "", finalStatus)

	// Re-check node updates right after upgrade
	_, _ = m.CheckNode(context.Background(), nodeID)
}

func (m *Manager) RebootNode(ctx context.Context, nodeID string) error {
	cfg, err := m.db.GetMaintenanceConfig(nodeID)
	if err != nil {
		return err
	}
	if cfg == nil {
		return fmt.Errorf("SSH non configuré pour le nœud %s", nodeID)
	}

	client, err := m.dialSSH(cfg)
	if err != nil {
		return fmt.Errorf("connexion SSH échouée: %w", err)
	}
	defer client.Close()

	sess, err := client.NewSession()
	if err != nil {
		return err
	}
	defer sess.Close()

	if err := sess.Run("reboot"); err != nil {
		return fmt.Errorf("échec du redémarrage (mettez à jour /usr/local/bin/pulseglass-updater sur cet hôte): %w", err)
	}

	if m.broadcast != nil {
		m.broadcast(Event{
			Kind:   "log",
			NodeID: nodeID,
			Line:   "Redémarrage du serveur déclenché ! Il reviendra en ligne dans quelques instants.",
			Status: "rebooting",
		})
	}
	return nil
}
