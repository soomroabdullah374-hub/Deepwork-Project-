/** What each service's page says, as the design writes it. */
import type { Area } from './services';

export type Unit = { label: string; min: number; max: number; start: number; /** working days for each one after the first */ more: number; one: string; many: string };
export type Detail = { lede: string; /** who it is right for */ good: string[]; /** when another service fits better */ other: [why: string, code: string][]; /** sold by the piece */ unit?: Unit };

export const DETAILS: Record<string, Detail> = {
  'WEB-001': {
    lede: 'We write, design and build a single fast page around your offer, with a form that sends every enquiry straight to your inbox.',
    good: ['You sell one main thing and want enquiries for it', 'You need to be live within a week', 'You are running ads and need a page to send people to'],
    other: [['You need several pages for your team, prices and news', 'WEB-002'], ['You want people to buy and pay online', 'WEB-003']],
  },
  'WEB-002': {
    lede: 'Up to eight pages on a simple editor. Change prices, photos and opening hours yourself, whenever you need to.',
    good: ['You want a proper home online with several pages', 'Your team needs to change prices and photos without a developer', 'People look you up before they call or visit'],
    other: [['You only need one page for one offer', 'WEB-001'], ['You want to sell products online', 'WEB-003']],
  },
  'WEB-003': {
    lede: 'Products, cart, card and cash-on-delivery payments, and order emails to you and your customer.',
    good: ['You have products with prices and stock', 'You want card and cash-on-delivery payments', 'You are ready to pack and send orders'],
    other: [['You sell services, not products', 'WEB-002'], ['You need custom features like bookings or subscriptions', 'WEB-004']],
  },
  'WEB-004': {
    lede: 'We scope it with you first, then build the smallest version that proves it works, and grow it from there.',
    good: ['Your idea needs logins, data and custom screens', 'You want to test it with real users quickly', 'No ready-made tool does what you need'],
    other: [['You only need a website', 'WEB-002'], ['You only need to automate one task', 'AI-003']],
  },
  'AI-001': {
    lede: "We train it on your own pages and documents. It answers visitors at any hour, shows where each answer came from, and hands over to a person when it isn't sure.",
    good: ['Visitors ask the same questions again and again', 'Your answers are already on your site or in documents', 'Messages arrive after you close'],
    other: [['Most of your customers phone rather than type', 'AI-002'], ['You want tasks done, like filing orders, not answers given', 'AI-003']],
  },
  'AI-002': {
    lede: 'Like Fin, it answers every call, takes orders and bookings in plain words, and passes the caller to a person when it should.',
    good: ['You miss calls when the team is busy', 'Callers mostly order, book or ask simple questions', 'You want calls answered at night and on holidays'],
    other: [['Your customers write rather than call', 'AI-001'], ['Each call needs a long expert conversation', 'MOR-004']],
  },
  'AI-003': {
    lede: 'We connect the apps you already use, so a repetitive task runs by itself and only asks you when something needs a person.',
    good: ['Someone copies the same details between apps every day', 'The task follows clear rules', 'Mistakes in that copying cost you money'],
    other: [['The task needs judgement every time', 'AI-004'], ['You want to answer customer questions', 'AI-001']],
    unit: { label: 'Workflows', min: 1, max: 10, start: 2, more: 3, one: 'workflow', many: 'workflows' },
  },
  'AI-004': {
    lede: 'From sorting support tickets to forecasting stock, we build, test and explain a model that fits how your business works.',
    good: ['You have at least a year of your own data', 'You want predictions or sorting, not just reports', 'Ready-made AI tools have not fit'],
    other: [['You only want to see your numbers clearly', 'DS-001'], ['You need a quick answer to one question', 'DS-004']],
  },
  'DS-001': {
    lede: 'We connect your sales, stock and ads and refresh them automatically, so the morning check takes one minute.',
    good: ['You check the same numbers every morning', 'Your data sits in several places', 'Your team should see the same figures'],
    other: [['You want to know what happens next', 'DS-002'], ['Your data is messy and spread over many sheets', 'DS-003']],
  },
  'DS-002': {
    lede: 'We learn from your past sales, seasons and promotions, then forecast what is coming, with an honest range around each number.',
    good: ['You order stock or plan staff in advance', 'You have at least a year of sales history', 'Guessing wrong costs you money'],
    other: [["You first need to see today's numbers", 'DS-001'], ['You need a one-off answer, not a model', 'DS-004']],
  },
  'DS-003': {
    lede: 'We merge, de-duplicate and fix formats, then set it to refresh, so every report starts from the same numbers.',
    good: ['The same data lives in several spreadsheets', 'Numbers disagree between reports', 'You plan a dashboard or forecast next'],
    other: [['Your data is already clean and in one place', 'DS-001'], ['You have just one question to answer', 'DS-004']],
  },
  'DS-004': {
    lede: 'Tell us what you need to decide. We dig through the data and write up what we found in plain words, with the charts that prove it.',
    good: ['You have one decision to make soon', 'You need the answer in plain words', 'You want charts you can share'],
    other: [['You want numbers to check every day', 'DS-001'], ['You need forecasts that keep updating', 'DS-002']],
    unit: { label: 'Reports', min: 1, max: 6, start: 1, more: 3, one: 'report', many: 'reports' },
  },
  'VID-001': {
    lede: 'We turn your raw clips into vertical videos with a strong first second, bold captions and the right length for each platform.',
    good: ['You post on Instagram, TikTok or YouTube Shorts', 'You have raw clips but no time to edit', 'You want a steady posting rhythm'],
    other: [['You need one long video edited', 'VID-002'], ['You want a polished brand film', 'VID-003']],
    unit: { label: 'Packs of 5 reels', min: 1, max: 8, start: 2, more: 2, one: 'pack', many: 'packs' },
  },
  'VID-002': {
    lede: 'Cuts on the beat, matched colour, clean sound and titles, priced by the finished minute.',
    good: ['You film long videos regularly', 'You want people to watch to the end', 'You need captions and chapters'],
    other: [['You only post short vertical clips', 'VID-001'], ['Your show is mostly audio', 'VID-004']],
    unit: { label: 'Finished minutes', min: 1, max: 60, start: 12, more: 0.25, one: 'minute', many: 'minutes' },
  },
  'VID-003': {
    lede: 'We shape your footage, interviews and logo into a short film for your website, pitch meetings and events.',
    good: ['You need one film for your website and pitches', 'You have footage of your team and work', 'You want people to understand you in 90 seconds'],
    other: [['You have no footage yet', 'ANI-001'], ['You need many short clips for social media', 'VID-001']],
  },
  'VID-004': {
    lede: 'We clean the audio, cut the long pauses, add chapter marks and make a video version for YouTube.',
    good: ['You record a regular show', 'Your audio has noise or long pauses', 'You want a YouTube version too'],
    other: [['Your show is mainly video', 'VID-002'], ['You need short clips to promote it', 'VID-001']],
    unit: { label: 'Episodes', min: 1, max: 12, start: 4, more: 1, one: 'episode', many: 'episodes' },
  },
  'ANI-001': {
    lede: 'We write the script, draw the scenes and animate them, so a complicated idea feels simple.',
    good: ['Your product is hard to explain in words', 'You have no footage to film', 'You want a video for your homepage'],
    other: [['You only need your logo animated', 'ANI-002'], ['You have real footage to use', 'VID-003']],
    unit: { label: 'Minutes of animation', min: 1, max: 5, start: 2, more: 5, one: 'minute', many: 'minutes' },
  },
  'ANI-002': {
    lede: 'A short reveal for video intros, ads and social posts, delivered in every size you need.',
    good: ['You have a logo and you post video', 'You want a polished intro and outro', 'You need it in several sizes'],
    other: [["You don't have a logo yet", 'GFX-001'], ['You need full titles and transitions', 'ANI-003']],
  },
  'ANI-003': {
    lede: 'Lower thirds, transitions and title cards in your colours and fonts, ready to drop into any edit.',
    good: ['You or your editor publish video often', 'You want every video to look on brand', 'You need name strips and title cards'],
    other: [['You only need one logo intro', 'ANI-002'], ['You want the videos edited too', 'VID-002']],
    unit: { label: 'Packs of 10 items', min: 1, max: 5, start: 1, more: 3, one: 'pack', many: 'packs' },
  },
  'ANI-004': {
    lede: 'A photoreal turntable or exploded view, built from your photos or CAD files, for your store and ads.',
    good: ['You sell a physical product', "Photos don't show how it works", 'You need visuals before the product is made'],
    other: [['A drawn explainer would do the job', 'ANI-001'], ['You only need product photos for a shop', 'WEB-003']],
  },
  'GFX-001': {
    lede: 'Logo, colours, fonts and a one-page guide, so everything you make from now on looks like it came from one place.',
    good: ['You are starting out or changing your look', 'Your materials all look different', 'You want a guide others can follow'],
    other: [['You already have a logo and only need posts', 'GFX-002'], ['You need packaging artwork', 'GFX-004']],
  },
  'GFX-002': {
    lede: 'On-brand templates for offers, quotes and announcements. Change the words in Canva and post.',
    good: ['You post several times a week', 'You want to edit posts yourself in Canva', 'Your feed looks inconsistent'],
    other: [["You don't have brand colours or a logo yet", 'GFX-001'], ['You want video posts', 'VID-001']],
    unit: { label: 'Kits of 12 posts', min: 1, max: 4, start: 1, more: 2, one: 'kit', many: 'kits' },
  },
  'GFX-003': {
    lede: 'Up to fifteen slides, with charts redrawn so investors understand them at a glance.',
    good: ['You are raising money or pitching a big client', 'Your numbers are hard to follow', 'Your current slides are crowded'],
    other: [['You need the analysis behind the numbers first', 'DS-004'], ['You need brand basics first', 'GFX-001']],
    unit: { label: 'Decks', min: 1, max: 3, start: 1, more: 3, one: 'deck', many: 'decks' },
  },
  'GFX-004': {
    lede: 'Labels, boxes, flyers and cards, set up correctly for your printer, with a proof before anything is printed.',
    good: ['You sell a product on a shelf', 'You need labels, boxes or flyers', 'You want files set up right for the printer'],
    other: [['You need a logo first', 'GFX-001'], ['You only need online posts', 'GFX-002']],
  },
  'MOR-001': {
    lede: 'We design clickable app or web screens, test them with real people and fix what confuses them before anything is built.',
    good: ['You are about to build an app or website', 'People get stuck in your current one', 'You want screens tested before any code'],
    other: [['You need it built, not only designed', 'WEB-004'], ['You just need a simple website', 'WEB-002']],
    unit: { label: 'Sets of 8 screens', min: 1, max: 6, start: 2, more: 5, one: 'set', many: 'sets' },
  },
  'MOR-002': {
    lede: 'We check your site the way a search engine does, then list the fixes in the order that will help most.',
    good: ['Few people find you on Google', 'You already have a website', 'You want to know which fixes matter most'],
    other: [["You don't have a website yet", 'WEB-002'], ['You want someone to keep fixing things every month', 'MOR-003']],
    unit: { label: 'Websites audited', min: 1, max: 5, start: 1, more: 2, one: 'website', many: 'websites' },
  },
  'MOR-003': {
    lede: 'Updates, backups, uptime checks and small changes, so the site keeps working while you run the business.',
    good: ['No one looks after your site today', 'You change prices or hours often', 'You want backups and updates handled'],
    other: [['You need a one-off search check', 'MOR-002'], ['You need a new website', 'WEB-002']],
    unit: { label: 'Months', min: 1, max: 24, start: 6, more: 0, one: 'month', many: 'months' },
  },
  'MOR-004': {
    lede: 'Bring a plan, a quote or a stack you are unsure about. We look at it with you and tell you plainly what we would change.',
    good: ['You have a plan or a quote to check', 'You want a senior opinion quickly', 'You need a second view on your tech choices'],
    other: [['You want us to build it', 'WEB-004'], ['You want a full search review', 'MOR-002']],
    unit: { label: 'Hours', min: 1, max: 40, start: 4, more: 0, one: 'hour', many: 'hours' },
  },
};

