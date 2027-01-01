import HomePage from '../page';
import AppDialog from '@/components/site/AppDialog';

export const metadata = { title: 'DeepWork: book a call back, get the app' };

export default function CallbackPage() {
  return (
    <>
      <HomePage />
      <AppDialog intent="callback" />
    </>
  );
}
