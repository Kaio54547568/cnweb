/** Đổi nhãn từ loại tiếng Anh của JMdict sang tiếng Việt để hiển thị. */

// Thứ tự quan trọng: luật cụ thể đứng trước ("adverb" chứa "verb", "pronoun" chứa "noun").
const RULES: [pattern: RegExp, label: string][] = [
  [/adjectival noun|na-adjective|keiyodoshi/i, "Tính từ đuôi な"],
  [/adjective \(keiyoushi\)|i-adjective/i, "Tính từ đuôi い"],
  [/adjectiv/i, "Tính từ"],
  [/adverb/i, "Trạng từ"],
  [/pronoun/i, "Đại từ"],
  [/auxiliary/i, "Trợ động từ"],
  [/intransitive verb/i, "Tự động từ"],
  [/\btransitive verb/i, "Tha động từ"],
  [/verb/i, "Động từ"],
  [/counter/i, "Trợ số từ"],
  [/suffix/i, "Hậu tố"],
  [/prefix/i, "Tiền tố"],
  [/particle/i, "Trợ từ"],
  [/conjunction/i, "Liên từ"],
  [/interjection/i, "Thán từ"],
  [/expression/i, "Cụm từ"],
  [/numeric/i, "Số từ"],
  [/noun/i, "Danh từ"],
];

/** Trả tối đa 3 nhãn; bỏ qua nhãn chưa dịch được. */
export function posLabel(parts: string[] | undefined): string | undefined {
  const labels = (parts ?? []).flatMap((part) => {
    const rule = RULES.find(([pattern]) => pattern.test(part));
    return rule ? [rule[1]] : [];
  });
  return [...new Set(labels)].slice(0, 3).join(", ") || undefined;
}