/** Often added with the services of an area. */
export const ADDED: Record<Area, [code: string, why: string][]> = {
  Development: [
    ['AI-001', 'Answers visitors from your new pages, day and night.'],
    ['MOR-002', 'Checks that search engines can read the new site.'],
    ['GFX-001', 'A logo and colours, if you are starting fresh.'],
  ],
  AI: [
    ['MOR-003', 'Keeps answers current when your prices or hours change.'],
    ['WEB-002', 'A proper home for it, if your site needs a refresh.'],
    ['DS-001', 'See what people ask most, on one screen.'],
  ],
  Data: [
    ['AI-003', 'Turn what the data says into automatic actions.'],
    ['AI-004', 'Go from describing the past to predicting it.'],
    ['GFX-003', 'Present the findings to investors or your board.'],
  ],
  Video: [
    ['ANI-002', 'A short logo reveal to open every video.'],
    ['GFX-002', 'Matching post templates for the same campaign.'],
    ['ANI-003', 'Titles and transitions in your brand.'],
  ],
  Animation: [
    ['VID-001', 'Cut the animation into reels for social media.'],
    ['VID-003', 'Combine it with real footage of your team.'],
    ['GFX-001', 'Set the colours and fonts the animation uses.'],
  ],
  Design: [
    ['WEB-001', 'Put the new brand on a page that sells.'],
    ['ANI-002', 'Bring the new logo to life for video.'],
    ['MOR-001', 'Carry the look into your app screens.'],
  ],
  More: [
    ['WEB-002', 'Rebuild what the review found, properly.'],
    ['AI-001', 'Answer visitor questions automatically.'],
    ['DS-001', 'Track the fixes with live numbers.'],
  ],
};

