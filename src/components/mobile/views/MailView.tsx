import { MobileView, MobilePlaceholder } from '../MobileView';

export function MailView() {
  return (
    <MobileView title="MAIL" padded={false}>
      <MobilePlaceholder note="Full-screen mail with payload delivery arrives in slice 2." />
    </MobileView>
  );
}
