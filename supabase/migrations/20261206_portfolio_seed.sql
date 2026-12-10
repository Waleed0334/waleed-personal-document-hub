-- ==============================================================================
-- WALEED'S PORTFOLIO CMS - VERBATIM MAIN PORTFOLIO SEED MIGRATION
-- ==============================================================================
-- Seeds the exact verbatim content from Waleed-s_portfolio-main/index.html & script.js
-- with status = 'published', preserving all existing copy, ages, spellings,
-- contact details, links, images, and PDF paths without silent edits.
-- ==============================================================================

BEGIN;

DO $$
DECLARE
    v_owner_count INTEGER;
    v_owner_id UUID;
    v_profile_count INTEGER;
    v_profile public.portfolio_profile%ROWTYPE;
BEGIN
    -- 1. Verify exactly one owner exists in public.user_profiles
    SELECT COUNT(*) INTO v_owner_count
    FROM public.user_profiles
    WHERE is_owner = TRUE;

    IF v_owner_count <> 1 THEN
        RAISE EXCEPTION 'Seed aborted: expected exactly 1 verified owner in public.user_profiles, found %.', v_owner_count;
    END IF;

    SELECT id INTO v_owner_id
    FROM public.user_profiles
    WHERE is_owner = TRUE
    LIMIT 1;

    -- 2. Seed Singleton Profile (verbatim Main Portfolio content)
    INSERT INTO public.portfolio_profile (
        id,
        user_id,
        singleton_guard,
        brand_name,
        full_name,
        greeting_prefix,
        dynamic_roles,
        headline,
        about_title,
        bio,
        location,
        footer_text,
        profile_image_url,
        resume_url,
        email,
        phone,
        whatsapp_number,
        whatsapp_url,
        linkedin_url,
        linkedin_label,
        github_url,
        facebook_url,
        instagram_url,
        status,
        display_order
    )
    VALUES (
        '10000000-0000-4000-8000-000000000001',
        v_owner_id,
        TRUE,
        'MR. Waleed Ahmed Siddiqui',
        'Waleed Ahmed Siddiqui',
        'Hi, I''m',
        '["Data Scientist", "Web Developer", "C Programmer", "Waleed Ahmed Siddiqui"]'::jsonb,
        'An 19-year-old Data Science student at FAST and a passionate Front-End Developer dedicated to creating responsive and user-friendly web experiences.',
        'About Me',
        'I am Waleed Ahmed , an 18-year-old Data Science undergraduate at FAST (NUCES) with a strong passion for front-end development. I specialize in creating responsive and visually engaging web interfaces using HTML, CSS, and JavaScript. I aim to combine design and technology to build efficient, user-centered digital experiences while continuously expanding my technical and creative skills.',
        'Pakistan, Karachi',
        'Waleed Ahmed Siddiqui // Pakistan, Karachi',
        'waleed.png',
        'Waleed Ahmed (Resume).pdf',
        'k252517@gmail.com',
        '+92 334 2912466',
        '+92 334 2912466',
        'https://wa.me/923342912466',
        'https://www.linkedin.com/in/waleed',
        'linkedin.com/in/waleed',
        'https://github.com/Waleed0334',
        'https://www.facebook.com/waleedahmed.siddiqui.7',
        'https://www.instagram.com/waleed_ahmed_siddiqui_/',
        'published',
        0
    )
    ON CONFLICT (singleton_guard) DO NOTHING;

    -- 3. Strict In-Transaction Profile Validation Assertions
    SELECT COUNT(*) INTO v_profile_count FROM public.portfolio_profile;
    IF v_profile_count <> 1 THEN
        RAISE EXCEPTION 'Seed failed: expected exactly 1 portfolio_profile row, found %.', v_profile_count;
    END IF;

    SELECT * INTO v_profile FROM public.portfolio_profile LIMIT 1;

    IF v_profile.user_id IS DISTINCT FROM v_owner_id THEN
        RAISE EXCEPTION 'Seed failed: portfolio_profile.user_id (%) does not match verified owner (%).', v_profile.user_id, v_owner_id;
    END IF;

    IF v_profile.singleton_guard IS NOT TRUE THEN
        RAISE EXCEPTION 'Seed failed: portfolio_profile.singleton_guard is not TRUE.';
    END IF;

    IF v_profile.status <> 'published'
       OR v_profile.brand_name IS NULL OR length(trim(v_profile.brand_name)) = 0
       OR v_profile.full_name IS NULL OR length(trim(v_profile.full_name)) = 0
       OR v_profile.headline IS NULL OR length(trim(v_profile.headline)) = 0
       OR v_profile.bio IS NULL OR length(trim(v_profile.bio)) = 0
       OR v_profile.dynamic_roles IS NULL
       OR jsonb_typeof(v_profile.dynamic_roles) <> 'array'
       OR jsonb_array_length(v_profile.dynamic_roles) = 0
    THEN
        RAISE EXCEPTION 'Seed failed: portfolio_profile failed required field validation.';
    END IF;

    -- 4. Seed Certificates (3 verbatim items)
    INSERT INTO public.portfolio_certificates (
        id, user_id, title, issuer, image_url, document_url, status, display_order
    )
    VALUES
        (
            '20000000-0000-4000-8000-000000000001',
            v_owner_id,
            'Competative Programming',
            'ACM Coder''s Cup',
            'codercup.jpeg',
            'waleed_coderscup.pdf',
            'published',
            1
        ),
        (
            '20000000-0000-4000-8000-000000000002',
            v_owner_id,
            'Axtera Agent X',
            'PROCOM 26',
            'procom.jpeg',
            'waleed_procom26.pdf',
            'published',
            2
        ),
        (
            '20000000-0000-4000-8000-000000000003',
            v_owner_id,
            'To Day We Are VibeCoding',
            'Developer''s Day',
            'developerday.jpeg',
            'waleed_developersday.pdf',
            'published',
            3
        )
    ON CONFLICT (id) DO NOTHING;

    -- 5. Seed Projects (6 verbatim items)
    INSERT INTO public.portfolio_projects (
        id, user_id, title, description, technologies, github_url, live_url, thumbnail_url, status, display_order
    )
    VALUES
        (
            '30000000-0000-4000-8000-000000000001',
            v_owner_id,
            'Election System',
            'Program made up of C language for handling elections.',
            ARRAY['C'],
            'https://github.com/Waleed0334/Election-System.git',
            NULL,
            'https://t4.ftcdn.net/jpg/07/55/20/95/360_F_755209501_KcznmUSRDSkV5QbvScnZZF4gQOXq0tgL.jpg',
            'published',
            1
        ),
        (
            '30000000-0000-4000-8000-000000000002',
            v_owner_id,
            'Portfolio Website',
            'A personal portfolio showcasing my skills and projects.',
            ARRAY['HTML', 'CSS', 'JavaScript'],
            '#',
            NULL,
            'waleed.png',
            'published',
            2
        ),
        (
            '30000000-0000-4000-8000-000000000003',
            v_owner_id,
            'Imtiaz Website',
            'Website front-end made with HTML, CSS, and JavaScript.',
            ARRAY['HTML', 'CSS', 'JavaScript'],
            'https://github.com/Waleed0334/HTML-CSS_PROJECT.git',
            NULL,
            'https://www.simplilearn.com/ice9/free_resources_article_thumb/is_web_development_good_career.jpg',
            'published',
            3
        ),
        (
            '30000000-0000-4000-8000-000000000004',
            v_owner_id,
            'Car Marketplace System',
            'A C++ OOP-based system for buying, selling and managing vehicles.',
            ARRAY['C++', 'OOP'],
            'https://github.com/Waleed0334/CAR-MARKETPLACE-SYSTEM-OOPs.git',
            NULL,
            'https://m.atcdn.co.uk/retailer/media/%7Bresize%7D/8a42e7929566c4e301956bfd19b6015c.jpg',
            'published',
            4
        ),
        (
            '30000000-0000-4000-8000-000000000005',
            v_owner_id,
            'Smart Traffic Simulator',
            'Real-time C++ & SFML simulation with intelligent traffic control.',
            ARRAY['C++', 'SFML'],
            'https://github.com/Waleed0334/Smart-Traffic-Intersection-Simulator-C-SFML-.git',
            NULL,
            'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcR64bgE2o23geSjiXK5gBMtSbVdZo5YGGZM3VzJVjrASbh0maAzmpTCb4xc&s=10',
            'published',
            5
        ),
        (
            '30000000-0000-4000-8000-000000000006',
            v_owner_id,
            'Responsive Webpage',
            'Internship project showcasing responsive web development.',
            ARRAY['HTML', 'CSS', 'JavaScript'],
            'https://github.com/Waleed0334/1st-Internship-project.git',
            NULL,
            'https://53.fs1.hubspotusercontent-na1.net/hub/53/hubfs/responsivedesignlist_6.webp?width=700&height=394&name=responsivedesignlist_6.webp',
            'published',
            6
        )
    ON CONFLICT (id) DO NOTHING;

    -- 6. Seed Skills (9 verbatim items across 4 categories)
    INSERT INTO public.portfolio_skills (
        id, user_id, name, category, status, display_order
    )
    VALUES
        ('40000000-0000-4000-8000-000000000001', v_owner_id, 'HTML', 'Front-End', 'published', 1),
        ('40000000-0000-4000-8000-000000000002', v_owner_id, 'CSS', 'Front-End', 'published', 2),
        ('40000000-0000-4000-8000-000000000003', v_owner_id, 'JavaScript', 'Front-End', 'published', 3),
        ('40000000-0000-4000-8000-000000000004', v_owner_id, 'C Programming', 'Programming', 'published', 4),
        ('40000000-0000-4000-8000-000000000005', v_owner_id, 'Python', 'Programming', 'published', 5),
        ('40000000-0000-4000-8000-000000000006', v_owner_id, 'Mathematics', 'Mathematics & Data', 'published', 6),
        ('40000000-0000-4000-8000-000000000007', v_owner_id, 'Data Science', 'Mathematics & Data', 'published', 7),
        ('40000000-0000-4000-8000-000000000008', v_owner_id, 'Cricket', 'Other Skills', 'published', 8),
        ('40000000-0000-4000-8000-000000000009', v_owner_id, 'Gaming', 'Other Skills', 'published', 9)
    ON CONFLICT (id) DO NOTHING;

    -- 7. Seed Education (3 verbatim items)
    INSERT INTO public.portfolio_education (
        id, user_id, institution, degree, date_range, grade_cgpa, status, display_order
    )
    VALUES
        (
            '50000000-0000-4000-8000-000000000001',
            v_owner_id,
            'THE EDUCATORS SCHOOL',
            'MATRIC',
            '2021-2023',
            'Grade: A+ (86.45%)',
            'published',
            1
        ),
        (
            '50000000-0000-4000-8000-000000000002',
            v_owner_id,
            'GOVT. DEHLI COLLEGE',
            'INTERMEDIATE',
            '2023-2025',
            'Grade: A (78.81%)',
            'published',
            2
        ),
        (
            '50000000-0000-4000-8000-000000000003',
            v_owner_id,
            'FAST NATIONAL UNIVERSITY OF COMPUTING AND EMERGING SCIENCES',
            'UNDER GRADUATE',
            '2025-2029',
            'CGPA: 3.12',
            'published',
            3
        )
    ON CONFLICT (id) DO NOTHING;
END
$$;

COMMIT;