/** How the work goes, and what the customer brings to each step. */
export const STEPS: Record<Area, [title: string, text: string, need: string][]> = {
  Development: [
    ['Kick-off call', 'We agree the pages, the look and what each page must get visitors to do.', 'Thirty minutes and any websites you like the look of.'],
    ['Words and layout', 'We write the copy with you and sketch every page.', 'Your logo, photos, prices and contact details.'],
    ['First version', 'You get a private link to click through on your phone and laptop.', 'An hour to try it and note anything that feels off.'],
    ['Fixes and checks', 'We fix what you flagged and test speed, forms and every screen size.', 'A yes on the final words.'],
    ['Launch', 'We connect your domain, switch it on and show you how to edit it.', 'Access to your domain, or the person who manages it.'],
  ],
  AI: [
    ['Kick-off call', 'We agree what it should and should not answer, its tone, and where it hands over to a person.', 'Thirty minutes and the questions customers ask you most.'],
    ['Knowledge gathered', 'We collect your pages, price lists and documents into a searchable knowledge base.', 'Any documents that are not on your website yet.'],
    ['First version', 'You get a private version to try. Every answer shows its source.', 'An hour to test it and tell us where an answer is wrong.'],
    ['Testing and fixes', 'We fix what you flagged and test it against tricky questions, including ones it should refuse.', 'Nothing, unless we need a decision on an edge case.'],
    ['Launch', 'We switch it on and show your team how to read the log.', 'Access to your website, phone line or apps.'],
  ],
  Data: [
    ['Question agreed', 'We pin down the decision the data has to help with, in one sentence.', 'Thirty minutes and the question you most want answered.'],
    ['Data access', 'We connect to your sheets, shop or database with read-only access.', 'Read-only access, or exports of the files.'],
    ['First results', 'We share the first charts and what they seem to say.', 'An hour to tell us what surprises you.'],
    ['Checks', 'We check the numbers against what you know and fix what does not add up.', 'Answers on anything that looks odd.'],
    ['Handover', 'You get the final dashboard, model or report, and a walkthrough call.', 'Half an hour for the walkthrough.'],
  ],
  Video: [
    ['Brief', 'We agree the length, the style and where the video will be posted.', 'Examples of videos you like.'],
    ['Footage in', 'We sort your clips and pick the best moments.', 'Your raw footage, music preferences and logo.'],
    ['First cut', 'You get a first cut to watch, with comments on the timeline.', 'Notes on anything to cut, keep or change.'],
    ['Changes', 'We make your changes and finish colour, sound and captions.', 'A final yes.'],
    ['Final files', 'You get every size you need, ready to post.', 'Nothing. Post it.'],
  ],
  Animation: [
    ['Brief', 'We agree what the animation must show and how long it runs.', 'Your brand files and a few examples you like.'],
    ['Script and style', 'We write the script and draw style frames so you see the look first.', 'Approval of the script and one style frame.'],
    ['Animatic', 'A rough moving version with timing and voice, to fix the story early.', 'Notes on pace and wording.'],
    ['Animation', 'We animate every scene, add sound and polish the motion.', 'Nothing, unless we need a decision.'],
    ['Final files', 'You get files for web, social and presentations.', 'Nothing. Use it everywhere.'],
  ],
  Design: [
    ['Brief', 'We talk about your business, your customers and what the design must do.', 'Thirty minutes and anything you already have.'],
    ['First concepts', 'We show two or three different directions, each with a reason.', 'Pick one, or tell us what to mix.'],
    ['Chosen direction', 'We develop the direction you picked across real examples.', 'Notes on what to change.'],
    ['Refinement', 'We refine the details and check everything prints and displays correctly.', 'A final yes.'],
    ['Final files', 'You get every file, editable sources and a short guide.', 'Nothing. Start using it.'],
  ],
  More: [
    ['Kick-off', 'We agree what to look at and what a good result means for you.', 'Thirty minutes and access where needed.'],
    ['Review', 'We go through your site, app or plan carefully, step by step.', 'Nothing, unless we have a question.'],
    ['Findings', 'We write up what we found, most important first.', 'Time to read it.'],
    ['Walkthrough', 'We go through the findings with you on a call and answer questions.', 'Thirty minutes.'],
    ['Next steps', 'You get the fix list, with prices if you want us to do the work.', 'A decision on what to do next.'],
  ],
};

