// Generated from the HackKanji study data (src/lib/study-data.ts + study.vi.json). Edit here directly from now on.
import type { JlptLevel } from '@prisma/client';

export type ExamSection = 'vocabulary' | 'grammar' | 'reading';
export interface StarterWord { word: string; reading: string; meaning: string }
export interface StarterDeck { id: string; title: string; description: string; level: JlptLevel; words: StarterWord[] }
export interface ExamQuestion { id: string; section: ExamSection; prompt: string; options: string[]; correct: number; explanation: string }
export interface PracticeExam { id: string; level: JlptLevel; durationSeconds: number; questions: ExamQuestion[] }

export const starterDecks: readonly StarterDeck[] = [
  {
    "id": "daily",
    "title": "Nhật ngữ mỗi ngày",
    "description": "Những từ thân thuộc cho bước khởi đầu.",
    "level": "N5",
    "words": [
      {
        "word": "水",
        "reading": "みず",
        "meaning": "nước"
      },
      {
        "word": "本",
        "reading": "ほん",
        "meaning": "sách"
      },
      {
        "word": "猫",
        "reading": "ねこ",
        "meaning": "mèo"
      },
      {
        "word": "学校",
        "reading": "がっこう",
        "meaning": "trường học"
      },
      {
        "word": "友達",
        "reading": "ともだち",
        "meaning": "bạn bè"
      },
      {
        "word": "食べる",
        "reading": "たべる",
        "meaning": "ăn"
      },
      {
        "word": "今日",
        "reading": "きょう",
        "meaning": "hôm nay"
      },
      {
        "word": "山",
        "reading": "やま",
        "meaning": "núi"
      }
    ]
  },
  {
    "id": "travel",
    "title": "Bỏ túi khi đi Nhật",
    "description": "Nhà ga, quán ăn và những cuộc gặp trên đường.",
    "level": "N5",
    "words": [
      {
        "word": "駅",
        "reading": "えき",
        "meaning": "nhà ga"
      },
      {
        "word": "切符",
        "reading": "きっぷ",
        "meaning": "vé"
      },
      {
        "word": "電車",
        "reading": "でんしゃ",
        "meaning": "tàu điện"
      },
      {
        "word": "旅行",
        "reading": "りょこう",
        "meaning": "du lịch"
      },
      {
        "word": "ホテル",
        "reading": "ほてる",
        "meaning": "khách sạn"
      },
      {
        "word": "地図",
        "reading": "ちず",
        "meaning": "bản đồ"
      },
      {
        "word": "店",
        "reading": "みせ",
        "meaning": "cửa hàng"
      },
      {
        "word": "空港",
        "reading": "くうこう",
        "meaning": "sân bay"
      }
    ]
  },
  {
    "id": "n4",
    "title": "Kết nối cuộc sống",
    "description": "Mở rộng cách kể chuyện và diễn đạt cảm xúc.",
    "level": "N4",
    "words": [
      {
        "word": "約束",
        "reading": "やくそく",
        "meaning": "lời hứa, cuộc hẹn"
      },
      {
        "word": "準備",
        "reading": "じゅんび",
        "meaning": "chuẩn bị"
      },
      {
        "word": "説明",
        "reading": "せつめい",
        "meaning": "giải thích"
      },
      {
        "word": "経験",
        "reading": "けいけん",
        "meaning": "kinh nghiệm"
      },
      {
        "word": "必要",
        "reading": "ひつよう",
        "meaning": "cần thiết"
      },
      {
        "word": "特別",
        "reading": "とくべつ",
        "meaning": "đặc biệt"
      },
      {
        "word": "続ける",
        "reading": "つづける",
        "meaning": "tiếp tục"
      },
      {
        "word": "選ぶ",
        "reading": "えらぶ",
        "meaning": "lựa chọn"
      }
    ]
  },
  {
    "id": "n3",
    "title": "Một bước tiến mới",
    "description": "Từ ngữ hữu ích trong học tập và công việc.",
    "level": "N3",
    "words": [
      {
        "word": "努力",
        "reading": "どりょく",
        "meaning": "nỗ lực"
      },
      {
        "word": "目標",
        "reading": "もくひょう",
        "meaning": "mục tiêu"
      },
      {
        "word": "環境",
        "reading": "かんきょう",
        "meaning": "môi trường"
      },
      {
        "word": "意見",
        "reading": "いけん",
        "meaning": "ý kiến"
      },
      {
        "word": "改善",
        "reading": "かいぜん",
        "meaning": "cải thiện"
      },
      {
        "word": "責任",
        "reading": "せきにん",
        "meaning": "trách nhiệm"
      },
      {
        "word": "協力",
        "reading": "きょうりょく",
        "meaning": "hợp tác"
      },
      {
        "word": "情報",
        "reading": "じょうほう",
        "meaning": "thông tin"
      }
    ]
  },
  {
    "id": "n2",
    "title": "Diễn đạt có chiều sâu",
    "description": "Hiểu thông tin, trình bày quan điểm rõ ràng.",
    "level": "N2",
    "words": [
      {
        "word": "傾向",
        "reading": "けいこう",
        "meaning": "xu hướng"
      },
      {
        "word": "分析",
        "reading": "ぶんせき",
        "meaning": "phân tích"
      },
      {
        "word": "提案",
        "reading": "ていあん",
        "meaning": "đề xuất"
      },
      {
        "word": "判断",
        "reading": "はんだん",
        "meaning": "phán đoán"
      },
      {
        "word": "影響",
        "reading": "えいきょう",
        "meaning": "ảnh hưởng"
      },
      {
        "word": "効率",
        "reading": "こうりつ",
        "meaning": "hiệu suất"
      }
    ]
  },
  {
    "id": "n1",
    "title": "Sắc thái tiếng Nhật",
    "description": "Khám phá ngôn ngữ trang trọng và tinh tế.",
    "level": "N1",
    "words": [
      {
        "word": "抽象的",
        "reading": "ちゅうしょうてき",
        "meaning": "trừu tượng"
      },
      {
        "word": "一貫",
        "reading": "いっかん",
        "meaning": "nhất quán"
      },
      {
        "word": "配慮",
        "reading": "はいりょ",
        "meaning": "sự quan tâm, cân nhắc"
      },
      {
        "word": "柔軟",
        "reading": "じゅうなん",
        "meaning": "linh hoạt"
      },
      {
        "word": "根拠",
        "reading": "こんきょ",
        "meaning": "căn cứ"
      },
      {
        "word": "妥協",
        "reading": "だきょう",
        "meaning": "thỏa hiệp"
      }
    ]
  }
];

