const playlistId = 'PLVl2f4ZlP7xSr4GuxljbDB-uSMDbbpTVA';
const playlistUrl = `https://www.youtube.com/playlist?list=${playlistId}`;
const playerUrl = `https://www.youtube.com/embed?listType=playlist&list=${playlistId}&hl=vi&cc_lang_pref=ja&cc_load_policy=1`;

export default function ChiikawaPlaylistPage() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-4 p-4 sm:p-8">
      <a href="/" className="text-sm underline">← Về Kotoba</a>
      <div>
        <h1 className="text-2xl font-semibold">Chiikawa Vietsub</h1>
        <p className="text-sm text-muted">Danh sách phát của Chiikawa Cùng Windyy~</p>
      </div>
      <iframe
        className="aspect-video min-h-[200px] w-full rounded-xl border-0 bg-black"
        title="Chiikawa Vietsub trên YouTube"
        src={playerUrl}
        referrerPolicy="strict-origin-when-cross-origin"
        allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
        allowFullScreen
      />
      <p className="text-sm text-muted">Dùng nút danh sách trong trình phát để đổi video và nút CC để bật phụ đề tiếng Nhật khi có.</p>
      <a href={playlistUrl} target="_blank" rel="noopener noreferrer" className="w-fit text-sm underline">
        Mở playlist trên YouTube
      </a>
    </main>
  );
}