export const GETS: Record<Area, string[]> = {
  Development: [
    'A site built for phones first, then desktop',
    'Pages that load in under two seconds',
    'A contact form that emails you every enquiry',
    'Search engine basics and a sitemap',
    'Two rounds of changes after the first version',
    'Thirty days of fixes after launch, free',
  ],
  AI: [
    'Set up where your customers are: website, phone line or apps',
    'Answers grounded in your own material, with the source shown',
    'A hand-over to a person when it is unsure or asked',
    'A log of every conversation or run, which you can export',
    'Two rounds of changes after the first version',
    'Thirty days of fixes after launch, free',
  ],
  Data: [
    'A plain-words summary of what the data says',
    'Charts you can read without a data background',
    'The cleaned data, yours to keep',
    'Automatic refresh where your sources allow it',
    'A walkthrough call to go through the results',
    'Thirty days of questions answered, free',
  ],
  Video: [
    'Edited files in every size you need',
    'Captions burned in, plus a separate caption file',
    'Colour matched across every shot',
    'Music licensed for commercial use',
    'Two rounds of changes',
    'The project files, if you want them',
  ],
  Animation: [
    'Style frames to approve before we animate',
    'Smooth motion at 60 frames per second',
    'Files for web, social and presentations',
    'Sound design and licensed music',
    'Two rounds of changes',
    'The source files, yours to keep',
  ],
  Design: [
    'Two or three first concepts to choose from',
    'Files ready for print and screen',
    'Editable source files',
    'A short guide to using what we made',
    'Two rounds of changes',
    'A print check before anything goes out',
  ],
  More: [
    'A written summary in plain words',
    'Fixes listed in order of impact',
    'A call to walk you through it',
    'Before-and-after numbers where we can measure them',
    'Clear next steps, with prices if you want us to do them',
    'Follow-up questions answered for thirty days',
  ],
};
export const YOUTUBE_GETS = [
  'Pauses, repeats and false starts cut out',
  'Chapters marked so viewers can jump to what they need',
  'Colour matched across every camera and phone',
  'Voice cleaned: noise removed and levels evened',
  'Titles, name strips and captions in English or Urdu',
  'Two rounds of changes, then a file ready to upload',
];

