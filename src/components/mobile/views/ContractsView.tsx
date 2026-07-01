import { MobileView, MobilePlaceholder } from '../MobileView';

export function ContractsView() {
  return (
    <MobileView title="CONTRACTS" padded={false}>
      <MobilePlaceholder note="The full-screen contract board arrives in slice 2." />
    </MobileView>
  );
}
