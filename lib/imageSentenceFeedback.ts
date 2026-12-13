/** An unavailable checker is not evidence that a learner's sentence is wrong. */
export function readImageSentenceFeedback(ok: boolean, payload: any) {
  if (!ok || payload?.success !== true ||
      !isValidImageSentenceAssessment(payload?.data)) {
    return {
      isCorrect: null,
      correctedSentence: "",
      errors: [],
      vietnameseTranslation: "",
      savedErrorCount: 0,
      feedbackMessage: payload?.error === "PAID_AI_DISABLED"
        ? "Chưa chấm: chức năng AI đang tắt theo chế độ không phát sinh phí. Câu chưa được đánh giá và chưa lưu vào lịch sử lỗi."
        : "Chưa chấm: dịch vụ kiểm tra chưa trả kết quả hợp lệ. Chưa xác nhận được việc lưu lịch sử lỗi.",
    };
  }
  return {
    ...payload.data,
    savedErrorCount: payload.persistence?.status === "saved"
      ? Number(payload.persistence.savedErrorCount) || 0 : 0,
    feedbackMessage: payload.persistence?.status === "failed"
      ? "Đã kiểm tra câu nhưng chưa xác nhận lưu đầy đủ lỗi vào lịch sử."
      : payload.persistence?.status === "anonymous"
        ? "Chưa lưu lịch sử: cần đăng nhập."
        : "",
  };
}

export function isValidImageSentenceAssessment(value: any): boolean {
  const optionalStrings = (object: any, fields: string[]) => fields.every(
    field => object[field] === undefined || typeof object[field] === "string");
  return typeof value?.isCorrect === "boolean" && Array.isArray(value?.errors) &&
    (value.isCorrect ? value.errors.length === 0 : value.errors.length > 0) &&
    optionalStrings(value, ["correctedSentence", "vietnameseTranslation", "encouragement", "detectedVariant", "grammarRule", "grammarRuleVi"]) &&
    value.errors.every((error: any) => typeof error?.type === "string" && error.type !== "parse_error" &&
      optionalStrings(error, ["original", "corrected", "explanation", "explanationVi", "errorWord", "errorPosition", "errorMessage"]));
}
