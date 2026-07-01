import { MobileView, MobilePlaceholder } from '../MobileView';

export function MoreView() {
  return (
    <MobileView title="MORE" padded={false}>
      <MobilePlaceholder note="IRC, terminal, settings and save/load arrive in slice 5." />
    </MobileView>
  );
}
