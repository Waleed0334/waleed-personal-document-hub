import React, { useState, useEffect } from 'react';
import {
  Plus,
  Edit3,
  Trash2,
  ArrowUp,
  ArrowDown,
  Globe,
  EyeOff,
  Save,
  X,
  Upload,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
} from 'lucide-react';
import { usePortfolio } from '../../context/PortfolioContext';
import { DeletePortfolioItemModal } from './DeletePortfolioItemModal';

const SECTION_SCHEMAS = {
  certificates: {
    singular: 'Certificate',
    fields: [
      { key: 'title', label: 'Certificate Title', type: 'text', required: true, placeholder: 'e.g., Competitive Programming' },
      { key: 'issuer', label: 'Issuer / Organization', type: 'text', required: true, placeholder: "e.g., ACM Coder's Cup" },
      { key: 'issue_date', label: 'Issue Date', type: 'text', placeholder: 'e.g., March 2026' },
      { key: 'credential_id', label: 'Credential ID', type: 'text', placeholder: 'Optional credential ID' },
      { key: 'credential_url', label: 'Credential Verification URL', type: 'text', placeholder: 'https://...' },
      { key: 'description', label: 'Description', type: 'textarea', placeholder: 'Brief summary of achievement' },
    ],
    uploads: [
      { slot: 'image', urlField: 'image_url', label: 'Certificate Preview Image', accept: 'image/jpeg,image/png,image/webp', pathCols: ['public_image_path', 'draft_image_path', 'image_url'] },
      { slot: 'document', urlField: 'document_url', label: 'Certificate PDF / Document', accept: 'application/pdf,image/jpeg,image/png,image/webp', pathCols: ['public_document_path', 'draft_document_path', 'document_url'] },
    ],
    urlFallbacks: [
      { key: 'image_url', slot: 'image', label: 'Or Image URL (optional)' },
      { key: 'document_url', slot: 'document', label: 'Or Document URL (optional)' },
    ],
    getTitle: (i) => i.title,
    getSubtitle: (i) => [i.issuer, i.issue_date].filter(Boolean).join(' • '),
  },
  projects: {
    singular: 'Project',
    fields: [
      { key: 'title', label: 'Project Title', type: 'text', required: true, placeholder: 'e.g., Smart Traffic Simulator' },
      { key: 'description', label: 'Description', type: 'textarea', required: true, placeholder: 'What this project does...' },
      { key: 'technologies', label: 'Technologies (comma-separated)', type: 'tags', placeholder: 'React, Tailwind, Supabase' },
      { key: 'github_url', label: 'GitHub Repository URL', type: 'text', placeholder: 'https://github.com/...' },
      { key: 'live_url', label: 'Live Demo URL', type: 'text', placeholder: 'https://...' },
    ],
    uploads: [
      { slot: 'thumbnail', urlField: 'thumbnail_url', label: 'Project Thumbnail Image', accept: 'image/jpeg,image/png,image/webp', pathCols: ['public_thumbnail_path', 'draft_thumbnail_path', 'thumbnail_url'] },
    ],
    urlFallbacks: [{ key: 'thumbnail_url', slot: 'thumbnail', label: 'Or External Thumbnail URL (optional)' }],
    getTitle: (i) => i.title,
    getSubtitle: (i) => (Array.isArray(i.technologies) && i.technologies.length ? i.technologies.join(', ') : i.description),
  },
  skills: {
    singular: 'Skill',
    fields: [
      { key: 'name', label: 'Skill Name', type: 'text', required: true, placeholder: 'e.g., Python' },
      {
        key: 'category',
        label: 'Category',
        type: 'text',
        required: true,
        placeholder: 'e.g., Front-End, Programming, Mathematics & Data, Other Skills',
        presets: ['Front-End', 'Programming', 'Mathematics & Data', 'Other Skills'],
      },
      { key: 'proficiency', label: 'Proficiency (optional)', type: 'text', placeholder: 'e.g., Advanced / 90%' },
    ],
    uploads: [],
    urlFallbacks: [],
    getTitle: (i) => i.name,
    getSubtitle: (i) => [i.category, i.proficiency].filter(Boolean).join(' • '),
  },
  education: {
    singular: 'Education Entry',
    fields: [
      { key: 'institution', label: 'Institution', type: 'text', required: true, placeholder: 'e.g., FAST NUCES' },
      { key: 'degree', label: 'Degree / Level', type: 'text', required: true, placeholder: 'e.g., UNDER GRADUATE' },
      { key: 'field', label: 'Field of Study', type: 'text', placeholder: 'e.g., BS Data Science' },
      { key: 'date_range', label: 'Dates / Period', type: 'text', required: true, placeholder: 'e.g., 2025-2029' },
      { key: 'grade_cgpa', label: 'Grade / CGPA', type: 'text', placeholder: 'e.g., CGPA: 3.12' },
      { key: 'description', label: 'Description', type: 'textarea', placeholder: 'Coursework or honors...' },
    ],
    uploads: [],
    urlFallbacks: [],
    getTitle: (i) => `${i.degree} — ${i.institution}`,
    getSubtitle: (i) => [i.date_range, i.field, i.grade_cgpa].filter(Boolean).join(' • '),
  },
  experience: {
    singular: 'Experience Entry',
    fields: [
      { key: 'company', label: 'Company / Organization', type: 'text', required: true, placeholder: 'e.g., Tech Corp' },
      { key: 'role', label: 'Role / Title', type: 'text', required: true, placeholder: 'e.g., Front-End Intern' },
      { key: 'date_range', label: 'Dates / Duration', type: 'text', required: true, placeholder: 'e.g., Jun 2026 – Aug 2026' },
      { key: 'location', label: 'Location', type: 'text', placeholder: 'e.g., Karachi / Remote' },
      { key: 'description', label: 'Summary', type: 'textarea', placeholder: 'Overview of work...' },
      { key: 'responsibilities', label: 'Responsibilities (one per line)', type: 'lines', placeholder: 'Built responsive UI\nOptimized API queries' },
    ],
    uploads: [],
    urlFallbacks: [],
    getTitle: (i) => `${i.role} — ${i.company}`,
    getSubtitle: (i) => [i.date_range, i.location].filter(Boolean).join(' • '),
  },
  achievements: {
    singular: 'Achievement',
    fields: [
      { key: 'title', label: 'Achievement Title', type: 'text', required: true, placeholder: 'e.g., Hackathon Winner' },
      { key: 'achievement_date', label: 'Date', type: 'text', placeholder: 'e.g., November 2026' },
      { key: 'link_url', label: 'Related Link / Proof URL', type: 'text', placeholder: 'https://...' },
      { key: 'description', label: 'Description', type: 'textarea', placeholder: 'Details about this milestone...' },
    ],
    uploads: [
      { slot: 'image', urlField: 'image_url', label: 'Achievement Image (optional)', accept: 'image/jpeg,image/png,image/webp', pathCols: ['public_image_path', 'draft_image_path', 'image_url'] },
    ],
    urlFallbacks: [{ key: 'image_url', slot: 'image', label: 'Or External Image URL (optional)' }],
    getTitle: (i) => i.title,
    getSubtitle: (i) => [i.achievement_date, i.description].filter(Boolean).join(' • '),
  },
};

