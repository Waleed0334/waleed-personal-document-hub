import React, { useState, useEffect } from 'react';
import {
  Save,
  Globe,
  EyeOff,
  Upload,
  FileText,
  Image as ImageIcon,
  Plus,
  X,
  CheckCircle2,
  Clock,
  Trash2,
} from 'lucide-react';
import { usePortfolio } from '../../context/PortfolioContext';

export function ProfileEditor() {
  const { profile, saving, saveItem, togglePublishStatus, resolveMediaPreviewUrl } = usePortfolio();

  const [form, setForm] = useState({
    brand_name: '',
    full_name: '',
    greeting_prefix: "Hi, I'm",
    headline: '',
    about_title: 'About Me',
    bio: '',
    location: '',
    footer_text: '',
    email: '',
    phone: '',
    whatsapp_number: '',
    whatsapp_url: '',
    linkedin_url: '',
    linkedin_label: '',
    github_url: '',
    facebook_url: '',
    instagram_url: '',
  });
  const [roles, setRoles] = useState([]);
  const [newRole, setNewRole] = useState('');
  const [imageFile, setImageFile] = useState(null);
  const [resumeFile, setResumeFile] = useState(null);
  const [localImageUrl, setLocalImageUrl] = useState('');
  const [clearSlots, setClearSlots] = useState([]);
  const [imagePreview, setImagePreview] = useState('');
  const [resumePreview, setResumePreview] = useState('');
  const [validationError, setValidationError] = useState('');

  useEffect(() => {
    if (!imageFile) {
      setLocalImageUrl('');
      return;
    }
    const url = URL.createObjectURL(imageFile);
    setLocalImageUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [imageFile]);

  useEffect(() => {
    if (!profile) return;
    setForm({
      brand_name: profile.brand_name || '',
      full_name: profile.full_name || '',
      greeting_prefix: profile.greeting_prefix || "Hi, I'm",
      headline: profile.headline || '',
      about_title: profile.about_title || 'About Me',
      bio: profile.bio || '',
      location: profile.location || '',
      footer_text: profile.footer_text || '',
      email: profile.email || '',
      phone: profile.phone || '',
      whatsapp_number: profile.whatsapp_number || '',
      whatsapp_url: profile.whatsapp_url || '',
      linkedin_url: profile.linkedin_url || '',
      linkedin_label: profile.linkedin_label || '',
      github_url: profile.github_url || '',
      facebook_url: profile.facebook_url || '',
      instagram_url: profile.instagram_url || '',
    });
    setRoles(Array.isArray(profile.dynamic_roles) ? profile.dynamic_roles : []);
    setImageFile(null);
    setResumeFile(null);
    setClearSlots([]);
    setValidationError('');

    resolveMediaPreviewUrl(profile, 'image').then(setImagePreview).catch(() => setImagePreview(''));
    resolveMediaPreviewUrl(profile, 'resume').then(setResumePreview).catch(() => setResumePreview(''));
  }, [profile, resolveMediaPreviewUrl]);

  const handleField = (key, val) => setForm((prev) => ({ ...prev, [key]: val }));

  const addRole = () => {
    const trimmed = newRole.trim();
    if (!trimmed) return;
    setRoles((prev) => [...prev, trimmed]);
    setNewRole('');
  };

  const toggleClearSlot = (slot) => {
    setClearSlots((prev) =>
      prev.includes(slot) ? prev.filter((s) => s !== slot) : [...prev, slot]
    );
    if (slot === 'image') setImageFile(null);
    if (slot === 'resume') setResumeFile(null);
  };

  const handleSubmit = async (targetStatus) => {
    setValidationError('');
    const required = [
      ['brand_name', 'Navbar Brand Name'],
      ['full_name', 'Full Name'],
      ['headline', 'Hero Headline'],
      ['bio', 'About Me Bio'],
    ];
    for (const [key, label] of required) {
      if (!String(form[key] || '').trim()) {
        setValidationError(`${label} cannot be empty.`);
        return;
      }
    }
    if (roles.length === 0) {
      setValidationError('Please keep at least one Hero Rotating Role.');
      return;
    }

    try {
      await saveItem({
        section: 'profile',
        existingItem: profile,
        values: {
          ...form,
          dynamic_roles: roles,
        },
        files: {
          image: imageFile,
          resume: resumeFile,
        },
        clearSlots,
        targetStatus,
      });
    } catch {
      // Error surfaced via PortfolioContext notice banner
    }
  };

  const handleUnpublish = async () => {
    if (!profile) return;
    try {
      await togglePublishStatus({ section: 'profile', item: profile });
    } catch {
      // Error surfaced via PortfolioContext notice banner
    }
  };

  const isPublished = profile?.status === 'published';
  const isImageCleared = clearSlots.includes('image');
  const isResumeCleared = clearSlots.includes('resume');
  const hasSavedImage = !!(profile?.public_image_path || profile?.draft_image_path || profile?.profile_image_url);
  const hasSavedResume = !!(profile?.public_resume_path || profile?.draft_resume_path || profile?.resume_url);

  return (
    <div className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-6 space-y-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
              Profile, About &amp; Contact Details
            </h3>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border inline-flex items-center gap-1 ${
                isPublished
                  ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                  : 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30'
              }`}
            >
              {isPublished ? <CheckCircle2 className="w-3 h-3" /> : <Clock className="w-3 h-3" />}
              {isPublished ? 'Published' : 'Draft'}
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Controls your public navbar brand, hero section, bio, CV download, social links, and contact cards.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSubmit('draft')}
            className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-navy-800 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold border border-slate-200 dark:border-slate-700 flex items-center gap-1.5 transition disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" /> Save Draft
          </button>

          {isPublished && profile && (
            <button
              type="button"
              disabled={saving}
              onClick={handleUnpublish}
              className="px-3.5 py-2 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 text-xs font-semibold border border-amber-500/30 flex items-center gap-1.5 transition disabled:opacity-50"
            >
              <EyeOff className="w-3.5 h-3.5" /> Unpublish
            </button>
          )}

          <button
            type="button"
            disabled={saving}
            onClick={() => handleSubmit('published')}
            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold flex items-center gap-1.5 shadow-md shadow-blue-600/25 transition disabled:opacity-50"
          >
            <Globe className="w-3.5 h-3.5" /> {saving ? 'Saving...' : 'Publish'}
          </button>
        </div>
      </div>

      {validationError && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs font-medium">
          {validationError}
        </div>
      )}

      {/* Media Uploads: Profile Photo & Resume */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="p-4 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 flex items-center gap-4">
          <div className="w-16 h-16 rounded-full overflow-hidden bg-slate-200 dark:bg-navy-800 border border-slate-300 dark:border-slate-700 shrink-0 flex items-center justify-center">
            {localImageUrl ? (
              <img src={localImageUrl} alt="Selected" className="w-full h-full object-cover" />
            ) : !isImageCleared && imagePreview ? (
              <img src={imagePreview} alt="Profile" className="w-full h-full object-cover" />
            ) : (
              <ImageIcon className="w-6 h-6 text-slate-400" />
            )}
          </div>
          <div className="flex-1 min-w-0">
            <label className="text-xs font-bold text-slate-900 dark:text-white block">Profile Photo</label>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-2 truncate">
              {isImageCleared
                ? 'Will be cleared on save'
                : imageFile
                ? imageFile.name
                : profile?.public_image_path || profile?.draft_image_path || profile?.profile_image_url || 'No image'}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-navy-900 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-blue-500 cursor-pointer transition">
                <Upload className="w-3.5 h-3.5" /> Choose Photo
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const picked = e.target.files?.[0] || null;
                    setImageFile(picked);
                    if (picked) setClearSlots((prev) => prev.filter((s) => s !== 'image'));
                  }}
                />
              </label>
              {(hasSavedImage || imageFile) && (
                <button
                  type="button"
                  onClick={() => toggleClearSlot('image')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20 text-[11px] font-medium"
                >
                  <Trash2 className="w-3 h-3" /> {isImageCleared ? 'Undo Clear' : 'Clear'}
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-blue-600/10 text-blue-600 dark:text-vault-accent border border-blue-500/20 flex items-center justify-center shrink-0">
            <FileText className="w-5 h-5" />
          </div>
          <div className="flex-1 min-w-0">
            <label className="text-xs font-bold text-slate-900 dark:text-white block">CV / Resume (PDF)</label>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-2 truncate">
              {isResumeCleared
                ? 'Will be cleared on save'
                : resumeFile
                ? resumeFile.name
                : profile?.public_resume_path || profile?.draft_resume_path || profile?.resume_url || 'No resume'}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-navy-900 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-blue-500 cursor-pointer transition">
                <Upload className="w-3.5 h-3.5" /> Upload PDF
                <input
                  type="file"
                  accept="application/pdf"
                  className="hidden"
                  onChange={(e) => {
                    const picked = e.target.files?.[0] || null;
                    setResumeFile(picked);
                    if (picked) setClearSlots((prev) => prev.filter((s) => s !== 'resume'));
                  }}
                />
              </label>
              {!isResumeCleared && resumePreview && (
                <a
                  href={resumePreview}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs text-blue-600 dark:text-vault-accent hover:underline font-medium"
                >
                  Open Current
                </a>
              )}
              {(hasSavedResume || resumeFile) && (
                <button
                  type="button"
                  onClick={() => toggleClearSlot('resume')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20 text-[11px] font-medium"
                >
                  <Trash2 className="w-3 h-3" /> {isResumeCleared ? 'Undo Clear' : 'Clear'}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Text Fields */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field label="Navbar Brand Name" value={form.brand_name} onChange={(v) => handleField('brand_name', v)} />
        <Field label="Full Name" value={form.full_name} onChange={(v) => handleField('full_name', v)} />
        <Field label="Hero Greeting Prefix" value={form.greeting_prefix} onChange={(v) => handleField('greeting_prefix', v)} />
        <Field label="About Section Title" value={form.about_title} onChange={(v) => handleField('about_title', v)} />
      </div>

      {/* Rotating Hero Roles */}
      <div>
        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
          Hero Rotating Roles
        </label>
        <div className="flex flex-wrap gap-2 mb-2">
          {roles.map((role, idx) => (
            <span
              key={`${role}-${idx}`}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-600/10 text-blue-700 dark:text-vault-accent border border-blue-500/25 text-xs font-medium"
            >
              {role}
              <button
                type="button"
                onClick={() => setRoles((prev) => prev.filter((_, i) => i !== idx))}
                className="hover:text-rose-500"
                aria-label={`Remove ${role}`}
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>
        <div className="flex gap-2">
          <input
            type="text"
            value={newRole}
            onChange={(e) => setNewRole(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addRole())}
            placeholder="Add a rotating role (e.g., Data Scientist)"
            className="flex-1 px-3 py-2 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
          />
          <button
            type="button"
            onClick={addRole}
            className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-navy-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" /> Add
          </button>
        </div>
      </div>

      <div>
        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
          Hero Headline
        </label>
        <textarea
          rows={2}
          value={form.headline}
          onChange={(e) => handleField('headline', e.target.value)}
          className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
        />
      </div>

      <div>
        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
          About Me Bio
        </label>
        <textarea
          rows={4}
          value={form.bio}
          onChange={(e) => handleField('bio', e.target.value)}
          className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
        />
      </div>

      {/* Contact & Socials */}
      <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-3">
          Contact &amp; Social Links
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <Field label="Email Address" value={form.email} onChange={(v) => handleField('email', v)} />
          <Field label="Phone Number" value={form.phone} onChange={(v) => handleField('phone', v)} />
          <Field label="WhatsApp Display" value={form.whatsapp_number} onChange={(v) => handleField('whatsapp_number', v)} />
          <Field label="WhatsApp URL" value={form.whatsapp_url} onChange={(v) => handleField('whatsapp_url', v)} />
          <Field label="LinkedIn Label" value={form.linkedin_label} onChange={(v) => handleField('linkedin_label', v)} />
          <Field label="LinkedIn URL" value={form.linkedin_url} onChange={(v) => handleField('linkedin_url', v)} />
          <Field label="GitHub URL" value={form.github_url} onChange={(v) => handleField('github_url', v)} />
          <Field label="Facebook URL" value={form.facebook_url} onChange={(v) => handleField('facebook_url', v)} />
          <Field label="Instagram URL" value={form.instagram_url} onChange={(v) => handleField('instagram_url', v)} />
          <Field label="Location" value={form.location} onChange={(v) => handleField('location', v)} />
          <Field label="Footer Text" value={form.footer_text} onChange={(v) => handleField('footer_text', v)} />
        </div>
      </div>
    </div>
  );
}

function Field({ label, value, onChange }) {
  return (
    <div>
      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
        {label}
      </label>
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
      />
    </div>
  );
}
