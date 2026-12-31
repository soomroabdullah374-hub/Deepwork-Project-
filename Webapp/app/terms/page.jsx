import Link from 'next/link';
import Legal from '@/components/site/Legal';
import { getPublic } from '@/lib/server';
import { DEFAULT_SITE } from '@/lib/site';

export const metadata = {
  title: 'DeepWork: terms',
  description: 'How ordering from DeepWork works: quotes, paying, delivery, changes, refunds and who owns the work.',
};

const CHANGED = '1 January 2027';

// The studio's own policies, the same ones Fin answers from (Backend/migrations/002_seed.sql).
export default async function TermsPage() {
  const site = await getPublic('/site', 30);
  const email = site?.email || DEFAULT_SITE.email;
  const owner = site?.ownerName || DEFAULT_SITE.ownerName;
  const mail = <a href={`mailto:${email}`}>{email}</a>;

  return (
    <Legal
      title="How we work together."
      lead="What you can expect when you order from DeepWork, on this website, in the app or on a call with Fin, and what we ask of you."
      changed={CHANGED}
      short={[
        'A person confirms a fixed, written quote before any work starts.',
        'Half of the price is paid to start the work, the rest on delivery.',
        'Design, video and animation include two rounds of changes. What breaks within thirty days is fixed free.',
        'The files are yours once the last payment is in.',
      ]}
      parts={[
        ['prices', 'Prices and quotes', (
          <>
            <p>Prices are in US dollars. The <Link href="/pricing">pricing page</Link> has a starting price for every service, and Fin quotes from the same list.</p>
            <p>Before any work starts, a person confirms a fixed quote in writing. If what you need changes along the way, you approve the new price first.</p>
            <p>Discounts and special prices are agreed by a person, never by Fin.</p>
          </>
        )],
        ['ordering', 'Placing an order', (
          <>
            <p>You can order on this website, in the app or on a call with Fin. You get a confirmation email with your order number, and a person looks at every order within one working day.</p>
            <p>One coordinator keeps you posted until delivery. You can follow the order on <Link href="/track-order">Track your order</Link> or in the app.</p>
          </>
        )],
        ['paying', 'Paying', (
          <>
            <p>We take bank transfer. Half of the price is paid to start the work, and the rest on delivery.</p>
            <p>Fin never asks for card details or passwords. If someone does in our name, do not answer and tell us.</p>
          </>
        )],
        ['delivery', 'Delivery', (
          <>
            <p>Most projects take 5 to 21 working days after the first half is paid. The pricing page says how long each service usually takes, and your quote says it for your project.</p>
            <p>Rush delivery is about 40% faster for 25% more, when the team has room. A person confirms every rush date.</p>
          </>
        )],
        ['changes', 'Changes and fixes', (
          <>
            <p>Design, video and animation projects include two rounds of changes after the first version. Changes beyond those are quoted separately.</p>
            <p>If something we built breaks within thirty days of delivery, we fix it free.</p>
          </>
        )],
        ['refunds', 'Cancelling and refunds', (
          <>
            <p>Before work begins, you get the first half back in full, less what we already paid to others for your project, for example stock footage or fonts.</p>
            <p>After work has started, refunds are decided case by case by the owner, {owner}.</p>
          </>
        )],
        ['ownership', 'Who owns the work', (
          <p>You do. Source files, code and footage are yours on final payment.</p>
        )],
        ['fin', 'Talking to Fin', (
          <>
            <p>Fin is an automated assistant and can get things wrong. An order you give to Fin goes to the team first, and what counts is the written quote a person sends you.</p>
            <p>You can ask for a person at any time. How calls, chats and recordings are handled is on the <Link href="/privacy">Privacy</Link> page.</p>
          </>
        )],
        ['questions', 'Questions', (
          <>
            <p>Write to {mail} or use the <Link href="/contact">contact page</Link>. The studio is in Clifton, Karachi, Pakistan.</p>
            <p>When we change these terms, we change this page and the date at the top.</p>
          </>
        )],
      ]}
    />
  );
}
