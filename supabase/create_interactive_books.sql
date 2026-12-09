-- Interactive Grammar Books Schema
-- Run this in the Supabase SQL Editor

-- 1. Books (one per level)
CREATE TABLE IF NOT EXISTS public.interactive_books (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text UNIQUE NOT NULL,
  title text NOT NULL,
  subtitle text,
  level_key text NOT NULL, -- 'beginner' | 'intermediate' | 'advanced_vol_3' | 'advanced_alumni_vol_2'
  level_label text NOT NULL,
  sort_order integer NOT NULL DEFAULT 1,
  pdf_url text,
  cover_color text NOT NULL DEFAULT '#4F7FDF',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Chapters within a book (sections & exercises stored as structured JSONB)
CREATE TABLE IF NOT EXISTS public.interactive_book_chapters (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  book_id uuid NOT NULL REFERENCES public.interactive_books(id) ON DELETE CASCADE,
  chapter_number integer NOT NULL,
  title text NOT NULL,
  subtitle text,
  pdf_url text,
  cover_image_url text,
  sections jsonb NOT NULL DEFAULT '[]'::jsonb,
  is_published boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(book_id, chapter_number)
);

-- 3. Student chapter progress
CREATE TABLE IF NOT EXISTS public.student_book_progress (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_name text NOT NULL,
  chapter_id uuid NOT NULL REFERENCES public.interactive_book_chapters(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'in_progress', -- 'in_progress' | 'done'
  answered_count integer NOT NULL DEFAULT 0,
  total_exercises integer NOT NULL DEFAULT 0,
  last_opened_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(student_name, chapter_id)
);

-- 4. Student exercise answers & check results
CREATE TABLE IF NOT EXISTS public.student_book_answers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_name text NOT NULL,
  chapter_id uuid NOT NULL REFERENCES public.interactive_book_chapters(id) ON DELETE CASCADE,
  exercise_id text NOT NULL,
  answer_data jsonb NOT NULL DEFAULT '{}'::jsonb,
  check_result jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(student_name, chapter_id, exercise_id)
);

-- 5. Student highlights & notes (Phase 2)
CREATE TABLE IF NOT EXISTS public.student_book_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_name text NOT NULL,
  chapter_id uuid NOT NULL REFERENCES public.interactive_book_chapters(id) ON DELETE CASCADE,
  section_id text,
  note_type text NOT NULL DEFAULT 'note', -- 'highlight' | 'note'
  quoted_text text,
  note_text text,
  highlight_color text DEFAULT 'yellow',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 6. Teacher comments on student exercises or chapters (Phase 3)
CREATE TABLE IF NOT EXISTS public.teacher_book_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_name text NOT NULL,
  chapter_id uuid NOT NULL REFERENCES public.interactive_book_chapters(id) ON DELETE CASCADE,
  exercise_id text, -- NULL = general chapter comment
  teacher_name text NOT NULL,
  comment_text text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Indexes for fast lookups
CREATE INDEX IF NOT EXISTS idx_ib_chapters_book ON public.interactive_book_chapters(book_id, chapter_number);
CREATE INDEX IF NOT EXISTS idx_sbp_student ON public.student_book_progress(student_name, last_opened_at DESC);
CREATE INDEX IF NOT EXISTS idx_sba_student_chapter ON public.student_book_answers(student_name, chapter_id);
CREATE INDEX IF NOT EXISTS idx_sbn_student_chapter ON public.student_book_notes(student_name, chapter_id);
CREATE INDEX IF NOT EXISTS idx_tbc_student_chapter ON public.teacher_book_comments(student_name, chapter_id);

-- Disable RLS to match portal conventions
ALTER TABLE public.interactive_books DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.interactive_book_chapters DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_book_progress DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_book_answers DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_book_notes DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.teacher_book_comments DISABLE ROW LEVEL SECURITY;

-- Seed the 4 grammar book levels
INSERT INTO public.interactive_books (slug, title, subtitle, level_key, level_label, sort_order, cover_color)
VALUES
  ('beginner-grammar', 'Beginner Grammar', 'Foundations of English (A1 / A2)', 'beginner', 'Beginner (A1/A2)', 1, '#4F7FDF'),
  ('intermediate-grammar', 'Intermediate Grammar', 'Fluency & Structure (B1 / B2)', 'intermediate', 'Intermediate (B1/B2)', 2, '#3B6FD4'),
  ('advanced-vol-3', 'Advanced Grammar Vol. 3', 'Mastery & Nuance (C1)', 'advanced_vol_3', 'Advanced Vol. 3', 3, '#2B57B8'),
  ('advanced-alumni-vol-2', 'Advanced Alumni Vol. 2', 'Executive & Idiomatic English (C2)', 'advanced_alumni_vol_2', 'Advanced Alumni Vol. 2', 4, '#1E3F8A')
ON CONFLICT (slug) DO NOTHING;

-- Seed Chapter 1 for Beginner Grammar (ready to test; replace/add chapters when Book 1 is imported)
INSERT INTO public.interactive_book_chapters (book_id, chapter_number, title, subtitle, sections, is_published)
SELECT
  b.id,
  1,
  'Verb To Be & Greetings',
  'Introducing yourself, pronouns, and affirmative/negative sentences',
  $json$[
    {
      "id": "reading-1",
      "type": "reading",
      "title": "Reading",
      "blocks": [
        {
          "id": "r-intro",
          "kind": "dialogue",
          "title": "First Day in Toronto",
          "lines": [
            { "speaker": "Emma", "text": "Hi! My name is Emma. I am from Canada. Are you a new student here?" },
            { "speaker": "Lucas", "text": "Yes, I am! Nice to meet you, Emma. I am Lucas, and I am from Brazil." },
            { "speaker": "Emma", "text": "Welcome to Toronto, Lucas! Our teacher is very friendly, and the classes are fun." },
            { "speaker": "Lucas", "text": "That is great to hear. I am excited to learn!" }
          ]
        }
      ]
    },
    {
      "id": "grammar-1",
      "type": "grammar",
      "title": "Grammar",
      "blocks": [
        {
          "id": "g-expl-1",
          "kind": "explanation",
          "title": "The Verb To Be (am / is / are)",
          "body": "We use the verb **to be** to talk about names, feelings, jobs, and where people are from.\n\n• **I am** (I'm) → I am from Brazil.\n• **You / We / They are** (You're / We're / They're) → They are students.\n• **He / She / It is** (He's / She's / It's) → She is my teacher.",
          "tip": "In casual conversation, native speakers almost always use contractions: I'm, you're, she's, isn't, aren't."
        }
      ]
    },
    {
      "id": "activities-1",
      "type": "activities",
      "title": "Activities",
      "blocks": [
        {
          "id": "ex-pick-1",
          "kind": "exercise",
          "exerciseType": "pick_one",
          "prompt": "1. Choose the correct form of the verb to be:",
          "items": [
            {
              "id": "p1",
              "question": "Lucas ___ from Brazil.",
              "options": ["am", "is", "are"],
              "acceptedAnswers": ["is"],
              "hint": "Use \"is\" for he, she, or it (Lucas = he)."
            },
            {
              "id": "p2",
              "question": "Emma and Lucas ___ in Toronto.",
              "options": ["am", "is", "are"],
              "acceptedAnswers": ["are"],
              "hint": "Two people = plural (they), so use \"are\"."
            },
            {
              "id": "p3",
              "question": "I ___ excited to practice English today!",
              "options": ["am", "is", "are"],
              "acceptedAnswers": ["am"],
              "hint": "Always pair \"I\" with \"am\"."
            }
          ]
        },
        {
          "id": "ex-fill-1",
          "kind": "exercise",
          "exerciseType": "fill_blank",
          "prompt": "2. Fill in the blanks with am, is, are, isn't, or aren't:",
          "items": [
            {
              "id": "f1",
              "template": "Hello! I {{blank}} Sofia, and my brother {{blank}} a doctor.",
              "blanks": [
                { "acceptedAnswers": ["am", "'m"], "hint": "Use \"am\" with I." },
                { "acceptedAnswers": ["is", "'s"], "hint": "\"My brother\" is singular (he)." }
              ]
            },
            {
              "id": "f2",
              "template": "They {{blank}} from London; they {{blank}} from Toronto.",
              "blanks": [
                { "acceptedAnswers": ["aren't", "are not"], "hint": "Negative plural form of to be." },
                { "acceptedAnswers": ["are", "'re"], "hint": "Affirmative plural form." }
              ]
            }
          ]
        },
        {
          "id": "ex-rewrite-1",
          "kind": "exercise",
          "exerciseType": "rewrite",
          "prompt": "3. Rewrite the sentence in the negative form:",
          "items": [
            {
              "id": "rw1",
              "question": "She is a new teacher.",
              "acceptedAnswers": ["She is not a new teacher.", "She isn't a new teacher.", "She's not a new teacher."],
              "hint": "Add \"not\" after \"is\" (or use \"isn't\")."
            }
          ]
        },
        {
          "id": "ex-free-1",
          "kind": "exercise",
          "exerciseType": "free_writing",
          "prompt": "4. Write 3–4 sentences introducing yourself (your name, where you are from, and one thing you like).",
          "placeholder": "Hi! My name is..."
        }
      ]
    },
    {
      "id": "vocabulary-1",
      "type": "vocabulary",
      "title": "Vocabulary",
      "blocks": [
        {
          "id": "v-list-1",
          "kind": "vocabulary",
          "title": "Key Words & Expressions (tap to listen)",
          "items": [
            { "id": "v1", "term": "Nice to meet you", "translation": "Prazer em conhecê-lo(a)", "example": "Hi Lucas! Nice to meet you." },
            { "id": "v2", "term": "Welcome", "translation": "Bem-vindo(a)", "example": "Welcome to Native English!" },
            { "id": "v3", "term": "Friendly", "translation": "Amigável / Simpático(a)", "example": "Our teacher is very friendly." },
            { "id": "v4", "term": "Excited", "translation": "Animado(a) / Empolgado(a)", "example": "I am excited to learn!" }
          ]
        }
      ]
    }
  ]$json$::jsonb,
  true
FROM public.interactive_books b
WHERE b.slug = 'beginner-grammar'
ON CONFLICT (book_id, chapter_number) DO NOTHING;
