-- Generated from the DeepWork design. Safe to run more than once.
-- Reference data: the service catalogue, the knowledge base and default settings.

INSERT INTO services (code, name, area, price_cents, price_label, days, availability, sort) VALUES ('WEB-001', 'Landing Page', 'Development', 45000, '$450', 5, 'available', 1) ON CONFLICT (code) DO NOTHING;
INSERT INTO services (code, name, area, price_cents, price_label, days, availability, sort) VALUES ('WEB-002', 'Business Website', 'Development', 90000, '$900', 10, 'available', 2) ON CONFLICT (code) DO NOTHING;
INSERT INTO services (code, name, area, price_cents, price_label, days, availability, sort) VALUES ('WEB-003', 'E-commerce Store', 'Development', 240000, '$2,400', 21, 'limited', 3) ON CONFLICT (code) DO NOTHING;
INSERT INTO services (code, name, area, price_cents, price_label, days, availability, sort) VALUES ('WEB-004', 'Custom Web App / MVP', 'Development', NULL, 'Quote', 45, 'limited', 4) ON CONFLICT (code) DO NOTHING;
INSERT INTO services (code, name, area, price_cents, price_label, days, availability, sort) VALUES ('AI-001', 'Website AI Chatbot (RAG)', 'AI', 120000, '$1,200', 14, 'available', 5) ON CONFLICT (code) DO NOTHING;
INSERT INTO services (code, name, area, price_cents, price_label, days, availability, sort) VALUES ('AI-002', 'AI Voice Agent Setup', 'AI', 280000, '$2,800', 21, 'limited', 6) ON CONFLICT (code) DO NOTHING;
INSERT INTO services (code, name, area, price_cents, price_label, days, availability, sort) VALUES ('AI-003', 'AI Workflow Automation', 'AI', 70000, '$700 / workflow', 7, 'available', 7) ON CONFLICT (code) DO NOTHING;
INSERT INTO services (code, name, area, price_cents, price_label, days, availability, sort) VALUES ('AI-004', 'Custom AI / ML Integration', 'AI', NULL, 'Quote', 30, 'limited', 8) ON CONFLICT (code) DO NOTHING;
INSERT INTO services (code, name, area, price_cents, price_label, days, availability, sort) VALUES ('DS-001', 'Business Dashboard (BI)', 'Data', 85000, '$850', 10, 'available', 9) ON CONFLICT (code) DO NOTHING;
INSERT INTO services (code, name, area, price_cents, price_label, days, availability, sort) VALUES ('DS-002', 'Predictive Model', 'Data', 150000, '$1,500', 15, 'available', 10) ON CONFLICT (code) DO NOTHING;
INSERT INTO services (code, name, area, price_cents, price_label, days, availability, sort) VALUES ('DS-003', 'Data Cleaning and ETL', 'Data', 60000, '$600', 7, 'available', 11) ON CONFLICT (code) DO NOTHING;
INSERT INTO services (code, name, area, price_cents, price_label, days, availability, sort) VALUES ('DS-004', 'Data Analysis Report', 'Data', 35000, '$350 / report', 5, 'available', 12) ON CONFLICT (code) DO NOTHING;
INSERT INTO services (code, name, area, price_cents, price_label, days, availability, sort) VALUES ('VID-001', 'Short-form Reel Pack (5)', 'Video', 20000, '$200 / pack', 4, 'available', 13) ON CONFLICT (code) DO NOTHING;
INSERT INTO services (code, name, area, price_cents, price_label, days, availability, sort) VALUES ('VID-002', 'YouTube Video Edit', 'Video', 4000, '$40 / minute', 5, 'available', 14) ON CONFLICT (code) DO NOTHING;
INSERT INTO services (code, name, area, price_cents, price_label, days, availability, sort) VALUES ('VID-003', 'Corporate Promo Video', 'Video', 65000, '$650', 10, 'available', 15) ON CONFLICT (code) DO NOTHING;
INSERT INTO services (code, name, area, price_cents, price_label, days, availability, sort) VALUES ('VID-004', 'Podcast Episode Edit', 'Video', 9000, '$90 / episode', 3, 'available', 16) ON CONFLICT (code) DO NOTHING;
INSERT INTO services (code, name, area, price_cents, price_label, days, availability, sort) VALUES ('ANI-001', '2D Explainer Video', 'Animation', 15000, '$150 / minute', 12, 'available', 17) ON CONFLICT (code) DO NOTHING;
INSERT INTO services (code, name, area, price_cents, price_label, days, availability, sort) VALUES ('ANI-002', 'Logo Animation', 'Animation', 15000, '$150', 4, 'available', 18) ON CONFLICT (code) DO NOTHING;
INSERT INTO services (code, name, area, price_cents, price_label, days, availability, sort) VALUES ('ANI-003', 'Motion Graphics Pack (10)', 'Animation', 40000, '$400 / pack', 7, 'available', 19) ON CONFLICT (code) DO NOTHING;
INSERT INTO services (code, name, area, price_cents, price_label, days, availability, sort) VALUES ('ANI-004', '3D Product Animation', 'Animation', 90000, '$900', 14, 'limited', 20) ON CONFLICT (code) DO NOTHING;
INSERT INTO services (code, name, area, price_cents, price_label, days, availability, sort) VALUES ('GFX-001', 'Logo and Brand Kit', 'Design', 30000, '$300', 7, 'available', 21) ON CONFLICT (code) DO NOTHING;
INSERT INTO services (code, name, area, price_cents, price_label, days, availability, sort) VALUES ('GFX-002', 'Social Media Kit (12)', 'Design', 22000, '$220 / kit', 5, 'available', 22) ON CONFLICT (code) DO NOTHING;
INSERT INTO services (code, name, area, price_cents, price_label, days, availability, sort) VALUES ('GFX-003', 'Pitch Deck Design', 'Design', 35000, '$350 / deck', 6, 'available', 23) ON CONFLICT (code) DO NOTHING;
INSERT INTO services (code, name, area, price_cents, price_label, days, availability, sort) VALUES ('GFX-004', 'Print and Packaging', 'Design', 28000, '$280', 7, 'available', 24) ON CONFLICT (code) DO NOTHING;
INSERT INTO services (code, name, area, price_cents, price_label, days, availability, sort) VALUES ('MOR-001', 'UI/UX Design (8 screens)', 'More', 60000, '$600', 10, 'available', 25) ON CONFLICT (code) DO NOTHING;
INSERT INTO services (code, name, area, price_cents, price_label, days, availability, sort) VALUES ('MOR-002', 'SEO Audit', 'More', 25000, '$250 / audit', 5, 'available', 26) ON CONFLICT (code) DO NOTHING;
INSERT INTO services (code, name, area, price_cents, price_label, days, availability, sort) VALUES ('MOR-003', 'Monthly Maintenance', 'More', 15000, '$150 / month', 3, 'available', 27) ON CONFLICT (code) DO NOTHING;
INSERT INTO services (code, name, area, price_cents, price_label, days, availability, sort) VALUES ('MOR-004', 'Technical Consulting', 'More', 5000, '$50 / hour', 2, 'available', 28) ON CONFLICT (code) DO NOTHING;
INSERT INTO knowledge_docs (title, kind, status, body, chunks, updated_at, updated_by) SELECT 'Refund and payment policy v3', 'Policy', 'Live', 'Payment
- Prices are in US dollars. Every service has a starting price on the public price list.
- A person confirms a fixed, written quote before any work starts. If the scope changes, the customer approves the new price first.
- We take bank transfer. Half of the price (a 50% advance) is paid to start the work, and the rest is paid on delivery.
- Fin, the phone assistant, never asks for card details or passwords.

