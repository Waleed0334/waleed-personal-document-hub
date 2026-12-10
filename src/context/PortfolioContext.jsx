import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { useAuth } from './AuthContext';
import {
  portfolioSupabase,
  portfolioSupabaseConfig,
  isPortfolioSupabaseConfigured,
  isSeparatePortfolioProject,
  getPortfolioCmsOwnerState,
  signInPortfolioCmsOwner,
  signOutPortfolioCms,
} from '../lib/portfolioSupabase';
import {
  fetchAllPortfolioAdminData,
  savePortfolioItem,
  setPortfolioItemStatus,
  deletePortfolioItem,
  reorderPortfolioItems,
  getPortfolioSignedUrl,
  retryFailedAndRunCleanup,
  clearRecordMediaSlots,
  PORTFOLIO_BUCKETS,
} from '../services/portfolioService';

export function buildDemoSavedRow({ section, existingItem, values, clearSlots, targetStatus }) {
  const nextId = existingItem?.id || crypto.randomUUID();
  const nextRow = {
    ...(existingItem || {}),
    ...values,
    id: nextId,
    status: targetStatus,
    updated_at: new Date().toISOString(),
  };
  return clearRecordMediaSlots(section, nextRow, clearSlots);
}

const PortfolioContext = createContext(null);

