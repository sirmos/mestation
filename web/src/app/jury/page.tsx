import { JuryDuty } from "@/components/JuryDuty";

export const metadata = { title: "Jury duty" };

export default function JuryPage() {
  return (
    <>
      <div className="band" aria-hidden="true" />
      <div className="wrap narrow lift-up">
        <JuryDuty />
      </div>
    </>
  );
}