Refunds
- The advance is refundable in full before work begins, less any third-party costs (for example stock footage or fonts we already bought).
- After work has started, refunds are decided case by case by the owner, Amina Khan. Fin hands these requests to a person.

Discounts
- Discounts and special prices are agreed by a person, never by Fin.
', 6, now() - interval '120 minutes', 'Amina Khan' WHERE NOT EXISTS (SELECT 1 FROM knowledge_docs WHERE title = 'Refund and payment policy v3');
INSERT INTO knowledge_docs (title, kind, status, body, chunks, updated_at, updated_by) SELECT 'Services FAQ', 'FAQ', 'Live', 'What DeepWork does
- We build websites, web apps, AI chatbots and phone agents, dashboards and data tools, and we edit video, animate and design brands.
- We build responsive websites and web apps that work well on phones and desktops.

Delivery times
- Most projects take 5 to 21 working days after the 50% advance is paid. A landing page takes about 5 days, a business website about 10 days and an e-commerce store about 21 days.
- Rush delivery is about 40% faster for 25% more, when the team has room. Rush dates are always confirmed by a person.

Revisions and fixes
- Design, video and animation projects include two rounds of revisions after the first version, at no extra cost.
- If something we built breaks within thirty days of delivery, we fix it free.
- Extra changes beyond the included rounds are quoted separately.