// Exact verbatim Main Portfolio baseline for Demo Mode fallback (zero Supabase mutations)
const INITIAL_DEMO_PORTFOLIO = {
  profile: {
    id: '10000000-0000-4000-8000-000000000001',
    brand_name: 'MR. Waleed Ahmed Siddiqui',
    full_name: 'Waleed Ahmed Siddiqui',
    greeting_prefix: "Hi, I'm",
    dynamic_roles: ['Data Scientist', 'Web Developer', 'C Programmer', 'Waleed Ahmed Siddiqui'],
    headline:
      'An 19-year-old Data Science student at FAST and a passionate Front-End Developer dedicated to creating responsive and user-friendly web experiences.',
    about_title: 'About Me',
    bio:
      'I am Waleed Ahmed , an 18-year-old Data Science undergraduate at FAST (NUCES) with a strong passion for front-end development. I specialize in creating responsive and visually engaging web interfaces using HTML, CSS, and JavaScript. I aim to combine design and technology to build efficient, user-centered digital experiences while continuously expanding my technical and creative skills.',
    location: 'Pakistan, Karachi',
    footer_text: 'Waleed Ahmed Siddiqui // Pakistan, Karachi',
    profile_image_url: 'waleed.png',
    resume_url: 'Waleed Ahmed (Resume).pdf',
    email: 'k252517@gmail.com',
    phone: '+92 334 2912466',
    whatsapp_number: '+92 334 2912466',
    whatsapp_url: 'https://wa.me/923342912466',
    linkedin_url: 'https://www.linkedin.com/in/waleed',
    linkedin_label: 'linkedin.com/in/waleed',
    github_url: 'https://github.com/Waleed0334',
    facebook_url: 'https://www.facebook.com/waleedahmed.siddiqui.7',
    instagram_url: 'https://www.instagram.com/waleed_ahmed_siddiqui_/',
    status: 'published',
  },
  certificates: [
    {
      id: '20000000-0000-4000-8000-000000000001',
      title: 'Competative Programming',
      issuer: "ACM Coder's Cup",
      image_url: 'codercup.jpeg',
      document_url: 'waleed_coderscup.pdf',
      status: 'published',
      display_order: 1,
    },
    {
      id: '20000000-0000-4000-8000-000000000002',
      title: 'Axtera Agent X',
      issuer: 'PROCOM 26',
      image_url: 'procom.jpeg',
      document_url: 'waleed_procom26.pdf',
      status: 'published',
      display_order: 2,
    },
    {
      id: '20000000-0000-4000-8000-000000000003',
      title: 'To Day We Are VibeCoding',
      issuer: "Developer's Day",
      image_url: 'developerday.jpeg',
      document_url: 'waleed_developersday.pdf',
      status: 'published',
      display_order: 3,
    },
  ],
  projects: [
    {
      id: '30000000-0000-4000-8000-000000000001',
      title: 'Election System',
      description: 'Program made up of C language for handling elections.',
      technologies: ['C'],
      github_url: 'https://github.com/Waleed0334/Election-System.git',
      thumbnail_url: 'https://t4.ftcdn.net/jpg/07/55/20/95/360_F_755209501_KcznmUSRDSkV5QbvScnZZF4gQOXq0tgL.jpg',
      status: 'published',
      display_order: 1,
    },
    {
      id: '30000000-0000-4000-8000-000000000002',
      title: 'Portfolio Website',
      description: 'A personal portfolio showcasing my skills and projects.',
      technologies: ['HTML', 'CSS', 'JavaScript'],
      github_url: '#',
      thumbnail_url: 'waleed.png',
      status: 'published',
      display_order: 2,
    },
    {
      id: '30000000-0000-4000-8000-000000000003',
      title: 'Imtiaz Website',
      description: 'Website front-end made with HTML, CSS, and JavaScript.',
      technologies: ['HTML', 'CSS', 'JavaScript'],
      github_url: 'https://github.com/Waleed0334/HTML-CSS_PROJECT.git',
      thumbnail_url: 'https://www.simplilearn.com/ice9/free_resources_article_thumb/is_web_development_good_career.jpg',
      status: 'published',
      display_order: 3,
    },
    {
      id: '30000000-0000-4000-8000-000000000004',
      title: 'Car Marketplace System',
      description: 'A C++ OOP-based system for buying, selling and managing vehicles.',
      technologies: ['C++', 'OOP'],
      github_url: 'https://github.com/Waleed0334/CAR-MARKETPLACE-SYSTEM-OOPs.git',
      thumbnail_url: 'https://m.atcdn.co.uk/retailer/media/%7Bresize%7D/8a42e7929566c4e301956bfd19b6015c.jpg',
      status: 'published',
      display_order: 4,
    },
    {
      id: '30000000-0000-4000-8000-000000000005',
      title: 'Smart Traffic Simulator',
      description: 'Real-time C++ & SFML simulation with intelligent traffic control.',
      technologies: ['C++', 'SFML'],
      github_url: 'https://github.com/Waleed0334/Smart-Traffic-Intersection-Simulator-C-SFML-.git',
      thumbnail_url: 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcR64bgE2o23geSjiXK5gBMtSbVdZo5YGGZM3VzJVjrASbh0maAzmpTCb4xc&s=10',
      status: 'published',
      display_order: 5,
    },
    {
      id: '30000000-0000-4000-8000-000000000006',
      title: 'Responsive Webpage',
      description: 'Internship project showcasing responsive web development.',
      technologies: ['HTML', 'CSS', 'JavaScript'],
      github_url: 'https://github.com/Waleed0334/1st-Internship-project.git',
      thumbnail_url: 'https://53.fs1.hubspotusercontent-na1.net/hub/53/hubfs/responsivedesignlist_6.webp?width=700&height=394&name=responsivedesignlist_6.webp',
      status: 'published',
      display_order: 6,
    },
  ],
  skills: [
    { id: '40000000-0000-4000-8000-000000000001', name: 'HTML', category: 'Front-End', status: 'published', display_order: 1 },
    { id: '40000000-0000-4000-8000-000000000002', name: 'CSS', category: 'Front-End', status: 'published', display_order: 2 },
    { id: '40000000-0000-4000-8000-000000000003', name: 'JavaScript', category: 'Front-End', status: 'published', display_order: 3 },
    { id: '40000000-0000-4000-8000-000000000004', name: 'C Programming', category: 'Programming', status: 'published', display_order: 4 },
    { id: '40000000-0000-4000-8000-000000000005', name: 'Python', category: 'Programming', status: 'published', display_order: 5 },
    { id: '40000000-0000-4000-8000-000000000006', name: 'Mathematics', category: 'Mathematics & Data', status: 'published', display_order: 6 },
    { id: '40000000-0000-4000-8000-000000000007', name: 'Data Science', category: 'Mathematics & Data', status: 'published', display_order: 7 },
    { id: '40000000-0000-4000-8000-000000000008', name: 'Cricket', category: 'Other Skills', status: 'published', display_order: 8 },
    { id: '40000000-0000-4000-8000-000000000009', name: 'Gaming', category: 'Other Skills', status: 'published', display_order: 9 },
  ],
  education: [
    {
      id: '50000000-0000-4000-8000-000000000001',
      institution: 'THE EDUCATORS SCHOOL',
      degree: 'MATRIC',
      date_range: '2021-2023',
      grade_cgpa: 'Grade: A+ (86.45%)',
      status: 'published',
      display_order: 1,
    },
    {
      id: '50000000-0000-4000-8000-000000000002',
      institution: 'GOVT. DEHLI COLLEGE',
      degree: 'INTERMEDIATE',
      date_range: '2023-2025',
      grade_cgpa: 'Grade: A (78.81%)',
      status: 'published',
      display_order: 2,
    },
    {
      id: '50000000-0000-4000-8000-000000000003',
      institution: 'FAST NATIONAL UNIVERSITY OF COMPUTING AND EMERGING SCIENCES',
      degree: 'UNDER GRADUATE',
      date_range: '2025-2029',
      grade_cgpa: 'CGPA: 3.12',
      status: 'published',
      display_order: 3,
    },
  ],
  experience: [],
  achievements: [],
  cleanupQueue: [],
};