export const practiceExams: readonly PracticeExam[] = [
  {
    "id": "n5-practice",
    "level": "N5",
    "durationSeconds": 300,
    "questions": [
      {
        "id": "n5-1",
        "section": "vocabulary",
        "prompt": "「水」の読み方はどれですか。",
        "options": [
          "みず",
          "やま",
          "そら",
          "かわ"
        ],
        "correct": 0,
        "explanation": "水 đọc là みず, nghĩa là nước."
      },
      {
        "id": "n5-2",
        "section": "vocabulary",
        "prompt": "「ねこ」はどれですか。",
        "options": [
          "犬",
          "鳥",
          "猫",
          "魚"
        ],
        "correct": 2,
        "explanation": "猫（ねこ）là mèo; 犬 là chó, 鳥 là chim, 魚 là cá."
      },
      {
        "id": "n5-3",
        "section": "grammar",
        "prompt": "私は毎朝パン（　）食べます。",
        "options": [
          "に",
          "を",
          "で",
          "へ"
        ],
        "correct": 1,
        "explanation": "を đánh dấu tân ngữ của động từ 食べます."
      },
      {
        "id": "n5-4",
        "section": "grammar",
        "prompt": "きのう、学校へ（　）。",
        "options": [
          "行きます",
          "行きません",
          "行って",
          "行きました"
        ],
        "correct": 3,
        "explanation": "きのう là hôm qua, nên dùng quá khứ lịch sự 行きました."
      },
      {
        "id": "n5-5",
        "section": "reading",
        "prompt": "田中さんは月曜日から金曜日まで働きます。土曜日と日曜日は休みです。田中さんはいつ休みますか。",
        "options": [
          "月曜日",
          "水曜日",
          "金曜日",
          "土曜日と日曜日"
        ],
        "correct": 3,
        "explanation": "Đoạn văn nói rõ thứ Bảy và Chủ nhật là ngày nghỉ."
      }
    ]
  },
  {
    "id": "n4-practice",
    "level": "N4",
    "durationSeconds": 300,
    "questions": [
      {
        "id": "n4-1",
        "section": "vocabulary",
        "prompt": "「約束」の読み方はどれですか。",
        "options": [
          "やくそく",
          "よやく",
          "やくしょ",
          "やくもく"
        ],
        "correct": 0,
        "explanation": "約束（やくそく）là lời hứa hoặc cuộc hẹn; 予約（よやく）là đặt trước."
      },
      {
        "id": "n4-2",
        "section": "grammar",
        "prompt": "私は日本へ行った（　）があります。",
        "options": [
          "もの",
          "こと",
          "ところ",
          "ため"
        ],
        "correct": 1,
        "explanation": "Vたことがある dùng để nói về trải nghiệm đã từng có."
      },
      {
        "id": "n4-3",
        "section": "grammar",
        "prompt": "音楽を聞き（　）、宿題をします。",
        "options": [
          "ても",
          "ので",
          "ながら",
          "まで"
        ],
        "correct": 2,
        "explanation": "V bỏ ます + ながら diễn tả hai hành động đồng thời của cùng một người."
      },
      {
        "id": "n4-4",
        "section": "grammar",
        "prompt": "熱がありますね。早く（　）ほうがいいですよ。",
        "options": [
          "寝る",
          "寝ます",
          "寝て",
          "寝た"
        ],
        "correct": 3,
        "explanation": "Vたほうがいい là mẫu khuyên nên làm gì: 寝たほうがいい."
      },
      {
        "id": "n4-5",
        "section": "reading",
        "prompt": "図書館は午前九時に開きます。月曜日は休みです。今日は月曜日です。今日、本を借りられますか。",
        "options": [
          "九時から借りられます",
          "午後だけ借りられます",
          "借りられません",
          "いつでも借りられます"
        ],
        "correct": 2,
        "explanation": "Hôm nay là thứ Hai, thư viện nghỉ nên không mượn sách được."
      }
    ]
  },
  {
    "id": "n3-practice",
    "level": "N3",
    "durationSeconds": 300,
    "questions": [
      {
        "id": "n3-1",
        "section": "vocabulary",
        "prompt": "「目標」の読み方はどれですか。",
        "options": [
          "もくひょう",
          "もくてき",
          "めひょう",
          "もくしょう"
        ],
        "correct": 0,
        "explanation": "目標（もくひょう）là mục tiêu; 目的（もくてき）là mục đích."
      },
      {
        "id": "n3-2",
        "section": "grammar",
        "prompt": "毎日練習して、日本語が話せる（　）なりました。",
        "options": [
          "ために",
          "ように",
          "そうに",
          "ばかりに"
        ],
        "correct": 1,
        "explanation": "V khả năng + ようになる diễn tả sự thay đổi về khả năng."
      },
      {
        "id": "n3-3",
        "section": "grammar",
        "prompt": "昼ご飯を食べた（　）なので、おなかがすいていません。",
        "options": [
          "はず",
          "こと",
          "ばかり",
          "よう"
        ],
        "correct": 2,
        "explanation": "食べたばかり nghĩa là vừa mới ăn xong."
      },
      {
        "id": "n3-4",
        "section": "grammar",
        "prompt": "国（　）食事の習慣が違います。",
        "options": [
          "として",
          "に対して",
          "について",
          "によって"
        ],
        "correct": 3,
        "explanation": "Nによって chỉ sự khác nhau tùy đối tượng: tùy quốc gia."
      },
      {
        "id": "n3-5",
        "section": "reading",
        "prompt": "この店では袋が有料になりました。店長は、ごみを減らすために自分の袋を持ってきてほしいと言っています。店の目的は何ですか。",
        "options": [
          "袋をたくさん売ること",
          "客を減らすこと",
          "ごみを減らすこと",
          "店を大きくすること"
        ],
        "correct": 2,
        "explanation": "Mục đích được nêu bằng ごみを減らすため: giảm rác."
      }
    ]
  },
  {
    "id": "n2-practice",
    "level": "N2",
    "durationSeconds": 300,
    "questions": [
      {
        "id": "n2-1",
        "section": "vocabulary",
        "prompt": "「影響」の読み方はどれですか。",
        "options": [
          "えいきょう",
          "えいぎょう",
          "いんしょう",
          "えんきょう"
        ],
        "correct": 0,
        "explanation": "影響（えいきょう）là ảnh hưởng; 営業（えいぎょう）là kinh doanh."
      },
      {
        "id": "n2-2",
        "section": "grammar",
        "prompt": "値段が高いからといって、品質がいい（　）。",
        "options": [
          "に違いない",
          "わけではない",
          "に決まっている",
          "はずだ"
        ],
        "correct": 1,
        "explanation": "からといって…わけではない phủ định kết luận khái quát: đắt chưa hẳn chất lượng tốt."
      },
      {
        "id": "n2-3",
        "section": "grammar",
        "prompt": "このサービスは国内（　）、海外でも利用できます。",
        "options": [
          "を問わず",
          "に反して",
          "に限らず",
          "にかかわらず"
        ],
        "correct": 2,
        "explanation": "に限らず…も nghĩa là không chỉ trong nước mà còn ở nước ngoài."
      },
      {
        "id": "n2-4",
        "section": "grammar",
        "prompt": "資格は取った（　）、それを生かす仕事が見つからない。",
        "options": [
          "うえで",
          "以上",
          "ところで",
          "ものの"
        ],
        "correct": 3,
        "explanation": "ものの biểu thị kết quả trái mong đợi dù đã có bằng cấp."
      },
      {
        "id": "n2-5",
        "section": "reading",
        "prompt": "会社は会議を減らし、必要な情報を文書で共有する方針を決めた。ただし、意見が分かれる問題は直接話し合う。直接話し合うのはどんな場合か。",
        "options": [
          "情報を送るとき",
          "意見が分かれるとき",
          "毎朝",
          "文書を読んだとき"
        ],
        "correct": 1,
        "explanation": "Ngoại lệ sau ただし là vấn đề có ý kiến khác nhau."
      }
    ]
  },
  {
    "id": "n1-practice",
    "level": "N1",
    "durationSeconds": 300,
    "questions": [
      {
        "id": "n1-1",
        "section": "vocabulary",
        "prompt": "「配慮」の読み方はどれですか。",
        "options": [
          "はいりょ",
          "はいりょう",
          "ばいりょ",
          "はいろ"
        ],
        "correct": 0,
        "explanation": "配慮（はいりょ）là sự quan tâm, cân nhắc đến người hoặc hoàn cảnh."
      },
      {
        "id": "n1-2",
        "section": "grammar",
        "prompt": "事故の原因を明らかにする（　）、調査委員会が設けられた。",
        "options": [
          "まじく",
          "べく",
          "ごとく",
          "かたわら"
        ],
        "correct": 1,
        "explanation": "Vべく chỉ mục đích của hành động: nhằm làm rõ nguyên nhân tai nạn."
      },
      {
        "id": "n1-3",
        "section": "grammar",
        "prompt": "忙しすぎて、休む時間（　）ない。",
        "options": [
          "こそ",
          "のみ",
          "すら",
          "だけに"
        ],
        "correct": 2,
        "explanation": "すら nhấn mạnh trường hợp tối thiểu: ngay cả thời gian nghỉ cũng không có."
      },
      {
        "id": "n1-4",
        "section": "grammar",
        "prompt": "過去の失敗（　）、新しい対策を検討した。",
        "options": [
          "に即しては",
          "にかかわらず",
          "をよそに",
          "を踏まえて"
        ],
        "correct": 3,
        "explanation": "を踏まえて nghĩa là lấy kinh nghiệm đã xem xét làm cơ sở."
      },
      {
        "id": "n1-5",
        "section": "reading",
        "prompt": "効率を追求するあまり、対話の余地が失われては本末転倒である。制度は人を支えるためのものであり、その逆であってはならない。筆者が重視しているのは何か。",
        "options": [
          "効率を最優先すること",
          "制度に人を合わせること",
          "人を支える制度と対話",
          "対話をなくすこと"
        ],
        "correct": 2,
        "explanation": "Tác giả coi trọng hệ thống hỗ trợ con người và không làm mất cơ hội đối thoại."
      }
    ]
  }
];