Chatbots and AI
- A website AI chatbot answers visitors only from the customer''s own pages and documents (FAQs, price lists, policies as PDF or Word files).
- An AI phone agent like Fin costs $2,800 and takes about three weeks, including the phone number setup and a dashboard.

Ownership
- Source files, code and footage belong to the customer on final payment.
', 24, now() - interval '120 minutes', 'Amina Khan' WHERE NOT EXISTS (SELECT 1 FROM knowledge_docs WHERE title = 'Services FAQ');
INSERT INTO knowledge_docs (title, kind, status, body, chunks, updated_at, updated_by) SELECT 'Company profile', 'Company', 'Live', 'DeepWork is a small studio in Clifton, Karachi, Pakistan. Amina Khan and Usman Raza started it in 2021 as two freelancers taking website jobs from a shared desk.

The team
- Amina Khan, owner and coordinator
- Usman Raza, lead engineer
- Zara Hussain, AI engineer
- Faisal Iqbal, data scientist
- Mahnoor Ali, video editor
- Ahsan Sheikh, motion designer
- Laiba Noor, graphic designer
- Fin, the automated phone assistant

Fin answers the phone at any hour, every day. Fin says it is an automated assistant at the start of every call and that the call is recorded. Recordings are kept for 90 days, then deleted.

Studio hours (Pakistan time): Monday to Friday 09:00 to 18:00, Saturday 10:00 to 15:00, closed on Sunday. Fin still takes orders and answers questions when the studio is closed.

Phone: +92 21 0000 0000. We work with clients across Pakistan and abroad, mostly over calls and email, and bill in US dollars. Visits to the studio are optional.

