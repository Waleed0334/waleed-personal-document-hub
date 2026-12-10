import React from 'react';
import { SlidersHorizontal, AlertCircle, Lock } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { usePortfolio } from '../context/PortfolioContext';
import { HeroSection } from '../components/portfolio/HeroSection';
import { AboutSection } from '../components/portfolio/AboutSection';
import { SkillsSection } from '../components/portfolio/SkillsSection';
import { ProjectsSection } from '../components/portfolio/ProjectsSection';
import { CertificatesSection } from '../components/portfolio/CertificatesSection';
import { ContactSection } from '../components/portfolio/ContactSection';

export function PortfolioView({ onOpenCms }) {
  const { isOwner, isDemoMode } = useAuth();
  const { cmsAuthRequired, error } = usePortfolio();

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      {isOwner && (
        <div className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 shadow-sm">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              About Me (Portfolio Showcase)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Read-only preview. Manage profile, certificates, projects, skills, education, experience, and achievements in the CMS editor.
            </p>
          </div>
          {onOpenCms && (
            <button
              type="button"
              onClick={onOpenCms}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold flex items-center gap-1.5 shadow-md shadow-blue-600/25 transition cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Open Portfolio Management</span>
            </button>
          )}
        </div>
      )}

      {!isDemoMode && cmsAuthRequired && (
        <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-200 text-xs flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 shrink-0" />
            <span>Sign in to DEV Portfolio CMS in Portfolio Management to load live CMS records.</span>
          </div>
          {onOpenCms && (
            <button
              type="button"
              onClick={onOpenCms}
              className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold transition cursor-pointer"
            >
              Connect DEV CMS
            </button>
          )}
        </div>
      )}

      {!isDemoMode && error && (
        <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Hero Header with Profile and CV download */}
      <HeroSection />

      {/* About & Education History */}
      <AboutSection />

      {/* Skills Matrix */}
      <SkillsSection />

      {/* Projects Showcase */}
      <ProjectsSection />

      {/* Honors & Certificates */}
      <CertificatesSection />

      {/* Contact Channels */}
      <ContactSection />
    </div>
  );
}
