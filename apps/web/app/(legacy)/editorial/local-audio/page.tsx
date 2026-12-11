import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { backendFetch } from "@/lib/backend";
import LocalAudio from "./LocalAudio";

export default async function LocalAudioPage() {
  const accountId = (await auth())?.accountId;
  if (!accountId) redirect("/catalog");
  const me = await backendFetch("/identity/me", { accountId }).catch(() => null);
  if (!me?.ok || (await me.json() as { role: string }).role !== "EDITOR") redirect("/catalog");
  return <LocalAudio />;
}