const STATIC_HUB_ASSET_MAP = {
  'waleed.png': '/assets/portfolio/waleed.png',
  'Waleed Ahmed (Resume).pdf': '/assets/portfolio/Waleed_Ahmed_Resume.pdf',
  'codercup.jpeg': '/assets/portfolio/codercup.jpeg',
  'procom.jpeg': '/assets/portfolio/procom.jpeg',
  'developerday.jpeg': '/assets/portfolio/developerday.jpeg',
  'waleed_coderscup.pdf': '/assets/portfolio/waleed_coderscup.pdf',
  'waleed_procom26.pdf': '/assets/portfolio/waleed_procom26.pdf',
  'waleed_developersday.pdf': '/assets/portfolio/waleed_developersday.pdf',
};

export function mapStaticAssetToHubUrl(url) {
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('/') || url.startsWith('blob:')) {
    return url;
  }
  return STATIC_HUB_ASSET_MAP[url] || `/assets/portfolio/${url}`;
}

const EMPTY_PORTFOLIO_STATE = {
  profile: null,
  certificates: [],
  projects: [],
  skills: [],
  education: [],
  experience: [],
  achievements: [],
  cleanupQueue: [],
};

export function PortfolioProvider({ children }) {
  const { user, isConfigured, isDemoMode, isOwner } = useAuth();

  const [data, setData] = useState(INITIAL_DEMO_PORTFOLIO);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [cmsUser, setCmsUser] = useState(null);
  const [cmsProfile, setCmsProfile] = useState(null);
  const [cmsAuthLoading, setCmsAuthLoading] = useState(false);
  const [cmsAuthError, setCmsAuthError] = useState(null);

  const isCmsConfigured = isPortfolioSupabaseConfigured();
  const isSeparateCmsProject = isSeparatePortfolioProject();
  const cmsAuthRequired = Boolean(
    isOwner &&
      !isDemoMode &&
      isConfigured &&
      isCmsConfigured &&
      isSeparateCmsProject &&
      cmsProfile?.is_owner !== true
  );

  const loadPortfolioData = useCallback(async () => {
    if (isDemoMode || (!isConfigured && user)) {
      setCmsUser(null);
      setCmsProfile(null);
      setCmsAuthError(null);
      setData(INITIAL_DEMO_PORTFOLIO);
      setError(null);
      return;
    }
    if (!user || !isOwner) {
      setCmsUser(null);
      setCmsProfile(null);
      setCmsAuthError(null);
      setData(EMPTY_PORTFOLIO_STATE);
      setError(null);
      return;
    }
    if (!isCmsConfigured) {
      setData(EMPTY_PORTFOLIO_STATE);
      setError(
        portfolioSupabaseConfig.reason ||
          'Portfolio CMS DEV Supabase is not configured (VITE_PORTFOLIO_SUPABASE_URL / VITE_PORTFOLIO_SUPABASE_ANON_KEY).'
      );
      return;
    }

    setLoading(true);
    setError(null);
    try {
      if (isSeparateCmsProject) {
        const ownerState = await getPortfolioCmsOwnerState();
        setCmsUser(ownerState.user);
        setCmsProfile(ownerState.profile);
        if (!ownerState.isOwner) {
          setData(EMPTY_PORTFOLIO_STATE);
          return;
        }
      }

      const result = await fetchAllPortfolioAdminData();
      if (result) {
        setData(result);
      }
    } catch (err) {
      setData(EMPTY_PORTFOLIO_STATE);
      setError(err.message || 'Failed to load Portfolio CMS data. Ensure SQL migrations are applied.');
    } finally {
      setLoading(false);
    }
  }, [user, isDemoMode, isConfigured, isOwner, isCmsConfigured, isSeparateCmsProject]);

  useEffect(() => {
    loadPortfolioData();
  }, [loadPortfolioData]);

  useEffect(() => {
    if (!isSeparateCmsProject || !portfolioSupabase || isDemoMode) return undefined;
    const {
      data: { subscription },
    } = portfolioSupabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!nextSession?.user) {
        setCmsUser(null);
        setCmsProfile(null);
      }
    });
    return () => subscription.unsubscribe();
  }, [isSeparateCmsProject, isDemoMode]);

  const loginPortfolioCms = async (email, password) => {
    setCmsAuthLoading(true);
    setCmsAuthError(null);
    try {
      const res = await signInPortfolioCmsOwner(email, password);
      setCmsUser(res.user);
      setCmsProfile(res.profile);
      await loadPortfolioData();
      return res;
    } catch (err) {
      setCmsAuthError(err.message || 'Failed to sign in to DEV Portfolio CMS.');
      throw err;
    } finally {
      setCmsAuthLoading(false);
    }
  };

  const logoutPortfolioCms = async () => {
    await signOutPortfolioCms();
    setCmsUser(null);
    setCmsProfile(null);
    setCmsAuthError(null);
    if (isSeparateCmsProject && !isDemoMode) {
      setData(EMPTY_PORTFOLIO_STATE);
    }
  };

  const showNotice = (type, text) => {
    setNotice({ type, text });
    setTimeout(() => {
      setNotice((prev) => (prev?.text === text ? null : prev));
    }, 5000);
  };

  const resolveMediaPreviewUrl = useCallback(async (item, slot) => {
    if (!item) return '';
    const slotFields = {
      image: ['public_image_path', 'draft_image_path', 'image_url', 'profile_image_url'],
      document: ['public_document_path', 'draft_document_path', 'document_url'],
      resume: ['public_resume_path', 'draft_resume_path', 'resume_url'],
      thumbnail: ['public_thumbnail_path', 'draft_thumbnail_path', 'thumbnail_url'],
    }[slot];

    if (!slotFields) return '';

    const publicPath = item[slotFields[0]];
    const draftPath = item[slotFields[1]];
    const fallbackUrl = item[slotFields[2]] || (slotFields[3] ? item[slotFields[3]] : '');

    if (!isDemoMode && isCmsConfigured) {
      if (draftPath) {
        return getPortfolioSignedUrl(PORTFOLIO_BUCKETS.DRAFTS, draftPath, 180);
      }
      if (publicPath) {
        return getPortfolioSignedUrl(PORTFOLIO_BUCKETS.ASSETS, publicPath, 180);
      }
    }

    return mapStaticAssetToHubUrl(fallbackUrl);
  }, [isDemoMode, isCmsConfigured]);

  const saveItem = async ({ section, existingItem, values, files, clearSlots, targetStatus }) => {
    setSaving(true);
    setError(null);
    try {
      if (isDemoMode || !isConfigured) {
        const nextRow = buildDemoSavedRow({ section, existingItem, values, clearSlots, targetStatus });
        const nextId = nextRow.id;
        setData((prev) => {
          if (section === 'profile') {
            return { ...prev, profile: nextRow };
          }
          const list = prev[section] || [];
          const exists = list.some((i) => i.id === nextId);
          return {
            ...prev,
            [section]: exists ? list.map((i) => (i.id === nextId ? nextRow : i)) : [...list, nextRow],
          };
        });
        showNotice('success', `Demo mode: Saved as ${targetStatus}.`);
        return nextRow;
      }

      const saved = await savePortfolioItem({
        section,
        existingItem,
        values,
        files,
        clearSlots,
        targetStatus,
      });
      await loadPortfolioData();
      showNotice(
        'success',
        targetStatus === 'published'
          ? 'Published! Changes are now live on your main portfolio.'
          : 'Saved as private draft.'
      );
      return saved;
    } catch (err) {
      setError(err.message);
      showNotice('error', err.message);
      throw err;
    } finally {
      setSaving(false);
    }
  };

  const togglePublishStatus = async ({ section, item }) => {
    const targetStatus = item.status === 'published' ? 'draft' : 'published';
    setSaving(true);
    setError(null);
    try {
      if (isDemoMode || !isConfigured) {
        setData((prev) => {
          if (section === 'profile') {
            return { ...prev, profile: { ...prev.profile, status: targetStatus } };
          }
          return {
            ...prev,
            [section]: (prev[section] || []).map((i) =>
              i.id === item.id ? { ...i, status: targetStatus } : i
            ),
          };
        });
        showNotice('success', `Demo mode: Item ${targetStatus === 'published' ? 'published' : 'unpublished'}.`);
        return;
      }

      await setPortfolioItemStatus({ section, item, targetStatus });
      await loadPortfolioData();
      showNotice(
        'success',
        targetStatus === 'published'
          ? 'Item published to your public portfolio.'
          : 'Item unpublished and moved back to private drafts.'
      );
    } catch (err) {
      setError(err.message);
      showNotice('error', err.message);
      throw err;
    } finally {
      setSaving(false);
    }
  };

  const removeItem = async ({ section, item }) => {
    setSaving(true);
    setError(null);
    try {
      if (isDemoMode || !isConfigured) {
        setData((prev) => ({
          ...prev,
          [section]: (prev[section] || []).filter((i) => i.id !== item.id),
        }));
        showNotice('success', 'Demo mode: Item deleted.');
        return;
      }

      await deletePortfolioItem({ section, itemId: item.id });
      await loadPortfolioData();
      showNotice('success', 'Item deleted and removed from public portfolio.');
    } catch (err) {
      setError(err.message);
      showNotice('error', err.message);
      throw err;
    } finally {
      setSaving(false);
    }
  };

  const moveItem = async ({ section, itemId, direction }) => {
    const list = [...(data[section] || [])];
    const index = list.findIndex((i) => i.id === itemId);
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (index < 0 || targetIndex < 0 || targetIndex >= list.length) return;

    const [moved] = list.splice(index, 1);
    list.splice(targetIndex, 0, moved);
    const reindexed = list.map((item, idx) => ({ ...item, display_order: idx + 1 }));

    setData((prev) => ({ ...prev, [section]: reindexed }));

    if (isDemoMode || !isConfigured) return;

    try {
      await reorderPortfolioItems({
        section,
        orderedIds: reindexed.map((i) => i.id),
      });
      showNotice('success', 'Display order updated.');
    } catch (err) {
      showNotice('error', `Reorder failed: ${err.message}`);
      await loadPortfolioData();
    }
  };

  const runServerCleanup = async () => {
    if (isDemoMode || !isConfigured || !isOwner) return;
    setSaving(true);
    try {
      const res = await retryFailedAndRunCleanup();
      await loadPortfolioData();
      if (res?.invoked) {
        showNotice('success', `Cleanup worker ran (resolved: ${res.summary?.resolved ?? 0}).`);
      } else {
        showNotice('error', res?.message || 'Cleanup worker endpoint is not deployed yet.');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <PortfolioContext.Provider
      value={{
        ...data,
        loading,
        saving,
        error,
        notice,
        isCmsConfigured,
        isSeparateCmsProject,
        cmsTargetUrl: portfolioSupabaseConfig.url,
        cmsUser,
        cmsProfile,
        cmsAuthRequired,
        cmsAuthLoading,
        cmsAuthError,
        loginPortfolioCms,
        logoutPortfolioCms,
        clearNotice: () => setNotice(null),
        refreshPortfolio: loadPortfolioData,
        resolveMediaPreviewUrl,
        saveItem,
        togglePublishStatus,
        removeItem,
        moveItem,
        runServerCleanup,
      }}
    >
      {children}
    </PortfolioContext.Provider>
  );
}

export function usePortfolio() {
  const ctx = useContext(PortfolioContext);
  if (!ctx) {
    throw new Error('usePortfolio must be used within a PortfolioProvider');
  }
  return ctx;
}
