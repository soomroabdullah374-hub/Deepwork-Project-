import Link from 'next/link';
import Legal, { Table } from '@/components/site/Legal';
import { getPublic } from '@/lib/server';
import { DEFAULT_SITE } from '@/lib/site';

export const metadata = {
  title: 'DeepWork: privacy',
  description: 'What DeepWork keeps when you use this website, the app or talk to Fin, who else handles it, and how to have it deleted.',
};

const CHANGED = '1 January 2027';

// While the API can't be reached: the services the studio is built on, and the days its server is set to.
const FACTS = {
  hears: 'assemblyai', speaks: 'elevenlabs', calls: 'grok', chat: 'claude', line: '', phone: false, google: true, mail: 'gmail', neon: true,
  days: { app: 30, phone: 90, visits: 400 },
};

const and = (p) => (p.length < 2 ? p.join('') : p.slice(0, -1).join(', ') + ' and ' + p[p.length - 1]);

/** [company, what it does, what it gets]: only the ones in use (Backend/app/services/privacy.py). */
function companies(f) {
  const writes = (who) => {
    const jobs = [
      f.calls === who && 'what Fin says in calls in the app',
      f.line === who && 'what Fin says on our phone number',
      f.chat === who && "Fin's answers in the chat",
      f.chat === who && 'the notes after a call',
    ].filter(Boolean);
    return jobs.length ? `Writes ${and(jobs)}.` : '';
  };
  const said = 'What you say or type to Fin. In the app also your first name, your business and how your latest orders are doing.';
  const google = [
    f.mail === 'gmail' && ['Sends our emails (Gmail).', 'The address and the text of those emails.'],
    f.google && ['Signs you in to the app, if you choose Google.', 'That you sign in to DeepWork. Google tells us your name and your email address.'],
    ['Supplies the typefaces on this website.', 'Your internet address, because your browser asks Google for them.'],
  ].filter(Boolean);
  return [
    f.hears && ['AssemblyAI', 'Turns your voice into text during a call in the app.', 'The sound of the call while it lasts, and your first name and business, so they are spelled right.'],
    writes('grok') && ['xAI (Grok)', writes('grok'), said],
    writes('claude') && ['Anthropic (Claude)', writes('claude'), said],
    f.speaks && ['ElevenLabs', 'Speaks what Fin says in calls in the app.', "Fin's sentences. They can hold your name or something about your order."],
    f.phone && ['Twilio', 'Runs our phone number: calls, texts and recordings.', 'Your phone number, and what is said or written there.'],
    ['Google', google.map((x) => x[0]).join(' '), google.map((x) => x[1]).join(' ')],
    f.mail === 'resend' && ['Resend', 'Sends our emails.', 'The address and the text of those emails.'],
    ['Expo, Apple and Google', "Bring the app's notifications to your phone, if you allow them.", "The notification's words, and the address your phone gets them at."],
    f.neon && ['Neon', 'Keeps our database.', 'Everything this page says we keep.'],
    ['The hosts of our website and server', 'Run this website and the server behind it and the app.', 'Everything on its way to us, and short technical logs with the internet address each request came from.'],
  ].filter(Boolean);
}

