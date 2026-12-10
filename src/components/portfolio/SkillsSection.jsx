import React from 'react';
import { Code, Terminal, Cpu, Database } from 'lucide-react';
import { usePortfolio } from '../../context/PortfolioContext';

const CATEGORY_STYLE_MAP = {
  'Front-End': { icon: Code, color: 'text-sky-600 dark:text-sky-400 bg-sky-500/10 border-sky-500/20' },
  Programming: { icon: Terminal, color: 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/20' },
  'Mathematics & Data': { icon: Database, color: 'text-purple-600 dark:text-purple-400 bg-purple-500/10 border-purple-500/20' },
};

export function SkillsSection() {
  const { skills } = usePortfolio();

  const grouped = (skills || []).reduce((acc, s) => {
    const cat = s.category || 'Other Skills';
    acc[cat] = acc[cat] || [];
    acc[cat].push(s);
    return acc;
  }, {});

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Terminal className="w-5 h-5 text-blue-600 dark:text-vault-accent" />
          <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">Technical Skills &amp; Stack</h3>
        </div>
        <span className="text-xs text-slate-500">{(skills || []).length} Skills</span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {Object.entries(grouped).map(([categoryName, list]) => {
          const style = CATEGORY_STYLE_MAP[categoryName] || {
            icon: Cpu,
            color: 'text-amber-600 dark:text-amber-400 bg-amber-500/10 border-amber-500/20',
          };
          const Icon = style.icon;
          return (
            <div
              key={categoryName}
              className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 hover:border-slate-300 dark:hover:border-slate-700 shadow-sm transition"
            >
              <div className="flex items-center gap-2.5 mb-3.5">
                <div className={`p-2 rounded-xl border ${style.color}`}>
                  <Icon className="w-4 h-4" />
                </div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-white">{categoryName}</h4>
              </div>

              <div className="flex flex-wrap gap-2">
                {list.map((skill) => (
                  <span
                    key={skill.id}
                    className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-navy-950 dark:hover:bg-navy-900 border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition"
                  >
                    {skill.name}
                    {skill.status === 'draft' && ' (Draft)'}
                  </span>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
