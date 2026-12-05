import { VerifyView } from "@/components/VerifyView";

export const metadata = { title: "Verify your ME ID" };

export default function VerifyPage() {
  return (
    <>
      <div className="band" aria-hidden="true" />
      <div className="wrap narrow lift-up">
        <VerifyView />
      </div>
    </>
  );
}