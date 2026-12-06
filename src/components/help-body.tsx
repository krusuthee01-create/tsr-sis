import type { HelpTopic } from "@/lib/help";

/** เนื้อหาวิธีใช้ของหัวข้อหนึ่ง (ใช้ได้ทั้งฝั่งเซิร์ฟเวอร์และไคลเอนต์) */
export function HelpTopicBody({ topic }: { topic: HelpTopic }) {
  return (
    <div className="flex flex-col gap-4">
      <p className="text-[0.9375rem] text-muted">{topic.summary}</p>
      <p className="text-sm"><span className="font-semibold">ใช้โดย:</span> {topic.who}</p>
      <ol className="flex flex-col gap-2.5">
        {topic.steps.map((s, i) => (
          <li key={i} className="flex gap-3">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-sky-100 text-sm font-bold text-sky-900">{i + 1}</span>
            <span className="pt-0.5">{s}</span>
          </li>
        ))}
      </ol>
      {topic.tips && topic.tips.length > 0 && (
        <div className="rounded-2xl bg-amber-50 p-4 text-amber-950">
          <p className="mb-2 font-semibold">ข้อแนะนำ</p>
          <ul className="flex list-disc flex-col gap-1.5 pl-5 text-[0.9375rem]">
            {topic.tips.map((t, i) => <li key={i}>{t}</li>)}
          </ul>
        </div>
      )}
    </div>
  );
}
