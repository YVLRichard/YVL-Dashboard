import React, { useEffect, useRef, useState } from 'react';
import { Check, Database, Download, FileJson, HardDrive, Play, Trash2, Upload } from 'lucide-react';
import { api } from '../../api/client';
import { useSettings } from '../../context/SettingsContext';
import type { SQLiteBackupStatus } from '../../types';
import { formatBytes } from '../../utils/format';
import { GlassCard } from '../GlassCard';

export const AutoBackupSettingsCard: React.FC = () => {
  const { settings, saveSettingsNow, reloadSettings } = useSettings();
  const [sqliteStatus, setSqliteStatus] = useState<SQLiteBackupStatus | null>(null);
  const [running, setRunning] = useState(false);
  const [notice, setNotice] = useState('');

  // Portable JSON Export / Import
  const [includeInteg, setIncludeInteg] = useState(true);
  const [exportPass, setExportPass] = useState('');
  const [importPass, setImportPass] = useState('');
  const [importData, setImportData] = useState<Record<string, unknown> | null>(null);
  const [importFileName, setImportFileName] = useState('');
  const jsonInputRef = useRef<HTMLInputElement | null>(null);

  const notify = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(''), 4000);
  };

  const loadSQLiteStatus = async () => {
    try {
      const st = await api.listSQLiteBackups();
      setSqliteStatus(st);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void loadSQLiteStatus();
  }, []);

  const handleRunSQLiteBackup = async () => {
    setRunning(true);
    try {
      const f = await api.runSQLiteBackup();
      notify(`Sauvegarde SQLite créée : ${f.name}`);
      await loadSQLiteStatus();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Échec sauvegarde SQLite');
    } finally {
      setRunning(false);
    }
  };

  const handleDeleteSQLiteBackup = async (name: string) => {
    await api.deleteSQLiteBackup(name);
    notify(`Sauvegarde « ${name} » supprimée.`);
    await loadSQLiteStatus();
  };

  const handleExportJSON = async () => {
    try {
      if (includeInteg && exportPass.length < 8) {
        notify('Phrase de passe requise (min. 8 caractères) pour exporter les intégrations chiffrées.');
        return;
      }
      const data = await api.exportJSON(includeInteg, exportPass);
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `pulseglass-config-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      notify('Export JSON téléchargé !');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erreur export JSON');
    }
  };

  const handlePickJSON = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, unknown>;
      setImportData(parsed);
      setImportFileName(file.name);
    } catch {
      notify('Fichier JSON invalide.');
    }
  };

  const handleImportJSON = async () => {
    if (!importData) return;
    try {
      const res = await api.importJSON(importData, importPass);
      await reloadSettings();
      setImportData(null);
      setImportFileName('');
      setImportPass('');
      notify(
        `Import réussi ! (${res.summary.monitored_services} services, ${res.integrations_restored} intégrations restaurées)`,
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erreur import JSON');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      <GlassCard
        title="Sauvegardes automatiques SQLite"
        subtitle={sqliteStatus ? `Dossier : ${sqliteStatus.backup_dir}` : 'Sauvegardes WAL-safe avec rotation'}
        icon={<Database className="w-4 h-4" />}
        action={
          <button
            type="button"
            onClick={() => void handleRunSQLiteBackup()}
            disabled={running}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/45 text-emerald-200 text-xs font-medium disabled:opacity-50"
          >
            <Play className="w-3 h-3" />
            {running ? 'Sauvegarde...' : 'Sauvegarder'}
          </button>
        }
      >
        <div className="space-y-3 text-xs">
          {notice && (
            <div className="px-3 py-2 rounded-xl bg-cyan-500/15 border border-cyan-400/40 text-cyan-100 flex items-center gap-2">
              <Check className="w-3.5 h-3.5 shrink-0" />
              {notice}
            </div>
          )}

          <div className="grid grid-cols-3 gap-2.5">
            <label className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white/[0.03] border border-white/10 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.auto_backup_enabled !== false}
                onChange={(e) =>
                  void saveSettingsNow({ auto_backup_enabled: e.target.checked }).then(loadSQLiteStatus)
                }
                className="accent-cyan-400"
              />
              <span className="text-slate-200">Auto actif</span>
            </label>
            <div>
              <label className="block text-[10px] text-slate-400 mb-0.5">Intervalle (h)</label>
              <input
                type="number"
                min={1}
                max={720}
                value={settings.auto_backup_interval_hours ?? 24}
                onChange={(e) =>
                  void saveSettingsNow({
                    auto_backup_interval_hours: Math.max(1, Number(e.target.value) || 24),
                  }).then(loadSQLiteStatus)
                }
                className="glass-input rounded-xl px-2.5 py-1.5 w-full font-mono"
              />
            </div>
            <div>
              <label className="block text-[10px] text-slate-400 mb-0.5">Rotation (fichiers)</label>
              <input
                type="number"
                min={1}
                max={90}
                value={settings.auto_backup_retention ?? 7}
                onChange={(e) =>
                  void saveSettingsNow({
                    auto_backup_retention: Math.max(1, Number(e.target.value) || 7),
                  }).then(loadSQLiteStatus)
                }
                className="glass-input rounded-xl px-2.5 py-1.5 w-full font-mono"
              />
            </div>
          </div>

          <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
            {(sqliteStatus?.files || []).map((f) => (
              <div
                key={f.name}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white/[0.03] border border-white/5"
              >
                <div className="min-w-0 flex items-center gap-2">
                  <HardDrive className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                  <div className="min-w-0">
                    <div className="font-mono text-[11px] text-slate-200 truncate">{f.name}</div>
                    <div className="text-[10px] text-slate-400">
                      {formatBytes(f.size_bytes)} · {new Date(f.created_at).toLocaleString('fr-FR')}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <a
                    href={`/api/backups/sqlite/${encodeURIComponent(f.name)}/download`}
                    className="p-1.5 rounded-lg bg-white/5 hover:bg-cyan-500/20 text-slate-300 hover:text-cyan-200"
                    title="Télécharger"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </a>
                  <button
                    type="button"
                    onClick={() => void handleDeleteSQLiteBackup(f.name)}
                    className="p-1.5 rounded-lg bg-white/5 hover:bg-rose-500/20 text-slate-400 hover:text-rose-300"
                    title="Supprimer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
            {(!sqliteStatus?.files || sqliteStatus.files.length === 0) && (
              <p className="text-slate-500 text-[11px]">Aucune sauvegarde SQLite enregistrée.</p>
            )}
          </div>
        </div>
      </GlassCard>

      <GlassCard
        title="Export / Import JSON Portable"
        subtitle="Option d'export des intégrations (clés API) chiffrées par phrase de passe portable"
        icon={<FileJson className="w-4 h-4" />}
      >
        <div className="space-y-4 text-xs">
          <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10 space-y-2.5">
            <div className="font-semibold text-slate-100">Exporter en JSON</div>
            <label className="flex items-center gap-2 cursor-pointer text-slate-300">
              <input
                type="checkbox"
                checked={includeInteg}
                onChange={(e) => setIncludeInteg(e.target.checked)}
                className="accent-cyan-400"
              />
              <span>Inclure les intégrations API chiffrées (AES-256-GCM portable)</span>
            </label>
            {includeInteg && (
              <input
                type="password"
                value={exportPass}
                onChange={(e) => setExportPass(e.target.value)}
                placeholder="Phrase de passe portable (min. 8 caractères)"
                className="glass-input rounded-xl px-3 py-2 w-full font-mono"
              />
            )}
            <button
              type="button"
              onClick={() => void handleExportJSON()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/45 text-cyan-100 font-medium"
            >
              <Download className="w-3.5 h-3.5" /> Télécharger le JSON
            </button>
          </div>

          <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10 space-y-2.5">
            <div className="font-semibold text-slate-100">Importer un JSON Portable</div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => jsonInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-slate-200"
              >
                <Upload className="w-3.5 h-3.5" /> Choisir un fichier .json
              </button>
              <input
                ref={jsonInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handlePickJSON}
                className="hidden"
              />
              {importFileName && (
                <span className="font-mono text-[11px] text-cyan-300 truncate">
                  {importFileName}
                </span>
              )}
            </div>
            {importData && (
              <div className="space-y-2">
                <input
                  type="password"
                  value={importPass}
                  onChange={(e) => setImportPass(e.target.value)}
                  placeholder="Phrase de passe (si intégrations chiffrées incluses)"
                  className="glass-input rounded-xl px-3 py-2 w-full font-mono"
                />
                <button
                  type="button"
                  onClick={() => void handleImportJSON()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/45 text-emerald-200 font-medium"
                >
                  Restaurer la configuration JSON
                </button>
              </div>
            )}
          </div>
        </div>
      </GlassCard>
    </div>
  );
};
