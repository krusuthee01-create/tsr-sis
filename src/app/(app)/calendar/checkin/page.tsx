import { CheckinRunner } from "./checkin-runner";

export const metadata = { title: "เช็กชื่อเข้าร่วม" };

export default async function CheckinPage({ searchParams }: { searchParams: Promise<{ e?: string; c?: string; g?: string }> }) {
  const sp = await searchParams;
  return (
    <div className="mx-auto flex max-w-md flex-col gap-4 py-6">
      <CheckinRunner event={sp.e ?? ""} code={sp.c ?? ""} geofence={sp.g === "1"} />
    </div>
  );
}