export const QUESTIONS: Record<Area, [question: string, answer: string][]> = {
  Development: [
    ['Can I edit the website myself?', 'Yes. We build it on a simple editor and show you how to change words, photos and prices on the launch call.'],
    ['Do you handle hosting and the domain?', 'We can. We set up hosting and connect your domain, and you stay the owner of both.'],
    ["What if I don't have the words or photos yet?", 'We write the words with you, and use good stock photos until you have your own.'],
    ['Who owns the website?', 'You do: the design, the content and the code.'],
  ],
  AI: [
    ['Will it make things up?', 'It answers only from the material we give it. When the answer is not there, it says so and offers to pass the question to a person.'],
    ['Which languages does it speak?', 'English and Urdu by default. Tell us on the kick-off call if your customers use other languages and we will test those too.'],
    ['Who owns the content?', 'You do. Your documents, the knowledge base and the logs are yours to keep or move.'],
    ['What does it cost to run?', 'Hosting and AI usage for a small business usually fit inside the Monthly Maintenance plan. We tell you before anything changes.'],
  ],
  Data: [
    ['Is my data safe with you?', 'We ask for read-only access, keep it on secure servers and delete our copies when the work ends.'],
    ['What if my data is messy?', 'Most data is. Cleaning it is part of the work, and we tell you what we fixed.'],
    ['Which tools do you work with?', 'Excel, Google Sheets, SQL databases, Shopify, Power BI and most tools that can export a file.'],
    ['Will I understand the results?', 'Yes. Every chart comes with a sentence that says what it means for your decision.'],
  ],
  Video: [
    ['What should I send you?', 'Your raw clips, your logo and a few videos you like. A shared folder link is fine.'],
    ['How many changes can I ask for?', 'Two rounds are included. Small fixes after that are free for a week.'],
    ['Can you add captions in Urdu?', 'Yes. Captions in English, Urdu or both, at no extra cost.'],
    ['Who owns the music?', 'We use music licensed for commercial use, so you can post it anywhere.'],
  ],
  Animation: [
    ['Do I need a script?', 'No. We write it with you after a short call about what you want to explain.'],
    ['Can it match my brand?', 'Yes. We use your colours, fonts and logo, and show style frames before we animate.'],
    ['What files do I get?', 'MP4 for web and social, plus transparent versions where it helps.'],
    ['Can you add a voiceover?', 'Yes, in English or Urdu, from a professional voice artist.'],
  ],
  Design: [
    ['How many concepts will I see?', 'Two or three different directions, each explained in a sentence or two.'],
    ['Do I get the source files?', 'Yes. Editable files for everything we make, yours to keep.'],
    ['Can you work with my printer?', "Yes. We set up the files to your printer's specification and check a proof."],
    ["What if I don't like any concept?", 'We talk about why and make a new round, at no extra cost.'],
  ],
  More: [
    ['How soon will I see results?', 'You get the findings within the stated days. Some fixes, like search ranking, take weeks to show.'],
    ['Do you need access to my accounts?', 'Only what the work needs, and read-only where possible.'],
    ['What happens after?', 'You get a clear list of next steps. Do them yourself, or ask us for a price.'],
    ['Can I pay monthly?', 'Monthly Maintenance is billed monthly. Other work is paid half at the start and half at the end.'],
  ],
};
/** "{10}" is the price of ten finished minutes. */
export const YOUTUBE_QUESTIONS: [question: string, answer: string][] = [
  ['What does per finished minute mean?', 'You pay for the length of the final video. A 10-minute video costs {10}, however much raw footage you send.'],
  ['How much raw footage should I send?', 'Everything you filmed. We usually keep about half of a talking-head recording, and much less of a vlog.'],
  ['Can you match my earlier videos?', 'Yes. Send two or three of them and we will match the titles, colour and pace.'],
  ['Do you upload it for me?', 'No. You get the finished file, plus the chapter list written out so you can paste it into your description.'],
];