Every order, by phone or on the web, gets a confirmation email with its order number. A person reviews every order within one working day, and one coordinator keeps the customer posted until delivery.
', 9, now() - interval '4320 minutes', 'Amina Khan' WHERE NOT EXISTS (SELECT 1 FROM knowledge_docs WHERE title = 'Company profile');
INSERT INTO knowledge_docs (title, kind, status, body, chunks, updated_at, updated_by) SELECT 'Website FAQs (12)', 'FAQ', 'Live', 'Is Fin a real person? No. Fin is an automated assistant and says so at the start of every call. If you ask for a person, or Fin is unsure, the call goes to our team.
What does a project cost? Every service has a starting price on the pricing page. Fin quotes from the same list, and a person confirms the final quote before work starts.
How fast do you reply? Calls are answered straight away at any hour. Messages, emails, written briefs and phone orders get a reply from a person within one working day, usually the same day.
Can I change my order after the call? Yes. Reply to your confirmation email, or call again with your order number and Fin will find it.
Do you work with clients outside Pakistan? Yes. We work across time zones and bill in US dollars.
Can I get a price before I commit? Yes. Fin quotes from the public price list during the call, and a person confirms a written, fixed price before any work starts.
What should I have ready before I call? Just a rough idea of what you need, who it is for and when you need it. Examples you like help, but are not required.
How do I track my order? Use the order number from your confirmation email (for example DW-2026-0042) on the Track your order page, or ask Fin.
Can someone call me back? Yes. Book a call-back on the website and pick a time on a working day.
Where are you based? In Clifton, Karachi, Pakistan. Most of our work happens over calls and email, so you never need to visit.
Who owns the work? You do. Source files, code and footage are yours on final payment.
How do I pay? By bank transfer: half to start, the rest on delivery.
', 12, now() - interval '1440 minutes', 'Laiba Noor' WHERE NOT EXISTS (SELECT 1 FROM knowledge_docs WHERE title = 'Website FAQs (12)');
INSERT INTO knowledge_docs (title, kind, status, body, chunks, updated_at, updated_by) SELECT 'Supplier terms.pdf', 'Other', 'Needs approval', 'Terms for outside suppliers: stock footage, music and font licences are bought per project and passed on at cost. Hosting providers are billed monthly. These terms are for the team only and are not shared with customers.
', 5, now() - interval '30 minutes', 'Usman Raza' WHERE NOT EXISTS (SELECT 1 FROM knowledge_docs WHERE title = 'Supplier terms.pdf');
INSERT INTO knowledge_docs (title, kind, status, body, chunks, updated_at, updated_by) SELECT 'Pricing sheet (old)', 'Pricing', 'Archived', 'Old price list, replaced on 10 Nov. Do not quote from this sheet.
', 4, now() - interval '24480 minutes', 'Amina Khan' WHERE NOT EXISTS (SELECT 1 FROM knowledge_docs WHERE title = 'Pricing sheet (old)');
INSERT INTO app_settings (key, value, updated_by) VALUES ('agent', '{"rules": [{"code": "E1", "title": "Low speech confidence", "desc": "Speech stays unclear below this score for 2 turns", "value": 0.6, "min": 0.3, "max": 0.9, "step": 0.05, "unit": "", "n": 2}, {"code": "E2", "title": "Repeated misunderstanding", "desc": "Fin has to ask for the same detail again", "value": 3, "min": 1, "max": 6, "step": 1, "unit": " re-asks", "n": 0}, {"code": "E3", "title": "Caller asks for a person", "desc": "Any clear request goes straight to a person", "value": null, "min": 0, "max": 0, "step": 0, "unit": "", "n": 2}, {"code": "E4", "title": "Out of scope", "desc": "Refunds, discounts, complaints, NDAs, legal or safety matters, rush dates", "value": "topics", "min": 0, "max": 0, "step": 0, "unit": "", "n": 7}, {"code": "E5", "title": "Knowledge gap", "desc": "The knowledge base has no answer above the match score", "value": 2, "min": 1, "max": 6, "step": 1, "unit": " misses", "n": 2}, {"code": "E6", "title": "Service we don''t offer", "desc": "The caller keeps asking for something outside the catalogue", "value": 3, "min": 1, "max": 6, "step": 1, "unit": " asks", "n": 0}, {"code": "E7", "title": "Angry or abusive caller", "desc": "Angry or abusive turns in a row", "value": 2, "min": 1, "max": 6, "step": 1, "unit": " turns", "n": 2}, {"code": "E8", "title": "Large order", "desc": "Over this total or 20 items, checked before the read-back", "value": 5000, "min": 1000, "max": 20000, "step": 500, "unit": "", "n": 1}, {"code": "E9", "title": "Silence or poor line", "desc": "No clear speech for this long, twice", "value": 10, "min": 3, "max": 30, "step": 1, "unit": " s", "n": 0}, {"code": "E10", "title": "Technical problem", "desc": "Speech, AI or database failure not recovered in 5 seconds", "value": null, "min": 0, "max": 0, "step": 0, "unit": "", "n": 0}], "voice": "Warm", "speed": 100, "traits": [2, 1, 1], "langs": ["English", "Urdu"], "greeting": "Thanks for calling DeepWork. I''m Fin, an automated assistant, and this call may be recorded. How can I help you today?", "version": 7}'::jsonb
  -- the versions from the design, dated relative to the day the database is set up
  || jsonb_build_object('version_history', jsonb_build_array(
       jsonb_build_array(7, to_char((now() - interval '3 days') AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS') || '+00:00', 'Amina Khan', 'Raised E8 limit to $5,000'),
       jsonb_build_array(6, to_char((now() - interval '6 days') AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS') || '+00:00', 'Amina Khan', 'Greeting wording'),
       jsonb_build_array(5, to_char((now() - interval '14 days') AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS') || '+00:00', 'Amina Khan', 'E1 down to 2 turns'))),
  'Amina Khan') ON CONFLICT (key) DO NOTHING;
INSERT INTO app_settings (key, value, updated_by) VALUES ('business', '{"days": [[1, "09:00", "18:00"], [1, "09:00", "18:00"], [1, "09:00", "18:00"], [1, "09:00", "18:00"], [1, "09:00", "18:00"], [1, "10:00", "15:00"], [0, "09:00", "18:00"]], "alerts": [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 1, 0], [1, 0, 0]], "roles": ["Owner", "Staff", "Staff"], "invites": [], "team": [{"name": "Amina Khan", "email": "owner@deepwork.example", "role": "Owner"}, {"name": "Usman Raza", "email": "usman@deepwork.example", "role": "Staff"}, {"name": "Laiba Noor", "email": "laiba@deepwork.example", "role": "Staff"}]}'::jsonb, 'Amina Khan') ON CONFLICT (key) DO NOTHING;
INSERT INTO app_settings (key, value, updated_by) VALUES ('website', '{"hl": "Ring once. Your project is on our desk before you hang up.", "sub": "We build software, AI, data tools, films, animation and brands. Our phone assistant, Fin, takes your order while you talk.", "phone": "+92 21 0000 0000", "tg": {"live": true, "work": true, "est": true, "banner": false}, "bannerText": "Holiday hours: people are away 25 December. Fin still takes orders.", "history": [["Hero headline and phone number", "20 Nov, Amina Khan"], ["Added Raast Pay to Recent work", "14 Nov, Laiba Noor"], ["New pricing for video editing", "2 Nov, Amina Khan"]]}'::jsonb, 'Amina Khan') ON CONFLICT (key) DO NOTHING;
