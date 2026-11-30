import type { Metadata } from "next";
import { Suspense } from "react";
import { RecordPage, RecordSkeleton } from "@/components/record/record-page";

export const metadata: Metadata = { title: "Gold record", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default function Page({ params }: PageProps<"/r/[id]">) {
  return <Suspense fallback={<RecordSkeleton />}>{params.then(({ id }) => <RecordPage id={id} />)}</Suspense>;
}
