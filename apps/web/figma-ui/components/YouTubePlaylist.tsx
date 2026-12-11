export function YouTubePlaylist({ id, title }: { id: string; title: string }) {
  if (!/^PL[\w-]+$/.test(id)) return null;
  return <div className="flex flex-col gap-2">
    <iframe title={title} className="aspect-video min-h-[200px] w-full max-w-4xl rounded-xl bg-black"
      src={`https://www.youtube.com/embed?listType=playlist&list=${id}&hl=vi&cc_lang_pref=ja&cc_load_policy=1`}
      referrerPolicy="strict-origin-when-cross-origin" allowFullScreen />
    <p className="text-sm text-muted">Bật CC để xem phụ đề Nhật khi YouTube có track.</p>
  </div>;
}
