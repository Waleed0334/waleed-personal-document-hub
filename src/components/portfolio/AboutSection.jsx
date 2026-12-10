import React from 'react';
import { User, GraduationCap } from 'lucide-react';
import { usePortfolio } from '../../context/PortfolioContext';

export function AboutSection() {
  const { profile, education } = usePortfolio();

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-8 shadow-sm transition-colors duration-200">
        <div className="flex items-center gap-2.5 text-xs font-semibold text-blue-600 dark:text-vault-accent uppercase tracking-wider mb-3">
          <User className="w-4 h-4" />
          <span>Professional Background</span>
        </div>
        <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white mb-3">
          {profile?.about_title || 'About Me'}
        </h2>
        <div className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed space-y-3 max-w-4xl">
          <p>{profile?.bio}</p>
        </div>
      </div>

      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <GraduationCap className="w-5 h-5 text-blue-600 dark:text-vault-accent" />
            <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">Education History</h3>
          </div>
          <span className="text-xs text-slate-500">Academic Credentials ({(education || []).length})</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {(education || []).map((item) => (
            <div
              key={item.id}
              className="bg-white dark:bg-navy-900/90 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-col justify-between hover:border-slate-300 dark:hover:border-slate-700 shadow-sm transition"
            >
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-mono font-medium text-slate-500 dark:text-slate-400">
                    {item.date_range}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                      item.status === 'published'
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                        : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30'
                    }`}
                  >
                    {item.status === 'published' ? 'Published' : 'Draft'}
                  </span>
                </div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-white mb-1">{item.degree}</h4>
                <p className="text-xs font-semibold text-blue-600 dark:text-vault-accent mb-2">
                  {item.institution}
                </p>
                {item.grade_cgpa && (
                  <div className="inline-block px-2.5 py-1 bg-slate-100 dark:bg-navy-950 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400 mb-2">
                    {item.grade_cgpa}
                  </div>
                )}
                {item.description && (
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">{item.description}</p>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
