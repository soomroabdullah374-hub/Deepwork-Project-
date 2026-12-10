import HomePage from '../page';
import CallbackDialog from '@/components/site/CallbackDialog';

export const metadata = { title: 'DeepWork: book a call back' };

export default function CallbackPage() {
  return (
    <>
      <HomePage />
      <CallbackDialog closeHref="/" />
    </>
  );
}