export function CrudSectionManager({ section }) {
  const schema = SECTION_SCHEMAS[section];
  const context = usePortfolio();
  const items = context[section] || [];
  const { saving, saveItem, togglePublishStatus, removeItem, moveItem, resolveMediaPreviewUrl } = context;

  const [editingItem, setEditingItem] = useState(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [formValues, setFormValues] = useState({});
  const [files, setFiles] = useState({});
  const [clearSlots, setClearSlots] = useState([]);
  const [deletingItem, setDeletingItem] = useState(null);
  const [previews, setPreviews] = useState({});
  const [validationError, setValidationError] = useState('');

  useEffect(() => {
    setIsFormOpen(false);
    setEditingItem(null);
    setFormValues({});
    setFiles({});
    setClearSlots([]);
    setValidationError('');
  }, [section]);

  // Resolve previews for ALL upload slots (images, thumbnails, and PDFs)
  useEffect(() => {
    let cancelled = false;
    if (schema.uploads.length === 0) {
      setPreviews({});
      return;
    }

    async function loadPreviews() {
      const map = {};
      for (const item of items) {
        map[item.id] = {};
        for (const u of schema.uploads) {
          const url = await resolveMediaPreviewUrl(item, u.slot).catch(() => '');
          if (url) map[item.id][u.slot] = url;
        }
      }
      if (!cancelled) setPreviews(map);
    }

    loadPreviews();
    return () => {
      cancelled = true;
    };
  }, [items, schema.uploads, resolveMediaPreviewUrl]);

  const openCreateForm = () => {
    const initial = {};
    for (const f of schema.fields) {
      initial[f.key] = '';
    }
    for (const u of schema.urlFallbacks) {
      initial[u.key] = '';
    }
    setEditingItem(null);
    setFormValues(initial);
    setFiles({});
    setClearSlots([]);
    setValidationError('');
    setIsFormOpen(true);
  };

  const openEditForm = (item) => {
    const initial = {};
    for (const f of schema.fields) {
      const val = item[f.key];
      if (f.type === 'tags') {
        initial[f.key] = Array.isArray(val) ? val.join(', ') : val || '';
      } else if (f.type === 'lines') {
        initial[f.key] = Array.isArray(val) ? val.join('\n') : val || '';
      } else {
        initial[f.key] = val || '';
      }
    }
    for (const u of schema.urlFallbacks) {
      initial[u.key] = item[u.key] || '';
    }
    setEditingItem(item);
    setFormValues(initial);
    setFiles({});
    setClearSlots([]);
    setValidationError('');
    setIsFormOpen(true);
  };

  const toggleClearSlot = (slot) => {
    const uploadCfg = schema.uploads.find((u) => u.slot === slot);
    const willClear = !clearSlots.includes(slot);
    setClearSlots((prev) =>
      willClear ? [...prev, slot] : prev.filter((s) => s !== slot)
    );
    setFiles((prev) => ({ ...prev, [slot]: null }));
    if (uploadCfg?.urlField) {
      setFormValues((prev) => ({
        ...prev,
        [uploadCfg.urlField]: willClear ? '' : (editingItem?.[uploadCfg.urlField] || ''),
      }));
    }
  };

  const handleSave = async (targetStatus) => {
    setValidationError('');
    for (const f of schema.fields) {
      if (f.required && !String(formValues[f.key] || '').trim()) {
        setValidationError(`${f.label} is required.`);
        return;
      }
    }

    const payload = {
      display_order: editingItem?.display_order ?? items.length + 1,
    };

    for (const f of schema.fields) {
      const raw = formValues[f.key];
      if (f.type === 'tags') {
        payload[f.key] = String(raw || '')
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean);
      } else if (f.type === 'lines') {
        payload[f.key] = String(raw || '')
          .split('\n')
          .map((t) => t.trim())
          .filter(Boolean);
      } else {
        payload[f.key] = String(raw || '').trim() || null;
      }
    }

    for (const u of schema.urlFallbacks) {
      payload[u.key] = String(formValues[u.key] || '').trim() || null;
    }

    try {
      await saveItem({
        section,
        existingItem: editingItem,
        values: payload,
        files,
        clearSlots,
        targetStatus,
      });
      setIsFormOpen(false);
      setEditingItem(null);
      setFiles({});
      setClearSlots([]);
    } catch {
      // Error surfaced via PortfolioContext notice banner; keep form open for user correction
    }
  };

  const handleTogglePublish = async (item) => {
    try {
      await togglePublishStatus({ section, item });
    } catch {
      // Error surfaced via PortfolioContext notice banner
    }
  };

  const primaryImageSlot = schema.uploads.find((u) => u.slot === 'image' || u.slot === 'thumbnail')?.slot;

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 shadow-sm">
        <div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            Manage {schema.singular}s ({items.length})
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Published: {items.filter((i) => i.status === 'published').length} • Drafts:{' '}
            {items.filter((i) => i.status !== 'published').length}
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateForm}
          className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold flex items-center gap-1.5 shadow-md shadow-blue-600/25 transition"
        >
          <Plus className="w-4 h-4" /> Add {schema.singular}
        </button>
      </div>

      {isFormOpen && (
        <div className="bg-white dark:bg-navy-900 border-2 border-blue-500/40 rounded-2xl p-4 sm:p-6 space-y-4 shadow-lg">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
            <h4 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
              {editingItem ? `Edit ${schema.singular}` : `New ${schema.singular}`}
            </h4>
            <button
              type="button"
              onClick={() => setIsFormOpen(false)}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {validationError && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs font-medium">
              {validationError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {schema.fields.map((f) => {
              const isWide = f.type === 'textarea' || f.type === 'lines';
              return (
                <div key={f.key} className={isWide ? 'sm:col-span-2' : ''}>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    {f.label} {f.required && <span className="text-rose-500">*</span>}
                  </label>
                  {f.presets && (
                    <div className="flex flex-wrap gap-1.5 mb-2">
                      {f.presets.map((p) => (
                        <button
                          key={p}
                          type="button"
                          onClick={() => setFormValues((prev) => ({ ...prev, [f.key]: p }))}
                          className={`px-2 py-0.5 rounded-lg text-[11px] border transition ${
                            formValues[f.key] === p
                              ? 'bg-blue-600 text-white border-blue-600'
                              : 'bg-slate-100 dark:bg-navy-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800'
                          }`}
                        >
                          {p}
                        </button>
                      ))}
                    </div>
                  )}
                  {isWide ? (
                    <textarea
                      rows={3}
                      value={formValues[f.key] || ''}
                      placeholder={f.placeholder}
                      onChange={(e) => setFormValues((prev) => ({ ...prev, [f.key]: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                    />
                  ) : (
                    <input
                      type="text"
                      value={formValues[f.key] || ''}
                      placeholder={f.placeholder}
                      onChange={(e) => setFormValues((prev) => ({ ...prev, [f.key]: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                    />
                  )}
                </div>
              );
            })}

            {schema.uploads.map((u) => {
              const isCleared = clearSlots.includes(u.slot);
              const hasExisting = editingItem && u.pathCols.some((c) => !!editingItem[c]);
              const currentPreviewUrl = editingItem ? previews[editingItem.id]?.[u.slot] : '';
              return (
                <div key={u.slot} className="p-3 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 space-y-2">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {u.label}
                  </label>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-navy-900 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-blue-500 cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      <span className="truncate max-w-[180px]">
                        {isCleared ? 'Cleared (pick to replace)' : files[u.slot] ? files[u.slot].name : 'Choose File'}
                      </span>
                      <input
                        type="file"
                        accept={u.accept}
                        className="hidden"
                        onChange={(e) => {
                          const picked = e.target.files?.[0] || null;
                          setFiles((prev) => ({ ...prev, [u.slot]: picked }));
                          if (picked) setClearSlots((prev) => prev.filter((s) => s !== u.slot));
                        }}
                      />
                    </label>
                    <div className="flex items-center gap-2">
                      {!isCleared && currentPreviewUrl && (
                        <a
                          href={currentPreviewUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[11px] text-blue-600 dark:text-vault-accent hover:underline inline-flex items-center gap-1"
                        >
                          <FileText className="w-3 h-3" /> Preview Current
                        </a>
                      )}
                      {(files[u.slot] || hasExisting) && (
                        <button
                          type="button"
                          onClick={() =>
                            files[u.slot]
                              ? setFiles((prev) => ({ ...prev, [u.slot]: null }))
                              : toggleClearSlot(u.slot)
                          }
                          className="text-[11px] text-rose-500 hover:underline"
                        >
                          {files[u.slot] ? 'Cancel Pick' : isCleared ? 'Undo Clear' : 'Clear Existing'}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}

            {schema.urlFallbacks.map((u) => (
              <div key={u.key}>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {u.label}
                </label>
                <input
                  type="text"
                  value={formValues[u.key] || ''}
                  placeholder="https://... or filename"
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setFormValues((prev) => ({ ...prev, [u.key]: nextVal }));
                    if (nextVal.trim() && u.slot) {
                      setClearSlots((prev) => prev.filter((s) => s !== u.slot));
                    }
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                />
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              disabled={saving}
              onClick={() => setIsFormOpen(false)}
              className="px-3.5 py-2 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSave('draft')}
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-navy-800 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-semibold border border-slate-200 dark:border-slate-700 flex items-center gap-1.5 disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" /> Save Draft
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSave('published')}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold flex items-center gap-1.5 shadow-md shadow-blue-600/25 disabled:opacity-50"
            >
              <Globe className="w-3.5 h-3.5" /> {saving ? 'Saving...' : 'Save & Publish'}
            </button>
          </div>
        </div>
      )}

      {items.length === 0 ? (
        <div className="bg-white dark:bg-navy-900 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-8 text-center">
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
            No {schema.singular.toLowerCase()} items yet.
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Click "Add {schema.singular}" to create a draft or publish your first entry.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((item, idx) => {
            const isPublished = item.status === 'published';
            const itemPreviews = previews[item.id] || {};
            const thumbUrl = primaryImageSlot ? itemPreviews[primaryImageSlot] : '';
            const docUrl = itemPreviews.document;
            return (
              <div
                key={item.id}
                className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm hover:border-slate-300 dark:hover:border-slate-700 transition"
              >
                <div className="flex items-center gap-3 min-w-0">
                  {thumbUrl && (
                    <img
                      src={thumbUrl}
                      alt={schema.getTitle(item)}
                      className="w-12 h-12 rounded-xl object-cover border border-slate-200 dark:border-slate-800 shrink-0"
                    />
                  )}
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                        {schema.getTitle(item)}
                      </h4>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border inline-flex items-center gap-1 ${
                          isPublished
                            ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                            : 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30'
                        }`}
                      >
                        {isPublished ? <CheckCircle2 className="w-2.5 h-2.5" /> : <Clock className="w-2.5 h-2.5" />}
                        {isPublished ? 'Published' : 'Draft'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {schema.getSubtitle(item)}
                    </p>
                    <div className="flex flex-wrap items-center gap-3 mt-1">
                      {docUrl && (
                        <a
                          href={docUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400 hover:underline font-medium"
                        >
                          <FileText className="w-3 h-3" /> View PDF / Document
                        </a>
                      )}
                      {(item.credential_url || item.github_url || item.live_url || item.link_url) && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-blue-600 dark:text-vault-accent truncate">
                          <ExternalLink className="w-3 h-3" />
                          {item.live_url || item.github_url || item.credential_url || item.link_url}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={saving || idx === 0}
                    onClick={() => moveItem({ section, itemId: item.id, direction: 'up' })}
                    className="p-2 rounded-xl bg-slate-100 dark:bg-navy-950 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:bg-slate-200 dark:hover:bg-navy-800 disabled:opacity-40"
                    title="Move Up"
                    aria-label="Move Up"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={saving || idx === items.length - 1}
                    onClick={() => moveItem({ section, itemId: item.id, direction: 'down' })}
                    className="p-2 rounded-xl bg-slate-100 dark:bg-navy-950 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:bg-slate-200 dark:hover:bg-navy-800 disabled:opacity-40"
                    title="Move Down"
                    aria-label="Move Down"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleTogglePublish(item)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold border flex items-center gap-1 transition disabled:opacity-50 ${
                      isPublished
                        ? 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30 hover:bg-amber-500/20'
                        : 'bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-500'
                    }`}
                  >
                    {isPublished ? (
                      <>
                        <EyeOff className="w-3.5 h-3.5" /> Unpublish
                      </>
                    ) : (
                      <>
                        <Globe className="w-3.5 h-3.5" /> Publish
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => openEditForm(item)}
                    className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-navy-800 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium border border-slate-200 dark:border-slate-700 flex items-center gap-1"
                  >
                    <Edit3 className="w-3.5 h-3.5" /> Edit
                  </button>

                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => setDeletingItem(item)}
                    className="p-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 border border-rose-500/25 transition"
                    title="Delete"
                    aria-label="Delete"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <DeletePortfolioItemModal
        isOpen={!!deletingItem}
        item={deletingItem}
        sectionLabel={schema.singular}
        onConfirm={(item) => removeItem({ section, item })}
        onClose={() => setDeletingItem(null)}
      />
    </div>
  );
}
