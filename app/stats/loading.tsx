import StatsLoading from "./StatsLoading";

// Shown immediately when navigating into /stats while the page fetches.
export default function Loading() {
  return (
    <main>
      <StatsLoading heading />
    </main>
  );
}
