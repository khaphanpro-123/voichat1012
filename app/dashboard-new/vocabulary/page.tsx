"use client";

import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useRuntimePolicy } from "@/lib/useRuntimePolicy";
import { useEffect, useState } from "react";
import DashboardLayout from "@/components/DashboardLayout";
import VocabularyQuiz from "@/components/VocabularyQuiz";
import { motion, AnimatePresence } from "framer-motion";
import {
  BookOpen,
  Search,
  Volume2,
  Upload,
  RefreshCw,
  Filter,
  Play,
  CheckCircle,
  XCircle,
  Trophy,
  Zap,
  Trash2,
  Languages,
  AlertCircle,
  Network,
  X,
} from "lucide-react";

interface VocabularyWord {
  _id: string;
  word: string;
  meaning: string;
  vietnamese?: string;
  meaningVi?: string;
  example: string;
  exampleTranslation?: string;
  exampleEn?: string;
  exampleVi?: string;
  type: string;
  partOfSpeech?: string;
  level: string;
  timesReviewed: number;
  isLearned: boolean;
  source?: string;
  pronunciation?: string;
  ipa?: string; // IPA from database
}

interface QuizQuestion {
  word: VocabularyWord;
  type: "multiple_choice" | "fill_blank" | "word_order";
  question: string;
  options?: string[];
  correctAnswer: string;
  blankedSentence?: string;
  words?: string[];
}

type TabType = "vocabulary" | "structures" | "errors" | "topics";

const WORD_TYPES = [
  { key: "all", label: "Tất cả" },
  { key: "noun", label: "Danh từ" },
  { key: "verb", label: "Động từ" },
  { key: "adjective", label: "Tính từ" },
  { key: "adverb", label: "Trạng từ" },
  { key: "preposition", label: "Giới từ" },
  { key: "other", label: "Khác" },
];

