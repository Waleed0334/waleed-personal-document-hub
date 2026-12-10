import React, { useState, useEffect } from 'react';
import { Eye, X, Globe, FileText, ExternalLink, Lock } from 'lucide-react';
import { usePortfolio } from '../../context/PortfolioContext';

export function PortfolioPreviewModal({ isOpen, onClose }) {
  const {
    profile,
    certificates,
    projects,
    skills,
    education,
    experience,
    achievements,
    resolveMediaPreviewUrl,
  } = usePortfolio();

  const [includeDrafts, setIncludeDrafts] = useState(true);
  const [resolvedUrls, setResolvedUrls] = useState({});

  const filterList = (items) =>
    (items || []).filter((item) => includeDrafts || item.status === 'published');

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;

    async function resolveAll() {
      const next = {};
      if (profile) {
        next.profileImage = await resolveMediaPreviewUrl(profile, 'image').catch(() => '');
        next.profileResume = await resolveMediaPreviewUrl(profile, 'resume').catch(() => '');
      }
      for (const c of certificates || []) {
        next[`cert_img_${c.id}`] = await resolveMediaPreviewUrl(c, 'image').catch(() => '');
        next[`cert_doc_${c.id}`] = await resolveMediaPreviewUrl(c, 'document').catch(() => '');
      }
      for (const p of projects || []) {
        next[`proj_thumb_${p.id}`] = await resolveMediaPreviewUrl(p, 'thumbnail').catch(() => '');
      }
      for (const a of achievements || []) {
        next[`ach_img_${a.id}`] = await resolveMediaPreviewUrl(a, 'image').catch(() => '');
      }
      if (!cancelled) setResolvedUrls(next);
    }

    resolveAll();
    return () => {
      cancelled = true;
    };
  }, [isOpen, profile, certificates, projects, achievements, resolveMediaPreviewUrl]);

  if (!isOpen) return null;

  const visibleProfile = profile && (includeDrafts || profile.status === 'published') ? profile : null;
  const visibleCerts = filterList(certificates);
  const visibleProjects = filterList(projects);
  const visibleSkills = filterList(skills);
  const visibleEducation = filterList(education);
  const visibleExperience = filterList(experience);
  const visibleAchievements = filterList(achievements);

  const groupedSkills = visibleSkills.reduce((acc, s) => {
    const key = s.category || 'Other';
    acc[key] = acc[key] || [];
    acc[key].push(s);
    return acc;
  }, {});

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/80 backdrop-blur-sm">
      <div className="w-full max-w-5xl max-h-[92vh] bg-white dark:bg-navy-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <Eye className="w-5 h-5 text-blue-600 dark:text-vault-accent" />
            <div>
              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                Portfolio Live Preview
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Inspect how your public portfolio looks before or after publishing
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-xl bg-slate-100 dark:bg-navy-950 p-1 border border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setIncludeDrafts(false)}
                className={`px-3 py-1 rounded-lg text-xs font-medium flex items-center gap-1 transition ${
                  !includeDrafts
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Globe className="w-3 h-3" /> Published Only
              </button>
              <button
                type="button"
                onClick={() => setIncludeDrafts(true)}
                className={`px-3 py-1 rounded-lg text-xs font-medium flex items-center gap-1 transition ${
                  includeDrafts
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Lock className="w-3 h-3" /> Including Drafts
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition"
              aria-label="Close preview"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Preview Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6 bg-slate-50 dark:bg-[#070b14]">
          {!visibleProfile ? (
            <div className="p-6 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-200 text-xs">
              Profile is currently unpublished (Draft). Switch to "Including Drafts" or publish your Profile &amp; About section to make it visible to visitors.
            </div>
          ) : (
            <>
              <div className="rounded-2xl p-6 text-center text-white bg-gradient-to-br from-amber-500 via-orange-500 to-cyan-500 shadow-lg">
                {resolvedUrls.profileImage && (
                  <img
                    src={resolvedUrls.profileImage}
                    alt={visibleProfile.full_name}
                    className="w-24 h-24 rounded-full object-cover border-4 border-white mx-auto mb-3 shadow-md"
                  />
                )}
                <div className="flex items-center justify-center gap-2 mb-1">
                  <h2 className="text-xl font-bold">{visibleProfile.brand_name}</h2>
                  {visibleProfile.status === 'draft' && (
                    <span className="px-2 py-0.5 rounded-full bg-black/50 text-amber-200 text-[10px] font-semibold">
                      DRAFT
                    </span>
                  )}
                </div>
                <p className="text-xs sm:text-sm max-w-xl mx-auto opacity-95">{visibleProfile.headline}</p>
                {resolvedUrls.profileResume && (
                  <a
                    href={resolvedUrls.profileResume}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 mt-3 px-4 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-white hover:text-slate-900 transition"
                  >
                    <FileText className="w-3.5 h-3.5" /> View CV / Resume
                  </a>
                )}
              </div>

              <div className="rounded-2xl p-5 bg-amber-500/90 text-slate-900 shadow-sm">
                <h4 className="font-bold text-base mb-1.5">{visibleProfile.about_title || 'About Me'}</h4>
                <p className="text-xs sm:text-sm leading-relaxed">{visibleProfile.bio}</p>
              </div>
            </>
          )}

          {/* Skills */}
          <div className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
            <h4 className="text-sm font-bold text-slate-900 dark:text-white">
              Skills ({visibleSkills.length})
            </h4>
            {Object.keys(groupedSkills).length === 0 ? (
              <p className="text-xs text-slate-500">No skills visible in this mode.</p>
            ) : (
              Object.entries(groupedSkills).map(([cat, list]) => (
                <div key={cat} className="space-y-1.5">
                  <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">{cat}</span>
                  <div className="flex flex-wrap gap-2">
                    {list.map((s) => (
                      <span
                        key={s.id}
                        className="px-3 py-1 rounded-full bg-amber-500 text-white text-xs font-medium inline-flex items-center gap-1.5"
                      >
                        <span>{s.name}</span>
                        {s.status === 'draft' && (
                          <span className="text-[9px] bg-black/30 px-1.5 rounded">DRAFT</span>
                        )}
                      </span>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Certificates */}
          <div className="space-y-2.5">
            <h4 className="text-sm font-bold text-slate-900 dark:text-white">
              Certificates ({visibleCerts.length})
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {visibleCerts.map((c) => (
                <div key={c.id} className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col">
                  {resolvedUrls[`cert_img_${c.id}`] && (
                    <img src={resolvedUrls[`cert_img_${c.id}`]} alt={c.title} className="h-32 w-full object-cover" />
                  )}
                  <div className="p-3 flex-1 flex flex-col">
                    <div className="flex items-start justify-between gap-2">
                      <h5 className="text-xs font-bold text-slate-900 dark:text-white">{c.title}</h5>
                      {c.status === 'draft' && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-600 dark:text-amber-300 text-[9px] font-bold">
                          DRAFT
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{c.issuer}</p>
                    {resolvedUrls[`cert_doc_${c.id}`] && (
                      <a
                        href={resolvedUrls[`cert_doc_${c.id}`]}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-2 inline-flex items-center gap-1 text-[11px] text-amber-600 dark:text-amber-400 font-semibold hover:underline"
                      >
                        View Certificate <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Projects */}
          <div className="space-y-2.5">
            <h4 className="text-sm font-bold text-slate-900 dark:text-white">
              Projects ({visibleProjects.length})
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {visibleProjects.map((p) => (
                <div key={p.id} className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col">
                  {resolvedUrls[`proj_thumb_${p.id}`] && (
                    <img src={resolvedUrls[`proj_thumb_${p.id}`]} alt={p.title} className="h-32 w-full object-cover" />
                  )}
                  <div className="p-3 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <h5 className="text-xs font-bold text-slate-900 dark:text-white">{p.title}</h5>
                      {p.status === 'draft' && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-600 dark:text-amber-300 text-[9px] font-bold">
                          DRAFT
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">{p.description}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Education */}
          <div className="space-y-2.5">
            <h4 className="text-sm font-bold text-slate-900 dark:text-white">
              Education ({visibleEducation.length})
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {visibleEducation.map((e) => (
                <div key={e.id} className="bg-slate-900 text-white rounded-xl p-4 border border-amber-500/40">
                  <div className="flex justify-between items-center mb-1">
                    <span className="text-xs font-bold text-amber-400">{e.date_range}</span>
                    {e.status === 'draft' && <span className="text-[9px] bg-amber-500/20 text-amber-300 px-1.5 rounded">DRAFT</span>}
                  </div>
                  <p className="text-xs font-bold">{e.degree}</p>
                  <p className="text-[11px] italic text-slate-300">{e.institution}</p>
                  {e.grade_cgpa && <p className="text-[11px] text-slate-400 mt-1">{e.grade_cgpa}</p>}
                </div>
              ))}
            </div>
          </div>

          {/* Conditional Experience & Achievements */}
          {visibleExperience.length > 0 && (
            <div className="space-y-2.5">
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                Experience ({visibleExperience.length}) — Shown on Public Site
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {visibleExperience.map((ex) => (
                  <div key={ex.id} className="bg-slate-900 text-white rounded-xl p-4 border border-amber-500/40">
                    <div className="flex justify-between items-center">
                      <span className="text-xs font-bold text-amber-400">{ex.date_range}</span>
                      {ex.status === 'draft' && <span className="text-[9px] bg-amber-500/20 text-amber-300 px-1.5 rounded">DRAFT</span>}
                    </div>
                    <p className="text-xs font-bold mt-1">{ex.role} — {ex.company}</p>
                    {ex.description && <p className="text-[11px] text-slate-300 mt-1">{ex.description}</p>}
                  </div>
                ))}
              </div>
            </div>
          )}

          {visibleAchievements.length > 0 && (
            <div className="space-y-2.5">
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                Achievements ({visibleAchievements.length}) — Shown on Public Site
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {visibleAchievements.map((a) => (
                  <div key={a.id} className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden p-3">
                    {resolvedUrls[`ach_img_${a.id}`] && (
                      <img src={resolvedUrls[`ach_img_${a.id}`]} alt={a.title} className="h-28 w-full object-cover rounded-lg mb-2" />
                    )}
                    <div className="flex justify-between items-start gap-2">
                      <p className="text-xs font-bold text-slate-900 dark:text-white">{a.title}</p>
                      {a.status === 'draft' && <span className="text-[9px] bg-amber-500/20 text-amber-500 px-1.5 rounded">DRAFT</span>}
                    </div>
                    {a.description && <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">{a.description}</p>}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
