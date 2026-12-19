# Academia — Complete Google Stitch Prompt Guide (All 23 Sample Pages)

Use this guide in **Google Stitch** to generate all 23 UI screens for **Academia** with a consistent visual design system, realistic Board Exam data (Class 10 & Class 12), and every required button/workflow from [PROJECT_DETAILS.md](file:///d:/Project/INNOVATION_INDUSTRIES/I)%20CROSS%20INDUSTRY/Academia/PROJECT_DETAILS.md).

---

## 0. Master Design System Prompt (Paste into Stitch Design System / First Screen)

> **Design System & Visual Direction for Academia ("Nordic Fjord & Slate"):**
> - **Product:** Academia — Multi-School Board Examination & Intelligent Question Bank Platform (Classes 10 & 12).
> - **Aesthetic:** Minimalist, calm, Scandinavian-inspired academic SaaS. Flat, architectural surfaces with `1px` borders and **no heavy drop shadows** (`10px–12px` border radius).
> - **Light Mode Palette (Default):**
>   - `#F4F4F1` (**Raw Plaster**): Main page canvas background.
>   - `#E8E8E3` (**Pebble**): Cards, sidebar, modals, and search/input backgrounds.
>   - `#DFDFD9` (**Warm Stone**): Hover states for cards, table rows, and secondary buttons.
>   - `#D6D6CE` (**Subtle Limestone**): `1px` borders and dividers between cards and rows.
>   - `#1E2022` (**Carbon Ink**): Primary headings, main text, primary CTA buttons (with `#F4F4F1` text), and active sidebar items.
>   - `#5C6166` (**Weathered Slate**): Subtitles, labels, timestamps, and inactive icons.
>   - `#3B627E` (**Muted Slate Blue**): Brand accent for progress rings, active chart bars, checked checkboxes, focus rings, and streak badges (pair badges with a `12%` opacity tint `#3B627E1F`).
> - **Dark Mode Palette (Supported Theme Variant):**
>   - `#141516` (**Matte Obsidian**): Main page canvas background.
>   - `#1F2123` (**Graphite**): Cards, sidebar, modals, and search/input backgrounds.
>   - `#292C2F` (**Slate Hover**): Hover states for cards, table rows, and secondary buttons.
>   - `#2E3135` (**Dark Iron**): `1px` borders and dividers between cards and rows.
>   - `#F4F4F1` (**Chalk White**): Primary headings, main text, primary CTA buttons (with `#141516` dark text), and active sidebar items.
>   - `#9BA1A6` (**Mist Gray**): Subtitles, labels, timestamps, and inactive icons.
>   - `#6899BD` (**Soft Glacier**): Brand accent for progress rings, active chart bars, checked checkboxes, focus rings, and streak badges (pair badges with a `15%` opacity tint `#6899BD26`).
> - **Semantic Status Colors:**
>   - **Success:** `#3D6B58` (Light) / `#6CA38B` (Dark)
>   - **Warning:** `#B57B38` (Light) / `#DDA35D` (Dark)
>   - **Error:** `#B84A4A` (Light) / `#D97373` (Dark)
> - **Typography:** `Inter` for UI and body text, `JetBrains Mono` for timers, question numbers, marks, confidence scores, and audit IDs.
> - **App Shell (for all logged-in screens):** Left fixed sidebar (`240px`, `#E8E8E3` Pebble with `1px solid #D6D6CE` right border) with Academia logo, active school badge (e.g., *"Delhi Public Academy · CBSE"*), role pill (`Admin` / `HOD` / `Teacher` / `Student`), navigation links (`#1E2022` active state), and bottom `Logout` button. Top bar (`64px`) with page breadcrumb, quick search (`#E8E8E3` input), notification bell, theme toggle (Light/Dark), and user avatar.
> - **Rules:** Desktop-first (`1440x900`) responsive layout, crisp `1px` dividers, no heavy shadows, high-contrast status pills (`Draft`, `Submitted`, `Approved`, `Rejected`), and exact action buttons as specified.

---

## 1. Authentication (1 Page)

### Page 1: Login Page (`/login`)
**Prompt:**
> Design a clean, trustworthy split-screen login page for **Academia** using the **Nordic Fjord & Slate** palette.
> - **Left Panel (45% width, `#1E2022` Carbon Ink surface with subtle `#3B627E` Muted Slate Blue accent trim):** Academia logo (`#F4F4F1`) and tagline *"Secure Board-Pattern Question Bank & Intelligent Practice for Classes 10 & 12"*, plus 3 concise feature highlights: *School-Isolated Vault*, *AI Extraction & Classification*, *Timed Board Mock Exams*.
> - **Right Panel (55% width, `#E8E8E3` Pebble card with `1px solid #D6D6CE` border centered on `#F4F4F1` Raw Plaster canvas):**
>   - Heading: *"Sign in to Academia"* (`#1E2022`) and subtext *"Access your school's Admin, HOD, Teacher, or Student portal"* (`#5C6166`).
>   - Form fields: **Email or Username** input, **Password** input with eye show/hide toggle (`#3B627E` focus ring), and an inline error alert banner example (*"Invalid credentials. Please check your email and password."* styled with `#B84A4A` Error accent).
>   - Primary full-width button: **`Login`** (`#1E2022` Carbon Ink fill with `#F4F4F1` text).
>   - Secondary link below: **`Forgot Password`** (`#3B627E`) and footer note *"Protected by Argon2 & School-Scoped Access Control"* (`#5C6166`).

---

## 2. Administrator Pages (5 Pages)

### Page 2: Admin Dashboard (`/admin`)
**Prompt:**
> Design the **Administrator Dashboard** for **Academia** using the standard app shell (left sidebar with `Admin` role badge, top bar with *"Admin Dashboard"* breadcrumb).
> - **Top KPI Row (4 cards):**
>   1. *Registered Schools*: `4 / 5` (with progress bar showing 5-school cap).
>   2. *Total Active Users*: `842 / 1,000` (breakdown: 12 Admins/HODs, 68 Teachers, 762 Students).
>   3. *Active Concurrent Exams*: `2 Live` (`64 / 100` active takers).
>   4. *Pending Takedown Requests*: `3 Flagged`.
> - **Quick Action Cards / Navigation Grid:** 4 prominent cards with primary action buttons:
>   - School Management → **`Manage Schools`**
>   - User Management → **`Manage Users`**
>   - Content & Cross-School Sharing → **`Content & Grants`**
>   - System Health & Audit Logs → **`Platform Monitoring`**
> - **Bottom Section (2 columns):** Left: *Recent School Activity & System Health* (API latency `42ms`, Celery Workers `4/4 Online`, PostgreSQL RLS `Active`). Right: *Recent Audit Events* table (Timestamp, Actor, School, Action).
> - Sidebar footer includes **`Logout`** button.

### Page 3: School Management (`/admin/schools`)
**Prompt:**
> Design the **School Management** page for **Academia Admin**.
> - **Header:** Title *"School Management (4 of 5 Schools Registered)"*, **`Return to Dashboard`** ghost button, and primary **`+ Register School`** button.
> - **Main Content (2-column layout):**
>   - **Left (60%): Schools Table** with columns: School Name, School Code, Board (`CBSE`), Enabled Classes (`Class 10`, `Class 12`), Students Count, Status badge (`Active` / `Inactive`), and row actions: **`Edit`** and **`Deactivate / Activate`**.
>   - **Right (40%): Register / Configure School Drawer Card** showing form for School Name, School Code, Board selector (`CBSE`), Class checkboxes (`Class 10`, `Class 12`), **`Configure Board & Classes`** section, and **`Save School`** primary button.

### Page 4: User Management (`/admin/users`)
**Prompt:**
> Design the **User Management** page for **Academia Admin**.
> - **Header:** Title *"User Management (842 / 1,000 Users)"*, buttons: **`Return to Dashboard`**, **`Bulk Import CSV`** (outline), and **`+ Create User`** (primary).
> - **Filter Bar:** Search by name/email, **`Assign School`** filter dropdown (all 5 schools), **`Assign Role`** filter (`Admin`, `HOD`, `Teacher`, `Student`), Status filter (`Active`, `Suspended`).
> - **Users Table:** Name, Email, School, Role badge, Account Status (`Active` / `Suspended`), Last Login, Actions: **`Edit`**, **`Toggle Active/Suspend`**.
> - **Right Slide-Over / Modal Preview:** *"Create / Edit User"* form with Name, Email, **`Assign School`** dropdown, **`Assign Role`** dropdown, Temporary Password, and **`Save User`** button.

### Page 5: Content Management & Cross-School Grants (`/admin/content`)
**Prompt:**
> Design the **Content Management & Cross-School Grants** page for **Academia Admin**.
> - **Header:** Title *"Content Governance & Cross-School Sharing"*, **`Return to Dashboard`** button, and primary **`+ Grant Cross-School Access`** button.
> - **Tabs:** `Takedown Requests (3)` | `Cross-School Content Grants (5)` | `All School Content Status`.
> - **Tab 1 View (Takedown Requests):** Table listing Reported Paper/Question, Source School, Uploader, Reason (*"Out of syllabus / Copyright / Scan illegible"*), Status (`Pending`), and row action buttons: **`Approve Takedown`** (`#B84A4A` error accent) and **`Dismiss Takedown`** (`#DFDFD9` Warm Stone hover secondary), plus top filter **`Review Takedown Requests`**.
> - **Bottom Card (Active Cross-School Grants):** List showing Source School → Target School, Granted Resource/Subject (e.g., *Class 12 Physics PYQ Bank*), Expiry/Granted By, and **`Revoke Grant`** button.

### Page 6: Platform Monitoring & Audit Logs (`/admin/monitoring`)
**Prompt:**
> Design the **Platform Monitoring & Audit Logs** page for **Academia Admin**.
> - **Header:** Title *"Platform Monitoring & Audit Logs"*, **`Return to Dashboard`**, **`Open Grafana/Sentry`** (external link button), and **`Export Audit CSV`** button.
> - **System Health Strip (4 metric cards):** API Avg Response (`38ms`), Celery Worker Queue (`2 jobs`), DB Connections (`24 / 100 pooled`), Error Rate (`0.02%`).
> - **Audit Log Filter Bar:** Date Range picker, School selector, Actor Role selector, Action Type selector (`LOGIN`, `TAKEDOWN`, `GRANT_CREATE`, `PAPER_APPROVE`, `EXAM_SUBMIT`), and **`Filter Logs`** button.
> - **Immutable Audit Log Table:** Log ID (`JetBrains Mono`), Timestamp, Actor, School, Action badge, Target Resource, IP/Status (`200 OK` / `403 Blocked RLS`).

---

## 3. HOD Pages (5 Pages)

### Page 7: HOD Dashboard (`/hod`)
**Prompt:**
> Design the **HOD (Head of Department) Dashboard** for **Academia** (left sidebar with `HOD` role badge, school name *"St. Xavier's High School"*).
> - **Top KPI Cards (3 cards):**
>   1. *Pending Paper Submissions*: `7 Awaiting Review` (`#B57B38` warning badge).
>   2. *Flagged Semantic Duplicates*: `12 Pairs to Review`.
>   3. *School Syllabus Readiness*: `86% Approved` across Class 10 & 12.
> - **Primary Operation Cards:**
>   - Paper Approval Queue → **`Pending Paper Submissions`**
>   - AI Duplicate Resolution → **`Duplicate Review`**
>   - Subject & Topic Analytics → **`Academic Reports`**
> - **Bottom Table:** *Recent Submissions* showing Paper Title, Teacher, Class/Subject, Extracted Questions count, Status pill (`Submitted`), and quick **`Open`** action. Sidebar has **`Logout`**.

### Page 8: Pending Paper Submissions (`/hod/submissions`)
**Prompt:**
> Design the **Pending Paper Submissions** queue page for **Academia HOD**.
> - **Header:** Title *"Pending Paper Submissions"*, **`Return to Dashboard`** button.
> - **Filter Bar:** **`Filter by Subject/Teacher`** controls (Class `10`/`12`, Subject dropdown, Teacher dropdown, Status `Submitted` / `Resubmitted`).
> - **Submissions Table:** Paper Title (e.g., *Class 12 Physics Pre-Board Set A*), Uploaded By (Teacher name), Submitted Date, Total Questions Extracted (`28 Qs`), AI Avg Confidence (`91%`), Duplicate Flags (`2`), Status badge (`Submitted`), and primary row button **`Open Submitted Paper`**.

### Page 9: Paper Review & Approval Screen (`/hod/submissions/:paperId`)
**Prompt:**
> Design a **Split-Screen Paper Review & Approval** page for **Academia HOD**.
> - **Top Sticky Bar:** Paper Title (*"Class 12 Physics Pre-Board 2025"*), Teacher name, Status pill (`Submitted` in `#B57B38`), **`Return to Dashboard`**, **`Flag Question`**, **`Reject with Feedback`** (`#B84A4A` error outline), and **`Approve Paper`** (`#3D6B58` success primary — *"Publish to Approved Question Bank"*).
> - **Left Pane (40%): Original PDF / Scan Viewer** showing page thumbnails and highlighted source region for the selected question (`Source: Page 2, Q4`).
> - **Right Pane (60%): Extracted Questions List** showing each question card with: Question Number (`Q1`, `Q2`...), Marks badge (`3 Marks`), Question Text, Classification pills (`Physics` · `Electrostatics` · `Gauss's Law` · `Medium`), AI Confidence pill (`94%`), and warning tag if a potential duplicate exists.
> - Include a visible modal preview or callout for **`Reject with Feedback`** containing a feedback textarea (*"Q7 marks and chapter tag need correction"*).

### Page 10: Duplicate Review Screen (`/hod/duplicates`)
**Prompt:**
> Design the **Duplicate Review Screen** for **Academia HOD** to resolve AI-flagged semantic duplicates (never auto-deleted).
> - **Header:** Title *"Semantic Duplicate Review (12 Flagged Pairs)"*, **`Return to Dashboard`** button, and info banner: *"AI flags potential duplicates using Sentence Transformers + pgvector. Questions are never automatically deleted."*
> - **Comparison Card Layout (Side-by-Side):**
>   - **Similarity Header:** Cosine Similarity Score (`92% Match — Possible Rewording`), Subject/Chapter badge (`Class 10 Maths · Quadratic Equations`).
>   - **Left Card (Existing Approved Question #Q-1042):** Full question text, marks (`4M`), source paper (*CBSE 2023 Set 2*), approved date.
>   - **Right Card (Newly Submitted Question #Q-2189):** Full reworded question text, marks (`4M`), uploader teacher, extraction confidence (`89%`).
>   - **Action Footer:** **`Inspect Similar Questions`** (expand more matches), **`Retain Both Questions`** (marks as distinct — `#3D6B58` success outline), and **`Flag for Resolution`** (marks as duplicate without deleting — `#B57B38` warning / `#B84A4A` error primary).

### Page 11: Academic Reports (`/hod/reports`)
**Prompt:**
> Design the **Academic Reports** page for **Academia HOD**.
> - **Header:** Title *"School Academic Performance & Learning Gaps"*, **`Return to Dashboard`**, **`Filter by Class/Subject`** dropdowns (`Class 10` / `Class 12`, `All Subjects`), and **`Export Report PDF/CSV`** button.
> - **Top Charts Row (2 cards):**
>   - Left: *Subject-Wise Average Performance* horizontal bar chart (`#3B627E` Muted Slate Blue bars: Physics `74%`, Chemistry `68%`, Maths `61%`, Biology `79%`).
>   - Right: *Chapter & Topic Gap Heatmap* highlighting weak chapters in `#B84A4A` error / `#B57B38` warning tints (e.g., *Optics 48%*, *Organic Reactions 52%*).
> - **Bottom Table:** *Chapter & Topic Gap Breakdown* with columns: Subject, Chapter, Topic, Attempts, Avg Accuracy %, Weak Student Count, and Trend.

---

## 4. Teacher Pages (6 Pages)

### Page 12: Teacher Dashboard (`/teacher`)
**Prompt:**
> Design the **Teacher Dashboard** for **Academia** (left sidebar with `Teacher` role badge).
> - **Top KPI Cards (4 cards):** Uploaded Papers (`14`), Rejected / Needs Correction (`2` in `#B84A4A` error alert), Published Exams (`5`), Subjective Scripts Pending Evaluation (`18`).
> - **Action Toolbar:** **`Upload Paper / Resource`** (primary), **`My Submissions`**, **`Browse Question Bank`**, **`Create Examination`**, **`Evaluate Submissions`**.
> - **Main Grid (2 columns):**
>   - Left: *My Paper Submissions* showing statuses (`Draft`, `Submitted`, `Approved`, `Rejected` with HOD feedback preview and `Fix & Resubmit` link).
>   - Right: *My Examinations & Evaluation Queue* with progress bars (*12/30 evaluated*). Sidebar footer includes **`Logout`**.

### Page 13: Upload Paper & Resource (`/teacher/upload`)
**Prompt:**
> Design the **Upload Paper & Resource** page for **Academia Teacher**.
> - **Header:** Title *"Upload Examination Paper or Study Resource"*, **`Return to Dashboard`** button.
> - **Centered Upload Card:**
>   - **Drag-and-Drop Zone:** Supports PDF, PNG, JPG (max 25 MB) with file-signature validation badge (*"Magic-byte & size validation enabled"*) and **`Select File`** button. Selected file preview row showing `CBSE_Class10_Science_2024.pdf (4.2 MB · Valid PDF)`.
>   - **Metadata Form:** Board (`CBSE`), Class (`Class 10` / `Class 12`), Subject (`Science`), Chapter (`Chemical Reactions`), Topic (optional), Resource Type (`Previous Year Paper`, `Sample Paper`, `Important Questions`, `Study Resource`), Year (`2024`).
>   - **Footer Actions:** **`Cancel`** and primary **`Upload & Process`** button (with note: *"Queued via Celery + PyMuPDF/OCR + AI Classifier"*).

### Page 14: Question Extraction & Correction Screen (`/teacher/papers/:paperId/review`)
**Prompt:**
> Design the **Question Extraction & Correction Screen** for **Academia Teacher** after AI processing completes.
> - **Top Sticky Bar:** Paper Title, Job Status (`AI Extraction Complete · 24 Questions`), **`Return to Dashboard`**, **`Add Missing Question`**, **`Save Correction`**, and primary **`Submit to HOD`** (plus **`Resubmit Paper`** variant badge for rejected papers).
> - **Split Workspace:**
>   - **Left (35%): Source PDF/Image Preview** with page navigation and source bounding reference.
>   - **Right (65%): Editable Question Cards** where the selected card is in edit mode:
>     - Question Number (`Q3`), Marks (`3`), Source Ref (`Page 1, Sec B`).
>     - Editable Question Textarea + **`Edit Question`** toggle on collapsed cards.
>     - AI Classification Dropdowns with confidence badges: Subject (`Physics · 96%`), Chapter (`Current Electricity · 88%`), Topic (`Kirchhoff's Rules · 81%`), Difficulty (`Medium`).
>     - Bottom right of card: **`Save Correction`**.

### Page 15: Approved Question Bank Browser (`/teacher/bank`)
**Prompt:**
> Design the **Approved Question Bank Browser** for **Academia Teacher**.
> - **Header:** Title *"Approved Question Bank"*, **`Return to Dashboard`** button.
> - **Filter Sidebar / Top Filter Bar:** **`Filter`** controls for Board, Class (`10`/`12`), Subject, Chapter, Topic, Difficulty (`Easy`, `Medium`, `Hard`), and **`PYQ` (Previous Year Question)** / `Important Question` toggle chips, plus search bar.
> - **Question Cards Feed:** Each card displays: Approved badge, PYQ tag (`2023 Board`), Class/Subject/Chapter/Topic breadcrumbs, Marks (`5 Marks`), Difficulty pill, full question text, and footer actions: **`View Source`** (opens original paper reference) and **`Report / Request Takedown`**.

### Page 16: Examination Builder (`/teacher/exams/new`)
**Prompt:**
> Design the **Board-Pattern Examination Builder** page for **Academia Teacher**.
> - **Header:** Title *"Create Board-Pattern Examination"*, **`Return to Dashboard`**, **`Save Draft`**, **`Preview Paper`**, and primary **`Publish Examination`**.
> - **Left Panel (40%): Exam Configuration & Chapter Weightage:**
>   - Exam Title, Class (`12`), Subject (`Mathematics`), Total Marks (`80`), Duration (`180 mins`), Server Deadline date/time, Instructions textarea.
>   - *Chapter-Wise Weightage Matrix:* Sliders/inputs for Chapters (e.g., *Calculus 35%*, *Vectors & 3D 18%*, *Probability 12%*) + **`Auto-Assemble by Weightage`** primary AI/rule button.
> - **Right Panel (60%): Assembled Paper Preview:**
>   - Section A (1M MCQs), Section B (2M), Section C (3M), Section D (5M) showing selected questions, running total (`80 / 80 Marks`), and **`Add/Remove Question`** buttons per item.

### Page 17: Subjective Evaluation Screen (`/teacher/exams/:examId/evaluate`)
**Prompt:**
> Design the **Subjective Evaluation Screen** for **Academia Teacher**.
> - **Header:** Exam Title (*"Class 10 Science Mid-Term"*), Student Selector (`Student 14 of 42 — Aarav Sharma`), **`Return to Dashboard`**, and **`Finalize & Publish Results`** button.
> - **3-Column / Split Layout:**
>   - **Left (Question & Marking Rubric):** Question text (`Q12 · 5 Marks`), official Model Answer / Key Points checklist.
>   - **Center (Student Answer Sheet / Typed Response):** Clear display of student's submitted subjective answer with auto-evaluated Objective Score summary badge (`Objective: 18 / 20`).
>   - **Right (Grading Panel):** Marks input (`0` to `5`), Teacher Remarks textarea, **`Save Marks`** button, and **`Next Student`** button.

---

## 5. Student Pages (6 Pages)

### Page 18: Student Dashboard (`/student`)
**Prompt:**
> Design the **Student Dashboard** for **Academia** (left sidebar with `Student` role badge, Class badge `Class 12 · CBSE`).
> - **Welcome Banner:** *"Welcome back, Ananya!"* with quick CTA **`Start Recommended Practice`** and **`Assigned Examinations`**.
> - **Top Cards (3 cards):**
>   1. *Upcoming / Live Exam*: *"Class 12 Physics Mock Test 3"* (Countdown/Due badge) → **`Assigned Examinations`**.
>   2. *Overall Accuracy*: `74%` across 8 attempts → **`Performance Dashboard`**.
>   3. *Weak Topic Alert*: *"Electrostatics — Gauss's Law (45% accuracy)"* → **`Start Recommended Practice`**.
> - **Bottom 2 Columns:**
>   - Left: *AI Recommended Practice Topics* (3 topic cards with explanation pills like *"Low accuracy in recent attempt"*).
>   - Right: *Approved Question Bank Quick Access* (**`Browse Question Bank`**) & *Recent Exam Results*. Sidebar footer includes **`Logout`**.

### Page 19: Assigned Examinations (`/student/exams`)
**Prompt:**
> Design the **Assigned Examinations** page for **Academia Student**.
> - **Header:** Title *"Assigned Examinations"*, **`Return to Dashboard`** button.
> - **Tabs:** `Active & Upcoming (2)` | `Completed / Attempt History (6)`.
> - **Exam Cards Grid:** Each card shows Exam Title, Subject, Class, Total Marks (`80`), Duration (`180 mins`), Server Deadline, Status pill (`Live Now` in `#3D6B58` / `Upcoming` in `#3B627E` / `Submitted` in `#5C6166`), and buttons: **`Select Examination`**, **`View Instructions`** (opens instruction modal with rules & auto-submit policy), **`Start Examination`** (primary `#1E2022` Carbon Ink button), and **`View Attempt History`** on completed cards.

### Page 20: Live Examination Interface (`/student/exams/:examId/take`)
**Prompt:**
> Design a distraction-free **Live Examination Interface** for **Academia Student** (no sidebar, focused full-screen exam mode).
> - **Top Exam Header:** Exam Title (*"Class 12 Physics Board Mock"*), Autosave status indicator (`✓ Autosaved 4s ago` with `#3D6B58` success dot), prominent **Server-Synchronized Countdown Timer** (`01:42:18` in `JetBrains Mono`), **`Review Answers`** button, and **`Submit Examination`** (`#1E2022` Carbon Ink primary or `#B84A4A` final submit confirm).
> - **Main Workspace (Split 75% / 25%):**
>   - **Left (Question Area):** Question Number (`Question 14 of 30`), Marks badge (`3 Marks`), Status badge (`Marked for Review` in `#B57B38`), crisp Question Text, MCQ radio options (or rich textarea for subjective), and bottom action bar with: **`Previous`**, **`Clear Response`**, **`Mark for Review`**, **`Save & Next`**, and **`Next`**.
>   - **Right (Question Navigation Palette):** Numbered grid `1–30` color-coded with legend (`Answered` `#3D6B58`, `Marked for Review` `#B57B38`, `Not Visited` `#DFDFD9`, `Current` `#3B627E` 2px focus border).

### Page 21: Results & Attempt History (`/student/results/:attemptId`)
**Prompt:**
> Design the **Results & Attempt History** page for **Academia Student**.
> - **Header:** Exam Title (*"Class 12 Physics Board Mock — Attempt #1"*), Submitted timestamp, **`Return to Dashboard`**, and primary **`Practice Weak Topics`** button.
> - **Score Summary Banner:** Total Marks (`64 / 80 · 80%`), Objective Marks (`18 / 20`), Subjective Marks (`46 / 60`), Time Taken (`152 mins`).
> - **Topic / Chapter / Subject Breakdown:** Clean horizontal progress bars showing accuracy per chapter (*Electrostatics 45% [Weak]*, *Current Electricity 88%*, *Magnetism 82%*).
> - **Question-by-Question Review Table:** Q#, Topic, Marks Awarded (`3 / 3` or `1 / 3`), Status (`Correct`, `Partial`, `Incorrect`), and **`View Detailed Solutions`** toggle/button per question.

### Page 22: Approved Question Bank & Practice (`/student/bank`)
**Prompt:**
> Design the **Approved Question Bank & Practice** page for **Academia Student**.
> - **Header:** Title *"Approved Question Bank & Self-Practice"*, **`Return to Dashboard`** button.
> - **Cascading Filter Bar:** **`Select Subject`** dropdown (`Physics`, `Chemistry`, `Mathematics`), **`Select Chapter & Topic`** dropdowns, Tag chips (`Previous Year`, `Important Questions`, `Easy/Medium/Hard`), and **`Practice Questions`** primary mode toggle.
> - **Interactive Practice Card Feed:** Each approved question shows source tag (*CBSE 2023 · Approved*), marks, question text, answer input / MCQ options, **`Check Answer`** button, and expandable instant solution + explanation feedback panel.

### Page 23: Performance & AI Recommendations (`/student/performance`)
**Prompt:**
> Design the **Performance & AI Recommendations** page for **Academia Student**.
> - **Header:** Title *"Performance Analytics & AI Practice Recommendations"*, **`Return to Dashboard`** button.
> - **Top Analytics Section (2 cards):**
>   - Left: *Subject & Chapter Mastery Chart* (bar/radar chart across subjects).
>   - Right: *Identified Weak Topics* list with accuracy percentages and board weightage tags.
> - **AI Recommended Practice Queue:** Ranked list of recommended questions/sets from the approved bank. Each recommendation card clearly displays:
>   - Rank badge (`#1 Priority`), Subject/Chapter/Topic, Difficulty, Marks.
>   - **Explainable AI Reason Box:** e.g., *"Recommended because your accuracy in Kirchhoff's Rules is 40% across 2 recent attempts, and this topic carries 8% board weightage"* (or cold-start reason: *"Syllabus starter: high-frequency board foundation topic"*).
>   - Buttons: **`View Why Recommended`** (expands detailed score history breakdown) and **`Start Recommended Practice`** (primary).