export default async function PrivacyPage() {
  const [facts, site] = await Promise.all([getPublic('/privacy', 300), getPublic('/site', 30)]);
  const f = facts ?? FACTS;
  const email = site?.email || DEFAULT_SITE.email;
  const mail = <a href={`mailto:${email}`}>{email}</a>;

  return (
    <Legal
      title="What we keep, and why."
      lead="DeepWork is a small studio in Karachi. This page says in plain words what we keep when you use this website, the DeepWork app or talk to Fin, who else handles it, and how to have it deleted."
      changed={CHANGED}
      short={[
        'This website sets no cookies and shows no ads.',
        'We keep what you send us, to quote your project, make it and answer you.',
        'Fin is an automated assistant. The companies listed on this page help it to hear, write and speak.',
        'In the app you can download your data, delete your recordings or delete your account at any time.',
      ]}
      parts={[
        ['website', 'On this website', (
          <>
            <p>We count visits, so we know which pages help. For each page we note which one it was, when, how much of it was seen and whether a call button was tapped. A random number in your browser tells us that two pages were read by the same visitor. It does not say who you are, and we keep no name, email or internet address with it.</p>
            <p>There are no cookies. Your browser keeps two things for us: that random number, and your chat with Fin until you close the tab. Clearing this website&apos;s data in your browser removes both.</p>
          </>
        )],
        ['orders', 'When you order or write to us', (
          <>
            <p>A project request, a message, a booking or an order holds what you fill in: your name, your email, your phone number if you give one, and what you tell us about the project. We use it to quote, make and deliver the work and to answer you. News and offers only come if you switch them on in the app.</p>
            <p>Anyone who has an order number can follow that order on <Link href="/track-order">Track your order</Link>. The page shows the first name, what was ordered, the prices and how far it is. It never shows a full name, an email or a phone number. Still, only share the number with people who may see this.</p>
          </>
        )],
        ['fin', 'When you talk or write to Fin', (
          <>
            <p>Fin is an automated assistant, not a person. It answers from our price list and our policies and, in the app, from what is in your account.</p>
            <h3>Calls</h3>
            <p>We keep what was said in writing, a short summary, and the order Fin wrote down. In the app the sound is kept only while &quot;Keep call recordings&quot; is on in Account, and it is deleted after {f.days.app} days.{f.phone ? ` Recordings of calls to our phone number are deleted after ${f.days.phone} days.` : ''} A person from the team may listen or read along to check Fin&apos;s answers, and can join a call to help.</p>
            <h3>Chats</h3>
            <p>We keep what you type and what Fin answers, so the team can take over and correct wrong answers. A chat on this website has no name on it unless you write one. In the app the team sees your name when Fin passes a question on, so a person can answer you there.</p>
          </>
        )],
        ['app', 'In the DeepWork app', (
          <>
            <p>Your account holds your email address and your name, and your business and phone number if you add them. You sign in with a code we email you{f.google ? ', or with Google' : ''}. There is no password.</p>
            <p>The app uses the microphone only during a call, and only after you allow it. If you allow notifications, we keep the address at which your phone gets them.</p>
          </>
        )],
        ['others', 'Who else handles it', (
          <>
            <p>We use these companies to run the studio. Each one gets what it needs for its part. Some of them work in other countries, such as the United States, so your details can leave Pakistan.</p>
            <Table head={['Company', 'What it does', 'What it gets']} rows={companies(f)} />
          </>
        )],
        ['time', 'How long we keep it', (
          <Table
            head={['What', 'How long']}
            rows={[
              ['Recordings of calls in the app', `${f.days.app} days, or until you delete them`],
              ...(f.phone ? [['Recordings of calls to our phone number', `${f.days.phone} days`]] : []),
              ['Your account, your chats in the app and what was said in your calls there', 'Until you delete the account'],
              ['Orders, and the emails about them', 'No fixed end: they are the records of the studio'],
              [`Messages and chats from this website${f.phone ? ', and calls to our phone number' : ''}`, 'No fixed end. Write to us to have them deleted'],
              ['Counted visits to this website', `${f.days.visits} days`],
              ['Notifications we sent to your phone', '30 days'],
              ['Codes for signing in', '2 days'],
            ]}
          />
        )],
        ['choices', 'What you can do', (
          <>
            <h3>In the app, under Account</h3>
            <ul>
              <li>Change your name, your business and your phone number.</li>
              <li>Switch recordings and notifications on or off.</li>
              <li>Delete your recordings, all of them or one by one.</li>
              <li>Download your data.</li>
              <li>Delete the account. Your chats, your recordings, what was said in your calls and your messages to the team go with it, and booked calls are cancelled. Your orders stay with the studio.</li>
            </ul>
            <h3>Without the app</h3>
            <p>Write to {mail} and say what you want to see, correct or have deleted. Use the address you gave us before, so we know it is you.</p>
            <p>Emails that were already sent stay in the inboxes they went to.</p>
          </>
        )],
        ['questions', 'Questions', (
          <>
            <p>Write to {mail} or use the <Link href="/contact">contact page</Link>. The studio is in Clifton, Karachi, Pakistan.</p>
            <p>When we change how we handle your details, we change this page and the date at the top. How ordering, paying and refunds work is on the <Link href="/terms">Terms</Link> page.</p>
          </>
        )],
      ]}
    />
  );
}