export default function VocabularyPage() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const { paidAiDisabled } = useRuntimePolicy();
  const [vocabulary, setVocabulary] = useState<VocabularyWord[]>([]);
  const [structures, setStructures] = useState<VocabularyWord[]>([]);
  const [errors, setErrors] = useState<VocabularyWord[]>([]);
  const [topics, setTopics] = useState<any[]>([]); // New: topics from API
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedType, setSelectedType] = useState("all");
  const [selectedSource, setSelectedSource] = useState("all"); // New: source filter
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [expandedWordId, setExpandedWordId] = useState<string | null>(null)
  const [expandData, setExpandData] = useState<Record<string, any>>({})
  const [expandLoading, setExpandLoading] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<TabType>("vocabulary")
  const [vietnameseTranslations, setVietnameseTranslations] = useState<Record<string, any>>({});

  // New word form state
  const [showAddForm, setShowAddForm] = useState(false);
  const [newWord, setNewWord] = useState({
    word: "",
    meaning: "",
    example: "",
    type: "noun",
    level: "intermediate"
  });
  const [saving, setSaving] = useState(false);

  // Quiz state
  const [quizMode, setQuizMode] = useState(false);
  const [quizQuestions, setQuizQuestions] = useState<QuizQuestion[]>([]);
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [selectedAnswer, setSelectedAnswer] = useState<string | null>(null);
  const [quizScore, setQuizScore] = useState(0);
  const [quizComplete, setQuizComplete] = useState(false);
  const [showResult, setShowResult] = useState(false);

  const userId = (session?.user as any)?.id;

  const getMeaning = (word: VocabularyWord): string => word.meaning || word.vietnamese || "";
  const getExample = (word: VocabularyWord): string => word.example || word.exampleEn || "";
  const getExampleTranslation = (word: VocabularyWord): string => word.exampleTranslation || word.exampleVi || "";
  const getWordType = (word: VocabularyWord): string => word.partOfSpeech || word.type || "other";
  
  const getMeaningVi = (word: VocabularyWord): string => {
    if (word.meaningVi) return word.meaningVi;
    if (vietnameseTranslations[word._id]?.meaningVi) return vietnameseTranslations[word._id].meaningVi;
    return "";
  };

  const getExampleVi = (word: VocabularyWord): string => {
    if (word.exampleVi) return word.exampleVi;
    if (vietnameseTranslations[word._id]?.exampleVi) return vietnameseTranslations[word._id].exampleVi;
    return "";
  };

  const fetchVietnameseTranslation = async (word: VocabularyWord, expandData?: any) => {
    if (vietnameseTranslations[word._id]) return; // Already fetched
    
    try {
      const res = await fetch("/api/translate-vocabulary-full", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          word: word.word,
          meaning: getMeaning(word),
          example: getExample(word),
          collocations: expandData?.collocations || [],
          phrases: expandData?.phrases || [],
          nounPhrases: expandData?.nounPhrases || [],
          sentences: expandData?.sentences || [],
          synonyms: expandData?.synonyms || [],
          antonyms: expandData?.antonyms || []
        })
      });
      
      if (res.ok) {
        const data = await res.json();
        if (data.success) {
          setVietnameseTranslations(prev => ({
            ...prev,
            [word._id]: data.data
          }));
        }
      }
    } catch (err) {
      console.error("Translation fetch error:", err);
    }
  };
  
  useEffect(() => {
    if (status === "unauthenticated") router.push("/auth/login");
  }, [status, router]);

  const loadVocabulary = async () => {
    if (!userId) return;
    setLoading(true);
    setLoadError(false);

    try {
      // Load from vocabulary API (where documents-simple saves to)
      const res = await fetch(`/api/vocabulary?limit=1000`);
      const data = await res.json();
      if (!res.ok || !Array.isArray(data)) throw new Error("Unable to load vocabulary");
      
      if (Array.isArray(data)) {
        // Separate vocabulary, structures, and errors based on type or source
        const allWords = data.map((item: any) => ({
          _id: item._id,
          word: item.word,
          meaning: item.meaning,
          example: item.example || "",
          type: item.type || item.partOfSpeech || "other",
          level: item.level || "intermediate",
          timesReviewed: item.timesReviewed || 0,
          isLearned: item.isLearned || false,
          source: item.source || "",
          ipa: item.ipa || "", // Include IPA pronunciation
        }));
        
        setVocabulary(allWords.filter((w: VocabularyWord) => w.type !== "structure" && w.type !== "error"));
        setStructures(allWords.filter((w: VocabularyWord) => w.type === "structure"));
        setErrors(allWords.filter((w: VocabularyWord) => w.type === "error"));
        
        console.log(" Vocabulary stats:", {
          total: allWords.length,
          vocabulary: allWords.filter((w: VocabularyWord) => w.type !== "structure" && w.type !== "error").length,
          structures: allWords.filter((w: VocabularyWord) => w.type === "structure").length,
          fromVoiceChat: allWords.filter((w: VocabularyWord) => w.source === "voice_chat").length,
          fromDocument: allWords.filter((w: VocabularyWord) => w.source === "document").length,
          fromDocumentPattern: allWords.filter((w: VocabularyWord) => w.source?.startsWith("document_")).length,
          fromEnglishLiveChat: allWords.filter((w: VocabularyWord) => w.source === "english_live_chat").length,
          fromManual: allWords.filter((w: VocabularyWord) => w.source === "manual").length,
          allSources: [...new Set(allWords.map((w: VocabularyWord) => w.source))].filter(Boolean)
        });
      }
      
      // Load topics from localStorage (saved from recent document uploads)
      loadTopicsFromStorage();
      
    } catch (error) {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  };

  const loadTopicsFromStorage = () => {
    // Legacy recent_topics is shared by every account on this browser. It has
    // no verifiable owner, so never import it into an authenticated library.
    setTopics([]);
  };

  useEffect(() => {
    if (userId) loadVocabulary();
  }, [userId]);

  const normalizeType = (type: string): string => {
    const t = type?.toLowerCase() || "";
    if (t.includes("adverb") || t === "adv") return "adverb";
    if (t.includes("adjective") || t.includes("adj") || t === "a") return "adjective";
    if (t.includes("noun") || t === "n") return "noun";
    if (t.includes("verb") || t === "v") return "verb";
    if (t.includes("prep")) return "preposition";
    return "other";
  };

  // Filter by source first (for accurate type counts)
  const sourceFilteredVocabulary = vocabulary.filter((word) => {
    if (selectedSource === "all") return true;
    if (selectedSource === "document") return word.source === "document" || (word.source?.startsWith("document_") ?? false);
    if (selectedSource === "voice_chat") return word.source === "voice_chat" || word.source === "english_live_chat";
    return word.source === selectedSource;
  });

  // Count types based on source-filtered vocabulary (so badge counts match list)
  const groupedVocabulary = sourceFilteredVocabulary.reduce((acc, word) => {
    const type = normalizeType(getWordType(word));
    if (!acc[type]) acc[type] = [];
    acc[type].push(word);
    return acc;
  }, {} as Record<string, VocabularyWord[]>);

  const filteredVocabulary = sourceFilteredVocabulary.filter((word) => {
    const meaning = getMeaning(word);
    const matchesSearch = word.word.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (meaning && meaning.toLowerCase().includes(searchTerm.toLowerCase()));
    const matchesType = selectedType === "all" || normalizeType(getWordType(word)) === selectedType;
    return matchesSearch && matchesType;
  });

  const filteredStructures = structures.filter((s) =>
    s.word.toLowerCase().includes(searchTerm.toLowerCase()) ||
    getMeaning(s).toLowerCase().includes(searchTerm.toLowerCase())
  );

  const filteredErrors = errors.filter((e) =>
    e.word.toLowerCase().includes(searchTerm.toLowerCase()) ||
    getMeaning(e).toLowerCase().includes(searchTerm.toLowerCase())
  );

  const speakWord = (word: string) => {
    const utterance = new SpeechSynthesisUtterance(word);
    utterance.lang = "en-US";
    utterance.rate = 0.8;
    speechSynthesis.speak(utterance);
  };

  const speakSentence = (sentence: string) => {
    // Cancel any ongoing speech
    speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(sentence);
    utterance.lang = "en-US";
    utterance.rate = 0.85;
    utterance.pitch = 1.0;
    speechSynthesis.speak(utterance);
  };

  const deleteWord = async (wordId: string) => {
    if (!confirm("Bạn có chắc muốn xóa?")) {
      return;
    }
    
    setDeletingId(wordId);
    
    try {
      const res = await fetch(`/api/vocabulary?id=${wordId}`, {
        method: "DELETE",
      });
      
      if (res.ok) {
        setVocabulary((prev) => prev.filter((w) => w._id !== wordId));
        setStructures((prev) => prev.filter((w) => w._id !== wordId));
        setErrors((prev) => prev.filter((w) => w._id !== wordId));
      }
    } catch (error) {
      console.error("Delete error:", error);
    } finally {
      setDeletingId(null);
    }
  };

  const expandWord = async (word: any) => {
    const id = word._id
    if (expandedWordId === id) { setExpandedWordId(null); return }
    setExpandedWordId(id)
    if (expandData[id]) return // already loaded
    setExpandLoading(id)
    try {
      const res = await fetch("/api/vocabulary-expand", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ word: word.word, meaning: getMeaning(word) }),
      })
      const data = await res.json()
      if (data.success) {
        setExpandData(prev => ({ ...prev, [id]: data.data }))
        // Fetch Vietnamese translations for all expanded elements
        await fetchVietnameseTranslation(word, data.data)
      }
    } catch {}
    finally { setExpandLoading(null) }
  }

  const handleAddWord = async () => {
    if (!newWord.word || !newWord.meaning) {
      alert("Vui lòng nhập từ và nghĩa");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/vocabulary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          word: newWord.word,
          meaning: newWord.meaning,
          example: newWord.example,
          type: newWord.type,
          level: newWord.level,
          source: "manual",
        }),
      });

      if (res.ok) {
        const data = await res.json();
        console.log(" Word saved:", data);
        
        // Reset form
        setNewWord({
          word: "",
          meaning: "",
          example: "",
          type: "noun",
          level: "intermediate"
        });
        setShowAddForm(false);
        
        // Reload vocabulary
        await loadVocabulary();
      } else {
        const error = await res.json();
        alert(`Lỗi: ${error.error || "Không thể lưu từ"}`);
      }
    } catch (error) {
      console.error("Save error:", error);
      alert("Lỗi khi lưu từ vựng");
    } finally {
      setSaving(false);
    }
  };

  // Quiz functions - Enhanced with multiple question types
  const startQuiz = () => {
    // Check total vocabulary in DB (not filtered view)
    if (vocabulary.length < 4) {
      alert("Cần ít nhất 4 từ vựng trong kho để bắt đầu quiz!");
      return;
    }

    // All words with a word field are valid - meaning is optional
    const validWords = vocabulary.filter((w) => w.word?.trim().length > 0);

    let selectedWords = [...validWords].sort(() => Math.random() - 0.5);
    if (selectedType !== "all") {
      const typeFiltered = selectedWords.filter((w) => normalizeType(getWordType(w)) === selectedType);
      // If type filter gives < 4, fall back to all valid words
      selectedWords = typeFiltered.length >= 4 ? typeFiltered : selectedWords;
    }
    selectedWords = selectedWords.slice(0, 15);

    const questions: QuizQuestion[] = [];
    
    selectedWords.forEach((word, index) => {
      const questionTypes: Array<"multiple_choice" | "fill_blank" | "word_order"> = ["multiple_choice", "fill_blank", "word_order"];
      const randomType = questionTypes[Math.floor(Math.random() * questionTypes.length)];
      
      if (randomType === "multiple_choice") {
        // Multiple choice: What does this word mean?
        const correctMeaning = getMeaning(word);
        const otherWords = validWords
          .filter((w) => w._id !== word._id && getMeaning(w)?.trim())
          .sort(() => Math.random() - 0.5)
          .slice(0, 3);

        // Need at least 3 other words with meaning for multiple choice
        if (!correctMeaning?.trim() || otherWords.length < 3) {
          // Skip this word if can't make valid options
          return;
        }
        const options = [correctMeaning, ...otherWords.map((w) => getMeaning(w))].sort(() => Math.random() - 0.5);
        questions.push({
          word,
          type: "multiple_choice",
          question: `Nghĩa của từ "${word.word}" là gì?`,
          options,
          correctAnswer: correctMeaning
        });
      } else if (randomType === "fill_blank" && getExample(word)) {
        // Fill in the blank: Complete the sentence
        const example = getExample(word);
        const wordInSentence = word.word;
        const blankedSentence = example.replace(new RegExp(`\\b${wordInSentence}\\b`, 'gi'), '______');
        
        if (blankedSentence !== example) { // Make sure word was found
          questions.push({
            word,
            type: "fill_blank",
            question: "Điền từ vào chỗ trống:",
            blankedSentence,
            correctAnswer: wordInSentence.toLowerCase()
          });
        } else {
          // Fallback to multiple choice if word not found in sentence
          const otherWords = validWords.filter((w) => w._id !== word._id && getMeaning(w)).sort(() => Math.random() - 0.5).slice(0, 3);
          const correctMeaning = getMeaning(word);
          const options = [correctMeaning, ...otherWords.map((w) => getMeaning(w))].sort(() => Math.random() - 0.5);
          questions.push({
            word,
            type: "multiple_choice",
            question: `Nghĩa của từ "${word.word}" là gì?`,
            options,
            correctAnswer: correctMeaning
          });
        }
      } else if (randomType === "word_order" && getExample(word)) {
        // Word order: Arrange words to form a sentence
        const example = getExample(word);
        const words = example.split(/\s+/).filter(w => w.length > 0);
        
        if (words.length >= 4 && words.length <= 10) {
          const shuffledWords = [...words].sort(() => Math.random() - 0.5);
          questions.push({
            word: {
              ...word,
              exampleTranslation: getExampleTranslation(word)
            },
            type: "word_order",
            question: "Sắp xếp các từ thành câu đúng:",
            words: shuffledWords,
            correctAnswer: example.toLowerCase().replace(/[.,!?]/g, '').trim()
          });
        } else {
          // Fallback to multiple choice if sentence too long/short
          const otherWords = validWords.filter((w) => w._id !== word._id && getMeaning(w)).sort(() => Math.random() - 0.5).slice(0, 3);
          const correctMeaning = getMeaning(word);
          const options = [correctMeaning, ...otherWords.map((w) => getMeaning(w))].sort(() => Math.random() - 0.5);
          questions.push({
            word,
            type: "multiple_choice",
            question: `Nghĩa của từ "${word.word}" là gì?`,
            options,
            correctAnswer: correctMeaning
          });
        }
      } else {
        // Fallback: always create multiple_choice for words without example
        const correctMeaning = getMeaning(word);
        const otherWords = validWords
          .filter((w) => w._id !== word._id && getMeaning(w)?.trim())
          .sort(() => Math.random() - 0.5)
          .slice(0, 3);
        if (correctMeaning?.trim() && otherWords.length >= 3) {
          const options = [correctMeaning, ...otherWords.map((w) => getMeaning(w))].sort(() => Math.random() - 0.5);
          questions.push({
            word,
            type: "multiple_choice",
            question: `Nghĩa của từ "${word.word}" là gì?`,
            options,
            correctAnswer: correctMeaning
          });
        }
      }
    });

    if (questions.length < 1) {
      alert("Từ vựng chưa có nghĩa (meaning). Hãy thêm nghĩa cho từ để bắt đầu quiz!");
      return;
    }

    setQuizQuestions(questions);
    setCurrentQuestionIndex(0);
    setQuizScore(0);
    setQuizComplete(false);
    setSelectedAnswer(null);
    setShowResult(false);
    setQuizMode(true);
  };

  const handleAnswer = (answer: string) => {
    if (showResult) return;
    setSelectedAnswer(answer);
    setShowResult(true);
    
    const currentQ = quizQuestions[currentQuestionIndex];
    let isCorrect = false;
    
    if (currentQ.type === "multiple_choice") {
      isCorrect = answer === currentQ.correctAnswer;
    } else if (currentQ.type === "fill_blank") {
      isCorrect = answer.toLowerCase().trim() === currentQ.correctAnswer.toLowerCase().trim();
    } else if (currentQ.type === "word_order") {
      const userAnswer = answer.toLowerCase().replace(/[.,!?]/g, '').trim();
      const correctAnswer = currentQ.correctAnswer.toLowerCase().replace(/[.,!?]/g, '').trim();
      isCorrect = userAnswer === correctAnswer;
    }
    
    if (isCorrect) setQuizScore((prev) => prev + 1);

    setTimeout(() => {
      if (currentQuestionIndex < quizQuestions.length - 1) {
        setCurrentQuestionIndex((prev) => prev + 1);
        setSelectedAnswer(null);
        setShowResult(false);
      } else {
        setQuizComplete(true);
      }
    }, 1500);
  };

  const exitQuiz = () => {
    setQuizMode(false);
    setQuizQuestions([]);
  };

  if (status === "loading" || loading) {
    return (
      <DashboardLayout>
        <div className="p-6 flex flex-col items-center justify-center min-h-[50vh] gap-4">
          <motion.div className="text-4xl" animate={{ scale: [1, 1.1, 1] }} transition={{ duration: 1.5, repeat: Infinity }}></motion.div>
          <p className="text-gray-500">Đang tải...</p>
        </div>
      </DashboardLayout>
    );
  }

  // Quiz Mode UI
  if (loadError) return <DashboardLayout><div className="vt-shell p-6"><section className="vt-card mx-auto max-w-2xl space-y-4 p-8">
    <h1 className="text-2xl font-bold">Chưa tải được kho từ</h1><p role="alert">Không thể xác nhận số từ đã lưu. Kiểm tra kết nối rồi thử lại.</p>
    <button type="button" onClick={() => void loadVocabulary()} className="vt-button vt-button-primary">Thử tải lại</button>
  </section></div></DashboardLayout>;
  if (quizMode) {
    return (
      <DashboardLayout>
        {!quizComplete ? (
          <VocabularyQuiz
            questions={quizQuestions}
            onExit={exitQuiz}
            onComplete={(finalScore) => {
              setQuizScore(finalScore);
              setQuizComplete(true);
            }}
            speakWord={speakWord}
          />
        ) : (
          <div className="p-6 md:p-8 max-w-3xl mx-auto">
            <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} className="bg-white rounded-3xl shadow-xl p-8 text-center">
              <Trophy className="w-20 h-20 text-yellow-500 mx-auto mb-4" />
              <h2 className="text-3xl font-bold mb-2">Hoàn thành!</h2>
              <p className="text-xl text-gray-600 mb-6">Bạn đạt <span className="font-bold text-teal-600">{quizScore}/{quizQuestions.length}</span> điểm</p>
              <p className="mb-6 text-sm text-slate-600">Điểm luyện nhanh chỉ hiển thị trong phiên này, chưa được lưu vào lịch ôn hoặc bảng điểm lớp.</p>
              <div className="flex gap-4 justify-center">
                <button onClick={exitQuiz} className="px-6 py-3 bg-gray-100 rounded-xl hover:bg-gray-200">Quay lại</button>
                <button onClick={startQuiz} className="px-6 py-3 bg-teal-600 text-white rounded-xl hover:bg-teal-700">Chơi lại</button>
              </div>
            </motion.div>
          </div>
        )}
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout>
      <div className="vt-shell p-4 sm:p-6 md:p-8 max-w-6xl mx-auto">
        {/* Header */}
        <div className="flex flex-col gap-5 mb-6 rounded-3xl border border-blue-200 bg-gradient-to-br from-blue-950 via-blue-900 to-blue-700 p-6 sm:p-8 text-white">
          <div>
            <p className="mb-3 text-xs font-bold uppercase tracking-[.18em] text-blue-200">VietTalk · Không gian từ vựng</p>
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight flex items-center gap-3">
              <BookOpen aria-hidden="true" className="w-8 h-8 text-blue-200" />
              Kho từ vựng
            </h1>
            <p className="mt-3 max-w-xl text-blue-100 leading-relaxed">Giữ từ trong ngữ cảnh. Chọn nhóm để xem lại, rồi luyện nhớ từng từ theo lịch ôn của bạn.</p>
            <p className="mt-4 text-sm text-blue-100">{vocabulary.length} từ trong kho · {structures.length} cấu trúc đã lưu</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/dashboard-new/teaching-review" className="vt-button bg-white text-blue-950 hover:bg-blue-50 gap-2"><Play size={18} aria-hidden="true" /> Ôn tất cả từ đến hạn</Link>
            <button aria-label="Làm mới kho từ" onClick={loadVocabulary} className="vt-button border border-blue-300/50 bg-white/10 text-white hover:bg-white/20 gap-2">
              <RefreshCw className="w-4 h-4" aria-hidden="true" /> Làm mới
            </button>
            <button 
              onClick={() => setShowAddForm(!showAddForm)} 
              className="vt-button border border-blue-300/50 bg-white/10 text-white hover:bg-white/20 gap-2"
            >
              <svg className="w-4 h-4 sm:w-5 sm:h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
              </svg>
              Thêm từ
            </button>
            {!paidAiDisabled && <button onClick={() => router.push("/dashboard-new/documents-simple")} className="vt-button border border-blue-300/50 bg-white/10 text-white hover:bg-white/20 gap-2">
              <Upload className="w-4 h-4" aria-hidden="true" /> Nhập tài liệu
            </button>}
          </div>
        </div>

        <section aria-labelledby="vocabulary-groups-heading" className="mb-6">
          <div className="mb-3"><h2 id="vocabulary-groups-heading" className="text-lg font-bold text-slate-900">Chọn nhóm từ để bắt đầu</h2><p className="text-sm text-slate-600">Nhóm theo nguồn đã lưu trong kho; đây không phải bộ thẻ công khai hoặc một thư viện mới.</p></div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {[
              { source: "all", title: "Toàn bộ kho từ", description: "Xem, tìm kiếm và chọn từ cần luyện.", count: vocabulary.length },
              { source: "manual", title: "Từ tự thêm", description: "Những từ bạn đã nhập cùng nghĩa và ví dụ.", count: vocabulary.filter(word => word.source === "manual").length },
              { source: "document", title: "Từ tài liệu", description: "Từ đã lưu từ tài liệu trước đây.", count: vocabulary.filter(word => word.source === "document" || word.source?.startsWith("document_")).length },
            ].map(group => <button type="button" key={group.source} aria-pressed={selectedSource === group.source && activeTab === "vocabulary"}
              onClick={() => { setActiveTab("vocabulary"); setSelectedSource(group.source); setSelectedType("all"); setSearchTerm(""); }}
              className={`vt-card p-5 text-left transition hover:border-blue-400 ${selectedSource === group.source && activeTab === "vocabulary" ? "border-blue-500 ring-1 ring-blue-500" : ""}`}>
              <span className="text-xs font-bold uppercase tracking-wide text-blue-700">{group.count} từ đã lưu</span><h3 className="mt-2 text-lg font-bold text-slate-900">{group.title}</h3>
              <p className="mt-1 text-sm text-slate-600">{group.description}</p><span className="mt-4 block text-sm font-semibold text-blue-700">Xem nhóm →</span>
            </button>)}
          </div>
        </section>

        {/* Tabs */}
        <div className="flex gap-1 sm:gap-2 mb-4 sm:mb-6 bg-gray-100 p-1 rounded-xl" role="group" aria-label="Nội dung kho đã lưu">
          <button aria-pressed={activeTab === "vocabulary"} onClick={() => setActiveTab("vocabulary")}
            className={`flex-1 flex items-center justify-center gap-1 sm:gap-2 px-2 sm:px-4 py-2 sm:py-3 rounded-lg font-medium transition text-xs sm:text-base ${activeTab === "vocabulary" ? "bg-white text-teal-600 shadow" : "text-gray-600 hover:text-gray-900"}`}>
            <BookOpen className="w-4 h-4 sm:w-5 sm:h-5" />
            <span>Từ vựng</span>
            <span className="text-xs bg-teal-100 text-teal-600 px-1.5 sm:px-2 py-0.5 rounded-full">{vocabulary.length}</span>
          </button>
          <button aria-pressed={activeTab === "structures"} onClick={() => setActiveTab("structures")}
            className={`flex-1 flex items-center justify-center gap-1 sm:gap-2 px-2 sm:px-4 py-2 sm:py-3 rounded-lg font-medium transition text-xs sm:text-base ${activeTab === "structures" ? "bg-white text-purple-600 shadow" : "text-gray-600 hover:text-gray-900"}`}>
            <Languages className="w-4 h-4 sm:w-5 sm:h-5" />
            <span>Cấu trúc</span>
            <span className="text-xs bg-purple-100 text-purple-600 px-1.5 sm:px-2 py-0.5 rounded-full">{structures.length}</span>
          </button>
          <button aria-pressed={activeTab === "topics"} onClick={() => setActiveTab("topics")}
            className={`flex-1 flex items-center justify-center gap-1 sm:gap-2 px-2 sm:px-4 py-2 sm:py-3 rounded-lg font-medium transition text-xs sm:text-base ${activeTab === "topics" ? "bg-white text-blue-600 shadow" : "text-gray-600 hover:text-gray-900"}`}>
            <Network className="w-4 h-4 sm:w-5 sm:h-5" />
            <span>Chủ đề</span>
            <span className="text-xs bg-blue-100 text-blue-600 px-1.5 sm:px-2 py-0.5 rounded-full">{topics.length}</span>
          </button>
        </div>

        {/* Quiz Button - only for vocabulary tab */}
        {activeTab === "vocabulary" && vocabulary.length >= 4 && (
          <motion.button onClick={startQuiz} whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.98 }}
            className="w-full mb-4 sm:mb-6 p-3 sm:p-4 bg-blue-800 hover:bg-blue-900 text-white rounded-2xl flex items-center justify-center gap-2 sm:gap-3">
            <Play className="w-5 h-5 sm:w-6 sm:h-6" />
            <span className="text-base sm:text-lg font-bold">Luyện toàn bộ kho · không theo bộ lọc</span>
            <Zap className="w-5 h-5 sm:w-6 sm:h-6" />
          </motion.button>
        )}

        {/* Type Filter - only for vocabulary tab */}
        {activeTab === "vocabulary" && (
          <div className="mb-4 sm:mb-6">
            <div className="flex items-center gap-2 mb-2 sm:mb-3">
              <Filter className="w-4 h-4 sm:w-5 sm:h-5 text-gray-500" />
              <span className="font-medium text-gray-700 text-sm sm:text-base">Lọc theo loại từ:</span>
            </div>
            <div className="flex flex-wrap gap-1.5 sm:gap-2">
              {WORD_TYPES.map((type) => {
                const count = type.key === "all" ? sourceFilteredVocabulary.length : groupedVocabulary[type.key]?.length || 0;
                return (
                  <button key={type.key} onClick={() => setSelectedType(type.key)}
                    className={`px-2 sm:px-4 py-1.5 sm:py-2 rounded-xl font-medium transition flex items-center gap-1 sm:gap-2 text-xs sm:text-sm ${selectedType === type.key ? "bg-teal-500 text-white shadow-md" : "bg-white text-gray-700 hover:bg-gray-100 border border-gray-200"}`}>
                    <span>{type.label}</span>
                    <span className={`text-xs px-1.5 sm:px-2 py-0.5 rounded-full ${selectedType === type.key ? "bg-white/20" : "bg-gray-100"}`}>{count}</span>
                  </button>
                );
              })}
            </div>
            
            {/* Source Filter */}
            <div className="flex items-center gap-2 mt-3 sm:mt-4 mb-2">
              <BookOpen className="w-4 h-4 sm:w-5 sm:h-5 text-gray-500" />
              <span className="font-medium text-gray-700 text-sm sm:text-base">Lọc theo nguồn:</span>
            </div>
            <div className="flex flex-wrap gap-1.5 sm:gap-2">
              <button 
                onClick={() => setSelectedSource("all")}
                className={`px-2 sm:px-4 py-1.5 sm:py-2 rounded-xl font-medium transition flex items-center gap-1 sm:gap-2 text-xs sm:text-sm ${selectedSource === "all" ? "bg-purple-500 text-white shadow-md" : "bg-white text-gray-700 hover:bg-gray-100 border border-gray-200"}`}
              >
                <span>Tất cả</span>
                <span className={`text-xs px-1.5 sm:px-2 py-0.5 rounded-full ${selectedSource === "all" ? "bg-white/20" : "bg-gray-100"}`}>
                  {vocabulary.length}
                </span>
              </button>
              <button 
                onClick={() => setSelectedSource("voice_chat")}
                className={`px-2 sm:px-4 py-1.5 sm:py-2 rounded-xl font-medium transition flex items-center gap-1 sm:gap-2 text-xs sm:text-sm ${selectedSource === "voice_chat" ? "bg-purple-500 text-white shadow-md" : "bg-white text-gray-700 hover:bg-gray-100 border border-gray-200"}`}
              >
                <span> Chat</span>
                <span className={`text-xs px-1.5 sm:px-2 py-0.5 rounded-full ${selectedSource === "voice_chat" ? "bg-white/20" : "bg-gray-100"}`}>
                  {vocabulary.filter(v => v.source === "voice_chat" || v.source === "english_live_chat").length}
                </span>
              </button>
              <button 
                onClick={() => setSelectedSource("document")}
                className={`px-2 sm:px-4 py-1.5 sm:py-2 rounded-xl font-medium transition flex items-center gap-1 sm:gap-2 text-xs sm:text-sm ${selectedSource === "document" ? "bg-purple-500 text-white shadow-md" : "bg-white text-gray-700 hover:bg-gray-100 border border-gray-200"}`}
              >
                <span> Tài liệu</span>
                <span className={`text-xs px-1.5 sm:px-2 py-0.5 rounded-full ${selectedSource === "document" ? "bg-white/20" : "bg-gray-100"}`}>
                  {vocabulary.filter(v => v.source === "document" || v.source?.startsWith("document_")).length}
                </span>
              </button>
              <button 
                onClick={() => setSelectedSource("manual")}
                className={`px-2 sm:px-4 py-1.5 sm:py-2 rounded-xl font-medium transition flex items-center gap-1 sm:gap-2 text-xs sm:text-sm ${selectedSource === "manual" ? "bg-purple-500 text-white shadow-md" : "bg-white text-gray-700 hover:bg-gray-100 border border-gray-200"}`}
              >
                <span> Thủ công</span>
                <span className={`text-xs px-1.5 sm:px-2 py-0.5 rounded-full ${selectedSource === "manual" ? "bg-white/20" : "bg-gray-100"}`}>
                  {vocabulary.filter(v => v.source === "manual").length}
                </span>
              </button>
            </div>
          </div>
        )}

        {/* Search - Enhanced with database search */}
        <div className="relative mb-4 sm:mb-6">
          <Search className="absolute left-3 sm:left-4 top-1/2 -translate-y-1/2 w-4 h-4 sm:w-5 sm:h-5 text-gray-400" />
          <input 
            type="text" 
            aria-label="Tìm trong kho từ đã lưu"
            placeholder="Tìm kiếm..." 
            value={searchTerm} 
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 sm:pl-12 pr-10 sm:pr-12 py-2 sm:py-3 bg-white border border-gray-200 rounded-xl focus:ring-2 focus:ring-teal-500 focus:border-transparent shadow-sm text-sm sm:text-base" 
          />
          {searchTerm && (
            <button
              onClick={() => setSearchTerm("")}
              aria-label="Xóa nội dung tìm kiếm"
              className="absolute right-3 sm:right-4 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
            >
              <X className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>
          )}
        </div>

        {/* Add New Word Form */}
        {showAddForm && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="mb-4 sm:mb-6 bg-white rounded-xl shadow-lg p-3 sm:p-4 md:p-6 border-2 border-green-200"
          >
            <h3 className="text-base sm:text-lg md:text-xl font-bold text-gray-900 mb-3 sm:mb-4 flex items-center gap-2">
              <svg className="w-5 h-5 sm:w-6 sm:h-6 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
              </svg>
              Thêm từ vựng mới
            </h3>
            
            <div className="space-y-3 sm:space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                <div>
                  <label className="block text-xs sm:text-sm font-medium text-gray-700 mb-1 sm:mb-2">
                    Từ vựng <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={newWord.word}
                    onChange={(e) => setNewWord({ ...newWord, word: e.target.value })}
                    placeholder="Nhập từ..."
                    className="w-full px-3 sm:px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-transparent text-sm sm:text-base"
                  />
                </div>
                
                <div>
                  <label className="block text-xs sm:text-sm font-medium text-gray-700 mb-1 sm:mb-2">
                    Nghĩa <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={newWord.meaning}
                    onChange={(e) => setNewWord({ ...newWord, meaning: e.target.value })}
                    placeholder="Nhập nghĩa..."
                    className="w-full px-3 sm:px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-transparent text-sm sm:text-base"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs sm:text-sm font-medium text-gray-700 mb-1 sm:mb-2">
                  Câu ví dụ
                </label>
                <input
                  type="text"
                  value={newWord.example}
                  onChange={(e) => setNewWord({ ...newWord, example: e.target.value })}
                  placeholder="Nhập câu ví dụ..."
                  className="w-full px-3 sm:px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-transparent text-sm sm:text-base"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                <div>
                  <label className="block text-xs sm:text-sm font-medium text-gray-700 mb-1 sm:mb-2">
                    Loại từ
                  </label>
                  <select
                    value={newWord.type}
                    onChange={(e) => setNewWord({ ...newWord, type: e.target.value })}
                    className="w-full px-3 sm:px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-transparent text-sm sm:text-base"
                  >
                    <option value="noun">Danh từ</option>
                    <option value="verb">Động từ</option>
                    <option value="adjective">Tính từ</option>
                    <option value="adverb">Trạng từ</option>
                    <option value="preposition">Giới từ</option>
                    <option value="other">Khác</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-medium text-gray-700 mb-1 sm:mb-2">
                    Cấp độ
                  </label>
                  <select
                    value={newWord.level}
                    onChange={(e) => setNewWord({ ...newWord, level: e.target.value })}
                    className="w-full px-3 sm:px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-transparent text-sm sm:text-base"
                  >
                    <option value="beginner">Cơ bản</option>
                    <option value="intermediate">Trung cấp</option>
                    <option value="advanced">Nâng cao</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="flex flex-col-reverse sm:flex-row gap-2 sm:gap-3 sm:justify-end">
              <button
                onClick={() => {
                  setShowAddForm(false);
                  setNewWord({
                    word: "",
                    meaning: "",
                    example: "",
                    type: "noun",
                    level: "intermediate"
                  });
                }}
                className="w-full sm:w-auto px-4 sm:px-6 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition-colors text-sm sm:text-base"
              >
                Hủy
              </button>
              <button
                onClick={handleAddWord}
                disabled={saving || !newWord.word || !newWord.meaning}
                className="w-full sm:w-auto px-4 sm:px-6 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:bg-gray-300 disabled:cursor-not-allowed flex items-center justify-center gap-2 transition-colors text-sm sm:text-base"
              >
                {saving ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    Đang lưu...
                  </>
                ) : (
                  <>
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                    </svg>
                    Lưu từ vựng
                  </>
                )}
              </button>
            </div>
          </motion.div>
        )}

        {/* Vocabulary List */}
        {activeTab === "vocabulary" && (
          <div className="space-y-3 sm:space-y-4">
            {filteredVocabulary.length === 0 ? (
              <div className="text-center py-8 sm:py-12 text-gray-500">
                <BookOpen className="w-12 h-12 sm:w-16 sm:h-16 mx-auto mb-3 sm:mb-4 text-gray-300" />
                <p className="text-sm sm:text-base">Chưa có từ vựng nào</p>
              </div>
            ) : (
              filteredVocabulary.map((word) => (
                <motion.div
                  key={word._id}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="bg-white rounded-xl shadow-md p-3 sm:p-4 md:p-6 hover:shadow-lg transition-shadow border border-gray-100"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 sm:gap-4">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 sm:gap-3 mb-2">
                        <h3 className="text-lg sm:text-xl md:text-2xl font-bold text-gray-900 break-words">{word.word}</h3>
                        <button
                          onClick={() => speakWord(word.word)}
                          className="flex-shrink-0 p-1.5 sm:p-2 hover:bg-gray-100 rounded-lg transition-colors"
                        >
                          <Volume2 className="w-4 h-4 sm:w-5 sm:h-5 text-teal-600" />
                        </button>
                        {word.ipa && (
                          <span className="text-xs sm:text-sm text-gray-500 font-mono">/{word.ipa}/</span>
                        )}
                      </div>
                      <p className="text-sm sm:text-base md:text-lg text-gray-700 mb-2 break-words">{getMeaning(word)}</p>
                      {getMeaningVi(word) && (
                        <p className="text-sm sm:text-base text-teal-600 mb-2 break-words italic">→ {getMeaningVi(word)}</p>
                      )}
                      {getExample(word) && (
                        <div className="mt-2 sm:mt-3 p-2 sm:p-3 bg-gray-50 rounded-lg overflow-hidden">
                          <div className="flex items-start gap-2">
                            <p className="text-xs sm:text-sm text-gray-600 italic flex-1 min-w-0 line-clamp-3 break-words">{getExample(word)}</p>
                            <button
                              onClick={() => speakSentence(getExample(word))}
                              className="flex-shrink-0 p-1 hover:bg-gray-200 rounded transition-colors"
                            >
                              <Volume2 className="w-3 h-3 sm:w-4 sm:h-4 text-gray-500" />
                            </button>
                          </div>
                          {getExampleTranslation(word) && (
                            <p className="text-xs text-gray-500 mt-1 line-clamp-2 break-words">{getExampleTranslation(word)}</p>
                          )}
                          {getExampleVi(word) && (
                            <p className="text-xs text-teal-600 mt-1 line-clamp-2 break-words italic">→ {getExampleVi(word)}</p>
                          )}
                          {!getExampleVi(word) && !getExampleTranslation(word) && (
                            <button
                              onClick={async () => {
                                // First expand knowledge graph if not already expanded
                                if (!expandData[word._id]) {
                                  await expandWord(word);
                                } else {
                                  // If already expanded, just fetch translation
                                  await fetchVietnameseTranslation(word, expandData[word._id]);
                                }
                              }}
                              className="text-xs text-teal-600 hover:text-teal-700 mt-1 font-medium"
                            >
                              Dịch sang Tiếng Việt
                            </button>
                          )}
                          {getExampleVi(word) && vietnameseTranslations[word._id] && (
                            <button
                              onClick={async () => {
                                await fetchVietnameseTranslation(word, expandData[word._id]);
                              }}
                              className="text-xs text-teal-600 hover:text-teal-700 mt-1 font-medium ml-2"
                            >
                              Dịch lại
                            </button>
                          )}
                        </div>
                      )}
                      <div className="flex flex-wrap gap-1.5 sm:gap-2 mt-2 sm:mt-3">
                        <span className="px-2 sm:px-3 py-0.5 sm:py-1 bg-teal-100 text-teal-700 rounded-full text-xs sm:text-sm font-medium">
                          {getWordType(word)}
                        </span>
                        <span className="px-2 sm:px-3 py-0.5 sm:py-1 bg-blue-100 text-blue-700 rounded-full text-xs sm:text-sm">
                          {word.level}
                        </span>
                        {word.source && (
                          <span className="px-2 sm:px-3 py-0.5 sm:py-1 bg-purple-100 text-purple-700 rounded-full text-xs sm:text-sm">
                            {word.source === "voice_chat" ? " Chat" : 
                             word.source === "english_live_chat" ? " English Chat" :
                             word.source === "document" || word.source?.startsWith("document_") ? " Tài liệu" : 
                             word.source === "manual" ? " Thủ công" : 
                             ` ${word.source}`}
                          </span>
                        )}
                      </div>
                    </div>
                    <button
                      onClick={() => deleteWord(word._id)}
                      disabled={deletingId === word._id}
                      className="flex-shrink-0 p-2 text-red-500 hover:bg-red-50 rounded-lg transition-colors disabled:opacity-50"
                    >
                      {deletingId === word._id ? (
                        <RefreshCw className="w-4 h-4 sm:w-5 sm:h-5 animate-spin" />
                      ) : (
                        <Trash2 className="w-4 h-4 sm:w-5 sm:h-5" />
                      )}
                    </button>
                  </div>

                  {/* Knowledge Graph Expand Button */}
                  <div className="mt-3 border-t border-gray-100 pt-3">
                    <button
                      onClick={() => expandWord(word)}
                      className={`flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg transition-colors ${
                        expandedWordId === word._id
                          ? "bg-teal-100 text-teal-700"
                          : "bg-gray-100 text-gray-600 hover:bg-teal-50 hover:text-teal-700"
                      }`}
                    >
                      {expandLoading === word._id ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Network className="w-3.5 h-3.5" />
                      )}
                      {expandedWordId === word._id ? "Thu gọn" : "Mở rộng tri thức"}
                    </button>

                    {/* Knowledge Graph Panel */}
                    <AnimatePresence>
                      {expandedWordId === word._id && (
                        <motion.div
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: "auto" }}
                          exit={{ opacity: 0, height: 0 }}
                          className="mt-3 overflow-hidden"
                        >
                          {expandLoading === word._id ? (
                            <div className="flex items-center gap-2 text-sm text-gray-500 py-4">
                              <RefreshCw className="w-4 h-4 animate-spin text-teal-500" />
                              Đang xây dựng đồ thị tri thức...
                            </div>
                          ) : expandData[word._id] ? (
                            <div className="space-y-3 bg-gradient-to-br from-teal-50 to-emerald-50 rounded-xl p-4 border border-teal-100">
                              <h4 className="text-sm font-bold text-teal-800 flex items-center gap-1.5">
                                <Network className="w-4 h-4" />
                                Đồ thị tri thức: <span className="text-teal-600">"{word.word}"</span>
                              </h4>

                              {/* Collocations */}
                              {expandData[word._id].collocations?.length > 0 && (
                                <div>
                                  <p className="text-xs font-semibold text-gray-600 mb-1.5">Collocations</p>
                                  <div className="flex flex-wrap gap-1.5">
                                    {expandData[word._id].collocations.map((c: string, i: number) => (
                                      <div key={i} className="flex flex-col gap-0.5">
                                        <span className="text-xs bg-blue-100 text-blue-700 px-2.5 py-1 rounded-full border border-blue-200 font-medium">{c}</span>
                                        {vietnameseTranslations[word._id]?.collocationsVi?.[i] && (
                                          <span className="text-xs text-teal-600 px-2.5 italic">→ {vietnameseTranslations[word._id].collocationsVi[i]}</span>
                                        )}
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}

                              {/* Phrases */}
                              {expandData[word._id].phrases?.length > 0 && (
                                <div>
                                  <p className="text-xs font-semibold text-gray-600 mb-1.5">Phrases & Idioms</p>
                                  <div className="flex flex-wrap gap-1.5">
                                    {expandData[word._id].phrases.map((p: string, i: number) => (
                                      <div key={i} className="flex flex-col gap-0.5">
                                        <span className="text-xs bg-purple-100 text-purple-700 px-2.5 py-1 rounded-full border border-purple-200 font-medium">{p}</span>
                                        {vietnameseTranslations[word._id]?.phrasesVi?.[i] && (
                                          <span className="text-xs text-teal-600 px-2.5 italic">→ {vietnameseTranslations[word._id].phrasesVi[i]}</span>
                                        )}
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}

                              {/* Noun Phrases */}
                              {expandData[word._id].nounPhrases?.length > 0 && (
                                <div>
                                  <p className="text-xs font-semibold text-gray-600 mb-1.5">Noun Phrases</p>
                                  <div className="flex flex-wrap gap-1.5">
                                    {expandData[word._id].nounPhrases.map((np: string, i: number) => (
                                      <div key={i} className="flex flex-col gap-0.5">
                                        <span className="text-xs bg-amber-100 text-amber-700 px-2.5 py-1 rounded-full border border-amber-200 font-medium">{np}</span>
                                        {vietnameseTranslations[word._id]?.nounPhrasesVi?.[i] && (
                                          <span className="text-xs text-teal-600 px-2.5 italic">→ {vietnameseTranslations[word._id].nounPhrasesVi[i]}</span>
                                        )}
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}

                              {/* Example Sentences */}
                              {expandData[word._id].sentences?.length > 0 && (
                                <div>
                                  <p className="text-xs font-semibold text-gray-600 mb-1.5">Example Sentences</p>
                                  <div className="space-y-1.5">
                                    {expandData[word._id].sentences.map((s: string, i: number) => (
                                      <div key={i} className="flex flex-col gap-1">
                                        <div className="flex items-start gap-2">
                                          <span className="text-teal-500 font-bold text-xs mt-0.5 flex-shrink-0">{i + 1}.</span>
                                          <div className="flex-1">
                                            <p className="text-xs text-gray-700 italic leading-relaxed">{s}</p>
                                            {vietnameseTranslations[word._id]?.sentencesVi?.[i] && (
                                              <p className="text-xs text-teal-600 italic leading-relaxed mt-0.5">→ {vietnameseTranslations[word._id].sentencesVi[i]}</p>
                                            )}
                                          </div>
                                          <button onClick={() => speakSentence(s)} className="flex-shrink-0 p-0.5 hover:bg-teal-100 rounded transition-colors">
                                            <Volume2 className="w-3 h-3 text-teal-500" />
                                          </button>
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}

                              {/* Synonyms & Antonyms */}
                              <div className="flex flex-wrap gap-4">
                                {expandData[word._id].synonyms?.length > 0 && (
                                  <div>
                                    <p className="text-xs font-semibold text-gray-600 mb-1">Synonyms</p>
                                    <div className="flex flex-wrap gap-1">
                                      {expandData[word._id].synonyms.map((s: string, i: number) => (
                                        <div key={i} className="flex flex-col gap-0.5">
                                          <span className="text-xs bg-green-100 text-green-700 px-2 py-0.5 rounded-full">{s}</span>
                                          {vietnameseTranslations[word._id]?.synonymsVi?.[i] && (
                                            <span className="text-xs text-teal-600 px-2 italic">→ {vietnameseTranslations[word._id].synonymsVi[i]}</span>
                                          )}
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                )}
                                {expandData[word._id].antonyms?.length > 0 && (
                                  <div>
                                    <p className="text-xs font-semibold text-gray-600 mb-1">Antonyms</p>
                                    <div className="flex flex-wrap gap-1">
                                      {expandData[word._id].antonyms.map((a: string, i: number) => (
                                        <div key={i} className="flex flex-col gap-0.5">
                                          <span className="text-xs bg-red-100 text-red-700 px-2 py-0.5 rounded-full">{a}</span>
                                          {vietnameseTranslations[word._id]?.antonymsVi?.[i] && (
                                            <span className="text-xs text-teal-600 px-2 italic">→ {vietnameseTranslations[word._id].antonymsVi[i]}</span>
                                          )}
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                )}
                              </div>

                              {/* Translate Knowledge Graph Button */}
                              <button
                                onClick={() => fetchVietnameseTranslation(word, expandData[word._id])}
                                className={`mt-3 w-full px-3 py-2 rounded-lg text-xs font-medium transition-colors flex items-center justify-center gap-1.5 ${
                                  vietnameseTranslations[word._id]
                                    ? "bg-green-100 text-green-700 hover:bg-green-200"
                                    : "bg-teal-100 text-teal-700 hover:bg-teal-200"
                                }`}
                              >
                                <Languages className="w-3.5 h-3.5" />
                                {vietnameseTranslations[word._id] ? "✓ Đã dịch" : "Dịch toàn bộ đồ thị tri thức sang Tiếng Việt"}
                              </button>
                            </div>
                          ) : null}
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                </motion.div>
              ))
            )}
          </div>
        )}

        {/* Structures List */}
        {activeTab === "structures" && (
          <div className="space-y-3 sm:space-y-4">
            {filteredStructures.length === 0 ? (
              <div className="text-center py-8 sm:py-12 text-gray-500">
                <Languages className="w-12 h-12 sm:w-16 sm:h-16 mx-auto mb-3 sm:mb-4 text-gray-300" />
                <p className="text-sm sm:text-base">Chưa có cấu trúc nào</p>
              </div>
            ) : (
              filteredStructures.map((structure) => (
                <motion.div
                  key={structure._id}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="bg-white rounded-xl shadow-md p-3 sm:p-4 md:p-6 hover:shadow-lg transition-shadow border border-purple-100"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 sm:gap-4">
                    <div className="flex-1 min-w-0">
                      <h3 className="text-lg sm:text-xl md:text-2xl font-bold text-purple-900 mb-2 break-words">{structure.word}</h3>
                      <p className="text-sm sm:text-base md:text-lg text-gray-700 mb-2 break-words">{getMeaning(structure)}</p>
                      {getExample(structure) && (
                        <div className="mt-2 sm:mt-3 p-2 sm:p-3 bg-purple-50 rounded-lg overflow-hidden">
                          <p className="text-xs sm:text-sm text-gray-600 italic line-clamp-3 break-words">{getExample(structure)}</p>
                          {getExampleTranslation(structure) && (
                            <p className="text-xs text-gray-500 mt-1 line-clamp-2 break-words">{getExampleTranslation(structure)}</p>
                          )}
                        </div>
                      )}
                    </div>
                    <button
                      onClick={() => deleteWord(structure._id)}
                      disabled={deletingId === structure._id}
                      className="flex-shrink-0 p-2 text-red-500 hover:bg-red-50 rounded-lg transition-colors disabled:opacity-50"
                    >
                      {deletingId === structure._id ? (
                        <RefreshCw className="w-4 h-4 sm:w-5 sm:h-5 animate-spin" />
                      ) : (
                        <Trash2 className="w-4 h-4 sm:w-5 sm:h-5" />
                      )}
                    </button>
                  </div>
                </motion.div>
              ))
            )}
          </div>
        )}

        {/* Topics List */}
        {activeTab === "topics" && (
          <div className="space-y-3 sm:space-y-4">
            {topics.length === 0 ? (
              <div className="text-center py-8 sm:py-12 text-gray-500">
                <Network className="w-12 h-12 sm:w-16 sm:h-16 mx-auto mb-3 sm:mb-4 text-gray-300" />
                <p className="text-sm sm:text-base">Chưa có chủ đề nào</p>
                <p className="text-xs sm:text-sm text-gray-400 mt-2">
                  Chủ đề cũ trên thiết bị chưa xác minh chủ sở hữu nên không hiển thị. Hãy dùng nhóm theo nguồn để xem từ đã lưu của tài khoản này.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
                {topics.map((topic, index) => (
                  <motion.div
                    key={index}
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: index * 0.1 }}
                    className="bg-gradient-to-br from-blue-50 to-purple-50 rounded-xl shadow-md p-3 sm:p-4 md:p-6 hover:shadow-lg transition-shadow border border-blue-100"
                  >
                    <div className="flex items-center justify-between mb-3">
                      <h3 className="text-lg sm:text-xl md:text-2xl font-bold text-blue-900 flex items-center gap-2">
                        <Network className="w-5 h-5 text-blue-600" />
                        Topic {index + 1}
                      </h3>
                      <span className="text-xs bg-blue-100 text-blue-600 px-2 py-1 rounded-full">
                        {topic.items?.length || topic.item_count || 0} từ
                      </span>
                    </div>
                    
                    {/* Topic Name */}
                    {(topic.topic_name || topic.topic_label) && (
                      <p className="text-sm sm:text-base md:text-lg text-gray-700 mb-3 font-medium">
                         {topic.topic_name || topic.topic_label}
                      </p>
                    )}
                    
                    {/* Core Phrase */}
                    {topic.core_phrase && (
                      <div className="mb-3 p-2 bg-yellow-100 border border-yellow-200 rounded-lg">
                        <p className="text-xs sm:text-sm text-yellow-800">
                           <strong>Từ khóa chính:</strong> {topic.core_phrase}
                        </p>
                      </div>
                    )}
                    
                    {/* Topic Items */}
                    {topic.items && topic.items.length > 0 && (
                      <div className="space-y-3">
                        {/* Phrases */}
                        {topic.items.filter((item: any) => item.type === 'phrase').length > 0 && (
                          <div>
                            <p className="text-xs sm:text-sm font-semibold text-green-600 mb-2">
                               Cụm từ ({topic.items.filter((item: any) => item.type === 'phrase').length}):
                            </p>
                            <div className="flex flex-wrap gap-1 sm:gap-2">
                              {topic.items
                                .filter((item: any) => item.type === 'phrase')
                                .slice(0, 4)
                                .map((item: any, i: number) => (
                                  <span key={i} className="text-xs sm:text-sm bg-green-100 text-green-700 px-2 py-1 rounded border border-green-200 font-medium">
                                    {item.word || item.phrase || item.term}
                                  </span>
                                ))}
                              {topic.items.filter((item: any) => item.type === 'phrase').length > 4 && (
                                <span className="text-xs text-gray-500 px-2 py-1">
                                  +{topic.items.filter((item: any) => item.type === 'phrase').length - 4} khác
                                </span>
                              )}
                            </div>
                          </div>
                        )}
                        
                        {/* Words */}
                        {topic.items.filter((item: any) => item.type === 'word').length > 0 && (
                          <div>
                            <p className="text-xs sm:text-sm font-semibold text-blue-600 mb-2">
                               Từ đơn ({topic.items.filter((item: any) => item.type === 'word').length}):
                            </p>
                            <div className="flex flex-wrap gap-1 sm:gap-2">
                              {topic.items
                                .filter((item: any) => item.type === 'word')
                                .slice(0, 6)
                                .map((item: any, i: number) => (
                                  <span key={i} className="text-xs sm:text-sm bg-blue-100 text-blue-700 px-2 py-1 rounded border border-blue-200 font-medium">
                                    {item.word || item.phrase || item.term}
                                  </span>
                                ))}
                              {topic.items.filter((item: any) => item.type === 'word').length > 6 && (
                                <span className="text-xs text-gray-500 px-2 py-1">
                                  +{topic.items.filter((item: any) => item.type === 'word').length - 6} khác
                                </span>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                    
                    {/* Topic Statistics */}
                    <div className="mt-3 pt-3 border-t border-blue-200">
                      <div className="grid grid-cols-2 gap-2 text-xs text-gray-600">
                        <div className="text-center">
                          <div className="font-bold text-blue-600">
                            {topic.items?.filter((item: any) => item.type === 'phrase').length || 0}
                          </div>
                          <div>Cụm từ</div>
                        </div>
                        <div className="text-center">
                          <div className="font-bold text-blue-600">
                            {topic.items?.filter((item: any) => item.type === 'word').length || 0}
                          </div>
                          <div>Từ đơn</div>
                        </div>
                      </div>
                    </div>
                  </motion.div>
                ))}
              </div>
            )}
            
            {/* Topics Info */}
            {topics.length > 0 && (
              <div className="mt-6 p-4 bg-blue-50 border border-blue-200 rounded-lg">
                <div className="flex items-start gap-3">
                  <AlertCircle className="w-5 h-5 text-blue-600 flex-shrink-0 mt-0.5" />
                  <div className="text-sm text-blue-800">
                    <p className="font-semibold mb-1"> Về Topic Modeling:</p>
                    <p className="text-xs sm:text-sm leading-relaxed">
                      Hệ thống sử dụng thuật toán <strong>KMeans Clustering</strong> để tự động phân nhóm từ vựng theo chủ đề dựa trên 
                      semantic embeddings. Điều này giúp bạn học từ vựng theo nhóm chủ đề có liên quan, tăng hiệu quả ghi nhớ.
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

      </div>
  </DashboardLayout>
);
}
