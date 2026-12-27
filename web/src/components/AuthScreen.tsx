import React, { useState } from 'react';
import { Activity, Lock, ShieldCheck, User } from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';

export const AuthScreen: React.FC = () => {
  const { needsSetup, refresh } = useAuth();
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (needsSetup && password !== confirm) {
      setError('Les mots de passe ne correspondent pas.');
      return;
    }
    setSubmitting(true);
    try {
      if (needsSetup) {
        await api.setup(username, password);
      } else {
        await api.login(username, password);
      }
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de connexion');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <div className="glass-card rounded-3xl p-8 w-full max-w-md border border-white/15">
        <div className="flex flex-col items-center text-center mb-7">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-cyan-400 to-indigo-500 flex items-center justify-center shadow-[0_0_30px_rgba(34,211,238,0.35)] mb-4">
            <Activity className="w-7 h-7 text-slate-950" />
          </div>
          <h1 className="text-2xl font-bold text-white tracking-tight">PulseGlass</h1>
          <p className="text-xs text-slate-400 mt-1">
            {needsSetup
              ? 'Initialisation du compte administrateur (Argon2id + JWT)'
              : 'Connectez-vous pour accéder au monitoring temps réel'}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Nom d&apos;utilisateur
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                required
                minLength={3}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="glass-input w-full rounded-xl pl-10 pr-4 py-2.5 text-sm"
                placeholder="admin"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Mot de passe
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                required
                minLength={needsSetup ? 8 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="glass-input w-full rounded-xl pl-10 pr-4 py-2.5 text-sm"
                placeholder={needsSetup ? 'Minimum 8 caractères' : '••••••••'}
              />
            </div>
          </div>

          {needsSetup && (
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Confirmer le mot de passe
              </label>
              <div className="relative">
                <ShieldCheck className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  minLength={8}
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  className="glass-input w-full rounded-xl pl-10 pr-4 py-2.5 text-sm"
                  placeholder="Confirmez le mot de passe"
                />
              </div>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-200">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 px-4 rounded-xl font-semibold text-sm text-slate-950 bg-gradient-to-r from-cyan-400 to-emerald-400 hover:brightness-110 transition-all shadow-[0_0_20px_rgba(34,211,238,0.3)] disabled:opacity-50"
          >
            {submitting
              ? 'Vérification...'
              : needsSetup
                ? 'Créer le compte administrateur'
                : 'Connexion sécurisée'}
          </button>
        </form>
      </div>
    </div>
  );
};
