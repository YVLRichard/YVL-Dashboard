import React, { useEffect } from 'react';
import { Check, Cpu, MemoryStick, Server, X } from 'lucide-react';
import { useMetrics } from '../context/MetricsContext';

interface ServerPickerModalProps {
  open: boolean;
  onClose: () => void;
}

export const ServerPickerModal: React.FC<ServerPickerModalProps> = ({ open, onClose }) => {
  const { nodes, snapshots, selectedNodeId, setSelectedNodeId } = useMetrics();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  const list =
    nodes.length > 0
      ? nodes
      : [
          {
            id: 'local',
            name: 'Serveur local',
            hostname: '',
            ip_lan: '',
            ip_wan: '',
            os: '',
            kernel: '',
            is_local: true,
            status: 'online' as const,
          },
        ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Sélectionner un serveur"
    >
      <div
        className="glass-card w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl p-4 sm:p-5 max-h-[82vh] flex flex-col border-t sm:border border-white/15 shadow-2xl pb-safe"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drag handle (mobile visual cue) */}
        <div className="w-10 h-1 rounded-full bg-white/20 mx-auto mb-3 sm:hidden" />

        <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-white/10">
          <div className="flex items-center gap-2">
            <Server className="w-4 h-4 text-cyan-400" />
            <h2 className="text-sm font-semibold text-white">Choisir un serveur</h2>
            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-mono bg-white/10 text-slate-300">
              {list.length}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white"
            aria-label="Fermer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-2 overflow-y-auto pr-0.5">
          {list.map((n) => {
            const active = n.id === selectedNodeId;
            const snap = snapshots[n.id];
            const online = n.status === 'online';
            return (
              <button
                key={n.id}
                type="button"
                onClick={() => {
                  setSelectedNodeId(n.id);
                  onClose();
                }}
                className={`w-full text-left rounded-2xl p-3.5 border transition-all flex items-center justify-between gap-3 active:scale-[0.99] ${
                  active
                    ? 'bg-white/[0.10] border-cyan-400/60 shadow-[0_0_20px_var(--accent-glow)]'
                    : 'bg-white/[0.03] border-white/8 hover:bg-white/[0.07]'
                }`}
                style={active ? { borderColor: 'var(--accent-color)' } : undefined}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                      online
                        ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.65)]'
                        : 'bg-rose-500'
                    }`}
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-semibold text-sm text-white truncate">{n.name}</span>
                      {n.is_local && (
                        <span className="px-1.5 py-0.5 rounded text-[9px] font-mono bg-cyan-500/15 text-cyan-300 border border-cyan-400/25 shrink-0">
                          Local
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] font-mono text-slate-400 truncate mt-0.5">
                      {n.ip_lan || '—'}
                      {n.os ? ` · ${n.os}` : ''}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  {snap && online && (
                    <div className="text-right font-mono text-[11px] tabular-nums space-y-0.5">
                      <div className="flex items-center justify-end gap-1 text-cyan-300">
                        <Cpu className="w-3 h-3 opacity-75" />
                        <span>{snap.cpu_percent.toFixed(0)}%</span>
                      </div>
                      <div className="flex items-center justify-end gap-1 text-emerald-300">
                        <MemoryStick className="w-3 h-3 opacity-75" />
                        <span>{snap.ram_percent.toFixed(0)}%</span>
                      </div>
                    </div>
                  )}
                  <div
                    className={`w-6 h-6 rounded-full flex items-center justify-center border ${
                      active
                        ? 'bg-white/15 border-white/40 text-white'
                        : 'border-white/10 text-transparent'
                    }`}
                    style={
                      active
                        ? { borderColor: 'var(--accent-color)', color: 'var(--accent-color)' }
                        : undefined
                    }
                  >
                    <Check className="w-3.5 h-3.5" />
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
