import React, { useState, useEffect } from 'react';
import {
  UserCog,
  Award,
  FolderGit2,
  Code2,
  GraduationCap,
  Briefcase,
  Trophy,
  Eye,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Trash,
  Lock,
  LogOut,
  KeyRound,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { usePortfolio } from '../context/PortfolioContext';
import { ProfileEditor } from '../components/portfolio-cms/ProfileEditor';
import { CrudSectionManager } from '../components/portfolio-cms/CrudSectionManager';
import { PortfolioPreviewModal } from '../components/portfolio-cms/PortfolioPreviewModal';

const TABS = [
  { id: 'profile', label: 'Profile & About', icon: UserCog },
  { id: 'certificates', label: 'Certificates', icon: Award },
  { id: 'projects', label: 'Projects', icon: FolderGit2 },
  { id: 'skills', label: 'Skills', icon: Code2 },
  { id: 'education', label: 'Education', icon: GraduationCap },
  { id: 'experience', label: 'Experience', icon: Briefcase },
  { id: 'achievements', label: 'Achievements', icon: Trophy },
];

export function PortfolioManagementView() {
  const { user, isDemoMode } = useAuth();
  const {
    loading,
    saving,
    error,
    notice,
    clearNotice,
    cleanupQueue,
    refreshPortfolio,
    runServerCleanup,
    isSeparateCmsProject,
    isCmsConfigured,
    cmsTargetUrl,
    cmsAuthRequired,
    cmsAuthLoading,
    cmsAuthError,
    loginPortfolioCms,
    logoutPortfolioCms,
  } = usePortfolio();

  const [activeTab, setActiveTab] = useState('profile');
  const [previewOpen, setPreviewOpen] = useState(false);
  const [cmsEmail, setCmsEmail] = useState(user?.email || '');
  const [cmsPassword, setCmsPassword] = useState('');

  useEffect(() => {
    if (user?.email && !cmsEmail) {
      setCmsEmail(user.email);
    }
  }, [user?.email, cmsEmail]);

  const handleCmsLogin = async (e) => {
    e.preventDefault();
    try {
      await loginPortfolioCms(cmsEmail, cmsPassword);
      setCmsPassword('');
    } catch {
      // Displayed via cmsAuthError
    }
  };

  return (
    <div className="space-y-5 max-w-7xl mx-auto pb-12 min-w-0">
      {/* Header */}
      <div className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-sm">
        <div>
          <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
            Portfolio Management (Private CMS)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Draft, preview, reorder, and publish updates directly to your public portfolio without code edits or redeployment.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isSeparateCmsProject && !cmsAuthRequired && !isDemoMode && isCmsConfigured && (
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-medium">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>DEV CMS Connected</span>
              <button
                type="button"
                onClick={logoutPortfolioCms}
                className="ml-1 inline-flex items-center gap-1 text-[11px] text-slate-600 dark:text-slate-300 hover:text-rose-500 underline"
              >
                <LogOut className="w-3 h-3" /> Sign Out
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={refreshPortfolio}
            disabled={loading}
            className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-navy-800 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium border border-slate-200 dark:border-slate-700 flex items-center gap-1.5 transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={() => setPreviewOpen(true)}
            className="px-3.5 py-2 rounded-xl bg-indigo-600/10 hover:bg-indigo-600/20 text-indigo-700 dark:text-indigo-300 text-xs font-semibold border border-indigo-500/25 flex items-center gap-1.5 transition"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Preview Portfolio</span>
          </button>

          <a
            href="https://waleedahmed-portfolio.netlify.app"
            target="_blank"
            rel="noreferrer"
            className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold flex items-center gap-1.5 shadow-md shadow-blue-600/25 transition"
          >
            <span>Open Live Site</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>

      {/* Status Notices */}
      {notice && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-medium flex items-center justify-between gap-2 ${
            notice.type === 'error'
              ? 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
              : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
          }`}
        >
          <div className="flex items-center gap-2">
            {notice.type === 'error' ? <AlertCircle className="w-4 h-4 shrink-0" /> : <CheckCircle2 className="w-4 h-4 shrink-0" />}
            <span>{notice.text}</span>
          </div>
          <button type="button" onClick={clearNotice} className="underline text-[11px]">
            Dismiss
          </button>
        </div>
      )}

      {error && !notice && (
        <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Pending Server Cleanup Queue Banner */}
      {!cmsAuthRequired && cleanupQueue && cleanupQueue.length > 0 && (
        <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-200 text-xs flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Trash className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span>
              <strong>{cleanupQueue.length}</strong> dereferenced asset(s) queued for automated server-side cleanup.
            </span>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={runServerCleanup}
            className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold transition disabled:opacity-50"
          >
            Run Cleanup Now
          </button>
        </div>
      )}

      {/* Section Tabs */}
      {!cmsAuthRequired && (
        <div className="flex flex-wrap gap-2">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 border transition cursor-pointer ${
                  active
                    ? 'bg-blue-600 text-white border-blue-600 shadow-md shadow-blue-600/25'
                    : 'bg-white dark:bg-navy-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Active Tab Editor */}
      {loading ? (
        <div className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center text-xs text-slate-500 dark:text-slate-400">
          Loading portfolio records...
        </div>
      ) : cmsAuthRequired ? (
        <div className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 max-w-lg mx-auto shadow-sm space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-600/10 dark:bg-blue-600/20 text-blue-600 dark:text-vault-accent flex items-center justify-center border border-blue-500/25 shrink-0">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Sign In to DEV Portfolio CMS
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Your Private Vault remains on Production. Authenticate directly against DEV CMS ({cmsTargetUrl || 'DEV Supabase'}) as the owner to manage portfolio content.
              </p>
            </div>
          </div>

          {cmsAuthError && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{cmsAuthError}</span>
            </div>
          )}

          <form onSubmit={handleCmsLogin} className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                DEV Owner Email
              </label>
              <input
                type="email"
                required
                value={cmsEmail}
                onChange={(e) => setCmsEmail(e.target.value)}
                placeholder="wa006514@gmail.com"
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                DEV Portfolio CMS Password
              </label>
              <input
                type="password"
                required
                value={cmsPassword}
                onChange={(e) => setCmsPassword(e.target.value)}
                placeholder="Enter DEV Supabase owner password"
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
              />
            </div>

            <button
              type="submit"
              disabled={cmsAuthLoading}
              className="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold flex items-center justify-center gap-2 shadow-md shadow-blue-600/25 transition disabled:opacity-50"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>{cmsAuthLoading ? 'Connecting DEV CMS...' : 'Connect DEV Portfolio CMS'}</span>
            </button>
          </form>
        </div>
      ) : activeTab === 'profile' ? (
        <ProfileEditor />
      ) : (
        <CrudSectionManager section={activeTab} />
      )}

      <PortfolioPreviewModal isOpen={previewOpen} onClose={() => setPreviewOpen(false)} />
    </div>
  );
}
