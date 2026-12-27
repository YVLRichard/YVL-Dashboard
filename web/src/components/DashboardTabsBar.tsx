import React, { useState } from 'react';
import { FolderKanban, GripHorizontal, Plus, Trash2 } from 'lucide-react';
import type { DashboardTab } from '../types';

interface DashboardTabsBarProps {
  tabs: DashboardTab[];
  activeTabId: string;
  editMode: boolean;
  onSelectTab: (id: string) => void;
  onChangeTabs: (next: DashboardTab[]) => void;
  onMoveWidgetToTab: (widgetId: string, targetTabId: string) => void;
}

export const DashboardTabsBar: React.FC<DashboardTabsBarProps> = ({
  tabs,
  activeTabId,
  editMode,
  onSelectTab,
  onChangeTabs,
  onMoveWidgetToTab,
}) => {
  const [dragTabId, setDragTabId] = useState<string | null>(null);
  const [dropTargetTabId, setDropTargetTabId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');

  const commitRename = (id: string) => {
    const trimmed = renameText.trim();
    if (trimmed) {
      onChangeTabs(tabs.map((t) => (t.id === id ? { ...t, name: trimmed } : t)));
    }
    setRenamingId(null);
    setRenameText('');
  };

  const handleAddTab = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    const id = `tab-${Date.now().toString(36)}`;
    const next = [...tabs, { id, name: trimmed, widgets: [] }];
    onChangeTabs(next);
    onSelectTab(id);
    setNewName('');
    setAdding(false);
  };

  const handleDeleteTab = (id: string) => {
    if (tabs.length <= 1) return;
    const removed = tabs.find((t) => t.id === id);
    const remaining = tabs.filter((t) => t.id !== id);
    if (removed && removed.widgets.length > 0 && remaining.length > 0) {
      remaining[0] = {
        ...remaining[0],
        widgets: Array.from(new Set([...remaining[0].widgets, ...removed.widgets])),
      };
    }
    onChangeTabs(remaining);
    if (activeTabId === id && remaining.length > 0) {
      onSelectTab(remaining[0].id);
    }
  };

  const handleTabDrop = (targetId: string, e: React.DragEvent) => {
    e.preventDefault();
    setDropTargetTabId(null);

    const draggedWidget = e.dataTransfer.getData('application/x-pulseglass-widget');
    if (draggedWidget) {
      onMoveWidgetToTab(draggedWidget, targetId);
      return;
    }

    const draggedTab = e.dataTransfer.getData('application/x-pulseglass-tab') || dragTabId;
    if (!draggedTab || draggedTab === targetId) return;
    const fromIdx = tabs.findIndex((t) => t.id === draggedTab);
    const toIdx = tabs.findIndex((t) => t.id === targetId);
    if (fromIdx < 0 || toIdx < 0) return;

    const next = [...tabs];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    onChangeTabs(next);
    setDragTabId(null);
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5 px-1">
      {tabs.map((tab) => {
        const isActive = tab.id === activeTabId;
        const isDropTarget = dropTargetTabId === tab.id;
        return (
          <div
            key={tab.id}
            draggable={editMode}
            onDragStart={(e) => {
              setDragTabId(tab.id);
              e.dataTransfer.setData('application/x-pulseglass-tab', tab.id);
              e.dataTransfer.effectAllowed = 'move';
            }}
            onDragEnd={() => {
              setDragTabId(null);
              setDropTargetTabId(null);
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setDropTargetTabId(tab.id);
            }}
            onDragLeave={() => {
              if (dropTargetTabId === tab.id) setDropTargetTabId(null);
            }}
            onDrop={(e) => handleTabDrop(tab.id, e)}
            onClick={() => onSelectTab(tab.id)}
            className={`group inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border cursor-pointer select-none transition-all ${
              isDropTarget
                ? 'bg-emerald-500/25 border-emerald-400 text-emerald-100 scale-105 shadow-[0_0_16px_rgba(16,185,129,0.3)]'
                : isActive
                  ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/45 shadow-[0_0_12px_rgba(34,211,238,0.16)]'
                  : 'bg-white/[0.04] text-slate-300 border-white/10 hover:bg-white/10 hover:text-white'
            }`}
            title={
              editMode
                ? 'Glisser pour réordonner ou déposer un widget ici'
                : `Onglet ${tab.name}`
            }
          >
            {editMode && <GripHorizontal className="w-3 h-3 text-slate-400 cursor-grab" />}
            <FolderKanban className="w-3 h-3 opacity-80" />
            {editMode && renamingId === tab.id ? (
              <input
                value={renameText}
                onChange={(e) => setRenameText(e.target.value)}
                onBlur={() => commitRename(tab.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitRename(tab.id);
                  if (e.key === 'Escape') setRenamingId(null);
                }}
                onClick={(e) => e.stopPropagation()}
                autoFocus
                className="bg-slate-950/90 border border-cyan-400/50 rounded px-1.5 py-0.5 text-xs text-white w-28 focus:outline-none"
              />
            ) : (
              <span
                onDoubleClick={(e) => {
                  if (!editMode) return;
                  e.stopPropagation();
                  setRenamingId(tab.id);
                  setRenameText(tab.name);
                }}
                title={editMode ? 'Double-cliquer pour renommer' : undefined}
              >
                {tab.name}
              </span>
            )}
            <span className="text-[10px] font-mono text-slate-400 tabular-nums">
              ({tab.widgets.length})
            </span>
            {editMode && tabs.length > 1 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleDeleteTab(tab.id);
                }}
                className="ml-0.5 text-slate-400 hover:text-rose-400"
                title="Supprimer cet onglet"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            )}
          </div>
        );
      })}

      {editMode && !adding && (
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white/5 hover:bg-cyan-500/20 border border-dashed border-white/20 hover:border-cyan-400/50 text-xs text-slate-300 hover:text-cyan-200 transition-all"
        >
          <Plus className="w-3.5 h-3.5" /> Nouvel onglet
        </button>
      )}

      {editMode && adding && (
        <form onSubmit={handleAddTab} className="inline-flex items-center gap-1.5">
          <input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Nom de l'onglet..."
            autoFocus
            className="glass-input rounded-xl px-2.5 py-1 text-xs w-36"
          />
          <button
            type="submit"
            className="px-2.5 py-1 rounded-xl bg-emerald-500/25 border border-emerald-400/50 text-emerald-200 text-xs font-medium"
          >
            OK
          </button>
          <button
            type="button"
            onClick={() => {
              setAdding(false);
              setNewName('');
            }}
            className="px-2 py-1 rounded-xl bg-white/5 text-slate-400 hover:text-white text-xs"
          >
            ✕
          </button>
        </form>
      )}
    </div>
  );
};
